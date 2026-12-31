import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from '../docs/lib/three.module.min.js';
import { groundLayer, bladeGeometry } from '../docs/js/savanna.js';
import { reflectRiver } from '../docs/js/river.js';
import { riverX, WATER } from '../docs/js/terrain.js';

test('moving a cell updates one strip and returning restores the same blades', () => {
  let writes = 0;
  const layer = groundLayer(
    new THREE.Scene(),
    bladeGeometry(),
    new THREE.MeshLambertMaterial(),
    4,
    1,
    0.5,
    (x, z, o, c) => {
      writes++;
      o.matrix.makeTranslation(x, x - z, z);
      c.setScalar(x * 0.05 + z * 0.05 + 0.5);
      return true;
    },
  );
  layer.update({ x: 0, z: 0 });
  assert.equal(writes, 16);
  const matrices = layer.mesh.instanceMatrix.array.slice();
  const colors = layer.mesh.instanceColor.array.slice();
  layer.update({ x: 0.1, z: 0.2 });
  assert.equal(writes, 16);
  layer.update({ x: -1, z: 0 });
  assert.equal(writes, 20);
  layer.update({ x: 0, z: 0 });
  assert.equal(writes, 24);
  assert.deepEqual(layer.mesh.instanceMatrix.array, matrices);
  assert.deepEqual(layer.mesh.instanceColor.array, colors);
});

test('a mobile river capture omits distant batches and restores scene and renderer state', () => {
  const camera = new THREE.PerspectiveCamera(60, 2, 0.15, 1000);
  const scene = new THREE.Scene();
  const bank = new THREE.Object3D();
  const distant = new THREE.Object3D();
  const hidden = new THREE.Object3D();
  distant.userData.skipReflection = hidden.userData.skipReflection = true;
  hidden.visible = false;
  const uniforms = { mirror: {}, reflection: {}, mirrorVP: { value: new THREE.Matrix4() } };
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.ShaderMaterial({ name: 'Reserve river', uniforms }),
  );
  scene.add(bank, distant, water, hidden);
  camera.position.set(riverX(0) - 17, WATER + 2, 0);
  camera.lookAt(riverX(0), WATER, 0);
  let calls = 0,
    target = null;
  const renderer = {
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => target,
    setRenderTarget(t) {
      target = t;
    },
    getClearAlpha: () => 1,
    getClearColor() {},
    setClearColor() {},
    render() {
      calls++;
      assert.equal(target.width, 224);
      assert.ok(bank.visible && !distant.visible && !water.visible && !hidden.visible);
      assert.equal(this.shadowMap.autoUpdate, false);
    },
  };
  reflectRiver(renderer, scene, camera, 'medium');
  assert.equal(calls, 1);
  assert.ok(distant.visible && water.visible && !hidden.visible);
  assert.ok(renderer.shadowMap.autoUpdate);
  assert.equal(target, null);
  assert.equal(uniforms.reflection.value, 1);
  reflectRiver(renderer, scene, camera, 'low');
  assert.equal(uniforms.reflection.value, 0);
  camera.position.x -= 60;
  reflectRiver(renderer, scene, camera, 'medium');
  assert.equal(calls, 1);
});
