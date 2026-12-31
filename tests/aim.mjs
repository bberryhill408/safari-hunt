import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, PerspectiveCamera, Vector3, Ray, Sphere } from '../docs/lib/three.module.min.js';
import { createCamera, lensFov } from '../docs/js/camera.js';
import { createSight } from '../docs/js/sight.js';
import { ground } from '../docs/js/world.js';

function setup(input = {}) {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.15, 1000);
  const man = { p: new Vector3(0, 10, 0), yaw: 0 };
  const gun = { kind: 'rifle', aim: false };
  const cam = createCamera(
    camera,
    man,
    { v: 0 },
    gun,
    { driving: false, focus: man.p },
    { fov: 60, motion: 1, distance: 1 },
    input,
  );
  const tick = (steps = 1) => {
    for (let i = 0; i < steps; i++) cam.move(1 / 60, false, i / 60);
    camera.updateMatrixWorld();
  };
  cam.pitch = 0;
  tick(120);
  return { camera, cam, gun, tick };
}

test('the dot stays on the same nearby point through scope entry, zoom and exit', () => {
  const { camera, cam, gun, tick } = setup();
  const point = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), 10);
  for (const aiming of [true, false]) {
    gun.aim = aiming;
    for (let i = 0; i < 60; i++) {
      if (i % 10 === 0) cam.zoomBy(1);
      tick();
      const { x, y } = point.clone().project(camera);
      assert.ok(Math.hypot(x, y) < 1e-5);
    }
    assert.equal(cam.zoom, aiming ? 8 : 1);
    assert.ok(Math.abs(camera.fov - lensFov(cam.zoom)) < 0.02);
  }
  gun.optics = true;
  assert.equal(cam.zoom, 3);
  gun.optics = false;
  gun.aim = true;
  assert.equal(cam.zoom, 8);
  gun.kind = 'ar15';
  assert.equal(cam.zoom, 1.5);
  cam.reset();
  gun.kind = 'rifle';
  assert.equal(cam.zoom, 3);
});

test('one small input moves the same fraction of the view at each power', () => {
  const { cam, gun } = setup();
  gun.aim = true;
  const travel = [];
  for (let i = 0; i < 5; i++) {
    const before = cam.yaw;
    cam.look(2, 0);
    travel.push(Math.tan(before - cam.yaw) / Math.tan((lensFov(cam.zoom) * Math.PI) / 360));
    cam.zoomBy(1);
  }
  assert.ok(Math.max(...travel) / Math.min(...travel) < 1.001);
});

function subject(x, y, z) {
  const tilt = new Object3D();
  tilt.position.set(x, y, z);
  const sphere = new Sphere(tilt.position, 0.25);
  return {
    tilt,
    root: tilt,
    p: tilt.position,
    model: { body: [0, 0] },
    length: 1,
    hit(o, d) {
      const q = new Ray(o, d).intersectSphere(sphere, new Vector3());
      return q ? { t: o.distanceTo(q) } : null;
    },
  };
}
const raid = { alive: [], hit: () => null };
test('touch assist settles once on a visible near miss and yields immediately to manual input', () => {
  const { camera, cam, gun, tick } = setup();
  const a = subject(camera.position.x + 1, camera.position.y, 28);
  const sight = createSight(camera, { all: [a] }, raid);
  assert.equal(sight.aimAt().hit, null);
  assert.equal(sight.assist(8), null);
  gun.aim = true;
  cam.correction = sight.assist(cam.zoom, cam.now);
  assert.ok(cam.correction);
  tick(10);
  assert.equal(cam.correction, null);
  assert.equal(sight.aimAt().hit.a, a);
  assert.equal(sight.assist(cam.zoom, cam.now), null);
  cam.correction = { yaw: 0.04, pitch: 0.01, remaining: 1 };
  cam.look(1, -1);
  const yaw = cam.yaw;
  tick(30);
  assert.equal(cam.correction, null);
  assert.equal(cam.yaw, yaw);
});
test('assist rejects hidden, fallen, and terrain-occluded subjects', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, ground(0, 0) + 2, 0);
  const a = subject(0.6, ground(0, 22) - 3, 22);
  const sight = createSight(camera, { all: [a] }, raid);
  camera.lookAt(0, a.p.y, 22);
  assert.equal(sight.assist(3), null);
  a.p.y = 10;
  camera.lookAt(0, a.p.y, 22);
  assert.ok(sight.assist(3));
  a.root.visible = false;
  assert.equal(sight.assist(3), null);
  a.root.visible = true;
  a.dead = 1;
  assert.equal(sight.assist(3), null);
});

test('an off-centre desktop point and shot stay under the cursor through zoom and release', () => {
  const cursor = { x: 0.43, y: 0.21 };
  const { camera, cam, gun, tick } = setup({ cursor });
  const sight = createSight(camera, { all: [] }, { hit: () => null });
  const point = new Vector3(cursor.x, cursor.y, 0.5).unproject(camera);
  const direction = point.clone().sub(camera.position).normalize();
  for (const aiming of [true, false]) {
    gun.aim = aiming;
    for (let i = 0; i < 60; i++) {
      if (i % 10 === 0) cam.zoomBy(1);
      tick();
      const { x, y } = point.clone().project(camera);
      assert.ok(Math.hypot(x - cursor.x, y - cursor.y) < 1e-5);
      sight.aimAt(0, cursor);
      assert.ok(sight.ray.d.distanceTo(direction) < 1e-5);
    }
  }
  assert.equal(camera.view.enabled, false);
});
