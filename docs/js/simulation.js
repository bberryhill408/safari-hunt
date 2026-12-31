// Bound catch-up after tab switches and GPU stalls. Keep fractional time for interpolation.
export const TICK = 1 / 60;
export function fixedClock(step) {
  let carry = 0;
  return {
    reset() {
      carry = 0;
    },
    advance(seconds) {
      carry += Math.min(8 * TICK, Math.max(0, seconds));
      while (carry + 1e-9 >= TICK) {
        carry -= TICK;
        step(TICK);
      }
      return Math.max(0, carry / TICK);
    },
  };
}

export function damp(from, to, hz, dt) {
  return from + (to - from) * -Math.expm1(-hz * dt);
}
export function angleDelta(target, current) {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

// Save the previous completed tick's transforms. Rendering never feeds interpolated
// transforms back into hit tests, physics or the next simulation tick.
export function interpolator(objects) {
  const slots = objects.map((o) => ({
    o,
    parent: o.parent,
    prev: o.position.clone(),
    next: o.position.clone(),
    q0: o.quaternion.clone(),
    q1: o.quaternion.clone(),
  }));
  return {
    before() {
      for (const s of slots) {
        s.parent = s.o.parent;
        s.prev.copy(s.o.position);
        s.q0.copy(s.o.quaternion);
      }
    },
    render(alpha, draw) {
      for (const { o, parent, prev, next, q0, q1 } of slots) {
        next.copy(o.position);
        q1.copy(o.quaternion);
        if (parent !== o.parent || prev.distanceToSquared(next) > 5) continue;
        o.position.lerpVectors(prev, next, alpha);
        o.quaternion.slerpQuaternions(q0, q1, alpha);
      }
      try {
        draw();
      } finally {
        for (const { o, next, q1 } of slots) {
          o.position.copy(next);
          o.quaternion.copy(q1);
        }
      }
    },
  };
}
