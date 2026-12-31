import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChassis } from '../docs/js/chassis.js';
import { ground, surfaceAt, WATER } from '../docs/js/terrain.js';
import { createVehicle } from '../docs/js/vehicle.js';
import { Group, Scene, Mesh, BoxGeometry, MeshStandardMaterial } from '../docs/lib/three.module.min.js';
import { fixedClock } from '../docs/js/simulation.js';

const dt = 1 / 60;
function rig(options = {}) {
  const radius = 0.388;
  const root = new Group();
  const wheels = [1, -1, 1, -1].map((side, i) => {
    const h = new Group(),
      m = new Group();
    h.position.set(0.791 * side, radius, i < 2 ? 1.448 : -1.447);
    h.add(m);
    root.add(h);
    return { h, m, side };
  });
  const truck = { radius, root, wheels };
  const car = { p: root.position, yaw: 0 };
  const chassis = createChassis(car, truck, {
    ground: () => 0,
    surfaceAt: () => 'dirt',
    water: WATER,
    wetness: { value: 0 },
    collide: () => false,
    ...options,
  });
  function run(ticks, pedal = 0, steer = 0, handbrake = false) {
    for (let i = 0; i < ticks; i++) {
      chassis.drive(dt, pedal, steer, handbrake);
      chassis.pose(dt, true);
    }
    return car;
  }
  chassis.reset();
  return { car, truck, chassis, run };
}

test('throttle, coasting, brake hold, reverse, stop and park', () => {
  const { car, run, chassis } = rig();
  run(120, 1);
  assert.ok(car.v > 13 && car.v < 17 && car.pitch < 0);
  const peak = car.v;
  run(12);
  assert.ok(car.v < peak && car.v > peak - 2);
  run(15, -1);
  assert.ok(car.braking && car.pitch > 0);
  for (let i = 0; i < 80 && car.v > 0; ++i) run(1, -1);
  assert.equal(car.v, 0);
  assert.equal(run(12, -1).v, 0);
  run(65, -1);
  assert.ok(car.gear === 'R' && car.v < -3);
  run(90, 1);
  assert.ok(car.gear === 'D' && car.v > 0);
  chassis.pose(dt, false);
  assert.equal(car.gear, 'N');
  assert.equal(car.v, 0);
});

test('turning radius, reverse steering, recenter, suspension roll and Ackermann', () => {
  const { truck, car, run } = rig();
  run(65, 1, 1);
  assert.ok(car.yaw < -0.4 && car.p.x < -1 && car.roll < -0.015);
  const [left, right] = truck.wheels;
  assert.ok(right.h.rotation.y < left.h.rotation.y && left.h.rotation.y < 0);
  const slow = Math.abs(right.h.rotation.y);
  run(360, 1, 1);
  assert.ok(Math.abs(right.h.rotation.y) < slow / 2);
  assert.ok(Math.abs(car.roll) < 0.09 && car.grounded);
  run(60, 1);
  assert.ok(Math.abs(car.steer) < 0.001 && Math.abs(car.yawRate) < 0.01);
  const reverse = rig().run(120, -1, 1);
  assert.ok(reverse.yaw > 0 && reverse.p.z < 0);
});

test('handbrake locks rear wheels and increases slip without adding energy', () => {
  const { run, car, truck } = rig();
  run(180, 1);
  run(30, 1, -1);
  const speed = car.v;
  const slip = car.slip;
  const rear = truck.wheels[2].m.rotation.x;
  run(26, 1, -1, true);
  assert.equal(truck.wheels[2].m.rotation.x, rear);
  assert.ok(car.slip > slip + 0.35);
  assert.ok(Math.hypot(car.v, car.lateral) < speed);
  run(180, 0, -1, true);
  assert.ok(Math.hypot(car.v, car.lateral) < 0.01);
});

test('surfaces and slope affect handling', () => {
  const drive = (options) => rig(options).run(150, 1).v;
  const base = drive();
  assert.ok(drive({ ground: (_, z) => 0.2 * z }) < base);
  assert.ok(drive({ ground: (_, z) => -0.2 * z }) > base);
  assert.ok(drive({ surfaceAt: () => 'mud' }) < base);
  assert.ok(drive({ ground: () => -3, surfaceAt: () => 'water' }) < base * 0.5);
  const wet = rig({ wetness: { value: 1 } }).run(180, 1, 0.8);
  assert.ok(wet.slip > rig().run(180, 1, 0.8).slip);
});

test('each tyre contacts the ground, recovers from a drop and does not sink', () => {
  const { car, chassis, truck, run } = rig({
    ground: (x, z) => (z > 6 ? -1 : x > 0 && z > 0 ? 0.12 : 0),
  });
  run(120);
  const [fl, fr, rl, rr] = chassis.corners;
  assert.ok(fl.h.position.y > fr.h.position.y && rr.h.position.y > rl.h.position.y);
  let landing = 0,
    airborne = false;
  car.v = 18;
  for (let i = 0; i < 150; ++i) {
    run(1, 1);
    airborne ||= !car.grounded;
    landing = Math.max(landing, car.landing);
    truck.root.updateMatrixWorld();
    for (const w of chassis.corners) {
      assert.ok(w.h.matrixWorld.elements[13] - truck.radius >= w.floor - 1e-6);
    }
  }
  assert.ok(airborne && landing > 1);
  assert.ok(car.grounded && Math.abs(car.y + 1) < 0.02);
});

test('barrier resolves head-on impact, preserves tangential speed, recovery clears motion', () => {
  const collide = (p, r) => {
    if (p.z <= 28 - r) return false;
    p.z = 28 - r;
    return true;
  };
  const { run, car, chassis } = rig({ collide });
  let peak = 0;
  for (let i = 0; i < 220; ++i) {
    run(1, 1);
    peak = Math.max(car.impact, peak);
    assert.ok(car.p.z < 26);
  }
  assert.ok(peak > 12 && car.v === 0);
  const stopped = car.p.z;
  chassis.recover();
  assert.ok(car.p.z < stopped - 4 && car.p.z > 1 && car.v === 0 && car.grounded);
  car.yaw = 0.77;
  run(180, 1);
  assert.ok(car.p.x > 21 && car.p.z < 27 && car.v > 4);
});

test('same terrain path at 30, 60, 90 and 120 Hz with bounded motion', () => {
  function sample(hz) {
    const { car, run } = rig({ ground, surfaceAt });
    let tick = 0;
    const clock = fixedClock(() => {
      tick++;
      run(1, 1, Math.sin(tick * 0.021), tick % 380 < 15);
      assert.ok(
        Math.abs(car.v) < 27.1 &&
          Math.abs(car.pitch) < 0.68 &&
          Math.abs(car.roll) < 0.68 &&
          Math.abs(car.y - ground(car.p.x, car.p.z)) < 2,
      );
    });
    for (let i = 0; i < hz * 18; ++i) clock.advance(1 / hz);
    assert.equal(tick, 1080);
    return car;
  }
  const nominal = sample(60);
  for (const hz of [30, 90, 120]) assert.deepEqual(sample(hz), nominal);
});

test('real world collision, pooled particle budget and reset', () => {
  const { truck, car } = rig();
  const scene = new Scene();
  truck.tilt = new Group();
  truck.root.add(truck.tilt);
  const atlas = new MeshStandardMaterial();
  const body = new Mesh(new BoxGeometry(), Array(4).fill(atlas));
  truck.tilt.add(body);
  const vehicle = createVehicle(car, truck, scene);
  assert.notEqual(body.material[3], atlas);
  const cargo = truck.tilt.getObjectByName('Expedition kit');
  cargo.geometry.computeBoundingBox();
  const { min, max } = cargo.geometry.boundingBox;
  assert.ok(min.x > -0.685 && max.x < 0.685 && min.z > -2.4 && max.z < -0.75);
  assert.ok(min.y > 0.72 && max.y < 1.74);
  car.yaw = -0.5;
  vehicle.reset();
  for (let i = 0; i < 1800; ++i) {
    vehicle.drive(dt, 1, 0, false);
    vehicle.pose(dt, true);
    assert.ok(Math.hypot(car.p.x, car.p.z) < 330);
  }
  assert.equal(scene.children.length, 2);
  for (const mesh of scene.children) {
    assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  }
  vehicle.recover();
  assert.ok(scene.children.every((mesh) => !mesh.visible && mesh.count === 0));
});
