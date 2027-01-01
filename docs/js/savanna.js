import * as THREE from '../lib/three.module.min.js';

// Reuse the four scanned clumps already loaded for the river reeds. Overlap
// roots, not tips, so the midground reads as a stand of grass with gaps and
// leaning seed heads. Build once, without any per-frame canvas work.
export function grassAtlas(grass) {
  if (!grass?.image || typeof document === 'undefined') return grass;
  const sheet = document.createElement('canvas');
  sheet.width = 2048;
  sheet.height = 256;
  const ctx = sheet.getContext('2d');
  if (!ctx) return grass;
  let seed = 124351;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const size = grass.image.height;
  for (let tile = 0; tile < 4; tile++) {
    ctx.save();
    ctx.translate(tile * 512, 256);
    ctx.beginPath();
    ctx.rect(0, -256, 512, 256);
    ctx.clip();
    const lean = rand() * 0.32 - 0.16;
    for (let i = 0; i < 11; i++) {
      const x = 84 + ((i % 6) + rand()) * 57;
      const h = (118 + rand() * 103) * (i < 6 ? 1 : 0.63);
      const w = h * (0.56 + rand() * 0.61);
      ctx.save();
      ctx.translate(x, 12);
      ctx.transform(rand() < 0.5 ? -1 : 1, 0, lean + rand() * 0.38 - 0.19, 1, 0, 0);
      ctx.drawImage(grass.image, Math.floor(rand() * 4) * size, 0, size, size, -w / 2, -h, w, h);
      ctx.restore();
    }
    // The long flowering stems overhang the mass of shorter dry leaves.
    for (let i = 0; i < [12, 5, 1, 19][tile]; i++) {
      const x = 65 + rand() * 382;
      const y = -(99 + rand() * 127);
      const dx = y * lean + (rand() - 0.5) * 102;
      ctx.strokeStyle = rand() < 0.6 ? '#e5ce9b' : '#998567';
      ctx.lineWidth = 0.75 + rand() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, 1);
      ctx.quadraticCurveTo(x + dx * 0.22, y * 0.77, x + dx, y);
      ctx.stroke();
      ctx.save();
      ctx.translate(x + dx, y);
      ctx.rotate(Math.atan2(dx * 1.9, -y));
      ctx.fillStyle = '#d7c6a6';
      for (let j = 0; j < 8; j++) {
        ctx.beginPath();
        ctx.ellipse(j % 2 ? 0.95 : -0.95, -j * 1.86, 0.6, 3.5, j % 2 ? 0.41 : -0.41, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
}

// Each leaf curves out of the crown and tapers to a free tip. Use a local
// sequence so adding detail never changes the positions of trees or wildlife.
export function bladeGeometry() {
  const positions = [],
    colors = [],
    normals = [];
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.39996,
      x = Math.cos(angle),
      z = Math.sin(angle);
    const height = 0.32 + 0.49 * ((i * 0.61 + 0.46) % 1);
    const bend = 0.12 + 0.25 * ((i * 0.39 + 0.28) % 1);
    const radius = 0.13 * ((i * 0.48 + 0.14) % 1);
    const point = (d, h, width, light) => {
      positions.push(
        x * (radius + d * bend) + z * width,
        h * height - 0.024,
        z * (radius + d * bend) - x * width,
      );
      normals.push(0.6 * x, 0.8, 0.6 * z);
      colors.push(light, light, light);
    };
    for (const j of [0, 1, 2, 1, 3, 2, 2, 3, 4]) {
      if (j < 2) point(0, 0, j ? 0.012 : -0.012, 0.24);
      else if (j < 4) point(0.25, 0.61, j === 3 ? 0.009 : -0.009, 0.68);
      else point(1, 1, 0, 1.31);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries({ position: positions, normal: normals, color: colors }))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(attr, 3));
  return geometry;
}

// A rolling set of instance slots anchored to world coordinates. Nothing
// changes as the camera turns. Refill only the newly exposed strips on travel.
export function groundLayer(scene, geometry, material, count, spacing, stride, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, count * count);
  mesh.userData.skipReflection = true;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const seen = new Int32Array(count * count * 2).fill(1e9);
  const wrapped = (x) => ((x % count) + count) % count;
  const o = new THREE.Object3D(),
    color = new THREE.Color();
  const hidden = new THREE.Matrix4().makeScale(0.00001, 0.00001, 0.00001).setPosition(0, -100, 0);
  let lx = 1e9,
    lz = 1e9,
    ex = 1e9,
    ez = 1e9;
  return {
    mesh,
    update(q, eye) {
      if (Math.hypot(q.x - lx, q.z - lz) < stride && (!eye || Math.hypot(eye.x - ex, eye.z - ez) < stride))
        return;
      // Only populate a generous corridor through the subject when scoped.
      // The vegetation stays on the same world grid while panning.
      const dx = eye ? q.x - eye.x : 0,
        dz = eye ? q.z - eye.z : 0;
      const distance = Math.hypot(dx, dz);
      const corridor = distance * (17 + 0.11 * distance);
      if (eye) {
        // Untouched cells must not render at the default origin.
        if (lx === 1e9) for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, hidden);
        ex = eye.x;
        ez = eye.z;
      }
      lx = q.x;
      lz = q.z;
      const ci = Math.round(q.x / spacing),
        cj = Math.round(q.z / spacing);
      for (let a = ci - count / 2; a < ci + count / 2; a++)
        for (let b = cj - count / 2; b < cj + count / 2; b++) {
          if (
            distance > 0 &&
            Math.abs(((a + 0.5) * spacing - q.x) * dz - ((b + 0.5) * spacing - q.z) * dx) > corridor
          )
            continue;
          const k = wrapped(a) * count + wrapped(b);
          if (seen[k * 2] === a && seen[k * 2 + 1] === b) continue;
          seen[k * 2] = a;
          seen[k * 2 + 1] = b;
          if (place(a, b, o, color)) mesh.setColorAt(k, color);
          else o.matrix.copy(hidden);
          mesh.setMatrixAt(k, o.matrix);
        }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
