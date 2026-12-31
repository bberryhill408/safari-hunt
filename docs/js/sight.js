import { Vector3 } from '../lib/three.module.min.js';
import { ground, boom } from './world.js';

// Trace from the actual eye. The spring arm can be shorter than its desired
// distance, especially when backing up to a trunk. Do not skip that difference.
const point = new Vector3();
export function obstruction(o, d, max) {
  const flat = Math.hypot(d.x, d.z);
  let limit = flat > 0.001 ? boom(o, d.x / flat, d.z / flat, max * flat, o.y + d.y * max) / flat : max;
  for (let t = 0.2; t < limit; t += t < 35 ? 0.4 : 1) {
    point.copy(o).addScaledVector(d, t);
    if (point.y < ground(point.x, point.z)) return t;
  }
  return Math.min(max, limit);
}

export function createSight(camera, animals, raid) {
  const ray = { o: new Vector3(), d: new Vector3() };
  const offset = new Vector3();
  function aimAt(pad = 0.14) {
    const { o, d } = ray;
    camera.getWorldDirection(d);
    o.copy(camera.position);
    const far = obstruction(o, d, 260);
    let hit = null,
      distance = far;
    for (const a of animals.all) {
      if (a.dead || !a.root.visible) continue;
      // Broad phase before updating skinned transforms.
      offset.subVectors(a.p, o);
      const along = offset.dot(d),
        r = a.length + 4;
      if (along < -r || along > distance + r || offset.lengthSq() - along * along > r * r) continue;
      const h = a.hit(o, d, pad);
      if (h && h.t >= 0 && h.t < distance) {
        hit = { ...h, a };
        distance = h.t;
      }
    }
    const enemy = raid.hit(o, d);
    if (enemy && enemy.t < distance) hit = { ...enemy, foe: enemy.g };
    return { hit, far };
  }
  return { ray, aimAt };
}
