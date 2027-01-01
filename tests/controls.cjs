// Serve docs/ on :8090, or point BASE_URL at another local test instance.
// Chromium drives multiple real touch contacts. WebKit verifies the same UI
// and Pointer Events routing. Neither emulates iPhone GPU or thermal limits.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const url = new URL('?debug&manual', process.env.GAME_URL || process.env.BASE_URL || 'http://127.0.0.1:8090/')
  .href;
const errors = [];

async function launch(browser, width, height, touch = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
  });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => {
    errors.push(String(error));
    console.error(error);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|webgl/i.test(msg.text())) errors.push(msg.text());
  });
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.dbg && !document.querySelector('#go').disabled, null, {
    timeout: 90000,
  });
  return page;
}
const step = (page, ticks = 1) =>
  page.evaluate((n) => {
    for (let i = 0; i < n; i++) dbg.step(1 / 60);
    return {
      mode: dbg.mode,
      driving: dbg.game.driving,
      exploring: dbg.game.explorer,
      input: dbg.input,
      aim: dbg.gun.aim,
      speed: dbg.car.v,
      ammo: dbg.gun.ammo,
      yaw: dbg.cam.yaw,
      zoom: dbg.cam.zoom,
    };
  }, ticks);

async function desktop(browser, engine) {
  const p = await launch(browser, 1366, 768);
  // Exercise both OS pointer capture and an embedded view that rejects it.
  if (engine === webkit)
    await p.evaluate(() => {
      document.getElementById('pad').requestPointerLock = () => Promise.reject(new Error('No capture'));
    });
  await p.click('#go');
  const locked = () => p.evaluate(() => document.pointerLockElement?.id === 'pad');
  if (engine === chromium) await p.waitForFunction(() => document.pointerLockElement?.id === 'pad');
  const captured = await locked();
  assert.equal(captured, engine === chromium);
  const centered = async () => {
    const box = await p.locator('#cross').boundingBox();
    assert.ok(Math.abs(box.x + box.width / 2 - 683) < 1 && Math.abs(box.y + box.height / 2 - 384) < 1);
    assert.equal(await p.evaluate(() => dbg.input.cursor), null);
  };
  await p.mouse.move(600, 360);
  const before = await step(p);
  const pitch = await p.evaluate(() => dbg.cam.pitch);
  await p.mouse.move(700, 385);
  const after = await step(p);
  assert.ok(Math.abs(before.yaw - after.yaw - 0.33) < 1e-5, 'exactly one relative motion');
  assert.ok((await p.evaluate(() => dbg.cam.pitch)) > pitch);
  await centered();
  // The mouse can keep turning while movement uses the new camera axes.
  if (captured) {
    await p.mouse.move(2840, 385, { steps: 18 });
  } else {
    await p.mouse.move(1365, 385);
    await step(p, 100);
  }
  const turned = await step(p);
  assert.ok(after.yaw - turned.yaw > 2 * Math.PI, 'full swivel');
  const stopX = captured ? 2835 : 1360;
  await p.mouse.move(stopX, 385);
  const idle = await step(p);
  assert.equal((await step(p, 4)).yaw, idle.yaw, 'edge turn stopped');
  for (const [key, x, y] of [
    ['w', 0, 1],
    ['s', 0, -1],
    ['a', -1, 0],
    ['d', 1, 0],
    ['ArrowUp', 0, 1],
    ['ArrowDown', 0, -1],
    ['ArrowLeft', -1, 0],
    ['ArrowRight', 1, 0],
  ]) {
    await p.keyboard.down(key);
    const st = await step(p);
    assert.deepEqual([st.input.x, st.input.y], [x, y], key);
    assert.equal(await p.evaluate(() => dbg.man.yaw), st.yaw, 'strafing should keep facing the sight');
    await p.keyboard.up(key);
  }
  await p.keyboard.down('w');
  await p.keyboard.down('Shift');
  assert.equal((await step(p)).input.sprint, true);
  await p.keyboard.up('w');
  await p.keyboard.up('Shift');
  assert.equal(await p.evaluate(() => dbg.gun.kind), 'magnum');

  await p.keyboard.down('Space');
  await p.keyboard.down('Space');
  await p.keyboard.up('Space');
  assert.equal(await p.evaluate(() => dbg.gun.kind), 'rifle');
  assert.equal((await step(p, 25)).input.handbrake, false);
  await centered();
  assert.equal(await p.textContent('#power'), '3×');
  await p.mouse.wheel(0, -100);
  await p.waitForFunction(() => dbg.cam.zoom === 4);
  assert.equal(await p.textContent('#power'), '4×');

  const pinch = async (scale) => {
    const prevented = await p.evaluate((ratio) => {
      const event = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: -100 * Math.log(ratio),
      });
      document.getElementById('pad').dispatchEvent(event);
      return event.defaultPrevented;
    }, scale);
    assert.ok(prevented, 'browser zoom prevented');
  };
  const gesture = async (type, scale) =>
    p.evaluate(
      ([type, scale]) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(e, 'scale', { value: scale });
        document.dispatchEvent(e);
        return e.defaultPrevented;
      },
      [type, scale],
    );
  const yaw = (await step(p)).yaw;
  await pinch(1.11);
  assert.equal(await p.textContent('#power'), '4.4×');
  await pinch(100);
  assert.equal((await step(p, 30)).zoom, 35);
  await pinch(0.5);
  assert.equal((await step(p)).zoom, 17.5);
  await pinch(0.01);
  assert.equal((await step(p)).zoom, 1);
  assert.ok(await gesture('gesturestart', 1));
  await gesture('gesturechange', 1.7);
  await pinch(1.7);
  await gesture('gesturechange', 2);
  assert.equal((await step(p)).zoom, 2, 'cumulative WebKit scale, no duplicate wheel zoom');
  await gesture('gesturechange', 1.4);
  assert.equal((await step(p)).zoom, 1.4);
  await gesture('gestureend', 1.4);
  await pinch(35);
  assert.equal((await step(p, 32)).yaw, yaw, 'zoom preserves aim');
  await p.mouse.move(stopX - 35, 385);
  const moved = await step(p);
  assert.ok(Math.abs(moved.yaw - yaw - 0.0033) < 1e-5, 'precision at 35×');
  await centered();
  await p.mouse.down({ button: 'right' });
  await p.mouse.up({ button: 'right' });
  assert.ok((await step(p)).aim, 'momentary aim preserves the Space toggle');
  await p.keyboard.press('Space');
  assert.equal((await step(p)).aim, false);
  await p.mouse.down({ button: 'right' });
  assert.ok((await step(p)).aim);
  await p.mouse.down();
  await p.mouse.up();
  assert.equal((await step(p)).ammo, 4);
  await p.mouse.up({ button: 'right' });
  assert.equal((await step(p)).aim, false);
  assert.deepEqual(await p.evaluate(() => [dbg.gun.kind, dbg.gun.ammo, dbg.gun.mags.rifle]), [
    'magnum',
    5,
    4,
  ]);
  await p.keyboard.press('r');
  assert.equal((await step(p, 125)).ammo, 5);
  await pinch(1.1);
  assert.ok((await step(p)).aim, 'spread raises the sight');
  await p.keyboard.press('Space');
  await p.keyboard.press('e');
  assert.ok((await step(p)).driving);
  assert.equal(await locked(), captured);
  await p.keyboard.down('w');
  assert.ok((await step(p, 60)).speed > 3);
  await p.mouse.move(stopX - 85, 385);
  const orbit = () => p.evaluate(() => dbg.cam.yaw - dbg.car.yaw);
  const offset = await orbit();
  assert.ok(Math.abs(offset) > 0.05, 'mouse looks around the truck');
  await p.keyboard.down('ArrowLeft');
  const tap = (await step(p)).input.x;
  assert.ok(tap < -0.2 && tap > -0.6);
  assert.equal((await step(p, 12)).input.x, -1);
  assert.ok(await p.evaluate(() => dbg.car.yawRate > 0));
  await p.keyboard.up('ArrowLeft');
  await p.keyboard.down('d');
  assert.ok((await step(p)).input.x > 0);
  assert.ok((await step(p, 22)).input.x === 1);
  assert.ok(await p.evaluate(() => dbg.car.yawRate < 0));
  assert.ok(Math.abs((await orbit()) - offset) < 1e-5, 'truck carries the look angle through a turn');
  await p.keyboard.up('d');
  assert.equal((await step(p)).input.x, 0);
  await p.keyboard.down('Space');
  const braking = await step(p);
  assert.ok(braking.input.handbrake && !braking.aim);
  await p.keyboard.up('Space');
  if (captured) await p.evaluate(() => document.exitPointerLock());
  else await p.keyboard.press('Escape');
  await p.waitForSelector('#resume');
  await p.keyboard.up('w');
  const paused = await step(p);
  await p.mouse.move(600, 360);
  assert.equal((await step(p)).yaw, paused.yaw);
  assert.equal(await locked(), false);
  await p.click('#quit');
  await p.click('#go');
  await p.click('#keepSave');
  assert.equal((await step(p)).mode, 'menu');
  await p.click('#continue');
  const returned = await step(p);
  assert.ok(returned.driving);
  assert.equal(returned.input.y, 0);
  await p.keyboard.press('m');
  await p.waitForSelector('#reserve:visible');
  assert.equal(await locked(), false);
  await p.keyboard.press('Escape');
  assert.equal((await step(p)).mode, 'play');
  await p.keyboard.press('e');
  assert.equal((await step(p)).driving, false);
  await p.keyboard.press('Space');
  assert.equal((await step(p)).aim, true);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#resume');
  await p.click('#journal .openSettings');
  await p.getByLabel('Free cursor aim', { exact: false }).check();
  await p.click('#done');
  await p.click('#resume');
  await p.mouse.move(840, 300);
  const box = await p.locator('#cross').boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 840) < 1 && Math.abs(box.y + box.height / 2 - 300) < 1);
  await p.close();
  console.log(engine.name(), 'desktop controls passed', captured ? 'captured' : 'fallback');
}

async function center(p, id) {
  const box = await p.locator('#' + id).boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, id + ' needs a reachable target');
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  if (id !== 'stick') {
    const top = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.id, [x, y]);
    assert.equal(top, id, id + ' overlaps another control');
  }
  return { x, y };
}
async function mobile(browser, engine) {
  const p = await launch(browser, 844, 390, true);
  await p.tap('#go');
  await p.tap('#aim');
  assert.equal((await step(p)).aim, true);
  assert.ok(
    await p.evaluate(() => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -15 });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    }),
    'a duplicate touch pinch must not scale the page',
  );
  await p.tap('#zoomIn');
  assert.equal((await step(p)).zoom, 4);
  assert.equal(await p.textContent('#power'), '4×');
  assert.ok(await p.isVisible('#cross svg'));
  await p.tap('#aim');
  const cdp = engine === chromium && (await p.context().newCDPSession(p));
  async function send(type, points) {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    } else {
      await p.evaluate(
        ({ type, points }) => {
          window.targets ||= {};
          for (const { x, y, id } of points) {
            const target = (targets[id] ||= document.elementFromPoint(x, y));
            target.dispatchEvent(
              new PointerEvent(type, {
                pointerType: 'touch',
                pointerId: id,
                clientX: x,
                clientY: y,
                bubbles: true,
                cancelable: true,
              }),
            );
            if (type === 'pointercancel' || type === 'pointerup') delete targets[id];
          }
        },
        { type, points },
      );
    }
  }
  // Manual mode has no animation loop. Advance the same fixed ticks that
  // consume the phone's touch samples in the live game.
  const waitForAim = (key, from, travel) =>
    p.waitForFunction(
      ([key, from, travel]) => {
        dbg.step(1 / 60);
        return (dbg.cam[key] - from) * Math.sign(travel) > Math.abs(travel);
      },
      [key, from, travel],
    );
  // Run without taking the right thumb away from the view. The sprint
  // threshold is lower on the return stroke so minor drift is harmless.
  const runner = { ...(await center(p, 'stick')), id: 54 };
  const r = (await p.locator('#stick').boundingBox()).width * 0.38;
  const pull = async (amount) => {
    const f = { ...runner, y: runner.y - r * amount };
    await send(cdp ? 'touchMove' : 'pointermove', [f]);
    await p.waitForFunction(
      (v) => {
        dbg.step(1 / 60);
        return Math.abs(dbg.input.y - v) < 0.055;
      },
      Math.min(1, (amount - 0.09) / 0.91),
    );
  };
  await send(cdp ? 'touchStart' : 'pointerdown', [runner]);
  await pull(0.56);
  assert.equal((await step(p)).input.sprint, false);
  await pull(1.1);
  await step(p, 10);
  assert.ok(await p.evaluate(() => dbg.man.running && document.body.classList.contains('sprinting')));
  await pull(0.77);
  assert.ok((await step(p)).input.sprint);
  await pull(0.48);
  assert.equal((await step(p)).input.sprint, false);
  await send(cdp ? 'touchEnd' : 'pointerup', cdp ? [] : [runner]);
  await step(p, 20);
  assert.equal(await p.evaluate(() => dbg.man.running || dbg.man.speed > 0.1), false);
  // A thumb can raise the scope and steer it in the same gesture.
  const before = (await step(p)).yaw;
  const finger = { ...(await center(p, 'aim')), id: 1 };
  await send(cdp ? 'touchStart' : 'pointerdown', [finger]);
  finger.x -= 36;
  await send(cdp ? 'touchMove' : 'pointermove', [finger]);
  await waitForAim('yaw', before, 0.02);
  assert.equal((await step(p)).zoom, 4);
  await send(cdp ? 'touchEnd' : 'pointercancel', cdp ? [] : [finger]);
  // A pinch across the sight never pans or walks. The finger that stays
  // down can then pan an entire turn at maximum zoom without a second swipe.
  const down = async (point, held = []) =>
    send(cdp ? 'touchStart' : 'pointerdown', cdp ? [...held, point] : [point]);
  const move = (points) => send(cdp ? 'touchMove' : 'pointermove', points);
  const up = async (point, last = false) => send(cdp ? 'touchEnd' : 'pointerup', cdp && last ? [] : [point]);
  const waitPower = (power) => p.waitForFunction((power) => Math.abs(dbg.cam.zoom - power) < 0.02, power);
  const a = { id: 31, x: 310, y: 186 },
    b = { id: 32, x: 510, y: 186 };
  const still = await step(p, 25);
  await down(a);
  await down(b, [a]);
  a.x = 290;
  b.x = 580;
  await move([a, b]);
  await waitPower(5.8);
  assert.equal(await p.textContent('#power'), '5.8×');
  assert.equal((await step(p)).yaw, still.yaw);
  a.x = 410;
  b.x = 435;
  await move([a, b]);
  await waitPower(1);
  assert.equal(await p.textContent('#power'), '1×');
  await step(p);
  a.x = 160;
  b.x = 690;
  await move([a, b]);
  await waitPower(21.2);
  await up(a);
  assert.equal((await step(p, 5)).yaw, still.yaw);
  await up(b, true);
  a.x = 310;
  b.x = 510;
  await down(a);
  await down(b, [a]);
  a.x = 190;
  b.x = 650;
  await move([a, b]);
  await waitPower(35);
  assert.equal(await p.textContent('#power'), '35×');
  await step(p);
  a.x -= 30;
  b.x -= 30;
  await move([a, b]);
  assert.equal((await step(p)).zoom, 35, 'moving both fingers together changed the power at its limit');
  await up(a);
  const zoomed = await step(p, 35);
  assert.equal(zoomed.input.x, 0);
  assert.equal(zoomed.input.y, 0);
  assert.ok(Math.abs(zoomed.yaw - still.yaw) < 0.00001);
  b.x -= 8;
  await move([b]);
  await waitForAim('yaw', zoomed.yaw, 0.00001);
  const fine = await step(p, 10);
  assert.ok(fine.yaw - zoomed.yaw < 0.002);
  b.x -= 173;
  await move([b]);
  await waitForAim('yaw', fine.yaw, 0.01);
  const turning = await step(p, 150);
  assert.ok(turning.yaw > zoomed.yaw + Math.PI * 2, '35× turn stopped at the scope edge');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.turn), 'left');
  assert.ok(
    await p.evaluate(() => {
      const { cam, man, camera, aimAt } = dbg;
      aimAt();
      const e = camera.getWorldDirection(cam.cursorRay);
      return (
        Math.abs(cam.yaw - man.yaw) < 0.00001 && Math.abs(Math.cos(cam.yaw - Math.atan2(e.x, e.z)) - 1) < 1e-8
      );
    }),
  );
  await up(b, true);
  assert.equal((await step(p, 18)).yaw, turning.yaw);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.turn), undefined);
  assert.equal((await step(p)).ammo, 5);
  // Turn back at full power. Returning to the start stops rotation without lifting.
  const pan = { id: 36, x: 420, y: 163 };
  await down(pan);
  pan.x += 171;
  await move([pan]);
  await waitForAim('yaw', turning.yaw, -0.01);
  const reversed = await step(p, 150);
  assert.ok(reversed.yaw < turning.yaw - 2 * Math.PI);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.turn), 'right');
  const bearing = Math.round((((-reversed.yaw * 180) / Math.PI) % 360) + 360) % 360;
  assert.ok((await p.textContent('#scopeHeading')).endsWith(String(bearing).padStart(3, '0') + '°'));
  pan.x -= 171;
  await move([pan]);
  await p.waitForFunction(() => {
    dbg.step(1 / 60);
    return !document.documentElement.dataset.turn;
  });
  const steady = await step(p, 10);
  assert.equal((await step(p, 15)).yaw, steady.yaw);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.turn), undefined);
  const pitch = await p.evaluate(() => dbg.cam.pitch);
  pan.y += 180;
  await move([pan]);
  await waitForAim('pitch', pitch, 0.00001);
  assert.equal((await step(p, 10)).yaw, steady.yaw);
  const tilted = await p.evaluate(() => dbg.cam.pitch);
  assert.ok(tilted > pitch + 0.1);
  if (cdp) await send('touchCancel', []);
  else await send('pointercancel', [pan]);
  await step(p, 8);
  assert.equal(await p.evaluate(() => dbg.cam.pitch), tilted);
  // Keep walking during a pinch, even when one of the fingers starts on Fire.
  const walking = { ...(await center(p, 'stick')), id: 33 },
    trigger = { ...(await center(p, 'fire')), id: 34 };
  await down(walking);
  walking.y -= 42;
  await move([walking]);
  await down(trigger, [walking]);
  const partner = { x: 400, y: trigger.y, id: 35 };
  await down(partner, [walking, trigger]);
  partner.x = trigger.x - 44;
  await move([walking, trigger, partner]);
  await p.waitForFunction(() => dbg.cam.zoom < 5);
  assert.ok((await step(p, 4)).input.y > 0.7);
  await up(trigger);
  await up(partner);
  await up(walking, true);
  const afterPinch = await step(p);
  assert.equal(afterPinch.ammo, 5);
  assert.equal(afterPinch.input.y, 0);
  // Reset to a marked power for the next trigger test.
  if (afterPinch.zoom > 4) await p.tap('#zoomOut');
  else if (afterPinch.zoom < 4) await p.tap('#zoomIn');
  assert.equal((await step(p)).zoom, 4);
  // Walk, acquire a target with a drag on Fire, then release it to shoot.
  const left = { ...(await center(p, 'stick')), id: 6 },
    right = { ...(await center(p, 'fire')), id: 7 };
  const startYaw = (await step(p)).yaw;
  await send(cdp ? 'touchStart' : 'pointerdown', [left]);
  await send(cdp ? 'touchStart' : 'pointerdown', cdp ? [left, right] : [right]);
  left.y -= 43;
  right.x -= 55;
  await send(cdp ? 'touchMove' : 'pointermove', [left, right]);
  await waitForAim('yaw', startYaw, 0.025);
  const both = await step(p, 4);
  assert.ok(both.input.y > 0.7 && both.aim && both.zoom === 4);
  assert.equal(both.ammo, 5);
  await send(cdp ? 'touchEnd' : 'pointerup', [right]);
  const shot = await step(p);
  assert.equal(shot.ammo, 4);
  assert.ok(shot.input.y > 0.7);
  await send(cdp ? 'touchEnd' : 'pointerup', cdp ? [] : [left]);
  await p.tap('#aim');
  assert.equal((await step(p)).aim, false);
  assert.equal(await p.isVisible('#cross svg'), false);
  await p.tap('#drive');
  assert.ok((await step(p)).driving);
  const initial = (await step(p)).yaw;
  const points = [
    { ...(await center(p, 'stick')), id: 2 },
    { ...(await center(p, 'gas')), id: 3 },
    { x: 440, y: 180, id: 4 },
  ];
  for (let i = 1; i <= points.length; i++) {
    if (cdp) await send('touchStart', points.slice(0, i));
    else await send('pointerdown', [points[i - 1]]);
  }
  points[0].x += 55;
  points[2].x += 42;
  await send(cdp ? 'touchMove' : 'pointermove', points);
  // Chromium can coalesce the final pointermove until the next display frame.
  await p.waitForFunction((yaw) => Math.abs(dbg.cam.yaw - yaw) > 0.1, initial);
  const moving = await step(p, 16);
  assert.ok(moving.input.x > 0.9 && moving.input.y > 0.9 && moving.speed > 0);
  assert.ok(Math.abs(moving.yaw - initial) > 0.1);
  if (cdp) await send('touchCancel', []);
  else await send('pointercancel', points);
  const stopped = await step(p);
  assert.equal(stopped.input.x, 0);
  assert.equal(stopped.input.y, 0);

  await p.tap('#pause');
  await p.tap('#journal .openSettings');
  await p.getByLabel('Left-handed touch layout').check();
  await p.tap('#done');
  await p.tap('#resume');
  for (const [width, height] of [
    [852, 393],
    [932, 430],
    [390, 844],
    [768, 1024],
  ]) {
    await p.setViewportSize({ width, height });
    const gas = await center(p, 'gas');
    assert.ok(gas.x < width / 2);
    for (const id of ['drive', 'brake', 'recenter', 'handbrake', 'camera', 'pause']) await center(p, id);
  }
  await p.tap('#pause');
  await p.tap('#recover');
  await p.tap('#drive');
  assert.equal((await step(p)).driving, false);
  // Repeat with the mirrored layout on a portrait phone. A cancelled
  // gesture must release the fingers and leave the next trigger usable.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.tap('#aim');
  const mirrored = await step(p);
  const first = { id: 41, x: 130, y: 420 },
    second = { id: 42, x: 260, y: 420 };
  await down(first);
  await down(second, [first]);
  first.x = 65;
  second.x = 325;
  await move([first, second]);
  await waitPower(mirrored.zoom * 2);
  if (cdp) await send('touchCancel', []);
  else await send('pointercancel', [first, second]);
  assert.equal(await p.evaluate(() => document.documentElement.hasAttribute('data-pinch')), false);
  assert.equal((await step(p, 5)).ammo, mirrored.ammo);
  assert.equal(await p.evaluate(() => window.visualViewport.scale), 1);
  await p.tap('#aim');
  await p.setViewportSize({ width: 768, height: 1024 });
  await p.evaluate(() => dbg.startRaid());
  await p.tap('#swap');
  await p.tap('#aim');
  for (const id of ['aim', 'fire', 'reload', 'swap', 'crouch', 'bino', 'zoomIn', 'zoomOut'])
    await center(p, id);
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal((await step(p)).mode, 'pause');
  await p.tap('#quit');
  assert.equal((await step(p)).mode, 'menu');
  await p.tap('#trialMode');
  await p.tap('#go');
  assert.ok((await step(p)).driving);
  await p.waitForSelector('#drive', { state: 'hidden' });
  await p.tap('#pause');
  await p.tap('#retryRun');
  assert.equal(await p.evaluate(() => dbg.trial.status), 'Accelerate to start');
  await p.tap('#pause');
  await p.tap('#quit');
  await p.tap('#continue');
  const saved = await step(p);
  assert.equal(saved.mode, 'play');
  assert.equal(saved.driving, false, 'Ridge Run overwrote the saved Safari expedition');
  await p.close();
}

(async () => {
  for (const engine of [chromium, webkit]) {
    if (process.env.ENGINE && process.env.ENGINE !== engine.name()) continue;
    const options =
      engine === chromium
        ? { executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] }
        : { executablePath: process.env.WEBKIT_PATH };
    const browser = await engine.launch(options);
    try {
      await desktop(browser, engine);
      await mobile(browser, engine);
      assert.deepEqual(errors, []);
      console.log(engine.name(), 'controls passed');
    } finally {
      await browser.close();
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
