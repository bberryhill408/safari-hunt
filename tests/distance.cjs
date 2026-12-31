// Repeatable WebKit stress test of distant movement with the full collision
// grid. Each sample is one visible living animal on one simulation tick.
const { webkit } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await webkit.launch({ executablePath: process.env.WEBKIT_PATH });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    page.setDefaultTimeout(120000);
    await page.addInitScript(() => {
      let seed = 370639;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto(new URL('?debug&manual', process.env.GAME_URL || 'http://127.0.0.1:8090/').href);
    await page.waitForFunction(() => window.dbg);
    await page.tap('#go');
    await page.tap('#aim');
    const result = await page.evaluate(() => {
      const { cam, animals, game } = dbg;
      let seed = 937501;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      animals.reset();
      cam.setZoom(35);
      const step = (n) => {
        for (let i = 0; i < n; i++) dbg.step(1 / 60);
      };
      step(40);
      const pin = (type, x) =>
        document
          .getElementById('pad')
          .dispatchEvent(
            new PointerEvent('pointer' + type, {
              pointerId: 53,
              pointerType: 'touch',
              clientX: x,
              clientY: 155,
              bubbles: true,
              cancelable: true,
            }),
          );
      const speeds = {};
      for (const offset of [8, 20, 32, 50, 65, 80, 88, 92, 100, 110, 120, 130, 150, 162]) {
        pin('down', 480);
        pin('move', 480 + offset);
        step(30);
        const start = cam.yaw;
        step(12);
        speeds[offset] = +((((start - cam.yaw) * 180) / Math.PI) * 5).toFixed(3);
        pin('up', 480 + offset);
      }
      const kinds = new Set(),
        zoom = [1, 3, 8, 16, 35, 12, 35, 8, 25, 35];
      let samples = 0,
        backwards = 0,
        lateral = 0,
        stalled = 0,
        slipping = 0;
      for (let round = 0; round < 6; round++) {
        animals.reset();
        if (round % 2 === 1) for (const h of animals.herds) h.flee(12);
        const before = animals.all.map((a) => a.p.clone());
        for (let i = 0; i < 900; i++) {
          if (i % 90 === 0) cam.setZoom(zoom[i / 90]);
          cam.yaw += 0.009;
          step(1);
          for (let j = 0; j < animals.all.length; j++) {
            const a = animals.all[j],
              prev = before[j],
              x = a.p.x - prev.x,
              z = a.p.z - prev.z;
            prev.copy(a.p);
            if (!a.root.visible || a.dead || a.p.distanceTo(game.focus) < 85) continue;
            const d = Math.hypot(x, z),
              dir = a.root.rotation.y,
              dot = x * Math.sin(dir) + z * Math.cos(dir);
            samples++;
            kinds.add(a.kind);
            if (!Number.isFinite(dot + a.p.y + a.legs[0].rotation.x)) throw Error(a.kind + ' invalid pose');
            if (dot < -0.00001) backwards++;
            if (d > 0.0001 && dot < d * 0.9) lateral++;
            if (a.speed > 0.25 && d * 60 < a.speed * 0.15) stalled++;
            if (Math.abs(a.speed - d * 60) > 0.1) slipping++;
          }
        }
      }
      return { speeds, kinds: kinds.size, samples, backwards, lateral, stalled, slipping };
    });
    console.log(result);
    assert.ok(result.samples > 500000 && result.kinds >= 16);
    assert.equal(result.backwards + result.lateral + result.stalled + result.slipping, 0);
    assert.ok(result.speeds[110] < result.speeds[100] * 1.5);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
