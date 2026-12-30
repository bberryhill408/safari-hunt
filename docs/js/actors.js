import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';
import { noiseMap } from './materials.js';
import { models, skinned } from './assets.js';

const V = THREE.Vector3, steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .55 }), wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), mats = {};
const flashMap = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.translate(32, 32); for (let i = 0; i < 9; i++) { const k = g.createLinearGradient(0, 0, 30, 0); k.addColorStop(0, '#fffbe8'); k.addColorStop(.4, '#ffc560cc'); k.addColorStop(1, '#ff7a1000'); g.fillStyle = k; g.rotate(.698); g.beginPath(); g.moveTo(0, -5); g.lineTo(18 + i % 3 * 6, 0); g.lineTo(0, 5); g.fill(); } return new THREE.CanvasTexture(c); })();
function flashAt(z) { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); f.position.set(0, 0, z + .12); f.scale.setScalar(.34); f.visible = false; return f; }
/** Guns share one frame: origin above the pistol grip, bore along +Z. */
export function buildGun(kind) {
  const g = new THREE.Group();
  if (kind === 'rifle') {
    const rifle = new Geo({ round: .015 }), metal = new Geo({ round: .008 });
    rifle.box(-.1, .03, .1, .05, .13, .3, '#6b3f22', 1, .9); rifle.box(-.1, .065, .4, .05, .075, .5, '#7a4826'); metal.box(-.1, .1, .3, .04, .05, .3, '#3a3c40'); metal.box(-.045, .1, .24, .09, .018, .018, '#6d6f74');
    metal.loft([[-.1, .1, .4, .018], [-.1, .1, 1.18, .013]], '#3a3c40', { sides: 9, flat: true }); metal.loft([[-.1, .175, .16, .03], [-.1, .175, .2, .022], [-.1, .175, .4, .022], [-.1, .175, .46, .032]], '#202124', { sides: 12, flat: true });
    const r = new THREE.Group(); r.add(mesh(rifle, wood), mesh(metal, steel)); r.position.set(.1, -.1, -.1); g.add(r, g.flash = flashAt(1.08)); g.grip = [0, -.06, .02]; g.fore = [0, -.07, .42];
  } else {
    const m = models[kind]; g.add(mesh(m.geos.near, mats[kind] ||= new THREE.MeshStandardMaterial({ map: m.map, roughness: .5, metalness: .35 })), g.flash = flashAt(m.muzzle)); g.grip = [0, -.09, -.03]; g.fore = [0, -.04, .27];
  }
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
const ELBOW_R = new V(-.75, -1, -.1), ELBOW_L = new V(.35, -1, 0), at = new V();
export function buildHuman(kind, guns, tint) {
  const m = models[kind], key = kind + (tint || ''), mat = mats[key] ||= new THREE.MeshStandardMaterial({ map: m.map, color: tint || '#fff', roughness: .85, envMapIntensity: .8 });
  const root = new THREE.Group(), body = new THREE.Group(), { mesh: sk, bones } = skinned(m, 'near', [mat]); root.add(body); body.add(sk); sk.frustumCulled = false;
  const chest = m.joints[1], arms = new THREE.Group(); arms.position.set(0, m.joints[3][1] - .02 - chest[1], .04 - chest[2]); bones[1].add(arms);
  const held = {}; for (const g of guns) { held[g] = buildGun(g); held[g].position.set(-.13, .07, .27); held[g].visible = false; arms.add(held[g]); }
  const o = {
    root, body, bones, arms, head: bones[2], legs: [[9, 10], [12, 13]].map(([a, b]) => ({ hip: bones[a], knee: bones[b] })), gun: null,
    hold(g) { for (const k in held) held[k].visible = k === g; o.gun = held[g]; },
    /** Hands follow wherever the gun points. */
    solve() { arms.updateMatrix(); const g = o.gun; g.updateMatrix(); reach(m, bones, 6, at.set(...g.grip).applyMatrix4(g.matrix).applyMatrix4(arms.matrix).add(BACK), ELBOW_R); reach(m, bones, 3, at.set(...g.fore).applyMatrix4(g.matrix).applyMatrix4(arms.matrix).add(BACK), ELBOW_L); }
  };
  o.hold(guns[0]); o.solve(); return o;
}
const BACK = new V(0, -.03, -.07);

/** Painted steel with dust thrown up from the wheels. */
function paint(color, dirt) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .1 });
  m.onBeforeCompile = s => { s.uniforms.uNoise = noiseMap; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform sampler2D uNoise; float dirtK;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 n=texture2D(uNoise,vObj.xz*.5+vObj.y*.4), n2=texture2D(uNoise,vObj.zy*1.7+vObj.x); dirtK=clamp(smoothstep(1.05,.25,vObj.y+(n.r-.5)*1.1)*.8+smoothstep(.5,.8,n2.r)*.3,0.,.9)*${dirt.toFixed(2)}; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.235,.12),dirtK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,dirtK);'); };
  m.customProgramCacheKey = () => 'dirt' + dirt; return m;
}
export function buildTruck({ color = '#a58a58', dirt = .9 } = {}) {
  const m = models.truck, root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const dark = mats.dark ||= new THREE.MeshStandardMaterial({ color: '#17171a', roughness: .65 }), glass = mats.glass ||= new THREE.MeshStandardMaterial({ color: '#1b2326', roughness: .06, metalness: .4, transparent: true, opacity: .42 }), tex = mats.truck ||= new THREE.MeshStandardMaterial({ map: m.map, roughness: .6, metalness: .15 });
  tilt.add(mesh(m.geos.body, [paint(color, dirt), dark, glass, tex]));
  const [x, y, z] = m.wheel, wheels = [[x, z], [-x, z], [x, z - 2.895], [-x, z - 2.895]].map(([wx, wz]) => { const h = new THREE.Group(), s = new THREE.Group(), w = mesh(m.geos.wheel, [dark, dark, dark, tex]); h.position.set(wx, y, wz); s.rotation.y = wx > 0 ? 0 : Math.PI; h.add(s); s.add(w); root.add(h); return { h, m: w, side: wx > 0 ? 1 : -1 }; });
  return { root, tilt, wheels, radius: y };
}
