import { Vector3 } from '../lib/three.module.min.js';
import { boom, ground } from './world.js';
import { peek } from './materials.js';
import { angleDelta, damp } from './simulation.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Optical powers are relative to a 60° field. Use the same focal
// length for input and projection so a small drag covers the same screen space.
const baseTangent = Math.tan(Math.PI / 6);
// Buttons and the wheel use marked stops. Fingers can settle between them.
const lenses = {
  rifle: [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 30, 35],
  ar15: [1.5, 2, 2.5, 3],
  binoculars: [3, 4, 5, 6, 8, 10],
};
export const lensFov = (power) => (360 / Math.PI) * Math.atan(baseTangent / power);

export function createCamera(camera, man, car, gun, game, settings, input = {}) {
  const at = new Vector3(),
    eye = new Vector3(),
    fwd = new Vector3();
  // Off-axis projection keeps the chosen point under a free mouse cursor.
  // Only zoom changes move the crop. Hovering over a new subject never pans.
  let shiftX = 0,
    shiftY = 0,
    anchor = null,
    lastZoom = 1;
  const tangent = (degrees) => Math.tan((degrees * Math.PI) / 360);
  function project(base, desktop) {
    const previous = tangent(camera.fov),
      current = tangent(cam.fov),
      wide = tangent(base);
    const extent = Math.max(0, wide - current);
    if (!desktop || !extent) {
      shiftX = shiftY = 0;
      if (camera.view?.enabled) camera.clearViewOffset();
    } else if (cam.lens) {
      if (lastZoom !== cam.zoom || !anchor) anchor = input.cursor;
      shiftX = clamp(shiftX + anchor.x * (previous - current), -extent, extent);
      shiftY = clamp(shiftY + anchor.y * (previous - current), -extent, extent);
    } else {
      // Undo the crop smoothly when lowering the optic, even after a mouse move.
      const ratio = extent / Math.max(0.00001, wide - previous);
      shiftX *= ratio;
      shiftY *= ratio;
    }
    lastZoom = desktop ? cam.zoom : 1;
    if (!desktop || !cam.lens) anchor = null;
    camera.fov = cam.fov;
    if (desktop && extent) {
      const w = camera.aspect;
      camera.setViewOffset(w, 1, (w * shiftX) / (2 * current), -shiftY / (2 * current), w, 1);
    } else camera.updateProjectionMatrix();
  }
  const cam = {
    cursorRay: new Vector3(),
    reset() {
      shiftX = shiftY = 0;
      anchor = null;
      lastZoom = 1;
      if (camera.view?.enabled) camera.clearViewOffset();
      Object.assign(cam, {
        yaw: man.yaw,
        pitch: 0.105,
        dist: 4.2,
        fov: settings.fov,
        side: 0.75,
        shoulder: 1,
        idle: 9,
        shake: 0,
        kick: 0,
        now: 4.2,
        height: null,
        short: false,
        reverse: false,
        powers: { rifle: 3, ar15: 1.5, binoculars: 3 },
        correction: null,
        velocity: 0,
        follow: false,
        truckYaw: car.yaw,
      });
    },
    get lens() {
      return gun.optics ? 'binoculars' : gun.aim ? gun.kind : null;
    },
    get zoom() {
      const name = cam.lens;
      return name ? cam.powers[name] : 1;
    },
    // The requested stop may be many frames ahead of the glass. Use the
    // projection actually on screen for visibility, detail and sensitivity.
    get visibleZoom() {
      const aspect = input.touch && cam.lens === 'rifle' ? Math.min(1, camera.aspect) : 1;
      return Math.max(1, baseTangent / (tangent(camera.fov) * aspect));
    },
    get zoomFraction() {
      const stops = lenses[cam.lens];
      return stops ? Math.log(cam.zoom / stops[0]) / Math.log(stops[stops.length - 1] / stops[0]) : 0;
    },
    setZoom(power) {
      const name = cam.lens;
      if (!name || !Number.isFinite(power)) return;
      const stops = lenses[name];
      cam.powers[name] = clamp(power, stops[0], stops[stops.length - 1]);
      cam.correction = null;
    },
    zoomBy(step) {
      if (!cam.lens || !step) return;
      const stops = lenses[cam.lens];
      const next =
        step > 0
          ? stops.find((n) => n > cam.zoom + 0.001)
          : stops
              .slice()
              .reverse()
              .find((n) => n < cam.zoom - 0.001);
      if (next !== undefined) cam.setZoom(next);
    },
    look(dx, dy) {
      // When zooming out, wait for the visible field to widen before
      // restoring full mouse speed. Otherwise a tiny correction can skip
      // several screens while the optics are still at high power.
      const zoom = input.mouseLook ? cam.visibleZoom : cam.zoom;
      const k = 0.0044 / zoom;
      cam.rotate(-dx * k, dy * k * (cam.lens ? 1 : 0.84));
    },
    // A small drag follows the apparent size in the lens. Sustained turns
    // are already in radians and remain possible even at full magnification.
    dragScope(dx, dy, shortEdge) {
      // Use the visible field for small corrections in both directions.
      const k = (2 * baseTangent) / (cam.visibleZoom * shortEdge);
      cam.rotate(-dx * k, dy * k);
    },
    rotate(yaw, pitch) {
      if (!yaw && !pitch) return;
      cam.correction = null;
      cam.yaw += yaw;
      cam.pitch = clamp(cam.pitch + pitch, -0.95, 1.2);
      cam.idle = 0;
      cam.velocity = 0;
    },
    recenter() {
      cam.truckYaw = car.yaw;
      cam.reverse = car.v < -1.2;
      cam.yaw = game.driving ? car.yaw + (cam.reverse ? Math.PI : 0) : man.yaw;
      cam.pitch = game.driving ? 0.22 : 0.1;
      cam.idle = 9;
      cam.velocity = 0;
    },
    move(dt, menu, clock, ticks = 1) {
      const portrait = camera.aspect < 1,
        driving = game.driving,
        desktop = !menu && !driving && !!input.cursor;
      let fov = settings.fov * (portrait ? 1.13 : 1);
      const base = fov;
      if (menu) {
        // Open the sight line to the horizon and leave space on the left for the title.
        const yaw = 0.29 + 0.27 * Math.sin(clock * 0.09),
          dist = portrait ? 7.6 : 6.6;
        at.copy(car.p);
        at.y += portrait ? 1.55 : 1.24;
        const bias = portrait ? 0.3 : 1.57;
        at.x += Math.cos(yaw) * bias;
        at.z -= Math.sin(yaw) * bias;
        eye.set(at.x - Math.sin(yaw) * dist, at.y + (portrait ? 0.5 : 0.43), at.z - Math.cos(yaw) * dist);
        camera.position.copy(eye);
        camera.lookAt(at);
        fov = portrait ? 53 : 43;
      } else {
        cam.idle += dt;
        // One short, eased correction. No tracking after the sight is raised.
        if (cam.correction) {
          const q = cam.correction;
          const start = q.remaining;
          q.remaining = Math.max(0, start - dt / 0.14);
          const part = start ** 2 - q.remaining ** 2;
          cam.yaw += q.yaw * part;
          cam.pitch = clamp(cam.pitch + q.pitch * part, -0.95, 1.2);
          if (!q.remaining) cam.correction = null;
        }
        cam.kick *= Math.exp(-dt * 8);
        cam.shake *= Math.exp(-dt * 8);
        const speed = Math.abs(car.v),
          motion = settings.motion;
        const P = game.focus;
        const scope = gun.aim || gun.optics;
        const elevated = driving ? 2.18 : 1.6 - (man.duck || 0) * 0.56;
        const h = P.y + elevated;
        if (cam.height === null || cam.follow !== driving || Math.abs(h - cam.height) > 2) cam.height = h;
        cam.follow = driving;
        cam.height = damp(cam.height, h, driving ? 10 : 26, dt);
        if (driving) {
          // Carry a manual look angle through the bend. Otherwise even a
          // small mouse nudge can leave the camera facing the old road.
          if (input.mouseLook && cam.idle <= 1.35) cam.yaw += angleDelta(car.yaw, cam.truckYaw);
          cam.truckYaw = car.yaw;
          if (car.v < -1.8) cam.reverse = true;
          else if (car.v > 0.4) cam.reverse = false;
          if (cam.idle > 1.35 && (speed > 0.35 || cam.idle > 4)) {
            // Critically damped angular spring, including across the ±pi seam.
            const target = car.yaw + (cam.reverse ? Math.PI : 0) + car.yawRate * 0.14;
            const e = angleDelta(target, cam.yaw),
              w = cam.reverse ? 6 : 8;
            const c = cam.velocity - w * e,
              decay = Math.exp(-w * dt);
            cam.yaw += e + (c * dt - e) * decay;
            cam.velocity = (cam.velocity - w * c * dt) * decay;
            cam.pitch = damp(
              cam.pitch,
              (cam.short ? 0.165 : 0.225) + clamp(car.pitch, -0.22, 0.22) * 0.46 * (cam.reverse ? -1 : 1),
              3.5,
              dt,
            );
          }
          fov += Math.min(speed * 0.38, 9) * motion;
        } else if (scope) {
          // The circular phone optic spans the short edge. Preserve the
          // same angular field inside that circle after rotating the phone.
          const aspect = input.touch && cam.lens === 'rifle' ? Math.min(1, camera.aspect) : 1;
          fov = lensFov(cam.zoom * aspect);
        } else {
          fov += (man.effort || 0) * 5 * motion;
        }
        // Move along the existing ray so an animal under the dot stays there.
        const throughLens = gun.optics || (gun.aim && gun.kind === 'rifle');
        const dist = driving
          ? (cam.short ? 5.7 : 8.35) + speed * 0.055
          : throughLens
            ? 0.08
            : gun.aim
              ? 1.65
              : 4.1;
        // Keep the eye fixed while zooming away from centre to avoid parallax.
        const followDistance = desktop ? 4.1 * settings.distance : dist * (scope ? 1 : settings.distance);
        cam.dist = damp(cam.dist, followDistance, driving ? 7 : 16, dt);
        cam.side = damp(cam.side, driving ? 0 : cam.shoulder * 0.72, 16, dt);
        const p = cam.pitch - cam.kick * motion,
          s = Math.sin(cam.yaw),
          c = Math.cos(cam.yaw),
          flat = Math.cos(p);
        fwd.set(s * flat, -Math.sin(p), c * flat);
        const lead = driving ? Math.min(speed * 0.066, 1.4) * clamp(cam.idle - 0.3, 0, 1) : 0;
        at.set(P.x + s * lead, cam.height, P.z + c * lead);
        const sign = Math.sign(cam.side);
        const side = sign * boom(at, -c * sign, s * sign, Math.abs(cam.side), cam.height);
        at.x -= c * side;
        at.z += s * side;
        // Contract instantly against cover, extend gently on clearing it.
        let d = boom(at, -s, -c, cam.dist * flat, at.y - fwd.y * cam.dist) / flat;
        d = Math.min(d, cam.dist);
        cam.now = Math.min(d, damp(cam.now, d, 6, dt));
        d = cam.now;
        for (let i = 0; i < 12; i++) {
          eye.copy(at).addScaledVector(fwd, -d);
          if (eye.y > ground(eye.x, eye.z) + 0.32) break;
          d *= 0.8;
        }
        eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 0.3);
        const shake = cam.shake * motion;
        eye.x += Math.sin(clock * 75) * shake * 0.065;
        eye.y += Math.sin(clock * 94) * shake * 0.08;
        peek.value = Math.max(d * 1.04 + 0.18, scope ? 3.5 : 0);
        camera.position.copy(eye);
        camera.lookAt(at.copy(eye).add(fwd));
      }
      // Blend focal length, not degrees. Bound the change in apparent size
      // per tick even when an entire trackpad gesture arrives in one event.
      // Ease into the selected stop, and allow an immediate reversal.
      if (menu) cam.fov = fov;
      else if (game.driving) cam.fov = damp(cam.fov, fov, 7, dt);
      else if (cam.lens) {
        const from = tangent(cam.fov);
        const remaining = Math.log(tangent(fov) / from);
        // A dropped frame can batch up to eight physics ticks. Advance
        // the lens by at most two ticks across that entire batch.
        const lensTime = dt * Math.min(1, 2 / ticks);
        const change = Math.tanh(remaining * 3.1) * 8.6 * lensTime;
        cam.fov =
          Math.abs(remaining) < 0.00036 || Math.abs(change) >= Math.abs(remaining)
            ? fov
            : (360 / Math.PI) * Math.atan(from * Math.exp(change));
      } else {
        cam.fov = Math.exp(damp(Math.log(cam.fov), Math.log(fov), 22, dt));
        if (Math.abs(cam.fov - fov) < 0.01) cam.fov = fov;
      }
      if (camera.fov !== cam.fov || (camera.view?.enabled && !desktop)) project(base, desktop);
    },
  };
  cam.reset();
  return cam;
}
