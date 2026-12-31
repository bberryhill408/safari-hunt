// A bounded ring of paired hoof/paw impressions. Only nearby moving wildlife
// leaves sign, and subsequent tracks displace old ones without growing geometry.
import * as THREE from '../lib/three.module.min.js';
import { ground, WATER } from './terrain.js';

const capacity = 320;
export function createTracks(scene, animals) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 80;
  const g = canvas.getContext('2d');
  g.fillStyle = 'white';
  for (const [x, y, rx, ry, r] of [
    [32, 51, 19, 15, 0],
    [12, 34, 6, 9, -0.36],
    [25, 20, 6, 10, -0.17],
    [39, 20, 6, 10, 0.17],
    [52, 34, 6, 9, 0.36],
  ]) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, r, 0, Math.PI * 2);
    g.fill();
  }
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    opacity: 0.65,
    color: '#351c0e',
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const prints = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, capacity);
  const position = new THREE.Object3D(),
    normal = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  const records = [],
    last = new Map();
  let index = 0,
    due = 0;
  prints.frustumCulled = false;
  prints.count = 0;
  scene.add(prints);
  function stamp(a, t) {
    const side = (index % 2 ? 1 : -1) * Math.min(0.42, a.radius * 0.75);
    const x = a.p.x + Math.cos(a.yaw) * side,
      z = a.p.z - Math.sin(a.yaw) * side;
    const y = ground(x, z);
    if (y < WATER + 0.01) return;
    const w = Math.min(0.48, 0.16 + a.radius * 0.43);
    position.position.set(x, y + 0.02, z);
    position.scale.set(w, 1, w * 1.24);
    normal
      .set(ground(x - 0.25, z) - ground(x + 0.25, z), 0.5, ground(x, z - 0.25) - ground(x, z + 0.25))
      .normalize();
    position.quaternion.setFromUnitVectors(up, normal);
    position.rotateY(a.yaw + Math.PI);
    position.updateMatrix();
    prints.setMatrixAt(index, position.matrix);
    records[index] = { x, z, t, yaw: a.yaw, name: a.spec.name };
    index = (index + 1) % capacity;
    prints.count = records.length;
    prints.instanceMatrix.needsUpdate = true;
  }
  return {
    reset() {
      records.length = prints.count = index = 0;
      last.clear();
      due = 0;
    },
    update(dt, t, focus, rain) {
      if ((due -= dt) > 0) return;
      due = 0.16;
      for (const a of animals.all) {
        if (a.dead || a.speed < 0.7 || a.kind === 'crocodile' || a.p.distanceToSquared(focus) > 2400)
          continue;
        const prev = last.get(a);
        if (prev && prev.distanceToSquared(a.p) < 1.1) continue;
        if (prev) prev.copy(a.p);
        else last.set(a, a.p.clone());
        stamp(a, t);
      }
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        if (!rec || t - rec.t < 55 - 36 * rain) continue;
        records[i] = null;
        position.scale.setScalar(0);
        position.updateMatrix();
        prints.setMatrixAt(i, position.matrix);
        prints.instanceMatrix.needsUpdate = true;
      }
    },
    nearest(p) {
      let best = null,
        d2 = 12;
      for (const rec of records)
        if (rec) {
          const dist = (p.x - rec.x) ** 2 + (p.z - rec.z) ** 2;
          if (dist < d2) {
            best = rec;
            d2 = dist;
          }
        }
      return best;
    },
  };
}
