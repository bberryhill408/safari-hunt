import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';
import { ground, hash } from './terrain.js';
import { surface, time, wetness } from './materials.js';

const timber = '#785338',
  dark = '#392a20',
  rope = '#c2a073',
  trim = '#594b31';
const pole = (g, a, b, r = 0.042, c = timber) =>
  g.loft(
    [
      [...a, r],
      [...b, r],
    ],
    c,
    { sides: 6 },
  );

// Draw each landmark as one merged mesh, with terrain sampled at each foot.
export function addLandmarks(scene, addCollider, shade) {
  const camp = new Geo();
  for (const [x, z, col] of [
    [-11, 9, '#ae9968'],
    [-14, 2, '#908354'],
  ]) {
    const y = ground(x, z),
      at = (u, h, v) => new THREE.Vector3(x + u, y + h, z + v);
    // Ridge tents with overlapping rain flies, a dark opening and tie-downs.
    const w = 2.05,
      h = 2.48,
      l = 2.45;
    for (const side of [-1, 1]) {
      const u = side * w;
      // The canvas is under tension on the ridge and at the five guy points.
      // Bend the panels and their normals together so highlights follow each fold.
      const fly = (t, b) => {
        const v = b * 2 - 1,
          sag = Math.sin(t * Math.PI),
          bay = Math.sin(v * 2 * Math.PI);
        const crease = 0.014 * Math.sin(43 * b + 3 * t) + 0.008 * Math.sin(77 * b - 6 * t);
        const bow = -0.123 * sag - 0.054 * bay * bay * t + (sag + 0.2) * crease;
        return at(u * t + side * bow * 0.7, h + (0.36 - h) * t + bow, v * l);
      };
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 36; j++) {
          const vertex = (a, b) => {
            const p = fly(a, b);
            const n = fly(a, b + 0.001)
              .sub(fly(a, b - 0.001))
              .cross(fly(a + 0.001, b).sub(fly(a - 0.001, b)))
              .normalize()
              .multiplyScalar(side);
            camp.vert(p, n, col, b * l * 2, a * 3, 1);
          };
          const points = [
            [i / 8, j / 36],
            [i / 8, (j + 1) / 36],
            [(i + 1) / 8, (j + 1) / 36],
            [(i + 1) / 8, j / 36],
          ];
          for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [3, 2, 1, 3, 1, 0]) vertex(...points[k]);
        }
      // Reinforced seams, rolled edge and taut guy lines.
      for (let j = 0; j <= 4; j++) {
        const seam = [];
        for (let i = 0; i <= 8; i++) {
          const top = fly(i / 8, j / 4);
          seam.push([top.x, top.y + 0.006, top.z, 0.011]);
        }
        camp.loft(seam, '#88744c', { sides: 4 });
        const v = (j / 2 - 1) * l;
        const stake = x + u * 1.44,
          soil = ground(stake, z + v);
        pole(camp, [x + u, y + 0.37, z + v], [stake, soil + 0.05, z + v], 0.009, rope);
        pole(camp, [stake, soil - 0.06, z + v], [stake + 0.075 * side, soil + 0.12, z + v], 0.023, trim);
      }
      camp.box(x + u * 0.93, y + 0.16, z, 0.06, 0.58, 4.53, '#8b7d4e');
      pole(camp, [x + u, y + 0.36, z - l], [x + u, y + 0.36, z + l], 0.033, trim);
      const v = 2.2 * side;
      camp.tri(at(-side * 1.98, -0.1, v), at(side * 1.98, -0.1, v), at(0, 2.47, v), '#ab915e');
      camp.tri(
        at(-side * 0.8, -0.08, v + side * 0.02),
        at(side * 0.8, -0.08, v + side * 0.02),
        at(0, 1.9, v + side * 0.02),
        dark,
      );
      for (const dir of [-1, 1]) {
        const face = z + v + side * 0.044;
        // Rolled door flaps are strapped beside the opening.
        pole(camp, [x + dir * 0.82, y + 0.025, face], [x, y + 1.93, face], 0.067, '#b6a06d');
        for (const k of [0.31, 0.7]) {
          pole(
            camp,
            [x + dir * 0.82 * k, y + 1.93 - 1.91 * k, face],
            [x + dir * 0.82 * (k + 0.032), y + 1.93 - 1.91 * (k + 0.032), face],
            0.072,
            trim,
          );
        }
      }
      pole(camp, [x, y - 0.12, z + v + side * 0.05], [x, y + 2.6, z + v + side * 0.05], 0.04, trim);
    }
    camp.box(x, y + h, z, 0.12, 0.08, 5.05, trim);
    shade.push([x, z, 3.7]);
    addCollider(x, z, 2.2, 2.48);
  }
  for (const [x, z, w, h, col] of [
    [-8, 0.5, 1, 0.58, '#976f46'],
    [-7.8, -0.45, 0.87, 0.67, '#5b6543'],
    [-8, 0.5, 0.63, 0.29, '#574e36'],
  ]) {
    const y = ground(x, z) + (h < 0.3 ? 0.58 : 0);
    camp.box(x, y + h / 2 - 0.015, z, w, h, 0.58, col);
    for (const dir of [-1, 1]) camp.box(x + dir * w * 0.34, y + h / 2, z, 0.055, h + 0.03, 0.62, trim);
    camp.box(x, y + h * 0.8, z, w + 0.03, 0.03, 0.61, dark);
    for (const side of [-1, 1]) {
      // Brass fasteners and carrying handles.
      for (const face of [-1, 1])
        camp.box(x + side * w * 0.34, y + h * 0.78, z + face * 0.321, 0.073, 0.1, 0.019, '#b29765');
      camp.box(x + side * (w * 0.5 + 0.019), y + h * 0.56, z, 0.047, 0.085, 0.27, dark);
      camp.box(x + side * (w * 0.5 + 0.046), y + h * 0.55, z, 0.02, 0.03, 0.22, '#b7a172');
    }
    if (h > 0.3) {
      shade.push([x, z, 1.1]);
      addCollider(x, z, 0.48, 0.78);
    }
  }
  // Base camp seating and ember bed.
  const x = -7,
    z = 4,
    y = ground(x, z);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI * 0.2;
    camp.ball(x + Math.sin(a) * 0.64, y + 0.05, z + Math.cos(a) * 0.64, 0.17, '#66534b', {
      ry: 0.15,
      sides: 5,
    });
  }
  for (const dir of [-1, 1]) {
    pole(camp, [x + 0.45, y + 0.11, z + dir * 0.33], [x - 0.45, y + 0.15, z - dir * 0.33], 0.076, dark);
    const u = x + 1.9 * Math.min(dir, 0),
      v = z + (dir < 0 ? 0 : 1.77);
    const base = ground(u, v);
    camp.box(u, base + 0.39, v, 1.66, 0.12, 0.37, timber);
    for (const i of [-1, 1]) camp.box(u + i * 0.66, base + 0.16, v, 0.16, 0.48, 0.31, dark);
    shade.push([u, v, 1.18]);
  }
  // A small iron pot over the fire. Merge the tripod with the camp geometry.
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    pole(
      camp,
      [x + Math.cos(a) * 0.79, y, z + Math.sin(a) * 0.79],
      [x - Math.cos(a) * 0.065, y + 1.39, z - Math.sin(a) * 0.065],
      0.023,
      '#48382a',
    );
  }
  pole(camp, [x, y + 0.79, z], [x, y + 1.31, z], 0.014, '#25211d');
  camp.loft(
    [
      [x, y + 0.49, z, 0.145],
      [x, y + 0.56, z, 0.213],
      [x, y + 0.73, z, 0.226],
      [x, y + 0.75, z, 0.244],
      [x, y + 0.78, z, 0.21],
      [x, y + 0.81, z, 0.04],
    ],
    '#292722',
    { sides: 14 },
  );
  shade.push([x, z, 1.35]);
  // Small break-up at the edge of worn earth. All stones share one draw.
  const chips = new Geo();
  for (let i = 0; i < 330; i++) {
    const az = hash(i, 888) * 6.283,
      dist = 2 + 12 * hash(i, 407);
    const px = Math.sin(az) * dist,
      pz = Math.cos(az) * dist;
    const w = 0.012 + 0.073 * hash(i, 211) ** 3,
      py = ground(px, pz);
    chips.loft(
      [
        [px, py - 0.018, pz, w],
        [px + w * 0.2, py + w * 0.34, pz, w * 0.79],
        [px, py + w * 0.56, pz, w * 0.42],
      ],
      ['#745139', '#9b774e', '#aa926c', '#634933'][i % 4],
      { sides: 4, flat: true },
    );
  }
  scene.add(mesh(chips, surface('cloth'), false));
  scene.add(mesh(camp, surface('cloth')));
  addFire(scene, x, y + 0.1, z);
  watchtower(scene, -164, 124, 7, addCollider, shade);
  watchtower(scene, 95, 114, 4.4, addCollider, shade);
}

function watchtower(scene, x, z, h, addCollider, shade) {
  const y = ground(x, z),
    top = y + h;
  const tower = new Geo();
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const u = x + a * 1.28,
        v = z + b * 1.28;
      pole(tower, [u, ground(u, v) - 0.7, v], [u, top + 2.45, v], 0.123);
      pole(tower, [u, y + 0.52, v], [x - a * 1.28, top - 0.13, v], 0.075, trim);
      pole(tower, [u, y + 0.6, v], [u, top - 0.13, z - b * 1.28], 0.072, trim);
      tower.box(x, top + 0.92, v, 2.65, 0.11, 0.12, timber);
      tower.box(u, top + 0.92, z, 0.12, 0.11, 2.65, timber);
    }
  tower.box(x, top, z, 3.05, 0.18, 3.05, dark);
  tower.box(x, top + 2.6, z, 4, 0.67, 4, '#935039', 0.42, 0.42);
  tower.box(x, top + 2.94, z, 1.8, 0.065, 1.8, trim);
  for (const a of [-1, 1])
    pole(tower, [x + a * 0.29, y - 0.3, z + 1.9], [x + a * 0.29, top + 0.94, z + 1.34]);
  for (let step = 0; step < h; step += 0.36)
    tower.box(x, y + step, z + 1.88 - (0.48 * step) / h, 0.67, 0.058, 0.085, timber);
  pole(tower, [x, top + 2.9, z], [x, top + 5.1, z], 0.052, dark);
  tower.box(x - 0.65, top + 4.6, z, 1.31, 0.67, 0.046, '#c65e2c');
  addCollider(x, z, 1.73, h + 2.94);
  shade.push([x, z, 3.8]);
  scene.add(mesh(tower, surface('bark')));
}

function addFire(scene, x, y, z) {
  const g = new THREE.BufferGeometry(),
    positions = [],
    seeds = [];
  for (let i = 0; i < 46; i++) {
    positions.push((hash(i, 13) - 0.5) * 0.65, 0, (hash(i, 23) - 0.5) * 0.65);
    seeds.push(hash(i, 33));
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.65, 0), 1.5);
  const fire = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: time, uWet: wetness },
      vertexShader: `
      attribute float seed;
      uniform float uT;
      varying float t;
      void main() {
        t=fract(seed+uT*(1.+seed*.9));
        vec3 p=position*(1.-t*.6)+vec3(t*.08,t*(.46+seed*.34),sin(seed*6.+uT*5.)*t*.085);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((1.-t)*91./gl_Position.w,1.,42.);
      }`,
      fragmentShader: `
      varying float t;
      uniform float uWet;
      void main(){
        float k=1.-smoothstep(.06,.49,length(gl_PointCoord-.5));
        gl_FragColor=vec4(1.,.59-.49*t,.075,k*(1.-t)*.77*(1.-uWet));
      }`,
    }),
  );
  fire.position.set(x, y, z);
  scene.add(fire);
}
