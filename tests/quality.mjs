import test from 'node:test';
import { strict as assert } from 'node:assert';
import { autoQuality } from '../docs/js/quality.js';

const run = (p, n, fps) => Array.from({ length: n }, () => p.sample(fps)).filter(Boolean);

test('30 Hz phone retains the full Auto image and ignores isolated hitches', () => {
  const p = autoQuality(true, 3);
  assert.deepEqual(p.start, ['medium', 1.75]);
  assert.deepEqual(run(p, 60, 30), []);
  assert.deepEqual(run(p, 2, 17), []);
  assert.deepEqual(run(p, 10, 29.6), []);
});

test('sustained overload backs off pixels before detail and recovers with headroom', () => {
  const p = autoQuality(true, 2);
  assert.deepEqual(run(p, 60, 21), [
    ['medium', 1.25],
    ['low', 1],
  ]);
  assert.deepEqual(run(p, 11, 60), []);
  assert.deepEqual(run(p, 60, 60), [
    ['medium', 1.25],
    ['medium', 1.75],
  ]);
  const d = autoQuality(false, 1);
  assert.deepEqual(d.start, ['high', 1.75]);
  assert.deepEqual(run(d, 10, 20), [
    ['medium', 1.75],
    ['low', 1],
  ]);
  assert.deepEqual(run(d, 30, 56), [
    ['medium', 1.75],
    ['high', 1.75],
  ]);
});
