import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';
import { surface } from './materials.js';

const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .55 }), rubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 });
const glass = new THREE.MeshStandardMaterial({ color: '#b8cdd0', roughness: .05, metalness: .3, transparent: true, opacity: .22, side: THREE.DoubleSide });

export function buildHunter() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const khaki = '#b59a63', dark = '#5b4a30', skin = '#b57b54';
  const cloth = surface('cloth'), make = () => new Geo({ plain: [skin], round: .02 }), t = make();
  t.loft([[0, .84, 0, .17, .125], [0, 1.0, 0, .175, .12], [0, 1.22, 0, .21, .14], [0, 1.42, 0, .205, .125], [0, 1.5, 0, .08, .075]], khaki, { sides: 16, smooth: 2 });
  t.loft([[-.06, 1.5, -.02, .1, .085], [-.02, 1.46, .02, .115, .095], [0, 1.42, .05, .08, .06]], '#8d3b26', { sides: 12, smooth: 3 }); t.box(0, .925, .14, .06, .06, .03, '#b59a4a'); for (const m of [.12, -.12]) t.loft([[m, 1.0, .12, .018, .014], [m, 1.3, .145, .018, .014], [m * 1.05, 1.47, .02, .02, .016], [m, 1.35, -.14, .018, .014]], '#5b4a30', { sides: 6, smooth: 3 });
  t.box(0, .92, 0, .37, .07, .27, '#4a3521'); t.box(0, 1.2, -.18, .28, .36, .15, '#6b6a3c', .85); t.box(.11, 1.26, .13, .11, .12, .04, '#9f8652'); t.box(-.11, 1.26, .13, .11, .12, .04, '#9f8652');
  const head = make(); head.loft([[0, -.06, 0, .06], [0, .03, .01, .075, .085], [0, .13, .012, .095, .108], [0, .22, 0, .09, .1], [0, .27, 0, .04]], skin, { sides: 16 }); head.box(0, .11, .115, .03, .05, .04, skin);
  head.loft([[0, .185, 0, .21, .23], [0, .205, 0, .2, .22], [0, .21, 0, .115, .125], [0, .31, 0, .095, .115], [0, .325, 0, .04, .05]], '#8a7140', { sides: 24 }); head.loft([[0, .207, 0, .119, .129], [0, .24, 0, .116, .126]], '#3a2a18', { sides: 24 });
  for (const m of [-.036, .036]) head.ball(m, .15, .098, .012, '#20160e', { mask: 2 }); head.loft([[-.045, .03, .085, .02], [0, .015, .105, .034, .03], [.045, .03, .085, .02]], '#5a3a26', { sides: 9, smooth: 3 });
  const hm = mesh(head, cloth); hm.position.y = 1.52; body.add(mesh(t, cloth), hm);
  const legs = [1, -1].map(s => {
    const hip = new THREE.Group(), knee = new THREE.Group(), a = make(), b = make();
    a.loft([[0, .03, 0, .105], [0, -.4, 0, .075]], '#8f7a4c', { sides: 24 }); b.loft([[0, .02, 0, .076], [0, -.3, -.01, .062]], '#8f7a4c', { sides: 24 }); b.loft([[0, -.2, -.01, .075], [0, -.42, 0, .07]], dark, { sides: 24 }); b.box(0, -.42, .05, .11, .08, .26, dark, .8, .85);
    hip.position.set(s * .1, .87, 0); knee.position.y = -.41; hip.add(mesh(a, cloth), knee); knee.add(mesh(b, cloth)); body.add(hip); return { hip, knee };
  });
  // Arms and rifle move together; aiming raises the whole group.
  const arms = new THREE.Group(); arms.position.set(0, 1.4, 0); body.add(arms);
  const g = make();
  const arm = (a, b, c) => { g.loft([[...a, .066], [...b, .052]], khaki, { sides: 13 }); g.loft([[...b, .05], [...c, .038]], skin, { sides: 13 }); g.box(...c, .075, .075, .09, skin); };
  arm([-.2, 0, 0], [-.3, -.17, .16], [-.13, .02, .28]); arm([.2, 0, 0], [.2, -.14, .3], [-.06, .03, .6]);
  const rifle = new Geo({ round: .015 }), metal = new Geo({ round: .008 });
  rifle.box(-.1, .03, .1, .05, .13, .3, '#6b3f22', 1, .9); rifle.box(-.1, .065, .4, .05, .075, .5, '#7a4826'); metal.box(-.1, .1, .3, .04, .05, .3, '#3a3c40'); metal.box(-.045, .1, .24, .09, .018, .018, '#6d6f74');
  metal.loft([[-.1, .1, .4, .018], [-.1, .1, 1.18, .013]], '#3a3c40', { sides: 9, flat: true }); metal.loft([[-.1, .175, .16, .03], [-.1, .175, .2, .022], [-.1, .175, .4, .022], [-.1, .175, .46, .032]], '#202124', { sides: 12, flat: true });
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(.13), new THREE.MeshBasicMaterial({ color: '#ffd883', fog: false })); flash.position.set(-.1, .1, 1.32); flash.scale.z = 2; flash.visible = false;
  arms.add(mesh(g, cloth), mesh(rifle, wood), mesh(metal, steel), flash);
  return { root, body, legs, arms, head: hm, flash };
}

export function buildTruck() {
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const paint = '#6f7d4c', deep = '#4e5a36', blk = '#26241f', tan = '#a98a58', P = new Geo({ round: .07 }), D = new Geo({ round: .02 }), F = new Geo({ round: .05 }), L = new Geo();
  const g = { box: (...a) => (a[6] === paint || a[6] === deep ? P : a[6] === blk ? D : F).box(...a) };
  g.box(0, .62, 0, 1.5, .2, 4.1, blk);
  g.box(0, .98, 1.4, 1.72, .56, 1.35, paint, .93, .97); g.box(0, 1.28, 1.4, 1.3, .06, 1.2, deep, .9, .95);
  g.box(0, .92, -.72, 1.86, .5, 2.9, paint); g.box(0, 1.19, -.72, 1.9, .06, 2.94, deep); g.box(0, 1.225, -.72, 1.62, .03, 2.66, '#38352b');
  g.box(0, 1.27, .62, 1.6, .22, .3, blk);
  for (const s of [1, -1]) {
    for (const z of [1.4, -1.35]) { g.box(s * .9, 1.08, z, .3, .1, 1.12, deep, 1, .75); g.box(s * .9, .98, z + .53, .3, .2, .1, deep); g.box(s * .9, .98, z - .53, .3, .2, .1, deep); }
    L.loft([[s * .62, 1.02, 2.06, .13], [s * .62, 1.02, 2.12, .125]], '#fff6d8', { sides: 18, mask: 2 }); D.loft([[s * .62, 1.02, 2.02, .155], [s * .62, 1.02, 2.1, .15]], blk, { sides: 18, flat: true }); g.box(s * .75, .98, -2.2, .14, .16, .04, '#a8321f'); g.box(s * .95, .6, .05, .16, .07, 1.5, blk);
    for (const z of [.62, -.7, -2.05]) g.box(s * .84, 1.8, z, .065, 1.24, .065, blk); g.box(s * .84, 2.42, -.72, .065, .06, 2.75, blk);
    g.box(s * .42, 1.36, -.15, .56, .16, .52, tan); g.box(s * .42, 1.65, -.42, .56, .5, .12, tan);
    g.box(s * .98, 1.36, .66, .14, .18, .06, blk);
  }
  g.box(0, 1.42, -1.35, 1.5, .16, .5, tan); g.box(0, 1.7, -1.6, 1.5, .46, .12, tan);
  g.box(0, 2.48, -.72, 1.86, .07, 2.9, '#cdbb8c', .97, .98); g.box(0, 1.9, .64, 1.6, .05, .05, blk);
  g.box(0, .98, 2.1, .8, .34, .06, blk); g.box(0, .72, 2.24, 1.8, .18, .14, blk); for (const x of [-.45, .45]) g.box(x, .98, 2.27, .07, .6, .07, blk); g.box(0, 1.27, 2.27, .97, .07, .07, blk);
  g.box(-.45, 2.66, -1.4, .7, .28, .8, '#7a5b36'); g.box(.35, 2.63, -1.5, .5, .22, .6, '#5b6540'); g.box(.45, 2.6, -.5, .35, .16, 1, '#8c4a2f');
  // Panel seams, door handles, hood latches and window frame
  for (const s of [1, -1]) { for (const z of [.35, -.55, -1.25]) D.box(s * .934, .98, z, .008, .4, .014, '#23271a'); for (const z of [.12, -.78]) D.box(s * .95, 1.08, z, .03, .03, .14, blk); D.box(s * .62, 1.3, 1.95, .05, .04, .1, blk); D.box(s * .8, 1.58, .66, .05, .62, .05, blk); }
  for (let i = 0; i < 7; i++) D.box(-.33 + i * .11, .99, 2.135, .035, .26, .03, '#3b3a34'); D.box(0, 1.6, .64, .04, .6, .04, blk); D.loft([[.82, 1.2, .9, .045], [.9, 1.7, .72, .045], [.9, 2.35, .7, .045], [.9, 2.42, .85, .06]], blk, { sides: 10, smooth: 3 });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.52, .52), glass); pane.position.set(0, 1.62, .66); tilt.add(pane);
  tilt.add(mesh(P, surface('paint')), mesh(D, rubber), mesh(F, surface('cloth')), mesh(L, surface('cloth')));
  const spin = (x, y, z, tilted) => { const w = new Geo({ round: .015 }), hub = new Geo(); w.loft([[-.13, 0, 0, .27], [-.145, 0, 0, .35], [-.11, 0, 0, .415], [0, 0, 0, .43], [.11, 0, 0, .415], [.145, 0, 0, .35], [.13, 0, 0, .27]], '#24221f', { sides: 28 });
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; w.loft([[-.12 , Math.cos(a) * .425, Math.sin(a) * .425, .022], [.12, Math.cos(a + .12) * .425, Math.sin(a + .12) * .425, .022]], '#1a1917', { sides: 5, flat: true }); }
    hub.loft([[-.135, 0, 0, .27], [-.09, 0, 0, .23], [.09, 0, 0, .23], [.135, 0, 0, .27]], '#b5a985', { sides: 22 }); hub.loft([[-.15, 0, 0, .07], [.15, 0, 0, .07]], '#8a8168', { sides: 14, flat: true }); for (let i = 0; i < 5; i++) { const a = i * 1.257; hub.loft([[-.115, Math.cos(a) * .13, Math.sin(a) * .13, .018], [.115, Math.cos(a) * .13, Math.sin(a) * .13, .018]], '#5b564a', { sides: 6, flat: true }); }
    const m = new THREE.Group(), h = new THREE.Group(); h.position.set(x, y, z); if (tilted) h.rotation.y = Math.PI / 2; m.add(mesh(w, rubber), mesh(hub, steel)); h.add(m); return { h, m }; };
  const wheels = [[.84, 1.4], [-.84, 1.4], [.84, -1.35], [-.84, -1.35]].map(([x, z]) => { const w = spin(x, .43, z); root.add(w.h); return w; });
  const spare = spin(0, 1.12, -2.32, true); tilt.add(spare.h);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(.17, .02, 10, 28), new THREE.MeshStandardMaterial({ color: '#1c1a17', roughness: .5 })); sw.position.set(-.42, 1.52, .36); sw.rotation.x = -.5; tilt.add(sw);
  return { root, tilt, wheels };
}
