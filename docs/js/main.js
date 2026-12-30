import * as THREE from '../lib/three.module.min.js';
import { buildWorld, loadFlora, ground, riverX, riverDist, collide, boom, cover, THICKETS, WATER, lerp } from './world.js';
import { SUN, time, reach, peek, contactMaterial, loadScenery } from './materials.js';
import { loadAnimals, loadGear, models, progress } from './assets.js';
import { buildOstrich } from './ostrich.js';
import { createAnimals, turn } from './animals.js';
import { SPECIES } from './species.js';
import { buildHuman, buildTruck } from './actors.js';
import { createPoachers } from './poachers.js';
import { sfx, engine, unlock, toggleMute, isMuted, suspend } from './audio.js';

const $ = id => document.getElementById(id), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), V = THREE.Vector3;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(ratio);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#d9c9ab', 60, 460);
const camera = new THREE.PerspectiveCamera(60, 1, .15, 1000);
scene.add(new THREE.HemisphereLight('#c4d8ee', '#94744a', 1.45));
const sun = new THREE.DirectionalLight('#ffd6a0', 3.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);

progress.on = k => { $('go').textContent = `Loading ${Math.round(k * 100)}%`; };
try {
  const [hair] = await Promise.all([loadAnimals([...Object.keys(SPECIES), 'lioness']), loadGear(), loadScenery(), loadFlora()]); models.ostrich = buildOstrich(hair);
} catch (e) { console.error(e); $('go').textContent = 'Loading failed. Tap to retry'; $('go').disabled = false; $('go').onclick = () => location.reload(); throw e; }
const world = buildWorld(scene), animals = createAnimals(scene), hunter = buildHuman('hunter', ['rifle', 'ar15']), truck = buildTruck();
const raid = createPoachers(scene); scene.add(hunter.root, truck.root);
{ // Ambient reflections come from the same sky the player sees.
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), floor = new THREE.Mesh(new THREE.CircleGeometry(650, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8a6a3e' })); floor.position.y = -20;
  s.add(world.sky, floor); scene.environment = pm.fromScene(s, 0, 1, 900).texture; scene.environmentIntensity = .55; scene.add(world.sky); pm.dispose();
}
const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), contactMaterial(), animals.all.length + 9); blobs.frustumCulled = false; scene.add(blobs);
const slot = new THREE.Object3D(), upv = new THREE.Vector3(0, 1, 0), tn = new THREE.Vector3(), spinQ = new THREE.Quaternion();
/** Soft contact shadows under everything that moves. */
function contact() {
  let n = 0; const put = (x, z, yaw, w, l) => { tn.set(ground(x - .7, z) - ground(x + .7, z), 1.4, ground(x, z - .7) - ground(x, z + .7)).normalize(); slot.position.set(x, ground(x, z) + .045, z); slot.quaternion.setFromUnitVectors(upv, tn).multiply(spinQ.setFromAxisAngle(upv, yaw)); slot.scale.set(w, 1, l); slot.updateMatrix(); blobs.setMatrixAt(n++, slot.matrix); };
  for (const a of animals.all) if (a.root.visible && a.p.distanceToSquared(camera.position) < 14400 && !(a.kind === 'crocodile' && a.p.y < WATER)) put(a.p.x, a.p.z, a.yaw, a.radius * 1.3 * a.scale, a.length * .5 * a.scale);
  put(car.p.x, car.p.z, car.yaw, 1.45, 2.7); if (!game.driving) put(man.p.x, man.p.z, 0, .5, .5); if (raid.truck.root.visible) put(raid.car.p.x, raid.car.p.z, raid.car.yaw, 1.4, 2.8); for (const g of raid.gang) if (g.on && !g.aboard) put(g.p.x, g.p.z, 0, .5, .5); blobs.count = n; blobs.instanceMatrix.needsUpdate = true;
}
const dustTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, '#fff'); k.addColorStop(.4, '#fff8'); k.addColorStop(1, '#fff0'); g.fillStyle = k; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const dust = Array.from({ length: 26 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color: '#c99f6b', transparent: true, depthWrite: false, opacity: 0 })); m.visible = false; m.userData = { t: 0, v: new THREE.Vector3() }; scene.add(m); return m; }); let dustT = 0;
function kick(x, z, size, power) { const m = dust.find(d => d.userData.t <= 0); if (!m) return; m.visible = true; m.userData.t = 1; m.userData.size = size; m.userData.power = power; m.position.set(x, ground(x, z) + .2, z); m.userData.v.set(Math.random() - .5, .5 + Math.random() * .5, Math.random() - .5); }
function moveDust(dt) {
  if ((dustT -= dt) < 0) { dustT = .06; const v = Math.abs(car.v); if (game.driving && v > 5 && riverDist(car.p.x, car.p.z) > 13) for (const s of [.8, -.8]) kick(car.p.x - Math.sin(car.yaw) * 1.6 + Math.cos(car.yaw) * s, car.p.z - Math.cos(car.yaw) * 1.6 - Math.sin(car.yaw) * s, 1 + v * .07, Math.min(.42, v * .02)); for (const a of animals.all) if (a.speed > 7 && !a.dead && Math.random() < .18 && a.p.distanceToSquared(camera.position) < 2500) kick(a.p.x, a.p.z, .7, .25); }
  for (const m of dust) if (m.userData.t > 0) { const u = m.userData; u.t -= dt * 1.1; m.position.addScaledVector(u.v, dt); m.scale.setScalar(u.size * (2.2 - u.t * 1.5)); m.material.opacity = Math.max(0, u.t * u.power); if (u.t <= 0) m.visible = false; }
}

const man = { p: hunter.root.position, yaw: 0, speed: 0, phase: 0, hp: 100, calm: 0, y: 0 };
const car = { p: truck.root.position, yaw: 0, v: 0, steer: 0, spin: 0, vy: 0, y: 0, pitch: 0, roll: 0 };
const cam = { yaw: 0, pitch: .1, dist: 4, fov: 60, idle: 9, shake: 0, kick: 0, side: 0 };
const WEAPONS = { rifle: { name: 'Rifle', mag: 5, wait: .85, hurt: 110, head: 300, reload: 1.9, kick: .035, fov: 24 }, ar15: { name: 'AR-15', mag: 30, wait: .1, hurt: 36, head: 120, reload: 1.7, kick: .011, fov: 36 } }, RAID = 7;
const gun = { kind: 'rifle', mags: { rifle: 5, ar15: 30 }, wait: 0, reload: 0, aim: false, fire: false, get spec() { return WEAPONS[gun.kind]; }, get ammo() { return gun.mags[gun.kind]; }, set ammo(n) { gun.mags[gun.kind] = n; } };
const input = { x: 0, y: 0, keys: {} };
let mode = 'menu', score = 0, kills = 0, bag = new Map(), best = +store.get('safari-best') || 0, clock = 0;

const game = {
  driving: false, speed: 0, over: true, focus: man.p,
  hurt(n, a) {
    if (mode !== 'play' || clock - bitten < .4) return; bitten = clock; man.hp -= n; man.calm = 7; cam.shake = .5; sfx.hurt(); $('hurt').style.opacity = 1; setTimeout(() => $('hurt').style.opacity = 0, 140);
    if (man.hp <= 0) end(a);
  },
  ramTruck(n, a) { sfx.crash(); cam.shake = .6; const dx = car.p.x - a.p.x, dz = car.p.z - a.p.z, d = Math.hypot(dx, dz) || 1; car.p.x += dx / d * .9; car.p.z += dz / d * .9; car.v *= .3; man.hp = Math.max(5, man.hp - n); man.calm = 6; say(`${a.spec.name} rammed the truck`, 'bad'); },
  shot(n) { if (game.driving) { sfx.crash(); n *= .5; } game.hurt(n, POACHER); },
  miss(p) { if (Math.random() < .5) { p.y = ground(p.x, p.z); puff(p, '#c9a46a'); } },
  raidOver(won) { if (won) { score += 500; man.hp = Math.min(100, man.hp + 40); say('Poachers defeated +500', 'good'); sfx.kill(); } else say('You lost the poachers', 'good'); setTimeout(() => { if (!raid.active && mode === 'play') equip('rifle'); }, 1500); document.body.classList.remove('raid'); hud(); },
  warn(a) { if (warned > 0) return; warned = 6; say(`${a.spec.danger} nearby`, 'bad'); sfx.call(a.kind); },
  attacked(a) { warned = 5; say(a.herd.pack() ? `${a.spec.danger} attacking` : `${a.spec.name} attacking`, 'bad'); sfx.call(a.kind); }
};
const POACHER = { spec: { name: 'Poacher' } };
let warned = 0, bitten = -9, raidT = 0;
function equip(k) { if (gun.kind === k && hunter.gun.visible) return; gun.kind = k; gun.reload = 0; gun.wait = .35; hunter.hold(k); sfx.bolt(); $('swap').textContent = k === 'rifle' ? 'AR-15' : 'Rifle'; hud(); }
function startRaid() { raid.start(game.focus); equip('ar15'); gun.ammo = 30; document.body.classList.add('raid'); say(game.driving ? 'Poachers! Get out and use your AR-15' : 'Poachers! You have an AR-15. Hold Fire', 'bad'); sfx.horn(); hud(); }

function reset() {
  score = kills = 0; bag = new Map(); man.hp = 100; man.calm = 0; raid.reset(); raidT = 0; document.body.classList.remove('raid'); gun.mags = { rifle: 5, ar15: 30 }; gun.kind = 'rifle'; hunter.hold('rifle'); gun.reload = gun.wait = 0; aim(false);
  car.p.set(2, 0, 2); car.yaw = -.5; car.v = 0; car.y = ground(2, 2); man.p.set(-1.5, 0, -1); man.yaw = cam.yaw = -.5; cam.pitch = .1;
  hunter.body.rotation.set(0, 0, 0); hunter.body.position.y = 0; animals.reset(); setDriving(false, true); hud();
}
function start() { unlock(); reset(); mode = 'play'; game.over = false; document.body.className = 'play'; say('Walk to the truck and tap Drive, or hunt on foot'); }
function end(a) {
  mode = 'over'; game.over = true; aim(false); man.hp = 0; stopInput(); if (score > best) { best = score; store.set('safari-best', best); }
  setTimeout(() => {
    $('title').textContent = `Killed by a ${a.spec.name.toLowerCase()}`; $('sub').textContent = `${score} points, ${kills} ${kills === 1 ? 'animal' : 'animals'}, ${bag.size} of ${Object.keys(SPECIES).length} species. Best score: ${best}.`;
    $('how').hidden = true; $('go').textContent = 'Hunt again'; document.body.className = 'menu';
  }, 1500);
}
let sayT;
function say(t, cls = '') { const m = $('msg'); m.textContent = t; m.className = `on ${cls}`; clearTimeout(sayT); sayT = setTimeout(() => m.className = cls, 2800); }
function hud() {
  $('score').textContent = score; $('species').textContent = `${bag.size}/${Object.keys(SPECIES).length} species`; $('hp').style.transform = `scaleX(${man.hp / 100})`; $('hpbar').classList.toggle('low', man.hp < 35);
  $('ammo').textContent = gun.reload > 0 ? 'Reloading' : `${gun.spec.name} ${gun.ammo} / ${gun.spec.mag}`;
}
function aim(on) { gun.aim = on && !game.driving; $('aim').classList.toggle('on', gun.aim); document.body.classList.toggle('aiming', gun.aim); }

function setDriving(on, quiet) {
  if (!on && !quiet) {
    const s = Math.cos(car.yaw), c = -Math.sin(car.yaw); man.p.set(car.p.x + s * 1.9, 0, car.p.z + c * 1.9); collide(man.p, .35); man.yaw = car.yaw; car.v = 0;
  }
  game.driving = on; aim(false); gun.fire = gun.tap = false; game.focus = on ? car.p : man.p; document.body.classList.toggle('driving', on);
  if (on) { truck.tilt.add(hunter.root); hunter.root.position.set(.36, -.02, .02); hunter.root.rotation.set(0, 0, 0); cam.idle = 9; }
  else if (hunter.root.parent !== scene) { const { x, z } = man.p.x || man.p.z ? man.p : car.p; scene.add(hunter.root); man.p.set(x, ground(x, z), z); }
  man.y = null; if (!quiet) sfx.door(); $('drive').textContent = on ? 'Get out' : 'Drive';
}
const nearCar = () => Math.hypot(man.p.x - car.p.x, man.p.z - car.p.z) < 4.6;
function toggleDrive() { if (mode !== 'play') return; if (game.driving) { if (Math.abs(car.v) < 9) setDriving(false); else say('Slow down to get out'); } else if (nearCar()) setDriving(true); }

// Shooting
const ray = { o: new V(), d: new V() }, tracers = [], puffs = [];
const puffGeo = new THREE.OctahedronGeometry(.14);
for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ transparent: true })); m.visible = false; scene.add(m); puffs.push({ m, v: new V(), t: 0 }); }
const trace = new THREE.Mesh(new THREE.BoxGeometry(.025, .025, 1), new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true })); trace.visible = false; scene.add(trace);
function puff(p, color) { let n = 0; for (const q of puffs) if (q.t <= 0 && n++ < 6) { q.t = .6; q.m.position.copy(p); q.m.material.color.set(color); q.v.set(Math.random() - .5, Math.random() * .8 + .3, Math.random() - .5).multiplyScalar(3); q.m.visible = true; } }
function aimAt() {
  camera.getWorldDirection(ray.d); ray.o.copy(camera.position).addScaledVector(ray.d, cam.dist * .9);
  let far = 260; const p = new V();
  for (let t = 0; t < 260; t += t < 40 ? .5 : 1.5) { p.copy(ray.o).addScaledVector(ray.d, t); if (p.y < ground(p.x, p.z)) { far = t; break; } }
  let hit = null; for (const a of animals.all) { const h = a.hit(ray.o, ray.d, .32); if (h && h.t < far && (!hit || h.t < hit.t)) hit = { ...h, a }; }
  const foe = raid.hit(ray.o, ray.d); if (foe && foe.t < far && (!hit || foe.t < hit.t)) hit = { ...foe, foe: foe.g };
  return { hit, far };
}
function reload() { if (mode === 'play' && !game.driving && gun.reload <= 0 && gun.ammo < gun.spec.mag) { gun.reload = gun.spec.reload; sfx.bolt(); hud(); } }
function shoot() {
  if (gun.wait > 0 || gun.reload > 0 || game.driving) return;
  if (!gun.ammo) return reload();
  const W = gun.spec, auto = gun.kind === 'ar15'; gun.ammo--; gun.wait = W.wait; man.yaw = cam.yaw; man.shotT = 1.2; if (auto) sfx.ar(); else { sfx.shot(); setTimeout(() => sfx.bolt(), 330); } const flash = hunter.gun.flash; flash.visible = true; flash.material.rotation = Math.random() * 6; setTimeout(() => flash.visible = false, 45);
  const { hit, far } = aimAt(), end = ray.o.clone().addScaledVector(ray.d, hit ? hit.t : far), from = hunter.gun.flash.getWorldPosition(new V());
  trace.position.copy(from).lerp(end, .5); trace.lookAt(end); trace.scale.z = from.distanceTo(end); trace.visible = true; trace.userData.t = .09;
  cam.kick = Math.min(.05, cam.kick + W.kick); cam.shake = Math.max(cam.shake, auto ? .05 : .12);
  if (hit?.foe) {
    puff(end, '#7a1f16'); sfx.hit(); const dead = hit.foe.damage(hit.head ? W.head : W.hurt); marker(dead); if (dead) { const pts = hit.head ? 200 : 150; score += pts; const n = raid.alive.length; if (n) say(`Poacher down +${pts}. ${n} left`, 'good'); } if (gun.ammo % 6 === 0) animals.noise(man.p, null, game);
  } else if (hit) {
    const a = hit.a, d = hit.t; puff(end, '#a5382a'); sfx.hit(); const dead = a.damage(hit.head ? W.head : W.hurt); marker(dead, hit.head);
    if (dead) {
      const s = a.spec, pts = Math.round(s.pts * (hit.head ? 1.5 : 1) + (d > 60 ? d * .5 : 0)), first = !bag.has(a.kind); score += pts; kills++; if (kills % RAID === 0) raidT = 2.6; bag.set(a.kind, (bag.get(a.kind) || 0) + 1); sfx.kill();
      say(`${s.name} +${pts}${hit.head ? ', headshot' : ''}${first ? ', new species' : ''}`, 'good');
      if (first && bag.size === Object.keys(SPECIES).length) setTimeout(() => say('You bagged every species in the safari', 'good'), 2900);
    }
    animals.noise(man.p, a, game);
  } else { if (!auto || Math.random() < .5) puff(end, riverDist(end.x, end.z) < 9 ? '#bfe0e0' : '#c9a46a'); if (!auto || gun.ammo % 6 === 0) animals.noise(man.p, null, game); }
  if (!gun.ammo) setTimeout(reload, 700); hud();
}
function marker(dead) { const m = $('marker'); m.className = ''; void m.offsetWidth; m.className = dead ? 'on dead' : 'on'; }

// Input
const live = new Map(), stick = $('stick'), knob = $('knob');
function restStick() { stick.className = ''; stick.style.left = stick.style.top = knob.style.transform = ''; }
function look(dx, dy) { const k = (gun.aim ? .0017 : .0052); cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch + dy * k * .8, -.75, 1); cam.idle = 0; }
function stopInput() { live.clear(); input.x = input.y = 0; gun.fire = gun.tap = false; restStick(); }
$('pad').addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') { if (mode === 'play') { if (document.pointerLockElement) { if (e.button === 2) aim(!gun.aim); else gun.fire = true; } else $('pad').requestPointerLock?.(); } return; }
  const left = e.clientX < innerWidth * .45 && ![...live.values()].some(p => p.stick);
  live.set(e.pointerId, { stick: left, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
  if (left) { stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.className = 'on'; knob.style.transform = ''; }
});
addEventListener('pointermove', e => {
  if (document.pointerLockElement && e.pointerType === 'mouse') return look(e.movementX * .5, e.movementY * .5);
  const p = live.get(e.pointerId); if (!p) return;
  if (p.stick) { const R = 52; let x = e.clientX - p.ox, y = e.clientY - p.oy; const d = Math.hypot(x, y); if (d > R) { x *= R / d; y *= R / d; } input.x = x / R; input.y = -y / R; knob.style.transform = `translate(${x}px,${y}px)`; }
  else { look(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; }
});
const lift = e => { if (e.pointerType === 'mouse') gun.fire = false; const p = live.get(e.pointerId); if (!p) return; live.delete(e.pointerId); if (p.stick) { input.x = input.y = 0; restStick(); } if (p.fire) gun.fire = false; };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
$('fire').addEventListener('pointerdown', e => { e.preventDefault(); gun.fire = gun.tap = true; live.set(e.pointerId, { fire: true, x: e.clientX, y: e.clientY }); });
$('aim').addEventListener('pointerdown', () => aim(!gun.aim)); $('reload').addEventListener('pointerdown', reload); $('drive').addEventListener('pointerdown', toggleDrive); $('swap').addEventListener('pointerdown', () => equip(gun.kind === 'rifle' ? 'ar15' : 'rifle'));
addEventListener('touchend', unlock); addEventListener('pointerdown', unlock);
addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
addEventListener('keydown', e => { if (e.repeat) return; input.keys[e.code] = 1; if (e.code === 'KeyE') toggleDrive(); if (e.code === 'KeyR') reload(); if (e.code === 'KeyF' && raid.active) equip(gun.kind === 'rifle' ? 'ar15' : 'rifle'); if (e.code === 'KeyQ') aim(!gun.aim); if (e.code === 'Space' && mode === 'play') { e.preventDefault(); gun.fire = true; } });
addEventListener('keyup', e => { delete input.keys[e.code]; if (e.code === 'Space') gun.fire = false; });
addEventListener('blur', () => { input.keys = {}; stopInput(); });
$('go').onclick = start;
const muteLabel = () => { document.querySelectorAll('.mute').forEach(b => b.textContent = isMuted() ? 'Sound off' : 'Sound on'); }; muteLabel();
document.querySelectorAll('.mute').forEach(b => b.onclick = () => { toggleMute(); muteLabel(); });
$('log').onclick = () => {
  if (mode !== 'play') return; mode = 'pause'; stopInput(); document.exitPointerLock?.();
  $('list').innerHTML = Object.entries(SPECIES).map(([k, s]) => `<li class="${bag.has(k) ? 'got' : ''}"><span>${s.name}${s.dmg ? ' <em>attacks</em>' : ''}</span><b>${bag.has(k) ? 'x' + bag.get(k) : s.pts + ' pts'}</b></li>`).join(''); document.body.classList.add('paused');
};
$('resume').onclick = () => { mode = 'play'; document.body.classList.remove('paused'); };
document.addEventListener('visibilitychange', () => { suspend(document.hidden); if (document.hidden) { stopInput(); if (mode === 'play') $('log').onclick(); } });
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// Simulation
function drive(dt, thr, st) {
  const wade = car.p.y < WATER - .35, max = wade ? 6 : 23, sp = Math.abs(car.v);
  if (thr > .05) car.v += (car.v < 0 ? 22 : 9.5 * (1 - sp / 27)) * thr * dt; else if (thr < -.05) car.v += (car.v > 0 ? 24 : 7) * thr * dt; else car.v -= Math.sign(car.v) * Math.min(sp, 4 * dt);
  if (car.v > max) car.v = lerp(car.v, max, dt * 4); car.v = Math.max(car.v, -7);
  car.steer = lerp(car.steer, st, Math.min(1, dt * 7)); car.yaw -= car.steer * dt * clamp(car.v / 6, -1, 1) * lerp(1.7, .95, sp / 23);
  car.p.x += Math.sin(car.yaw) * car.v * dt; car.p.z += Math.cos(car.yaw) * car.v * dt;
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  for (const o of [1.35, -1.35]) { const q = { x: car.p.x + s * o, z: car.p.z + c * o }, x = q.x, z = q.z; if (collide(q, 1)) { car.p.x += q.x - x; car.p.z += q.z - z; if (sp > 6) { sfx.crash(); cam.shake = sp * .03; } car.v *= sp > 6 ? .25 : .9; } }
  for (const a of animals.all) if (!a.dead) {
    const dx = a.p.x - car.p.x, dz = a.p.z - car.p.z; if (Math.abs(dx) + Math.abs(dz) > 9) continue;
    const f = dx * s + dz * c, r = dx * c - dz * s, R = a.radius * a.scale, over = Math.min(2.2 + R - Math.abs(f), 1 + R - Math.abs(r)); if (over <= 0) continue;
    if (a.spec.hp > 200) { car.p.x -= dx * .12; car.p.z -= dz * .12; if (sp > 4) { sfx.crash(); cam.shake = .4; if (a.spec.ram) a.provoke(); } car.v *= .3; }
    else { const k = Math.sign(r) || 1; a.p.x += c * k * over; a.p.z -= s * k * over; if (sp > 7) { sfx.hit(); if (a.damage(sp * 9)) say(`You ran over a ${a.spec.name.toLowerCase()}. No points`, 'bad'); car.v *= .8; } }
  }
}
function clashRaid() {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), sp = Math.abs(car.v);
  for (const g of raid.gang) if (g.on && !g.dead && !g.aboard) { const dx = g.p.x - car.p.x, dz = g.p.z - car.p.z, f = dx * s + dz * c, r = dx * c - dz * s, o = 1.25 - Math.abs(r); if (Math.abs(f) < 2.7 && o > 0) { if (sp > 6) { g.kill(); score += 100; sfx.crash(); say(`Ran over a poacher +100`, 'good'); hud(); } else { g.p.x += c * (Math.sign(r) || 1) * o; g.p.z -= s * (Math.sign(r) || 1) * o; } } }
  if (raid.truck.root.visible) { const q = raid.car.p, dx = car.p.x - q.x, dz = car.p.z - q.z, d = Math.hypot(dx, dz) || 1; if (d < 3.6) { car.p.x += dx / d * (3.6 - d); car.p.z += dz / d * (3.6 - d); if (sp > 5) { sfx.crash(); cam.shake = .5; } car.v *= .5; } }
}
function poseTruck(dt) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), h = truck.wheels.map(w => { const { x, z } = w.h.position; return ground(car.p.x + x * c + z * s, car.p.z - x * s + z * c); });
  const y = (h[0] + h[1] + h[2] + h[3]) / 4, k = Math.min(1, dt * 12); car.y = lerp(car.y, y, k); car.p.y = car.y;
  car.pitch = lerp(car.pitch, Math.atan2((h[2] + h[3] - h[0] - h[1]) / 2, 2.75), k); car.roll = lerp(car.roll, Math.atan2((h[0] + h[2] - h[1] - h[3]) / 2, 1.68), k);
  truck.root.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ'); const rough = Math.min(1, Math.abs(car.v) / 15);
  truck.tilt.position.y = Math.sin(clock * 19) * .012 * rough + (game.driving ? Math.sin(clock * 60) * .002 : 0); truck.tilt.rotation.z = -car.steer * car.v * .0028; car.spin += car.v * dt / truck.radius;
  truck.wheels.forEach((w, i) => { w.m.rotation.x = car.spin * w.side; if (i < 2) w.h.rotation.y = -car.steer * .5; });
}
/** Keeps the hunter from walking through a parked truck. */
function blockTruck(car) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), dx = man.p.x - car.p.x, dz = man.p.z - car.p.z, f = dx * s + dz * c, r = dx * c - dz * s, of = 2.6 - Math.abs(f), or = 1.35 - Math.abs(r);
  if (of > 0 && or > 0) { if (or < of) { man.p.x += c * Math.sign(r) * or; man.p.z -= s * Math.sign(r) * or; } else { man.p.x += s * Math.sign(f) * of; man.p.z += c * Math.sign(f) * of; } }
}
function walk(dt, mx, my) {
  const mag = Math.min(1, Math.hypot(mx, my)), a = Math.atan2(-mx, my) + cam.yaw, deep = ground(man.p.x, man.p.z) < WATER - .45, run = mag > .85 && !gun.aim && !deep;
  const want = mag < .12 ? 0 : (deep ? 1.9 : gun.aim ? 1.8 : run ? 7 : 3.4 * mag + .4); man.speed = lerp(man.speed, want, Math.min(1, dt * 9)); man.shotT = Math.max(0, (man.shotT || 0) - dt);
  if (mag >= .12) man.dir = a; const face = gun.aim || gun.fire || man.shotT > 0 ? cam.yaw : mag >= .12 ? a : man.yaw; man.yaw = turn(man.yaw, face, dt * 11);
  if (man.speed > .05) { man.p.x += Math.sin(man.dir ?? 0) * man.speed * dt; man.p.z += Math.cos(man.dir ?? 0) * man.speed * dt; collide(man.p, .35); }
  blockTruck(car);
  if (raid.truck.root.visible) blockTruck(raid.car); game.crouch = man.speed < 2;
}
function poseHunter(dt) {
  const L = hunter.legs, sit = game.driving; hunter.arms.visible = true;
  if (sit) { for (const l of L) { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.3; } hunter.arms.rotation.set(.75, .5, 0); hunter.body.rotation.set(0, 0, 0); hunter.head.rotation.y = -car.steer * .4; hunter.gun.visible = false; hunter.solve(); return; }
  hunter.gun.visible = true;
  const gy = ground(man.p.x, man.p.z); man.y = man.y === null ? gy : lerp(man.y, gy, Math.min(1, dt * 14)); man.p.y = man.y; hunter.root.rotation.set(0, man.yaw, 0);
  if (mode === 'over') { hunter.body.rotation.x = lerp(hunter.body.rotation.x, -1.5, Math.min(1, dt * 6)); hunter.body.position.y = lerp(hunter.body.position.y, .15, dt * 6); return; }
  const run = man.speed > 4.5; man.phase += man.speed * dt * (run ? 1.75 : 2.5); const amp = clamp(man.speed / 5, 0, 1) * .85, f = man.phase, dirSign = Math.cos((man.dir ?? 0) - man.yaw) < -.3 ? -1 : 1;
  L.forEach((l, i) => { const q = f + i * Math.PI; l.hip.rotation.x = -Math.sin(q) * amp * dirSign; l.knee.rotation.x = Math.max(0, Math.cos(q)) * amp * 1.3; });
  hunter.body.position.y = Math.abs(Math.cos(f)) * .05 * amp; hunter.body.rotation.x = lerp(hunter.body.rotation.x, run ? .16 : 0, dt * 8);
  const up = gun.aim || gun.fire || man.shotT > 0, k = Math.min(1, dt * 14), A = hunter.arms.rotation; A.x = lerp(A.x, up ? cam.pitch - (gun.aim ? .03 : .06) - cam.kick * 2 : .62 + Math.sin(f * 2) * .05 * amp, k); A.y = lerp(A.y, up ? .02 : .55, k);
  hunter.head.rotation.x = lerp(hunter.head.rotation.x, up ? cam.pitch * .6 : 0, k); hunter.head.rotation.y = up ? 0 : clamp(turn(0, cam.yaw - man.yaw, 9), -.7, .7); hunter.solve();
}
const eye = new V(), at = new V(), fwd = new V();
function moveCamera(dt) {
  cam.idle += dt; cam.kick *= Math.exp(-dt * 7); cam.shake *= Math.exp(-dt * 7); const D = game.driving, k = Math.min(1, dt * 9), tall = camera.aspect < 1;
  if (mode === 'menu') { const a = clock * .06 + 2.4; eye.set(car.p.x + Math.sin(a) * 9, car.p.y + 2.6, car.p.z + Math.cos(a) * 9); at.set(car.p.x, car.p.y + 1.5, car.p.z); camera.position.copy(eye); camera.lookAt(at); return; }
  if (D && cam.idle > 1.2) { cam.yaw = turn(cam.yaw, car.yaw + (car.v < -1 ? 0 : 0), dt * 2.4 * Math.min(1, Math.abs(car.v) / 4 + .25)); cam.pitch = lerp(cam.pitch, .2, dt * 1.5); }
  cam.dist = lerp(cam.dist, D ? 8.6 + Math.abs(car.v) * .06 : gun.aim ? 1.7 : 4, k); cam.side = lerp(cam.side, D ? 0 : gun.aim ? .55 : .75, k); cam.fov = lerp(cam.fov, (D ? 62 + Math.abs(car.v) * .35 : gun.aim ? gun.spec.fov : 60) * (tall ? 1.2 : 1), k);
  const P = D ? car.p : man.p, p = cam.pitch - cam.kick; fwd.set(Math.sin(cam.yaw) * Math.cos(p), -Math.sin(p), Math.cos(cam.yaw) * Math.cos(p));
  at.set(P.x - Math.cos(cam.yaw) * cam.side, P.y + (D ? 2.3 : 1.62), P.z + Math.sin(cam.yaw) * cam.side);
  let d = cam.dist; const flat = Math.hypot(fwd.x, fwd.z) || 1; d = boom(at, -fwd.x / flat, -fwd.z / flat, d * flat) / flat; cam.now = Math.min(d, lerp(cam.now ?? d, d, Math.min(1, dt * 4))); d = cam.now; for (let i = 0; i < 8; i++) { eye.copy(at).addScaledVector(fwd, -d); if (eye.y > ground(eye.x, eye.z) + .35) break; d *= .82; }
  eye.y = Math.max(eye.y, ground(eye.x, eye.z) + .3); const q = cam.shake * .12; eye.x += (Math.random() - .5) * q; eye.y += (Math.random() - .5) * q;
  peek.value = d * 1.05 + .2; camera.position.copy(eye); camera.lookAt(at.copy(eye).add(fwd)); if (Math.abs(camera.fov - cam.fov) > .02) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}

const mc = $('map'), mg = mc.getContext('2d'); let mapT = 0;
function drawMap() {
  const S = 220, R = 130, P = game.focus, k = S / 2 / R, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), to = (x, z) => { x -= P.x; z -= P.z; return [S / 2 - (x * c - z * s) * k, S / 2 - (x * s + z * c) * k]; };
  mg.clearRect(0, 0, S, S); mg.save(); mg.beginPath(); mg.arc(S / 2, S / 2, S / 2, 0, 7); mg.clip(); mg.fillStyle = '#3a3420cc'; mg.fillRect(0, 0, S, S);
  mg.fillStyle = '#55702fcc'; for (const t of THICKETS) { mg.beginPath(); mg.arc(...to(t.x, t.z), t.r * k, 0, 7); mg.fill(); }
  mg.strokeStyle = '#5fb0b8'; mg.lineWidth = 20 * k; mg.beginPath(); for (let z = P.z - 190; z < P.z + 190; z += 8) mg.lineTo(...to(riverX(z), z)); mg.stroke();
  for (const a of animals.all) { if (a.dead && a.dead > 22) continue; const [x, y] = to(a.p.x, a.p.z); if (Math.hypot(x - S / 2, y - S / 2) > S / 2 || ((a.kind === 'crocodile' || (a.kind === 'leopard' && cover(a.p.x, a.p.z) > .2)) && a.state !== 'attack' && !a.dead)) continue; mg.fillStyle = a.dead ? '#8d8671' : a.spec.dmg ? '#ff6a4d' : '#f3dfa2'; mg.beginPath(); mg.arc(x, y, a.state === 'attack' ? 6 : 4, 0, 7); mg.fill(); }
  for (const g of raid.alive) { const q = g.where(at); let [x, y] = to(q.x, q.z); const dx = x - S / 2, dy = y - S / 2, d = Math.hypot(dx, dy), m = S / 2 - 9; if (d > m) { x = S / 2 + dx / d * m; y = S / 2 + dy / d * m; } mg.fillStyle = '#fff'; mg.beginPath(); mg.arc(x, y, 8, 0, 7); mg.fill(); mg.fillStyle = '#d3260c'; mg.beginPath(); mg.arc(x, y, 6, 0, 7); mg.fill(); }
  if (!game.driving) { let [x, y] = to(car.p.x, car.p.z); const dx = x - S / 2, dy = y - S / 2, d = Math.hypot(dx, dy), m = S / 2 - 12; if (d > m) { x = S / 2 + dx / d * m; y = S / 2 + dy / d * m; } mg.fillStyle = '#9fd36a'; mg.fillRect(x - 7, y - 7, 14, 14); }
  mg.restore(); mg.fillStyle = '#fff'; mg.beginPath(); mg.moveTo(S / 2, S / 2 - 11); mg.lineTo(S / 2 + 8, S / 2 + 8); mg.lineTo(S / 2 - 8, S / 2 + 8); mg.fill();
}

function step(dt) {
  clock += dt; warned -= dt; const K = input.keys; let x = input.x, y = input.y;
  if (K.KeyA || K.ArrowLeft) x = -1; if (K.KeyD || K.ArrowRight) x = 1; if (K.KeyW || K.ArrowUp) y = 1; if (K.KeyS || K.ArrowDown) y = -1; if (K.ShiftLeft && !game.driving) { x *= .6; y *= .6; }
  if (mode === 'play') {
    if (game.driving) drive(dt, Math.abs(y) < .15 ? 0 : y, Math.abs(x) < .1 ? 0 : x), clashRaid(); else { walk(dt, x, y); if (car.v) car.v = 0; }
    gun.wait -= dt; if (gun.reload > 0 && (gun.reload -= dt) <= 0) { gun.ammo = gun.spec.mag; sfx.bolt(); hud(); } if (raidT > 0 && (raidT -= dt) <= 0) { if (raid.active) raidT = 3; else startRaid(); } if (gun.fire || gun.tap) shoot(); gun.tap = false;
    if ((man.calm -= dt) < 0 && man.hp < 100) man.hp = Math.min(100, man.hp + 6 * dt);
    $('hp').style.transform = `scaleX(${man.hp / 100})`; $('hpbar').classList.toggle('low', man.hp < 35);
    $('drive').hidden = !(game.driving || nearCar()); game.zoom = gun.aim; game.speed = game.driving ? Math.abs(car.v) : man.speed;
  }
  if (mode !== 'menu') raid.update(dt, game); animals.update(dt, game); poseTruck(dt); poseHunter(dt); moveCamera(dt); world.update(game.focus); time.value = clock; contact(); moveDust(dt);
  if (mode === 'play' && !game.driving) $('cross').classList.toggle('hot', gun.aim && clock % .1 < dt ? !!aimAt().hit : gun.aim && $('cross').classList.contains('hot'));
  for (const q of puffs) if (q.t > 0) { q.t -= dt; q.v.y -= 6 * dt; q.m.position.addScaledVector(q.v, dt); q.m.material.opacity = q.t / .6; if (q.t <= 0) q.m.visible = false; }
  if (trace.visible && (trace.userData.t -= dt) < 0) trace.visible = false;
  { // Snap the shadow frustum to whole texels so edges do not shimmer.
    const S = 84 / 2048 * 8; sun.target.position.set(Math.round(game.focus.x / S) * S, Math.round(game.focus.y), Math.round(game.focus.z / S) * S); sun.position.copy(sun.target.position).addScaledVector(SUN, 95);
  } engine(game.driving && mode === 'play', Math.abs(car.v)); if ((mapT -= dt) < 0) { mapT = .1; drawMap(); }
}
let last = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (mode === 'pause' || raw <= 0) return;
  step(Math.min(raw, .05)); renderer.render(scene, camera);
  // Drop resolution on phones that cannot hold a smooth frame rate.
  slow = lerp(slow, raw, .02); if (slow > .026 && ratio > 1 && clock > 5) { ratio = Math.max(1, ratio - .25); renderer.setPixelRatio(ratio); if (ratio < 1.5) reach.value = .7; if (ratio <= 1 && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } resize(); slow = .016; }
}
reset(); game.over = true; if (best) $('sub').textContent = `Best score: ${best}`;
if (new URLSearchParams(location.search).has('debug')) window.dbg = { raid, startRaid, equip, get kills() { return kills; }, game, man, car, cam, gun, input, animals, step, setDriving, shoot, start, renderer, scene, camera, aimAt, get mode() { return mode; }, get score() { return score; }, render: () => renderer.render(scene, camera) };
renderer.compile(scene, camera); $('go').textContent = 'Start hunting'; $('go').disabled = false;
requestAnimationFrame(t => { last = t; frame(t); });
