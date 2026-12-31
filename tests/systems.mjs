import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedClock, angleDelta, TICK, interpolator } from '../docs/js/simulation.js';
import { Object3D } from '../docs/lib/three.module.min.js';
import { loadExpedition, checkpoint, createLog } from '../docs/js/expedition.js';
import { createSight } from '../docs/js/sight.js';
import { PerspectiveCamera } from '../docs/lib/three.module.min.js';

test('the simulation advances in identical ticks at 30/60/90/120 Hz and limits stalls', () => {
  for (const hz of [30, 60, 90, 120]) {
    let count = 0;
    const clock = fixedClock((dt) => {
      assert.equal(dt, TICK);
      count++;
    });
    for (let i = 0; i < 10 * hz; i++) clock.advance(1 / hz);
    assert.equal(count, 600);
    clock.advance(10);
    assert.equal(count, 608);
  }
  assert.ok(Math.abs(angleDelta(Math.PI - 0.01, -Math.PI + 0.01) + 0.02) < 0.0001);
});
test('render interpolation restores authoritative transforms including after failure', () => {
  const p = new Object3D(),
    motion = interpolator([p]);
  motion.before();
  p.position.x = 2;
  assert.throws(
    () =>
      motion.render(0.25, () => {
        assert.equal(p.position.x, 0.5);
        throw Error('test');
      }),
    /test/,
  );
  assert.equal(p.position.x, 2);
});
test('compressed camera still sees close wildlife', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 3, 0);
  const animal = {
    root: { visible: true },
    p: camera.position.clone(),
    length: 2,
    hit: (o) => (o.distanceTo(camera.position) < 0.2 ? { t: 1.2 } : null),
  };
  const sight = createSight(camera, { all: [animal] }, { hit: () => null });
  assert.equal(sight.aimAt().hit.a, animal);
});
test('checkpoint is versioned, validated, and survives storage failure', () => {
  let data;
  globalThis.localStorage = {
    getItem: () => data,
    setItem: (_, v) => (data = v),
    removeItem: () => (data = null),
  };
  const valid = {
    v: 1,
    car: [2, 2, 0],
    man: [3, 1, 0],
    score: 0,
    kills: 0,
    record: 0,
    hp: 90,
    raidCount: 0,
    ammo: 4,
    hour: 8,
    places: [],
    photos: ['lion'],
    distance: 3,
    bag: [],
    down: [],
  };
  assert.ok(checkpoint(valid));
  assert.deepEqual(loadExpedition(), valid);
  assert.ok(createLog(loadExpedition()).photos.has('lion'));
  for (const bad of [
    { car: [2, 999, 0] },
    { photos: ['bogus'] },
    { v: 2 },
    { hp: null },
    { pin: { x: 1 } },
  ]) {
    checkpoint({ ...valid, ...bad });
    assert.equal(loadExpedition(), null);
  }
  data = 'broken';
  assert.equal(loadExpedition(), null);
  globalThis.localStorage = null;
  assert.equal(checkpoint(valid), false);
});
