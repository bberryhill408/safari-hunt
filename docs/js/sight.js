import { Vector3 } from '../lib/three.module.min.js';
import { angleDelta } from './simulation.js';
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
  function aimAt(pad = 0.14, cursor = null, range = 260) {
    const { o, d } = ray;
    camera.getWorldPosition(o);
    if (cursor) d.set(cursor.x, cursor.y, 0.5).unproject(camera).sub(o).normalize();
    else camera.getWorldDirection(d);
    return cast(o, d, pad, range);
  }
  function cast(o, d, pad, range = 260) {
    const far = obstruction(o, d, range);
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
  // Sample at aim-down only. Keep a deliberate hit (including headshots)
  // untouched, and verify candidates with the same occlusion tests as shots.
  const center = new Vector3(),
    direction = new Vector3();
  function assist(power, arm = 0) {
    if (aimAt(0.11).hit) return null;
    const { o, d } = ray;
    const yaw = Math.atan2(d.x, d.z),
      pitch = -Math.asin(d.y);
    let best = null,
      limit = Math.min(0.046, 0.16 / power);
    function consider(subject) {
      direction.subVectors(center, o);
      const range = direction.length();
      if (range < 2 || range > 260) return;
      direction.divideScalar(range);
      const error = direction.angleTo(d);
      if (error >= limit) return;
      const { hit } = cast(o, direction, 0);
      if ((hit?.a || hit?.foe) !== subject) return;
      // As the camera comes forward it rotates about the shoulder. Correct
      // from that pivot to avoid undershooting a close subject.
      direction.multiplyScalar(range).addScaledVector(d, -arm);
      if (direction.dot(d) < 1) return;
      direction.normalize();
      if (direction.angleTo(d) > 0.06) return;
      best = {
        yaw: angleDelta(Math.atan2(direction.x, direction.z), yaw),
        pitch: -Math.asin(direction.y) - pitch,
        remaining: 1,
      };
      limit = error;
    }
    for (const a of animals.all) {
      if (a.dead || !a.root.visible) continue;
      const [y, z] = a.model.body;
      a.tilt.localToWorld(center.set(0, y, z));
      consider(a);
    }
    for (const g of raid.alive) {
      if (g.aboard && g.sit) continue;
      g.where(center).y += 1.3;
      consider(g);
    }
    return best;
  }
  return { ray, aimAt, assist };
}
