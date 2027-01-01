import * as THREE from '../lib/three.module.min.js';
import { Geo } from './geo.js';
import { noiseMap } from './materials.js';

// Coyote webbing, field green Cordura, polymer, and rubber.
const web = '#988257',
  edge = '#b6a074',
  olive = '#666445',
  fabric = '#514e37',
  seam = '#343329',
  dark = '#242420',
  rubber = '#151715',
  metal = '#414342',
  tan = '#837354',
  clip = '#3b392b';
const sides = [-1, 1];
// Surface IDs share one draw and a single fabric atlas.
const GLASS = 2,
  PRINT = 3,
  PALS = 5,
  FLAP = 6;

// Ease the corners of padded equipment, leaving webbing, stitching and
// small metalwork crisp. Keep the denser geometry on the large pieces.
class Equipment extends Geo {
  // A panel can face along the body or out along either hip. Inset
  // stitching follows the taper, independent of the underlying texture.
  panel(kind, x, y, z, w, h, d, col, taper = 1, side = false) {
    const begin = this.p.length;
    this.round = Math.min(0.025, Math.min(w, h, d) * 0.31);
    super.box(x, y, z, w, h, d, col, taper, 0.89);
    for (let k = begin; k < this.p.length; k += 3) {
      const v = (this.p[k + 1] - y) / h + 0.5;
      const u = side ? (this.p[k + 2] - z) / d : (this.p[k] - x) / (w * (1 + (taper - 1) * v));
      this.a[k] = u + 0.5;
      this.a[k + 1] = v;
      this.a[k + 2] = kind;
      // Pull in the corners and soften the otherwise square pack profile.
      const pinch = Math.pow(Math.abs(2 * v - 1), 6);
      this.p[k] = (this.p[k] - x) * (1 - 0.095 * pinch) + x;
      this.p[k + 2] = (this.p[k + 2] - z) * (1 - 0.08 * pinch) + z;
    }
  }
  box(x, y, z, w, h, d, ...rest) {
    this.round = Math.min(w, h, d) > 0.03 ? Math.min(0.014, Math.min(w, h, d) * 0.23) : 0;
    return super.box(x, y, z, w, h, d, ...rest);
  }
}
function tube(g, path, r, color, n = 6) {
  g.loft(
    path.map((v) => [...v, r]),
    color,
    { sides: n },
  );
}
function flag(g, x, y, z, scale = 1) {
  const w = 0.114 * scale,
    h = 0.064 * scale;
  g.box(x, y, z, w + 0.012, h + 0.012, 0.006, dark);
  g.box(x, y, z - 0.004, w, h, 0.003, web);
  for (let i = 0; i < 7; i++) g.box(x, y + (h * (6 - i * 2)) / 13, z - 0.006, w, h / 13, 0.002, clip);
  g.box(x + w * 0.285, y + h * 0.23, z - 0.008, w * 0.43, h * 0.54, 0.002, seam);
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 5; i++)
      g.box(x + w * (0.13 + i * 0.076), y + h * (0.06 + r * 0.16), z - 0.01, 0.003, 0.003, 0.001, edge);
}
function helmet(g) {
  // Keep the skin visible around the glasses. The rear liner bridges the
  // original cropped scalp to the shell below the helmet rim.
  g.loft(
    [
      [0, 0.094, -0.014, 0.047, 0.051],
      [0, 0.122, -0.012, 0.077, 0.068],
      [0, 0.18, 0.013, 0.087, 0.104],
    ],
    '#362b20',
    { sides: 18 },
  );
  // Two curved, close-fitting lenses. Their frames follow the cheek
  // and the bridge rather than covering the whole face with a visor.
  const V = THREE.Vector3;
  for (const side of sides) {
    const lens = (u, v) => {
      const x = 0.008 + u * 0.061;
      const radius = 0.008 + 0.011 * Math.pow(Math.sin(Math.PI * u), 0.4);
      const y = 0.109 + 0.007 * (1 - u) + v * radius;
      const z = 0.166 - 8.3 * x * x - 0.003 * v * v;
      return new V(side * x, y, z);
    };
    const vertex = (i, j) => {
      const q = lens(i / 14, j / 3);
      const n = new V(q.x * 14.8, j * 0.1, 1).normalize();
      g.vert(q, n, '#202525', 0, 0, GLASS);
    };
    for (let i = 0; i < 14; i++) {
      for (let j = -3; j < 3; j++) {
        const a = side > 0 ? i : i + 1,
          b = side > 0 ? i + 1 : i;
        vertex(a, j);
        vertex(b, j);
        vertex(b, j + 1);
        vertex(a, j);
        vertex(b, j + 1);
        vertex(a, j + 1);
      }
    }
    for (const edge of [-1, 1]) {
      const path = [];
      for (let i = 0; i <= 10; i++) path.push(lens(i / 10, edge).toArray());
      tube(g, path, edge === 1 ? 0.0046 : 0.0019, rubber);
    }
    tube(g, [lens(0, -1).toArray(), lens(0, 1).toArray(), [0, 0.123, 0.169]], 0.003, rubber);
    tube(g, [lens(1, -1).toArray(), lens(1, 1).toArray(), [side * 0.083, 0.124, 0.051]], 0.0046, dark);
  }
  // High-cut shell with a lowered rear edge. Retain the gap over the headset.
  const shell = new Geo();
  shell.loft(
    [
      [0, 0.154, 0.032, 0.111, 0.139],
      [0, 0.159, 0.032, 0.118, 0.144],
      [0, 0.17, 0.032, 0.12, 0.145],
      [0, 0.214, 0.031, 0.117, 0.137],
      [0, 0.247, 0.029, 0.102, 0.119],
      [0, 0.275, 0.024, 0.069, 0.084],
      [0, 0.284, 0.024, 0.032, 0.048],
      [0, 0.287, 0.024, 0.008, 0.012],
    ],
    (x, y) => (y < 0.168 ? clip : tan),
    { sides: 26, smooth: 2, mask: PRINT },
  );
  for (let i = 0; i < shell.p.length; i += 3) {
    const t = Math.max(0, 1 - (shell.p[i + 1] - 0.154) / 0.085);
    shell.p[i + 1] -= Math.max(0, 0.053 - shell.p[i + 2]) * 0.43 * t;
  }
  for (const k of ['p', 'c', 'n', 'a']) g[k].push(...shell[k]);
  // Counterweight, elastic retention, battery cable and IR tabs.
  g.box(0, 0.166, -0.107, 0.122, 0.067, 0.029, seam, 0.92, 0.88, 0.009);
  g.panel(FLAP, 0, 0.169, -0.119, 0.109, 0.047, 0.018, olive);
  for (const s of sides) {
    g.box(s * 0.024, 0.17, -0.13, 0.01, 0.048, 0.006, seam);
    g.box(s * 0.025, 0.185, -0.134, 0.015, 0.009, 0.005, clip);
  }
  g.box(0, 0.284, 0.016, 0.053, 0.014, 0.099, seam);
  g.box(0, 0.294, 0.011, 0.038, 0.011, 0.07, '#4d5246');
  g.box(0, 0.302, -0.006, 0.019, 0.005, 0.021, '#b6ae94');
  // Folded binoculars sit above the brow. A shared hinge, rubber
  // eyecups, scalloped focus collars and recessed objectives catch light
  // separately from the textile helmet cover.
  tube(
    g,
    [
      [-0.06, 0.246, 0.186],
      [0.06, 0.246, 0.186],
    ],
    0.009,
    metal,
    10,
  );
  for (const sign of sides) {
    const pod = (h, r) => [sign * (0.04 + h * 0.024), 0.262 + h, 0.168 - h * 0.4, r];
    g.loft(
      [
        pod(-0.041, 0.021),
        pod(-0.034, 0.022),
        pod(-0.026, 0.018),
        pod(-0.011, 0.019),
        pod(0, 0.021),
        pod(0.041, 0.02),
        pod(0.054, 0.024),
        pod(0.064, 0.024),
      ],
      '#30312e',
      { sides: 14 },
    );
    for (const h of [-0.038, 0.006, 0.044, 0.05, 0.056, 0.063]) {
      const r = h < 0.04 ? 0.023 : 0.025;
      g.loft([pod(h, r), pod(h + 0.003, r)], h === 0.006 ? tan : rubber, { sides: 14 });
    }
    g.loft([pod(0.066, 0.019), pod(0.067, 0.018)], '#15222a', { sides: 16, mask: GLASS, flat: true });
    g.box(sign * 0.04, 0.268, 0.184, 0.035, 0.021, 0.018, '#47453c');
    tube(
      g,
      [
        [sign * 0.073, 0.19, 0.151],
        [sign * 0.063, 0.223, 0.167],
        [sign * 0.06, 0.252, 0.183],
      ],
      0.0025,
      '#342e22',
    );
    tube(
      g,
      [
        [sign * 0.084, 0.175, -0.075],
        [sign * 0.063, 0.212, -0.082],
        [sign * 0.038, 0.24, -0.084],
        [sign * 0.014, 0.262, -0.066],
        [0, 0.293, -0.033],
      ],
      0.003,
      rubber,
    );
  }
  // Front night-vision shroud and folded dovetail mount.
  g.box(0, 0.205, 0.168, 0.078, 0.075, 0.018, clip, 0.75, 1, -0.019);
  g.box(0, 0.205, 0.18, 0.052, 0.053, 0.014, metal, 0.84, 1, -0.013);
  g.box(0, 0.213, 0.194, 0.029, 0.061, 0.037, dark, 0.87, 1, -0.01);
  g.box(0, 0.25, 0.173, 0.039, 0.032, 0.073, metal);
  g.box(0, 0.258, 0.145, 0.058, 0.029, 0.032, rubber);
  tube(
    g,
    [
      [-0.03, 0.238, 0.197],
      [0.03, 0.238, 0.197],
    ],
    0.01,
    metal,
    10,
  );
  for (const s of sides) {
    tube(
      g,
      [
        [s * 0.047, 0.185, 0.166],
        [s * 0.104, 0.205, 0.092],
        [s * 0.113, 0.192, 0.01],
        [s * 0.101, 0.178, -0.04],
        [s * 0.052, 0.166, -0.122],
      ],
      0.008,
      clip,
      8,
    );
    tube(
      g,
      [
        [s * 0.043, 0.165, -0.134],
        [s * 0.043, 0.209, -0.11],
        [s * 0.047, 0.257, -0.067],
        [s * 0.042, 0.278, -0.017],
        [s * 0.041, 0.279, 0.064],
        [s * 0.043, 0.244, 0.122],
      ],
      0.006,
      web,
    );
    tube(
      g,
      [
        [s * 0.062, 0.17, 0.156],
        [s * 0.108, 0.174, 0.091],
        [s * 0.117, 0.173, 0.058],
      ],
      0.004,
      web,
    );
    g.box(s * 0.116, 0.181, 0.029, 0.016, 0.034, 0.111, fabric, 1, 0.86, 0.015);
    for (let k = 0; k < 5; k++) g.box(s * 0.125, 0.18, 0.066 - 0.017 * k, 0.009, 0.021, 0.009, clip);
    // Padded ear cups, suspension yoke and chin strap.
    tube(
      g,
      [
        [s * 0.087, 0.109, 0.036],
        [s * 0.077, 0.045, 0.075],
        [s * 0.046, 0.0, 0.097],
        [0, -0.013, 0.118],
      ],
      0.009,
      olive,
    );
    g.ball(s * 0.096, 0.097, 0.008, 0.024, rubber, { ry: 0.066, rz: 0.052, sides: 12 });
    g.ball(s * 0.111, 0.095, 0.008, 0.027, fabric, { ry: 0.057, rz: 0.044, sides: 12 });
    g.box(s * 0.134, 0.098, 0.008, 0.013, 0.053, 0.052, olive, 0.86, 0.8);
    tube(
      g,
      [
        [s * 0.123, 0.181, 0.028],
        [s * 0.14, 0.142, 0.026],
        [s * 0.136, 0.103, 0.044],
      ],
      0.005,
      rubber,
    );
    tube(
      g,
      [
        [s * 0.123, 0.181, 0.016],
        [s * 0.14, 0.14, -0.012],
        [s * 0.133, 0.093, -0.025],
      ],
      0.005,
      rubber,
    );
    g.ball(s * 0.14, 0.093, 0.021, 0.008, dark);
    g.box(s * 0.025, 0.194, 0.184, 0.006, 0.008, 0.004, edge);
  }
  tube(
    g,
    [
      [0.134, 0.065, 0.021],
      [0.14, 0.052, 0.074],
      [0.105, 0.053, 0.132],
      [0.048, 0.031, 0.172],
    ],
    0.004,
    rubber,
  );
  g.ball(0.037, 0.031, 0.174, 0.025, rubber, { ry: 0.013, rz: 0.013 });
}

// Bar tacks between strips of webbing give the vest depth at game distance.
function loops(g, y, z, n, sign = -1) {
  const step = 0.047;
  g.box(0, y, z, n * step, 0.023, 0.008, seam);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) * 0.5) * step;
    g.box(x, y + 0.001, z + 0.005 * sign, step - 0.003, 0.019, 0.009, web);
    g.box(x, y + 0.009, z + 0.01 * sign, step - 0.005, 0.003, 0.002, edge);
  }
}
function carrier(g) {
  // Loose, doubled neck gaiter, with staggered folds and a low
  // point in front. The head turns independently inside the opening.
  const collar = g.p.length;
  for (let i = 0; i < 5; i++) {
    const r = 0.104 - i * 0.006;
    const y = 0.197 + 0.023 * i;
    g.loft(
      [
        [0, y, 0.016, r, 0.114 - 0.006 * i],
        [0, y + 0.017, 0.013, r + 0.008, 0.115 - 0.005 * i],
        [0, y + 0.037, 0.009, r - 0.004, 0.104 - 0.006 * i],
      ],
      i % 2 ? '#665f40' : '#6d684f',
      { sides: 22 },
    );
  }
  for (let i = collar; i < g.p.length; i += 3) {
    const x = g.p[i],
      z = g.p[i + 2];
    g.p[i + 1] += 0.011 * Math.sin(25 * x + 7 * z + g.p[i + 1] * 23) - Math.max(z, 0) * 0.31;
  }

  // Both plates follow the torso. The fabric wraps below the armholes.
  g.loft(
    [
      [0, -0.155, 0.02, 0.171, 0.145],
      [0, -0.125, 0.02, 0.197, 0.163],
      [0, 0.06, 0.023, 0.198, 0.16],
      [0, 0.134, 0.022, 0.17, 0.156],
      [0, 0.198, 0.017, 0.137, 0.117],
    ],
    fabric,
    { sides: 16 },
  );
  g.panel(PRINT, 0, 0.019, -0.115, 0.33, 0.37, 0.091, olive, 0.83);
  g.panel(PALS, 0, 0.019, 0.144, 0.343, 0.359, 0.081, olive, 0.76);
  g.box(0, 0.125, 0.182, 0.163, 0.066, 0.012, seam);
  // Subdued chest flag faces forward.
  const patch = g.p.length;
  flag(g, 0, 0.125, -0.19, 0.91);
  for (let k = patch; k < g.p.length; k += 3) {
    g.p[k] *= -1;
    g.p[k + 2] *= -1;
    g.n[k] *= -1;
    g.n[k + 2] *= -1;
  }
  loops(g, 0.057, 0.184, 6, 1);
  for (const s of sides) {
    tube(
      g,
      [
        [s * 0.109, 0.126, -0.102],
        [s * 0.109, 0.206, -0.068],
        [s * 0.114, 0.237, -0.006],
        [s * 0.117, 0.205, 0.1],
        [s * 0.106, 0.116, 0.173],
      ],
      0.036,
      olive,
      10,
    );
    tube(
      g,
      [
        [s * 0.102, 0.135, -0.132],
        [s * 0.111, 0.24, -0.045],
        [s * 0.114, 0.267, 0.007],
        [s * 0.111, 0.218, 0.123],
        [s * 0.11, 0.144, 0.183],
      ],
      0.014,
      web,
      8,
    );
    g.panel(FLAP, s * 0.119, 0.17, 0.145, 0.071, 0.105, 0.068, tan, 0.88);
    g.box(s * 0.119, 0.145, 0.185, 0.047, 0.052, 0.021, clip);
    g.box(s * 0.119, 0.15, 0.199, 0.033, 0.023, 0.008, tan);
    for (let k = 0; k < 3; k++) g.box(s * 0.185, -0.109 + 0.045 * k, 0.009, 0.029, 0.028, 0.159, web);
    g.box(s * 0.182, -0.069, -0.065, 0.058, 0.148, 0.075, seam);
    g.panel(FLAP, s * 0.19, -0.057, -0.069, 0.061, 0.108, 0.081, olive, 0.92, true);
    g.box(s * 0.19, -0.035, -0.073, 0.067, 0.044, 0.084, web);
  }
  // Three individually sleeved mags, with bungees over the exposed ends.
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.082;
    g.box(x, -0.043, 0.203, 0.068, 0.171, 0.033, dark);
    for (let j = -1; j <= 1; j++) g.box(x + j * 0.019, 0.014, 0.221, 0.008, 0.043, 0.006, metal);
    g.panel(FLAP, x, -0.079, 0.206, 0.08, 0.128, 0.069, fabric, 0.94);
    g.box(x, -0.063, 0.24, 0.071, 0.019, 0.008, olive);
    g.box(x, -0.119, 0.242, 0.071, 0.024, 0.01, tan);
    tube(
      g,
      [
        [x - 0.025, -0.016, 0.241],
        [x, 0.052, 0.216],
        [x + 0.025, -0.016, 0.241],
      ],
      0.004,
      clip,
    );
    g.box(x, 0.043, 0.22, 0.021, 0.019, 0.009, edge);
  }
  // Push-to-talk switch and its lead.
  g.box(0.115, 0.068, 0.199, 0.056, 0.08, 0.044, dark);
  g.box(0.115, 0.067, 0.224, 0.037, 0.051, 0.012, metal);
  tube(
    g,
    [
      [0.12, 0.091, 0.217],
      [0.149, 0.176, 0.174],
      [0.149, 0.239, 0.088],
      [0.128, 0.261, 0.02],
      [0.093, 0.247, -0.086],
    ],
    0.005,
    dark,
  );
}

function assaultPack(g) {
  g.panel(FLAP, 0, 0.012, -0.169, 0.305, 0.364, 0.08, seam, 0.92);
  g.panel(FLAP, 0, 0.005, -0.198, 0.306, 0.362, 0.122, fabric, 0.88);
  g.panel(PALS, 0, 0.016, -0.218, 0.265, 0.296, 0.113, olive, 0.94);
  g.box(-0.044, 0.113, -0.278, 0.129, 0.077, 0.014, seam);
  flag(g, -0.044, 0.114, -0.287, 0.92);
  // Offset accessory pouch, laced shock cord and zipper pulls.
  g.panel(FLAP, 0.048, 0.023, -0.274, 0.132, 0.123, 0.046, tan, 0.93);
  for (const s of sides) {
    tube(
      g,
      [
        [s * 0.096, 0.094, -0.273],
        [s * 0.074, 0.033, -0.302],
        [-s * 0.08, -0.062, -0.301],
        [-s * 0.109, -0.116, -0.27],
      ],
      0.0034,
      dark,
    );
    const x = s * 0.135;
    tube(
      g,
      [
        [x, 0.13, -0.244],
        [x + 0.013, 0.092, -0.258],
        [x + 0.002, 0.068, -0.262],
        [x - 0.002, 0.131, -0.25],
      ],
      0.0027,
      clip,
    );
    g.box(x + 0.008, 0.083, -0.26, 0.009, 0.027, 0.009, dark);
  }
  tube(
    g,
    [
      [0.112, -0.08, -0.182],
      [0.181, 0.034, -0.187],
      [0.15, 0.158, -0.162],
      [0.136, 0.236, -0.077],
      [0.135, 0.263, 0.029],
      [0.144, 0.22, 0.101],
      [0.122, 0.158, 0.172],
    ],
    0.009,
    '#615635',
    9,
  );

  g.panel(FLAP, 0, -0.133, -0.24, 0.233, 0.082, 0.074, tan);
  g.box(0, -0.118, -0.275, 0.216, 0.024, 0.009, web);
  tube(
    g,
    [
      [-0.08, 0.159, -0.164],
      [-0.069, 0.212, -0.179],
      [0.059, 0.212, -0.179],
      [0.08, 0.159, -0.164],
    ],
    0.012,
    web,
  );
  for (const s of sides) {
    tube(
      g,
      [
        [s * 0.122, -0.122, -0.267],
        [s * 0.125, 0.082, -0.257],
        [s * 0.11, 0.163, -0.243],
        [s * 0.078, 0.18, -0.217],
      ],
      0.005,
      edge,
    );
    g.box(s * 0.101, -0.077, -0.269, 0.026, 0.163, 0.031, web);
    for (const pin of [-1, 1]) g.box(s * 0.101 + pin * 0.011, -0.053, -0.294, 0.004, 0.026, 0.007, tan);
    g.box(s * 0.101, -0.053, -0.281, 0.033, 0.046, 0.019, clip);
    g.box(s * 0.101, -0.053, -0.294, 0.018, 0.018, 0.008, olive);
    g.panel(FLAP, s * 0.149, -0.065, -0.195, 0.058, 0.146, 0.092, olive, 0.91, true);
    g.box(s * 0.153, -0.044, -0.199, 0.055, 0.045, 0.097, web);
  }
  // Curve the bag around the ribs. The straps and flap move with it.
  for (let i = 0; i < g.p.length; i += 3) {
    const x = g.p[i],
      y = g.p[i + 1];
    g.p[i + 2] += 0.57 * x * x + 0.004 * Math.sin(21 * y + 8 * x);
    g.p[i + 1] += x * 0.052;
    g.p[i] *= 1 - 0.12 * Math.pow(Math.min(1, Math.abs(y) / 0.182), 4);
  }
  // Radio and flexible whip sit clear of the slung lever action.
  g.box(-0.163, 0.025, -0.189, 0.055, 0.18, 0.078, dark);
  g.box(-0.164, 0.04, -0.226, 0.058, 0.061, 0.019, tan);
  tube(
    g,
    [
      [-0.169, 0.089, -0.201],
      [-0.169, 0.156, -0.201],
    ],
    0.012,
    metal,
  );
  tube(
    g,
    [
      [-0.169, 0.14, -0.201],
      [-0.179, 0.344, -0.218],
      [-0.195, 0.489, -0.26],
    ],
    0.004,
    rubber,
  );
}

function belt(g) {
  g.loft(
    [
      [0, -0.049, 0.006, 0.181, 0.144],
      [0, -0.037, 0.006, 0.19, 0.148],
      [0, 0.03, 0.006, 0.186, 0.146],
      [0, 0.042, 0.006, 0.177, 0.137],
    ],
    clip,
    { sides: 20 },
  );
  g.box(0, -0.007, 0.152, 0.087, 0.057, 0.021, dark);
  g.box(0, -0.007, 0.162, 0.051, 0.031, 0.008, tan);
  for (const s of sides) {
    g.box(s * 0.118, -0.01, -0.112, 0.086, 0.084, 0.078, olive);
    g.box(s * 0.118, 0.012, -0.131, 0.089, 0.049, 0.057, web);
    g.box(s * 0.19, -0.029, 0.037, 0.047, 0.094, 0.081, fabric);
    g.box(s * 0.19, -0.012, 0.036, 0.052, 0.039, 0.085, tan);
  }
  g.box(0.044, -0.015, -0.15, 0.099, 0.091, 0.07, web);
  g.box(0.044, -0.015, -0.186, 0.075, 0.064, 0.008, olive);
  g.box(0.044, -0.015, -0.192, 0.039, 0.011, 0.004, edge);
  g.box(0.044, -0.015, -0.192, 0.011, 0.039, 0.004, edge);
}

function limb(g, s, part) {
  if (part === 'arm') {
    g.loft(
      [
        [s * 0.061, 0, -0.018, 0.085, 0.083],
        [s * 0.074, 0, -0.018, 0.089, 0.089],
        [s * 0.18, -0.007, -0.034, 0.074, 0.078],
        [s * 0.206, -0.009, -0.037, 0.069, 0.067],
      ],
      olive,
      { sides: 14, mask: PRINT },
    );
    g.panel(FLAP, s * 0.136, 0.012, -0.095, 0.112, 0.107, 0.039, tan);
    g.box(s * 0.136, 0.012, -0.116, 0.091, 0.084, 0.014, fabric);
    // Unit marking is sewn to the patch on the outside of the sleeve.
    if (s < 0) {
      const start = g.p.length;
      flag(g, 0, 0, -0.125, 0.66);
      for (let i = start; i < g.p.length; i += 3) {
        const x = g.p[i],
          y = g.p[i + 1],
          nx = g.n[i];
        g.p[i] = s * 0.136 + y;
        g.p[i + 1] = 0.012 - x;
        g.n[i] = g.n[i + 1];
        g.n[i + 1] = -nx;
      }
    } else g.box(s * 0.136, 0.014, -0.124, 0.026, 0.074, 0.005, clip);
  } else if (part === 'sleeve') {
    g.loft(
      [
        [s * 0.018, 0, 0, 0.066],
        [s * 0.048, 0, 0.004, 0.071],
        [s * 0.058, 0, 0.004, 0.064],
        [s * 0.072, 0, 0.005, 0.071],
        [s * 0.098, 0.002, 0.007, 0.059],
        [s * 0.106, 0, 0.008, 0.063],
        [s * 0.122, 0.002, 0.008, 0.054],
        [s * 0.155, 0.001, 0.01, 0.052],
        [s * 0.16, 0.002, 0.01, 0.048],
        [s * 0.167, 0.002, 0.01, 0.053],
        [s * 0.187, 0, 0.011, 0.042],
        [s * 0.227, 0, 0.012, 0.044],
      ],
      fabric,
      { sides: 14, mask: PRINT },
    );
    g.loft(
      [
        [s * 0.178, 0, 0.014, 0.047],
        [s * 0.212, 0, 0.014, 0.047],
      ],
      dark,
      { sides: 12 },
    );
    if (s > 0) {
      g.box(0.197, 0.039, 0.014, 0.043, 0.023, 0.049, clip);
      g.box(0.197, 0.056, 0.014, 0.031, 0.013, 0.037, '#192426');
    }
  } else if (part === 'glove') {
    // Local +Z follows the weapon. Wrapped fingers close over the grip.
    g.loft(
      [
        [0, 0, -0.054, 0.043, 0.038],
        [0, 0, -0.025, 0.052, 0.047],
        [0, 0, 0.014, 0.046, 0.052],
        [0, 0, 0.032, 0.04, 0.044],
      ],
      '#343327',
      { sides: 14 },
    );
    for (let k = 0; k < 4; k++) {
      const y = 0.034 - 0.022 * k;
      g.loft(
        [
          [s * 0.032, y, -0.002, 0.012],
          [s * 0.031, y, 0.031, 0.013],
          [s * 0.008, y, 0.055, 0.012],
          [-s * 0.022, y, 0.05, 0.01],
        ],
        k % 2 ? clip : '#494537',
        { sides: 7 },
      );
      g.ball(s * 0.034, y, 0.026, 0.012, dark, { sides: 6 });
    }
    g.loft(
      [
        [-s * 0.028, 0.025, -0.038, 0.019],
        [-s * 0.039, 0.041, 0.002, 0.016],
        [-s * 0.038, 0.039, 0.032, 0.012],
      ],
      olive,
      { sides: 9 },
    );
  } else if (part === 'thigh') {
    g.loft(
      [
        [s * 0.023, -0.172, 0, 0.105, 0.121],
        [s * 0.023, -0.134, 0, 0.108, 0.122],
      ],
      seam,
      { sides: 14 },
    );
    g.panel(FLAP, s * 0.111, -0.165, -0.02, 0.066, 0.171, 0.137, s > 0 ? olive : clip, 0.93, true);
    g.box(s * 0.133, -0.13, -0.02, 0.051, 0.068, 0.145, s > 0 ? web : fabric);
    g.box(s * 0.16, -0.159, -0.02, 0.006, 0.083, 0.022, tan);
    g.box(s * 0.165, -0.17, -0.02, 0.008, 0.029, 0.032, dark);
    g.box(s * 0.168, -0.17, -0.02, 0.006, 0.02, 0.017, olive);
    g.panel(FLAP, s * 0.021, -0.233, -0.084, 0.147, 0.169, 0.05, tan, 0.91);
  } else if (part === 'knee') {
    g.loft(
      [
        [0, -0.106, -0.017, 0.088, 0.089],
        [0, -0.076, -0.017, 0.089, 0.093],
      ],
      seam,
      { sides: 14 },
    );
    g.loft(
      [
        [0, -0.104, 0.065, 0.051, 0.035],
        [0, -0.044, 0.077, 0.074, 0.043],
        [0, 0.026, 0.078, 0.072, 0.04],
        [0, 0.073, 0.073, 0.056, 0.03],
      ],
      fabric,
      { sides: 12, mask: PRINT },
    );
    g.loft(
      [
        [0, -0.072, 0.106, 0.04, 0.009],
        [0, -0.038, 0.11, 0.057, 0.019],
        [0, 0.027, 0.108, 0.052, 0.02],
        [0, 0.048, 0.105, 0.033, 0.012],
      ],
      tan,
      { sides: 12 },
    );
    for (const sign of sides) {
      tube(
        g,
        [
          [sign * 0.04, 0.043, 0.114],
          [sign * 0.056, 0.018, 0.109],
          [sign * 0.061, -0.022, 0.108],
          [sign * 0.038, -0.065, 0.111],
        ],
        0.003,
        '#ad926a',
      );
    }
    g.box(0, -0.019, 0.128, 0.059, 0.009, 0.006, seam);
    g.box(0, 0.001, 0.128, 0.079, 0.009, 0.006, seam);
  }
}

function hardware(fabricMap) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, envMapIntensity: 0.65 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uWeave = noiseMap;
    s.uniforms.uFabric = { value: fabricMap };
    s.vertexShader =
      'attribute float ambient;attribute vec3 aux;varying vec4 vKit;varying vec2 vPanel;varying float vCrease;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvKit=vec4(position,aux.z);vPanel=aux.xy;vCrease=ambient;',
      );
    s.fragmentShader =
      'uniform sampler2D uWeave,uFabric;varying vec4 vKit;varying vec2 vPanel;varying float vCrease;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        vec2 st=vec2(vKit.x+vKit.z*.72,vKit.y-.5*vKit.z);
        float visor=1.-step(.5,abs(vKit.w-2.));
        vec4 weave=texture2D(uWeave,st*6.4);
        vec4 kitDust=texture2D(uWeave,st*2.6);
        vec2 kitUV=1.-abs(mod(st*2.7+vec2(.1,.2),2.)-1.);
        vec2 atlas=.012+.476*kitUV;
        float printMask=1.-step(.5,abs(vKit.w-3.));
        if(printMask>.5) atlas.y+=.5;
        if(vKit.w>4.5) atlas=vec2(.5,vKit.w<5.5?.5:0.)+.009+.482*clamp(vPanel,0.,1.);
        vec3 canvas=texture2D(uFabric,atlas).rgb;
        float woven=smoothstep(.031,.128,diffuseColor.r);
        vec3 thread=diffuseColor.rgb*clamp(.51+3.6*canvas.g,.53,1.6);
        diffuseColor.rgb=mix(diffuseColor.rgb,thread,woven)*(.68+.42*weave.g+.22*kitDust.r);
        if(vKit.w>2.5)diffuseColor.rgb=canvas*(.36+1.33*vColor.rgb)*(.76+.36*weave.g);
        diffuseColor.rgb*=.31+.69*vCrease;
        if(visor>.5)diffuseColor.rgb=vec3(.005,.006,.008);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.18,visor);',
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 reflected=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        vec3 lensSky=mix(vec3(.021,.014,.011),vec3(.103,.147,.174),smoothstep(.04,.34,reflected.y+weave.r*.05));
        float glint=pow(max(0.,dot(reflected,normalize(vec3(.41,.56,.81)))),100.);
        outgoingLight=mix(outgoingLight,outgoingLight*.4+lensSky+.51*glint,visor);
        #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => 'operator-gear';
  return mat;
}

// All rigid kit on the articulated body shares one draw call, using the
// existing skeleton. Only the removable pack has to hide in a vehicle.
export function operatorKit(joints, fabricMap) {
  const g = new Equipment(),
    jointsByVertex = [],
    weights = [];
  function attach(id, fn) {
    const start = g.p.length;
    fn(g);
    for (let k = start; k < g.p.length; k += 3) {
      for (let axis = 0; axis < 3; axis++) g.p[k + axis] += joints[id][axis];
      jointsByVertex.push(id, 0, 0, 0);
      weights.push(255, 0, 0, 0);
    }
  }
  attach(0, belt);
  attach(1, carrier);
  attach(2, helmet);
  for (const s of sides) {
    const arm = s > 0 ? 3 : 6,
      leg = s > 0 ? 9 : 12;
    attach(arm, (g) => limb(g, s, 'arm'));
    attach(arm + 1, (g) => limb(g, s, 'sleeve'));
    attach(arm + 2, (g) => limb(g, s, 'glove'));
    attach(leg, (g) => limb(g, s, 'thigh'));
    attach(leg + 1, (g) => limb(g, s, 'knee'));
  }
  const gear = g.build();
  gear.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(jointsByVertex, 4));
  gear.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weights, 4, true));
  const bag = new Equipment();
  assaultPack(bag);
  const band = new Geo();
  band.loft(
    [
      [0.139, -0.005, -0.026, 0.094, 0.1],
      [0.178, -0.007, -0.031, 0.09, 0.099],
    ],
    '#8ed9ff',
    { sides: 16 },
  );
  return {
    gear,
    pack: bag.build(),
    trim: hardware(fabricMap),
    band: band.build(),
    blue: new THREE.MeshStandardMaterial({ vertexColors: true }),
  };
}
