// Exercise the actual room handler with two independent game clients and an in-memory SQL store.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const { duoServer } = await import('../tools/duo.mjs');
  const server = duoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug&manual';
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  async function player(url, phone) {
    const p = await b.newPage({
      viewport: phone ? { width: 844, height: 390 } : { width: 1050, height: 640 },
      isMobile: phone,
      hasTouch: phone,
    });
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.setDefaultTimeout(90000);
    await p.goto(url);
    await p.waitForFunction(() => window.dbg && !document.querySelector('#go').disabled);
    return p;
  }
  const step = (p, n) =>
    p.evaluate((n) => {
      for (let i = 0; i < n; i++) dbg.step(1 / 60);
    }, n);
  try {
    const a = await player(url, false);
    await a.click('#together');
    await a.click('#roomStart');
    await a.waitForSelector('#inviteLink:visible', { timeout: 10000 });
    assert.equal(
      await a.evaluate(() => document.pointerLockElement?.id),
      undefined,
      'leave the invitation clickable',
    );
    const link = await a.inputValue('#inviteLink');
    assert.match(link, /#join=[a-f0-9]{32}$/);
    await a.click('#roomStart');
    const c = await player(link, true);
    assert.equal(await c.textContent('#roomStart'), 'Join safari');
    await c.tap('#roomStart');
    await c.waitForFunction(() => dbg.game.guest, null, { timeout: 10000 });
    for (const p of [a, c]) {
      await p.waitForFunction(() => document.querySelector('#team').textContent.includes('Partner'), null, {
        timeout: 10000,
      });
      await step(p, 2);
      assert.ok(await p.evaluate(() => dbg.game.partner && dbg.game.focus.distanceTo(dbg.game.partner) > 2));
    }
    console.log('Joined both seats');
    await a.keyboard.down('w');
    await step(a, 55);
    await a.keyboard.up('w');
    const pos = await a.evaluate(() => dbg.man.p.toArray());
    await c.waitForFunction(
      (pos) => {
        dbg.step(1 / 60);
        return Math.hypot(dbg.game.partner.x - pos[0], dbg.game.partner.z - pos[2]) < 0.15;
      },
      pos,
      { timeout: 9000 },
    );
    const wildlife = await a.evaluate(() => dbg.animals.all[31].p.toArray());
    await step(c, 40);
    assert.ok(
      await c.evaluate(
        (v) => dbg.animals.all[31].p.distanceTo({ x: v[0], y: v[1], z: v[2] }) < 0.1,
        wildlife,
      ),
    );
    // Stage a broadside target on the guest's ray. Submitting the next few
    // snapshots with the same hit must only damage the host's animal once.
    const point = await c.evaluate(() => {
      const p = dbg.camera.position.clone();
      return p.addScaledVector(dbg.camera.getWorldDirection(p.clone()), 8).toArray();
    });
    const target = await a.evaluate(([x, y, z]) => {
      const i = dbg.animals.all.findIndex((a) => a.kind === 'elephant'),
        t = dbg.animals.all[i];
      t.hp = 900;
      t.p.set(x, y - t.model.body[0] * t.scale, z);
      return i;
    }, point);
    await c.waitForFunction(
      (i) => {
        dbg.step(1 / 60);
        return dbg.animals.all[i].hp === 900 && dbg.aimAt().hit?.a === dbg.animals.all[i];
      },
      target,
      { timeout: 9000 },
    );
    const damage = await c.evaluate((i) => {
      dbg.shoot();
      return 900 - dbg.animals.all[i].hp;
    }, target);
    assert.ok(damage > 0);
    await a.waitForFunction((i) => dbg.animals.all[i].hp < 900, target, { timeout: 9000 });
    await c.waitForFunction(
      ([i, d]) => {
        dbg.step(1 / 60);
        return dbg.animals.all[i].hp === 900 - d;
      },
      [target, damage],
    );
    await c.tap('#drive');
    await step(c, 2);
    assert.ok(await c.evaluate(() => dbg.game.driving));
    await c.tap('#drive');
    await step(c, 2);
    assert.equal(await c.evaluate(() => dbg.game.driving), false);
    assert.equal(await a.evaluate((i) => dbg.animals.all[i].hp, target), 900 - damage);
    assert.deepEqual(errors, []);
    for (const p of [c, a]) {
      assert.equal(await p.evaluate(() => localStorage.getItem('mara.expedition.v1')), null);
      await p.evaluate(() => {
        dbg.pause();
        dbg.quit();
      });
      assert.equal(await p.evaluate(() => dbg.mode), 'menu');
    }
    console.log('Peer movement, shared wildlife, vehicle entry, departure and isolated saves passed');
  } finally {
    await b.close();
    server.closeAllConnections();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
