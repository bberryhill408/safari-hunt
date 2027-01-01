import { extendRig } from '../docs/js/wildlife-rig.js';
import { readOcclusion } from '../docs/js/coat.js';
import { portraitMesh, packGeometry, restoreGeometry } from '../docs/js/portrait.js';
import { opticFocus } from '../docs/js/optics.js';
import { herdPlayback } from '../docs/js/herd-motion.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  Group,
  PerspectiveCamera,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Texture,
  Vector3,
} from '../docs/lib/three.module.min.js';
import { createAnimals } from '../docs/js/animals.js';
import { models, unpack } from '../docs/js/assets.js';
import { buildOstrich } from '../docs/js/ostrich.js';
import { SPECIES } from '../docs/js/species.js';

const shade = readOcclusion(readFileSync(new URL('../docs/assets/occlusion.bin', import.meta.url)));
for (const kind of [...Object.keys(SPECIES), 'lioness']) {
  if (kind === 'ostrich') continue;
  const data = readFileSync(new URL('../docs/assets/' + kind + '.bin', import.meta.url));
  models[kind] = unpack(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  shade(kind, models[kind]);
  extendRig(kind, models[kind]);
  models[kind].materials = [new MeshBasicMaterial()];
}
models.ostrich = buildOstrich(new Texture());
const animals = createAnimals(new Group());
const herd = animals.herds.find((h) => h.kind === 'elephant');
const dt = 1 / 60;
const game = { focus: new Vector3(0, 0, -180), over: true };
function elephant() {
  const [a] = herd.list;
  for (const other of herd.list) other.p.set(40, 0, 0);
  a.place();
  a.p.set(0, 0, 0);
  a.yaw = a.root.rotation.y = 0;
  a.t = 30;
  return a;
}

test('crowding turns distant elephants before they walk away from a neighbour', () => {
  const a = elephant(),
    b = herd.list[1];
  b.p.set(0, 0, 0.25);
  const before = a.p.distanceTo(b.p);
  for (let i = 0; i < 210; i++) {
    const x = a.p.x,
      z = a.p.z;
    a.update(dt, game);
    const forward = a.root.getWorldDirection(new Vector3());
    const dx = a.p.x - x,
      dz = a.p.z - z;
    assert.ok(dx * forward.x + dz * forward.z >= -1e-8, 'translated backwards');
    assert.ok(Math.hypot(dx, dz) <= a.spec.walk * dt + 1e-8, 'batched motion');
  }
  assert.ok(a.p.distanceTo(b.p) > before + 1);
});

test('visible grazing walks and runs move every tick across the detail boundary', () => {
  const a = elephant();
  a.goal = { x: 0, z: 25 };
  for (let i = 0; i < 90; i++) {
    const z = a.p.z;
    a.update(dt, game);
    assert.ok(a.p.z > z && a.p.z - z <= a.spec.walk * dt + 1e-8);
  }
  assert.equal(a.mesh.geometry, a.model.geos.far);
  a.set('flee', 10);
  a.jit = 0;
  for (let i = 0; i < 120; i++) {
    const z = a.p.z,
      phase = a.phase;
    a.update(dt, { ...game, zoom: i >= 60 ? 8 : 0, aimX: 0, aimZ: 1 });
    assert.ok(a.p.z > z && a.p.z - z <= a.spec.run * dt + 1e-8);
    assert.ok(a.phase > phase);
  }
  assert.equal(a.mesh.geometry, a.model.geos.near);
});

// Sample the actual skinned foot, rather than testing the animation formula.
function footZ(a, height = 0.24) {
  const { position, skinIndex } = a.mesh.geometry.attributes;
  a.root.updateMatrixWorld(true);
  const point = new Vector3();
  let count = 0,
    sum = 0;
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== 5 || position.getY(i) > height) continue;
    point.fromBufferAttribute(position, i);
    a.mesh.applyBoneTransform(i, point);
    sum += point.applyMatrix4(a.mesh.matrixWorld).z;
    count++;
  }
  return sum / count;
}
test('a planted elephant foot holds its ground on all three meshes', () => {
  const a = elephant();
  const { near, far } = a.model.geos;
  for (const geometry of [portraitMesh(near), near, far])
    for (const speed of [a.spec.walk, a.spec.run]) {
      a.detail(geometry !== far);
      a.mesh.geometry = geometry;
      a.gait = 1;
      a.phase = 0.2;
      a.speed = speed;
      a.animate(0, false);
      const start = footZ(a);
      for (let i = 0; i < 6; i++) {
        a.p.z += speed * dt;
        a.animate(dt, false);
      }
      assert.ok(Math.abs(footZ(a) - start) < 0.04);
    }
});

test('35× detail follows the local scope around the full circle', () => {
  const a = elephant();
  for (const yaw of [0, Math.PI, 2 * Math.PI, 5 * Math.PI]) {
    a.detailForView({ ...game, zoom: 35, aimX: Math.sin(yaw), aimZ: Math.cos(yaw) }, 180);
    assert.equal(a.near, Math.cos(yaw) > 0);
  }
});

test('every distant species moves forward through crowding, escape, and detail changes', () => {
  const sight = { ...game, zoom: 35, aimX: 0, aimZ: 1, sightRange: 320 };
  for (const kind of Object.keys(SPECIES)) {
    const a = animals.all.find((a) => a.kind === kind);
    const b = a.herd.list[1];
    a.place();
    a.p.set(0, 0, 0);
    a.yaw = a.root.rotation.y = 0;
    a.t = 30;
    a.temper = 1;
    for (const o of a.herd.list) if (o !== a) o.p.set(40, 0, 0);
    if (b) b.p.set(0, 0, 0.2);
    let maxSpeed = 0;
    for (let i = 0; i < 360; i++) {
      if (i === 100) {
        a.set('flee', 10);
        a.jit = 0;
        a.threat = new Vector3(-14, 0, -24);
      }
      sight.zoom = [1, 8, 12, 35][Math.floor(i / 30) % 4];
      const x = a.p.x,
        z = a.p.z;
      a.update(dt, sight);
      const dx = a.p.x - x,
        dz = a.p.z - z;
      const forward = a.root.getWorldDirection(new Vector3());
      const distance = Math.hypot(dx, dz);
      assert.ok(
        dx * forward.x + dz * forward.z >= distance * 0.95 - 1e-7,
        kind + ' slid sideways or backwards',
      );
      assert.ok(Math.abs(distance - a.speed * dt) < 1e-6, kind + ' stride did not match travel');
      assert.ok(distance <= a.spec.run * dt + 1e-6, kind + ' skipped a frame');
      assert.ok(
        a.legs.every((l) => Number.isFinite(l.rotation.x)),
        kind + ' invalid pose',
      );
      maxSpeed = Math.max(maxSpeed, a.speed);
    }
    assert.ok(maxSpeed > a.spec.run * 0.95, kind + ' never ran');
  }
});

test('a herd remains in the lens when crossing 260 m and disappears beyond the fog', () => {
  const a = elephant();
  const sight = { ...game, zoom: 35, aimX: 0, aimZ: 1, sightRange: 320 };
  for (const d of [259, 260, 261, 315, 321, 270]) {
    a.p.z = d - 180;
    a.detailForView(sight, d);
    assert.equal(a.root.visible, d < 320);
  }
  a.detailForView({ ...sight, aimZ: -1 }, 270);
  assert.equal(a.root.visible, false);
});

test('guest motion spans packet intervals, handles the angle seam, and stops on missing data', () => {
  const a = elephant(),
    play = herdPlayback([a]);
  const g = { ...game, zoom: 35, aimX: 0, aimZ: 1, sightRange: 320 };
  const packet = (serial, z, yaw) => ({ serial, herd: [[0, 0, z, yaw, 6, 0, 100, 0, 1, 0, 0]] });
  const first = packet(1, 0, Math.PI - 0.03);
  for (let i = 0; i < 10; i++) play(first, g, dt, i === 0);
  const steps = [];
  for (let n = 1; n <= 12; n++) {
    const frame = packet(n + 1, -n, n % 2 ? -Math.PI + 0.03 : Math.PI - 0.03);
    for (let i = 0; i < 10; i++) {
      const z = a.p.z;
      play(frame, g, dt, false);
      const travel = z - a.p.z;
      assert.ok(Math.cos(a.yaw) < -0.99);
      assert.ok(Math.abs(a.speed * dt - travel) < 1e-6);
      steps.push(travel);
    }
  }
  assert.ok(Math.min(...steps) > 0.095 && Math.max(...steps) < 0.105);
  const held = packet(13, -12, Math.PI);
  for (let i = 0; i < 15; i++) play(held, g, dt, false);
  const phase = a.phase;
  for (let i = 0; i < 60; i++) play(held, g, dt, false);
  assert.equal(a.speed, 0);
  assert.equal(a.phase, phase);
  // A lost update covers a U-turn. Never drift backwards while turning.
  const turn = packet(17, -11, 0);
  for (let i = 0; i < 45; i++) {
    const z = a.p.z;
    play(turn, g, dt, false);
    assert.ok(Math.cos(a.yaw) * (a.p.z - z) >= -1e-7);
  }
  assert.equal(a.p.z, -11);
});

test('a planted zebra hoof stays on the same patch of ground through stance', () => {
  const a = animals.all.find((a) => a.kind === 'zebra');
  a.place();
  a.yaw = a.root.rotation.y = 0;
  a.scale = 1;
  a.tilt.scale.setScalar(1);
  for (const near of [false, true])
    for (const speed of [a.spec.walk, a.spec.run]) {
      a.detail(near);
      a.phase = 0.08;
      a.gait = 1;
      a.speed = speed;
      a.animate(0, false);
      const before = footZ(a, 0.05);
      for (let i = 0; i < 3; i++) {
        a.p.z += speed * dt;
        a.tilt.rotation.x = 0;
        a.animate(dt, false);
      }
      const slip = Math.abs(footZ(a, 0.05) - before);
      assert.ok(slip < 0.045, 'zebra hoof slipped ' + slip + ' m');
    }
});

test('an unavailable shading file leaves a renderable, evenly lit animal', () => {
  const data = readFileSync(new URL('../docs/assets/impala.bin', import.meta.url));
  const model = unpack(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  readOcclusion(null)('impala', model);
  for (const g of [model.geos.far, model.geos.near, portraitMesh(model.geos.near)]) {
    assert.equal(g.attributes.occlusion.count, g.attributes.position.count);
    assert.ok(g.attributes.occlusion.array.every((x) => x === 255));
  }
});

test('every portrait keeps normalized skin weights, material groups and baked shade', () => {
  for (const [kind, model] of Object.entries(models)) {
    if (kind === 'ostrich') continue;
    const base = model.geos.near;
    const g = restoreGeometry(packGeometry(portraitMesh(restoreGeometry(packGeometry(base)))));
    assert.equal(g.groups[0].count, base.groups[0].count * 4);
    assert.equal(g.groups[1]?.count, base.groups[1]?.count, kind + ' mane');
    const { position, skinIndex, skinWeight, occlusion } = g.attributes;
    assert.equal(occlusion.count, position.count);
    assert.ok(occlusion.array.some((v) => v < 180) && occlusion.array.some((v) => v > 245), kind);
    assert.ok(g.index.array.every((i) => i < position.count));
    assert.ok(skinIndex.array.every((i) => i < model.joints.length));
    assert.ok(position.array.every(Number.isFinite));
    for (let i = 0; i < skinWeight.array.length; i += 4) {
      const w = skinWeight.array;
      assert.equal(w[i] + w[i + 1] + w[i + 2] + w[i + 3], 255, kind + ' vertex ' + i);
    }
  }
});

test('high magnification spends a bounded detail budget only in the view and releases it when lowered', () => {
  const camera = new PerspectiveCamera(2, 1.8, 0.15, 1000);
  const view = opticFocus();
  const line = animals.all.filter((a) => a.kind === 'zebra').slice(0, 8);
  for (const [i, a] of line.entries()) {
    a.place();
    a.p.set(i * 0.38, 0, i === 7 ? 124 : -124);
    a.detail(true);
  }
  models.zebra.geos.portrait = portraitMesh(models.zebra.geos.near);
  const pos = camera.position.clone();
  const focus = view(camera, line, 35);
  assert.ok(focus && focus.z < 0);
  assert.equal(line.filter((a) => a.mesh.geometry === a.model.geos.portrait).length, 4);
  assert.equal(line[7].mesh.geometry, line[7].model.geos.near);
  assert.ok(camera.position.equals(pos));
  camera.rotation.y = Math.PI / 2;
  assert.ok(view(camera, line, 35).equals(focus));
  assert.ok(line.every((a) => a.mesh.geometry !== a.model.geos.portrait));
  camera.rotation.y = Math.PI;
  assert.ok(view(camera, line, 35).z > 0);
  assert.equal(line[7].mesh.geometry, line[7].model.geos.portrait);
  line[7].detail(false);
  assert.equal(view(camera, line, 1), null);
  assert.equal(line[7].mesh.geometry, line[7].model.geos.far);
  assert.ok(line.every((a) => a.mesh.geometry !== a.model.geos.portrait));
});

test('elephant ear and trunk motion does not move a planted foot or the animal root', () => {
  const a = elephant();
  a.detail(true);
  const start = a.p.clone();
  a.animate(0, false);
  const feet = footZ(a);
  const pose = a.bones.map((b) => b.quaternion.clone());
  for (let i = 0; i < 110; i++) {
    a.age += dt;
    a.animate(dt, false);
  }
  assert.ok(a.p.equals(start));
  assert.ok(Math.abs(footZ(a) - feet) < 0.001);
  for (const id of [12, 13, 14, 15]) assert.ok(pose[id].angleTo(a.bones[id].quaternion) > 1e-5);
});

test('panning through overlapping giraffes keeps one patch of grass and shadow detail', () => {
  const camera = new PerspectiveCamera(1.89, 1.34, 0.15, 1000);
  camera.position.y = 3.51;
  const view = opticFocus(),
    line = animals.herds.find((h) => h.kind === 'giraffe').list;
  const positions = [
    [2, 110],
    [-1, 118],
    [-0.2, 126],
    [-7, 130],
    [8, 135],
  ];
  models.giraffe.geos.portrait = portraitMesh(models.giraffe.geos.near);
  for (const [i, a] of line.entries()) {
    a.place();
    a.scale = i === 2 ? 0.66 : 1;
    a.p.set(positions[i][0], 0, -positions[i][1]);
    a.detail(true);
  }
  const center = view(camera, line, 35).clone();
  for (const offset of [-1.4, -0.4, 0.4, 0.9, 1.6, 2.8, 1.6, 0.8, -0.4]) {
    camera.rotation.y = -offset / 110;
    const next = view(camera, line, 35);
    assert.ok(next.distanceTo(center) < 0.001);
    for (const a of line.slice(0, 3)) assert.equal(a.mesh.geometry, a.model.geos.portrait);
  }
  // Move the whole group down the trail. The detail anchor should follow.
  for (const a of line) a.p.z -= 40;
  assert.ok(view(camera, line, 35).distanceTo(center) > 30);
  assert.equal(view(camera, line, 1), null);
});

test('giraffes browse with independent heads and the hit test follows the skull', () => {
  const a = animals.all.find((a) => a.kind === 'giraffe');
  a.place();
  a.p.set(0, 0, 0);
  a.yaw = a.root.rotation.y = 0;
  a.graze = 1;
  const start = a.p.clone();
  let first;
  for (let i = 0; i < 200; i++) {
    a.age += dt;
    a.animate(dt, false);
    a.root.updateMatrixWorld(true);
    const eye = new Vector3(0, 0.085, 0.263).applyMatrix4(a.bones[13].matrixWorld);
    assert.ok(eye.y > 4.4 * a.scale);
    const hit = a.hit(eye.clone().add(new Vector3(120, 0, 0)), new Vector3(-1, 0, 0), 0);
    assert.ok(hit?.head, 'missed moving head');
    first ??= a.bones[13].quaternion.clone();
  }
  assert.ok(first.angleTo(a.bones[13].quaternion) > 0.01);
  assert.ok(a.p.equals(start));
});

test('giraffes start apart and cannot run through each other while closing head on', () => {
  const herd = animals.herds.find((h) => h.kind === 'giraffe');
  for (let i = 0; i < 24; i++) {
    for (const a of herd.list) a.place();
    for (const a of herd.list)
      for (const b of herd.list)
        if (a !== b)
          assert.ok(Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) >= 0.55 * a.length * (a.scale + b.scale));
  }
  const [a, b, ...others] = herd.list;
  for (const other of others) other.p.set(40, 0, 0);
  for (const [animal, sign] of [
    [a, 1],
    [b, -1],
  ]) {
    animal.p.set(0, 0, -sign * 6);
    animal.speed = animal.spec.run;
    animal.set('flee', 7);
    animal.threat = new Vector3(0, 0, -sign * 100);
    animal.jit = 0;
    animal.yaw = sign > 0 ? 0 : Math.PI;
  }
  for (let i = 0; i < 180; i++) {
    a.update(dt, game);
    b.update(dt, game);
    assert.ok(Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) >= 0.55 * a.length * (a.scale + b.scale) - 1e-7);
  }
  assert.ok(a.p.z > b.p.z, 'the pair should turn and pass each other');
});

test('the sky cannot show through either giraffe eye at any detail level', () => {
  const { near, far } = models.giraffe.geos;
  for (const geo of [far, near, portraitMesh(near)]) {
    const mesh = new Mesh(geo, new MeshBasicMaterial());
    for (const side of [-1, 1]) {
      for (const z of [1.478, 1.482, 1.486]) {
        const ray = new Raycaster(new Vector3(0.5 * side, 4.665, z), new Vector3(-side, 0, 0), 0, 0.41);
        assert.ok(ray.intersectObject(mesh, false).length, 'open giraffe socket');
      }
    }
  }
});
