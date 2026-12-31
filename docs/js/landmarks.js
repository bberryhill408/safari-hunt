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
    [-11, 9, '#d0b782'],
    [-14, 2, '#a6986b'],
  ]) {
    const y = ground(x, z),
      at = (u, h, v) => new THREE.Vector3(x + u, y + h, z + v);
    // Ridge tents with overlapping rain flies, a dark opening and tie-downs.
    const w = 2.05,
      h = 2.48,
      l = 2.45;
    for (const side of [-1, 1]) {
      const u = side * w;
      const corners = [at(0, h, -l), at(0, h, l), at(u, 0.36, l), at(u, 0.36, -l)];
      if (side < 0) corners.reverse();
      camp.quad(...corners, col);
      camp.box(x + u * 0.93, y + 0.16, z, 0.06, 0.58, 4.53, '#8b7d4e');
      for (const v of [-l, 0, l]) {
        pole(camp, [x + u, y + 0.38, z + v], [x, y + h + 0.02, z + v], 0.022, trim);
        pole(camp, [x + u, y + 0.38, z + v], [x + u * 1.35, y - 0.06, z + v], 0.014, rope);
      }
      pole(camp, [x + u, y + 0.36, z - l], [x + u, y + 0.36, z + l], 0.033, trim);
      const v = 2.2 * side;
      camp.tri(at(-side * 1.98, -0.1, v), at(side * 1.98, -0.1, v), at(0, 2.47, v), '#ab915e');
      camp.tri(
        at(-side * 0.8, -0.08, v + side * 0.02),
        at(side * 0.8, -0.08, v + side * 0.02),
        at(0, 1.9, v + side * 0.02),
        dark,
      );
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
  shade.push([x, z, 1.35]);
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
