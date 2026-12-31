import { Vector3 } from '../lib/three.module.min.js';
import { boom, ground } from './world.js';
import { peek } from './materials.js';
import { angleDelta, damp } from './simulation.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function createCamera(camera, man, car, gun, game, settings) {
  const at = new Vector3(),
    eye = new Vector3(),
    fwd = new Vector3();
  const cam = {
    reset() {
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
        zoom: 1,
        velocity: 0,
        follow: false,
      });
    },
    look(dx, dy) {
      const k = (gun.aim || gun.optics ? 0.0017 : 0.0044) / cam.zoom;
      cam.yaw -= dx * k;
      cam.pitch = clamp(cam.pitch + dy * k * 0.84, -0.95, 1.2);
      cam.idle = 0;
      cam.velocity = 0;
    },
    recenter() {
      cam.reverse = car.v < -1.2;
      cam.yaw = game.driving ? car.yaw + (cam.reverse ? Math.PI : 0) : man.yaw;
      cam.pitch = game.driving ? 0.22 : 0.1;
      cam.idle = 9;
      cam.velocity = 0;
    },
    move(dt, menu, clock) {
      const portrait = camera.aspect < 1,
        driving = game.driving;
      let fov = settings.fov * (portrait ? 1.13 : 1);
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
        } else if (scope) fov = (gun.optics ? 18 : gun.spec.fov) / cam.zoom;
        const dist = driving
          ? (cam.short ? 5.7 : 8.35) + speed * 0.055
          : gun.optics
            ? 0.08
            : gun.aim
              ? 1.65
              : 4.1;
        cam.dist = damp(cam.dist, dist * (scope ? 1 : settings.distance), driving ? 7 : 16, dt);
        cam.side = damp(
          cam.side,
          driving ? 0 : cam.shoulder * (gun.optics ? 0 : gun.aim ? 0.53 : 0.72),
          16,
          dt,
        );
        const p = cam.pitch - cam.kick * motion,
          s = Math.sin(cam.yaw),
          c = Math.cos(cam.yaw),
          flat = Math.cos(p);
        fwd.set(s * flat, -Math.sin(p), c * flat);
        const lead = driving ? Math.min(speed * 0.066, 1.4) * clamp(cam.idle - 0.3, 0, 1) : 0;
        at.set(P.x - c * cam.side + s * lead, cam.height, P.z + s * cam.side + c * lead);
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
        peek.value = d * 1.04 + 0.18;
        camera.position.copy(eye);
        camera.lookAt(at.copy(eye).add(fwd));
      }
      cam.fov = menu ? fov : damp(cam.fov, fov, game.driving ? 7 : 15, dt);
      if (Math.abs(camera.fov - cam.fov) > 0.01) {
        camera.fov = cam.fov;
        camera.updateProjectionMatrix();
      }
    },
  };
  cam.reset();
  return cam;
}
