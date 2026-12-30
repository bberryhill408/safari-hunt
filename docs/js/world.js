import * as THREE from '../lib/three.module.min.js';
import { Geo, rnd, rr, mat, mesh } from './geo.js';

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
const gold = C('#c9a24c'), pale = C('#ddc07a'), green = C('#8b9a45'), mud = C('#7d5f3c'), bed = C('#57523a'), dirt = C('#b98a55');
function groundColor(x, z, out) {
  const d = riverDist(x, z);
  out.copy(gold).lerp(pale, noise(x * .03, z * .03)).lerp(dirt, smooth(.62, .8, noise(x * .021 + 40, z * .021)) * .7);
  out.lerp(green, Math.max((1 - smooth(16, 60, d)) * .85, smooth(.55, .8, noise(x * .015, z * .015 + 80)) * .5));
  out.lerp(mud, 1 - smooth(11, 16, d)).lerp(bed, 1 - smooth(7, 10.5, d));
  return out.lerp(dirt, (1 - smooth(9, 18, Math.hypot(x, z))) * .8);
}

export const colliders = [];
const grid = new Map(), key = (x, z) => Math.floor(x / 10) * 1000 + Math.floor(z / 10);
function addCollider(x, z, r) {
  const c = { x, z, r }; colliders.push(c);
  const k = key(x, z); grid.has(k) ? grid.get(k).push(c) : grid.set(k, [c]);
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
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N).rotateX(-Math.PI / 2), pos = g.attributes.position, col = [], c = C('#fff');
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, H[i]); groundColor(pos.getX(i), pos.getZ(i), c);
    const j = .95 + hash(i, 3) * .1; col.push(c.r * j, c.g * j, c.b * j);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const land = new THREE.Mesh(g, mat); land.receiveShadow = true; scene.add(land);

  // River ribbon
  const wv = [], wi = [], cols = 6, rows = 200;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const z = j / rows * SIZE - SIZE / 2;
    wv.push(riverX(z) + (i / cols - .5) * 28 * Math.hypot(1, riverSlope(z)), WATER, z);
    if (j < rows && i < cols) { const k = j * (cols + 1) + i, l = k + cols + 1; wi.push(k, l, k + 1, k + 1, l, l + 1); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3)); wg.setIndex(wi); wg.computeVertexNormals();
  const water = new THREE.Mesh(wg, new THREE.MeshPhongMaterial({ color: '#3f8f96', specular: '#ffe2b0', shininess: 60, transparent: true, opacity: .8, flatShading: true }));
  scene.add(water);

  // Sky, sun and far mountains
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;void main(){vec3 n=normalize(d);float h=max(n.y,0.);
      vec3 c=mix(vec3(.96,.80,.58),vec3(.55,.74,.86),smoothstep(0.,.28,h));c=mix(c,vec3(.25,.50,.74),smoothstep(.2,.9,h));
      float s=max(dot(n,normalize(vec3(-.55,.42,.5))),0.);c+=vec3(1.,.75,.4)*(pow(s,12.)*.28+smoothstep(.9975,.9985,s));
      gl_FragColor=vec4(c,1.);}`
  }));
  sky.renderOrder = -2; scene.add(sky);
  const far = new Geo(.03);
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + rr(-.1, .1), h = rr(25, 65), w = rr(60, 120);
    far.loft([[Math.sin(a) * 600, -20, Math.cos(a) * 600, w], [Math.sin(a) * 600, h * .5, Math.cos(a) * 600, w * .55], [Math.sin(a) * 600, h, Math.cos(a) * 600, w * .16]], '#c0a792', { sides: 7 });
  }
  far.loft([[-330, -20, 490, 230], [-330, 60, 490, 125], [-330, 105, 490, 62]], '#a8a0a4', { sides: 12 });
  far.loft([[-330, 105, 490, 62], [-330, 128, 490, 34], [-330, 132, 490, 14]], '#f3ece4', { sides: 12 });
  const mountains = new THREE.Mesh(far.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mountains.renderOrder = -1; mountains.material.depthWrite = false; scene.add(mountains);

  scatter(scene); camp(scene);
  const grass = buildGrass(scene);
  return {
    update(t, p) {
      sky.position.set(p.x, 0, p.z); mountains.position.set(p.x, 0, p.z);
      const a = wg.attributes.position;
      for (let i = 0; i < a.count; i++) a.array[i * 3 + 1] = WATER + Math.sin(t * 1.3 + i * 1.7) * .05 + Math.sin(t * .8 + i * .37) * .04;
      a.needsUpdate = true; grass(p);
    }
  };
}

function instanced(scene, geos, spots, cast = true) {
  const o = new THREE.Object3D(), buckets = new Map();
  // Split into regions so off-screen vegetation is culled.
  for (const s of spots) { const k = `${Math.floor(s.x / 140)},${Math.floor(s.z / 140)},${s.v % geos.length}`; buckets.has(k) ? buckets.get(k).push(s) : buckets.set(k, [s]); }
  for (const list of buckets.values()) {
    const m = new THREE.InstancedMesh(geos[list[0].v % geos.length], mat, list.length);
    list.forEach((s, i) => { o.position.set(s.x, ground(s.x, s.z) - .12, s.z); o.rotation.set(0, s.a, 0); o.scale.setScalar(s.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = cast; m.computeBoundingSphere(); scene.add(m);
  }
}
function spots(n, ok, scale, r) {
  const out = [];
  for (let tries = 0; out.length < n && tries < n * 30; tries++) {
    const x = rr(-370, 370), z = rr(-370, 370);
    if (Math.hypot(x, z) < 26 || riverDist(x, z) < 15 || !ok(x, z)) continue;
    const s = { x, z, a: rr(0, 6.28), s: rr(...scale), v: rnd() * 1000 | 0 }; out.push(s);
    if (r) addCollider(x, z, r * s.s);
  }
  return out;
}
function scatter(scene) {
  const acacia = [0, 1, 2].map(() => {
    const g = new Geo(.07), bark = '#6b4e35', h = rr(4.2, 5.4), lean = rr(-.6, .6);
    g.loft([[0, -.5, 0, .32], [lean * .3, h * .4, .1, .2], [lean, h * .72, 0, .16]], bark, { sides: 6 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + rr(-.4, .4), R = rr(1.5, 2.5), x = lean + Math.cos(a) * R, z = Math.sin(a) * R, y = h + rr(-.2, .5), w = rr(1.7, 2.5);
      g.loft([[lean, h * .7, 0, .13], [x * .7, h * .9, z * .7, .09], [x, y, z, .05]], bark, { sides: 5 });
      g.loft([[x, y - .22, z, w * .55], [x, y, z, w], [x, y + .38, z, w * .72], [x, y + .6, z, w * .2]], i % 2 ? '#6d7f38' : '#7d8c40', { sides: 9 });
    }
    return g.build();
  });
  instanced(scene, acacia, spots(210, (x, z) => noise(x * .02 + 5, z * .02) > .42, [.8, 1.5], .4));
  const river = [0, 1].map(() => {
    const g = new Geo(.08), h = rr(5, 6);
    g.loft([[0, -.5, 0, .4], [.2, h * .5, .1, .28], [0, h * .8, 0, .16]], '#5e4b36', { sides: 6 });
    for (let i = 0; i < 5; i++) { const x = rr(-1.6, 1.6), z = rr(-1.6, 1.6), y = h * .75 + rr(0, 1.8), w = rr(1.2, 1.9); g.loft([[x, y - w * .7, z, w * .5], [x, y, z, w], [x, y + w * .55, z, w * .75], [x, y + w * .9, z, w * .2]], i % 2 ? '#4f6f33' : '#5d7d3a', { sides: 8 }); }
    return g.build();
  });
  instanced(scene, river, spots(70, (x, z) => riverDist(x, z) < 34, [.8, 1.3], .5));
  const baobab = new Geo(.06);
  baobab.loft([[0, -.6, 0, 1.7], [0, 2, 0, 1.35], [0, 5.2, 0, 1.2], [0, 6.4, 0, .7]], '#8d7663', { sides: 10 });
  for (let i = 0; i < 7; i++) { const a = i * .9, x = Math.cos(a), z = Math.sin(a); baobab.loft([[x * .5, 5.4, z * .5, .45], [x * 2, 7, z * 2, .22], [x * 3.4, 8.2, z * 3.4, .08]], '#8d7663', { sides: 5 }); baobab.loft([[x * 3.2, 7.8, z * 3.2, .5], [x * 3.3, 8.3, z * 3.3, 1.1], [x * 3.4, 8.8, z * 3.4, .4]], '#7c8a45', { sides: 7 }); }
  instanced(scene, [baobab.build()], spots(14, (x, z) => riverDist(x, z) > 45, [.9, 1.3], 1.6));
  const bush = [0, 1].map(() => { const g = new Geo(.09); for (let i = 0; i < 4; i++) { const x = rr(-.6, .6), z = rr(-.6, .6), w = rr(.5, .85); g.loft([[x, -.1, z, w * .7], [x, w * .5, z, w], [x, w, z, w * .6], [x, w * 1.2, z, w * .15]], i % 2 ? '#79833f' : '#8c8b47', { sides: 7 }); } return g.build(); });
  instanced(scene, bush, spots(330, () => true, [.6, 1.4]), false);
  const rock = [0, 1].map(() => { const g = new Geo(.07); g.loft([[0, -.4, 0, 1.1, .9], [.1, .4, 0, 1, .8], [.15, .9, .1, .6, .5], [.2, 1.1, .1, .15]], '#9c8672', { sides: 7 }); g.loft([[1, -.3, .5, .6], [1, .3, .5, .5], [1.05, .55, .5, .15]], '#8c7866', { sides: 6 }); return g.build(); });
  instanced(scene, rock, spots(90, (x, z) => noise(x * .03, z * .03 + 30) > .5, [.6, 1.9], .95));
  const mound = new Geo(.07); mound.loft([[0, -.3, 0, .8], [0, .7, 0, .5], [.1, 1.7, 0, .28], [.12, 2.2, 0, .08]], '#a5683f', { sides: 7 });
  instanced(scene, [mound.build()], spots(40, () => true, [.6, 1.2], .5));
  const reed = new Geo(.12);
  for (let i = 0; i < 12; i++) { const x = rr(-.7, .7), z = rr(-.7, .7), h = rr(1, 2); reed.loft([[x, -.3, z, .035], [x * 1.1, h * .6, z * 1.1, .03], [x * 1.35, h, z * 1.35, .006]], i % 3 ? '#7f9444' : '#a59a55', { sides: 3 }); }
  const reeds = [];
  for (let i = 0; i < 260; i++) { const z = rr(-370, 370), d = rr(9.5, 13.5) * (rnd() < .5 ? -1 : 1), x = riverX(z) + d * Math.hypot(1, riverSlope(z)); reeds.push({ x, z, a: rr(0, 6), s: rr(.8, 1.3), v: 0 }); }
  instanced(scene, [reed.build()], reeds, false);
}
function camp(scene) {
  const g = new Geo(.04), y = ground(-9, 6);
  for (const [x, z] of [[-10, 9], [-14, 3]]) {
    const w = 1.8, h = 2.3, l = 2.2, V = (a, b, c) => new THREE.Vector3(x + a, y + b, z + c), col = '#d8c9a0';
    g.quad(V(-w, 0, -l), V(-w, 0, l), V(0, h, l), V(0, h, -l), col); g.quad(V(w, 0, l), V(w, 0, -l), V(0, h, -l), V(0, h, l), col);
    g.tri(V(-w, 0, l), V(w, 0, l), V(0, h, l), '#b9a878'); g.tri(V(w, 0, -l), V(-w, 0, -l), V(0, h, -l), '#b9a878');
    g.tri(V(-.5, .01, l + .02), V(.5, .01, l + .02), V(0, 1.7, l + .02), '#4a3f2c'); addCollider(x, z, 2);
  }
  for (let i = 0; i < 8; i++) { const a = i * .785; g.box(-6.5 + Math.cos(a) * .8, y + .1, 4 + Math.sin(a) * .8, .35, .3, .35, '#7c6d60', .7, .7); }
  g.box(-6.5, y + .15, 4, 1.1, .16, .16, '#4a3222'); g.box(-6.5, y + .25, 4, .16, .16, 1.1, '#4a3222');
  g.box(-8, y + .3, .5, 1, .6, .6, '#7a5b36'); g.box(-7.6, y + .3, -.6, .6, .6, .6, '#556040');
  const m = mesh(g); m.receiveShadow = true; scene.add(m);
}
function buildGrass(scene) {
  const S = 60, STEP = 2.1, geo = new THREE.BufferGeometry(), p = [];
  for (let i = 0; i < 6; i++) { const a = i * 1.05, x = Math.cos(a) * .16, z = Math.sin(a) * .16, w = .055; p.push(x - w * Math.sin(a), -.05, z + w * Math.cos(a), x + w * Math.sin(a), -.05, z - w * Math.cos(a), x * 2.6, .55 + (i % 3) * .17, z * 2.6); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), S * S);
  m.frustumCulled = false; scene.add(m);
  // Keep normals pointing up on both faces so blades match the ground.
  m.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
  const o = new THREE.Object3D(), c = new THREE.Color(), tip = C('#ecd390'); let lx = 1e9, lz = 1e9;
  return q => {
    if (Math.hypot(q.x - lx, q.z - lz) < 5) return;
    lx = q.x; lz = q.z; const ci = Math.round(q.x / STEP), cj = Math.round(q.z / STEP); let k = 0;
    for (let i = -S / 2; i < S / 2; i++) for (let j = -S / 2; j < S / 2; j++) {
      const a = ci + i, b = cj + j, h1 = hash(a, b), h2 = hash(b + 50, a), x = (a + h1) * STEP, z = (b + h2) * STEP;
      const edge = 1 - smooth(48, 62, Math.hypot(x - q.x, z - q.z)), bare = riverDist(x, z) < 12.5 || Math.hypot(x, z) < 13;
      o.position.set(x, ground(x, z), z); o.rotation.y = h1 * 20; o.scale.setScalar(bare ? 0 : edge * (.55 + h2 * .9)); o.updateMatrix();
      m.setMatrixAt(k, o.matrix); m.setColorAt(k++, groundColor(x, z, c).lerp(tip, .25 + h1 * .25));
    }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  };
}
