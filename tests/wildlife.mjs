import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, MeshBasicMaterial, Texture, Vector3 } from '../docs/lib/three.module.min.js';
import { createAnimals } from '../docs/js/animals.js';
import { models, unpack } from '../docs/js/assets.js';
import { buildOstrich } from '../docs/js/ostrich.js';
import { SPECIES } from '../docs/js/species.js';

for (const kind of [...Object.keys(SPECIES), 'lioness']) {
  if (kind === 'ostrich') continue;
  const data = readFileSync(new URL('../docs/assets/' + kind + '.bin', import.meta.url));
  models[kind] = unpack(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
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
function footZ(a) {
  const { position, skinIndex } = a.mesh.geometry.attributes;
  a.root.updateMatrixWorld(true);
  const point = new Vector3();
  let count = 0,
    sum = 0;
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== 5 || position.getY(i) > 0.24) continue;
    point.fromBufferAttribute(position, i);
    a.mesh.applyBoneTransform(i, point);
    sum += point.applyMatrix4(a.mesh.matrixWorld).z;
    count++;
  }
  return sum / count;
}
test('a planted elephant foot holds its ground on both meshes', () => {
  const a = elephant();
  for (const near of [true, false])
    for (const speed of [a.spec.walk, a.spec.run]) {
      a.detail(near);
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
