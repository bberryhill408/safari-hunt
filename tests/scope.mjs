import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Object3D } from '../docs/lib/three.module.min.js';
import { resetPull, steerScope } from '../docs/js/scope.js';
import { interpolator, fixedClock, TICK } from '../docs/js/simulation.js';
import { lensFov } from '../docs/js/camera.js';

function pull(dx, dy, zoom = 35, x = 420, y = 195) {
  const p = { x, y };
  resetPull(p);
  p.x += dx;
  p.y += dy;
  for (let i = 0; i < 40; i++) steerScope(p, zoom, 844, 390, TICK);
  return p;
}

test('a tracking pull covers walking and running speeds before a fast 360° sweep', () => {
  for (const zoom of [1, 3, 8, 16, 25, 35]) {
    const fine = pull(19, 0, zoom);
    assert.equal(fine.pan, 0);
    let last = 0;
    for (let x = 24; x <= 164; x++) {
      const p = pull(x, 0, zoom);
      assert.ok(p.pan >= last);
      assert.equal(p.tilt, 0);
      assert.ok(p.pan === -pull(-x, 0, zoom).pan);
      last = p.pan;
    }
    assert.ok(last * 2.5 > 2 * Math.PI);
  }
  // The angular speed in radians/s of a broadside crossing is speed / distance.
  for (const speed of [1.2, 4.5, 9.5, 13, 18]) {
    const rate = speed / 124;
    let closest = Infinity;
    for (let x = 24; x <= 130; x++) closest = Math.min(closest, Math.abs(rate - pull(x, 0).pan));
    assert.ok(closest < 0.003, 'no usable speed for ' + speed + ' m/s');
  }
  assert.ok(pull(110, 0).pan / pull(100, 0).pan < 1.5);
  assert.ok(pull(100, 0, 3).pan > pull(100, 0, 35).pan);
});

test('diagonal motion remains continuous across the old axis switch and stops at neutral', () => {
  for (const angle of [0.97, 0.98, 0.99, 1]) {
    const x = 100 * Math.cos(angle),
      y = 100 * Math.sin(angle);
    const a = pull(x, y),
      b = pull(x, y + 1);
    assert.ok(a.pan > 0 && a.tilt > 0);
    assert.ok(Math.hypot(a.pan - b.pan, a.tilt - b.tilt) < 0.01);
  }
  const p = pull(170, 0);
  p.x = p.startX - 105;
  steerScope(p, 35, 844, 390, TICK);
  assert.ok(p.pan < 0);
  p.x = p.startX;
  steerScope(p, 35, 844, 390, TICK);
  assert.equal(p.pan, 0);
  assert.ok(pull(55, 0, 35, 783, 335).pan > 2);
  assert.equal(pull(0, -123).tilt, -pull(0, 123).tilt);
});

test('30, 60, 90 and 120 Hz show continuous poses and zoom without changing the simulation', () => {
  for (const hz of [30, 60, 90, 120]) {
    const camera = new PerspectiveCamera(lensFov(3), 2, 0.15, 1000),
      root = new Object3D(),
      tilt = new Object3D(),
      bone = new Object3D();
    const animal = { root, tilt, bones: [bone], near: true };
    const motion = interpolator([camera, root], [animal]);
    const sim = fixedClock((dt) => {
      motion.before(true);
      camera.rotation.y += dt;
      camera.fov *= Math.exp(-dt);
      root.position.x += 13 * dt;
      tilt.position.y += dt * 0.1;
      bone.rotation.x += dt * 0.2;
    });
    motion.before(true);
    sim.advance(TICK);
    for (let i = 1; i <= hz; i++) {
      const alpha = sim.advance(1 / hz);
      const fov = camera.fov,
        pos = root.position.x;
      motion.render(alpha, () => {
        const t = i / hz;
        assert.ok(Math.abs(root.position.x - 13 * t) < 1e-6);
        assert.ok(Math.abs(camera.rotation.y - t) < 1e-6);
        assert.ok(Math.abs(camera.fov - lensFov(3) * Math.exp(-t)) < 1e-6);
        assert.ok(Math.abs(tilt.position.y - 0.1 * t) < 1e-6);
        assert.ok(Math.abs(bone.rotation.x - 0.2 * t) < 1e-6);
      });
      assert.equal(root.position.x, pos);
      assert.equal(camera.fov, fov);
    }
  }
});
