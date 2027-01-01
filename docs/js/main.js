import { autoQuality } from './quality.js';
import { createFilmLight } from './film-light.js';
import { reflectRiver } from './river.js';
import { createDuo } from './duo.js';
import { createMovement } from './movement.js';
import { createMinimap } from './minimap.js';
import { groundEffects } from './ground-effects.js';
import * as THREE from '../lib/three.module.min.js';
import { buildWorld, loadFlora, ground, riverDist, collide, WATER } from './world.js';
import { SUN, time, reach, loadScenery } from './materials.js';
import { loadAnimals, loadGear, models, progress } from './assets.js';
import { buildOstrich } from './ostrich.js';
import { createAnimals } from './animals.js';
import { SPECIES } from './species.js';
import { buildHuman, buildTruck } from './actors.js';
import { createPoachers } from './poachers.js';
const $ = (id) => document.getElementById(id),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  V = THREE.Vector3;
const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
import { createControls } from './controls.js';
import { opticFocus } from './optics.js';
import { createCamera } from './camera.js';
import { createSight } from './sight.js';
import { createVehicle } from './vehicle.js';
import { createAtmosphere } from './atmosphere.js';
import { createTracks } from './tracking.js';
import { createTrial } from './trial.js';
import { createAtlas } from './atlas.js';
import { createLog, checkpoint, poseSave, loadExpedition } from './expedition.js';
import { fixedClock, interpolator, TICK } from './simulation.js';
import { sfx, mix, unlock, suspend, soundscape } from './audio.js';
import { LANDMARKS } from './terrain.js';

const query = new URLSearchParams(location.search);
const debug = query.has('debug'),
  manual = debug && query.has('manual');
function loadError(message) {
  const btn = $('go');
  btn.textContent = message + ' · Retry';
  btn.disabled = false;
  btn.onclick = () => location.reload();
}
function initRenderer() {
  try {
    return new THREE.WebGLRenderer({
      canvas: $('view'),
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    loadError('WebGL 2 unavailable');
    throw e;
  }
}
const renderer = initRenderer();
let quality = 'medium',
  ratio = 1;

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d9c9ab', 60, 460);
const camera = new THREE.PerspectiveCamera(60, 1, 0.15, 1000);
scene.add(new THREE.HemisphereLight('#c4d8ee', '#94744a', 1.45));
const sun = new THREE.DirectionalLight('#ffd6a0', 3.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
sun.shadow.bias = -0.00032;
sun.shadow.normalBias = 0.037;
scene.add(sun, sun.target);

let loaded = 0;
progress.on = (k) => {
  loaded = Math.max(loaded, Math.min(99, Math.round(k * 100)));
  $('go').textContent = `Loading ${loaded}%`;
};
try {
  const [hair] = await Promise.all([
    loadAnimals([...Object.keys(SPECIES), 'lioness']),
    loadGear(),
    loadScenery(),
    loadFlora(),
  ]);
  models.ostrich = buildOstrich(hair);
} catch (e) {
  progress.on = null;
  console.error(e);
  loadError('Loading failed');
  throw e;
}
const world = buildWorld(scene),
  animals = createAnimals(scene),
  hunter = buildHuman('hunter', ['magnum', 'rifle', 'ar15']),
  truck = buildTruck();
const raid = createPoachers(scene);
scene.add(hunter.root, truck.root);
{
  // Ambient reflections come from the same sky the player sees.
  const pm = new THREE.PMREMGenerator(renderer),
    s = new THREE.Scene(),
    floor = new THREE.Mesh(
      new THREE.CircleGeometry(650, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#8a6a3e' }),
    );
  floor.position.y = -20;
  s.add(world.sky, floor);
  scene.environment = pm.fromScene(s, 0, 1, 900).texture;
  scene.environmentIntensity = 0.55;
  scene.add(world.sky);
  pm.dispose();
}
const man = { p: hunter.root.position, yaw: 0, speed: 0, phase: 0, hp: 100, calm: 0, y: 0 };
const car = { p: truck.root.position, yaw: 0, v: 0, steer: 0, spin: 0, vy: 0, y: 0, pitch: 0, roll: 0 };
const WEAPONS = {
    magnum: { name: '.500 Magnum', mag: 5, wait: 0.52, hurt: 100, head: 245, reload: 1.85, kick: 0.049 },
    rifle: { name: 'Marlin .45-70', mag: 5, wait: 0.85, hurt: 110, head: 300, reload: 1.9, kick: 0.035 },
    ar15: { name: 'AR-15', mag: 30, wait: 0.1, hurt: 36, head: 120, reload: 1.7, kick: 0.011 },
  },
  RAID = 7;
const gun = {
  kind: 'magnum',
  mags: { magnum: 5, rifle: 5, ar15: 30 },
  timers: {},
  get timer() {
    return gun.timers[gun.kind];
  },
  get wait() {
    return gun.timer.wait;
  },
  set wait(v) {
    gun.timer.wait = v;
  },
  get reload() {
    return gun.timer.reload;
  },
  set reload(v) {
    gun.timer.reload = v;
  },
  aim: false,
  fire: false,
  get spec() {
    return WEAPONS[gun.kind];
  },
  get ammo() {
    return gun.mags[gun.kind];
  },
  set ammo(n) {
    gun.mags[gun.kind] = n;
  },
};
let mode = 'menu',
  score = 0,
  kills = 0,
  bag = new Map(),
  best = +store.get('safari-best') || 0,
  clock = 0;

const game = {
  driving: false,
  speed: 0,
  over: true,
  focus: man.p,
  hurt(n, a) {
    if (game.online || game.explorer || mode !== 'play' || clock - bitten < 0.4) return;
    bitten = clock;
    man.hp -= n;
    man.calm = 7;
    cam.shake = 0.5;
    sfx.hurt();
    $('hurt').style.opacity = 1;
    setTimeout(() => ($('hurt').style.opacity = 0), 140);
    if (man.hp <= 0) end(a);
  },
  ramTruck(n, a) {
    if (game.online || game.explorer) return;
    sfx.crash();
    cam.shake = 0.6;
    const dx = car.p.x - a.p.x,
      dz = car.p.z - a.p.z,
      d = Math.hypot(dx, dz) || 1;
    car.p.x += (dx / d) * 0.9;
    car.p.z += (dz / d) * 0.9;
    car.v *= 0.3;
    man.hp = Math.max(5, man.hp - n);
    man.calm = 6;
    say(`${a.spec.name} rammed the truck`, 'bad');
  },
  shot(n) {
    if (game.driving) {
      sfx.crash();
      n *= 0.5;
    }
    game.hurt(n, POACHER);
  },
  miss(p) {
    if (Math.random() < 0.5) {
      p.y = ground(p.x, p.z);
      puff(p, '#c9a46a');
    }
  },
  raidOver(won) {
    if (won) {
      score += 500;
      man.hp = Math.min(100, man.hp + 40);
      say('Poachers defeated +500', 'good');
      sfx.kill();
    } else say('You lost the poachers', 'good');
    equip(gun.aim ? 'rifle' : 'magnum');
    document.body.classList.remove('raid');
    hud();
  },
  warn(a) {
    if (warned > 0) return;
    warned = 6;
    say(`${a.spec.danger} nearby`, 'bad');
    sfx.call(a.kind);
  },
  attacked(a) {
    warned = 5;
    say(a.herd.pack() ? `${a.spec.danger} attacking` : `${a.spec.name} attacking`, 'bad');
    sfx.call(a.kind);
  },
};
const POACHER = { spec: { name: 'Poacher' } };
let nextRaid = RAID;
let warned = 0,
  bitten = -9,
  raidT = 0;
function equip(k) {
  if (gun.kind === k) return;
  gun.kind = k;
  cam.correction = null;
  hunter.hold(k);
  $('swap').textContent = k === 'ar15' ? 'Hunt' : 'AR-15';
  updateLens();
  hud();
}
function startRaid() {
  optics(false);
  raid.start(game.focus);
  gun.mags.ar15 = 30;
  document.body.classList.add('raid');
  $('swap').textContent = 'AR-15';
  say('Poachers! Switch to the AR-15 or drive away', 'bad');
  sfx.horn();
  hud();
}
const tracks = createTracks(scene, animals);
const trial = createTrial(scene, store);
const vehicle = createVehicle(car, truck, scene);
const sky = createAtmosphere(scene, sun, renderer);
const filmLight = createFilmLight(renderer, scene, camera);
const controls = createControls({
  start,
  pause,
  resume,
  quit,
  reload,
  toggleDrive,
  retryRun() {
    if (game.trial) {
      mode = 'menu';
      start(false, true, true);
    }
  },
  mode: () => mode,
  driving: () => game.driving,
  isAiming: () => gun.aim || gun.optics,
  scoped: () => cam.lens === 'rifle',
  dragScope: (x, y) => cam.dragScope(x, y, Math.min(innerWidth, innerHeight)),
  turnScope: (yaw, pitch) => cam.rotate(yaw, pitch),
  scopePower: () => cam.zoom,
  visiblePower: () => cam.visibleZoom,
  magnify(power) {
    cam.setZoom(power);
    updatePower();
  },
  automatic: () => gun.kind === 'ar15' && !gun.optics,
  look: (dx, dy) => cam.look(dx, dy),
  aim(on) {
    if (game.explorer) optics(on);
    else {
      optics(false);
      aim(on);
    }
  },
  shoulder() {
    cam.correction = null;
    cam.shoulder *= -1;
  },
  binoculars() {
    optics(!gun.optics);
  },
  camera() {
    if (game.driving) cam.short = !cam.short;
  },
  zoom(delta) {
    cam.zoomBy(delta);
    updateLens();
  },
  swap(kind) {
    if (raid.active && !game.driving) {
      optics(false);
      const ar = kind ? kind === 'ar15' : gun.kind !== 'ar15';
      equip(ar ? 'ar15' : gun.aim ? 'rifle' : 'magnum');
    }
  },
  hour(h) {
    sky.setHour(h);
  },
  map() {
    if (atlas.active) resume();
    else if (mode === 'play') {
      pause();
      atlas.open(log.places);
    }
  },
  configure,
  recenter() {
    cam.recenter();
  },
  recover() {
    if (game.driving) {
      controls.reset();
      vehicle.recover();
      cam.recenter();
      say('Truck recovered');
    }
  },
});
const { input, settings } = controls;
const cam = createCamera(camera, man, car, gun, game, settings, input);
const atlas = createAtlas(game, car, cam, resume, trial);
const effects = groundEffects(scene, camera, game, animals, raid, car, man, hunter);
const { moveDust, contact } = effects;
const { walk, poseHunter } = createMovement(hunter, man, game, car, raid, cam, gun, input);
const drawMap = createMinimap($('map'), game, car, cam, animals, raid, trial, atlas);
let mapT = 0;
const sight = createSight(camera, animals, raid),
  ray = sight.ray;
// Keep the small hit tolerance from covering a large part of the view at 35×.
const aimAt = (cursor = input.cursor) =>
  sight.aimAt(0.11 * Math.min(1, 8 / cam.visibleZoom), cursor, game.sightRange);
const motion = interpolator(
  [
    truck.root,
    hunter.root,
    hunter.body,
    hunter.arms,
    ...hunter.bones,
    camera,
    raid.truck.root,
    ...raid.gang.map((g) => g.root),
    ...animals.all.map((a) => a.root),
  ],
  animals.all,
);
const rifleScope = () => cam.lens === 'rifle';
const useDisplayedSight = () => rifleScope() || (input.mouseLook && !game.driving);
const activeSight = () => !game.driving && (cam.lens || game.explorer || input.cursor || input.mouseLook);
const shown = { shot: null, point: null, origin: new V(), direction: new V(), time: 0 };
const simulation = fixedClock((dt, ticks) => {
  motion.before(rifleScope());
  step(dt, ticks);
});
const journal = document.createElement('section');
$('list').before(journal);
const album = document.createElement('div');
$('list').after(album);
let log = createLog(),
  saveIn = 5,
  photoPending = null,
  last = 0,
  overT = 0;
let distanceThisTick = 0;

function reset(saved = null) {
  controls.reset();
  game.explorer = !!saved?.explorer;
  game.speed = 0;
  game.crouch = false;
  game.over = true;
  game.zoom = false;
  nextRaid = Number.isSafeInteger(saved?.nextRaid) ? saved.nextRaid : RAID;
  score = saved?.score ?? 0;
  kills = saved?.kills ?? 0;
  bag = new Map(saved?.bag);
  log = createLog(saved);
  atlas.pin = saved?.pin ?? null;
  Object.assign(man, {
    hp: saved?.hp ?? 100,
    calm: 0,
    speed: 0,
    vx: 0,
    vz: 0,
    duck: 0,
    shotT: 0,
    phase: 0,
    running: false,
    effort: 0,
    landing: null,
  });
  raid.reset();
  raid.count = saved?.raidCount ?? 0;
  raidT = saved?.pending ? 3 : 0;
  warned = 0;
  bitten = -9;
  saveIn = 5;
  photoPending = null;
  document.body.classList.remove('raid');
  gun.mags = { magnum: saved?.magnumAmmo ?? 5, rifle: saved?.ammo ?? 5, ar15: 30 };
  for (const k of Object.keys(WEAPONS)) gun.timers[k] = { wait: 0, reload: 0, autoReload: 0 };
  gun.kind = 'magnum';
  gun.aim = false;
  hunter.hold('magnum');
  gun.reload = gun.wait = 0;
  gun.fire = false;

  optics(false);
  aim(false);
  const [x, z, yaw] = saved?.car ?? (game.guest ? [4, 3, -0.5] : [-1, 2, -0.5]);
  car.p.set(x, 0, z);
  car.yaw = yaw;
  vehicle.reset();
  const [mx, mz, myaw] = saved?.man ?? (game.guest ? [1.3, 0.2, -0.5] : [-3.3, 0, -0.5]);
  man.p.set(mx, ground(mx, mz), mz);
  man.yaw = myaw;
  hunter.body.rotation.set(0, 0, 0);
  hunter.body.position.y = 0;
  animals.reset();
  tracks.reset();
  for (const [i, t] of saved?.down ?? []) {
    const a = animals.all[i];
    if (a) {
      a.dead = t;
      a.fall = 1;
    }
  }
  setDriving(!!saved?.driving, true);
  cam.reset();
  shown.shot = null;
  if (game.driving) cam.recenter();
  sky.reset(saved?.hour ?? 7.85);
  trace.visible = false;
  for (const q of puffs) {
    q.t = 0;
    q.m.visible = false;
  }
  effects.reset();
  $('cross').classList.remove('hot');
  $('msg').className = '';
  $('target').textContent = '';
  hud();
  simulation.reset();
  last = 0;
}
function start(continuing = false, explorer = false, racing = false) {
  if (mode !== 'menu') return;
  unlock();
  const saved = continuing ? loadExpedition() : null;
  document.body.className = game.online ? 'play duo' : 'play';
  game.trial = racing;
  trial.reset(racing);
  document.body.classList.toggle('trial', racing);
  reset(saved);
  game.explorer = saved ? !!saved.explorer : !!explorer;
  document.body.classList.toggle('explorer', game.explorer);
  mode = 'play';
  controls.lock();
  game.over = false;
  mapT = 0;
  hud();
  if (racing) {
    setDriving(true, true);
    cam.recenter();
    cam.dist = cam.now = 8.35;
  }
  if (racing) say('Ridge Run  ·  Pass between the gold flags');
  else if (!input.touch && !game.explorer) say(controls.desktopHint(), '', 5000);
  else if (saved) say('Expedition resumed');
  else if (game.explorer) say('No threats · Photograph all 17 species');
  else say('Push the stick to the rim to run · Drag Fire to aim');
  step(TICK);
  motion.before();
  save();
}
function save() {
  if (game.online || game.trial) return true;
  if (mode !== 'play' && mode !== 'pause') return;
  if (score > best) {
    best = score;
    store.set('safari-best', best);
  }
  const ok = checkpoint({
    ...poseSave(man, car, game, raid, gun, animals),
    ...log.save(),
    score,
    kills,
    bag: [...bag],
    nextRaid,
    pin: atlas.pin,
    hour: sky.hour,
    pending: raid.active || raidT > 0,
  });
  if (!ok && !game.storageWarned) {
    say('Storage unavailable · Progress is temporary', 'bad');
    game.storageWarned = true;
  }
  return ok;
}
function showMenu(result) {
  duo.exit();
  atlas.close();
  mode = 'menu';
  document.body.className = 'menu';
  game.over = true;
  game.trial = false;
  trial.reset(false);
  reset();
  $('continue').hidden = !loadExpedition();
  $('go').textContent = $('continue').hidden ? 'Start expedition' : 'New expedition';
  $('sub').textContent = result || (best ? 'Best score · ' + best : '');
  step(TICK);
  motion.before();
}
function quit() {
  if (mode === 'pause') {
    if (!save()) {
      resume();
      say('Could not save · Check browser storage', 'bad');
      return;
    }
    showMenu(
      game.online
        ? 'Left shared safari'
        : game.trial
          ? 'Ridge Run · Best ' + trial.record
          : 'Expedition saved',
    );
  }
}
function end(a) {
  game.cause = a.spec.name;
  mode = 'over';
  game.over = true;
  suspend(true);
  overT = 1.5;
  optics(false);
  aim(false);
  man.hp = 0;
  controls.reset();
  document.exitPointerLock?.();
  checkpoint(null);
  if (score > best) {
    best = score;
    store.set('safari-best', best);
  }
}
function pause() {
  shown.shot = null;
  if (mode !== 'play') return;
  cam.correction = null;
  mode = 'pause';
  controls.reset();
  document.exitPointerLock?.();
  suspend(true);
  save();
  $('shareRoom').hidden = !game.online || game.guest;
  $('quit').textContent = game.online ? 'Leave safari' : game.trial ? 'Exit run' : 'Save & exit';
  journal.textContent = game.trial
    ? trial.status + ' · Personal best ' + trial.record
    : [
        game.explorer ? 'Explorer' : 'Safari',
        score + ' pts',
        log.places.size + '/' + LANDMARKS.length + ' landmarks',
        log.photos.size + ' photographed',
        Math.floor(log.distance) + ' m driven',
        log.record + ' m longest shot',
        formatTime(sky.hour),
        sky.weather,
      ].join('  ·  ');
  journal.style.cssText = 'padding:12px 0;line-height:1.6;color:var(--gold);font-size:14px';
  $('list').innerHTML = Object.entries(SPECIES)
    .map(
      ([k, s]) =>
        `<li class="${bag.has(k) || log.photos.has(k) ? 'got' : ''}"><span>${s.name}${s.dmg && !game.explorer ? ' <em>danger</em>' : ''}</span><b>${log.photos.has(k) ? '◉ ' : ''}${bag.has(k) ? '×' + bag.get(k) : game.explorer ? '' : s.pts + ' pts'}</b></li>`,
    )
    .join('');
  album.replaceChildren();
  for (const key of Object.keys(SPECIES)) {
    const src = store.get('mara.photo.' + key);
    if (!src?.startsWith('data:image/jpeg;base64,')) continue;
    const link = document.createElement('a'),
      img = new Image();
    link.download = key + '.jpg';
    link.href = img.src = src;
    img.alt = SPECIES[key].name;
    img.width = 135;
    img.style = 'margin:4px;border-radius:6px';
    link.append(img);
    album.append(link);
  }
  document.body.classList.add('paused');
}
function resume() {
  if (mode !== 'pause') return;
  atlas.close();
  mode = 'play';
  controls.reset();
  controls.lock();
  unlock();
  last = 0;
  simulation.reset();
  motion.before();
  document.body.classList.remove('paused');
  mapT = 0;
}
function formatTime(h) {
  return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');
}
function optics(on) {
  if (on && game.driving) return;
  if (on) aim(false);
  gun.optics = on;
  updateLens();
  document.body.classList.toggle('binoculars', on);
  hud();
}
function setDriving(on, quiet = false) {
  if (!on && !quiet) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    let exit;
    for (const [side, forward] of [
      [1.95, 0.2],
      [-1.95, 0.2],
      [1.9, -1.7],
      [-1.9, -1.7],
      [0, -3.35],
      [0, 3.35],
    ]) {
      const p = { x: car.p.x + c * side + s * forward, z: car.p.z - s * side + c * forward };
      if (
        collide(p, 0.4) ||
        animals.all.some((a) => !a.dead && Math.hypot(p.x - a.p.x, p.z - a.p.z) < a.radius + 0.45)
      )
        continue;
      p.y = ground(p.x, p.z);
      exit = p;
      if (p.y > WATER - 0.2) break;
    }
    if (!exit) {
      say('Move the truck to clear an exit');
      return;
    }
    man.p.copy(exit);
    man.yaw = car.yaw;
    car.v = 0;
  }
  if (!quiet) {
    controls.reset();
    $('msg').className = '';
    mapT = 0;
  }
  game.driving = on;
  man.running = false;
  man.effort = 0;
  document.body.classList.remove('sprinting');
  aim(false);
  optics(false);
  gun.fire = false;
  man.vx = man.vz = man.speed = man.duck = 0;
  game.focus = on ? car.p : man.p;
  document.body.classList.toggle('driving', on);
  if (on) {
    truck.tilt.add(hunter.root);
    man.p.set(0.36, -0.02, 0.02);
    hunter.root.rotation.set(0, 0, 0);
    cam.idle = 9;
    cam.reverse = false;
    if (input.mouseLook) cam.recenter();
  } else if (hunter.root.parent !== scene) scene.add(hunter.root);
  man.y = null;
  if (!quiet) {
    sfx.door();
    if (on && input.mouseLook) say(controls.desktopHint());
  }
  $('drive').textContent = on ? 'Get out' : 'Drive';
}
const nearCar = () => Math.hypot(man.p.x - car.p.x, man.p.z - car.p.z) < 4.9;
function toggleDrive() {
  if (mode !== 'play' || game.trial) return;
  if (game.driving) {
    if (Math.abs(car.v) < 3 && car.grounded) setDriving(false);
    else say('Slow down to get out');
  } else if (nearCar()) setDriving(true);
}
function photograph() {
  if (gun.wait > 0 || game.driving) return;
  gun.wait = 0.55;
  sfx.shutter();
  const a = aimAt(input.press ?? input.cursor).hit?.a;
  if (!a) {
    say('Aim at a live animal');
    return;
  }
  photoPending = { kind: a.kind, cursor: input.press ?? input.cursor };
  const first = !log.photos.has(a.kind);
  if (first) {
    score += 100;
    log.photos.add(a.kind);
    marker(true);
  }
  say(a.spec.name + (first ? '  ·  New photo +100' : '  ·  Photo updated'), 'good');
  hud();
}
function capturePhoto() {
  if (!photoPending) return;
  const target = document.createElement('canvas');
  target.width = 640;
  target.height = 400;
  const c = target.getContext('2d'),
    src = renderer.domElement;
  const w = Math.min(src.width, src.height * 1.6),
    h = w / 1.6;
  const cursor = photoPending.cursor;
  const x = clamp((((cursor?.x ?? 0) + 1) * src.width) / 2 - w / 2, 0, src.width - w);
  const y = clamp(((1 - (cursor?.y ?? 0)) * src.height) / 2 - h / 2, 0, src.height - h);
  c.drawImage(src, x, y, w, h, 0, 0, 640, 400);
  try {
    localStorage.setItem('mara.photo.' + photoPending.kind, target.toDataURL('image/jpeg', 0.76));
  } catch {
    say('Photo storage full', 'bad');
  }
  photoPending = null;
}

let sayT,
  scopeHinted = false;
function say(t, cls = '', duration = 2800) {
  const m = $('msg');
  m.textContent = t;
  m.className = `on ${cls}`;
  clearTimeout(sayT);
  sayT = setTimeout(() => (m.className = cls), duration);
}
function hud() {
  $('score').textContent = score;
  $('species').textContent = `${new Set([...bag.keys(), ...log.photos]).size}/${Object.keys(SPECIES).length}`;
  $('hp').style.transform = `scaleX(${man.hp / 100})`;
  $('hpbar').classList.toggle('low', man.hp < 35);
  $('ammo').textContent =
    game.explorer || gun.optics
      ? 'Camera · ' + log.photos.size + '/17'
      : gun.reload > 0
        ? 'Reloading'
        : `${gun.spec.name} ${gun.ammo} / ${gun.spec.mag}`;
}
function updatePower(magnification = cam.zoom) {
  const power = cam.lens ? Math.round(magnification * 10) / 10 + '×' : '';
  if ($('power').textContent === power) return;
  $('power').textContent = power;
  if (cam.lens === 'rifle')
    $('reading').style.setProperty('--power', (Math.log(magnification) / Math.log(35)) * 100 + '%');
}
function updateLens() {
  shown.shot = null;
  document.body.classList.toggle('scoped', cam.lens === 'rifle');
  updatePower();
  $('aim').setAttribute('aria-pressed', String(!!cam.lens));
}
function aim(on) {
  gun.aim = on && !game.driving;
  if (gun.kind !== 'ar15') equip(gun.aim ? 'rifle' : 'magnum');
  cam.correction = gun.aim && input.touch && settings.assist ? sight.assist(cam.zoom, cam.now) : null;
  updateLens();
  $('aim').classList.toggle('on', gun.aim);
  document.body.classList.toggle('aiming', gun.aim);
  if (cam.lens === 'rifle' && !scopeHinted && (input.touch || input.mouseLook)) {
    say(
      input.touch
        ? 'Pinch to zoom · Drag and hold to track · Pull farther to turn'
        : 'Spread to zoom in · Pinch to zoom out · Or scroll the wheel',
      'scopeHint',
    );
    scopeHinted = true;
  }
}

// Shooting
const puffs = [];
const puffGeo = new THREE.OctahedronGeometry(0.14);
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ transparent: true }));
  m.visible = false;
  scene.add(m);
  puffs.push({ m, v: new V(), t: 0 });
}
const trace = new THREE.Mesh(
  new THREE.BoxGeometry(0.025, 0.025, 1),
  new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true }),
);
trace.visible = false;
scene.add(trace);
function puff(p, color) {
  let n = 0;
  for (const q of puffs)
    if (q.t <= 0 && n++ < 6) {
      q.t = 0.6;
      q.m.position.copy(p);
      q.m.material.color.set(color);
      q.v.set(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).multiplyScalar(3);
      q.m.visible = true;
    }
}
function reload() {
  if (
    !game.explorer &&
    !gun.optics &&
    mode === 'play' &&
    !game.driving &&
    gun.reload <= 0 &&
    gun.ammo < gun.spec.mag
  ) {
    gun.reload = gun.spec.reload;
    sfx.bolt();
    hud();
  }
}
function shoot() {
  if (mode !== 'play' || game.explorer || gun.optics || gun.wait > 0 || gun.reload > 0 || game.driving)
    return;
  if (!gun.ammo) return reload();
  const W = gun.spec,
    auto = gun.kind === 'ar15';
  gun.ammo--;
  gun.wait = W.wait;
  // Use the exact ray and pose from the last displayed frame, unless
  // the mouse moved again between the frame and the press.
  const target = shown.shot?.hit;
  const point = input.press ?? input.cursor;
  const samePoint = point?.x === shown.point?.x && point?.y === shown.point?.y;
  const presented =
    useDisplayedSight() &&
    samePoint &&
    input.tap &&
    shown.shot &&
    clock - shown.time < 0.1 &&
    !target?.a?.dead &&
    !target?.foe?.dead;
  if (presented) {
    ray.o.copy(shown.origin);
    ray.d.copy(shown.direction);
  }
  const { hit, far } = presented ? shown.shot : aimAt(point);
  shown.shot = null;
  man.yaw = input.cursor ? Math.atan2(ray.d.x, ray.d.z) : cam.yaw;
  man.shotT = 1.2;
  if (auto) sfx.ar();
  else if (gun.kind === 'magnum') sfx.magnum();
  else sfx.shot();
  const flash = hunter.gun.flash;
  flash.visible = cam.lens !== 'rifle';
  flash.material.rotation = Math.random() * 6;
  setTimeout(() => (flash.visible = false), 45);
  const end = ray.o.clone().addScaledVector(ray.d, hit ? hit.t : far),
    from = hunter.gun.flash.getWorldPosition(new V());
  trace.position.copy(from).lerp(end, 0.5);
  trace.lookAt(end);
  trace.scale.z = from.distanceTo(end);
  trace.visible = cam.lens !== 'rifle';
  trace.userData.t = 0.09;
  cam.correction = null;
  const stability = gun.aim ? (1 - man.duck * 0.35) / cam.zoom : 1;
  cam.kick = Math.min(0.05, cam.kick + W.kick * stability);
  cam.shake = Math.max(cam.shake, (auto ? 0.05 : 0.12) * stability);
  if (hit?.foe) {
    puff(end, '#7a1f16');
    sfx.hit();
    const dead = hit.foe.damage(hit.head ? W.head : W.hurt);
    marker(dead);
    if (dead) {
      const pts = hit.head ? 200 : 150;
      score += pts;
      const n = raid.alive.length;
      if (n) say(`Poacher down +${pts}. ${n} left`, 'good');
    }
    if (gun.ammo % 6 === 0) animals.noise(man.p, null, game);
  } else if (hit) {
    const a = hit.a,
      d = hit.t;
    puff(end, '#a5382a');
    sfx.hit();
    const damage = hit.head ? W.head : W.hurt;
    const dead = a.damage(damage);
    duo.hit(a, damage);
    marker(dead, hit.head);
    if (dead) {
      const s = a.spec,
        pts = Math.round(s.pts * (hit.head ? 1.5 : 1) + (d > 60 ? d * 0.5 : 0)),
        first = !bag.has(a.kind);
      score += pts;
      kills++;
      log.shot(d);
      if (!game.online && kills >= nextRaid) {
        raidT = 3;
        nextRaid = kills + 6 + Math.floor(Math.random() * 4);
      }
      bag.set(a.kind, (bag.get(a.kind) || 0) + 1);
      sfx.kill();
      say(`${s.name} +${pts}${hit.head ? ', headshot' : ''}${first ? ', new species' : ''}`, 'good');
      if (first && bag.size === Object.keys(SPECIES).length)
        setTimeout(() => say('You bagged every species in the safari', 'good'), 2900);
    }
    animals.noise(man.p, a, game);
  } else {
    if (!auto || Math.random() < 0.5) puff(end, riverDist(end.x, end.z) < 9 ? '#bfe0e0' : '#c9a46a');
    if (!auto || gun.ammo % 6 === 0) animals.noise(man.p, null, game);
  }
  if (!gun.ammo) gun.timer.autoReload = 0.7;
  hud();
}
function marker(dead) {
  const m = $('marker');
  const pos = input.press ?? input.cursor;
  m.style.left = pos ? (pos.x + 1) * 50 + '%' : '';
  m.style.top = pos ? (1 - pos.y) * 50 + '%' : '';
  m.className = '';
  void m.offsetWidth;
  m.className = dead ? 'on dead' : 'on';
}

function drive(dt, thr, st) {
  vehicle.drive(dt, thr, st, input.handbrake);
  const s = Math.sin(car.yaw),
    c = Math.cos(car.yaw),
    sp = Math.abs(car.v);
  if (car.impact > 4) {
    sfx.crash();
    cam.shake = car.impact * 0.025;
  }
  for (const a of animals.all)
    if (!a.dead) {
      const dx = a.p.x - car.p.x,
        dz = a.p.z - car.p.z;
      if (Math.abs(dx) + Math.abs(dz) > 9) continue;
      const f = dx * s + dz * c,
        r = dx * c - dz * s,
        R = a.radius * a.scale,
        over = Math.min(2.2 + R - Math.abs(f), 1 + R - Math.abs(r));
      if (over <= 0) continue;
      if (a.spec.hp > 200) {
        car.p.x -= dx * 0.12;
        car.p.z -= dz * 0.12;
        if (sp > 4) {
          sfx.crash();
          cam.shake = 0.4;
          if (!game.explorer && a.spec.ram) a.provoke();
        }
        car.v *= 0.3;
      } else {
        const k = Math.sign(r) || 1;
        a.p.x += c * k * over;
        a.p.z -= s * k * over;
        if (!game.online && !game.explorer && sp > 7) {
          sfx.hit();
          if (a.damage(sp * 9)) say(`You ran over a ${a.spec.name.toLowerCase()}. No points`, 'bad');
          car.v *= 0.8;
        }
      }
    }
}
function clashRaid() {
  const s = Math.sin(car.yaw),
    c = Math.cos(car.yaw),
    sp = Math.abs(car.v);
  for (const g of raid.gang)
    if (g.on && !g.dead && !g.aboard) {
      const dx = g.p.x - car.p.x,
        dz = g.p.z - car.p.z,
        f = dx * s + dz * c,
        r = dx * c - dz * s,
        o = 1.25 - Math.abs(r);
      if (Math.abs(f) < 2.7 && o > 0) {
        if (sp > 6) {
          g.kill();
          score += 100;
          sfx.crash();
          say(`Ran over a poacher +100`, 'good');
          hud();
        } else {
          g.p.x += c * (Math.sign(r) || 1) * o;
          g.p.z -= s * (Math.sign(r) || 1) * o;
        }
      }
    }
  if (raid.truck.root.visible) {
    const q = raid.car.p,
      dx = car.p.x - q.x,
      dz = car.p.z - q.z,
      d = Math.hypot(dx, dz) || 1;
    if (d < 3.6) {
      car.p.x += (dx / d) * (3.6 - d);
      car.p.z += (dz / d) * (3.6 - d);
      if (sp > 5) {
        sfx.crash();
        cam.shake = 0.5;
      }
      car.v *= 0.5;
    }
  }
}
const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function heading(yaw = cam.yaw) {
  const bearing = Math.round((((-yaw * 180) / Math.PI) % 360) + 360) % 360;
  return labels[Math.round(bearing / 45) % 8] + ' ' + String(bearing).padStart(3, '0') + '°';
}
function updateHud() {
  $('heading').textContent = heading();
  if (game.driving) {
    $('speed').textContent = Math.round(Math.abs(car.v) * 3.6);
    $('gear').textContent = car.gear;
    $('surface').textContent = car.surface;
  }
  const hideDrive = game.trial || !(game.driving || nearCar());
  if ($('drive').hidden !== hideDrive) $('drive').hidden = hideDrive;
  const pin = atlas.pin;
  if (game.trial) {
    const gate = trial.gate;
    const delta = gate ? Math.atan2(gate.x - car.p.x, gate.z - car.p.z) - cam.yaw : 0;
    const direction = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'][
      ((Math.round((delta * 4) / Math.PI) % 8) + 8) % 8
    ];
    $('objective').textContent = trial.status + (gate ? '  ' + direction : '');
  } else if (pin) {
    const d = Math.hypot(pin.x - game.focus.x, pin.z - game.focus.z);
    if (d < 9) {
      atlas.pin = null;
      say('Waypoint reached', 'good');
    }
    $('objective').textContent = 'Waypoint  ·  ' + Math.round(d) + ' m';
  } else
    $('objective').textContent = raid.active
      ? 'Evade the raid  ·  ' + raid.alive.length + ' left'
      : log.objective(game.explorer, kills);
  $('hp').style.transform = 'scaleX(' + man.hp / 100 + ')';
  $('hpbar').classList.toggle('low', man.hp < 35);
}
function updateSight(h = activeSight() ? aimAt().hit : null) {
  $('cross').classList.toggle('hot', !!h);
  let label = h ? (h.a?.spec.name || 'Poacher') + '  ·  ' + Math.round(h.t) + ' m' : '';
  if (game.crouch && !game.driving && !h && !cam.lens) {
    const track = tracks.nearest(man.p);
    if (track) {
      const dir = labels[((Math.round((-track.yaw * 4) / Math.PI) % 8) + 8) % 8];
      label = track.name + ' prints · ' + dir + ' · ' + Math.floor(clock - track.t) + 's ago';
    }
  }
  if ($('target').textContent !== label) $('target').textContent = label;
}
function updatePlay(dt) {
  controls.update(dt);
  if (mode !== 'play') return;
  gun.fire = input.fire;
  if (game.driving) {
    const x = car.p.x,
      z = car.p.z;
    drive(dt, input.y, input.x);
    clashRaid();
    distanceThisTick = Math.min(0.6, Math.hypot(car.p.x - x, car.p.z - z));
  } else {
    walk(dt, input.x, input.y);
    document.body.classList.toggle('sprinting', man.running);
    distanceThisTick = 0;
  }
  if (game.trial && trial.update(dt, car)) {
    sfx.hit();
    if (trial.result) {
      sfx.kill();
      say('Finished in ' + trial.result + ' · Pause to try again', 'good');
    } else if (trial.split) say(trial.split, 'good');
    else $('msg').className = '';
  }
  const discovery = !game.trial && log.travel(game.focus, distanceThisTick);
  if (discovery) {
    score += 150;
    say(discovery + '  ·  Discovered +150', 'good');
    hud();
  }
  for (const k of Object.keys(WEAPONS)) {
    const t = gun.timers[k];
    if (k === 'rifle' && t.wait > 0.52 && t.wait - dt <= 0.52 && gun.kind === k) sfx.bolt();
    t.wait = Math.max(0, t.wait - dt);
    if (t.autoReload > 0 && (t.autoReload -= dt) <= 0 && !gun.mags[k] && t.reload <= 0) {
      t.reload = WEAPONS[k].reload;
      if (k === gun.kind) hud();
    }
    if (t.reload > 0 && (t.reload -= dt) <= 0) {
      gun.mags[k] = WEAPONS[k].mag;
      if (k === gun.kind) {
        sfx.bolt();
        hud();
      }
    }
  }
  if (raidT > 0 && (raidT -= dt) <= 0 && !game.explorer) {
    if (raid.active) raidT = 3;
    else startRaid();
  }
  if ((man.calm -= dt) < 0 && man.hp < 100) man.hp = Math.min(100, man.hp + 6 * dt);
  game.zoom = cam.lens ? cam.visibleZoom : 0;
  game.sightRange = cam.lens === 'rifle' ? Math.max(260, scene.fog.far) : 260;
  if (game.zoom) {
    const yaw = input.cursor ? (cam.aimYaw ?? cam.yaw) : cam.yaw;
    game.aimX = Math.sin(yaw);
    game.aimZ = Math.cos(yaw);
  }
  game.speed = game.driving ? Math.abs(car.v) : man.speed;
  if ((saveIn -= dt) < 0) {
    saveIn = 5;
    save();
  }
}
function step(dt, ticks = 1) {
  if (mode === 'pause') return;
  clock += dt;
  warned -= dt;
  if (mode === 'play') updatePlay(dt);
  if (mode === 'pause') return;
  if (mode === 'over' && (overT -= dt) <= 0) {
    showMenu('Lost to ' + game.cause + ' · ' + score + ' points · Best ' + best);
    return;
  }
  vehicle.pose(dt, game.driving);
  if (game.driving && mode === 'play' && car.landing > 3) {
    cam.shake = Math.min(0.65, car.landing * 0.06);
    sfx.door();
  }
  if (mode === 'play') raid.update(dt, game);
  if (!game.guest) animals.update(dt, game);
  if (game.online) duo.tick(dt);
  if (mode === 'play' && !game.trial) tracks.update(dt, clock, game.focus, sky.rain);
  cam.move(dt, mode === 'menu', clock, ticks);
  if (manual && input.touch && cam.lens === 'rifle') {
    const label = heading();
    if ($('scopeHeading').textContent !== label) $('scopeHeading').textContent = label;
  }
  if (input.cursor && !game.driving) {
    camera.updateMatrixWorld();
    const direction = cam.cursorRay;
    direction.set(input.cursor.x, input.cursor.y, 0.5).unproject(camera).sub(camera.position).normalize();
    cam.aimYaw = Math.atan2(direction.x, direction.z);
    cam.aimPitch = -Math.asin(direction.y);
  }
  poseHunter(dt, mode, clock);
  if (mode === 'play' && !game.driving && man.landing != null) {
    sfx.step(man.p.y < WATER - 0.45, input.crouch);
    if (man.running && man.p.y > WATER) effects.footfall(man.landing);
  }
  hunter.root.visible =
    mode !== 'menu' &&
    !(input.cursor && cam.lens) &&
    cam.lens !== 'rifle' &&
    !gun.optics &&
    (game.driving || cam.now > 0.96);
  if (mode === 'play') {
    if (!game.driving) {
      if (gun.optics || game.explorer) {
        if (input.tap) photograph();
      } else if (input.tap || gun.fire) shoot();
    }
    input.tap = false;
    input.press = null;
    if ((manual || !useDisplayedSight()) && activeSight()) updateSight();
    if ((mapT -= dt) <= 0) {
      mapT = 0.1;
      drawMap();
      updateHud();
      if (!activeSight()) updateSight();
      soundscape(0.1, game.driving, car, sky, riverDist(game.focus.x, game.focus.z));
    }
  }
  moveDust(dt);

  for (const q of puffs)
    if (q.t > 0) {
      q.t -= dt;
      q.v.y -= 6 * dt;
      q.m.position.addScaledVector(q.v, dt);
      q.m.material.opacity = q.t / 0.6;
      if (q.t <= 0) q.m.visible = false;
    }
  if (trace.visible && (trace.userData.t -= dt) < 0) trace.visible = false;
  sky.update(mode === 'menu' ? 0 : dt, game.focus, quality);
  time.value = clock;
}
const focusOptic = opticFocus();
function draw() {
  const magnification = mode === 'play' && cam.lens ? cam.visibleZoom : 1;
  if (rifleScope()) updatePower(Math.min(35, magnification));
  const focus = focusOptic(camera, animals.all, magnification, input.cursor);
  world.update(game.focus, quality, focus);
  contact();
  const subject = focus || game.focus;
  const extent = focus ? 18 : 42;
  const shadow = sun.shadow.camera;
  if (shadow.right !== extent) {
    shadow.right = shadow.top = extent;
    shadow.left = shadow.bottom = -extent;
    shadow.updateProjectionMatrix();
    sun.shadow.normalBias = focus ? 0.013 : 0.037;
    sun.shadow.bias = focus ? -0.000105 : -0.00032;
  }
  const S = (2 * extent) / sun.shadow.mapSize.x;
  sun.target.position.set(
    Math.round(subject.x / S) * S,
    Math.round(subject.y / S) * S,
    Math.round(subject.z / S) * S,
  );
  sun.position.copy(sun.target.position).addScaledVector(SUN, 95);
  renderer.info.reset();
  reflectRiver(renderer, scene, camera, quality);
  filmLight.draw(focus);
  capturePhoto();
}
let desired = null,
  adaptive,
  lost = false,
  fps = 0,
  samples = 0,
  elapsed = 0,
  cpu = 0;
function resize() {
  const w = innerWidth,
    h = innerHeight;
  if (!w || !h) return;
  const pixels =
    quality === 'ultra' ? 4800000 : quality === 'high' ? 3000000 : quality === 'medium' ? 1800000 : 950000;
  renderer.setPixelRatio(Math.min(ratio, Math.sqrt(pixels / (w * h))));
  renderer.setSize(w, h, false);
  filmLight.resize(quality);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function preset(q, scale) {
  quality = q;
  const [max, res, drawDistance] = {
    low: [1, 768, 0.72],
    medium: [1.75, 1280, 0.92],
    high: [1.75, 1536, 1],
    ultra: [2, 2048, 1],
  }[q];
  reach.value = drawDistance;
  ratio = Math.min(scale ?? max, devicePixelRatio || 1);
  if (sun.shadow.mapSize.x !== res) {
    sun.shadow.mapSize.set(res, res);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  resize();
}
function configure(s) {
  mix(s);
  sky.setWeather(s.weather);
  if (!s.stats) $('stats').textContent = '';
  if (desired === s.quality) return;
  desired = s.quality;
  const mobile = navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches;
  adaptive = desired === 'auto' ? autoQuality(mobile, devicePixelRatio || 1) : null;
  if (adaptive) preset(...adaptive.start);
  else preset(desired);
}
function metrics(raw, work) {
  elapsed += raw;
  samples++;
  cpu += work;
  if (elapsed < 1) return;
  fps = samples / elapsed;
  if (settings.stats) {
    const r = renderer.info.render;
    $('stats').textContent = [
      fps.toFixed(0) + ' fps  ' + (1000 / fps).toFixed(1) + ' ms',
      quality + '  ' + renderer.getPixelRatio().toFixed(2) + 'x',
      r.calls + ' calls  ' + Math.round(r.triangles / 1000) + 'k tris',
      'Sim ' +
        (cpu / samples).toFixed(1) +
        ' ms  ' +
        animals.all.filter((a) => a.root.visible).length +
        ' animals',
      renderer.info.memory.textures + ' textures',
    ].join('\n');
  }
  if (adaptive && clock > 3) {
    const change = adaptive.sample(fps);
    if (change) preset(...change);
  }
  samples = elapsed = cpu = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = last ? (now - last) / 1000 : 0;
  last = now;
  // The menu has its own film. Avoid rendering a second, invisible scene behind it.
  if (mode === 'pause' || mode === 'menu' || document.hidden || lost || raw <= 0) return;
  const t = performance.now(),
    alpha = simulation.advance(raw),
    work = performance.now() - t;
  present(alpha);
  metrics(raw, work);
}
function drawSight() {
  shown.point = input.cursor;
  shown.shot = aimAt();
  shown.origin.copy(ray.o);
  shown.direction.copy(ray.d);
  shown.time = clock;
  if (input.touch) {
    const label = heading(Math.atan2(ray.d.x, ray.d.z));
    if ($('scopeHeading').textContent !== label) $('scopeHeading').textContent = label;
  }
  updateSight(shown.shot.hit);
  draw();
}
function present(alpha) {
  if (mode === 'play' && useDisplayedSight()) motion.render(alpha, drawSight);
  else if (cam.lens) draw();
  else motion.render(alpha, draw);
}
addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
addEventListener('pointerdown', () => {
  if (mode === 'play') unlock();
});
addEventListener('pagehide', () => {
  pause();
  save();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    suspend(true);
  }
});
$('view').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  lost = true;
  pause();
  const warning = document.createElement('button');
  warning.id = 'restore';
  warning.style = 'position:fixed;inset:40% 10%;z-index:999;background:#161e1b;color:white';
  warning.textContent = 'Graphics interrupted · Tap to reload';
  warning.onclick = () => location.reload();
  document.body.append(warning);
});
$('view').addEventListener('webglcontextrestored', () => location.reload());
const duo = createDuo({ scene, game, man, car, cam, gun, animals, sky, start, unlock, settings });
configure(settings);
showMenu();
if (debug)
  window.dbg = {
    trial,
    raid,
    startRaid,
    equip,
    get kills() {
      return kills;
    },
    game,
    man,
    car,
    cam,
    gun,
    hunter,
    input,
    controls,
    settings,
    sky,
    vehicle,
    atlas,
    animals,
    step,
    setDriving,
    shoot,
    start,
    pause,
    resume,
    quit,
    save,
    renderer,
    scene,
    camera,
    aimAt,
    get mode() {
      return mode;
    },
    get score() {
      return score;
    },
    get log() {
      return log;
    },
    render: draw,
    present,
    advance: simulation.advance,
  };
if (!manual) {
  draw();
  requestAnimationFrame(frame);
}
$('go').disabled = false;
