import { addLandmarks } from './landmarks.js';
import { grassAtlas, bladeGeometry, groundLayer } from './savanna.js';
import * as THREE from '../lib/three.module.min.js';
import { Geo, rnd, rr, seedGeometry } from './geo.js';
import {
  surface,
  groundMaterial,
  foliage,
  skyMaterial,
  waterMaterial,
  contactMaterial,
  viewer,
  groundFocus,
  tex,
  rockMaterial,
  barkMaterial,
} from './materials.js';
import { models, bytes, unpack } from './assets.js';

// The reduced acacia mesh has a few broad faces spanning the fork
// between fine twigs. Drop just those faces from the branch group, keeping
// the offsets of the trunk and the alpha-cut canopy intact.
function cleanTwigs(geometry) {
  const group = geometry.groups.find((g) => g.materialIndex === 0);
  if (!group) return;
  const index = geometry.index.array,
    position = geometry.attributes.position;
  const tri = new THREE.Triangle();
  let write = group.start;
  for (let i = group.start; i < group.start + group.count; i += 3) {
    tri.setFromAttributeAndIndices(position, index[i], index[i + 1], index[i + 2]);
    if (tri.getArea() > 0.014) continue;
    index.copyWithin(write, i, i + 3);
    write += 3;
  }
  group.count = write - group.start;
}
export const loadFlora = () =>
  Promise.all(
    ['acacia', 'olive', 'rock'].map(async (n) => {
      models[n] = unpack(await bytes(n + '.bin'));
      if (n === 'acacia') cleanTwigs(models[n].geos.near);
    }),
  );

import {
  SIZE,
  BOUND,
  WATER,
  N,
  H,
  smooth,
  lerp,
  riverX,
  riverDist,
  riverSlope,
  hash,
  noise,
  ground,
  roadDistance,
  rockiness,
} from './terrain.js';
export * from './terrain.js';

/** Dense woodland where baboons and leopards live. Each has a winding trail through it. */
export const THICKETS = [
  [-70, -55, 34, 0.7],
  [55, 98, 30, 2.2],
  [-70, 200, 36, 1.2],
  [200, 215, 36, 0.3],
  [170, -235, 34, 1.9],
  [-235, 85, 38, 2.7],
].map(([x, z, r, a]) => ({ x, z, r, a }));
/** 0 outside, rising to 1 in the heart of a thicket. */
export function cover(x, z) {
  let m = 0;
  for (const t of THICKETS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r + 8) m = Math.max(m, 1 - smooth(t.r - 8, t.r + 7, d + (noise(x * 0.12, z * 0.12) - 0.5) * 9));
  }
  return m;
}
function onTrail(x, z) {
  for (const t of THICKETS) {
    const c = Math.cos(t.a),
      s = Math.sin(t.a),
      u = (x - t.x) * c + (z - t.z) * s,
      w = (z - t.z) * c - (x - t.x) * s;
    if (Math.abs(u) < t.r + 8 && Math.abs(w - Math.sin(u * 0.11) * 5) < 2.7) return true;
  }
  return false;
}
const C = (h) => new THREE.Color(h);
const gold = C('#a2854a'),
  pale = C('#b89c62'),
  green = C('#75833a'),
  mud = C('#6b5236'),
  bed = C('#3d3a28'),
  dirt = C('#b07f4e'),
  moss = C('#4d5a2a');
/** Ground tint. `aux`, when given, receives grass amount, mud, shade and rockiness. */
function groundColor(x, z, out, aux) {
  const d = riverDist(x, z),
    c = cover(x, z),
    camp = 1 - smooth(9, 19, Math.hypot(x, z)),
    bare = smooth(0.62, 0.8, noise(x * 0.021 + 40, z * 0.021)) * (1 - c),
    trail = c > 0.1 && onTrail(x, z) ? 1 : 0;
  out
    .copy(gold)
    .lerp(pale, noise(x * 0.03, z * 0.03))
    .lerp(dirt, bare * 0.7);
  out
    .lerp(
      green,
      Math.max((1 - smooth(16, 60, d)) * 0.85, smooth(0.55, 0.8, noise(x * 0.015, z * 0.015 + 80)) * 0.5),
    )
    .lerp(moss, c * 0.8);
  out
    .lerp(mud, 1 - smooth(11, 16, d))
    .lerp(bed, 1 - smooth(7, 10.5, d))
    .lerp(dirt, Math.max(camp * 0.8, trail * 0.6));
  if (aux) {
    const bank = 1 - smooth(11.5, 15.5, d);
    aux.push(Math.max(0, 0.78 - bare * 0.7 - bank - camp - trail * 0.7), bank, c * 0.9, rockiness(x, z));
  }
  return out;
}

export const colliders = [];
const grid = new Map();
const gridKey = (i, j) => i * 1000 + j;
function addCollider(x, z, r, height = 6) {
  const c = { x, z, r, top: ground(x, z) + height };
  colliders.push(c);
  // A ray in the neighbouring cell may graze the edge of this collider.
  const span = r + 0.22;
  for (let i = Math.floor((x - span) / 10); i <= Math.floor((x + span) / 10); i++) {
    for (let j = Math.floor((z - span) / 10); j <= Math.floor((z + span) / 10); j++) {
      const k = gridKey(i, j);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c);
    }
  }
}

/**
 * Travel distance to first solid object along a unit XZ direction.
 * Camera mode expands the obstacles. For shots, interpolate ray height
 * from p.y to endY so the shooter can aim above low cover.
 */
export function boom(p, dx, dz, len, endY) {
  if (!(len > 0) || (!dx && !dz) || !Number.isFinite(p.x + p.z + dx + dz + len)) return len;
  const high = Number.isFinite(endY) && Number.isFinite(p.y);
  const slope = high ? (endY - p.y) / len : 0;
  let i = Math.floor(p.x / 10),
    j = Math.floor(p.z / 10);
  const sx = Math.sign(dx),
    sz = Math.sign(dz);
  let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * 10 - p.x) / dx : Infinity;
  let tz = dz ? ((j + (dz > 0 ? 1 : 0)) * 10 - p.z) / dz : Infinity;
  const stepX = Math.abs(10 / dx),
    stepZ = Math.abs(10 / dz);
  // 2D DDA visits only the grid cells crossed by this ray.
  for (;;) {
    const local = grid.get(gridKey(i, j));
    if (local)
      for (const c of local) {
        const x = c.x - p.x,
          z = c.z - p.z,
          t = x * dx + z * dz;
        const r = c.r + (high ? 0 : 0.22);
        if (t <= 0 || t > len + r) continue;
        const lateral = x * dz - z * dx;
        if (lateral * lateral >= r * r) continue;
        const reach = Math.sqrt(r * r - lateral * lateral);
        let entry = Math.max(0, t - reach);
        if (high && p.y + entry * slope > c.top) {
          if (slope >= 0) continue;
          entry = (c.top - p.y) / slope;
          if (entry > t + reach) continue;
        }
        len = Math.min(len, high ? entry : Math.max(0.35, entry));
      }
    if (Math.min(tx, tz) >= len) return len;
    if (tx <= tz) {
      i += sx;
      tx += stepX;
    } else {
      j += sz;
      tz += stepZ;
    }
  }
}
/** Pushes a circle out of trees and rocks. Returns true on contact. */
export function collide(p, radius) {
  let hit = false;
  const a = Math.floor(p.x / 10),
    b = Math.floor(p.z / 10);
  for (let i = a - 1; i <= a + 1; i++)
    for (let j = b - 1; j <= b + 1; j++) {
      const local = grid.get(gridKey(i, j));
      if (local)
        for (const c of local) {
          const dx = p.x - c.x,
            dz = p.z - c.z,
            min = c.r + radius;
          if (dx * dx + dz * dz < min * min - 1e-10) {
            const d = Math.hypot(dx, dz);
            p.x = c.x + (d ? dx / d : 1) * min;
            p.z = c.z + (d ? dz / d : 0) * min;
            hit = true;
          }
        }
    }
  const r = Math.hypot(p.x, p.z);
  if (r > BOUND) {
    p.x *= BOUND / r;
    p.z *= BOUND / r;
    hit = true;
  }
  return hit;
}

function addTerrain(scene, grid) {
  // Split only the index buffer. Keeping shared normals across the 160 m
  // patches prevents seams without drawing the entire 800 m map every frame.
  const mat = groundMaterial(),
    indices = grid.index.array,
    patch = 40;
  for (let j = 0; j < N; j += patch)
    for (let i = 0; i < N; i += patch) {
      const tile = new THREE.BufferGeometry(),
        index = new Uint16Array(patch * patch * 6);
      for (const attr in grid.attributes) tile.setAttribute(attr, grid.attributes[attr]);
      for (let y = 0; y < patch; y++) {
        const offset = ((j + y) * N + i) * 6;
        index.set(indices.subarray(offset, offset + patch * 6), y * patch * 6);
      }
      tile.setIndex(new THREE.BufferAttribute(index, 1));
      const width = (patch * SIZE) / N;
      const center = new THREE.Vector3(
        ((i + patch / 2) * SIZE) / N - SIZE / 2,
        10,
        ((j + patch / 2) * SIZE) / N - SIZE / 2,
      );
      tile.boundingSphere = new THREE.Sphere(center, Math.hypot(width * 0.71, 20));
      const m = new THREE.Mesh(tile, mat);
      m.receiveShadow = true;
      scene.add(m);
      batches.push({ m, center, radius: tile.boundingSphere.radius, terrain: true });
    }
}

// Culling and geometry swaps are independent of the shadow camera. Keep
// nearby objects casting even while the main camera faces away from them.
function updateBatches(p, far, quality, focus) {
  const lod = quality === 'low' ? 22 : quality === 'medium' ? 34 : quality === 'ultra' ? 70 : 48;
  const horizon = quality === 'low' ? 0.8 : quality === 'medium' ? 0.9 : 1;
  for (const b of batches) {
    const d = Math.hypot(b.center.x - p.x, b.center.z - p.z);
    const nearest = d - b.radius;
    const local = !!focus && Math.hypot(b.center.x - focus.x, b.center.z - focus.z) - b.radius < 23;
    b.m.visible = local || nearest < (b.terrain ? far + 20 : Math.min(far, b.view * horizon));
    b.m.userData.skipReflection = nearest > 55;
    if (b.terrain || !b.m.visible) continue;
    b.m.castShadow = b.cast && (nearest < 55 || local);
    if (b.far) {
      // Large batches can straddle the player even with a distant centre.
      const near = local || d < lod + Math.min(10, b.radius * 0.26) + (b.m.geometry === b.near ? 6 : 0);
      b.m.geometry = near ? b.near : b.far;
      b.m.receiveShadow = near && quality !== 'low';
    }
  }
}

export function buildWorld(scene) {
  grid.clear();
  colliders.length = shade.length = batches.length = 0;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2),
    pos = g.attributes.position,
    col = [],
    aux = [],
    c = C('#fff');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, H[i]);
    groundColor(pos.getX(i), pos.getZ(i), c, aux);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4));
  g.computeVertexNormals();
  addTerrain(scene, g);

  const wv = [],
    wu = [],
    wi = [],
    cols = 6,
    rows = 200;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const z = (j / rows) * SIZE - SIZE / 2;
      wv.push(riverX(z) + (i / cols - 0.5) * 28 * Math.hypot(1, riverSlope(z)), WATER, z);
      wu.push(i / cols, z);
      if (j < rows && i < cols) {
        const k = j * (cols + 1) + i,
          l = k + cols + 1;
        wi.push(k, l, k + 1, k + 1, l, l + 1);
      }
    }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
  wg.setAttribute('uv2x', new THREE.Float32BufferAttribute(wu, 2));
  wg.setIndex(wi);
  scene.add(new THREE.Mesh(wg, waterMaterial()));

  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMaterial());
  sky.renderOrder = 5;
  scene.add(sky);
  // Keep scenery deterministic across model revisions, restores and tests.
  seedGeometry(1886667557);
  scatter(scene);
  addLandmarks(scene, addCollider, shade);
  treeShade(scene);
  const grass = buildGrass(scene);
  return {
    sky,
    update(p, quality = 'high', focus = null) {
      groundFocus.value.copy(focus || p);
      viewer.value.copy(p);
      sky.position.set(p.x, 0, p.z);
      grass(p, quality, focus);
      updateBatches(p, scene.fog?.far || 410, quality, focus);
    },
  };
}

const shade = [],
  batches = [];
function treeShade(scene) {
  const m = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      contactMaterial(),
      shade.length,
    ),
    o = new THREE.Object3D(),
    up = new THREE.Vector3(0, 1, 0),
    n = new THREE.Vector3();
  shade.forEach(([x, z, r], i) => {
    o.position.set(x, ground(x, z) + 0.05, z);
    n.set(ground(x - 1, z) - ground(x + 1, z), 2, ground(x, z - 1) - ground(x, z + 1)).normalize();
    o.quaternion.setFromUnitVectors(up, n);
    o.scale.setScalar(r);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.computeBoundingSphere();
  scene.add(m);
}
/** `parts` is a list of variants, each a list of [geometry, material]. */
function instanced(scene, parts, list, { cast = true, tint = 0.12, size = 105, view = 190 } = {}) {
  const o = new THREE.Object3D(),
    buckets = new Map(),
    c = new THREE.Color();
  for (const s of list) {
    const k = `${Math.floor(s.x / size)},${Math.floor(s.z / size)},${s.v % parts.length}`;
    buckets.has(k) ? buckets.get(k).push(s) : buckets.set(k, [s]);
  }
  for (const b of buckets.values())
    for (const [geo, material] of parts[b[0].v % parts.length]) {
      const m = new THREE.InstancedMesh(geo, material, b.length);
      b.forEach((s, i) => {
        o.position.set(s.x, ground(s.x, s.z) - 0.12, s.z);
        o.rotation.set(0, s.a, 0);
        o.scale.set(s.s, s.s * (s.h || 1), s.s);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        if (material.isMeshStandardMaterial) return;
        const h = hash(s.x, s.z);
        m.setColorAt(i, c.setRGB(1 + (h - 0.5) * tint * 2, 1 + (hash(s.z, s.x) - 0.5) * tint, 1 - h * tint));
      });
      m.receiveShadow = material.isMeshStandardMaterial || false;
      m.computeBoundingSphere();
      scene.add(m);
      const { center, radius } = m.boundingSphere;
      batches.push({
        m,
        center,
        radius,
        near: geo,
        far: geo.userData.far,
        cast,
        view: geo.userData.far ? 410 : view,
      });
    }
}
function spots(n, ok, scale, r, blot, height = 6) {
  const out = [];
  for (let tries = 0; out.length < n && tries < n * 30; tries++) {
    const x = rr(-370, 370),
      z = rr(-370, 370);
    if (Math.hypot(x, z) < 26 || riverDist(x, z) < 15 || cover(x, z) > 0.05 || !ok(x, z)) continue;
    place(out, x, z, scale, r, blot, height);
  }
  return out;
}
function place(out, x, z, scale, r, blot, height = 6) {
  if (roadDistance(x, z) < 3.5 + (r || 0) * scale[1]) return;
  if (Math.hypot(x + 164, z - 124) < 5 || Math.hypot(x - 95, z - 114) < 5) return;
  const s = { x, z, a: rr(0, 6.28), s: rr(...scale), v: (rnd() * 1000) | 0 };
  out.push(s);
  if (r) addCollider(x, z, r * s.s, height * s.s);
  if (blot) shade.push([x, z, blot * s.s]);
}
/** Fills every thicket with evenly spaced plants, leaving the trail open. */
function thicket(gap, scale, r, blot, clear = 0, inner = 0, height = 6) {
  const out = [];
  for (const t of THICKETS)
    for (let x = -t.r - 6; x < t.r + 6; x += gap)
      for (let z = -t.r - 6; z < t.r + 6; z += gap) {
        const px = t.x + x + rr(-0.38, 0.38) * gap,
          pz = t.z + z + rr(-0.38, 0.38) * gap,
          c = cover(px, pz);
        if (
          c < 0.3 + inner ||
          rnd() > c + 0.25 ||
          onTrail(px, pz) ||
          riverDist(px, pz) < 15 ||
          (clear &&
            (onTrail(px + clear, pz) ||
              onTrail(px - clear, pz) ||
              onTrail(px, pz + clear) ||
              onTrail(px, pz - clear)))
        )
          continue;
        place(out, px, pz, scale, r, blot, height);
      }
  return out;
}
function scatter(scene) {
  const bark = surface('bark'),
    rockM = surface('rock'),
    limb = (g, pts, col, sides = 8) => g.loft(pts, col, { sides, smooth: 3 });
  const leaf = foliage(tex.leaves, { sway: 0.006, glow: 0.22, thin: 0.51, canopy: true }),
    shrub = foliage(tex.bush, { sway: 0.012, glow: 0.2 }),
    frond = foliage(tex.fern, { sway: 0.03, glow: 0.15, fade: 120 });
  const tree = (n) => {
    const g = models[n].geos.near;
    g.userData.far = models[n].geos.far;
    return [[g, [barkMaterial(tex[n + 0]), barkMaterial(tex[n + 1]), leaf]]];
  };
  const acacia = tree('acacia'),
    olive = tree('olive');
  const scattered = spots(190, (x, z) => noise(x * 0.02 + 5, z * 0.02) > 0.42, [1.05, 2.1], 0.2, 2.2);
  for (const [x, z, s] of [
    [-1, 15, 1.85],
    [10, 21, 1.9],
    [-23, 16, 1.8],
    [-5, 39, 1.17],
    [23, 31, 1.5],
    [-35, 45, 1.48],
  ]) {
    // Older acacias at the camp have broad umbrella crowns.
    const height = s * 0.93,
      width = s * 1.66;
    scattered.push({ x, z, s: width, h: height / width, a: hash(x, z) * 6.28, v: 0 });
    addCollider(x, z, 0.2 * width, height * 5);
    shade.push([x, z, width * 2]);
  }
  instanced(scene, [acacia], scattered, { size: 70 });
  instanced(
    scene,
    [olive],
    spots(60, (x, z) => riverDist(x, z) < 36, [1, 1.7], 0.32, 2.4),
    { size: 60 },
  );
  instanced(scene, [olive, olive, acacia], thicket(6.3, [1.05, 1.75], 0.3, 2.6, 1.2), {
    size: 50,
    tint: 0.2,
  });
  const bush = [[[cards(3, 1.9, 1.9, (k) => [k / 4, 0, 0.25, 1], '#ffffff', 0.55), shrub]]];
  instanced(
    scene,
    bush,
    spots(300, () => true, [0.6, 1.25], 0, 1),
    { view: 140 },
  );
  instanced(scene, bush, thicket(3.1, [0.8, 1.6], 0, 1.2, 0.5), { size: 70, tint: 0.22 });
  instanced(
    scene,
    [[[cards(3, 1.5, 1.5, (k) => [(k % 2) / 2, 0, 0.5, 1], '#ffffff', 0.5), frond]]],
    thicket(2.6, [0.5, 1.05], 0, 0),
    { cast: false, size: 70, tint: 0.25 },
  );

  const baobab = new Geo(),
    bl = new Geo();
  baobab.loft(
    [
      [0, -0.6, 0, 2.1],
      [0, 0.5, 0, 1.6],
      [0, 2.6, 0, 1.4],
      [0, 5.2, 0, 1.2],
      [0, 6.5, 0, 0.6],
    ],
    '#a08c7a',
    { sides: 14, smooth: 4 },
  );
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785,
      x = Math.cos(a),
      z = Math.sin(a),
      e = rr(2.8, 3.8),
      y = rr(7.4, 8.8);
    limb(
      baobab,
      [
        [x * 0.4, 5.2, z * 0.4, 0.5],
        [x * 1.7, 6.7, z * 1.7, 0.25],
        [x * e, y, z * e, 0.06],
      ],
      '#a08c7a',
      7,
    );
    bl.leaves(x * e, y + 0.1, z * e, 1.1, 0.6, 20, 1.62, '#e9eaad');
  }
  const bg = bl.build(true),
    bu = bg.attributes.uv;
  for (let i = 0; i < bu.count; i++) bu.setXY(i, bu.getX(i) / 4, bu.getY(i) / 2);
  const grove = spots(14, (x, z) => riverDist(x, z) > 45, [0.9, 1.3], 1.6, 3.4);
  for (const [x, z] of [
    [-158, -102],
    [-145, -98],
    [-155, -69],
    [-234, 76],
  ])
    place(grove, x, z, [1.21, 1.65], 1.6, 3.4);
  instanced(
    scene,
    [
      [
        [baobab.build(), bark],
        [bg, leaf],
      ],
    ],
    grove,
    { view: 310 },
  );

  const rocks = [[[models.rock.geos.near, rockMaterial()]]];
  const kopjes = [];
  for (const [x, z, h] of [
    [207, -91, 2.6],
    [244, -91, 3.4],
    [-100, -208, 3.25],
  ]) {
    for (let i = 0; i < 6; i++) {
      const u = x + Math.sin(i * 2.4) * i,
        v = z + Math.cos(i * 2.4) * i;
      const s = h * (1 - i * 0.115);
      if (roadDistance(u, v) < 3 + s * 1.38) continue;
      kopjes.push({ x: u, z: v, s, h: 2.1 - i * 0.15, a: i * 2, v: 0 });
      shade.push([u, v, s * 1.9]);
      addCollider(u, v, s * 1.18, s * 2);
    }
  }
  instanced(scene, rocks, kopjes, { view: 310 });

  instanced(
    scene,
    rocks,
    spots(100, (x, z) => noise(x * 0.03, z * 0.03 + 30) > 0.5, [0.35, 1.3], 1.15, 1.8, 1.15),
  );
  instanced(scene, rocks, thicket(15, [0.4, 0.9], 1.15, 1.8, 1.5, 0, 1.15), { size: 70 });
  const mound = new Geo();
  mound.loft(
    [
      [0, -0.3, 0, 0.9],
      [0, 0.3, 0, 0.62],
      [0.05, 1, 0, 0.42],
      [0.1, 1.7, 0, 0.28],
      [0.12, 2.2, 0, 0.06],
    ],
    '#b0683c',
    { sides: 10, smooth: 3 },
  );
  mound.loft(
    [
      [0.3, -0.2, 0.3, 0.5],
      [0.35, 0.8, 0.35, 0.24],
      [0.35, 1.2, 0.35, 0.05],
    ],
    '#b0683c',
    { sides: 8, smooth: 3 },
  );
  instanced(
    scene,
    [[[mound.build(), rockM]]],
    spots(40, () => true, [0.6, 1.2], 0.5, 1.2, 2.1),
  );
  const log = new Geo();
  limb(
    log,
    [
      [-1.7, 0.22, 0, 0.2],
      [-0.4, 0.24, 0.1, 0.24],
      [1.2, 0.2, 0, 0.19],
      [2, 0.22, -0.1, 0.12],
    ],
    '#7a6753',
    9,
  );
  limb(
    log,
    [
      [0.6, 0.3, 0.1, 0.1],
      [1, 0.8, 0.4, 0.05],
    ],
    '#7a6753',
    6,
  );
  instanced(scene, [[[log.build(), bark]]], thicket(12, [0.8, 1.3], 0.8, 1.5, 2, 0, 0.45), { size: 70 });
  const reedM = foliage(tex.grass, { sway: 0.03, glow: 0.2 }),
    reeds = [];
  for (let i = 0; i < 420; i++) {
    const z = rr(-370, 370),
      d = rr(9.4, 14) * (rnd() < 0.5 ? -1 : 1);
    if (roadDistance(riverX(z) + d * Math.hypot(1, riverSlope(z)), z) < 4) continue;
    reeds.push({
      x: riverX(z) + d * Math.hypot(1, riverSlope(z)),
      z,
      a: rr(0, 6),
      s: rr(1.1, 1.9),
      h: rr(1, 1.5),
      v: 0,
    });
  }
  // Reed beds and small bushes follow the bends, with open sand between
  // colonies. The hash here is independent of the scenery and animal seeds.
  const scrub = [];
  for (const sign of [-1, 1]) {
    for (let z = -365; z < 365; z += 0.64) {
      const start = riverX(z),
        stretch = Math.hypot(1, riverSlope(z));
      const margin = noise(z * 0.16, sign * 3.7);
      if (margin < 0.39) continue;
      for (let i = 0; i < 5; i++) {
        const h = hash(z + sign, i);
        const d = 9.82 + h * 1.96 + 0.52 * i;
        const x = start + sign * d * stretch;
        const b = z + 0.92 * hash(i, z);
        if (ground(x, b) < WATER - 0.25 || roadDistance(x, b) < 4.3) continue;
        const scale = 0.6 + margin * 1.28;
        reeds.push({ x, z: b, s: scale, h: 0.5 + h * 0.83, a: 6.28 * hash(z, i), v: 0 });
      }
      if (margin > 0.67) {
        const x = start + sign * (13 + hash(z, sign) * 5.9) * stretch;
        if (roadDistance(x, z) > 4.5)
          scrub.push({
            x,
            z,
            s: 1 + hash(sign, z),
            h: 0.34 + hash(z, 3) * 0.38,
            a: hash(z, sign) * 6.28,
            v: 0,
          });
      }
    }
  }
  instanced(scene, [[[tuft('#a2aa69', 1), reedM]]], reeds, { cast: false, tint: 0.25, view: 110 });
  // Pockets of low scrub mark the feet of acacias and break up the open slopes.
  for (const tree of scattered) {
    const count = 2 + Math.floor(6 * hash(tree.x, tree.z));
    for (let i = 0; i < count; i++) {
      const t = hash(tree.x + i, tree.z) * 6.28;
      const radius = 1 + 3.7 * hash(tree.z + i, tree.x);
      const x = tree.x + Math.cos(t) * radius,
        z = tree.z + Math.sin(t) * radius;
      if (roadDistance(x, z) < 4 || Math.hypot(x, z) < 11) continue;
      const s = 0.85 + hash(x, z) * 0.88;
      scrub.push({ x, z, a: 6.28 * hash(z, x), s, h: 0.42 + hash(t, s) * 0.32, v: 0 });
    }
  }
  instanced(scene, bush, scrub, { cast: false, tint: 0.26, view: 190 });
}
/** Upright crossed cards. `tile` gives each card's [u, v, width, height] in its sheet; `base` darkens the root. */
function cards(n, w, h, tile, color, base, offset = 0) {
  const g = new Geo(),
    k = C(color);
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI) / n,
      c = (Math.cos(a) * w) / 2,
      s = (Math.sin(a) * w) / 2,
      [u0, v0, uw, vh] = tile(i),
      q = [
        [-c, 0, -s, 0, 0],
        [c, 0, s, 1, 0],
        [c, h, s, 1, 1],
        [-c, h, -s, 0, 1],
      ];
    for (const m of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z, u, v] = q[m],
        b = base + v * (1 - base),
        l = Math.hypot(x * 0.8, 1, z * 0.8);
      // Offset grass crowns to avoid a hard X at ground level when viewed
      // from above. Each side of the tuft has its own root and silhouette.
      g.p.push(x + s * offset, y - 0.04, z - c * offset);
      g.n.push((x * 0.8) / l, 1 / l, (z * 0.8) / l);
      g.c.push(k.r * b, k.g * b, k.b * b);
      g.a.push(u0 + (0.01 + u * 0.98) * uw, v0 + (0.005 + v * 0.985) * vh, 1);
    }
  }
  return g.build(true);
}
const tuft = (color, w) => cards(3, w, w * 0.8, (i) => [i / 4, 0, 0.25, 1], color, 0.62);
// Fill the middle distance with wider banks of grass behind the individual tufts.
// All three layers plus loose gravel take four draws.
function buildGrass(scene) {
  const atlas = grassAtlas(tex.grass),
    detail = closeCover(scene),
    near = grassRing(scene, atlas, 76, 0.96, 34, false),
    far = grassRing(scene, atlas, 64, 3.6, 108, true),
    scoped = grassRing(scene, atlas, 64, 3.6, 108, true);
  return (q, quality, focus) => {
    detail(focus || q, quality);
    near(q, quality);
    // Keep the travel grid intact when raising and lowering the scope.
    far(focus ? null : q, quality);
    scoped(focus, quality, q);
  };
}

/** Grass follows the player on a wrapping grid, so only newly exposed cells are rebuilt. */
function grassRing(scene, atlas, S, STEP, R, far) {
  const span = far ? 8.2 : 2.62;
  const camp = colliders.filter((c) => c.r >= 2 && Math.hypot(c.x, c.z) < 20),
    tip = C('#d6b572'),
    lush = C('#809353');
  const layer = groundLayer(
    scene,
    cards(2, span, 1, (i) => [i / 4, 0, 0.25, 1], '#ffffff', 0.66, far ? 0.36 : 0.45),
    foliage(atlas, {
      sway: far ? 0.004 : 0.044,
      fade: R,
      glow: 0.12,
      grass: true,
      far,
      anchor: far ? groundFocus : viewer,
    }),
    S,
    STEP,
    far ? 4 : 2,
    (a, b, o, c) => {
      const h1 = hash(a, b),
        h2 = hash(b + 50, a),
        x = (a + h1) * STEP,
        z = (b + h2) * STEP,
        w = cover(x, z),
        bank = riverDist(x, z),
        pad = far ? 2.6 : 0,
        edge = Math.min(roadDistance(x, z) - 2.27, bank - 12.6, Math.hypot(x, z) - 10.8) - pad,
        patch = noise(x * 0.071, z * 0.071 + 7),
        growth =
          (0.7 + 0.41 * smooth(0.17, 0.68, patch + 0.23 * (noise(x * 0.34, z * 0.34) - 0.4))) *
          smooth(-0.16, 0.96, edge + (h1 - 0.5) * 0.91),
        height = growth * (0.62 + h1 * 0.42 + 0.37 * noise(x * 0.069, z * 0.069)),
        width = (0.94 + h2 * 0.24) * Math.min(1, height * 1.56, far ? 0.54 + 0.48 * smooth(14, 25, bank) : 1);
      if (
        height < (far ? 0.42 : 0.36) ||
        (w > 0.1 && onTrail(x, z)) ||
        (x * x + z * z < 625 && camp.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 1.05 + pad))
      )
        return false;
      o.position.set(x, ground(x, z) - (far ? 0.075 : 0.016), z);
      o.rotation.y = hash(a + 112, b - 38) * Math.PI;
      o.scale.set(width, height, width);
      o.updateMatrix();
      // Fit both roots to the local slope while keeping the stems upright.
      // Do this just once, when a cell wraps into view.
      const e = o.matrix.elements;
      for (let axis = 0; axis <= 8; axis += 8) {
        const dx = e[axis] * 0.5 * span,
          dz = e[axis + 2] * 0.5 * span;
        e[axis + 1] = (ground(x + dx, z + dz) - ground(x - dx, z - dz)) / span;
      }

      const verdant = Math.max(
        w,
        (1 - smooth(14, 32, bank)) * 0.73,
        smooth(0.27, 0.82, noise(x * 0.046, z * 0.046 + 7)) * 0.86,
      );
      groundColor(x, z, c).lerp(tip, 0.75).lerp(lush, verdant);
      c.multiplyScalar(0.94 + 0.54 * h2 + 0.29 * patch);
      return true;
    },
  );
  layer.mesh.receiveShadow = !far;
  return (q, quality, eye) => {
    layer.mesh.visible = !!q;
    if (!q) return;
    layer.mesh.geometry.setDrawRange(0, far && quality === 'low' ? 6 : 12);
    layer.update(q, eye);
  };
}

// In the first few metres, individual leaves and stones break up the path
// edges. Short grass grows in the centre strip, away from the wheel tracks.
function closeCover(scene) {
  const blades = groundLayer(
    scene,
    bladeGeometry(),
    foliage(null, { sway: 0.17, fade: 10, glow: 0.12, thin: 0.21, anchor: groundFocus }),
    38,
    0.58,
    1.1,
    (a, b, o, c) => {
      const seed = hash(a, b + 61),
        x = (a + seed) * 0.58,
        z = (b + hash(b - 13, a)) * 0.58;
      const road = roadDistance(x, z),
        bank = riverDist(x, z),
        patch = noise(x * 0.29, z * 0.29);
      const verge = smooth(1.38, 3.75, road + patch * 0.91);
      const strip = (1 - smooth(0.1, 0.64, road)) * smooth(0.47, 0.79, patch) * 0.24;
      const height =
        (verge + strip) *
        (0.26 + 0.66 * seed) *
        smooth(9.95, 12.9, bank) *
        smooth(8.9, 11.7, Math.hypot(x, z));
      if (height < 0.065 || (cover(x, z) > 0.1 && onTrail(x, z))) return false;
      o.position.set(x, ground(x, z), z);
      o.rotation.y = hash(b + 14, a) * 6.28;
      o.scale.set(0.58 + seed * 0.7, height, 0.58 + seed * 0.7);
      o.updateMatrix();
      groundColor(x, z, c)
        .lerp(pale, 0.52)
        .lerp(green, Math.max(1 - smooth(13, 20, bank), patch * 0.58));
      c.multiplyScalar(0.57 + hash(a + 37, b) * 0.82);
      return true;
    },
  );
  const stones = groundLayer(
    scene,
    new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: '#96816c' }),
    20,
    1.28,
    1.2,
    (a, b, o, c) => {
      const size = hash(a + 93, b + 42),
        x = (a + hash(a, b - 45)) * 1.28,
        z = (b + hash(b + 28, a)) * 1.28;
      if (size < 0.47 || riverDist(x, z) < 9.6) return false;
      const scale = (0.024 + 0.066 * Math.pow(hash(b + 47, a), 3)) * (1 + rockiness(x, z));
      o.position.set(x, ground(x, z) - scale * 0.15, z);
      o.rotation.set(size * 0.31, hash(b, a + 80) * 6.28, 0);
      o.scale.set(scale * 1.24, scale * 0.69, scale * 0.93);
      o.updateMatrix();
      c.setScalar(0.34 + 0.89 * hash(a, b));
      return true;
    },
  );
  return (q, quality) => {
    blades.mesh.geometry.setDrawRange(0, quality === 'low' ? 36 : 81);
    blades.update(q);
    stones.update(q);
  };
}
