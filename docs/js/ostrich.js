import * as THREE from '../lib/three.module.min.js';
import { Geo, rr } from './geo.js';
import { surface } from './materials.js';

/** The ostrich uses lofted surfaces and individual feather cards. */
export function buildOstrich(hairMap) {
  const skin = (x, y, z) => {
    if (y < 1.46) {
      if (y > 1.08) return '#403730';
      if (y > 0.92) return '#7e6758';
      return y < 0.17 || Math.abs(y - 0.64) < 0.06 ? '#79695c' : '#a58c78';
    }
    if (y < 1.6) return dark;
    if (y < 1.69) return '#ded7c4';
    return z > 0.69 ? '#b9a58e' : '#96897b';
  };
  const dark = '#1c1917',
    J = [
      [0, 0, 0],
      [0.13, 1.16, -0.02],
      [-0.13, 1.16, -0.02],
      [0.13, 1.16, -0.02],
      [-0.13, 1.16, -0.02],
      [0.15, 0.64, 0.1],
      [-0.15, 0.64, 0.1],
      [0.15, 0.64, 0.1],
      [-0.15, 0.64, 0.1],
      [0, 1.42, 0.42],
      [0, 1.4, -0.5],
    ];
  const lod = (sides, rings, feathers) => {
    const P = [],
      N = [],
      C = [],
      A = [],
      U = [],
      SI = [],
      SW = [],
      push = (g, w) => {
        for (let i = 0; i < g.p.length; i += 3) {
          P.push(g.p[i], g.p[i + 1], g.p[i + 2]);
          N.push(g.n[i], g.n[i + 1], g.n[i + 2]);
          C.push(g.c[i], g.c[i + 1], g.c[i + 2]);
          A.push(g.a[i], g.a[i + 1], g.a[i + 2]);
          U.push(0, 0);
          const [a, b, k] = w(g.p[i], g.p[i + 1], g.p[i + 2]);
          SI.push(a, b, 0, 0);
          SW.push(1 - k, k, 0, 0);
        }
      };
    const body = new Geo();
    body.loft(
      [
        [0, 1.36, -0.62, 0.05],
        [0, 1.4, -0.46, 0.2, 0.19],
        [0, 1.4, -0.12, 0.32, 0.31],
        [0, 1.38, 0.18, 0.29, 0.3],
        [0, 1.4, 0.4, 0.16, 0.2],
        [0, 1.46, 0.52, 0.07, 0.09],
      ],
      dark,
      { sides, smooth: rings },
    );
    push(body, () => [0, 9, 0]);
    const neck = new Geo();
    neck.loft(
      [
        [0, 1.4, 0.36, 0.13, 0.15],
        [0, 1.53, 0.53, 0.11, 0.12],
        [0, 1.65, 0.61, 0.077, 0.084],
        [0, 1.84, 0.695, 0.055, 0.061],
        [0, 2.08, 0.712, 0.043, 0.052],
        [0, 2.25, 0.69, 0.04, 0.047],
        [0, 2.37, 0.744, 0.053, 0.052],
      ],
      skin,
      { sides, smooth: rings },
    );
    neck.loft(
      [
        [0, 2.36, 0.682, 0.032, 0.036],
        [0, 2.39, 0.746, 0.074, 0.074],
        [0, 2.385, 0.824, 0.062, 0.056],
        [0, 2.364, 0.89, 0.037, 0.023],
        [0, 2.355, 0.973, 0.025, 0.012],
        [0, 2.348, 0.987, 0.007, 0.004],
      ],
      (x, y, z) => (z > 0.86 ? (y < 2.357 ? '#795246' : '#bd8967') : y > 2.418 ? '#786657' : '#b5a28e'),
      { sides, smooth: rings },
    );
    for (const m of [1, -1]) {
      neck.ball(m * 0.058, 2.405, 0.8, 0.021, '#473b30', { ry: 0.026, rz: 0.03 });
      neck.ball(m * 0.065, 2.405, 0.803, 0.018, '#140f0a', { mask: 2, rz: 0.02 });
      neck.ball(m * 0.08, 2.413, 0.807, 0.003, '#ece8d9', { mask: 2, sides: 5 });
      neck.ball(m * 0.03, 2.373, 0.907, 0.004, '#352820', { rz: 0.011, sides: 5 });
    }
    push(neck, (x, y) => [0, 9, Math.min(1, Math.max(0, (y - 1.4) / 0.3))]);
    [1, -1].forEach((m, i) => {
      const l = new Geo();
      l.loft(
        [
          [m * 0.1, 1.36, -0.04, 0.1, 0.16],
          [m * 0.13, 1.12, 0, 0.085, 0.12],
          [m * 0.145, 0.84, 0.043, 0.046, 0.057],
          [m * 0.15, 0.64, 0.072, 0.039, 0.047],
          [m * 0.15, 0.4, 0.056 + m * 0.05, 0.024, 0.029],
          [m * 0.15, 0.12, 0.02 + m * 0.085, 0.026, 0.03],
          [m * 0.15, 0.05, 0.03 + m * 0.09, 0.034, 0.04],
        ],
        skin,
        { sides: Math.max(6, sides - 4), smooth: rings },
      );
      l.loft(
        [
          [m * 0.14, 0.035, -0.03 + m * 0.09, 0.03, 0.03],
          [m * 0.14, 0.03, 0.12 + m * 0.09, 0.034, 0.028],
          [m * 0.135, 0.02, 0.22 + m * 0.09, 0.014, 0.014],
        ],
        '#94705c',
        { sides: 7 },
      );
      l.loft(
        [
          [m * 0.17, 0.03, 0.02 + m * 0.09, 0.02],
          [m * 0.2, 0.02, 0.13 + m * 0.09, 0.01],
        ],
        '#94705c',
        { sides: 6 },
      );
      push(l, (x, y) => [1 + i, 5 + i, Math.min(1, Math.max(0, (0.72 - y) / 0.16))]);
    });
    const start = P.length / 3,
      col = new THREE.Color();
    for (let i = 0; i < feathers; i++) {
      const tail = i < feathers * 0.22,
        z = tail ? rr(-0.62, -0.45) : rr(-0.52, 0.34),
        a = tail ? rr(-0.2, 3.34) : rr(-0.75, 3.89),
        k = Math.sqrt(Math.max(0.02, 1 - ((z + 0.08) / 0.56) ** 2)),
        nx = Math.cos(a),
        ny = Math.sin(a),
        x = nx * 0.3 * k,
        y = 1.4 + ny * 0.29 * k,
        L = tail ? rr(0.26, 0.42) : rr(0.2, 0.32),
        w = (feathers > 200 ? 0.1 : 0.2) * rr(0.8, 1.3),
        wing = !tail && Math.abs(nx) > 0.8 && z < -0.15 && ny < 0.24;
      const f = new THREE.Vector3(nx * 0.3, tail ? rr(-0.16, 0.47) : -0.35 - rr(0, 0.3), -1).normalize(),
        s = new THREE.Vector3(nx, ny, 0).cross(f).normalize(),
        n = new THREE.Vector3(nx, ny + 0.2, 0).normalize(),
        b = rr(0.75, 1.25),
        u = Math.floor(rr(0, 4)) / 4;
      col.set(tail || wing ? '#e4decb' : ny > 0.1 ? '#3c3935' : '#242323').multiplyScalar(b);
      const p = (t, q) => [
        x + f.x * L * t + n.x * 0.06 * Math.sin(t * 3) + (s.x * q * w) / 2,
        y + f.y * L * t + n.y * 0.06 * Math.sin(t * 3) + (s.y * q * w) / 2,
        z + f.z * L * t + (s.z * q * w) / 2,
        u + (q + 1) / 8,
        1 - t,
      ];
      for (const [t0, t1] of [
        [0, 0.5],
        [0.5, 1],
      ]) {
        const Q = [p(t0, -1), p(t0, 1), p(t1, 1), p(t1, -1)];
        for (const m of [0, 1, 2, 0, 2, 3]) {
          const v = Q[m];
          P.push(v[0], v[1], v[2]);
          N.push(n.x, n.y, n.z);
          C.push(col.r, col.g, col.b);
          A.push(0, 0, 0);
          U.push(v[3], v[4]);
          SI.push(tail ? 10 : 0, 0, 0, 0);
          SW.push(1, 0, 0, 0);
        }
      }
    }
    const g = new THREE.BufferGeometry(),
      set = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    set('position', P, 3);
    set('normal', N, 3);
    set('color', C, 3);
    set('aux', A, 3);
    set('uv', U, 2);
    set('skinWeight', SW, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    g.addGroup(0, start, 0);
    g.addGroup(start, P.length / 3 - start, 1);
    g.computeBoundingSphere();
    return g;
  };
  return {
    joints: J,
    rest: [0.078, -0.078, 0, 0],
    biped: true,
    skull: [0, 2.38, 0.8],
    skullR: 0.13,
    body: [1.4, -0.08, 0.34, 0.3],
    width: 0.3,
    length: 1.6,
    height: 2.45,
    geos: { near: lod(20, 5, 620), far: lod(7, 2, 110) },
    materials: [
      surface('ostrich'),
      new THREE.MeshStandardMaterial({
        map: hairMap,
        vertexColors: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.75,
      }),
    ],
  };
}
