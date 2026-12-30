import * as THREE from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';

export function buildHunter() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const khaki = '#b59a63', dark = '#5b4a30', skin = '#b57b54';
  const t = new Geo(.03);
  t.loft([[0, .84, 0, .17, .125], [0, 1.0, 0, .175, .12], [0, 1.22, 0, .21, .14], [0, 1.42, 0, .205, .125], [0, 1.5, 0, .08, .075]], khaki, { sides: 10, smooth: 2 });
  t.box(0, .92, 0, .37, .07, .27, '#4a3521'); t.box(0, 1.2, -.18, .28, .36, .15, '#6b6a3c', .85); t.box(.11, 1.26, .13, .11, .12, .04, '#9f8652'); t.box(-.11, 1.26, .13, .11, .12, .04, '#9f8652');
  const head = new Geo(.02); head.loft([[0, -.06, 0, .06], [0, .03, .01, .075, .085], [0, .13, .012, .095, .108], [0, .22, 0, .09, .1], [0, .27, 0, .04]], skin, { sides: 10 }); head.box(0, .11, .115, .03, .05, .04, skin);
  head.loft([[0, .185, 0, .21, .23], [0, .205, 0, .2, .22], [0, .21, 0, .115, .125], [0, .31, 0, .095, .115], [0, .325, 0, .04, .05]], '#8a7140', { sides: 14 }); head.loft([[0, .207, 0, .119, .129], [0, .24, 0, .116, .126]], '#3a2a18', { sides: 14 });
  head.box(-.04, .15, .1, .025, .02, .02, '#20160e'); head.box(.04, .15, .1, .025, .02, .02, '#20160e');
  const hm = mesh(head); hm.position.y = 1.52; body.add(mesh(t), hm);
  const legs = [1, -1].map(s => {
    const hip = new THREE.Group(), knee = new THREE.Group(), a = new Geo(.03), b = new Geo(.03);
    a.loft([[0, .03, 0, .105], [0, -.4, 0, .075]], '#8f7a4c', { sides: 8 }); b.loft([[0, .02, 0, .076], [0, -.3, -.01, .062]], '#8f7a4c', { sides: 8 }); b.loft([[0, -.2, -.01, .075], [0, -.42, 0, .07]], dark, { sides: 8 }); b.box(0, -.42, .05, .11, .08, .26, dark, .8, .85);
    hip.position.set(s * .1, .87, 0); knee.position.y = -.41; hip.add(mesh(a), knee); knee.add(mesh(b)); body.add(hip); return { hip, knee };
  });
  // Arms and rifle move together; aiming raises the whole group.
  const arms = new THREE.Group(); arms.position.set(0, 1.4, 0); body.add(arms);
  const g = new Geo(.03);
  const arm = (a, b, c) => { g.loft([[...a, .066], [...b, .052]], khaki, { sides: 7 }); g.loft([[...b, .05], [...c, .038]], skin, { sides: 7 }); g.box(...c, .075, .075, .09, skin); };
  arm([-.2, 0, 0], [-.3, -.17, .16], [-.13, .02, .28]); arm([.2, 0, 0], [.2, -.14, .3], [-.06, .03, .6]);
  const rifle = new Geo(.03);
  rifle.box(-.1, .03, .1, .05, .13, .3, '#6b3f22', 1, .9); rifle.box(-.1, .065, .4, .05, .075, .5, '#7a4826'); rifle.box(-.1, .1, .3, .04, .05, .3, '#26272a');
  rifle.loft([[-.1, .1, .4, .018], [-.1, .1, 1.18, .013]], '#26272a', { sides: 7 }); rifle.loft([[-.1, .175, .16, .03], [-.1, .175, .2, .022], [-.1, .175, .4, .022], [-.1, .175, .46, .032]], '#17181a', { sides: 9 });
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(.13), new THREE.MeshBasicMaterial({ color: '#ffd883', fog: false })); flash.position.set(-.1, .1, 1.32); flash.scale.z = 2; flash.visible = false;
  arms.add(mesh(g), mesh(rifle), flash);
  return { root, body, legs, arms, head: hm, flash };
}

export function buildTruck() {
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const g = new Geo(.025), paint = '#66724a', deep = '#4c5637', blk = '#26241f', tan = '#a98a58';
  g.box(0, .62, 0, 1.5, .2, 4.1, blk);
  g.box(0, .98, 1.4, 1.72, .56, 1.35, paint, .93, .97); g.box(0, 1.28, 1.4, 1.3, .06, 1.2, deep, .9, .95);
  g.box(0, .92, -.72, 1.86, .5, 2.9, paint); g.box(0, 1.19, -.72, 1.9, .06, 2.94, deep); g.box(0, 1.225, -.72, 1.62, .03, 2.66, '#38352b');
  g.box(0, 1.27, .62, 1.6, .22, .3, blk);
  for (const s of [1, -1]) {
    for (const z of [1.4, -1.35]) { g.box(s * .9, 1.08, z, .3, .1, 1.12, deep, 1, .75); g.box(s * .9, .98, z + .53, .3, .2, .1, deep); g.box(s * .9, .98, z - .53, .3, .2, .1, deep); }
    g.box(s * .62, 1.02, 2.09, .24, .24, .06, '#f6ecc6'); g.box(s * .75, .98, -2.2, .14, .16, .04, '#a8321f'); g.box(s * .95, .6, .05, .16, .07, 1.5, blk);
    for (const z of [.62, -.7, -2.05]) g.box(s * .84, 1.8, z, .065, 1.24, .065, blk); g.box(s * .84, 2.42, -.72, .065, .06, 2.75, blk);
    g.box(s * .42, 1.36, -.15, .56, .16, .52, tan); g.box(s * .42, 1.65, -.42, .56, .5, .12, tan);
    g.box(s * .98, 1.36, .66, .14, .18, .06, blk);
  }
  g.box(0, 1.42, -1.35, 1.5, .16, .5, tan); g.box(0, 1.7, -1.6, 1.5, .46, .12, tan);
  g.box(0, 2.48, -.72, 1.86, .07, 2.9, '#cdbb8c', .97, .98); g.box(0, 1.9, .64, 1.6, .05, .05, blk);
  g.box(0, .98, 2.1, .8, .34, .06, blk); g.box(0, .72, 2.24, 1.8, .18, .14, blk); for (const x of [-.45, .45]) g.box(x, .98, 2.27, .07, .6, .07, blk); g.box(0, 1.27, 2.27, .97, .07, .07, blk);
  g.box(-.45, 2.66, -1.4, .7, .28, .8, '#7a5b36'); g.box(.35, 2.63, -1.5, .5, .22, .6, '#5b6540'); g.box(.45, 2.6, -.5, .35, .16, 1, '#8c4a2f');
  tilt.add(mesh(g));
  const spin = (x, y, z, tilted) => { const w = new Geo(.04); w.loft([[-.14, 0, 0, .36], [-.12, 0, 0, .43], [.12, 0, 0, .43], [.14, 0, 0, .36]], '#1f1d1a', { sides: 14 }); w.loft([[-.155, 0, 0, .2], [.155, 0, 0, .2]], '#a69a78', { sides: 8 }); const m = mesh(w), h = new THREE.Group(); h.position.set(x, y, z); if (tilted) h.rotation.y = Math.PI / 2; h.add(m); return { h, m }; };
  const wheels = [[.84, 1.4], [-.84, 1.4], [.84, -1.35], [-.84, -1.35]].map(([x, z]) => { const w = spin(x, .43, z); root.add(w.h); return w; });
  const spare = spin(0, 1.12, -2.32, true); tilt.add(spare.h);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(.17, .022, 6, 14), new THREE.MeshLambertMaterial({ color: '#1c1a17' })); sw.position.set(-.42, 1.52, .36); sw.rotation.x = -.5; tilt.add(sw);
  return { root, tilt, wheels };
}
