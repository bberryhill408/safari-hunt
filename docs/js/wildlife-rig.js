import { MathUtils } from '../lib/three.module.min.js';
const { smoothstep } = MathUtils;
const tails = new Set(['zebra', 'cheetah', 'lion', 'lioness', 'leopard']);

// Both packed giraffe meshes have open eye sockets. Find the boundary
// of each socket in rest space, then close it with the existing vertices.
// Sharing the rim keeps the patch attached during skinning and subdivision.
function closeSockets(geo) {
  const p = geo.attributes.position,
    indices = geo.index.array;
  const rim = new Map();
  const socket = (i) => Math.abs(p.getY(i) - 4.665) < 0.026 && Math.abs(p.getZ(i) - 1.482) < 0.032;
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i],
      b = indices[i % 3 === 2 ? i - 2 : i + 1];
    if (!socket(a) || !socket(b)) continue;
    if (!rim.delete(b * p.count + a)) rim.set(a * p.count + b, [a, b]);
  }
  const next = new Map(rim.values());
  const faces = [];
  for (const start of next.keys()) {
    const ring = [];
    let v = start;
    while (next.has(v)) {
      ring.push(v);
      const to = next.get(v);
      next.delete(v);
      v = to;
    }
    if (v === start) for (let i = 2; i < ring.length; i++) faces.push(start, ring[i], ring[i - 1]);
  }
  if (faces.length) {
    geo.setIndex([...indices, ...faces]);
    geo.groups[0].count += faces.length;
  }
}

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
  const giraffe = kind === 'giraffe';
  const tail = tails.has(kind);
  if (giraffe) {
    // The packed model attaches the entire neck and muzzle to a single
    // shoulder pivot. Share a curved neck and independent poll across LODs.
    joint(9, [0, 3.98, 0.58]);
    joint(12, [0, 4.59, 1.21]);
    joint(13, [0.118, 4.755, 1.29]);
    joint(13, [-0.118, 4.755, 1.29]);
  } else if (elephant) {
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
    if (giraffe) closeSockets(geo);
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
      if (giraffe && y > 3.45) {
        const along = (y - 3.2) * 0.79 + (depth - 0.2) * 0.615;
        if (Math.abs(x) > 0.155 && y > 4.71 && depth < 1.46) {
          between(i, 13, x > 0 ? 14 : 15, smoothstep(Math.abs(x), 0.155, 0.246));
        } else if (along > 1.38) between(i, 12, 13, smoothstep(along, 1.38, 1.82));
        else if (along > 0.48) between(i, 9, 12, smoothstep(along, 0.48, 1.38));
      } else if (elephant && (j.getX(i) === 10 || (depth < -2.27 && y > 1.65 && y < 2.16))) {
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
  if (a.kind === 'giraffe') {
    // Browse at canopy height. A turn of the head shouldn't whip the
    // entire neck through neighbouring animals or the centre of the lens.
    const browse = a.graze * (1 - moving);
    const nod = Math.sin(time * 1.03) * 0.017;
    const stride = Math.sin(a.phase) * moving;
    a.head.rotation.x = -0.172 + 0.088 * browse + 0.079 * moving + nod + 0.026 * stride;
    a.head.rotation.y = 0.041 * Math.sin(time * 0.54);
    bones[12].rotation.x = -0.113 + 0.079 * browse - 0.026 * stride;
    bones[12].rotation.y = 0.055 * Math.sin(time * 0.54 - 0.48);
    bones[13].rotation.x =
      0.24 - 0.072 * browse + 0.035 * Math.sin(time * 0.81) + 0.02 * browse * Math.sin(time * 3.3);
    bones[13].rotation.y = (0.26 - 0.18 * moving) * Math.sin(time * 0.67 + 0.64 * Math.sin(time * 0.3));
    bones[13].rotation.z = 0.061 * Math.cos(time * 0.87);
    for (let i = 0; i < 2; i++) {
      const flick = Math.max(0, Math.sin(time * (1.57 + 0.18 * i) + i * 2.8)) ** 14;
      bones[14 + i].rotation.y = (i ? 1 : -1) * (0.085 + 0.43 * flick);
      bones[14 + i].rotation.z = (i ? 1 : -1) * 0.22 * flick;
    }
  } else if (elephant) {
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
