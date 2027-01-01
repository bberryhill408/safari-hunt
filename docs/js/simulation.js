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
      const ticks = Math.floor((carry + 1e-9) / TICK);
      while (carry + 1e-9 >= TICK) {
        carry -= TICK;
        step(TICK, ticks);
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

// Blend transforms only for presentation. Physics always starts from the
// completed tick. Add joint poses only for detailed wildlife in the sight.
export function interpolator(objects, animals = []) {
  const track = (o) => ({
    o,
    parent: o.parent,
    prev: o.position.clone(),
    next: o.position.clone(),
    q0: o.quaternion.clone(),
    q1: o.quaternion.clone(),
    fov: null,
    restoreFov: null,
  });
  const slots = objects.map(track);
  const poses = new WeakMap();
  return {
    before(scoped = false) {
      slots.length = objects.length;
      if (scoped)
        for (const a of animals) {
          if (!a.near || !a.root.visible) continue;
          let pose = poses.get(a);
          if (!pose) {
            pose = [a.tilt, ...a.bones].map(track);
            poses.set(a, pose);
          }
          slots.push(...pose);
        }
      for (const s of slots) {
        if (s.o.isPerspectiveCamera) s.fov = scoped ? s.o.fov : null;
        s.parent = s.o.parent;
        s.prev.copy(s.o.position);
        s.q0.copy(s.o.quaternion);
      }
    },
    render(alpha, draw) {
      for (const s of slots) {
        const { o, parent, prev, next, q0, q1 } = s;
        next.copy(o.position);
        q1.copy(o.quaternion);
        if (parent !== o.parent || prev.distanceToSquared(next) > 5) continue;
        if (s.fov !== null && s.fov !== o.fov && !o.view?.enabled) {
          s.restoreFov = o.fov;
          o.fov = s.fov * (o.fov / s.fov) ** alpha;
          o.updateProjectionMatrix();
        }
        o.position.lerpVectors(prev, next, alpha);
        o.quaternion.slerpQuaternions(q0, q1, alpha);
      }
      try {
        return draw();
      } finally {
        for (const s of slots) {
          const { o, next, q1 } = s;
          if (s.restoreFov !== null) {
            o.fov = s.restoreFov;
            s.restoreFov = null;
            o.updateProjectionMatrix();
          }
          o.position.copy(next);
          o.quaternion.copy(q1);
        }
      }
    },
  };
}
