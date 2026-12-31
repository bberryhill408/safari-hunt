import * as THREE from '../lib/three.module.min.js';
import { ground, collide, riverX, WATER, BOUND, lerp } from './world.js';
import { turn } from './animals.js';
import { buildHuman, buildTruck } from './actors.js';
import { obstruction } from './sight.js';
import { sfx } from './audio.js';

const V = THREE.Vector3,
  tmp = new V(),
  from = new V(),
  to = new V(),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** Seats in the truck: driver, passenger, then gunmen standing in the bed. */
const SEATS = [
  [0.36, -0.02, 0.02, 1],
  [-0.36, -0.02, 0.02, 1],
  [0.42, 0.62, -1.35, 0],
  [-0.42, 0.62, -1.35, 0],
  [0.4, 0.62, -2, 0],
  [-0.4, 0.62, -2, 0],
];
const TINTS = [null, '#c9b08c', '#a9b0a0', '#d8c7a8', '#9c8f7c', '#c4bba6'];

class Poacher {
  constructor(i, scene) {
    this.i = i;
    this.scene = scene;
    this.h = buildHuman('poacher', ['ak'], TINTS[i]);
    this.root = this.h.root;
    this.p = this.root.position;
    this.root.visible = false;
    scene.add(this.root);
    this.on = false;
    this.h.body.rotation.order = 'YXZ';
  }
  board(truck) {
    const [x, y, z, sit] = SEATS[this.i];
    this.sit = !!sit;
    this.aboard = true;
    this.on = this.root.visible = true;
    this.hp = 100;
    this.dead = 0;
    this.burst = 0;
    this.wait = 1 + Math.random() * 2;
    this.yaw = 0;
    this.speed = 0;
    this.phase = Math.random() * 6;
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.sideT = 2;
    this.range = 13 + this.i * 2.6;
    this.blocked = 0;
    truck.tilt.add(this.root);
    this.p.set(x, y, z);
    this.root.rotation.set(0, 0, 0);
    this.h.body.rotation.set(0, 0, 0);
    this.h.body.position.set(0, 0, 0);
  }
  leave(car) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      side = this.i % 2 ? -1 : 1,
      along = [0.6, 0.6, -1, -1, -2.4, -2.4][this.i];
    this.scene.add(this.root);
    this.aboard = this.sit = false;
    this.p.set(car.p.x + s * along + c * side * 1.7, 0, car.p.z + c * along - s * side * 1.7);
    collide(this.p, 0.35);
    this.p.y = ground(this.p.x, this.p.z);
    this.yaw = car.yaw;
    this.wait = 0.5 + Math.random() * 1.2;
  }
  hide() {
    this.on = this.root.visible = false;
    this.scene.add(this.root);
  }
  where(out) {
    return this.aboard ? this.root.getWorldPosition(out) : out.copy(this.p);
  }
  hit(o, d) {
    if (!this.on || this.dead || (this.aboard && this.sit)) return null;
    const b = this.where(tmp),
      x = b.x,
      y = b.y,
      z = b.z;
    let best = null;
    for (const [h, r, head] of [
      [1.68, 0.17, true],
      [1.3, 0.27, false],
      [0.95, 0.24, false],
      [0.45, 0.22, false],
    ]) {
      const dx = x - o.x,
        dy = y + h - o.y,
        dz = z - o.z,
        t = dx * d.x + dy * d.y + dz * d.z,
        q = dx * dx + dy * dy + dz * dz - t * t,
        R = r + 0.1 * Math.min(1, t / 40);
      if (t > 0 && q < R * R && (!best || head || t < best.t)) {
        best = { t, head };
        if (head) break;
      }
    }
    return best;
  }
  damage(n) {
    this.hp -= n;
    this.wait = Math.max(this.wait, 0.35);
    if (this.hp > 0) return false;
    this.kill();
    return true;
  }
  kill() {
    if (this.aboard) {
      const q = this.root.getWorldPosition(new V());
      this.scene.add(this.root);
      this.p.copy(q);
      this.aboard = false;
    }
    this.dead = 0.001;
    this.h.gun.flash.visible = false;
  }
}

export function createPoachers(scene) {
  const gang = SEATS.map((_, i) => new Poacher(i, scene)),
    truck = buildTruck({ color: '#2c3524', dirt: 1 }),
    car = { p: truck.root.position, yaw: 0, v: 0, y: 0, pitch: 0, roll: 0, spin: 0, steer: 0 };
  truck.root.visible = false;
  scene.add(truck.root);
  const tracers = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 1),
      new THREE.MeshBasicMaterial({
        color: '#ffd9a0',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    m.visible = false;
    m.userData.t = 0;
    scene.add(m);
    return m;
  });
  const raid = {
    state: 'none',
    gang,
    car,
    truck,
    count: 0,
    get active() {
      return raid.state !== 'none';
    },
    get alive() {
      return gang.filter((g) => g.on && !g.dead);
    },
    reset() {
      raid.state = 'none';
      raid.count = 0;
      clear();
    },
    /** Sends a truckload of gunmen in from out of sight, on the player's side of the river. */
    start(P) {
      clear();
      raid.count++;
      const bank = Math.sign(P.x - riverX(P.z));
      let best = null;
      for (let i = 0; i < 60; i++) {
        const a = Math.random() * 6.283,
          r = 85 + Math.random() * 30,
          x = P.x + Math.sin(a) * r,
          z = P.z + Math.cos(a) * r;
        if (Math.hypot(x, z) > BOUND - 12) continue;
        let bad = 0;
        for (let k = 0; k <= 10; k++) {
          const qx = lerp(P.x, x, k / 10),
            qz = lerp(P.z, z, k / 10);
          if ((qx - riverX(qz)) * bank < 13) bad++;
        }
        const q = { x, z };
        if (collide(q, 2)) bad++;
        if (!best || bad < best.bad) best = { x, z, a, bad };
        if (!bad) break;
      }
      best ||= { x: P.x * 0.7, z: P.z * 0.7, a: 0 };
      car.p.set(best.x, 0, best.z);
      car.y = ground(best.x, best.z);
      car.yaw = Math.atan2(P.x - best.x, P.z - best.z);
      car.v = 12;
      truck.root.visible = true;
      raid.away = raid.far = raid.stuck = raid.back = raid.time = 0;
      raid.halt = false;
      gang.slice(0, Math.min(SEATS.length, 3 + raid.count)).forEach((g) => g.board(truck));
      raid.state = 'drive';
    },
    hit(o, d) {
      let best = null;
      for (const g of gang) {
        const h = g.hit(o, d);
        if (h && (!best || h.t < best.t)) best = { ...h, g };
      }
      return best;
    },
    update(dt, g) {
      for (const t of tracers) if (t.visible && (t.userData.t -= dt) < 0) t.visible = false;
      if (truck.root.visible) poseTruck(dt);
      for (const m of gang) if (m.on) act(m, dt, g);
      if (raid.state === 'none') return;
      const F = g.focus,
        d = Math.hypot(F.x - car.p.x, F.z - car.p.z);
      raid.time += dt;
      if (!raid.alive.length) {
        raid.state = 'none';
        g.raidOver(true);
        return;
      }
      raid.far = d > 170 ? raid.far + dt : 0;
      if (raid.far > 9) {
        raid.state = 'none';
        clear();
        g.raidOver(false);
        return;
      }
      if (raid.state === 'drive') {
        if (
          !raid.halt &&
          (d < (g.driving ? 13 : 33) || (raid.stuck > 3 && d < 95)) &&
          (!g.driving || g.speed < 4)
        )
          raid.halt = true;
        if (raid.halt && g.driving && g.speed > 8) raid.halt = false;
        drive(dt, F, d);
        if (raid.halt && Math.abs(car.v) < 1) {
          car.v = 0;
          raid.halt = false;
          raid.state = 'fight';
          for (const m of raid.alive) m.leave(car);
          sfx.door();
        }
      } else {
        car.v = 0;
        const near = Math.min(...raid.alive.map((m) => Math.hypot(F.x - m.p.x, F.z - m.p.z)));
        // When the hunter gets away, everyone climbs back in and gives chase.
        raid.away = near > 72 ? (raid.away || 0) + dt : 0;
        if (raid.away > 3) {
          raid.away = 0;
          raid.stuck = 0;
          const up = raid.alive;
          for (const m of up) {
            const hp = m.hp;
            m.board(truck);
            m.hp = hp;
          }
          raid.state = 'drive';
        }
      }
    },
  };
  function clear() {
    for (const g of gang) g.hide();
    truck.root.visible = false;
    for (const t of tracers) t.visible = false;
  }
  function drive(dt, F, d) {
    const want = Math.atan2(F.x - car.p.x, F.z - car.p.z);
    let e = turn(0, want - car.yaw, 9);
    if (raid.halt) car.v = Math.max(0, Math.abs(car.v) - 16 * dt) * Math.sign(car.v);
    else if (raid.back > 0) {
      raid.back -= dt;
      car.v = lerp(car.v, -5, dt * 4);
      car.yaw -= clamp(e, -1, 1) * -dt * 0.9 * raid.dir;
    } else {
      car.v = lerp(car.v, Math.abs(e) > 1 ? 7 : d > 60 ? 21 : 15, dt * 1.3);
      car.steer = lerp(car.steer, clamp(e * 2, -1, 1), dt * 6);
      car.yaw += car.steer * dt * 1.25 * clamp(car.v / 6, -1, 1);
    }
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    car.p.x += s * car.v * dt;
    car.p.z += c * car.v * dt;
    let bump = false;
    for (const o of [1.35, -1.35]) {
      const q = { x: car.p.x + s * o, z: car.p.z + c * o },
        x = q.x,
        z = q.z;
      if (collide(q, 1)) {
        car.p.x += q.x - x;
        car.p.z += q.z - z;
        bump = true;
      }
    }
    if (ground(car.p.x + s * 3, car.p.z + c * 3) < WATER - 0.7) {
      bump = true;
      raid.stuck = Math.max(raid.stuck, 3);
    }
    if (bump && raid.back <= 0) {
      raid.stuck++;
      raid.back = 1.1;
      raid.dir = Math.random() < 0.5 ? 1 : -1;
      car.v *= -0.2;
    }
  }
  function poseTruck(dt) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      h = truck.wheels.map((w) => {
        const { x, z } = w.h.position;
        return ground(car.p.x + x * c + z * s, car.p.z - x * s + z * c);
      }),
      k = Math.min(1, dt * 12);
    car.y = lerp(car.y, (h[0] + h[1] + h[2] + h[3]) / 4, k);
    car.p.y = car.y;
    car.pitch = lerp(car.pitch, Math.atan2((h[2] + h[3] - h[0] - h[1]) / 2, 2.9), k);
    car.roll = lerp(car.roll, Math.atan2((h[0] + h[2] - h[1] - h[3]) / 2, 1.6), k);
    truck.root.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ');
    car.spin += (car.v * dt) / truck.radius;
    truck.wheels.forEach((w, i) => {
      w.m.rotation.x = car.spin * w.side;
      if (i < 2) w.h.rotation.y = car.steer * 0.45;
    });
  }
  function hasSight(origin, focus, driving) {
    const eye = tmp.copy(origin);
    eye.y += 1.5;
    const dir = to.subVectors(focus, eye);
    dir.y += driving ? 1.1 : 1.2;
    const length = dir.length();
    return obstruction(eye, dir.normalize(), length) > length - 0.25;
  }
  function act(m, dt, g) {
    const h = m.h,
      F = g.focus,
      B = h.body,
      L = h.legs;
    if (m.dead) {
      m.dead += dt;
      const k = Math.min(1, m.dead / 0.5);
      B.rotation.x = -1.5 * k * k;
      B.position.y = 0.14 * k;
      h.arms.rotation.set(0.9 * k, 0.5, 0);
      L[0].knee.rotation.x = 0.5 * k;
      h.solve();
      m.p.y = lerp(m.p.y, ground(m.p.x, m.p.z), Math.min(1, dt * 8));
      if (m.dead > 20) m.p.y -= (m.dead - 20) * 0.3;
      if (m.dead > 24) m.hide();
      return;
    }
    m.where(from);
    const dx = F.x - from.x,
      dz = F.z - from.z,
      d = Math.hypot(dx, dz) || 1,
      face = Math.atan2(dx, dz),
      clear = !g.over && d < 62 && hasSight(from, F, g.driving);
    let mv = 0;
    if (m.aboard) {
      m.yaw = m.sit ? 0 : turn(m.yaw, turn(0, face - car.yaw, 9), dt * 4);
      m.root.rotation.y = m.yaw;
    } else {
      m.blocked = clear ? 0 : m.blocked + dt;
      if ((m.sideT -= dt) < 0) {
        m.sideT = 1.5 + Math.random() * 2.5;
        m.side = Math.random() < 0.5 ? 1 : -1;
        m.hold = Math.random() < 0.45;
      }
      const close = d > m.range + 6 || m.blocked > 0.6 ? 1 : d < m.range - 5 ? -0.7 : 0,
        across = m.hold && !m.blocked ? 0 : 0.6,
        a = face,
        X = Math.sin(a) * close + Math.cos(a) * m.side * across,
        Z = Math.cos(a) * close - Math.sin(a) * m.side * across,
        len = Math.hypot(X, Z);
      mv = g.over || m.burst > 0 ? 0 : len < 0.1 ? 0 : close > 0 ? 4.6 : 2.4;
      m.speed = lerp(m.speed, mv, Math.min(1, dt * 7));
      m.yaw = turn(m.yaw, m.speed > 3.6 && len ? Math.atan2(X, Z) : face, dt * 7);
      if (m.speed > 0.05 && len > 0.1) {
        const nx = m.p.x + (X / len) * m.speed * dt,
          nz = m.p.z + (Z / len) * m.speed * dt;
        if (ground(nx, nz) > WATER - 0.8) {
          m.p.x = nx;
          m.p.z = nz;
        } else m.side *= -1;
        collide(m.p, 0.35);
      }
      for (const o of gang)
        if (o !== m && o.on && !o.dead && !o.aboard) {
          const ox = m.p.x - o.p.x,
            oz = m.p.z - o.p.z,
            q = Math.hypot(ox, oz);
          if (q < 1.3 && q > 0.01) {
            m.p.x += (ox / q) * dt * 2;
            m.p.z += (oz / q) * dt * 2;
          }
        }
      m.p.y = lerp(m.p.y, ground(m.p.x, m.p.z), Math.min(1, dt * 14));
      m.root.rotation.set(0, m.yaw, 0);
    }
    const canSee = clear && d < 62 && !g.over && !(m.aboard && m.sit),
      ready = canSee && m.speed < 3.6,
      ty = (g.driving ? 1.2 : 1.25) + F.y - (from.y + 1.5),
      pitch = -Math.atan2(ty, d);
    m.wait -= dt;
    if (ready && m.wait < 0) {
      if (m.burst <= 0) m.burst = 3 + ((Math.random() * 3) | 0);
      fire(m, d, g);
      m.burst--;
      m.wait = m.burst > 0 ? 0.13 : 1.3 + Math.random() * 1.5;
    } else if (!ready) m.burst = 0;
    h.gun.flash.visible = m.flash > 0;
    m.flash = (m.flash || 0) - dt;
    if (h.gun.flash.visible) h.gun.flash.material.rotation = Math.random() * 6;
    const k = Math.min(1, dt * 10),
      A = h.arms.rotation;
    A.x = lerp(A.x, m.sit ? 0.8 : ready ? pitch : 0.55, k);
    A.y = lerp(A.y, ready ? 0.02 : 0.5, k);
    h.gun.visible = !m.sit;
    if (m.sit) {
      for (const l of L) {
        l.hip.rotation.x = -1.45;
        l.knee.rotation.x = 1.3;
      }
    } else {
      m.phase += m.speed * dt * (m.speed > 4 ? 1.9 : 2.5);
      const amp = clamp(m.speed / 5, 0, 1) * 0.85,
        stance = m.speed < 0.3 ? 0.16 : 0;
      L.forEach((l, i) => {
        const q = m.phase + i * Math.PI;
        l.hip.rotation.x = -Math.sin(q) * amp + (i ? stance : -stance * 1.6);
        l.knee.rotation.x = Math.max(0, Math.cos(q)) * amp * 1.3 + stance;
      });
      B.rotation.x = lerp(B.rotation.x, m.speed > 4 ? 0.16 : 0.05, k);
      B.position.y = Math.abs(Math.cos(m.phase)) * 0.05 * amp - (stance ? 0.02 : 0);
    }
    h.solve();
  }
  function fire(m, d, g) {
    m.flash = 0.05;
    m.h.gun.flash.getWorldPosition(from);
    sfx.enemy(d);
    const F = g.focus;
    // Harder to hit when far away, on the move or crossing at speed.
    const chance = clamp(0.62 - d * 0.009 - g.speed * (g.driving ? 0.014 : 0.035), 0.07, 0.6),
      hit = Math.random() < chance;
    to.set(F.x, F.y + (g.driving ? 1.1 : 1.2), F.z);
    if (!hit)
      to.add(
        tmp
          .set(Math.random() - 0.5, Math.random() * 0.6 - 0.1, Math.random() - 0.5)
          .multiplyScalar(2.4 + d * 0.05),
      );
    tmp.subVectors(to, from).multiplyScalar(hit ? 1 : 1.6);
    to.copy(from).add(tmp);
    const t = tracers.find((t) => !t.visible) || tracers[0];
    t.position.copy(from).lerp(to, 0.5);
    t.lookAt(to);
    t.scale.z = from.distanceTo(to);
    t.visible = true;
    t.userData.t = 0.06;
    if (hit) g.shot(5);
    else g.miss(to);
  }
  return raid;
}
