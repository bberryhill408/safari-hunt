// Stage two adults and a calf in the same line of sight. Check the real
// projection, HUD, grass/shadow focus and skinned geometry after each draw.
// Set PC=1 for Chromium or CAPTURE=/tmp/herd to save the inspection frames.
const { chromium, webkit } = require('playwright'),
  assert = require('node:assert/strict');
(async () => {
  const pc = !!process.env.PC;
  const browser = await (pc ? chromium : webkit).launch(
    pc
      ? { executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] }
      : { executablePath: process.env.WEBKIT_PATH },
  );
  const capture = process.env.CAPTURE;
  try {
    const p = await browser.newPage({
      viewport: pc ? { width: 920, height: 688 } : { width: 844, height: 390 },
      hasTouch: !pc,
      isMobile: !pc,
      deviceScaleFactor: pc ? 1 : 2,
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 500));
    });
    p.setDefaultTimeout(120000);
    await p.addInitScript(() => {
      let seed = 370639;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await p.goto(new URL('?debug&manual', process.env.GAME_URL || 'http://127.0.0.1:8090/').href, {
      waitUntil: 'domcontentloaded',
    });
    await p.waitForFunction(() =>
      window.dbg?.animals.all.every((a) => a.kind === 'ostrich' || a.model.geos.portrait),
    );
    if (pc) {
      await p.click('#go');
      await p.keyboard.press('Space');
    } else {
      await p.tap('#go');
      await p.tap('#aim');
    }
    await p.evaluate(async () => {
      const { ground } = await import('./js/world.js'),
        { groundFocus } = await import('./js/materials.js');
      const { man, cam, sky, animals, camera } = dbg;
      man.p.set(-28, ground(-28, 43), 43);
      man.y = man.p.y;
      sky.setWeather('clear');
      sky.setHour(9.4);
      const yaw = 0.24,
        along = man.p.clone().set(Math.sin(yaw), 0, Math.cos(yaw)),
        right = man.p.clone().set(-along.z, 0, along.x);
      const origin = man.p.clone().addScaledVector(right, 0.72);
      origin.y += 1.6;
      const group = animals.herds.find((h) => h.kind === 'giraffe').list;
      const take = [
        [2.0, 110, 1.56, 1],
        [-1, 118, -2.6, 1],
        [-0.2, 126, -0.98, 0.66],
        [-7, 130, 0.94, 1.08],
        [8, 135, -1.7, 0.95],
      ];
      const point = (x, z) => origin.clone().addScaledVector(along, z).addScaledVector(right, x);
      const center = point(0, 110);
      center.y = ground(center.x, center.z) + 3.51;
      cam.yaw = yaw;
      cam.pitch = Math.atan2(origin.y - center.y, 110);
      const place = () =>
        group.forEach((a, i) => {
          const [x, z, angle, size] = take[i];
          a.p.copy(point(x, z));
          a.y = a.p.y = ground(a.p.x, a.p.z);
          a.scale = size;
          a.tilt.scale.setScalar(size);
          a.root.rotation.y = a.yaw = yaw + angle;
          a.tilt.rotation.x = a.pitch = 0;
          a.speed = a.gait = 0;
          a.t = 100;
          a.goal = null;
          a.state = 'idle';
          a.graze = 1;
          a.age = 80 + i * 1.7;
          a.animate(0, false);
        });
      cam.setZoom(3);
      for (let i = 0; i < 70; i++) {
        place();
        dbg.step(1 / 60);
      }
      document.getElementById('msg').style.display = 'none';
      window.shot = ({ z, steps, pan }) => {
        if (z !== undefined) cam.setZoom(z);
        cam.yaw = yaw - (pan || 0) / 110;
        for (let i = 0; i < steps; i++) {
          place();
          dbg.step(1 / 60);
        }
        place();
        camera.updateMatrixWorld();
        const mag = camera.projectionMatrix.elements[5] / Math.sqrt(3);
        dbg.render();
        return {
          mag: +mag.toFixed(3),
          focus: +groundFocus.value.clone().sub(origin).dot(along).toFixed(2),
          lod: group
            .map((a) => (a.mesh.geometry === a.model.geos.portrait ? 'P' : a.near ? 'N' : 'F'))
            .join(''),
          drift: +center.clone().project(camera).x.toFixed(5),
          reading: document.getElementById('power').textContent,
        };
      };
    });
    const shot = async (z, steps, pan = 0, label = '') => {
      const data = await p.evaluate((args) => window.shot(args), { z, steps, pan });
      assert.equal(data.reading, Math.round(data.mag * 10) / 10 + '×');
      if (!pan) assert.equal(Math.abs(data.drift), 0);
      if (capture && label)
        await p.screenshot({ path: capture + '-' + label + '.jpg', quality: 95, scale: 'css' });
      return data;
    };
    await shot(3, 1);
    const first = await shot(25, 1);
    assert.ok(first.mag > 3 && first.mag < 3.5);
    for (const ticks of [2, 6, 12]) await shot(25, ticks);
    const group = await shot(25, 15, 0, 'herd');
    assert.equal(group.mag, 25);
    assert.ok(group.lod.startsWith('PPP'));
    const near = await shot(35, 32, 0, 'near');
    assert.equal(near.mag, 35);
    assert.ok(Math.abs(near.focus - 118) < 1);
    for (const x of [-1.4, -0.95, -0.5, 0.15, 0.8, 1.6, 2.8]) {
      const pan = await shot(35, 1, x);
      assert.ok(Math.abs(pan.focus - near.focus) < 0.05);
      assert.ok(pan.lod.startsWith('PPP'));
    }
    const release = await shot(1, 1, 0, 'release');
    assert.ok(release.mag > 30 && release.mag < 35);
    assert.ok(release.lod.startsWith('PPP'));
    assert.equal(release.focus, near.focus);
    const wide = await shot(1, 36);
    assert.equal(wide.mag, 1);
    assert.equal(wide.focus, 0);
    assert.deepEqual(errors, []);
    console.log(pc ? 'Chromium' : 'WebKit', { first, group, near, release, wide });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
