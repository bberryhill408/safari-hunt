import { buildHuman, buildTruck } from './actors.js';
import { createMovement } from './movement.js';
import { angleDelta } from './simulation.js';
import { packTruck } from './cargo.js';

const $ = (id) => document.getElementById(id);
const weather = ['clear', 'cloud', 'rain', 'fog'];
const round = (x) => Math.round(x * 100) / 100;
const mix = (a, b, t) => a + (b - a) * t;
const rotate = (a, b, t) => a + angleDelta(b, a) * t;
const code = /^#join=([a-f0-9]{32})$/;
async function send(data, leaving = false) {
  const ctrl = new AbortController(),
    timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch('./api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: ctrl.signal,
      keepalive: leaving,
    });
    if (r.status === 404 || r.status === 501 || r.status === 405)
      throw Error('This server runs solo games only. Open the hosted game to play together.');
    const body = await r.json();
    if (!r.ok) throw Object.assign(Error(body.error || 'Could not connect.'), { closed: r.status === 410 });
    return body;
  } finally {
    clearTimeout(timer);
  }
}

// One persistent rig for the second ranger. Keep the second truck in the scene
// when its driver steps out, and interpolate angles across the north seam.
function partner(scene) {
  const h = buildHuman('hunter', ['magnum', 'rifle'], '#88cfff');
  const truck = buildTruck({ color: '#247685' });
  packTruck(truck.tilt);
  const man = { p: h.root.position, yaw: 0, y: null, speed: 0, vx: 0, vz: 0, duck: 0, shotT: 0, phase: 0 };
  const car = { p: truck.root.position, steer: 0 };
  const state = { driving: false },
    gun = { kind: 'magnum', ammo: 5, wait: 0 },
    cam = { yaw: 0, pitch: 0, kick: 0 };
  const { poseHunter } = createMovement(h, man, state, car, null, cam, gun, {});
  let phase = 0;
  scene.add(h.root, truck.root);
  function hide() {
    h.root.visible = truck.root.visible = false;
  }
  hide();
  function move(p, dt, t) {
    const [x, y, z, yaw, duck, pitch, weapon, driving, cx, cy, cz, heading, tilt, roll] = p;
    const snap = !truck.root.visible || car.p.distanceToSquared({ x: cx, y: cy, z: cz }) > 400;
    const f = snap ? 1 : t;
    const previous = car.p.clone();
    car.p.lerp({ x: cx, y: cy, z: cz }, f);
    truck.root.rotation.set(tilt, rotate(truck.root.rotation.y, heading, f), roll, 'YXZ');
    phase += car.p.distanceTo(previous) / truck.radius;
    for (const w of truck.wheels) w.m.rotation.x = phase;
    truck.root.visible = h.root.visible = true;
    const change = state.driving !== !!driving;
    state.driving = !!driving;
    if (change) {
      (driving ? truck.tilt : scene).add(h.root);
      man.p.set(0.36, -0.02, 0.02);
      h.root.rotation.set(0, 0, 0);
      man.y = null;
    }
    if (!driving) {
      const s = change || snap || Math.hypot(x - man.p.x, z - man.p.z) > 10 ? 1 : t;
      const dx = x - man.p.x,
        dz = z - man.p.z;
      man.vx = s === 1 ? 0 : (dx * s) / dt;
      man.vz = s === 1 ? 0 : (dz * s) / dt;
      man.dir = Math.atan2(man.vx, man.vz);
      man.speed = Math.min(8, Math.hypot(man.vx, man.vz));

      man.p.lerp({ x, y, z }, s);
      man.yaw = cam.yaw = rotate(man.yaw, yaw, s);
      man.duck = duck;
      cam.pitch = pitch;
    }
    gun.kind = weapon === 1 ? 'rifle' : 'magnum';
    gun.aim = weapon === 1;
    gun.optics = weapon === 2;
    h.hold(gun.kind);
    poseHunter(dt, 'play', performance.now() / 1000);
    return driving ? car.p : man.p;
  }
  return { move, hide };
}

export function createDuo({ scene, game, man, car, cam, gun, animals, sky, start, unlock, settings }) {
  const localSizes = animals.all.map((a) => a.scale);
  let rig,
    seat = null,
    other = null,
    timer,
    received = false,
    sequence = 0,
    hits = [],
    lastError = '',
    nextHit = 0;
  const applied = new Set();
  const dialog = $('duoPanel'),
    status = $('team'),
    note = $('roomNote'),
    link = $('inviteLink');
  const invite = () => location.hash.match(code)?.[1];
  const url = (id) => new URL('#join=' + id, location.href).href;
  const seatFields = () => ({ id: seat.id, key: seat.key, host: seat.host });
  function clearInvite() {
    if (invite()) history.replaceState(null, '', location.pathname + location.search);
  }
  async function copy() {
    const value = url(seat.id);
    try {
      await navigator.clipboard.writeText(value);
      if (dialog.open) note.textContent = 'Copied. Send the link to your friend.';
      else status.textContent = 'Invite copied';
    } catch {
      if (dialog.open) {
        link.focus();
        link.select();
      } else window.prompt('Copy this invitation', value);
    }
  }
  function exit() {
    if (!seat) return;
    clearTimeout(timer);
    send({ ...seatFields(), op: 'leave' }, true).catch(() => {});
    if (!seat.host)
      animals.all.forEach((a, i) => {
        a.scale = localSizes[i];
        a.tilt.scale.setScalar(a.scale);
      });
    seat = other = game.partner = null;
    game.online = game.guest = false;
    rig?.hide();
    status.hidden = true;
    sky.setWeather(settings.weather);
    clearInvite();
  }
  function snapshot() {
    const f = {
      serial: ++sequence,
      player: [
        man.p.x,
        man.p.y,
        man.p.z,
        man.yaw,
        man.duck,
        cam.pitch,
        gun.optics ? 2 : gun.kind === 'rifle' ? 1 : 0,
        +game.driving,
        car.p.x,
        car.p.y,
        car.p.z,
        car.yaw,
        car.pitch,
        car.roll,
      ].map(round),
      hits,
    };
    if (seat.host) {
      f.time = [round(sky.hour), weather.indexOf(sky.weather)];
      f.herd = animals.all.map((a) =>
        [
          a.p.x,
          a.p.y,
          a.p.z,
          a.yaw,
          a.speed,
          a.dead || 0,
          a.hp,
          a.tilt.rotation.x,
          a.scale,
          a.tilt.rotation.z,
          a.tilt.position.y,
        ].map(round),
      );
    }
    return f;
  }
  function apply() {
    if (!seat.host || !other) return;
    for (const [id, i, damage] of other.hits) {
      if (applied.has(id)) continue;
      applied.add(id);
      const a = animals.all[i];
      if (a && !a.dead) {
        a.damage(damage);
        animals.noise(a.p, a, game);
      }
    }
  }
  async function sync() {
    let closed = false;
    const current = seat;
    if (!current || !game.online) return;
    try {
      const body = await send({ ...seatFields(), op: 'sync', frame: snapshot() });
      if (seat !== current) return;
      other = body.other;
      apply();
      lastError = '';
    } catch (err) {
      if (seat !== current) return;
      lastError = err.closed ? 'Room closed · Exit to start again' : 'Reconnecting…';
      if (err.closed) {
        other = null;
        closed = true;
      }
    }
    if (seat !== current) return;
    if (!other) {
      rig.hide();
      game.partner = null;
      received = false;
    }
    const info =
      lastError ||
      (other
        ? 'Partner · ' + Math.round(game.focus.distanceTo(game.partner ?? game.focus)) + ' m'
        : seat.host
          ? 'Invite a friend'
          : 'Waiting for host');
    if (status.textContent !== info) status.textContent = info;
    if (!closed) timer = setTimeout(sync, lastError ? 2500 : !other ? 700 : document.hidden ? 1200 : 130);
  }
  function tick(dt) {
    if (!other) return;
    const k = received ? -Math.expm1(-dt * 13) : 1;
    game.partner = rig.move(other.player, dt, k);
    if (!seat.host && other.herd) {
      sky.setHour(other.time[0]);
      sky.setWeather(weather[other.time[1]]);
      for (let i = 0; i < animals.all.length; i++) {
        const a = animals.all[i],
          q = other.herd[i];
        if (!q) continue;
        const [x, y, z, yaw, speed, dead, hp, pitch, size, roll, lift] = q;
        const t = Math.hypot(a.p.x - x, a.p.z - z) > 12 ? 1 : k;
        a.p.x = mix(a.p.x, x, t);
        a.p.y = mix(a.p.y, y, t);
        a.p.z = mix(a.p.z, z, t);
        a.root.rotation.y = a.yaw = rotate(a.yaw, yaw, t);
        const dist = a.p.distanceTo(game.focus);
        a.root.visible = dist < 260 && dead < 25;
        a.hp = hp;
        a.dead = dead;
        if (!a.root.visible) continue;
        a.detail(dist < 30 * Math.max(1, game.zoom));
        a.mesh.castShadow = dist < 45;
        // Local spawns vary in size. Match both silhouette and hit volumes to the host.
        if (size && size !== a.scale) {
          a.scale = size;
          a.tilt.scale.setScalar(size);
        }
        a.tilt.rotation.x = pitch;
        a.tilt.rotation.z = roll ?? (dead ? 1.5 * Math.min(1, dead / 0.55) : 0);
        a.tilt.position.y = lift ?? 0;
        if (!dead) {
          a.speed = speed;
          a.age += dt;
          a.animate(dt, a.kind === 'crocodile');
        }
      }
    }
    received = true;
  }
  function hit(a, damage) {
    if (game.guest) hits = [[++nextHit, animals.all.indexOf(a), Math.round(damage)], ...hits].slice(0, 12);
  }
  function setup(join) {
    $('roomTitle').textContent = join ? 'Join a safari' : 'Safari for two';
    $('roomStart').textContent = join ? 'Join safari' : 'Create room';
    note.textContent = join
      ? 'Your friend invited you to the reserve.'
      : 'Start a shared hunt, then copy your invite link.';
    dialog.showModal();
  }
  $('together').onclick = () => setup(!!invite());
  $('roomClose').onclick = () => dialog.close();
  $('copyInvite').onclick = copy;
  status.onclick = () => {
    if (seat?.host) copy();
  };
  dialog.addEventListener('close', () => {
    if (!game.online) clearInvite();
  });
  $('roomStart').onclick = async () => {
    unlock();
    if (game.online) {
      dialog.close();
      return;
    }
    const id = invite();
    $('roomStart').disabled = true;
    note.textContent = 'Connecting…';
    try {
      const data = await send(id ? { op: 'join', id } : { op: 'open' });
      if (!dialog.open) {
        send({ id: data.id, key: data.key, host: data.host, op: 'leave' }).catch(() => {});
        return;
      }
      seat = data;
      other = data.other ?? null;
      received = false;
      hits = [];
      applied.clear();
      nextHit = crypto.getRandomValues(new Uint32Array(1))[0] % 9000000;
      rig ??= partner(scene);
      game.online = true;
      game.guest = !data.host;
      start();
      status.hidden = false;
      status.textContent = data.host ? 'Invite a friend' : 'Waiting for host';
      status.title = data.host ? 'Copy invite link' : 'Teammate distance';
      if (data.host) {
        link.value = url(data.id);
        $('inviteRow').hidden = false;
        $('roomStart').textContent = 'Enter reserve';
        note.textContent = 'Share this link with one friend. Keep the game open.';
      } else dialog.close();
      sync();
    } catch (e) {
      note.textContent = e.message || 'Could not connect. Try again.';
    } finally {
      $('roomStart').disabled = false;
    }
  };
  dialog.addEventListener('close', () => {
    $('inviteRow').hidden = true;
  });
  addEventListener('pagehide', (e) => {
    if (seat && !e.persisted) send({ ...seatFields(), op: 'leave' }, true).catch(() => {});
  });
  if (invite()) setup(true);
  return { tick, hit, exit };
}
