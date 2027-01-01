// The gait advances by ground distance. Each foot travels backwards by
// exactly that distance in stance, then recovers with a bent knee.
import { MathUtils } from '../lib/three.module.min.js';
import { damp } from './simulation.js';
const { clamp, smoothstep } = MathUtils;
const turn = 2 * Math.PI;
export const RUN_SPEED = 8.4;

export function strideLength(speed) {
  return 1.52 + 0.73 * smoothstep(speed, 1.3, 3.6) + 1.66 * smoothstep(speed, 3.6, RUN_SPEED);
}

// Angles are relative to the slight backward rake of the rest skeleton.
// Keep the knee pointing forward when strafing or backing away.
export function stride(hunter, man, dt, clock) {
  const speed = man.speed;
  const effort = (man.effort = damp(man.effort || 0, smoothstep(speed, 3.7, 7.8), 13, dt));
  const amount = smoothstep(speed, 0.04, 1.21);
  const length = strideLength(speed);
  const previous = man.phase;
  man.phase = (man.phase + (speed * dt * turn) / length) % turn;
  // Only the local player emits footsteps. Give audio and dust the exact
  // ankle that just landed, including on the tick the cycle wraps.
  man.landing = man.phase < previous ? 11 : previous < Math.PI && man.phase >= Math.PI ? 14 : null;
  const relative = (man.dir ?? man.yaw) - man.yaw;
  const along = Math.cos(relative),
    across = Math.sin(relative);
  const duck = man.duck;
  // Restrict ground contact to the reach of the skeleton. At higher
  // speeds the rest of the stride is covered while airborne.
  const duty = Math.min(0.55, (0.78 + 0.1 * effort) / length);
  const reach = length * duty * 0.5;
  const cycle = man.phase / turn;
  const contact = Math.sin(2 * man.phase - duty * turn - Math.PI / 2);
  const lift = -0.025 - 0.072 * amount + amount * (0.022 + effort * 0.037) * contact;
  hunter.body.position.y = lift - 0.391 * duck;
  for (let i = 0; i < 2; i++) {
    const leg = hunter.legs[i],
      ankle = hunter.bones[11 + 3 * i];
    const phase = (cycle + 0.5 * i) % 1;
    const swing = Math.max(0, (phase - duty) / (1 - duty));
    const bend = Math.sin(Math.PI * swing);
    const sweep =
      swing > 0
        ? -reach * Math.cos(Math.PI * swing) - 0.092 * Math.sin(turn * swing)
        : reach - phase * length;
    const z = sweep * along * amount;
    const side = sweep * across * amount * 0.64;
    // Heel comes off the ground first. Lift the toes again before landing.
    const toe =
      amount *
      (swing
        ? 0.165 * Math.cos(Math.PI * swing) + 0.54 * Math.sin(turn * swing) + 0.35 * bend
        : 0.33 * (phase / duty - 0.5));
    const rise = amount * (bend * (0.135 + 0.24 * effort) + 0.067 * Math.sin(turn * swing));
    const down = Math.max(0.3, 0.855 + hunter.body.position.y - rise - Math.abs(toe) * 0.092);
    const span = Math.hypot(down, side, z);
    const thigh = 0.409,
      shin = 0.448;
    const knee = Math.acos(
      clamp((span * span - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 0.999),
    );
    const hip =
      -Math.atan2(z, Math.hypot(down, side)) -
      Math.atan2(shin * Math.sin(knee), thigh + shin * Math.cos(knee));
    const lateral = Math.atan2(side, down);
    leg.hip.rotation.set(hip - 0.067, 0, lateral, 'ZXY');
    leg.knee.rotation.x = knee + 0.008;
    ankle.rotation.set(toe - hip - knee + 0.059, 0, -lateral);
  }
  // Lean from the waist. Tilting the whole avatar pushes the feet through
  // the ground and translates the head by the full height of the body.
  const chest = hunter.bones[1];
  chest.rotation.x = damp(
    chest.rotation.x,
    0.032 + 0.22 * effort * along + 0.24 * duck + 0.026 * amount + 0.009 * Math.sin(clock * 2.35),
    13,
    dt,
  );
  chest.rotation.y = Math.sin(man.phase) * amount * (0.055 + 0.085 * effort) * along;
  chest.rotation.z = damp(
    chest.rotation.z,
    -0.095 * across * amount + 0.033 * amount * Math.cos(man.phase),
    16,
    dt,
  );
  return amount;
}
