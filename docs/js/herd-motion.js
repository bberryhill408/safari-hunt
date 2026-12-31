import { angleDelta } from './simulation.js';

// The host sends snapshots much less often than the screen refreshes. Spread
// each update over an observed packet interval. Exponential catch-up made each
// runner sprint at packet arrival and stall just before the next packet.
export function herdPlayback(animals) {
  let serial,
    elapsed = 0,
    remaining = 0,
    interval = 0.17;
  return (frame, game, dt, first) => {
    if (first) {
      interval = 0.17;
      elapsed = remaining = 0;
    } else if (frame.serial !== serial) {
      interval += 0.35 * (Math.min(0.45, Math.max(0.13, elapsed)) - interval);
      remaining = interval;
      elapsed = 0;
    }
    serial = frame.serial;
    elapsed += dt;
    const fraction = remaining > dt ? dt / remaining : 1;
    remaining = Math.max(0, remaining - dt);
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i],
        sample = frame.herd[i];
      if (!sample) continue;
      const [x, y, z, yaw, , dead, hp, pitch, size, roll, lift] = sample;
      const dx = x - a.p.x,
        dz = z - a.p.z;
      const gap = Math.hypot(dx, dz);
      const snap = first || gap > 12 || (a.dead && !dead);
      const t = snap ? 1 : fraction;
      // If a whole corner was missed, follow the chord before resuming
      // the host's final heading. Never leave the guest stranded behind it.
      const pathYaw = Math.atan2(dx, dz);
      const missedTurn = !snap && !dead && gap > 0.04 && Math.abs(angleDelta(pathYaw, yaw)) > Math.PI / 2;
      const target = missedTurn ? pathYaw : yaw;
      a.yaw += angleDelta(target, a.yaw) * t;
      // A sample can span a turn in place. Finish facing the path before
      // taking a step. Do not turn quantization noise into tiny backsteps.
      const forward = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
      const move = snap || dead ? 1 : forward < 0 ? 0 : Math.min(t, (a.spec.run * 1.08 * dt) / (gap || 1));
      a.p.x += dx * move;
      a.p.z += dz * move;
      a.p.y += (y - a.p.y) * t;
      a.root.rotation.y = a.yaw;
      const dist = a.p.distanceTo(game.focus);
      a.hp = hp;
      a.dead = dead;
      a.detailForView(game, dist);
      if (!a.root.visible) continue;
      a.mesh.castShadow = dist < 45;
      if (size && size !== a.scale) {
        a.scale = size;
        a.tilt.scale.setScalar(size);
      }
      a.pitch += (-pitch - a.pitch) * t;
      a.tilt.rotation.x = -a.pitch;
      a.tilt.rotation.z = roll ?? (dead ? 1.5 * Math.min(1, dead / 0.55) : 0);
      if (dead) {
        a.tilt.position.y = lift ?? 0;
      } else {
        // Gait follows the distance displayed by this client. A late or
        // repeated packet doesn't keep the legs running under a still body.
        a.speed = snap || !dt ? 0 : (gap * move) / dt;
        a.age += dt;
        a.tilt.position.y = 0;
        a.animate(dt, a.kind === 'crocodile');
      }
    }
  };
}
