// Compare the actual touch layout and the default Auto renderer across versions.
// Point GAME_URL at a local static server for each revision. --primary uses
// the separate debug API at berryhilljaydavis-spec/safari-hunt e4f4ccd.
const { webkit } = require('playwright');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const primary = process.argv.includes('--primary');
  const output = mkdtempSync(join(tmpdir(), 'safari-touch-'));
  console.log(output);
  const browser = await webkit.launch({ executablePath: process.env.WEBKIT_PATH });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.setDefaultTimeout(120000);
    if (primary)
      await page.addInitScript(() => {
        window.requestAnimationFrame = () => 0;
      });
    if (process.argv.includes('--low'))
      await page.addInitScript(() =>
        localStorage.setItem('safari-controls-v2', JSON.stringify({ settings: { quality: 'low' } })),
      );
    await page.goto(new URL('?debug&manual', process.env.GAME_URL || 'http://127.0.0.1:8090/').href);
    await page.waitForFunction(() => window.dbg, null, { polling: 200 });
    for (const scene of ['camp', 'track', 'field', 'river', 'truck', 'drive']) {
      const info = await page.evaluate(
        async ({ primary, scene }) => {
          const { ground, riverX } = await import('./js/world.js' + (primary ? '?v=5' : ''));
          const { man, cam, camera, animals } = dbg;
          const step = (n) => {
            for (let i = 0; i < n; i++) dbg.step(1 / 60);
          };
          if (scene === 'camp' || scene === 'truck') {
            dbg.start();
            document.querySelector('#cinema')?.style.setProperty('display', 'none');
            step(180);
            if (scene === 'truck') {
              dbg.setDriving(true);
              step(110);
            }
          } else if (scene === 'drive') {
            if (primary) dbg.input.y = 1;
            else window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
            step(150);
          } else {
            const [x, z, yaw, pitch] = {
              track: [-6, 12, -0.3, 0.082],
              field: [-28, 43, 0.24, 0.115],
              river: [riverX(45) - 15, 45, 1.4, 0.05],
            }[scene];
            const y = ground(x, z);
            man.p.set(x, y, z);
            man.y = y;
            man.yaw = cam.yaw = yaw;
            cam.pitch = pitch;
            step(12);
            if (scene !== 'field') {
              const river = scene === 'river';
              const a = animals.all.find((a) => a.kind === (river ? 'elephant' : 'zebra'));
              a.place();
              const ax = river ? riverX(z) + 14 : x - 5,
                az = z + (river ? 3 : 7);
              a.p.set(ax, ground(ax, az), az);
              a.y = a.p.y;
              a.root.rotation.y = a.yaw = river ? -0.68 : 1.3;
              a.root.visible = true;
              a.detail(true);
              a.tilt.scale.setScalar(1);
              a.mesh.castShadow = true;
              a.phase = a.graze = a.speed = 0;
              a.tilt.rotation.set(0, 0, 0);
              a.animate(1 / 60, false);
            }
            camera.fov = scene === 'river' ? 44 : 54;
            camera.position.set(
              x - 3.7 * Math.sin(yaw) - 0.7 * Math.cos(yaw),
              y + 1.93,
              z - 3.7 * Math.cos(yaw) + 0.7 * Math.sin(yaw),
            );
            camera.lookAt(
              camera.position.x + Math.sin(yaw),
              camera.position.y - pitch,
              camera.position.z + Math.cos(yaw),
            );
            camera.updateProjectionMatrix();
          }
          dbg.render();
          return {
            width: dbg.renderer.domElement.width,
            draws: dbg.renderer.info.render.calls,
            x: dbg.game.focus.x,
            z: dbg.game.focus.z,
          };
        },
        { primary, scene },
      );
      console.log(scene, info);
      assert.ok(info.draws > 0);
      if (scene === 'drive') assert.ok(Math.hypot(info.x, info.z) > 6);
      await page.screenshot({ path: join(output, scene + '.jpg'), scale: 'css', quality: 94 });
      assert.deepEqual(errors, []);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
