import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, PerspectiveCamera, Vector3, Ray, Sphere } from '../docs/lib/three.module.min.js';
import { createCamera, lensFov } from '../docs/js/camera.js';
import { createSight } from '../docs/js/sight.js';
import { fixedClock, TICK } from '../docs/js/simulation.js';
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
      if (i < 36 && i % 3 === 0) cam.zoomBy(1);
      tick();
      const { x, y } = point.clone().project(camera);
      assert.ok(Math.hypot(x, y) < 1e-5);
    }
    assert.equal(cam.zoom, aiming ? 35 : 1);
    assert.ok(Math.abs(camera.fov - lensFov(cam.zoom)) < 0.02);
  }
  gun.optics = true;
  assert.equal(cam.zoom, 3);
  gun.optics = false;
  gun.aim = true;
  assert.equal(cam.zoom, 35);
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
      if (i < 36 && i % 3 === 0) cam.zoomBy(1);
      tick();
      const { x, y } = point.clone().project(camera);
      assert.ok(Math.hypot(x - cursor.x, y - cursor.y) < 1e-5);
      sight.aimAt(0, cursor);
      assert.ok(sight.ray.d.distanceTo(direction) < 1e-5);
    }
  }
  assert.equal(camera.view.enabled, false);
});

test('pinch powers clamp, step to the next mark, and preserve the centre of the glass', () => {
  const { cam, camera, gun, tick } = setup({ touch: true });
  gun.aim = true;
  tick(45);
  const spot = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), 42);
  for (const [request, expected] of [
    [0.08, 1],
    [1, 1],
    [3.54, 3.54],
    [13.5, 13.5],
    [370, 35],
    [NaN, 35],
  ]) {
    cam.setZoom(request);
    tick(42);
    assert.equal(cam.zoom, expected);
    assert.ok(Math.abs(camera.fov - lensFov(expected)) < 0.01);
    assert.ok(spot.clone().project(camera).setZ(0).length() < 1e-6);
  }
  assert.equal(cam.zoomFraction, 1);
  cam.setZoom(7.42);
  cam.zoomBy(-1);
  assert.equal(cam.zoom, 6);
  cam.setZoom(7.42);
  cam.zoomBy(1);
  assert.equal(cam.zoom, 8);
  cam.setZoom(31.47);
  gun.aim = false;
  assert.equal(cam.zoom, 1);
  gun.aim = true;
  assert.equal(cam.zoom, 31.47);
  cam.setZoom(1);
  assert.equal(cam.zoomFraction, 0);
});

test('thumb precision and the shot direction match across aspect ratios after multiple turns', () => {
  const { cam, camera, gun, tick } = setup({ touch: true });
  const sight = createSight(camera, { all: [] }, raid);
  gun.aim = true;
  cam.rotate(-Math.PI * 5 + 0.3, 0.02);
  for (const height of [390, 844]) {
    camera.aspect = height === 390 ? 844 / 390 : 390 / 844;
    camera.updateProjectionMatrix();
    for (const power of [1, 3.3, 8, 35]) {
      cam.setZoom(power);
      tick(45);
      const spot = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), 130);
      const shortEdge = height * Math.min(1, camera.aspect);
      const angularRadius = (Math.tan((camera.fov * Math.PI) / 360) * shortEdge) / height;
      assert.ok(Math.abs(angularRadius - Math.tan(Math.PI / 6) / power) < 1e-5);
      cam.dragScope(8, -4, shortEdge);
      tick();
      const { x, y } = spot.clone().project(camera);
      assert.ok(Math.abs(x * camera.aspect * height * 0.5 + 8) < 0.25);
      assert.ok(Math.abs(y * height * 0.5 + 4) < 0.25);
      sight.aimAt(0);
      assert.ok(sight.ray.d.distanceTo(camera.getWorldDirection(new Vector3())) < 1e-6);
      assert.ok(Math.abs(Math.cos(cam.yaw - Math.atan2(sight.ray.d.x, sight.ray.d.z)) - 1) < 1e-6);
    }
  }
});

test('a small drag just after rapidly widening the view never jumps across the glass', () => {
  const { cam, camera, gun, tick } = setup({ touch: true });
  gun.aim = true;
  cam.setZoom(35);
  tick(40);
  cam.setZoom(1);
  const point = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), 130);
  cam.dragScope(6, 0, 390);
  tick();
  const travel = Math.abs(point.project(camera).x) * camera.aspect * 195;
  assert.ok(travel > 0 && travel <= 6.1);
});

test('desktop look remains precise throughout a fast 35× zoom-out', () => {
  const { cam, camera, gun, tick } = setup({ mouseLook: true });
  gun.aim = true;
  cam.setZoom(35);
  tick(60);
  cam.setZoom(1);
  for (let i = 0; i < 40; i++) {
    const start = cam.yaw;
    cam.look(1, 0);
    const screen = Math.tan(start - cam.yaw) / Math.tan((camera.fov * Math.PI) / 360);
    assert.ok(screen > 0.007 && screen < 0.008, 'one count should not jump between frames');
    tick();
  }
  assert.ok(Math.abs(camera.fov - 60) < 1e-6);
});

test('desktop turns depend on distance moved, independent of event batching', () => {
  const { cam, gun, tick } = setup({ mouseLook: true });
  gun.aim = true;
  for (const power of [1, 3, 12, 35]) {
    cam.setZoom(power);
    tick(50);
    const start = cam.yaw;
    cam.look(1800, 0);
    for (let i = 0; i < 180; i++) cam.look(-10, 0);
    assert.ok(Math.abs(cam.yaw - start) < 1e-10);
  }
});

test('large zoom requests and reversals keep the displayed power continuous and the crosshair fixed', () => {
  for (const input of [{ mouseLook: true }, { touch: true }]) {
    const { cam, camera, gun, tick } = setup(input);
    for (const aspect of [1.34, 390 / 844]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      gun.aim = true;
      cam.setZoom(3);
      tick(60);
      const point = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), 118);
      for (const [target, ticks] of [
        [25, 40],
        [35, 22],
        [1, 6],
        [35, 5],
        [1, 42],
        [35, 42],
      ]) {
        cam.setZoom(target);
        for (let i = 0; i < ticks; i++) {
          const before = cam.visibleZoom;
          tick();
          const power = cam.visibleZoom;
          const projected =
            camera.projectionMatrix.elements[5] / Math.sqrt(3) / (input.touch ? Math.min(1, aspect) : 1);
          assert.ok(Math.abs(projected - power) < 1e-5);
          assert.ok(
            Math.abs(Math.log(power / before)) < 0.144,
            'one step jumped from ' + before + ' to ' + power,
          );
          assert.ok(Math.abs(power - target) <= Math.abs(before - target) + 1e-6, 'wrong direction');
          assert.ok(point.clone().project(camera).setZ(0).length() < 1e-6);
        }
        if (ticks >= 22) assert.ok(Math.abs(cam.visibleZoom - target) < 0.001);
      }
    }
  }
});

test('a long frame catches up the simulation without skipping through the zoom', () => {
  const { cam, gun, tick } = setup({ touch: true });
  gun.aim = true;
  cam.setZoom(3);
  tick(60);
  let count = 0;
  const loop = fixedClock((dt, ticks) => {
    count++;
    cam.move(dt, false, count * dt, ticks);
  });
  for (const target of [35, 1]) {
    cam.setZoom(target);
    for (let frame = 0; frame < 24; frame++) {
      const power = cam.visibleZoom;
      loop.advance(8 * TICK);
      assert.ok(Math.abs(Math.log(cam.visibleZoom / power)) < 0.287);
    }
    assert.ok(Math.abs(cam.visibleZoom - target) < 0.001);
  }
  assert.equal(count, 384);
});

test('a thumb correction still moves the sight during a fast zoom in', () => {
  const { cam, gun, tick } = setup({ touch: true });
  gun.aim = true;
  tick(60);
  cam.setZoom(35);
  for (let i = 0; i < 24; i++) {
    const start = cam.yaw;
    const before = cam.visibleZoom;
    cam.dragScope(6, 0, 390);
    const pixels = (start - cam.yaw) * before * Math.sqrt(3) * 195;
    assert.ok(Math.abs(pixels - 6) < 0.001);
    tick();
  }
});
