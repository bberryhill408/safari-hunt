import * as THREE from '../lib/three.module.min.js';

const cache = new Map(), V = THREE.Vector3;
const lin = hex => { if (!cache.has(hex)) cache.set(hex, new THREE.Color(hex)); return cache.get(hex); };
export const v = (x, y, z) => new V(x, y, z);
let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const rr = (a, b) => a + rnd() * (b - a);

/** Flat-shaded mesh builder. Colours are a hex value or a function of the face centre. */
export class Geo {
  constructor(jitter = .05) { this.p = []; this.c = []; this.jitter = jitter; }
  tri(a, b, c, col) {
    if (typeof col === 'function') col = col((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
    const k = lin(col), j = 1 + (rnd() - .5) * 2 * this.jitter;
    for (const q of [a, b, c]) { this.p.push(q.x, q.y, q.z); this.c.push(k.r * j, k.g * j, k.b * j); }
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  /** pts: [x, y, z, sideRadius, upRadius?] */
  loft(pts, col, { sides = 8, smooth = 0 } = {}) {
    if (smooth) pts = spline(pts, smooth);
    const c = pts.map(p => v(p[0], p[1], p[2]));
    const rings = pts.map((p, i) => {
      const t = c[Math.min(i + 1, c.length - 1)].clone().sub(c[Math.max(i - 1, 0)]).normalize();
      const s = Math.abs(t.x) > .9 ? v(0, 1, 0) : v(1, 0, 0);
      s.addScaledVector(t, -s.dot(t)).normalize();
      const n = t.clone().cross(s), out = [];
      for (let j = 0; j < sides; j++) {
        const a = (j + .5) / sides * Math.PI * 2;
        out.push(c[i].clone().addScaledVector(s, Math.cos(a) * p[3]).addScaledVector(n, Math.sin(a) * (p[4] ?? p[3])));
      }
      return out;
    });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      this.quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j], col);
    }
    const last = rings.length - 1;
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      this.tri(c[0], rings[0][k], rings[0][j], col);
      this.tri(c[last], rings[last][j], rings[last][k], col);
    }
    return this;
  }
  /** Box with optional taper of the top face. */
  box(x, y, z, w, h, d, col, tx = 1, tz = 1, shiftZ = 0) {
    const f = (sx, sy, sz) => v(x + sx * w / 2 * (sy > 0 ? tx : 1), y + sy * h / 2, z + sz * d / 2 * (sy > 0 ? tz : 1) + (sy > 0 ? shiftZ : 0));
    const [a, b, c, e] = [f(-1, -1, 1), f(1, -1, 1), f(1, 1, 1), f(-1, 1, 1)];
    const [g, h2, i, j] = [f(-1, -1, -1), f(1, -1, -1), f(1, 1, -1), f(-1, 1, -1)];
    this.quad(a, b, c, e, col); this.quad(h2, g, j, i, col); this.quad(b, h2, i, c, col);
    this.quad(g, a, e, j, col); this.quad(e, c, i, j, col); this.quad(g, h2, b, a, col);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
function spline(pts, n) {
  const out = [], full = pts.map(p => [p[0], p[1], p[2], p[3], p[4] ?? p[3]]);
  for (let i = 0; i < full.length - 1; i++) {
    const [a, b, c, d] = [full[Math.max(i - 1, 0)], full[i], full[i + 1], full[Math.min(i + 2, full.length - 1)]];
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push(b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
    }
  }
  out.push(full.at(-1));
  return out;
}
export const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const mesh = (geo, cast = true) => { const m = new THREE.Mesh(geo.build ? geo.build() : geo, mat); m.castShadow = cast; m.receiveShadow = false; return m; };
