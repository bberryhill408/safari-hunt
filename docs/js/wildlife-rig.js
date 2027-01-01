import { MathUtils } from '../lib/three.module.min.js';
const { smoothstep } = MathUtils;
const tails = new Set(['zebra', 'cheetah', 'lion', 'lioness', 'leopard']);

// Keep joint indices 0–10 compatible with the packed models. Add secondary
// joints in rest space, before the skeleton and its inverse matrices exist.
export function extendRig(kind, model) {
  if (kind === 'crocodile' || kind === 'baboon') return;
  const [height, z, half] = model.body;
  model.parents = [-1, 0, 0, 0, 0, 1, 2, 3, 4, 0, 0];
  const joint = (parent, p) => {
    model.parents.push(parent);
    model.joints.push(p);
  };
  joint(0, [0, height, z]);
  const elephant = kind === 'elephant';
  const tail = tails.has(kind);
  if (elephant) {
    // The model has the tail raised, with the tuft bound to the pelvis.
    // Pivot at the bend below the rump so the tuft can hang and swish.
    model.joints[10] = [0, 1.94, -2.36];
    joint(9, [0.56, 2.81, 1.24]);
    joint(9, [-0.56, 2.81, 1.24]);
    joint(9, [0, 1.83, 2.4]);
    joint(14, [0.05, 1.03, 2.36]);
  } else if (tail) {
    const [x, y, t] = model.joints[10];
    joint(10, [x, y - height * 0.19, t - model.length * 0.13]);
  }
  for (const geo of [model.geos.near, model.geos.far]) {
    const { position: p, skinIndex: j, skinWeight: w, uv } = geo.attributes;
    if (kind === 'lion' && geo.groups[1]) {
      // Fan the crown and part the locks above the shoulders. Leave roots
      // on the skin and vary the tips in the original strand coordinates.
      const mane = new Set(geo.index.array.subarray(geo.groups[1].start));
      for (const i of mane) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        const tips = 1 - uv.getY(i);
        const crown = smoothstep(y, 0.78, 1.14);
        const wave = Math.sin(z * 65 + x * 21 + y * 18);
        p.setXYZ(
          i,
          x * (1 + 0.17 * tips),
          y + 0.105 * crown * (0.36 + tips) + 0.027 * tips * wave,
          z - 0.115 * crown * tips,
        );
      }
    }
    function between(i, parent, child, mix) {
      const amount = Math.round(255 * mix);
      j.setXYZW(i, parent, child, 0, 0);
      w.array.set([255 - amount, amount, 0, 0], 4 * i);
    }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        depth = p.getZ(i);
      if (elephant && (j.getX(i) === 10 || (depth < -2.27 && y > 1.65 && y < 2.16))) {
        between(i, 0, 10, smoothstep(-depth, 2.29, 2.54));
      } else if (elephant && depth > 1.76 && depth < 2.69 && y < 1.84 && (y < 0.96 || Math.abs(x) < 0.32)) {
        // The lower trunk curls back toward the front feet. Keep both tusks
        // rigid on the skull and allow the tip to lag the upper trunk.
        if (y < 1.23) between(i, 14, 15, 1 - smoothstep(y, 0.79, 1.23));
        else between(i, 9, 14, 1 - smoothstep(y, 1.23, 1.84));
      } else if (elephant && Math.abs(x) > 0.69 && y > 2.1 && depth > 0.7 && depth < 1.55) {
        between(i, 9, x > 0 ? 12 : 13, smoothstep(Math.abs(x), 0.69, 1.34));
      } else if (tail && j.getX(i) === 10 && w.getX(i) > 0.98) {
        const distance = (model.joints[10][2] - depth) / model.length;
        between(i, 10, 12, smoothstep(distance, 0.09, 0.19));
      } else if (j.getX(i) === 0 && !w.getW(i)) {
        // Only redistribute weight from the torso. Paws, hooves, heads
        // and the rest of the original gait are independent of the breath.
        const influence =
          (1 - smoothstep(Math.abs(depth - z), half * 0.28, half * 1.4)) *
          smoothstep(y, height * 0.5, height * 0.96);
        const amount = Math.round(influence * w.array[i * 4]);
        if (!amount) continue;
        w.array[i * 4] -= amount;
        j.setW(i, 11);
        w.array[i * 4 + 3] = amount;
      }
    }
  }
}

// Incommensurate periods and individual offsets keep neighbouring animals
// from breathing and flicking in unison. No changes to world translation.
export function secondaryMotion(a, time) {
  const bones = a.bones;
  if (!bones[11]) return;
  const moving = a.gait;
  const elephant = a.kind === 'elephant';
  const breath = Math.sin(time * (elephant ? 1.36 : 2.45) * a.temper + Math.sin(time * 0.73) * 0.31);
  bones[11].scale.x = 1 + breath * (0.015 + 0.011 * moving);
  bones[11].scale.y = 1 + breath * 0.009;
  if (elephant) {
    const flap = Math.pow(Math.max(0, Math.sin(time * 1.71 + 0.45 * Math.sin(time * 0.91))), 5);
    const sweep = 0.04 + 0.17 * flap + 0.06 * moving;
    bones[12].rotation.y = sweep + 0.024 * Math.sin(time * 2.2);
    bones[13].rotation.y = -sweep + 0.029 * Math.cos(time * 2.2);
    const pendulum = Math.sin(a.phase + 0.35) * moving;
    bones[14].rotation.x = 0.056 * Math.sin(time * 1.12) - 0.19 * pendulum;
    bones[14].rotation.z = 0.107 * Math.sin(time * 0.97) + 0.055 * pendulum;
    bones[15].rotation.x = 0.13 * Math.sin(time * 1.12 - 1.1) - 0.16 * Math.sin(a.phase - 0.84) * moving;
    bones[15].rotation.z = 0.088 * Math.sin(time * 0.97 - 1.21);
    a.head.rotation.y = 0.046 * Math.sin(time * 0.68) * (1 - moving);
    a.tail.rotation.order = 'ZXY';
    a.tail.rotation.x = -1.06 + 0.21 * moving;
    a.tail.rotation.z = 0.49 + 0.15 * Math.sin(time * 1.72);
    a.tail.rotation.y = 0.05 * Math.cos(time * 1.31);
  } else if (bones[12]) {
    const flick = Math.pow(Math.max(0, Math.cos(time * 1.53)), 4);
    const phase = time * 2.48 + flick;
    const hang = a.kind === 'zebra' ? 0.59 : a.kind === 'leopard' ? 0.13 : 0.54;
    a.tail.rotation.x -= hang * (1 - 0.82 * moving);
    a.tail.rotation.y += 0.22 * Math.sin(phase) * flick;
    bones[12].rotation.x = 0.15 + 0.21 * Math.sin(phase - 0.82) * flick;
    bones[12].rotation.z = (0.18 + 0.42 * flick) * Math.sin(phase - 1.15);
  }
}
