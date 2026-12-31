import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';

// The pickup bed is 1.38 m wide between the rails but only 1.04 m
// between the wheel arches. Batch the entire load into one static mesh.
export function packTruck(tilt) {
  const kit = new Geo();
  const steel = '#878477',
    iron = '#383732',
    webbing = '#a46934';

  // Spare on a bracket behind the cab. Stepped sidewall, pressed steel
  // wheel, recessed openings, protruding hub, staggered tread blocks.
  const cx = 0.133,
    cy = 1.26;
  kit.box(cx, 0.807, -1, 0.54, 0.139, 0.27, iron);
  function disc(x, y, z, r, depth, color, sides = 20) {
    kit.loft(
      [
        [x, y, z, r],
        [x, y, z + depth, r],
      ],
      color,
      { sides, flat: true },
    );
  }
  kit.loft(
    [
      [cx, cy, -1.139, 0.324],
      [cx, cy, -1.105, 0.379],
      [cx, cy, -0.905, 0.379],
      [cx, cy, -0.87, 0.318],
    ],
    '#252528',
    { sides: 32, flat: true },
  );
  disc(cx, cy, -1.143, 0.3, 0.009, '#19181b', 32);
  disc(cx, cy, -1.15, 0.234, 0.01, '#8d8779', 28);
  disc(cx, cy, -1.155, 0.206, 0.009, '#53514d', 28);
  disc(cx, cy, -1.169, 0.087, 0.017, steel);
  disc(cx, cy, -1.18, 0.049, 0.015, iron);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    disc(cx + 0.152 * Math.sin(a), cy + 0.152 * Math.cos(a), -1.158, 0.035, 0.005, '#191919', 7);
    disc(cx + 0.069 * Math.sin(a), cy + 0.069 * Math.cos(a), -1.175, 0.01, 0.008, '#c0bfbb', 5);
  }
  for (let i = 0; i < 54; i++) {
    const a = (i * Math.PI) / 27,
      x = Math.cos(a),
      y = Math.sin(a);
    const z = i % 2 ? -0.95 : -1.06;
    kit.loft(
      [
        [cx + 0.37 * x, cy + 0.37 * y, z - 0.055, 0.029],
        [cx + 0.37 * x, cy + 0.37 * y, z + 0.055, 0.029],
      ],
      '#302e29',
      { sides: 6, flat: true },
    );
  }

  // Two enamel cans in a shallow rack with rolled seams, handles and caps.
  kit.box(-0.451, 0.78, -0.973, 0.364, 0.08, 0.344, iron);
  for (const x of [-0.538, -0.364]) {
    const enamel = x < -0.4 ? '#99442a' : '#b95530';
    kit.round = 0.024;
    kit.box(x, 1.079, -0.97, 0.164, 0.53, 0.31, enamel);
    kit.round = 0;
    kit.box(x, 1.332, -0.97, 0.166, 0.017, 0.304, '#803a21');
    for (const z of [-0.01, 0.096]) kit.box(x, 1.368, -1.084 + z, 0.044, 0.059, 0.023, enamel);
    kit.box(x, 1.405, -1.041, 0.044, 0.023, 0.132, enamel);
    kit.loft(
      [
        [x, 1.342, -0.871, 0.038],
        [x, 1.38, -0.871, 0.035],
      ],
      iron,
      { flat: true },
    );
  }
  kit.box(-0.451, 1.214, -1.128, 0.344, 0.052, 0.015, iron);
  kit.box(-0.45, 1.214, -1.139, 0.054, 0.033, 0.017, steel);

  // Ribbed expedition case. Two continuous packing straps thread around
  // the lid with separate metal tensioners and edge protectors.
  const green = '#606342',
    seam = '#353725';
  kit.round = 0.028;
  kit.box(0, 1.026, -1.513, 0.953, 0.538, 0.545, green);
  kit.round = 0;
  kit.box(0, 1.24, -1.513, 0.965, 0.026, 0.554, seam);
  kit.box(0, 1.302, -1.513, 0.94, 0.019, 0.523, '#73744c');
  for (const s of [-1, 1]) {
    kit.box(s * 0.447, 1.023, -1.513, 0.047, 0.53, 0.559, seam);
    kit.box(s * 0.29, 1.036, -1.513, 0.059, 0.57, 0.566, webbing);
    kit.box(s * 0.29, 1.327, -1.663, 0.073, 0.02, 0.081, steel);
    kit.box(s * 0.29, 1.34, -1.663, 0.052, 0.008, 0.05, iron);
    kit.box(s * 0.18, 1.239, -1.799, 0.056, 0.084, 0.018, iron);
    kit.box(s * 0.18, 1.241, -1.809, 0.038, 0.038, 0.008, steel);
  }
  for (let i = -1; i < 2; i++) kit.box(i * 0.137, 1.321, -1.513, 0.035, 0.019, 0.435, green);

  // Canvas bedroll across the tail end of the bed.
  kit.box(0, 0.916, -2.061, 1.14, 0.308, 0.449, iron);
  const roll = (x, r) => [x, 1.263, -2.061, r];
  kit.loft(
    [
      roll(-0.581, 0.16),
      roll(-0.53, 0.2),
      roll(-0.465, 0.208),
      roll(-0.375, 0.194),
      roll(-0.22, 0.202),
      roll(0.1, 0.205),
      roll(0.285, 0.2),
      roll(0.375, 0.194),
      roll(0.47, 0.208),
      roll(0.53, 0.2),
      roll(0.581, 0.16),
    ],
    '#b7a074',
    { sides: 14, flat: true },
  );
  for (const x of [-0.376, 0.376]) {
    kit.loft([roll(x - 0.026, 0.207), roll(x + 0.026, 0.207)], '#473a28', { sides: 14, flat: true });
    kit.box(x, 1.075, -2.264, 0.049, 0.376, 0.02, '#473a28');
    kit.box(x, 1.447, -2.14, 0.064, 0.04, 0.056, steel);
    kit.box(x, 1.47, -2.14, 0.04, 0.01, 0.031, iron);
  }

  const load = mesh(kit, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79, metalness: 0.12 }));
  load.name = 'Expedition kit';
  tilt.add(load);
}
