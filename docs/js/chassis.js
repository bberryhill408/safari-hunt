import { damp } from './simulation.js';

// +Z is the truck's forward axis, +X is the driver's left. SI units.
// A bicycle model handles horizontal forces. Four vertical spring contacts
// handle heave, roll, pitch and wheel travel on the terrain height field.
const GRAVITY = 9.81;
const BUMP = 0.14,
  DROOP = 0.18;
const MAX_STEER = 0.565;
const SURFACES = {
  // peak grip, rolling resistance (m/s²), quadratic drag, engine traction
  dirt: [1, 1.8, 0.009, 1],
  gravel: [0.91, 2, 0.011, 0.97],
  grass: [0.86, 2.5, 0.012, 0.94],
  rock: [0.95, 2.3, 0.011, 0.9],
  sand: [0.77, 3.1, 0.017, 0.87],
  mud: [0.65, 3.7, 0.025, 0.83],
  water: [0.69, 2.9, 0.048, 0.82],
};
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const approach = (x, target, step) => x + clamp(target - x, -step, step);

export function createChassis(car, truck, terrain) {
  const { ground, collide, surfaceAt, water } = terrain;
  const { p } = car;
  const { radius } = truck;
  const corners = truck.wheels.map(({ h, m, side }, i) => ({
    x: h.position.x,
    z: h.position.z,
    front: i < 2,
    h,
    m,
    side,
    wx: 0,
    wz: 0,
    floor: 0,
    velocity: 0,
    spin: 0,
    touching: true,
  }));
  const wheelbase = corners[0].z - corners[2].z;
  const halfTrack = corners[0].x;
  const probe = { x: 0, z: 0 };
  let forwardAccel, pitchRate, rollRate, wheelAngle, shiftDelay, airTime;
  let lastClear, prevClear, distance, sliding;

  // Sample at the hubs, including their offsets as the chassis rotates.
  // Cast vertically to the same triangles used to render the surface.
  function sample(dt) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    const sp = Math.sin(car.pitch),
      cp = Math.cos(car.pitch);
    const sr = Math.sin(car.roll),
      cr = Math.cos(car.roll);
    for (const w of corners) {
      const y = w.h.position.y;
      const x = w.x * cr - y * sr;
      const z = w.z * cp + (w.x * sr + y * cr) * sp;
      w.wx = p.x + x * c + z * s;
      w.wz = p.z - x * s + z * c;
      const floor = ground(w.wx, w.wz);
      w.velocity = dt ? clamp((floor - w.floor) / dt, -10, 10) : 0;
      w.floor = floor;
    }
  }

  function poseWheels(dt) {
    const sp = Math.sin(car.pitch),
      cp = Math.cos(car.pitch);
    const sr = Math.sin(car.roll),
      cr = Math.cos(car.roll);
    const curvature = Math.tan(wheelAngle) / wheelbase;
    truck.root.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ');
    p.y = car.y;
    for (const w of corners) {
      const offset = w.x * sr * cp - w.z * sp;
      const target = (w.floor + radius - car.y - offset) / (cp * cr);
      w.touching = target >= radius - DROOP;
      w.h.position.y = clamp(target, radius - DROOP, radius + BUMP);
      // Ackermann geometry: the inside tyre follows a tighter radius.
      const steer = w.front ? Math.atan2(wheelbase * curvature, 1 - w.x * curvature) : 0;
      w.h.rotation.y = steer;
      if (w.touching) {
        const rolling =
          (car.v - car.yawRate * w.x) * Math.cos(steer) + (car.lateral + car.yawRate * w.z) * Math.sin(steer);
        w.spin = car.handbrake && !w.front ? 0 : rolling / radius;
      }
      w.m.rotation.x = (w.m.rotation.x + dt * w.spin * w.side) % (Math.PI * 2);
    }
  }

  function reset() {
    forwardAccel = pitchRate = rollRate = shiftDelay = airTime = wheelAngle = distance = sliding = 0;
    lastClear = prevClear = null;
    Object.assign(car, {
      v: 0,
      vy: 0,
      lateral: 0,
      steer: 0,
      pitch: 0,
      roll: 0,
      yawRate: 0,
      gear: 'N',
      handbrake: false,
      braking: false,
      load: 0,
      slip: 0,
      surface: surfaceAt(p.x, p.z),
      grounded: true,
      impact: 0,
      landing: 0,
    });
    for (const w of corners) {
      w.m.rotation.x = w.spin = 0;
      w.h.position.y = radius;
    }
    // Fit a resting plane first, including after a teleport to a slope.
    for (let i = 0; i < 3; ++i) {
      sample(0);
      const [fl, fr, rl, rr] = corners;
      car.y = (fl.floor + fr.floor + rl.floor + rr.floor) * 0.25;
      car.pitch = Math.atan2(rl.floor + rr.floor - fl.floor - fr.floor, 2 * wheelbase);
      car.roll = Math.atan2(fl.floor + rl.floor - fr.floor - rr.floor, 4 * halfTrack);
      poseWheels(0);
    }
    recordClear();
  }

  function recordClear() {
    // Remember a full, unobstructed parking envelope every 6 m. Roll
    // back one additional checkpoint if the most recent is near a jam.
    probe.x = p.x;
    probe.z = p.z;
    if (
      car.grounded &&
      car.surface !== 'water' &&
      car.surface !== 'mud' &&
      Math.abs(car.roll) < 0.27 &&
      Math.abs(car.pitch) < 0.32 &&
      !collide(probe, 3)
    ) {
      prevClear = lastClear;
      lastClear = { x: p.x, z: p.z, yaw: car.yaw };
    }
    distance = 0;
  }

  function recover() {
    const safe = prevClear || lastClear || { x: -1, z: 2, yaw: -0.5 };
    p.x = safe.x;
    p.z = safe.z;
    car.yaw = safe.yaw;
    reset();
  }

  function suspension(dt) {
    sample(dt);
    const sp = Math.sin(car.pitch),
      cp = Math.cos(car.pitch);
    const sr = Math.sin(car.roll),
      cr = Math.cos(car.roll);
    let lift = 0,
      pitchTorque = 0,
      rollTorque = 0,
      landingSpeed = 0;
    for (const w of corners) {
      const hubY = car.y + (w.x * sr + radius * cr) * cp - w.z * sp;
      const compression = w.floor + radius - hubY;
      if (compression < -DROOP) continue;
      const speed = w.velocity - car.vy + w.z * pitchRate - w.x * rollRate;
      // Preloaded, unilateral springs. Limit forces at sharp mesh edges.
      const damper = speed > 0 ? 14 : 21;
      const force = 0.25 * clamp(GRAVITY + compression * 205 + speed * damper, 0, 60);
      lift += force;
      pitchTorque -= w.z * force;
      rollTorque += w.x * force;
      if (force > 0) landingSpeed = Math.max(landingSpeed, speed);
    }
    car.grounded = lift > 0.3;
    car.landing = car.grounded && airTime > 0.09 ? landingSpeed : 0;
    airTime = car.grounded ? 0 : airTime + dt;
    if (car.grounded) {
      // Saturate inside the support polygon to avoid rollover on full
      // lock. Keep the weight transfer visible even at moderate speeds.
      const pitchLoad = clamp(-forwardAccel * 0.061, -0.58, 0.58);
      const rollLoad = clamp(car.yawRate * car.v * 0.065, -0.78, 0.78);
      const load = GRAVITY / Math.max(1, (Math.abs(pitchLoad) + Math.abs(rollLoad)) / 0.94);
      pitchTorque += pitchLoad * wheelbase * 0.5 * load;
      rollTorque += rollLoad * halfTrack * load;
      // Torsion bars stiffen near the end of travel, checking excess roll
      // on crests even when only one side still bears weight.
      const [fl, fr, rl, rr] = corners;
      const hill = Math.atan2(rl.floor + rr.floor - fl.floor - fr.floor, 2 * wheelbase);
      const bank = Math.atan2(fl.floor + rl.floor - fr.floor - rr.floor, 4 * halfTrack);
      const dive = car.pitch - hill;
      const lean = car.roll - bank;
      pitchTorque -= (dive - clamp(dive, -0.08, 0.08)) * 74;
      rollTorque -= (lean - clamp(lean, -0.09, 0.09)) * 60;
    }
    pitchRate = clamp((pitchRate + (pitchTorque * dt) / 1.95) * Math.exp(-dt), -1.7, 1.7);
    rollRate = clamp((rollRate + (rollTorque * dt) / 0.74) * Math.exp(-2 * dt), -2, 2);
    car.pitch = clamp(car.pitch + pitchRate * dt, -0.68, 0.68);
    car.roll = clamp(car.roll + rollRate * dt, -0.68, 0.68);
    car.vy += (lift - GRAVITY) * dt;
    car.y += car.vy * dt;
    // Hard bump stops prevent a landing from driving tyres under the map.
    const pitch = Math.sin(car.pitch),
      cos = Math.cos(car.pitch);
    const roll = Math.sin(car.roll) * cos,
      hub = (radius + BUMP) * Math.cos(car.roll) * cos;
    for (const w of corners) {
      const minimum = w.floor + radius - hub - w.x * roll + w.z * pitch;
      if (car.y < minimum) {
        car.y = minimum;
        car.vy = Math.max(car.vy, Math.min(w.velocity, 0));
      }
    }
  }

  function power(dt, pedal, grip, resistance, drag, traction) {
    const speed = Math.abs(car.v);
    const braking = car.v * pedal < 0;
    car.braking = braking || car.handbrake;
    if (pedal >= 0) shiftDelay = 0;
    if (pedal < 0 && (car.v > 0 || car.gear === 'N')) shiftDelay = 0.32;
    const shifting = pedal < 0 && !braking && shiftDelay > 0;
    if (shifting) shiftDelay -= dt;
    car.load = damp(car.load, braking || shifting || !pedal ? 0 : Math.abs(pedal), 13, dt);
    if (!car.grounded) return;
    if (car.braking || shifting) {
      const brake = car.handbrake ? 10.5 : 15 * Math.abs(pedal);
      car.v = approach(car.v, 0, dt * (brake * grip + resistance + drag * speed * speed));
    } else {
      // Longitudinal gravity from wheel readings, independent of chassis dive.
      const [fl, fr, rl, rr] = corners;
      const grade = (rl.floor + rr.floor - fl.floor - fr.floor) / (2 * wheelbase);
      const downhill = GRAVITY * Math.sin(Math.atan(grade));
      if (pedal) {
        const torque = pedal > 0 ? 9.2 : 6.3;
        const engine = Math.sign(pedal) * torque * traction * car.load;
        car.v += dt * (engine + downhill);
        const limiter = pedal > 0 ? 0 : 0.045;
        car.v = approach(car.v, 0, dt * (resistance * 0.37 + (drag + limiter) * speed * speed));
      } else {
        if (speed > 0.2) car.v += dt * downhill;
        car.v = approach(car.v, 0, dt * (resistance + 0.65 + drag * speed * speed));
      }
    }
    car.v = clamp(car.v, -8.5, 27);
    if (pedal !== 0 && car.v * pedal < 0 && !braking) car.v = 0;
    if (car.v || pedal) car.gear = car.v < 0 || (pedal < 0 && !shifting && !car.v) ? 'R' : 'D';
    else car.gear = 'N';
  }

  function turn(dt, steer, grip) {
    const speed = Math.abs(car.v);
    const rate = Math.abs(steer) < Math.abs(car.steer) ? 14 : 10;
    car.steer = damp(car.steer, steer, rate / (1 + speed * 0.025), dt);
    // Blend the geometric steering lock with a lateral acceleration limit.
    // The handbrake frees the rear axle so the nose can rotate through a drift.
    const turnRadius = Math.hypot(wheelbase / Math.tan(MAX_STEER), (speed * speed) / (18 * grip));
    wheelAngle = -car.steer * Math.atan(wheelbase / turnRadius);
    const yaw = (Math.tan(wheelAngle) * car.v) / wheelbase;
    const target = car.handbrake ? yaw * (1 + Math.min(0.8, speed * 0.066)) : yaw;
    car.yawRate = damp(car.yawRate, car.grounded ? target : 0, car.grounded ? (sliding ? 5 : 12) : 1, dt);
    const rotation = car.yawRate * dt;
    car.yaw += rotation;
    // Transform existing velocity into the new body frame. Grip then
    // damps lateral tyre velocity towards the no-slip rear axle velocity.
    const c = Math.cos(rotation),
      s = Math.sin(rotation);
    const speed2 = car.v ** 2 + car.lateral ** 2;
    const along = car.v * c + car.lateral * s;
    const across = car.lateral * c - car.v * s;
    const lateral = car.yawRate * wheelbase * 0.5;
    car.lateral = car.grounded
      ? damp(across, lateral, (sliding ? 1.2 : car.handbrake ? 2.4 : 12) * grip, dt)
      : across;
    // Correcting rear slip cannot add kinetic energy.
    const ratio = Math.sqrt(speed2 / Math.max(1e-8, along ** 2 + car.lateral ** 2));
    car.lateral *= Math.min(1, ratio);
    car.v = Math.abs(along) < 0.01 ? 0 : along * Math.min(1, ratio);
    car.slip = clamp(Math.abs(car.lateral - lateral) * 0.22 + (car.handbrake ? speed * 0.07 : 0), 0, 1);
  }

  function move(dt) {
    // Five overlapping disks approximate a swept hull. At 60 Hz a truck
    // travels under half a metre a step, less than one disk radius.
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    p.x += dt * (s * car.v + c * car.lateral);
    p.z += dt * (c * car.v - s * car.lateral);
    car.impact = 0;
    sliding = Math.max(0, sliding - dt);
    for (let i = -2; i <= 2; ++i) {
      const arm = i * 0.75 - 0.12;
      const x = (probe.x = p.x + s * arm);
      const z = (probe.z = p.z + c * arm);
      if (!collide(probe, 0.98)) continue;
      const dx = probe.x - x,
        dz = probe.z - z;
      const length = Math.hypot(dx, dz);
      if (length < 1e-7) continue;
      p.x += dx;
      p.z += dz;
      const normal = (dx * s + dz * c) / length;
      const side = (dx * c - dz * s) / length;
      const into = -car.v * normal - car.lateral * side;
      if (into > 0) {
        car.impact = Math.max(car.impact, into);
        car.v += normal * into;
        car.lateral += side * into;
        // A glancing blow at a bumper rotates the truck toward the
        // tangent. Preserve the direction of travel as the body yaws.
        if (Math.abs(side) > 0.34) sliding = 0.15;
        const yawKick = clamp(arm * side * into * 0.3, -1.42, 1.42);
        car.yawRate = clamp(car.yawRate * 0.94 + yawKick, -2.1, 2.1);
      }
    }
  }

  function drive(dt, throttle, steer, handbrake) {
    car.handbrake = !!handbrake;
    car.surface = surfaceAt(p.x, p.z);
    const [mu, resistance, drag, traction] = SURFACES[car.surface];
    const wet = terrain.wetness.value;
    const grip = mu * (1 - wet * 0.18);
    const depth = car.surface === 'water' ? clamp(water - p.y, 0, 1) : 0;
    const before = car.v;
    power(dt, clamp(throttle, -1, 1), grip, resistance, drag + depth * 0.11, traction);
    turn(dt, clamp(steer, -1, 1), grip);
    move(dt);
    forwardAccel = damp(forwardAccel, clamp((car.v - before) / dt, -19, 12), 16, dt);
    distance += Math.abs(car.v) * dt;
    if (distance >= 6) recordClear();
  }

  function pose(dt, driving) {
    if (!driving) {
      car.load = car.slip = car.v = car.lateral = car.yawRate = car.impact = 0;
      forwardAccel = shiftDelay = sliding = 0;
      car.steer = damp(car.steer, 0, 12, dt);
      wheelAngle = damp(wheelAngle, 0, 12, dt);
      car.gear = 'N';
      car.handbrake = car.braking = false;
    }
    suspension(dt);
    poseWheels(dt);
  }

  return { reset, drive, pose, recover, corners };
}
