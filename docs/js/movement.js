import { sfx } from './audio.js';
import { ground, WATER, collide, lerp } from './world.js';
import { turn } from './animals.js';
import { damp } from './simulation.js';
import { outfit } from './ranger.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function createMovement(hunter, man, game, car, raid, cam, gun, input) {
  const pack = outfit(hunter);
  /** Keeps the hunter from walking through a parked truck. */
  function blockTruck(car) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      dx = man.p.x - car.p.x,
      dz = man.p.z - car.p.z,
      f = dx * s + dz * c,
      r = dx * c - dz * s,
      of = 2.6 - Math.abs(f),
      or = 1.35 - Math.abs(r);
    if (of > 0 && or > 0) {
      if (or < of) {
        man.p.x += c * Math.sign(r) * or;
        man.p.z -= s * Math.sign(r) * or;
      } else {
        man.p.x += s * Math.sign(f) * of;
        man.p.z += c * Math.sign(f) * of;
      }
    }
  }
  function walk(dt, mx, my) {
    const mag = Math.min(1, Math.hypot(mx, my));
    const deep = ground(man.p.x, man.p.z) < WATER - 0.45;
    const scope = gun.aim || gun.optics;
    man.duck = damp(man.duck, input.crouch && !deep ? 1 : 0, 12, dt);
    const run = input.sprint && !scope && !input.crouch;
    const speed = deep ? 1.8 : input.crouch ? 1.35 : scope ? 1.95 : run ? 7.5 : 3.85;
    const a = cam.yaw + Math.atan2(-mx, my),
      target = mag * speed;
    man.vx = damp(man.vx, target * Math.sin(a), mag ? 14 : 20, dt);
    man.vz = damp(man.vz, target * Math.cos(a), mag ? 14 : 20, dt);
    man.speed = Math.hypot(man.vx, man.vz);
    if (man.speed > 0.04) man.dir = Math.atan2(man.vx, man.vz);
    man.shotT = Math.max(0, (man.shotT || 0) - dt);
    const face =
      scope || gun.fire || man.shotT > 0
        ? input.cursor
          ? (cam.aimYaw ?? cam.yaw)
          : cam.yaw
        : mag > 0.1
          ? a
          : man.yaw;
    // Keep the hunter facing the sight during a flick, strafe or backpedal.
    const followView = input.mouseLook || (input.touch && cam.lens === 'rifle');
    man.yaw = followView ? cam.yaw : turn(man.yaw, face, dt * 12);
    if (man.speed > 0.04) {
      man.p.x += man.vx * dt;
      man.p.z += man.vz * dt;
      collide(man.p, 0.35);
      if ((man.foot -= dt * man.speed) <= 0) {
        man.foot = run ? 1.9 : 1.34;
        sfx.step(deep, input.crouch);
      }
    }
    blockTruck(car);
    if (raid.truck.root.visible) blockTruck(raid.car);
    game.crouch = input.crouch || man.speed < 1;
  }

  function poseHunter(dt, mode, clock) {
    pack.visible = !game.driving;
    hunter.slung.visible = !game.driving && !game.explorer && gun.kind !== 'rifle';
    const pitch = input.cursor ? (cam.aimPitch ?? cam.pitch) : cam.pitch;
    const W = hunter.gun,
      revolver = gun.kind === 'magnum';
    if (W.cycle && revolver)
      W.cycle.rotation.z = ((5 - gun.ammo - clamp((gun.wait - 0.38) / 0.14, 0, 1)) * Math.PI * 2) / 5;
    if (W.cycle && gun.kind === 'rifle')
      W.cycle.rotation.x = -0.95 * Math.sin(Math.PI * clamp((gun.wait - 0.18) / 0.48, 0, 1));
    const L = hunter.legs,
      sit = game.driving;
    hunter.arms.visible = true;
    if (sit) {
      hunter.body.position.y = 0;
      for (const l of L) {
        l.hip.rotation.set(-1.45, 0, 0);
        l.knee.rotation.x = 1.3;
      }
      hunter.arms.rotation.set(0.75, 0.5, 0);
      hunter.body.rotation.set(0, 0, 0);
      hunter.head.rotation.y = -car.steer * 0.4;
      hunter.gun.visible = false;
      hunter.solve();
      return;
    }
    hunter.gun.visible = !game.explorer && !gun.optics;
    const gy = ground(man.p.x, man.p.z);
    man.y = man.y === null ? gy : lerp(man.y, gy, Math.min(1, dt * 14));
    man.p.y = man.y;
    hunter.root.rotation.set(0, man.yaw, 0);
    if (mode === 'over') {
      hunter.body.rotation.x = lerp(hunter.body.rotation.x, -1.5, Math.min(1, dt * 6));
      hunter.body.position.y = lerp(hunter.body.position.y, 0.15, dt * 6);
      return;
    }
    const run = man.speed > 4.5;
    man.phase += man.speed * dt * (run ? 1.75 : 2.5);
    const amp = clamp(man.speed / 5, 0, 1) * 0.85,
      f = man.phase,
      dirSign = Math.cos((man.dir ?? 0) - man.yaw) < -0.3 ? -1 : 1;
    L.forEach((l, i) => {
      const q = f + i * Math.PI;
      const stride = Math.sin(q) * amp;
      const relative = (man.dir ?? 0) - man.yaw;
      l.hip.rotation.x = -stride * (input.mouseLook ? Math.cos(relative) : dirSign);
      l.hip.rotation.z = input.mouseLook ? stride * Math.sin(relative) * 0.65 : 0;
      l.knee.rotation.x = Math.max(0, Math.cos(q)) * amp * 1.3;
    });
    for (const leg of L) {
      leg.hip.rotation.x -= man.duck * 0.95;
      leg.knee.rotation.x += man.duck * 1.85;
    }
    hunter.body.position.y = -man.duck * 0.43 + Math.abs(Math.cos(f)) * 0.05 * amp;
    hunter.body.rotation.x = lerp(hunter.body.rotation.x, run ? 0.16 : man.duck * 0.24, dt * 8);
    const reloadPose = gun.reload > 0 ? Math.sin((Math.PI * gun.reload) / gun.spec.reload) : 0;
    const idle = Math.sin(clock * 2.7) * 0.013 * (1 - amp);
    const up = gun.aim || gun.fire || man.shotT > 0,
      k = Math.min(1, dt * 14),
      A = hunter.arms.rotation;
    A.x = lerp(
      A.x,
      (up ? pitch - (gun.aim ? 0.03 : 0.06) - cam.kick * 2 : 0.62 + Math.sin(f * 2) * 0.05 * amp) +
        idle -
        0.46 * reloadPose,
      k,
    );
    A.y = lerp(A.y, (up ? 0.02 : 0.55) - reloadPose * 0.33, k);
    A.z = lerp(A.z, 0.8 * reloadPose, k);
    hunter.gun.position.z =
      (revolver ? 0.34 : gun.kind === 'rifle' ? 0.235 : 0.27) - cam.kick * 1.6 - reloadPose * 0.09;
    hunter.body.rotation.z = damp(
      hunter.body.rotation.z,
      -(man.vx * Math.cos(man.yaw) - man.vz * Math.sin(man.yaw)) * 0.025,
      9,
      dt,
    );
    hunter.head.rotation.x = lerp(hunter.head.rotation.x, up ? pitch * 0.6 : 0, k);
    hunter.head.rotation.y = up ? 0 : clamp(turn(0, cam.yaw - man.yaw, 9), -0.7, 0.7);
    hunter.solve();
  }
  return { walk, poseHunter };
}
