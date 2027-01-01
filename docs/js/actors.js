import * as THREE from '../lib/three.module.min.js';
import { mesh } from './geo.js';
import { huntingGun, slungRifle } from './firearms.js';
import { noiseMap } from './materials.js';
import { models, skinned, surfaceDetail } from './assets.js';

const V = THREE.Vector3, mats = {};
const flashMap = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.translate(32, 32); for (let i = 0; i < 9; i++) { const k = g.createLinearGradient(0, 0, 30, 0); k.addColorStop(0, '#fffbe8'); k.addColorStop(.4, '#ffc560cc'); k.addColorStop(1, '#ff7a1000'); g.fillStyle = k; g.rotate(.698); g.beginPath(); g.moveTo(0, -5); g.lineTo(18 + i % 3 * 6, 0); g.lineTo(0, 5); g.fill(); } return new THREE.CanvasTexture(c); })();
function flashAt(z) { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); f.position.set(0, 0, z + .12); f.scale.setScalar(.34); f.visible = false; return f; }
/** Guns share one frame: origin above the pistol grip, bore along +Z. */
export function buildGun(kind) {
  if (kind === 'rifle' || kind === 'magnum') {
    const g = huntingGun(kind);
    g.flash = flashAt(g.muzzle);
    g.add(g.flash);
    return g;
  }
  const g = new THREE.Group(), m = models[kind];
  g.kind = kind;
  g.add(mesh(m.geos.near, mats[kind] ||= new THREE.MeshStandardMaterial({ map: m.map, roughness: .5, metalness: .35 })), g.flash = flashAt(m.muzzle)); g.grip = [0, -.09, -.03]; g.fore = [0, -.04, .27];
  return g;
}

const S = new V(), T = new V(), E = new V(), D = new V(), Q = new THREE.Quaternion(), QI = new THREE.Quaternion(), POLE = new V();
/** Bends a two-bone arm so the hand lands on `target`, given in the chest's space. */
function reach(m, bones, i, target, pole) {
  const J = m.joints, sh = J[i], el = J[i + 1], ha = J[i + 2], c = J[1], a = Math.hypot(el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]), b = Math.hypot(ha[0] - el[0], ha[1] - el[1], ha[2] - el[2]);
  S.set(sh[0] - c[0], sh[1] - c[1], sh[2] - c[2]); D.subVectors(target, S); const d = Math.min(D.length(), (a + b) * .995); D.normalize(); const k = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - k * k));
  POLE.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(S).addScaledVector(D, k).addScaledVector(POLE, h);
  T.set(el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]).normalize(); Q.setFromUnitVectors(T, E.clone().sub(S).normalize()); bones[i].quaternion.copy(Q);
  T.set(ha[0] - el[0], ha[1] - el[1], ha[2] - el[2]).normalize(); D.multiplyScalar(d).add(S).sub(E).normalize(); QI.setFromUnitVectors(T, D); bones[i + 1].quaternion.copy(Q.invert()).multiply(QI);
}
// Match the operator's wrists to the grip after solving the elbow.
// Hand orientation is expressed relative to the rotated forearm.
const wrist = new THREE.Quaternion();
function gloves(m, bones, arms, gun, free, drive, swing) {
  arms.updateMatrix();
  gun.updateMatrix();
  for (const side of [-1, 1]) {
    const right = side < 0, i = right ? 6 : 3;
    if (drive) {
      at.set(side * .18, .115, .382);
      wrist.setFromAxisAngle(UP, -.3*side);
    } else if (free) {
      at.set(side * .24, -.225 + .12*Math.abs(swing), .143 + side*swing);
      wrist.setFromAxisAngle(ACROSS, 1.11 - side*swing*1.6);
    } else {
      at.set(...(right ? gun.grip : gun.fore));
      at.x += .023 * side;
      at.z -= .028;
      at.applyMatrix4(gun.matrix).applyMatrix4(arms.matrix);
      wrist.copy(arms.quaternion).multiply(gun.quaternion);
    }
    reach(m, bones, i, at, right ? ELBOW_R : ELBOW_L);
    bones[i+2].quaternion.copy(QI).invert().multiply(wrist);
  }
}
const UP = new V(0,1,0), ACROSS = new V(1,0,0);
const ELBOW_R = new V(-.75, -1, -.1), ELBOW_L = new V(.35, -1, 0), at = new V();
export function buildHuman(kind, guns, tint) {
  const m = models[kind], key = kind + (tint || ''), mat = mats[key] ||= surfaceDetail(
    new THREE.MeshStandardMaterial({ map: m.map, color: tint || '#fff', roughness: .82, envMapIntensity: .9 }),
    noiseMap, { scale: 2.7, nap: .45, height: .32, wear: .45 });
  const root = new THREE.Group(), body = new THREE.Group(), { mesh: sk, bones } = skinned(m, 'near', [mat]); root.add(body); body.add(sk); sk.frustumCulled = false;
  const chest = m.joints[1], arms = new THREE.Group(); arms.position.set(0, m.joints[3][1] - .02 - chest[1], .04 - chest[2]); bones[1].add(arms);
  const held = {}; for (const g of guns) { held[g] = buildGun(g); held[g].position.set(-.13, .07, .27); held[g].visible = false; arms.add(held[g]); }
  const o = {
    root, body, bones, arms, skin:sk, model:m, partner:!!tint, head: bones[2], legs: [[9, 10], [12, 13]].map(([a, b]) => ({ hip: bones[a], knee: bones[b] })), gun: null,
    hold(g) { for (const k in held) held[k].visible = k === g; o.gun = held[g]; },
    /** Hands follow wherever the gun points. */
    solve() { arms.updateMatrix(); const g = o.gun; g.updateMatrix(); reach(m, bones, 6, at.set(...g.grip).applyMatrix4(g.matrix).applyMatrix4(arms.matrix).add(BACK), ELBOW_R); reach(m, bones, 3, at.set(...g.fore).applyMatrix4(g.matrix).applyMatrix4(arms.matrix).add(BACK), ELBOW_L); }
  };
  if (kind === 'hunter' && held.rifle) {
    o.solve = (free=false, drive=false, swing=0) => gloves(m,bones,arms,o.gun,free,drive,swing);
    o.slung = slungRifle();
    bones[1].add(o.slung);
  }
  o.hold(guns[0]); o.solve(); return o;
}
const BACK = new V(0, -.03, -.07);

/** Painted steel with dust thrown up from the wheels. */
function paint(color, dirt) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .31, metalness: .23, envMapIntensity: 1.35 });
  m.onBeforeCompile = s => { s.uniforms.uNoise = noiseMap; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform sampler2D uNoise; float dirtK;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 panel=vec2(vObj.z+.27*vObj.x,vObj.y);
      vec4 coarse=texture2D(uNoise,panel*.51), fleck=texture2D(uNoise,panel*2.95);
      float drip=texture2D(uNoise,vec2(panel.x*4.,panel.y*.41)).r;
      float spray=1.-smoothstep(.36,1.26,vObj.y+.39*(coarse.r-.5)+.2*(drip-.5));
      float grit=smoothstep(.55,.74,fleck.r+.13*(fleck.g-.5)+.14*(coarse.r-.5));
      dirtK=clamp(spray*(.58+.52*grit)+.16*grit,0.,1.)*${dirt.toFixed(2)};
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.147,.065)*(.67+.56*fleck.g+.27*drip),dirtK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,dirtK);'); };
  m.customProgramCacheKey = () => 'dirt' + dirt; return m;
}
export function buildTruck({ color = '#c6ae7f', dirt = .9 } = {}) {
  const m = models.truck, root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const dark = mats.dark ||= new THREE.MeshStandardMaterial({ color: '#17171a', roughness: .65 }), glass = mats.glass ||= new THREE.MeshStandardMaterial({ color: '#1b2326', roughness: .06, metalness: .4, transparent: true, opacity: .42 }), tex = mats.truck ||= new THREE.MeshStandardMaterial({ map: m.map, roughness: .6, metalness: .15 });
  tilt.add(mesh(m.geos.body, [paint(color, dirt), dark, glass, tex]));
  const [x, y, z] = m.wheel, wheels = [[x, z], [-x, z], [x, z - 2.895], [-x, z - 2.895]].map(([wx, wz]) => { const h = new THREE.Group(), s = new THREE.Group(), w = mesh(m.geos.wheel, [dark, dark, dark, tex]); h.position.set(wx, y, wz); s.rotation.y = wx > 0 ? 0 : Math.PI; h.add(s); s.add(w); root.add(h); return { h, m: w, side: wx > 0 ? 1 : -1 }; });
  return { root, tilt, wheels, radius: y };
}
