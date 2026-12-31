import * as THREE from '../lib/three.module.min.js';
import { Geo, rnd, rr, mesh } from './geo.js';
import { surface, groundMaterial, foliage, skyMaterial, waterMaterial, contactMaterial, viewer, tex, rockMaterial, barkMaterial } from './materials.js';
import { models, bytes, unpack } from './assets.js';

export const loadFlora = () => Promise.all(['acacia', 'olive', 'rock'].map(async n => { models[n] = unpack(await bytes(n + '.bin')); }));

import { SIZE, BOUND, WATER, N, H, smooth, lerp, riverX, riverDist, riverSlope, hash, noise, ground, roadDistance, rockiness } from "./terrain.js";
export * from "./terrain.js";

/** Dense woodland where baboons and leopards live. Each has a winding trail through it. */
export const THICKETS = [[-70, -55, 34, .7], [55, 98, 30, 2.2], [-70, 200, 36, 1.2], [200, 215, 36, .3], [170, -235, 34, 1.9], [-235, 85, 38, 2.7]].map(([x, z, r, a]) => ({ x, z, r, a }));
/** 0 outside, rising to 1 in the heart of a thicket. */
export function cover(x, z) { let m = 0; for (const t of THICKETS) { const d = Math.hypot(x - t.x, z - t.z); if (d < t.r + 8) m = Math.max(m, 1 - smooth(t.r - 8, t.r + 7, d + (noise(x * .12, z * .12) - .5) * 9)); } return m; }
function onTrail(x, z) { for (const t of THICKETS) { const c = Math.cos(t.a), s = Math.sin(t.a), u = (x - t.x) * c + (z - t.z) * s, w = (z - t.z) * c - (x - t.x) * s; if (Math.abs(u) < t.r + 8 && Math.abs(w - Math.sin(u * .11) * 5) < 2.7) return true; } return false; }
const C = h => new THREE.Color(h);
const gold = C('#a2854a'), pale = C('#b89c62'), green = C('#75833a'), mud = C('#6b5236'), bed = C('#3d3a28'), dirt = C('#b07f4e'), moss = C('#4d5a2a');
/** Ground tint. `aux`, when given, receives grass amount, mud cracks and shade. */
function groundColor(x, z, out, aux) {
  const d = riverDist(x, z), c = cover(x, z), camp = 1 - smooth(9, 19, Math.hypot(x, z)), bare = smooth(.62, .8, noise(x * .021 + 40, z * .021)) * (1 - c), trail = c > .1 && onTrail(x, z) ? 1 : 0;
  out.copy(gold).lerp(pale, noise(x * .03, z * .03)).lerp(dirt, bare * .7);
  out.lerp(green, Math.max((1 - smooth(16, 60, d)) * .85, smooth(.55, .8, noise(x * .015, z * .015 + 80)) * .5)).lerp(moss, c * .8);
  out.lerp(mud, 1 - smooth(11, 16, d)).lerp(bed, 1 - smooth(7, 10.5, d)).lerp(dirt, Math.max(camp * .8, trail * .6));
  if (aux) { const bank = 1 - smooth(11.5, 15.5, d); aux.push(Math.max(0, .78 - bare * .7 - bank - camp - trail * .7), bank, c * .9, rockiness(x,z)); }
  return out;
}

export const colliders = [];
const grid = new Map();
const gridKey = (i,j) => i * 1000 + j;
function addCollider(x, z, r, height = 6) {
  const c = { x, z, r, top: ground(x,z) + height };
  colliders.push(c);
  // A ray in the neighbouring cell may graze the edge of this collider.
  const span = r + .22;
  for (let i = Math.floor((x - span) / 10); i <= Math.floor((x + span) / 10); i++) {
    for (let j = Math.floor((z - span) / 10); j <= Math.floor((z + span) / 10); j++) {
      const k = gridKey(i,j);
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
  if (!(len > 0) || (!dx && !dz)) return len;
  const high = Number.isFinite(endY) && Number.isFinite(p.y);
  const slope = high ? (endY - p.y) / len : 0;
  let i = Math.floor(p.x / 10), j = Math.floor(p.z / 10);
  const sx = Math.sign(dx), sz = Math.sign(dz);
  let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * 10 - p.x) / dx : Infinity;
  let tz = dz ? ((j + (dz > 0 ? 1 : 0)) * 10 - p.z) / dz : Infinity;
  const stepX = Math.abs(10 / dx), stepZ = Math.abs(10 / dz);
  // 2D DDA visits only the grid cells crossed by this ray.
  for (;;) {
    const local = grid.get(gridKey(i,j));
    if (local) for (const c of local) {
      const x = c.x - p.x, z = c.z - p.z, t = x * dx + z * dz;
      const r = c.r + (high ? 0 : .22);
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
      len = Math.min(len, high ? entry : Math.max(.35,entry));
    }
    if (Math.min(tx,tz) >= len) return len;
    if (tx <= tz) { i += sx; tx += stepX; }
    else { j += sz; tz += stepZ; }
  }
}
/** Pushes a circle out of trees and rocks. Returns true on contact. */
export function collide(p, radius) {
  let hit = false;
  const a = Math.floor(p.x / 10), b = Math.floor(p.z / 10);
  for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) {
    const local = grid.get(gridKey(i,j));
    if (local) for (const c of local) {
      const dx = p.x - c.x, dz = p.z - c.z, min = c.r + radius;
      if (dx * dx + dz * dz < min * min - 1e-10) {
        const d = Math.hypot(dx,dz);
        p.x = c.x + (d ? dx / d : 1) * min;
        p.z = c.z + (d ? dz / d : 0) * min;
        hit = true;
      }
    }
  }
  const r = Math.hypot(p.x, p.z);
  if (r > BOUND) { p.x *= BOUND / r; p.z *= BOUND / r; hit = true; }
  return hit;
}

function addTerrain(scene, grid) {
  // Split only the index buffer. Keeping shared normals across the 160 m
  // patches prevents seams without drawing the entire 800 m map every frame.
  const mat = groundMaterial(), indices = grid.index.array, patch = 40;
  for (let j = 0; j < N; j += patch) for (let i = 0; i < N; i += patch) {
    const tile = new THREE.BufferGeometry(), index = new Uint16Array(patch * patch * 6);
    for (const attr in grid.attributes) tile.setAttribute(attr,grid.attributes[attr]);
    for (let y = 0; y < patch; y++) {
      const offset = ((j + y) * N + i) * 6;
      index.set(indices.subarray(offset,offset + patch * 6),y * patch * 6);
    }
    tile.setIndex(new THREE.BufferAttribute(index,1));
    const width = patch * SIZE / N;
    const center = new THREE.Vector3((i + patch / 2) * SIZE / N - SIZE / 2,10,(j + patch / 2) * SIZE / N - SIZE / 2);
    tile.boundingSphere = new THREE.Sphere(center,Math.hypot(width * .71,20));
    const m = new THREE.Mesh(tile,mat);
    m.receiveShadow = true;
    scene.add(m);
    batches.push({m, center, radius:tile.boundingSphere.radius, terrain:true});
  }
}

// Culling and geometry swaps are independent of the shadow camera. Keep
// nearby objects casting even while the main camera faces away from them.
function updateBatches(p, far, quality) {
  const lod = quality === 'low' ? 22 : quality === 'medium' ? 34 : quality === 'ultra' ? 70 : 48;
  const horizon = quality === 'low' ? .8 : quality === 'medium' ? .9 : 1;
  for (const b of batches) {
    const d = Math.hypot(b.center.x - p.x,b.center.z - p.z);
    const nearest = d - b.radius;
    b.m.visible = nearest < (b.terrain ? far + 20 : Math.min(far, b.view * horizon));
    if (b.terrain || !b.m.visible) continue;
    b.m.castShadow = b.cast && nearest < 55;
    if (b.far) {
      const near = d < lod + (b.m.geometry === b.near ? 6 : 0);
      b.m.geometry = near ? b.near : b.far;
    }
  }
}

export function buildWorld(scene) {
  grid.clear(); colliders.length = shade.length = batches.length = 0;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), pos = g.attributes.position, col = [], aux = [], c = C('#fff');
  for (let i = 0; i < pos.count; i++) { pos.setY(i, H[i]); groundColor(pos.getX(i), pos.getZ(i), c, aux); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); g.computeVertexNormals();
  addTerrain(scene,g);

  const wv = [], wu = [], wi = [], cols = 6, rows = 200;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const z = j / rows * SIZE - SIZE / 2; wv.push(riverX(z) + (i / cols - .5) * 28 * Math.hypot(1, riverSlope(z)), WATER, z); wu.push(i / cols, z);
    if (j < rows && i < cols) { const k = j * (cols + 1) + i, l = k + cols + 1; wi.push(k, l, k + 1, k + 1, l, l + 1); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3)); wg.setAttribute('uv2x', new THREE.Float32BufferAttribute(wu, 2)); wg.setIndex(wi);
  scene.add(new THREE.Mesh(wg, waterMaterial()));

  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMaterial()); sky.renderOrder = 5; scene.add(sky);
  scatter(scene); camp(scene); treeShade(scene);
  const grass = buildGrass(scene);
  return {
    sky,
    update(p,quality = 'high') {
      viewer.value.copy(p);
      sky.position.set(p.x, 0, p.z);
      grass(p,quality);
      updateBatches(p,scene.fog?.far || 410,quality);
    }
  };
}

const shade = [], batches = [];
function treeShade(scene) {
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), contactMaterial(), shade.length), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3();
  shade.forEach(([x, z, r], i) => { o.position.set(x, ground(x, z) + .05, z); n.set(ground(x - 1, z) - ground(x + 1, z), 2, ground(x, z - 1) - ground(x, z + 1)).normalize(); o.quaternion.setFromUnitVectors(up, n); o.scale.setScalar(r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.computeBoundingSphere(); scene.add(m);
}
/** `parts` is a list of variants, each a list of [geometry, material]. */
function instanced(scene, parts, list, { cast = true, tint = .12, size = 105, view = 190 } = {}) {
  const o = new THREE.Object3D(), buckets = new Map(), c = new THREE.Color();
  for (const s of list) { const k = `${Math.floor(s.x / size)},${Math.floor(s.z / size)},${s.v % parts.length}`; buckets.has(k) ? buckets.get(k).push(s) : buckets.set(k, [s]); }
  for (const b of buckets.values()) for (const [geo, material] of parts[b[0].v % parts.length]) {
    const m = new THREE.InstancedMesh(geo, material, b.length);
    b.forEach((s, i) => { o.position.set(s.x, ground(s.x, s.z) - .12, s.z); o.rotation.set(0, s.a, 0); o.scale.set(s.s, s.s * (s.h || 1), s.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (material.isMeshStandardMaterial) return; const h = hash(s.x, s.z); m.setColorAt(i, c.setRGB(1 + (h - .5) * tint * 2, 1 + (hash(s.z, s.x) - .5) * tint, 1 - h * tint)); });
    m.receiveShadow = material.isMeshStandardMaterial || false;
    m.computeBoundingSphere(); scene.add(m);
    const {center,radius} = m.boundingSphere;
    batches.push({m,center,radius,near:geo,far:geo.userData.far,cast,view:geo.userData.far ? 410 : view});
  }
}
function spots(n, ok, scale, r, blot) {
  const out = [];
  for (let tries = 0; out.length < n && tries < n * 30; tries++) {
    const x = rr(-370, 370), z = rr(-370, 370);
    if (Math.hypot(x, z) < 26 || riverDist(x, z) < 15 || cover(x, z) > .05 || !ok(x, z)) continue;
    place(out, x, z, scale, r, blot);
  }
  return out;
}
function place(out, x, z, scale, r, blot) {
  if (roadDistance(x,z) < 3.5 + (r || 0) * scale[1]) return;
  const s = { x, z, a: rr(0, 6.28), s: rr(...scale), v: rnd() * 1000 | 0 }; out.push(s); if (r) addCollider(x, z, r * s.s, (r > 1 && r < 1.5 ? 1.15 : r === .8 ? .45 : r === .5 ? 2.1 : 6) * s.s); if (blot) shade.push([x, z, blot * s.s]); }
/** Fills every thicket with evenly spaced plants, leaving the trail open. */
function thicket(gap, scale, r, blot, clear = 0, inner = 0) {
  const out = [];
  for (const t of THICKETS) for (let x = -t.r - 6; x < t.r + 6; x += gap) for (let z = -t.r - 6; z < t.r + 6; z += gap) {
    const px = t.x + x + rr(-.38, .38) * gap, pz = t.z + z + rr(-.38, .38) * gap, c = cover(px, pz);
    if (c < .3 + inner || rnd() > c + .25 || onTrail(px, pz) || riverDist(px, pz) < 15 || (clear && (onTrail(px + clear, pz) || onTrail(px - clear, pz) || onTrail(px, pz + clear) || onTrail(px, pz - clear)))) continue;
    place(out, px, pz, scale, r, blot);
  }
  return out;
}
function scatter(scene) {
  const bark = surface('bark'), rockM = surface('rock'), limb = (g, pts, col, sides = 8) => g.loft(pts, col, { sides, smooth: 3 }), white = c => c;
  const leaf = foliage(tex.leaves, { sway: .006, glow: .2 }), shrub = foliage(tex.bush, { sway: .012, glow: .2 }), frond = foliage(tex.fern, { sway: .03, glow: .15, fade: 120 });
  const tree = n => { const g = models[n].geos.near; g.userData.far = models[n].geos.far; return [[g, [barkMaterial(tex[n + 0]), barkMaterial(tex[n + 1]), leaf]]]; };
  const acacia = tree('acacia'), olive = tree('olive');
  const scattered = spots(190, (x, z) => noise(x * .02 + 5, z * .02) > .42, [1.05, 2.1], .2, 2.2);
  for (const [x,z,s] of [[10,21,1.9],[-23,16,1.8],[-5,39,1.17],[23,31,1.5],[-35,45,1.48]]) {
    place(scattered,x,z,[s,s],.2,2.2);
  }
  instanced(scene,[acacia],scattered,{size:70});
  instanced(scene, [olive], spots(60, (x, z) => riverDist(x, z) < 36, [1, 1.7], .32, 2.4), { size: 60 });
  instanced(scene, [olive, olive, acacia], thicket(6.3, [1.05, 1.75], .3, 2.6, 1.2), { size: 50, tint: .2 });
  const bush = [[[cards(3,1.9,1.9,k => [k / 4,0,.25,1],'#ffffff',.55),shrub]]];
  instanced(scene, bush, spots(300, () => true, [.6, 1.25], 0, 1), {view:140});
  instanced(scene, bush, thicket(3.1, [.8, 1.6], 0, 1.2, .5), { size: 70, tint: .22 });
  instanced(scene, [[[cards(3, 1.5, 1.5, k => [k % 2 / 2, 0, .5, 1], '#ffffff', .5), frond]]], thicket(2.6, [.5, 1.05], 0, 0), { cast: false, size: 70, tint: .25 });

  const baobab = new Geo(), bl = new Geo();
  baobab.loft([[0, -.6, 0, 2.1], [0, .5, 0, 1.6], [0, 2.6, 0, 1.4], [0, 5.2, 0, 1.2], [0, 6.5, 0, .6]], '#a08c7a', { sides: 14, smooth: 4 });
  for (let i = 0; i < 8; i++) { const a = i * .785, x = Math.cos(a), z = Math.sin(a), e = rr(2.8, 3.8), y = rr(7.4, 8.8); limb(baobab, [[x * .4, 5.2, z * .4, .5], [x * 1.7, 6.7, z * 1.7, .25], [x * e, y, z * e, .06]], '#a08c7a', 7); bl.leaves(x * e, y + .1, z * e, 1.1, .6, 14, 1.2, '#7c8c45'); }
  const bg = bl.build(true), bu = bg.attributes.uv; for (let i = 0; i < bu.count; i++) bu.setXY(i, bu.getX(i) / 4, bu.getY(i) / 2);
  instanced(scene, [[[baobab.build(), bark], [bg, leaf]]], spots(14, (x, z) => riverDist(x, z) > 45, [.9, 1.3], 1.6, 3.4));

  const rocks = [[[models.rock.geos.near, rockMaterial()]]];
  instanced(scene, rocks, spots(100, (x, z) => noise(x * .03, z * .03 + 30) > .5, [.35, 1.3], 1.15, 1.8)); instanced(scene, rocks, thicket(15, [.4, .9], 1.15, 1.8, 1.5), { size: 70 });
  const mound = new Geo(); mound.loft([[0, -.3, 0, .9], [0, .3, 0, .62], [.05, 1, 0, .42], [.1, 1.7, 0, .28], [.12, 2.2, 0, .06]], '#b0683c', { sides: 10, smooth: 3 }); mound.loft([[.3, -.2, .3, .5], [.35, .8, .35, .24], [.35, 1.2, .35, .05]], '#b0683c', { sides: 8, smooth: 3 });
  instanced(scene, [[[mound.build(), rockM]]], spots(40, () => true, [.6, 1.2], .5, 1.2));
  const log = new Geo(); limb(log, [[-1.7, .22, 0, .2], [-.4, .24, .1, .24], [1.2, .2, 0, .19], [2, .22, -.1, .12]], '#7a6753', 9); limb(log, [[.6, .3, .1, .1], [1, .8, .4, .05]], '#7a6753', 6);
  instanced(scene, [[[log.build(), bark]]], thicket(12, [.8, 1.3], .8, 1.5, 2), { size: 70 });
  const reedM = foliage(tex.grass, { sway: .03, glow: .2 }), reeds = [];
  for (let i = 0; i < 420; i++) { const z = rr(-370, 370), d = rr(9.4, 14) * (rnd() < .5 ? -1 : 1); if (roadDistance(riverX(z) + d * Math.hypot(1,riverSlope(z)),z) < 4) continue; reeds.push({ x: riverX(z) + d * Math.hypot(1, riverSlope(z)), z, a: rr(0, 6), s: rr(1.1, 1.9), h: rr(1, 1.5), v: 0 }); }
  instanced(scene, [[[tuft('#93a34e', 1), reedM]]], reeds, { cast: false, tint: .25 });
}
/** Upright crossed cards. `tile` gives each card's [u, v, width, height] in its sheet; `base` darkens the root. */
function cards(n, w, h, tile, color, base) {
  const g = new Geo(), k = C(color);
  for (let i = 0; i < n; i++) { const a = i * Math.PI / n, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, [u0, v0, uw, vh] = tile(i), q = [[-c, 0, -s, 0, 0], [c, 0, s, 1, 0], [c, h, s, 1, 1], [-c, h, -s, 0, 1]]; for (const m of [0, 1, 2, 0, 2, 3]) { const [x, y, z, u, v] = q[m], b = base + v * (1 - base), l = Math.hypot(x * .8, 1, z * .8); g.p.push(x, y - .04, z); g.n.push(x * .8 / l, 1 / l, z * .8 / l); g.c.push(k.r * b, k.g * b, k.b * b); g.a.push(u0 + (.01 + u * .98) * uw, v0 + (.005 + v * .985) * vh, 1); } }
  return g.build(true);
}
const tuft = (color, w) => cards(3, w, w * .8, i => [i / 4, 0, .25, 1], color, .62);
function camp(scene) {
  const g = new Geo({ round: .05 }), y = ground(-9, 6);
  for (const [x, z] of [[-10, 9], [-14, 3]]) {
    const w = 1.8, h = 2.3, l = 2.2, V = (a, b, c) => new THREE.Vector3(x + a, y + b, z + c), col = '#d8c9a0';
    g.quad(V(-w, 0, -l), V(-w, 0, l), V(0, h, l), V(0, h, -l), col); g.quad(V(w, 0, l), V(w, 0, -l), V(0, h, -l), V(0, h, l), col);
    g.tri(V(-w, 0, l), V(w, 0, l), V(0, h, l), '#b9a878'); g.tri(V(w, 0, -l), V(-w, 0, -l), V(0, h, -l), '#b9a878');
    g.tri(V(-.5, .01, l + .02), V(.5, .01, l + .02), V(0, 1.7, l + .02), '#4a3f2c'); addCollider(x, z, 2, 2.3);
  }
  for (let i = 0; i < 8; i++) { const a = i * .785; g.box(-6.5 + Math.cos(a) * .8, y + .1, 4 + Math.sin(a) * .8, .35, .3, .35, '#7c6d60', .7, .7); }
  g.box(-6.5, y + .15, 4, 1.1, .16, .16, '#4a3222'); g.box(-6.5, y + .25, 4, .16, .16, 1.1, '#4a3222');
  g.box(-8, y + .3, .5, 1, .6, .6, '#7a5b36'); g.box(-7.6, y + .3, -.6, .6, .6, .6, '#556040');
  shade.push([-10, 9, 3.4], [-14, 3, 3.4], [-6.5, 4, 1.5]); scene.add(mesh(g, surface('cloth')));
}
/** Grass follows the player on a wrapping grid, so only newly exposed cells are rebuilt. */
function buildGrass(scene) {
  const S = 88, STEP = 1.08, R = 44;
  const m = new THREE.InstancedMesh(cards(2,1.72,.94,i=>[i/4,0,.25,1],'#ffffff',.56),
    foliage(tex.grass,{sway:.105, fade:R, glow:.19, thin:.38, grass:true}),S*S);
  m.frustumCulled = false; m.receiveShadow = true; scene.add(m);
  const o = new THREE.Object3D(), c = new THREE.Color(), tip = C('#e2cf98'), lush = C('#8fa04a'), seen = new Int32Array(S * S * 2).fill(1e9); let lx = 1e9, lz = 1e9;
  return (q,quality) => {
    // The wrapping coordinates and phase stay fixed across quality changes.
    // Reduce the number of crossed cards per clump on constrained devices.
    m.geometry.setDrawRange(0, quality === 'low' ? 6 : 12);
    if (Math.hypot(q.x - lx, q.z - lz) < 2.5) return;
    lx = q.x; lz = q.z; const ci = Math.round(q.x / STEP), cj = Math.round(q.z / STEP);
    for (let i = -S / 2; i < S / 2; i++) for (let j = -S / 2; j < S / 2; j++) {
      const a = ci + i, b = cj + j, k = (((a % S) + S) % S) * S + (((b % S) + S) % S); if (seen[k * 2] === a && seen[k * 2 + 1] === b) continue; seen[k * 2] = a; seen[k * 2 + 1] = b;
      const h1 = hash(a, b), h2 = hash(b + 50, a), x = (a + h1) * STEP, z = (b + h2) * STEP, w = cover(x, z);
      const bare = roadDistance(x,z) < 2.6 + h2 * .65 || riverDist(x, z) < 13 || Math.hypot(x, z) < 13 || (w > .1 && onTrail(x, z)) || noise(x * .16, z * .16 + 7) + h2 * .25 < .15, s = bare ? 0 : .67 + h2 * .36 + noise(x * .07, z * .07) * .6;
      o.position.set(x, ground(x, z), z); o.rotation.y = h1 * 20; o.scale.set(s,s * (.38 + h1 * .25 + .35 * noise(x*.06,z*.06)),s); o.updateMatrix();
      m.setMatrixAt(k, o.matrix); m.setColorAt(k, groundColor(x, z, c).lerp(tip, .5 * (1 - w)).lerp(lush, w * .5).multiplyScalar(1.6 + h1 * .4));
    }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  };
}
