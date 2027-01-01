// Run against a test server with ?debug&manual. Exercise the real projection,
// rendered skinned mesh and release-to-fire path on an iPhone-sized viewport.
const { webkit, chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const { join } = require('node:path');

async function track(engine) {
  const browser = await engine.launch(
    engine === webkit
      ? { executablePath: process.env.WEBKIT_PATH }
      : { executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(120000);
    await page.goto(new URL('?debug&manual', process.env.GAME_URL || 'http://127.0.0.1:8090/').href);
    await page.waitForFunction(() => window.dbg);
    await page.tap('#go');
    await page.tap('#aim');
    await page.waitForFunction(
      () => dbg.animals.all.find((a) => a.kind === 'zebra').model.geos.portrait !== undefined,
    );
    const ready = await page.evaluate(async () => {
      const { ground, collide } = await import('./js/world.js');
      const { obstruction } = await import('./js/sight.js');
      const { man, cam, animals } = dbg;
      const a = animals.all.find((a) => a.kind === 'zebra');
      man.p.set(-28, ground(-28, 43), 43);
      man.y = man.p.y;
      cam.yaw = 0.24;
      cam.pitch = 0;
      const send = (type, x, id = 53) =>
        document.getElementById('pad').dispatchEvent(
          new PointerEvent(type, {
            pointerType: 'touch',
            pointerId: id,
            clientX: x,
            clientY: 155,
            bubbles: true,
            cancelable: true,
          }),
        );
      send('pointerdown', 400, 51);
      send('pointerdown', 444, 52);
      send('pointermove', 140, 51);
      send('pointermove', 704, 52);
      send('pointerup', 140, 51);
      send('pointerup', 704, 52);
      for (let i = 0; i < 60; i++) dbg.advance(1 / 60);
      a.place();
      a.tilt.scale.setScalar(1);
      a.scale = 1;
      // Find a clear, nearly level strip on the actual generated terrain.
      for (let i = 0; i < 96; i++) {
        const yaw = 0.24 + i * 0.065;
        const along = man.p.clone().set(Math.sin(yaw), 0, Math.cos(yaw));
        const right = man.p.clone().set(-along.z, 0, along.x);
        const origin = man.p.clone().addScaledVector(right, 0.72);
        origin.y += 1.6;
        const center = origin.clone().addScaledVector(along, 124);
        center.y = ground(center.x, center.z) + a.model.body[0];
        let clear = true;
        for (let x = -2; x <= 9; x += 0.5) {
          const v = center.clone().addScaledVector(right, x);
          if (
            Math.abs(ground(v.x, v.z) + a.model.body[0] - center.y) > 0.24 ||
            collide(v, a.radius) ||
            obstruction(origin, v.sub(origin).normalize(), 126) < 125
          ) {
            clear = false;
            break;
          }
        }
        if (!clear) continue;
        for (const other of a.herd.list) if (other !== a) other.p.copy(man.p).addScaledVector(along, -70);
        // Keep normal movement, collision and animation enabled for this run.
        a.p.copy(center).addScaledVector(right, 0.68);
        a.y = a.p.y = ground(a.p.x, a.p.z);
        a.root.rotation.y = a.yaw = yaw - Math.PI / 2;
        a.jit = 0;
        a.set('flee', 5);
        a.threat = a.p.clone().addScaledVector(right, -40);
        a.speed = a.spec.run;
        a.phase = 0;
        a.gait = 1;
        a.animate(0, false);
        cam.yaw = yaw;
        cam.pitch = Math.atan2(origin.y - center.y, 124);
        window.subject = a;
        window.crossingFrames = [];
        a.mesh.onBeforeRender = (_r, _s, camera) => {
          if (camera !== dbg.camera) return;
          const offset = a.p.clone().sub(center).dot(right);
          window.crossingFrames.push({
            offset,
            yaw: camera.getWorldDirection(a.p.clone()).x,
            leg: a.legs[0].rotation.x,
          });
        };
        send('pointerdown', 480);
        send('pointermove', 595);
        return true;
      }
      return false;
    });
    assert.ok(ready, 'No clear 124 m crossing');
    assert.equal(await page.textContent('#power'), '35×');
    // First settle into a sideways pan. Include two frames inside a single
    // simulation tick, then keep tracking the runner across several strides.
    for (const [index, ticks] of [9, 0.5, 0.5, 6, 6, 6].entries()) {
      const shot = await page.evaluate((n) => {
        const alpha = dbg.advance(n / 60);
        dbg.present(alpha);
        return [
          document.getElementById('target').textContent,
          subject.speed,
          dbg.cam.zoom,
          window.crossingFrames.length,
          subject.mesh.geometry === subject.model.geos.portrait,
          subject.mesh.castShadow,
        ];
      }, ticks);
      if (process.env.SCOPE_CAPTURES)
        await page.screenshot({
          path: join(process.env.SCOPE_CAPTURES, engine.name() + index + '.jpg'),
          quality: 93,
          scale: 'css',
        });
      console.log(engine.name(), index, ...shot);
      assert.match(shot[0], /^Zebra/);
      assert.ok(shot[1] > 12.9 && shot[2] === 35);
      assert.equal(shot[3], index + 1);
      assert.equal(shot[4], true, 'highest detail on subject');
      assert.equal(shot[5], true, 'scoped wildlife casts shadows');
    }
    const frames = await page.evaluate(() => window.crossingFrames);
    for (let i = 1; i < frames.length; i++) {
      assert.ok(frames[i].offset > frames[i - 1].offset, 'runner stopped or reversed');
      assert.ok(frames[i].yaw < frames[i - 1].yaw, 'scope stalled');
    }
    for (const key of ['offset', 'yaw', 'leg']) {
      const midpoint = (frames[0][key] + frames[2][key]) / 2;
      assert.ok(Math.abs(midpoint - frames[1][key]) < 0.0001, key + ' skipped an intermediate pose');
    }
    await page.evaluate(() =>
      window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 53 })),
    );
    await page.tap('#fire');
    const result = await page.evaluate(() => {
      const before = subject.hp;
      dbg.advance(1 / 60);
      return { damage: before - subject.hp, ammo: dbg.gun.ammo };
    });
    assert.ok(result.damage > 0 && result.ammo === 4);
    assert.deepEqual(errors, []);
    console.log(engine.name(), '35× tracking passed');
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const engine of [webkit, chromium])
    if (!process.env.ENGINE || process.env.ENGINE === engine.name()) await track(engine);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
