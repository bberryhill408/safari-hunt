import * as THREE from '../lib/three.module.min.js';

const cache = new Map(), V = THREE.Vector3;
const lin = hex => { if (!cache.has(hex)) cache.set(hex, new THREE.Color(hex)); return cache.get(hex); };
export const v = (x, y, z) => new V(x, y, z);
let seed = 7;
export function seedGeometry(value) { seed = value; }
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const rr = (a, b) => a + rnd() * (b - a);
/** Mesh density: `sides` scales ring segments, `rings` is the minimum curve subdivision. */
export const quality = { sides: 1, rings: 1 };

/**
 * Smooth-shaded mesh builder. Colours are a hex value or a function of position.
 * The `aux` attribute holds distance along the part, distance around it, and a surface mask
 * (0 plain, 1 patterned coat, 2 glossy) that the materials use for fur, spots and stripes.
 */
export class Geo {
  constructor({ plain = [], round = 0, mask = 1 } = {}) { this.p = []; this.n = []; this.c = []; this.a = []; this.plain = new Set(plain); this.round = round; this.mask = mask; }
  vert(q, n, col, s, t, mask) {
    if (typeof col === 'function') col = col(q.x, q.y, q.z);
    const k = lin(col), m = mask ?? this.mask;
    this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.c.push(k.r, k.g, k.b); this.a.push(s, t, m === 1 && this.plain.has(col) ? 0 : m);
  }
  tri(a, b, c, col, mask) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const q of [a, b, c]) this.vert(q, n, col, q.z + q.x, q.y, mask);
  }
  quad(a, b, c, d, col, mask) { this.tri(a, b, c, col, mask); this.tri(a, c, d, col, mask); }
  /** pts: [x, y, z, sideRadius, upRadius?] */
  loft(pts, col, { sides = 8, smooth = 0, mask, flat = false } = {}) {
    if (smooth) pts = spline(pts, Math.max(smooth, quality.rings));
    sides = Math.round(sides * quality.sides);
    const c = pts.map(p => v(p[0], p[1], p[2])), S = [0], T = [];
    for (let i = 1; i < c.length; i++) S.push(S[i - 1] + c[i].distanceTo(c[i - 1]));
    const girth = pts.reduce((m, p) => m + p[3] + (p[4] ?? p[3]), 0) / pts.length * Math.PI;
    const rings = pts.map((p, i) => {
      const t = c[Math.min(i + 1, c.length - 1)].clone().sub(c[Math.max(i - 1, 0)]).normalize(); T.push(t);
      const s = Math.abs(t.x) > .9 ? v(0, 1, 0) : v(1, 0, 0);
      s.addScaledVector(t, -s.dot(t)).normalize();
      const n = t.clone().cross(s), out = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * Math.PI * 2 - Math.PI / 2;
        out.push(c[i].clone().addScaledVector(s, Math.cos(a) * p[3]).addScaledVector(n, Math.sin(a) * (p[4] ?? p[3])));
      }
      return out;
    });
    const N = rings.map(r => r.map(() => v(0, 0, 0))), e1 = v(), e2 = v();
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides, a = rings[i][j], b = rings[i + 1][k];
      const n = e1.subVectors(rings[i][k], rings[i + 1][j]).cross(e2.subVectors(b, a)).clone();
      N[i][j].add(n); N[i][k].add(n); N[i + 1][k].add(n); N[i + 1][j].add(n);
    }
    for (const r of N) for (const n of r) n.normalize();
    const last = rings.length - 1, put = (i, j) => this.vert(rings[i][j % sides], N[i][j % sides], col, S[i], j / sides * girth, mask);
    for (let i = 0; i < last; i++) for (let j = 0; j < sides; j++) { put(i, j); put(i, j + 1); put(i + 1, j + 1); put(i, j); put(i + 1, j + 1); put(i + 1, j); }
    for (const [i, dir] of [[0, -1], [last, 1]]) {
      const n = T[i].clone().multiplyScalar(dir), cap = j => this.vert(rings[i][j % sides], flat ? n : N[i][j % sides], col, S[i], j / sides * girth, mask);
      for (let j = 0; j < sides; j++) { this.vert(c[i], n, col, S[i], (j + .5) / sides * girth, mask); if (dir > 0) { cap(j); cap(j + 1); } else { cap(j + 1); cap(j); } }
    }
    return this;
  }
  ball(x, y, z, r, col, { mask, sides = 8, ry = r, rz = r } = {}) {
    const p = []; for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI - Math.PI / 2; p.push([x, y, z + Math.sin(a) * rz, Math.max(.0001, Math.cos(a) * r), Math.max(.0001, Math.cos(a) * ry)]); }
    return this.loft(p, col, { sides, mask });
  }
  /** Box with optional taper of the top face and rounded edges. */
  box(x, y, z, w, h, d, col, tx = 1, tz = 1, shiftZ = 0) {
    const r = Math.min(this.round, w * .3, h * .3, d * .3), half = [w / 2, h / 2, d / 2];
    const place = q => { const k = q.y / h + .5; return v(x + q.x * (1 + (tx - 1) * k), y + q.y, z + q.z * (1 + (tz - 1) * k) + shiftZ * k); };
    const steps = r ? [0, .35, 1, 2, 2.65, 3] : [0, 3];
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const b = (ax + 1) % 3, c = (ax + 2) % 3, at = (u, w2) => {
        const f = (k, H) => k <= 1 ? -H + r * k : k >= 2 ? H - r * (3 - k) : 0, q = v(), core = v();
        q.setComponent(ax, s * half[ax]); q.setComponent(b, f(u, half[b])); q.setComponent(c, f(w2, half[c]));
        for (let i = 0; i < 3; i++) core.setComponent(i, Math.max(-half[i] + r, Math.min(half[i] - r, q.getComponent(i))));
        const n = q.clone().sub(core); if (!r) n.set(0, 0, 0).setComponent(ax, s); n.normalize();
        return [place(r ? core.addScaledVector(n, r) : q), n];
      };
      for (let i = 0; i < steps.length - 1; i++) for (let j = 0; j < steps.length - 1; j++) {
        const [A, B, C, D] = [at(steps[i], steps[j]), at(steps[i + 1], steps[j]), at(steps[i + 1], steps[j + 1]), at(steps[i], steps[j + 1])];
        for (const [q, n] of s > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) this.vert(q, n, col, q.z + q.x, q.y);
      }
    }
    return this;
  }
  /** Crossed leaf cards filling an ellipsoid. Normals point outwards for soft shading. */
  leaves(x, y, z, r, h, count, size, col) {
    for (let i = 0; i < count; i++) {
      const a = rr(0, 6.283), k = Math.sqrt(rr(.12, 1)), up = rr(-1, 1) * Math.sqrt(Math.max(0, 1 - k * k * .8)), o = v(Math.cos(a) * r * k, up * h, Math.sin(a) * r * k);
      const n = v(o.x / r, o.y / h * .8 + .55, o.z / r).normalize(), face = v(rr(-1, 1), rr(-.2, 1.2), rr(-1, 1)).normalize(), U = v(rr(-1, 1), rr(-.3, .3), rr(-1, 1)).cross(face).normalize(), W = U.clone().cross(face), s = size * rr(.75, 1.25) / 2;
      o.add(v(x, y, z)); const shade = .42 + .58 * Math.min(1, Math.max(0, (up + 1) / 2 * .7 + k * .35)), c = lin(col), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => [o.clone().addScaledVector(U, u * s).addScaledVector(W, w * s), u, w]);
      for (const m of [0, 1, 2, 0, 2, 3]) { const [p, u, w] = q[m]; this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r * shade, c.g * shade, c.b * shade); this.a.push(u / 2 + .5, w / 2 + .5, 1); }
    }
    return this;
  }
  build(uv = false) {
    const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3);
    if (uv) { const u = []; for (let i = 0; i < this.a.length; i += 3) u.push(this.a[i], this.a[i + 1]); f('uv', u, 2); } else f('aux', this.a, 3);
    g.computeBoundingSphere(); return g;
  }
}
function spline(pts, n) {
  const out = [], full = pts.map(p => [p[0], p[1], p[2], p[3], p[4] ?? p[3]]);
  for (let i = 0; i < full.length - 1; i++) {
    const [a, b, c, d] = [full[Math.max(i - 1, 0)], full[i], full[i + 1], full[Math.min(i + 2, full.length - 1)]];
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push(b.map((_, k) => { const q = .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); return k > 2 ? Math.max(.001, q) : q; }));
    }
  }
  out.push(full.at(-1));
  return out;
}
export const mesh = (geo, material, cast = true) => { const m = new THREE.Mesh(geo.build ? geo.build() : geo, material); m.castShadow = cast; m.receiveShadow = true; return m; };
