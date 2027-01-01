// Playwright integration test. Run against the local static server, not production.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const engine = process.argv.includes('--webkit') ? webkit : chromium;
(async () => {
  const browser = await engine.launch(
    engine === webkit
      ? { executablePath: process.env.WEBKIT_PATH }
      : { executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] },
  );
  try {
    const errors = [];
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
    });
    page.on('pageerror', (e) => {
      console.error(e);
      errors.push(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text());
        errors.push(m.text());
      }
    });
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) errors.push(r.url());
    });
    await page.goto((process.env.GAME_URL || 'http://127.0.0.1:8090/') + '?debug&manual', {
      timeout: 120000,
    });
    await page.waitForFunction(() => window.dbg, null, { timeout: 120000 });
    const result = await page.evaluate(() => {
      const check = (ok, m) => {
        if (!ok) throw Error(m);
      };
      const d = window.dbg;
      const ticks = (n) => {
        for (let i = 0; i < n; i++) d.step(1 / 60);
      };
      const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      const release = (code) => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      const tap = (code) => {
        press(code);
        release(code);
      };
      const finite = () =>
        [d.car.p, d.camera.position, d.man.p, ...d.animals.all.map((a) => a.p)].every((v) =>
          v.toArray().every(Number.isFinite),
        );
      d.start();
      const kit = d.hunter.root.getObjectByName('Operator equipment');
      check(kit?.skeleton === d.hunter.skin.skeleton, 'kit uses the player skeleton');
      const origin = d.man.p.clone();
      press('ShiftRight');
      press('KeyW');
      ticks(35);
      check(d.man.p.distanceTo(origin) > 3.9 && d.man.speed > 8 && d.man.running, 'right Shift sprint');
      check(document.body.classList.contains('sprinting'), 'sprint indicator');
      d.render();
      tap('Space');
      ticks(24);
      check(!d.man.running && d.gun.aim && d.man.speed < 2.05, 'controlled pace through the optic');
      tap('Space');
      tap('KeyC');
      ticks(20);
      check(!d.man.running && d.man.speed < 1.5, 'crouch overrides sprint');
      tap('KeyC');
      release('ShiftRight');
      release('KeyW');
      ticks(25);
      check(!d.man.running && d.man.speed < 0.1, 'release stops sprint');
      tap('ArrowUp');
      press('ArrowUp');
      ticks(20);
      check(d.man.running && d.input.sprint, 'double-tap and hold');
      release('ArrowUp');
      ticks(1);
      check(!d.man.running && !d.input.sprint, 'double-tap sprint clears on key release');
      d.pause();
      d.quit();
      d.start();
      const [a, b] = d.animals.all;
      a.p.set(0, 0, 0);
      b.p.set(0.1, 0, 0);
      for (const animal of [a, b]) {
        animal.goal = null;
        animal.t = 3;
        animal.speed = 0;
      }
      for (let i = 0; i < 45; i++)
        for (const animal of [a, b]) animal.update(1 / 60, { focus: { x: 60, z: 0 }, over: true });
      check(a.p.distanceTo(b.p) > 0.28, 'herd separation');
      d.animals.reset();
      const initial = d.car.p.clone();
      tap('KeyE');
      check(d.game.driving, 'truck out of range');
      press('KeyW');
      ticks(120);
      release('KeyW');
      check(d.car.v > 5 && d.car.p.distanceTo(initial) > 8, 'accelerate');
      const heading = d.car.yaw;
      press('KeyD');
      ticks(32);
      release('KeyD');
      check(d.car.yaw < heading, 'steer right');
      press('KeyS');
      ticks(160);
      release('KeyS');
      check(d.car.v < 0, 'brake and reverse');
      press('Space');
      ticks(120);
      release('Space');
      tap('KeyE');
      check(!d.game.driving, 'park and exit');
      tap('KeyC');
      ticks(30);
      check(d.man.duck > 0.9, 'crouch');
      d.shoot();
      check(d.gun.ammo === 4, 'shoot');
      tap('KeyR');
      ticks(125);
      check(d.gun.ammo === 5, 'reload');
      tap('KeyM');
      check(d.atlas.active && d.mode === 'pause', 'map');
      const pauseAt = d.car.p.clone();
      ticks(180);
      check(d.car.p.equals(pauseAt), 'paused motion');
      d.resume();
      d.startRaid();
      ticks(120);
      check(d.raid.active && d.gun.kind === 'magnum', 'raid retains sidearm');
      tap('Digit2');
      check(d.gun.kind === 'ar15', 'optional raid AR');
      const aim = () =>
        document
          .getElementById('aim')
          .dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
      aim();
      check(d.cam.lens === 'ar15' && d.cam.zoom === 1.5, 'raid sight');
      tap('Digit1');
      check(d.cam.lens === 'rifle' && document.body.classList.contains('scoped'), 'scope after swap');
      tap('Digit2');
      check(!document.body.classList.contains('scoped'), 'scope cleared on swap');
      aim();
      for (const guard of d.raid.alive) guard.kill();
      ticks(1);
      d.pause();
      d.resume();
      ticks(100);
      check(!d.raid.active && d.gun.kind === 'magnum', 'sidearm restored');
      const points = d.score;
      d.pause();
      d.quit();
      check(!document.querySelector('#continue').hidden, 'missing checkpoint');
      d.start(true);
      check(points >= 500 && d.score === points, 'continue');
      d.game.hurt(200, { spec: { name: 'Test' } });
      ticks(105);
      check(d.mode === 'menu' && document.querySelector('#continue').hidden, 'death');
      d.start(false, true);
      d.game.hurt(200, { spec: { name: 'Test' } });
      check(d.man.hp === 100 && d.game.explorer, 'safe expedition');
      tap('KeyB');
      ticks(45);
      check(d.gun.optics, 'binoculars');
      d.sky.setWeather('rain');
      d.sky.setHour(18);
      ticks(120);
      check(d.sky.rain > 0.5 && finite(), 'weather and poses');
      // Put a real skinned animal directly in the binocular sight.
      const subject = d.animals.all.find((animal) => animal.kind === 'elephant');
      d.cam.pitch = 0.06;
      d.cam.yaw = d.man.yaw;
      subject.p.set(d.man.p.x + Math.sin(d.cam.yaw) * 7, d.man.p.y, d.man.p.z + Math.cos(d.cam.yaw) * 7);
      subject.speed = 0;
      subject.goal = null;
      subject.t = 3;
      ticks(5);
      check(d.aimAt().hit?.a === subject, 'target in binoculars');
      d.input.tap = true;
      ticks(1);
      d.render();
      check(
        d.log.photos.has('elephant') &&
          localStorage.getItem('mara.photo.elephant')?.startsWith('data:image/jpeg;base64,'),
        'photograph saved',
      );
      // Verify a shot against the same skinned subject the sight identifies.
      d.pause();
      d.quit();
      d.start();
      aim();
      ticks(30);
      const zebra = d.animals.all.find((a) => a.kind === 'zebra');
      const [y, z] = zebra.model.body;
      zebra.root.rotation.set(0, 0, 0);
      zebra.tilt.rotation.set(0, 0, 0);
      zebra.root.visible = true;
      zebra.p.copy(d.camera.position).addScaledVector(d.camera.getWorldDirection(d.man.p.clone()), 6);
      zebra.p.y -= y * zebra.scale;
      zebra.p.z -= z * zebra.scale;
      const hp = zebra.hp;
      check(d.aimAt().hit?.a === zebra, 'zebra under scope');
      d.shoot();
      check(zebra.hp < hp && d.gun.ammo === 4, 'scope hit matches dot');
      return { points, renderer: d.renderer.info.render, drawBuffer: d.renderer.domElement.width };
    });
    console.log(engine.name(), result);
    assert.ok(result.renderer.calls > 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
