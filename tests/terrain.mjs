import { course, createTimer } from '../docs/js/trial.js';
import { createChassis } from '../docs/js/chassis.js';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from '../docs/lib/three.module.min.js';
import { models, unpack } from '../docs/js/assets.js';
import { colliders, boom, collide, buildWorld } from '../docs/js/world.js';
import {
  ground,
  riverX,
  roadDistance,
  roadMask,
  surfaceAt,
  hash,
  SIZE,
  ROAD_PATHS,
  LANDMARKS,
  WATER,
} from '../docs/js/terrain.js';
import { createAtmosphere } from '../docs/js/atmosphere.js';
import { wetness, SUN, tex } from '../docs/js/materials.js';

function makeScene() {
  for (const name of ['rock', 'acacia', 'olive']) {
    const b = readFileSync(new URL('../docs/assets/' + name + '.bin', import.meta.url));
    models[name] = unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  for (const name of [
    'acacia0',
    'acacia1',
    'olive0',
    'olive1',
    'leaves',
    'bush',
    'fern',
    'rock',
    'rockN',
    'grass',
  ])
    tex[name] = new THREE.Texture();
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog();
  const world = buildWorld(scene);
  world.update(new THREE.Vector3(0, 0, 0), 'low');
  return scene;
}

test('roads, map centreline, ford depths and collider clearance agree', () => {
  makeScene();
  assert.ok(colliders.length > 500);
  for (const c of colliders) {
    assert.ok(roadDistance(c.x, c.z) - c.r > 3, 'solid geometry blocks a road');
  }
  const n = 2048;
  const field = roadMask(n);
  for (const path of ROAD_PATHS)
    for (const [x, z] of path) {
      assert.ok(roadDistance(x, z) < 0.0001);
      const u = Math.floor((x / SIZE + 0.5) * n),
        v = Math.floor((z / SIZE + 0.5) * n);
      assert.ok(field[v * n + u] / 51 < 0.3, 'road texture drifts off route');
    }
  const fords = LANDMARKS.filter((o) => Math.abs(o.x - riverX(o.z)) < 2);
  assert.equal(fords.length, 2);
  for (const { x, z } of fords) {
    assert.equal(surfaceAt(x, z), 'water');
    assert.ok(ground(x, z) > WATER - 0.6);
  }
  assert.ok(ground(riverX(0), 0) < WATER - 1, 'river remains deep away from crossings');
});

test('grid ray traversal checks the far side of cover and sees over it', () => {
  if (!colliders.length) makeScene();
  for (let i = 0; i < 500; i++) {
    const p = { x: hash(i, 12) * 550 - 275, z: hash(i, 11) * 550 - 275 };
    const a = hash(i, 10) * Math.PI * 2,
      dx = Math.sin(a),
      dz = Math.cos(a);
    const actual = boom(p, dx, dz, 260);
    let expected = 260;
    // Independent full-scene reference, deliberately without acceleration.
    for (const c of colliders) {
      const x = c.x - p.x,
        z = c.z - p.z,
        dist = dx * x + dz * z;
      const perpendicular2 = x * x + z * z - dist * dist,
        radius = c.r + 0.22;
      if (dist <= 0 || perpendicular2 >= radius * radius) continue;
      expected = Math.min(expected, Math.max(0.35, dist - Math.sqrt(radius * radius - perpendicular2)));
    }
    assert.ok(Math.abs(actual - expected) < 1e-5);
    assert.equal(boom({ ...p, y: 100 }, dx, dz, 260, 100), 260);
  }
  const p = { x: -11, z: 9 };
  assert.equal(collide(p, 0.25), true);
  assert.ok(Math.hypot(p.x + 11, p.z - 9) > 2.4);
});

test('weather changes lighting, grip and visibility over time', () => {
  const scene = new THREE.Scene(),
    sun = new THREE.DirectionalLight();
  scene.add(new THREE.HemisphereLight());
  scene.fog = new THREE.Fog();
  const weather = createAtmosphere(scene, sun, {});
  const advance = (n) => {
    for (let i = 0; i < n * 60; i++) weather.update(1 / 60, new THREE.Vector3(), 'high');
  };
  weather.setHour(12);
  advance(1);
  const noon = sun.intensity,
    clear = scene.fog.far;
  weather.setWeather('rain');
  advance(20);
  assert.ok(weather.rain > 0.9 && wetness.value > 0.9);
  assert.ok(sun.intensity < noon && scene.fog.far < clear);
  assert.ok(Math.abs(SUN.length() - 1) < 0.0001);
  weather.setWeather('clear');
  advance(6);
  assert.ok(weather.rain < 0.01 && wetness.value > 0.6, 'road remains damp');
  weather.setHour(23.99);
  advance(3);
  assert.equal(weather.phase, 'night');
  assert.ok(weather.hour < 1);
  weather.reset();
  assert.equal(wetness.value, 0);
  assert.equal(weather.phase, 'dawn');
});

test('drive all four tracks and both fords at 60 Hz with scenery collisions enabled', () => {
  if (!colliders.length) makeScene();
  const root = new THREE.Group(),
    radius = 0.388;
  const wheels = [1, -1, 1, -1].map((side, i) => {
    const h = new THREE.Group();
    h.position.set(side * 0.791, radius, i < 2 ? 1.448 : -1.447);
    return { h, side, m: new THREE.Group() };
  });
  const car = { p: root.position };
  const chassis = createChassis(
    car,
    { wheels, root, radius },
    { ground, collide, surfaceAt, water: WATER, wetness: { value: 0 } },
  );
  const store = new Map(),
    timer = createTimer(course(), store);
  timer.clear(true);
  let crossings = 0;
  for (const path of ROAD_PATHS) {
    const [[x, z], [u, v]] = path;
    car.p.set(x, ground(x, z), z);
    car.yaw = Math.atan2(u - x, v - z);
    chassis.reset();
    let i = 1,
      wasWet = false;
    for (let tick = 0; tick < 60 * 180 && i < path.length; tick++) {
      // Follow the centreline with a six metre look-ahead and target 36 km/h.
      const dx = path[i][0] - car.p.x,
        dz = path[i][1] - car.p.z;
      if (Math.hypot(dx, dz) < (i === path.length - 1 ? (path === ROAD_PATHS[0] ? 0.3 : 1.5) : 6)) {
        i++;
        continue;
      }
      const angle = Math.atan2(dx, dz) - car.yaw;
      const steer = -Math.atan2(Math.sin(angle), Math.cos(angle)) * 2.2;
      chassis.drive(1 / 60, Math.max(0, (10.4 - car.v) * 0.55), steer, false);
      chassis.pose(1 / 60, true);
      if (path === ROAD_PATHS[0]) timer.tick(1 / 60, car);
      assert.equal(car.impact, 0);
      assert.ok(roadDistance(car.p.x, car.p.z) < 3, 'truck left trail');
      if (!wasWet && car.surface === 'water') crossings++;
      wasWet = car.surface === 'water';
    }
    assert.equal(i, path.length, 'stuck before final waypoint');
    if (path === ROAD_PATHS[0]) {
      for (let j = 0; j < 8; j++) {
        chassis.drive(1 / 60, 0, 0, false);
        chassis.pose(1 / 60, true);
        timer.tick(1 / 60, car);
      }
      assert.equal(timer.passed, 18);
      assert.ok(timer.result);
      assert.equal(timer.result, createTimer(course(), store).record);
    }
  }
  assert.equal(crossings, 2);
});
