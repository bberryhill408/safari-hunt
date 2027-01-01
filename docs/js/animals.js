import { secondaryMotion } from './wildlife-rig.js';
import * as THREE from '../lib/three.module.min.js';
import { rr } from './geo.js';
import { ground, riverDist, riverX, collide, boom, cover, WATER, BOUND, lerp } from './world.js';
import { SPECIES, HERDS } from './species.js';
import { models, skinned } from './assets.js';
import { sfx } from './audio.js';

const tmp = new THREE.Vector3(),
  jointEnd = new THREE.Vector3(),
  turn = (a, b, m) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + Math.max(-m, Math.min(m, d));
  };
export { turn };

/** How far each grazer lowers its head to feed. */
const GRAZE = {
  zebra: 0.95,
  impala: 1,
  kudu: 0.7,
  wildebeest: 0.45,
  buffalo: 0.1,
  elephant: 0.12,
  rhino: 0.3,
  hippo: 0.3,
  warthog: 0.35,
  ostrich: 1.2,
  cheetah: 0.1,
};
const walkOffsets = [0, 0.5, 0.25, 0.75];
const runOffsets = [0, 0.1, 0.49, 0.59];
// A giraffe is almost four metres long. Its half-width is a poor
// estimate of the space taken by the neck, shoulders and hindquarters.
const giraffeGap = (a, b) => 0.55 * (a.length * a.scale + b.length * b.scale);
class Animal {
  constructor(kind, herd, i, scene) {
    this.kind = kind;
    this.spec = SPECIES[kind];
    this.herd = herd;
    const m = (this.model = models[kind === 'lion' && i > 0 ? 'lioness' : kind]);
    this.scale =
      rr(0.92, 1.08) * (['elephant', 'zebra', 'giraffe'].includes(kind) && i > 2 && i % 3 === 0 ? 0.65 : 1);
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    this.tilt.scale.setScalar(this.scale);
    const { mesh, bones } = skinned(m);
    this.mesh = mesh;
    this.near = true;
    this.tilt.add(mesh);
    this.bones = bones;
    this.head = bones[9];
    this.tail = bones[10];
    this.legs = [1, 2, 3, 4].map((i) => bones[i]);
    this.shins = [5, 6, 7, 8].map((i) => bones[i]);
    this.radius = m.width;
    this.length = m.length;
    this.root.traverse((o) => {
      o.userData.animal = this;
    });
    scene.add(this.root);
    this.temper = rr(0.84, 1.16);
    this.p = this.root.position;
    this.place();
  }
  place() {
    const h = this.herd,
      a = rr(0, 6.28),
      r = Math.sqrt(rr(0, 1)) * h.r;
    this.p.set(h.x + Math.cos(a) * r, 0, h.z + Math.sin(a) * r);
    if (this.kind === 'crocodile') {
      this.p.z = h.z;
      this.p.x = riverX(h.z) + rr(-4, 4);
    }
    collide(this.p, Math.max(0.5, this.radius * this.scale * 0.82));
    if (this.kind === 'giraffe') {
      // Use the original random seed, even for a rejected placement.
      // A golden-angle search keeps the rest of the reserve reproducible.
      for (let i = 1; i <= 24; i++) {
        if (
          !h.list.some(
            (b) =>
              b !== this &&
              !b.dead &&
              Math.hypot(this.p.x - b.p.x, this.p.z - b.p.z) < giraffeGap(this, b) + 1,
          )
        )
          break;
        const angle = a + i * 2.39996323;
        const distance = h.r * Math.sqrt(((r * r) / (h.r * h.r) + i * 0.381966) % 1);
        this.p.set(h.x + Math.cos(angle) * distance, 0, h.z + Math.sin(angle) * distance);
        collide(this.p, 0.5);
      }
    }
    this.root.rotation.y = this.yaw = rr(0, 6.28);
    this.hp = this.spec.hp;
    this.state = 'idle';
    this.t = rr(0, 5);
    this.speed = 0;
    this.phase = rr(0, 6);
    this.graze = 0;
    this.dead = 0;
    this.cool = 0;
    this.lunge = 0;
    this.goal = null;
    this.pitch = 0;
    this.anger = 0;
    this.lost = 0;
    this.tilt.rotation.set(0, 0, 0);
    this.tilt.position.y = 0;
    this.root.visible = true;
    this.y = this.p.y = ground(this.p.x, this.p.z);
    this.avoid = 0;
    this.sense = 0;
    this.gait = 0;
    this.age = 0;
    this.pending = 0;
    this.threat = null;
  }
  detail(near) {
    if (near !== this.near) {
      this.near = near;
      this.mesh.geometry = this.model.geos[near ? 'near' : 'far'];
    }
  }
  // At 35×, promoting every animal within range would also rebuild
  // the entire herd behind the camera. Both players use their own view.
  detailForView(g, d) {
    const along = (this.p.x - g.focus.x) * g.aimX + (this.p.z - g.focus.z) * g.aimZ;
    const looking = g.zoom && along > d * (g.zoom > 8 ? 0.974 : 0.85);
    // A running animal must not pop out of the lens at the ordinary 260 m
    // cull distance while the terrain behind it is still in clear view.
    this.root.visible = this.dead < 25 && (d < 260 || (!!looking && d < g.sightRange));
    const focused = looking && this.root.visible;
    this.mesh.castShadow = d < 45 || !!focused;
    const size = Math.min(1.7, Math.max(1, this.model.height * this.scale * 0.62));
    this.detail(d < (this.near ? 30 : 27) * (focused ? Math.max(2.2, g.zoom * 1.35 * size) : 1));
    return focused;
  }
  set(s, t = 0) {
    this.state = s;
    this.t = t;
  }
  provoke() {
    if (this.spec.dmg) {
      this.anger = 14;
      if (this.state !== 'attack') this.set('attack');
      this.lost = 0;
    }
  }

  update(dt, g) {
    const s = this.spec,
      p = this.p,
      foe = g.focus,
      dx = foe.x - p.x,
      dz = foe.z - p.z,
      d = Math.hypot(dx, dz);
    const inSight = this.detailForView(g, d);
    if (this.dead) {
      this.dead += dt;
      const k = Math.min(1, this.dead / 0.55);
      this.tilt.rotation.z = 1.5 * k * k * this.fall;
      this.tilt.position.y = this.radius * 0.9 * this.scale * k;
      if (this.kind === 'crocodile') {
        this.tilt.rotation.z = 3 * k * this.fall;
        this.tilt.position.y = 0.55 * k;
      }
      if (this.dead > 22) this.tilt.position.y -= (this.dead - 22) * 0.5;
      if (this.dead > 25) this.root.visible = false;
      if (this.dead > 40 && Math.hypot(this.herd.x - foe.x, this.herd.z - foe.z) > 130) this.place();
      return;
    }
    // An idle animal can still be travelling to a grazing spot. Only batch
    // stationary timers, never a moving herd's steps or a turn after waking.
    const elephant = this.kind === 'elephant';
    if (!this.root.visible && this.state === 'idle' && !this.goal && !this.speed) return;
    const resting = this.state === 'idle' && !this.goal && this.speed === 0 && !this.gait && !elephant;
    this.pending += dt;
    if (!inSight && d > 85 && resting && this.pending < (d > 150 ? 0.2 : 0.08)) return;
    const elapsed = this.pending;
    this.pending = 0;
    this.age += elapsed;
    this.avoid -= elapsed;
    if ((this.sense -= elapsed) <= 0) {
      this.sense = 0.32 * this.temper;
      this.clear = d < 3 || (d < 65 && boom(p, dx / d, dz / d, d) > d - 0.6);
    }
    this.cool -= elapsed;
    this.t -= elapsed;
    this.lunge = Math.max(0, this.lunge - elapsed * 3);
    this.anger = Math.max(0, this.anger - elapsed);
    const croc = this.kind === 'crocodile',
      rd = croc ? riverDist(p.x, p.z) : 99,
      onFoot = !g.driving;
    let want = 0,
      dir = this.yaw,
      tr = 3;

    if (this.state === 'attack') {
      const off = croc && (rd > 24 || riverDist(foe.x, foe.z) > 27);
      this.lost = d > 65 || (!this.clear && d > 8) || (g.driving && !s.ram) ? this.lost + dt : 0;
      if (off || this.lost > 4 || g.over || (g.driving && croc)) {
        this.set('return', 2.5);
        this.anger = 0;
      } else {
        // Pack members spread out around the target before closing in.
        const spread =
          d > 7 && this.herd.list.length > 1
            ? Math.sin(this.herd.list.indexOf(this) * 2.4) * Math.min(0.6, d * 0.025)
            : 0;
        dir = Math.atan2(dx, dz) + spread;
        want = s.run;
        tr = 6;
        const reach = s.reach * (this.scale * 0.5 + 0.5) + (g.driving ? 1.3 : 0);
        if (d < reach && this.clear) {
          want = g.driving ? 0 : 1.5;
          if (this.cool <= 0) {
            this.cool = s.ram ? 1.7 : 1.15;
            this.lunge = 1;
            if (onFoot) g.hurt(s.dmg, this);
            else if (s.ram) g.ramTruck(s.ram, this);
          }
        } else if (this.cool > (s.ram ? 0.9 : 0.7)) want *= 0.3;
      }
    } else if (this.state === 'warn') {
      dir = Math.atan2(dx, dz);
      tr = 4;
      if (d > this.range() * 2) this.set('idle', 2);
    } else if (this.state === 'flee') {
      want = s.run;
      tr = 4.5;
      const threat = this.threat || foe;
      dir = Math.atan2(p.x - threat.x, p.z - threat.z) + this.jit;
      if (this.threat && this.t < 0) this.threat = null;
      if (Math.hypot(p.x, p.z) > BOUND - 25) dir = Math.atan2(-p.x, -p.z);
      if (this.t < 0 && d > 60) this.set('idle', 1);
    } else {
      if (!this.goal && this.t < 0) {
        if (Math.random() < 0.55 || this.state === 'return') {
          const h = this.herd,
            a = Math.random() * 6.28,
            r = Math.sqrt(Math.random()) * h.r;
          this.goal = { x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r };
          if (croc) {
            this.goal.z = p.z + (h.z - p.z) * 0.5 + (Math.random() - 0.5) * 24;
            this.goal.x = riverX(this.goal.z) + (Math.random() - 0.5) * 8;
          }
        } else this.t = 2 + Math.random() * 6;
      }
      if (croc && onFoot && d < 40 && riverDist(foe.x, foe.z) < 30 && !g.over) {
        // Drift towards prey standing near the bank.
        const z = foe.z,
          side = Math.sign(foe.x - riverX(z));
        this.goal = { x: riverX(z) + side * 6, z };
      }
      if (this.goal) {
        const gx = this.goal.x - p.x,
          gz = this.goal.z - p.z,
          gd = Math.hypot(gx, gz);
        want = gd > 40 ? s.run * 0.5 : croc && d < 40 ? 2.4 : s.walk;
        dir = Math.atan2(gx, gz);
        if (gd < 1.5) {
          this.goal = null;
          this.t = 2 + Math.random() * 7;
          if (this.state === 'return') this.state = 'idle';
          want = 0;
        }
      }
    }

    // Reactions to the hunter and the truck
    if (this.state !== 'attack' && this.state !== 'flee' && !g.over) {
      const awareness = this.temper * (this.clear ? 1 : 0.48) * (d < 45 ? 1 - cover(p.x, p.z) * 0.22 : 1);
      const r = this.range() * awareness;
      if (s.fear) {
        const noise = g.driving
          ? 0.7 + Math.min(1, g.speed / 12) * 0.9
          : g.crouch
            ? 0.55
            : g.speed > 5
              ? 1.25
              : 1;
        const downwind = (dx * 0.89 + dz * 0.45) / Math.max(d, 1);
        if (d < s.fear * noise * awareness * (1 - 0.18 * downwind)) this.herd.flee();
      } else if (g.explorer) {
        if (d < 8) this.herd.flee(3);
      } else if (onFoot && (this.state !== 'return' || this.t < -1)) {
        if (d < r && (!croc || riverDist(foe.x, foe.z) < 21)) {
          this.herd.attack(g);
        } else if (!croc && d < r * 1.7 && this.state === 'idle' && !s.stalk) {
          this.set('warn');
          this.goal = null;
          g.warn(this);
        }
      } else if (s.ram && g.driving && d < s.charge * 0.55) this.herd.attack(g, this);
    }

    if (this.avoid > 0 && want) dir = this.detour;
    let separateX = 0,
      separateZ = 0;
    for (const o of this.herd.list)
      if (o !== this && !o.dead) {
        const ox = p.x - o.p.x,
          oz = p.z - o.p.z,
          q = ox * ox + oz * oz,
          min =
            this.kind === 'giraffe'
              ? giraffeGap(this, o) + 1.4
              : (this.radius * this.scale + o.radius * o.scale) * 1.25;
        if (q < min * min && q > 0.0001) {
          const l = Math.sqrt(q),
            f = (min - l) * 2.5;
          separateX += (ox / l) * f;
          separateZ += (oz / l) * f;
          if (this.kind === 'giraffe' && want > 0) {
            // Steer past an oncoming neighbour even in a head-on run.
            const closing = -(Math.sin(dir) * ox + Math.cos(dir) * oz) / l;
            const turnAside = (want * Math.max(0, closing) * Math.min(1, min - l)) / l;
            // Cancel the inward component before reaching the hard gap.
            separateX += (ox - oz) * turnAside;
            separateZ += (oz + ox) * turnAside;
          }
        }
      }
    // Avoidance changes the desired heading. Adding separation directly to
    // position could drag a stationary grazer backwards faster than it walks.
    if (separateX || separateZ) {
      const x = Math.sin(dir) * want + separateX,
        z = Math.cos(dir) * want + separateZ;
      dir = Math.atan2(x, z);
      want = Math.min(Math.max(want, s.walk), Math.hypot(x, z));
    }
    if (elephant) tr = want > s.walk ? 2 : 1.5;
    this.yaw = turn(this.yaw, dir, tr * dt * (want > 0 || this.state === 'warn' ? 1 : 0));
    want *= Math.max(0, Math.cos(dir - this.yaw));
    this.speed += Math.max(-14 * dt, Math.min(12 * dt, want - this.speed));
    const prevX = p.x,
      prevZ = p.z,
      fx = Math.sin(this.yaw),
      fz = Math.cos(this.yaw);
    if (this.kind === 'giraffe' && this.speed > 0 && dt > 0) {
      for (const b of this.herd.list) {
        if (b === this || b.dead) continue;
        const x = b.p.x - p.x,
          z = b.p.z - p.z;
        const distance = Math.hypot(x, z),
          gap = giraffeGap(this, b);
        const closing = fx * x + fz * z;
        if (closing <= 0 || distance > gap + this.speed * dt) continue;
        // Shorten a closing step instead of pushing either animal sideways.
        this.speed = Math.min(this.speed, Math.max(0, ((distance - gap) * distance) / (closing * dt)));
      }
    }
    p.x += fx * this.speed * dt;
    p.z += fz * this.speed * dt;
    // Keep bodies from passing through the hunter.
    const gap = this.model.length * 0.36 * this.scale + 0.3;
    if (onFoot && !g.over && d < gap && d > 0.01) {
      p.x -= (dx / d) * (gap - d);
      p.z -= (dz / d) * (gap - d);
    }
    const blocked = collide(p, this.radius * this.scale * 0.82);
    if (blocked) {
      const dx = p.x - prevX,
        dz = p.z - prevZ;
      // A wall can redirect a step almost perpendicular to the animal.
      // Face a clear tangent first instead of skating sideways along it.
      if (this.avoid <= 0 && want > 0.1) {
        const side = dx * fz - dz * fx;
        this.avoid = 0.85;
        this.detour = this.yaw + (Math.abs(side) > 0.0001 ? Math.sign(side) : this.temper > 1 ? 1 : -1) * 1.7;
      }
      if (dx * fx + dz * fz < 0.96 * Math.hypot(dx, dz)) {
        p.x = prevX;
        p.z = prevZ;
      }
    }
    // Animate the ground actually covered, including shortened steps when
    // squeezed against cover. Never cycle the feet while stopped at a rock.
    if (blocked && dt > 0) {
      const distance = Math.hypot(p.x - prevX, p.z - prevZ);
      this.speed = Math.min(s.run, distance / dt);
    }
    if (this.speed < 1e-6) this.speed = 0;

    const L = this.model.length * 0.35,
      sx = fx * L,
      sz = fz * L,
      gy = ground(p.x, p.z),
      swim =
        this.kind === 'hippo'
          ? WATER - 0.95
          : croc
            ? WATER - (d < 40 && this.state !== 'attack' ? 0.4 : 0.3)
            : -99;
    const y = Math.max(gy, swim);
    this.y = this.y === null ? y : lerp(this.y, y, Math.min(1, dt * 10));
    p.y = this.y;
    const slope =
      y > gy + 0.01 ? 0 : Math.atan2(ground(p.x + sx, p.z + sz) - ground(p.x - sx, p.z - sz), 2 * L);
    this.pitch = lerp(this.pitch, slope, Math.min(1, dt * 6));
    this.root.rotation.y = this.yaw;
    this.tilt.rotation.x = -this.pitch - this.lunge * 0.22;
    this.animate(dt, croc);
  }
  range() {
    return this.spec.aggro || this.spec.charge || 0;
  }
  animate(dt, croc) {
    const v = this.speed,
      m = this.model,
      leg = m.joints[1][1] * this.scale,
      T = this.age + this.fallSeed();
    if (this.kind === 'elephant') {
      this.elephantGait(dt, leg, T);
      secondaryMotion(this, T);
      return;
    }
    if (croc) {
      this.phase += dt * v * 2.1;
      const f = this.phase;
      const w = Math.min(1, v * 0.5);
      this.root.rotation.y += Math.sin(f) * 0.07 * w;
      this.tail.rotation.y = Math.sin(f - 1.2) * (0.12 + 0.3 * w) + Math.sin(T * 0.7) * 0.05;
      this.head.rotation.y = -Math.sin(f) * 0.12 * w;
      this.head.rotation.x = this.state === 'attack' ? -0.12 - this.lunge * 0.3 : 0;
      return;
    }
    // Advance a stride by distance, not by the elapsed animation time.
    // During stance a hoof moves back at ground speed. During recovery
    // the lower leg folds and the hoof swings forward to meet the ground.
    const pace = Math.min(1, Math.max(0, (v - this.spec.walk) / (this.spec.run - this.spec.walk)));
    const gallop = pace * pace * (3 - 2 * pace);
    const stride = lerp(1.23, Math.max(3.4, this.spec.run / (3.25 * leg)), gallop);
    const duty = Math.min(lerp(0.61, 0.29, gallop), 1.04 / stride);
    this.phase += (Math.PI * 2 * v * dt) / (stride * leg);
    const f = this.phase;
    this.gait = lerp(this.gait, Math.min(1, v / 0.4), Math.min(1, dt * 13));
    if (this.gait < 0.001) this.gait = 0;
    for (let i = 0; i < (m.biped ? 2 : 4); i++) {
      const rear = i >= 2;
      const offset = m.biped ? i * 0.5 : lerp(walkOffsets[i], runOffsets[i], gallop);
      const phase = (f / (2 * Math.PI) + offset) % 1;
      const swing = Math.max(0, (phase - duty) / (1 - duty));
      const sweep = phase < duty ? 0.5 - phase / duty : swing * swing * (3 - 2 * swing) - 0.5;
      const bend = Math.sin(Math.PI * swing) * (0.53 + 0.54 * gallop);
      // Rest angles describe the *forward* offset of the sculpted leg.
      // A positive X rotation on a hanging leg moves the foot back.
      // Some models were captured mid-stride. Bring splayed legs under
      // the hips at rest while keeping a slight stagger between the feet.
      const stance = m.biped ? 0 : Math.max(0, Math.abs(m.rest[i]) - 0.075) * Math.sign(m.rest[i]);
      this.legs[i].rotation.x = lerp(
        stance,
        m.rest[i] - Math.asin(stride * duty * sweep) - bend * (rear ? 0.46 : 0.34),
        this.gait,
      );
      this.shins[i].rotation.x = bend * this.gait;
    }
    this.tilt.position.y = leg * this.gait * (-0.028 + Math.sin(2 * f) * (0.012 + 0.045 * gallop));
    this.tilt.rotation.x += Math.sin(f + 1.2) * 0.05 * gallop;
    this.tail.rotation.x = gallop * 0.35;
    this.tail.rotation.y = Math.sin(T * 1.7) * 0.25 * (Math.sin(T * 0.37) > 0 ? 1 : 0.2);
    const feeding = v < 0.15 && !this.goal && this.state === 'idle' && !this.spec.aggro;
    const watch = Math.sin(T * 0.65 + 0.63 * Math.sin(T * 0.41)) > 0.65;
    const eat = feeding && (!watch || this.kind === 'baboon') ? 1 : 0;
    this.graze = lerp(this.graze, eat, Math.min(1, dt * 2));
    if (this.kind === 'baboon') {
      // Resting baboons sit upright.
      const k = this.graze;
      this.tilt.rotation.x -= k * 0.7;
      this.tilt.position.y -= k * 0.1;
      this.legs[2].rotation.x = this.legs[3].rotation.x = -k * 0.8 + this.legs[2].rotation.x * (1 - k);
      this.legs[0].rotation.x += k * 0.65;
      this.legs[1].rotation.x += k * 0.65;
      this.head.rotation.x = k * 0.5;
      this.head.rotation.y = k * Math.sin(T * 0.8) * 0.8;
      return;
    }
    this.head.rotation.x =
      this.graze * (GRAZE[this.kind] ?? 0.5) +
      Math.sin(f) * (0.02 + 0.03 * gallop) * Math.min(1, v) +
      Math.sin(T * 1.1) * 0.015 +
      (this.state === 'attack' ? 0.1 - this.lunge * 0.4 : 0);
    const glance = !eat && v < 0.1 ? Math.sin(T * 0.6) * 0.35 : 0;
    this.head.rotation.y = lerp(this.head.rotation.y, glance, 1 - Math.exp(-dt * 7));
    if (feeding && eat) this.head.rotation.x += 0.045 * this.graze * Math.sin(T * 3.7);
    secondaryMotion(this, T);
  }
  // Elephants keep a four-beat gait even at speed. Advance phase by distance
  // and sweep each planted foot backwards at the body's forward speed.
  elephantGait(dt, leg, time) {
    const pace = Math.min(1, this.speed / this.spec.run);
    const stride = lerp(0.8, 2.3, pace);
    const duty = lerp(0.65, 0.4, pace);
    // The skinned foot pads start about 8 cm above the model origin.
    const reach = leg - 0.08 * this.scale;
    this.phase += (Math.PI * 2 * this.speed * dt) / (stride * reach);
    this.gait = lerp(this.gait, Math.min(1, this.speed / 0.4), Math.min(1, dt * 10));
    for (let i = 0; i < 4; i++) {
      const phase = (this.phase / (Math.PI * 2) + (i % 2) * 0.5 + (i >= 2 ? 0.25 : 0)) % 1;
      const swing = Math.max(0, (phase - duty) / (1 - duty));
      const sweep = phase < duty ? 0.5 - phase / duty : swing * swing * (3 - 2 * swing) - 0.5;
      const bend = Math.sin(Math.PI * swing) * (0.4 + pace * 0.2);
      this.legs[i].rotation.x =
        this.model.rest[i] * (0.85 + 0.15 * this.gait) -
        (Math.asin(stride * duty * sweep) + bend * 0.35) * this.gait;
      this.shins[i].rotation.x = bend * this.gait;
    }
    this.tilt.position.y = -leg * (0.025 + Math.cos(2 * this.phase) * 0.009 * this.gait);
    this.tail.rotation.y = Math.sin(time * 1.7) * 0.16;
    this.head.rotation.x = Math.sin(2 * this.phase) * 0.025 * this.gait + Math.sin(time * 1.1) * 0.012;
  }
  fallSeed() {
    return this.scale * 90;
  }

  /** Ray test. Returns { t, head } or null. */
  hit(o, d, pad) {
    if (this.dead || !this.root.visible) return null;
    const [y, z, half, br] = this.model.body,
      S = this.scale,
      sk = this.model.skull,
      nk = this.model.joints[9];
    let best = null;
    const ball = (c, r, head) => {
      const x = c.x - o.x,
        y = c.y - o.y,
        z = c.z - o.z,
        t = x * d.x + y * d.y + z * d.z;
      if (t < 0) return;
      const q = x * x + y * y + z * z - t * t,
        R = r + pad * Math.min(1, t / 40);
      if (q < R * R && (!best || (head && !best.head) || (head === best.head && t < best.t)))
        best = { t: Math.max(0, t - Math.sqrt(Math.max(0, r * r - q))), head };
    };
    this.root.updateMatrixWorld(true);
    for (let i = -2; i <= 2; i++)
      ball(tmp.set(0, y, z + (half * i) / 2).applyMatrix4(this.tilt.matrixWorld), br * 0.95 * S, false);
    if (this.model.joints[1][1] > 0.55)
      for (const q of [half, -half])
        ball(tmp.set(0, y * 0.45, z + q).applyMatrix4(this.tilt.matrixWorld), br * 0.55 * S, false);
    if (this.kind === 'giraffe') {
      // Follow the same articulated bones that are rendered, including
      // when the shot lands during a glance or a zoom transition.
      for (const [from, to] of [
        [9, 12],
        [12, 13],
      ]) {
        jointEnd.setFromMatrixPosition(this.bones[to].matrixWorld);
        for (let i = 1; i <= 5; i++)
          ball(
            tmp.setFromMatrixPosition(this.bones[from].matrixWorld).lerp(jointEnd, i / 5),
            (from === 9 ? 0.24 : 0.17) * S,
            false,
          );
      }
      const poll = this.bones[13].matrixWorld;
      ball(tmp.set(0, 0.072, 0.22).applyMatrix4(poll), 0.193 * S, true);
      ball(tmp.set(0, -0.023, 0.45).applyMatrix4(poll), 0.14 * S, true);
      ball(tmp.set(0, -0.174, 0.64).applyMatrix4(poll), 0.118 * S, true);
      return best;
    }
    ball(
      tmp.set(0, sk[1] - nk[1], sk[2] - nk[2]).applyMatrix4(this.head.matrixWorld),
      this.model.skullR * S,
      true,
    );
    return best;
  }
  damage(n) {
    this.hp -= n;
    if (this.hp > 0) return false;
    this.dead = 0.001;
    this.fall = Math.random() < 0.5 ? 1 : -1;
    return true;
  }
}

class Herd {
  constructor([kind, n, x, z, r], scene) {
    this.kind = kind;
    this.x = x === 'r' ? riverX(z) : x;
    this.z = z;
    this.r = r;
    this.list = [];
    for (let i = 0; i < n; i++) this.list.push(new Animal(kind, this, i, scene));
  }
  flee(t = 7, threat = null) {
    if (this.kind === 'baboon' && this.list.some((a) => !a.dead && a.state !== 'flee')) sfx.call('baboon');
    for (const a of this.list)
      if (!a.dead && a.state !== 'flee') {
        a.threat = threat;
        a.set('flee', t + Math.random() * 3);
        a.jit = (Math.random() - 0.5) * 0.7;
        a.goal = null;
      }
  }
  attack(g, only) {
    let fresh = false;
    // Lions and hyenas attack together; heavy animals charge one at a time.
    for (const a of this.list)
      if (
        !a.dead &&
        a.state !== 'attack' &&
        (this.pack() || a === only || (!only && a === this.nearest(g.focus)))
      ) {
        a.set('attack');
        a.goal = null;
        a.lost = 0;
        fresh = true;
      }
    if (fresh) g.attacked(this.list.find((a) => a.state === 'attack'));
  }
  nearest(p) {
    return this.list
      .filter((a) => !a.dead)
      .sort((a, b) => a.p.distanceToSquared(p) - b.p.distanceToSquared(p))[0];
  }
  pack() {
    return this.kind === 'lion' || this.kind === 'hyena';
  }
}

export function createAnimals(scene) {
  const herds = HERDS.map((h) => new Herd(h, scene)),
    all = herds.flatMap((h) => h.list);
  const predators = all.filter((a) => ['lion', 'hyena', 'leopard'].includes(a.kind));
  const prey = herds.filter((h) => SPECIES[h.kind].fear);
  let watch = 0;
  return {
    herds,
    all,
    update(dt, g) {
      for (const a of all) a.update(dt, g);
      if (!g.over && (watch -= dt) <= 0) {
        watch = 0.75;
        for (const cat of predators) {
          if (cat.dead || !cat.root.visible) continue;
          for (const h of prey) {
            const scout = h.list.find(
              (a) => !a.dead && a.state === 'idle' && a.p.distanceToSquared(cat.p) < 18 * 18,
            );
            if (scout) h.flee(3, cat.p);
          }
        }
      }
    },
    reset() {
      for (const a of all) a.place();
    },
    /** Gunfire scares prey and angers whatever was wounded. */
    noise(p, target, g) {
      for (const h of herds) {
        const near = h.list.some((a) => !a.dead && Math.hypot(a.p.x - p.x, a.p.z - p.z) < 95),
          hitHere = target?.herd === h;
        if (!near && !hitHere) continue;
        if (SPECIES[h.kind].fear) h.flee(9);
        else if (hitHere) {
          if (!target.dead) target.provoke();
          const close = Math.hypot(target.p.x - p.x, target.p.z - p.z) < 80;
          if (close || !target.dead) h.attack(g, target);
        }
      }
    },
  };
}
