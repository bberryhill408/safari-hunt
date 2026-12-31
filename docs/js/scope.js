import { damp } from './simulation.js';

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// One contact owns a pull. Its neutral point is wherever the thumb touched
// down (or where it remained when the other finger left the pinch).
export function resetPull(p) {
  p.startX = p.x;
  p.startY = p.y;
  p.pan = p.tilt = 0;
  p.pendingX = p.pendingY = 0;
}

// Keep a small, direct region for lining up the dot. Normal thumb travel
// should cover a moving animal's angular speed. Reserve the very end of the
// throw for looking behind you, even with the lens at maximum power.
export function steerScope(p, power, width, height, dt) {
  const dx = p.x - p.startX,
    dy = p.y - p.startY;
  const reach = Math.min(162, Math.min(width, height) * 0.42);
  const fullX = clamp((dx > 0 ? width - p.startX : p.startX) * 0.86, 52, reach);
  const fullY = clamp((dy > 0 ? height - p.startY : p.startY) * 0.86, 52, reach);
  const distance = Math.hypot(dx, dy);
  const radius = Math.hypot(dx / fullX, dy / fullY);
  const quiet = Math.min(0.34, (24 * radius) / (distance || 1));
  if (radius <= quiet) {
    p.pan = p.tilt = 0;
    return;
  }
  const u = Math.min(1, (radius - quiet) / (1 - quiet));
  const scale = 1 / Math.sqrt(power);
  const track = 46 * scale,
    follow = 8 + 18 * scale;
  const degrees = track * u ** 1.8 + follow * u ** 4 + (153 - track - follow) * u ** (16 - 9 * scale);
  const rate = (degrees * Math.PI) / 180;
  // Both axes share the same continuous curve. Lightly favour the main
  // direction to keep a level pan steady without snapping to an axis.
  const x = dx / distance,
    y = dy / distance;
  const pan = rate * x * (1 - y * y * 0.8);
  const tilt = (rate * y * (1 - x * x * 0.8)) / (1 + degrees * 0.015);
  p.pan = ramp(p.pan, pan, dt);
  p.tilt = ramp(p.tilt, tilt, dt);
}

function ramp(current, target, dt) {
  // Brake faster than we accelerate. Reversals must not coast the old way.
  if (target * current <= 0) current = 0;
  return damp(current, target, Math.abs(target) > Math.abs(current) ? 23 : 56, dt);
}
