import * as THREE from '../lib/three.module.min.js';
import { Geo, rnd, rr, mesh } from './geo.js';
import { surface, groundMaterial, foliage, leafTexture, skyMaterial, waterMaterial, contactMaterial, viewer } from './materials.js';

export const SIZE = 800, BOUND = 330, WATER = -1.1;
const N = 200, CELL = SIZE / N;
export const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;

export const riverX = z => 95 + 45 * Math.sin(z * .013) + 18 * Math.sin(z * .034 + 1);
const riverSlope = z => .585 * Math.cos(z * .013) + .612 * Math.cos(z * .034 + 1);
export const riverDist = (x, z) => Math.abs(x - riverX(z)) / Math.hypot(1, riverSlope(z));

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = smooth(0, 1, x - i), g = smooth(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), f), lerp(hash(i, j + 1), hash(i + 1, j + 1), f), g);
}
export { noise, hash };

/** Dense woodland where baboons and leopards live. Each has a winding trail through it. */
export const THICKETS = [[-70, -55, 34, .7], [55, 98, 30, 2.2], [-70, 200, 36, 1.2], [200, 215, 36, .3], [170, -235, 34, 1.9], [-235, 85, 38, 2.7]].map(([x, z, r, a]) => ({ x, z, r, a }));
/** 0 outside, rising to 1 in the heart of a thicket. */
export function cover(x, z) { let m = 0; for (const t of THICKETS) { const d = Math.hypot(x - t.x, z - t.z); if (d < t.r + 8) m = Math.max(m, 1 - smooth(t.r - 8, t.r + 7, d + (noise(x * .12, z * .12) - .5) * 9)); } return m; }
function onTrail(x, z) { for (const t of THICKETS) { const c = Math.cos(t.a), s = Math.sin(t.a), u = (x - t.x) * c + (z - t.z) * s, w = (z - t.z) * c - (x - t.x) * s; if (Math.abs(u) < t.r + 8 && Math.abs(w - Math.sin(u * .11) * 5) < 2.7) return true; } return false; }
function rawHeight(x, z) {
  const d = riverDist(x, z), r = Math.hypot(x, z);
  let h = Math.max(0, noise(x * .012 + 9, z * .012 + 4) * 9 - 2) + noise(x * .05, z * .05) * 1.1;
  h *= smooth(14, 70, d) * lerp(.15, 1, smooth(18, 60, r));
  h -= 2.6 * (1 - smooth(5, 15, d));
  return h + smooth(BOUND, 400, r) * 22 * smooth(10, 40, d);
}
const H = new Float32Array((N + 1) ** 2);
for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = rawHeight(i * CELL - SIZE / 2, j * CELL - SIZE / 2);
export function ground(x, z) {
  const u = Math.min(N - .001, Math.max(0, (x + SIZE / 2) / CELL)), w = Math.min(N - .001, Math.max(0, (z + SIZE / 2) / CELL));
  const i = u | 0, j = w | 0, f = u - i, g = w - j, k = j * (N + 1) + i;
  const a = H[k], b = H[k + 1], c = H[k + N + 1], d = H[k + N + 2];
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}

const C = h => new THREE.Color(h);
const gold = C('#a2854a'), pale = C('#b89c62'), green = C('#75833a'), mud = C('#6b5236'), bed = C('#3d3a28'), dirt = C('#b07f4e'), moss = C('#4d5a2a');
/** Ground tint. `aux`, when given, receives grass amount, mud cracks and shade. */
function groundColor(x, z, out, aux) {
  const d = riverDist(x, z), c = cover(x, z), camp = 1 - smooth(9, 19, Math.hypot(x, z)), bare = smooth(.62, .8, noise(x * .021 + 40, z * .021)) * (1 - c), trail = c > .1 && onTrail(x, z) ? 1 : 0;
  out.copy(gold).lerp(pale, noise(x * .03, z * .03)).lerp(dirt, bare * .7);
  out.lerp(green, Math.max((1 - smooth(16, 60, d)) * .85, smooth(.55, .8, noise(x * .015, z * .015 + 80)) * .5)).lerp(moss, c * .8);
  out.lerp(mud, 1 - smooth(11, 16, d)).lerp(bed, 1 - smooth(7, 10.5, d)).lerp(dirt, Math.max(camp * .8, trail * .6));
  if (aux) { const bank = 1 - smooth(11.5, 15.5, d); aux.push(Math.max(0, .78 - bare * .7 - bank - camp - trail * .7), bank, c * .9); }
  return out;
}

export const colliders = [];
const grid = new Map(), key = (x, z) => Math.floor(x / 10) * 1000 + Math.floor(z / 10);
function addCollider(x, z, r) {
  const c = { x, z, r }; colliders.push(c);
  const k = key(x, z); grid.has(k) ? grid.get(k).push(c) : grid.set(k, [c]);
}
/** How far a camera boom from `p` along (dx, dz) can extend before a trunk or rock blocks it. */
export function boom(p, dx, dz, len) {
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const c of grid.get(key(p.x + i * 10, p.z + j * 10)) || []) {
    const x = c.x - p.x, z = c.z - p.z, t = x * dx + z * dz; if (t <= 0 || t > len + c.r) continue; const q = x * x + z * z - t * t, R = c.r + .22; if (q < R * R) len = Math.min(len, Math.max(.7, t - Math.sqrt(R * R - q)));
  }
  return len;
}
/** Pushes a circle out of trees and rocks. Returns true on contact. */
export function collide(p, radius) {
  let hit = false;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const c of grid.get(key(p.x + i * 10, p.z + j * 10)) || []) {
    const dx = p.x - c.x, dz = p.z - c.z, min = c.r + radius, d = Math.hypot(dx, dz);
    if (d < min && d > .001) { p.x = c.x + dx / d * min; p.z = c.z + dz / d * min; hit = true; }
  }
  const r = Math.hypot(p.x, p.z);
  if (r > BOUND) { p.x *= BOUND / r; p.z *= BOUND / r; hit = true; }
  return hit;
}

export function buildWorld(scene) {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), pos = g.attributes.position, col = [], aux = [], c = C('#fff');
  for (let i = 0; i < pos.count; i++) { pos.setY(i, H[i]); groundColor(pos.getX(i), pos.getZ(i), c, aux); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 3)); g.computeVertexNormals();
  const land = new THREE.Mesh(g, groundMaterial()); land.receiveShadow = true; scene.add(land);

  const wv = [], wu = [], wi = [], cols = 6, rows = 200;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const z = j / rows * SIZE - SIZE / 2; wv.push(riverX(z) + (i / cols - .5) * 28 * Math.hypot(1, riverSlope(z)), WATER, z); wu.push(i / cols, z);
    if (j < rows && i < cols) { const k = j * (cols + 1) + i, l = k + cols + 1; wi.push(k, l, k + 1, k + 1, l, l + 1); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3)); wg.setAttribute('uv2x', new THREE.Float32BufferAttribute(wu, 2)); wg.setIndex(wi);
  scene.add(new THREE.Mesh(wg, waterMaterial()));

  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMaterial()); sky.renderOrder = -2; scene.add(sky);
  const far = new Geo(), peak = (x, z, r, h, base, snow) => {
    const seg = 34, rows = 9, q = [], cb = C(base), haze = C('#d9b98f'), cs = C('#f4efe8'), k = C('#000'), p = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j < seg; j++) { const a = j / seg * 6.283, t = i / rows, n = noise(j * .9 % seg + x, i * .8 + z) - .5, R = r * (Math.pow(1 - t, 1.35) + .09) * (1 + n * .22); p.push(new THREE.Vector3(x + Math.cos(a) * R, -20 + (h + 20) * t * (1 + n * .05), z + Math.sin(a) * R)); }
    const tint = (x2, y, z2) => { const t = (y + 20) / (h + 20), lit = noise(Math.atan2(z2 - z, x2 - x) * 5 + 30, y * .07); k.copy(cb).multiplyScalar(.82 + lit * .36); if (snow && t + lit * .16 > .86) k.copy(cs).multiplyScalar(.82 + lit * .2); k.lerp(haze, .75 * (1 - Math.min(1, t * 1.5))); return '#' + k.getHexString(); };
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; q.push(a, a + seg, b + seg, b); far.quad(p[a], p[a + seg], p[b + seg], p[b], tint); }
    const top = p.slice(-seg); for (let j = 1; j < seg - 1; j++) far.tri(top[0], top[j + 1], top[j], tint);
  };
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + rr(-.1, .1); peak(Math.sin(a) * 600, Math.cos(a) * 600, rr(70, 130), rr(22, 58), '#a5907f'); }
  peak(-330, 490, 250, 135, '#8a8794', true);
  const mountains = new THREE.Mesh(far.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mountains.renderOrder = -1; mountains.material.depthWrite = false; scene.add(mountains);

  scatter(scene); camp(scene); treeShade(scene);
  const grass = buildGrass(scene);
  return { sky, update(p) { viewer.value.copy(p); sky.position.set(p.x, 0, p.z); mountains.position.set(p.x, 0, p.z); grass(p); } };
}

const shade = [];
function treeShade(scene) {
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), contactMaterial(), shade.length), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3();
  shade.forEach(([x, z, r], i) => { o.position.set(x, ground(x, z) + .05, z); n.set(ground(x - 1, z) - ground(x + 1, z), 2, ground(x, z - 1) - ground(x, z + 1)).normalize(); o.quaternion.setFromUnitVectors(up, n); o.scale.setScalar(r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.computeBoundingSphere(); scene.add(m);
}
/** `parts` is a list of variants, each a list of [geometry, material]. */
function instanced(scene, parts, list, { cast = true, tint = .12, size = 130 } = {}) {
  const o = new THREE.Object3D(), buckets = new Map(), c = new THREE.Color();
  for (const s of list) { const k = `${Math.floor(s.x / size)},${Math.floor(s.z / size)},${s.v % parts.length}`; buckets.has(k) ? buckets.get(k).push(s) : buckets.set(k, [s]); }
  for (const b of buckets.values()) for (const [geo, material] of parts[b[0].v % parts.length]) {
    const m = new THREE.InstancedMesh(geo, material, b.length);
    b.forEach((s, i) => { o.position.set(s.x, ground(s.x, s.z) - .12, s.z); o.rotation.set(0, s.a, 0); o.scale.set(s.s, s.s * (s.h || 1), s.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (material.isMeshStandardMaterial) return; const h = hash(s.x, s.z); m.setColorAt(i, c.setRGB(1 + (h - .5) * tint * 2, 1 + (hash(s.z, s.x) - .5) * tint, 1 - h * tint)); });
    m.castShadow = cast; m.receiveShadow = material.isMeshStandardMaterial || false; m.computeBoundingSphere(); scene.add(m);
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
function place(out, x, z, scale, r, blot) { const s = { x, z, a: rr(0, 6.28), s: rr(...scale), v: rnd() * 1000 | 0 }; out.push(s); if (r) addCollider(x, z, r * s.s); if (blot) shade.push([x, z, blot * s.s]); }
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
  const bark = surface('bark'), rockM = surface('rock'), broad = foliage(leafTexture.broad(), { sway: .008, glow: .22 }), fine = foliage(leafTexture.fine(), { sway: .006, glow: .28 }), frond = foliage(leafTexture.frond(), { sway: .04, glow: .22, fade: 120 });
  const limb = (g, pts, col, sides = 8) => g.loft(pts, col, { sides, smooth: 3 });
  const acacia = [0, 1].map(() => {
    const g = new Geo(), l = new Geo(), col = '#8a7058', h = rr(4.4, 5.4), lean = rr(-.6, .6);
    limb(g, [[.1, -.5, 0, .5], [0, .25, 0, .3], [lean * .3, h * .4, .1, .21], [lean, h * .72, 0, .16]], col, 9);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + rr(-.3, .3), R = i ? rr(1.7, 2.7) : .3, x = lean + Math.cos(a) * R, z = Math.sin(a) * R, y = h + rr(-.15, .5);
      limb(g, [[lean, h * .68, 0, .13], [lean + (x - lean) * .5, h * .86, z * .5, .085], [x, y + .1, z, .04]], col, 6); l.leaves(x, y + .3, z, 1.75, .42, 30, 1.45, i % 2 ? '#7f8f45' : '#8d984c');
    }
    return [[g.build(), bark], [l.build(true), fine]];
  });
  instanced(scene, acacia, spots(200, (x, z) => noise(x * .02 + 5, z * .02) > .42, [.85, 1.55], .4, 2.6));
  const tree = [0, 1, 2].map(i => {
    const g = new Geo(), l = new Geo(), col = i === 1 ? '#92816c' : '#7b6650', h = rr(5.6, 7);
    limb(g, [[.15, -.5, .1, .62], [0, .3, 0, .36], [.2, h * .45, .1, .27], [0, h * .8, 0, .13]], col, 9);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + rr(-.3, .3), R = k ? rr(1.2, 2.1) : 0, x = Math.cos(a) * R, z = Math.sin(a) * R, y = h * (k ? rr(.62, .95) : 1.05), w = rr(1.25, 1.75);
      if (k) limb(g, [[.12, h * .5, .05, .13], [x * .6, y - .5, z * .6, .08], [x, y, z, .03]], col, 6); l.leaves(x, y, z, w, w * .8, 30, 1.5, ['#5f7a38', '#6c843c', '#55703a'][(k + i) % 3]);
    }
    return [[g.build(), bark], [l.build(true), broad]];
  });
  instanced(scene, tree, spots(60, (x, z) => riverDist(x, z) < 36, [.85, 1.3], .5, 2.6));
  instanced(scene, tree, thicket(6.3, [.85, 1.45], .48, 3, 1.2), { size: 70, tint: .2 });
  const bush = [0, 1, 2].map(i => { const l = new Geo(), g = new Geo(); for (let k = 0; k < 4; k++) { const x = rr(-.6, .6), z = rr(-.6, .6); l.leaves(x, rr(.5, .8), z, .85, .65, 15, 1.05, ['#75853f', '#86894a', '#5f7638'][(i + k) % 3]); limb(g, [[x * .2, -.1, z * .2, .024], [x * .7, .5, z * .7, .009]], '#6d563f', 5); } return [[l.build(true), i === 1 ? fine : broad], [g.build(), bark]]; });
  instanced(scene, bush, spots(260, () => true, [.7, 1.4], 0, 1.3));
  instanced(scene, bush, thicket(3.3, [.85, 1.75], 0, 1.4, .5), { size: 70, tint: .22 });
  const fern = new Geo(); for (let i = 0; i < 6; i++) { const a = i * 1.05, c = Math.cos(a), s = Math.sin(a), w = .75, q = [[-w, 0], [w, 0], [w, 1.3], [-w, 1.3]].map(([u, y]) => [new THREE.Vector3(c * u + s * y * .42, y * .8, s * u - c * y * .42), u / w / 2 + .5, y / 1.3]), k = C('#6f8a3e'); for (const m of [0, 1, 2, 0, 2, 3]) { const [v, u, y] = q[m]; fern.p.push(v.x, v.y, v.z); fern.n.push(0, 1, 0); const b = .4 + y * .6; fern.c.push(k.r * b, k.g * b, k.b * b); fern.a.push(u, y, 1); } }
  instanced(scene, [[[fern.build(true), frond]]], thicket(2.5, [.55, 1.25], 0, 0), { cast: false, size: 70, tint: .25 });

  const baobab = new Geo(), bl = new Geo();
  baobab.loft([[0, -.6, 0, 2.1], [0, .5, 0, 1.6], [0, 2.6, 0, 1.4], [0, 5.2, 0, 1.2], [0, 6.5, 0, .6]], '#a08c7a', { sides: 14, smooth: 4 });
  for (let i = 0; i < 8; i++) { const a = i * .785, x = Math.cos(a), z = Math.sin(a), e = rr(2.8, 3.8), y = rr(7.4, 8.8); limb(baobab, [[x * .4, 5.2, z * .4, .5], [x * 1.7, 6.7, z * 1.7, .25], [x * e, y, z * e, .06]], '#a08c7a', 7); bl.leaves(x * e, y + .1, z * e, 1.1, .6, 14, 1.2, '#7c8c45'); }
  instanced(scene, [[[baobab.build(), bark], [bl.build(true), broad]]], spots(14, (x, z) => riverDist(x, z) > 45, [.9, 1.3], 1.6, 3.4));

  const boulder = i => { const g = new Geo(), N = 9; for (const [cx, cz, r, ry] of i ? [[0, 0, 1.05, .8], [1, .5, .6, .5]] : [[0, 0, 1.1, 1.05], [-.8, .6, .5, .4]]) { const p = (a, b) => { const y = Math.sin(b), k = Math.cos(b), n = .72 + .5 * noise(Math.cos(a) * 1.6 + 9 + i * 7, Math.sin(a) * 1.6 + y * 1.5 + 9); return new THREE.Vector3(cx + Math.cos(a) * k * r * n, y * ry * n + .15, cz + Math.sin(a) * k * r * n); }; for (let u = 0; u < N * 2; u++) for (let w = 0; w < N; w++) { const a = q => q / N * Math.PI, b = q => q / N * Math.PI - Math.PI / 2; g.quad(p(a(u), b(w)), p(a(u), b(w + 1)), p(a(u + 1), b(w + 1)), p(a(u + 1), b(w)), '#a39282'); } } return [[g.build(), rockM]]; };
  const rocks = [boulder(0), boulder(1)];
  instanced(scene, rocks, spots(90, (x, z) => noise(x * .03, z * .03 + 30) > .5, [.6, 1.9], .95, 1.7)); instanced(scene, rocks, thicket(15, [.6, 1.3], .95, 1.7, 1.5), { size: 70 });
  const mound = new Geo(); mound.loft([[0, -.3, 0, .9], [0, .3, 0, .62], [.05, 1, 0, .42], [.1, 1.7, 0, .28], [.12, 2.2, 0, .06]], '#b0683c', { sides: 10, smooth: 3 }); mound.loft([[.3, -.2, .3, .5], [.35, .8, .35, .24], [.35, 1.2, .35, .05]], '#b0683c', { sides: 8, smooth: 3 });
  instanced(scene, [[[mound.build(), rockM]]], spots(40, () => true, [.6, 1.2], .5, 1.2));
  const log = new Geo(); limb(log, [[-1.7, .22, 0, .2], [-.4, .24, .1, .24], [1.2, .2, 0, .19], [2, .22, -.1, .12]], '#7a6753', 9); limb(log, [[.6, .3, .1, .1], [1, .8, .4, .05]], '#7a6753', 6);
  instanced(scene, [[[log.build(), bark]]], thicket(12, [.8, 1.3], .8, 1.5, 2), { size: 70 });
  const reedM = foliage(leafTexture.grass(), { sway: .03, glow: .2 }), reeds = [];
  for (let i = 0; i < 420; i++) { const z = rr(-370, 370), d = rr(9.4, 14) * (rnd() < .5 ? -1 : 1); reeds.push({ x: riverX(z) + d * Math.hypot(1, riverSlope(z)), z, a: rr(0, 6), s: rr(1.1, 1.9), h: rr(1, 1.5), v: 0 }); }
  instanced(scene, [[[tuft('#93a34e', 1), reedM]]], reeds, { cast: false, tint: .25 });
}
/** Crossed grass cards, darker at the root. */
function tuft(color, w) {
  const g = new Geo(), k = C(color);
  for (let i = 0; i < 3; i++) { const a = i * 1.047, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, q = [[-c, -.04, -s, 0, 0], [c, -.04, s, 1, 0], [c, .9, s, 1, 1], [-c, .9, -s, 0, 1]]; for (const m of [0, 1, 2, 0, 2, 3]) { const [x, y, z, u, v] = q[m], b = .68 + v * .32; g.p.push(x, y, z); g.n.push(0, 1, 0); g.c.push(k.r * b, k.g * b, k.b * b); g.a.push(u, v, 1); } }
  return g.build(true);
}
function camp(scene) {
  const g = new Geo({ round: .05 }), y = ground(-9, 6);
  for (const [x, z] of [[-10, 9], [-14, 3]]) {
    const w = 1.8, h = 2.3, l = 2.2, V = (a, b, c) => new THREE.Vector3(x + a, y + b, z + c), col = '#d8c9a0';
    g.quad(V(-w, 0, -l), V(-w, 0, l), V(0, h, l), V(0, h, -l), col); g.quad(V(w, 0, l), V(w, 0, -l), V(0, h, -l), V(0, h, l), col);
    g.tri(V(-w, 0, l), V(w, 0, l), V(0, h, l), '#b9a878'); g.tri(V(w, 0, -l), V(-w, 0, -l), V(0, h, -l), '#b9a878');
    g.tri(V(-.5, .01, l + .02), V(.5, .01, l + .02), V(0, 1.7, l + .02), '#4a3f2c'); addCollider(x, z, 2);
  }
  for (let i = 0; i < 8; i++) { const a = i * .785; g.box(-6.5 + Math.cos(a) * .8, y + .1, 4 + Math.sin(a) * .8, .35, .3, .35, '#7c6d60', .7, .7); }
  g.box(-6.5, y + .15, 4, 1.1, .16, .16, '#4a3222'); g.box(-6.5, y + .25, 4, .16, .16, 1.1, '#4a3222');
  g.box(-8, y + .3, .5, 1, .6, .6, '#7a5b36'); g.box(-7.6, y + .3, -.6, .6, .6, .6, '#556040');
  shade.push([-10, 9, 3.4], [-14, 3, 3.4], [-6.5, 4, 1.5]); scene.add(mesh(g, surface('cloth')));
}
/** Grass follows the player on a wrapping grid, so only newly exposed cells are rebuilt. */
function buildGrass(scene) {
  const S = 84, STEP = 1.45, R = 58, m = new THREE.InstancedMesh(tuft('#ffffff', 1.25), foliage(leafTexture.grass(), { sway: .09, fade: R, glow: .2, thin: .45 }), S * S);
  m.frustumCulled = false; m.receiveShadow = true; scene.add(m);
  const o = new THREE.Object3D(), c = new THREE.Color(), tip = C('#e2cf98'), lush = C('#8fa04a'), seen = new Int32Array(S * S * 2).fill(1e9); let lx = 1e9, lz = 1e9;
  return q => {
    if (Math.hypot(q.x - lx, q.z - lz) < 2.5) return;
    lx = q.x; lz = q.z; const ci = Math.round(q.x / STEP), cj = Math.round(q.z / STEP);
    for (let i = -S / 2; i < S / 2; i++) for (let j = -S / 2; j < S / 2; j++) {
      const a = ci + i, b = cj + j, k = (((a % S) + S) % S) * S + (((b % S) + S) % S); if (seen[k * 2] === a && seen[k * 2 + 1] === b) continue; seen[k * 2] = a; seen[k * 2 + 1] = b;
      const h1 = hash(a, b), h2 = hash(b + 50, a), x = (a + h1) * STEP, z = (b + h2) * STEP, w = cover(x, z);
      const bare = riverDist(x, z) < 13 || Math.hypot(x, z) < 13 || (w > .1 && onTrail(x, z)) || noise(x * .16, z * .16 + 7) + h2 * .25 < .36, s = bare ? 0 : .45 + h2 * .5 + noise(x * .07, z * .07) * .45;
      o.position.set(x, ground(x, z), z); o.rotation.y = h1 * 20; o.scale.set(s, s * (.75 + h1 * .5), s); o.updateMatrix();
      m.setMatrixAt(k, o.matrix); m.setColorAt(k, groundColor(x, z, c).lerp(tip, .42 * (1 - w)).lerp(lush, w * .5).multiplyScalar(1.25 + h1 * .35));
    }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  };
}
