// Run against a local static server with GAME_URL set to its root.
// --primary targets the older debug API of berryhilljaydavis-spec at e4f4ccd.
const { chromium } = require('playwright');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const primary = process.argv.includes('--primary');
  const output = mkdtempSync(join(tmpdir(), 'reserve-views-'));
  console.log(output);
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const errors = [];
    const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error' && /shader|WebGL/i.test(m.text())) errors.push(m.text());
    });
    if (primary)
      await p.addInitScript(() => {
        window.requestAnimationFrame = () => 0;
      });
    p.setDefaultTimeout(120000);
    await p.goto(new URL('?debug&manual', process.env.GAME_URL || 'http://127.0.0.1:8090/').href);
    await p.waitForFunction(() => window.dbg, null, { polling: 200 });
    await p.evaluate(() => {
      dbg.start();
      document.querySelector('#cinema')?.style.setProperty('display', 'none');
      for (let i = 0; i < 35; i++) dbg.step(1 / 60);
      dbg.render();
    });
    for (const scene of ['camp', 'zebra', 'elephant']) {
      if (scene !== 'camp')
        await p.evaluate(
          async ({ scene, primary }) => {
            const { ground, riverX } = await import('./js/world.js' + (primary ? '?v=5' : ''));
            const { sky, man, cam, camera, animals, hunter } = dbg;
            const river = scene === 'elephant';
            if (!river) sky?.setHour(11);
            const z = river ? 45 : 12,
              x = river ? riverX(z) : -6,
              px = river ? x - 16 : x,
              y = ground(px, z);
            man.p.set(px, y, z);
            man.y = y;
            man.yaw = cam.yaw = river ? 1.4 : -0.3;
            cam.pitch = 0.08;
            dbg.step(1 / 60);
            const a = animals.all.find((a) => a.kind === scene);
            a.place();
            const ax = x + (river ? 14 : -5),
              az = z + (river ? 3 : 7);
            a.p.set(ax, ground(ax, az), az);
            a.root.rotation.y = a.yaw = river ? -0.68 : 1.3;
            a.root.visible = true;
            a.detail(true);
            a.tilt.scale.setScalar(1);
            a.mesh.castShadow = true;
            a.phase = a.graze = a.speed = 0;
            a.tilt.rotation.set(0, 0, 0);
            a.animate(1 / 60, false);
            if (river) {
              hunter.root.visible = false;
              camera.fov = 35;
              camera.position.set(x - 12, y + 1.6, z);
              camera.lookAt(x + 4, y - 0.35, z + 2.5);
            } else {
              camera.fov = 54;
              camera.position.set(x + 0.5, y + 1.8, z - 3.2);
              camera.lookAt(x - 1.5, y + 1.3, z + 4);
            }
            camera.updateProjectionMatrix();
            dbg.render();
            document.querySelectorAll('body>*:not(canvas)').forEach((e) => (e.style.display = 'none'));
          },
          { scene, primary },
        );
      await p.screenshot({ path: join(output, scene + '.jpg'), quality: 91 });
      assert.deepEqual(errors, []);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
