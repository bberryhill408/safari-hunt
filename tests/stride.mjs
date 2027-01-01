import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, Vector3, MeshStandardMaterial } from '../docs/lib/three.module.min.js';
import { unpack, skinned } from '../docs/js/assets.js';
import { stride, strideLength, RUN_SPEED } from '../docs/js/stride.js';
import { uniformGeometry, shadeOperator } from '../docs/js/ranger.js';
import { operatorKit } from '../docs/js/operator-kit.js';

const data = readFileSync(new URL('../docs/assets/hunter.bin', import.meta.url));
const model = unpack(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
function actor() {
  const { mesh, bones } = skinned(model, 'near', [new MeshStandardMaterial()]);
  const body = new Group();
  body.add(mesh);
  return { body, bones, legs: [9, 12].map((id) => ({ hip: bones[id], knee: bones[id + 1] })) };
}

test('both feet stay planted through ground contact at walking and running speeds', () => {
  const h = actor();
  for (const speed of [3.55, RUN_SPEED]) {
    const man = { speed, dir: 0, yaw: 0, duck: 0, effort: speed === RUN_SPEED ? 1 : 0 };
    for (const leg of [0, 1]) {
      let planted;
      for (let j = 0; j <= 20; j++) {
        const fraction = j * (speed === RUN_SPEED ? 0.011 : 0.017);
        man.phase = 2 * Math.PI * (fraction + 0.5 * leg);
        stride(h, man, 0, 0);
        h.body.updateMatrixWorld(true);
        const foot = h.bones[11 + leg * 3].getWorldPosition(new Vector3());
        const z = foot.z + fraction * strideLength(speed);
        planted ??= z;
        assert.ok(Math.abs(z - planted) < 0.003);
        assert.ok(foot.y > 0.12 && foot.y < 0.15);
      }
    }
  }
});

test('a sprint has a flight phase, knee recovery and a forward lean independent of frame rate', () => {
  const phases = [];
  for (const hz of [30, 60, 120]) {
    const h = actor(),
      man = { speed: RUN_SPEED, dir: 0, yaw: 0, duck: 0, phase: 0, effort: 1 };
    let flight = false,
      bend = 0;
    for (let i = 0; i < hz; i++) {
      stride(h, man, 1 / hz, i / hz);
      h.body.updateMatrixWorld(true);
      flight ||= [11, 14].every((i) => h.bones[i].getWorldPosition(new Vector3()).y > 0.18);
      bend = Math.max(bend, h.legs[0].knee.rotation.x);
    }
    assert.ok(flight && bend > 1.8);
    assert.ok(h.bones[1].rotation.x > 0.2);
    phases.push(man.phase);
  }
  assert.ok(Math.max(...phases) - Math.min(...phases) < 1e-6);
});

test('side steps, backpedals and crouch keep the joints finite and knees bending forward', () => {
  const h = actor();
  const man = { yaw: 0, phase: 0 };
  for (const dir of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (const speed of [0, 1.35, 3.55, RUN_SPEED]) {
      Object.assign(man, { dir, speed, duck: speed < 2 ? 1 : 0 });
      for (let i = 0; i < 90; i++) {
        stride(h, man, 1 / 60, i / 60);
        h.body.updateMatrixWorld(true);
        assert.ok(h.bones.every((b) => b.matrixWorld.elements.every(Number.isFinite)));
        assert.ok(h.legs.every((l) => l.knee.rotation.x >= 0 && l.knee.rotation.x < Math.PI));
      }
    }
  }
});

test('merged operator equipment is bound to the existing skeleton with normalized weights', () => {
  const { gear } = operatorKit(model.joints);
  const { position, skinIndex, skinWeight } = gear.attributes;
  assert.ok(position.count > 0 && position.count / 3 < 24000);
  assert.equal(position.count, skinIndex.count);
  assert.equal(position.count, skinWeight.count);
  assert.ok(position.array.every(Number.isFinite));
  const bones = new Set();
  for (let i = 0; i < position.count; i++) {
    const joint = skinIndex.getX(i);
    assert.ok(joint < model.joints.length);
    bones.add(joint);
    assert.equal(skinWeight.getX(i), 1);
  }
  for (const joint of [0, 1, 2, 5, 8, 10, 13]) assert.ok(bones.has(joint));
});

test('footfalls alternate at contact, stay aligned across pace changes and stop at rest', () => {
  const h = actor();
  const man = { speed: 0, dir: 0, yaw: 0, duck: 0, phase: 0, effort: 0 };
  const steps = [];
  for (const speed of [1.35, 3.55, RUN_SPEED, 3.55, 0]) {
    man.speed = speed;
    for (let i = 0; i < 60; i++) {
      stride(h, man, 1 / 60, i / 60);
      if (man.landing != null) {
        assert.ok(speed > 0);
        assert.equal(man.landing, steps.length % 2 ? 11 : 14);
        h.body.updateMatrixWorld(true);
        assert.ok(h.bones[man.landing].getWorldPosition(new Vector3()).y < 0.155);
        steps.push(man.landing);
      }
    }
  }
  assert.equal(
    steps.length,
    Math.floor([1.35, 3.55, RUN_SPEED, 3.55].reduce((sum, s) => sum + (2 * s) / strideLength(s), 0)),
  );
});

test('uniform, helmet and pack use the same shading bake with a safe fallback on older devices', () => {
  const { gear, pack } = operatorKit(model.joints);
  const uniform = uniformGeometry(model.geos.near);
  const raw = readFileSync(new URL('../docs/assets/operator-ao.bin', import.meta.url));
  const parts = { uniform, gear, pack };
  shadeOperator(parts, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (const geo of Object.values(parts)) {
    const ambient = geo.attributes.ambient;
    assert.equal(ambient.count, geo.attributes.position.count);
    assert.ok(ambient.array.some((c) => c < 128) && ambient.array.some((c) => c > 240));
  }
  shadeOperator(parts, new ArrayBuffer(16));
  assert.ok(gear.attributes.ambient.array.every((c) => c === 255));
});
