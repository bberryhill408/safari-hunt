import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';

// Rigid accessories follow the hunter's head and chest bones independently.
export function outfit(hunter) {
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.89 });
  const canvas = '#8c7548',
    leather = '#54331f',
    trim = '#d1ad76',
    dark = '#352c21';
  const hat = new Geo();
  hat.loft(
    [
      [0, 0.17, 0.03, 0.194, 0.219],
      [0, 0.18, 0.03, 0.198, 0.22],
      [0, 0.184, 0.03, 0.125, 0.133],
      [0, 0.243, 0.025, 0.115, 0.122],
      [0, 0.262, 0.025, 0.109, 0.12],
      [0, 0.267, 0.025, 0.04, 0.09],
    ],
    canvas,
    { sides: 26, flat: true },
  );
  hat.loft(
    [
      [0, 0.185, 0.03, 0.126, 0.135],
      [0, 0.212, 0.028, 0.125, 0.133],
    ],
    leather,
    { sides: 26, flat: true },
  );
  hunter.head.add(mesh(hat, cloth));
  const pack = new Geo();
  pack.loft(
    [
      [0, -0.22, -0.186, 0.118, 0.068],
      [0, -0.192, -0.188, 0.155, 0.084],
      [0, 0.115, -0.188, 0.162, 0.09],
      [0, 0.18, -0.176, 0.144, 0.079],
      [0, 0.196, -0.17, 0.102, 0.065],
    ],
    '#686343',
    { sides: 12, flat: true },
  );
  pack.box(0, -0.084, -0.278, 0.22, 0.17, 0.044, canvas, 0.9);
  pack.box(0, -0.008, -0.286, 0.232, 0.064, 0.042, '#aa8757');
  pack.box(0, -0.22, -0.186, 0.267, 0.045, 0.151, leather);
  pack.loft(
    [
      [-0.19, 0.19, -0.181, 0.05],
      [-0.177, 0.19, -0.181, 0.058],
      [0.177, 0.19, -0.181, 0.058],
      [0.19, 0.19, -0.181, 0.05],
    ],
    trim,
    { sides: 14, flat: true },
  );
  for (const sign of [-1, 1]) {
    pack.loft(
      [
        [sign * 0.1, 0.19, -0.181, 0.06],
        [sign * 0.125, 0.19, -0.181, 0.06],
      ],
      leather,
      { sides: 14, flat: true },
    );
    pack.loft(
      [
        [sign * 0.105, 0.074, -0.23, 0.024],
        [sign * 0.13, 0.201, -0.086, 0.023],
        [sign * 0.13, 0.222, 0.004, 0.023],
        [sign * 0.128, 0.17, 0.104, 0.023],
        [sign * 0.121, -0.09, 0.116, 0.02],
      ],
      dark,
    );
    pack.box(sign * 0.08, -0.097, -0.312, 0.024, 0.132, 0.019, leather);
    pack.box(sign * 0.08, -0.072, -0.324, 0.033, 0.031, 0.012, trim);
    pack.box(sign * 0.08, -0.073, -0.332, 0.024, 0.014, 0.01, dark);
    pack.loft(
      [
        [sign * 0.15, -0.19, -0.184, 0.044],
        [sign * 0.15, -0.012, -0.184, 0.048],
        [sign * 0.15, 0.008, -0.184, 0.032],
      ],
      '#585039',
    );
    pack.loft(
      [
        [sign * 0.15, 0.008, -0.184, 0.032],
        [sign * 0.15, 0.033, -0.184, 0.032],
      ],
      dark,
    );
  }
  const bag = mesh(pack, cloth);
  hunter.bones[1].add(bag);
  return bag;
}
