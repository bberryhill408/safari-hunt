import * as THREE from '../lib/three.module.min.js';
import { Geo, quality } from './geo.js';
import { THICKETS } from './world.js';

const mirror = f => { f(1); f(-1); };
const _a = new THREE.Color(), _b = new THREE.Color();
/** Smooth colour ramp over sorted [position, colour] stops. */
const mix3 = (t, stops) => { if (t <= stops[0][0]) return stops[0][1]; for (let i = 1; i < stops.length; i++) if (t < stops[i][0]) return '#' + _a.set(stops[i - 1][1]).lerp(_b.set(stops[i][1]), Math.round((t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]) * 8) / 8).getHexString(); return stops.at(-1)[1]; };
const belly = (back, under, lo, hi) => (x, y) => mix3(y, [[lo, under], [hi, back]]);

function quadruped(o) {
  const { leg, bh, bw, len } = o, by = leg + bh * .72, slope = o.slope || 0, hump = o.hump || 0, sides = o.sides || 10, sm = o.smooth || 3;
  const Y = (z, k) => by + bh * k - slope * (.5 - z) * bh, coat = o.coat, plain = ['#120d0a', o.hoof || '#2f2822', '#efe6cf', '#f0e7d2', '#3b2a20', ...(o.plain || []), o.head.nose || '#2c2420', o.head.snout, o.tuft, o.mane, o.tailPlain].filter(Boolean), make = () => new Geo({ plain }), body = make();
  body.loft([
    [0, Y(-.5, .15), -.5 * len, bw * .3, bh * .35], [0, Y(-.43, .1), -.43 * len, bw * .78, bh * .78], [0, Y(-.22, .02), -.22 * len, bw * .96, bh * .92],
    [0, Y(.04, -.04), .04 * len, bw, bh], [0, Y(.28, .04 + hump * .4), .28 * len, bw * .94, bh * (1.02 + hump * .5)], [0, Y(.43, .1 + hump * .2), .43 * len, bw * .7, bh * .84], [0, Y(.52, .15), .52 * len, bw * .38, bh * .5]
  ], coat, { sides, smooth: sm });
  if (o.mane) body.loft([[0, Y(.1, 1), .1 * len, .02, .03], [0, Y(.3, 1.08 + hump), .3 * len, .035, bh * .22], [0, Y(.45, .95), .45 * len, .035, bh * .28]], o.mane, { sides: 4 });
  // Tail
  const tl = o.tail ?? .6, ty = Y(-.48, .45), tz = -.49 * len, tr = o.tailR || .025;
  body.loft([[0, ty, tz, tr * 1.4], [0, ty - tl * .35, tz - tl * (o.tailOut ?? .25), tr], [0, ty - tl * .8, tz - tl * (o.tailOut ?? .25) * 1.2, tr], ...(o.tailUp ? [[0, ty - tl * .7, tz - tl * .9, tr * .9]] : [])], o.tailCoat || coat, { sides: 5, smooth: 2 });
  if (o.tuft) body.loft([[0, ty - tl * .75, tz - tl * (o.tailOut ?? .25) * 1.2, tr], [0, ty - tl * .92, tz - tl * (o.tailOut ?? .25) * 1.2, tr * 2.6], [0, ty - tl * 1.12, tz - tl * (o.tailOut ?? .25) * 1.2, .008]], o.tuft, { sides: 5 });

  // Neck and head share one pivot so the animal can graze.
  const head = make(), n = o.neck, a = n.up, py = Y(.42, .3 + hump * .2), pz = .4 * len;
  const N = [0, Math.sin(a) * n.len, Math.cos(a) * n.len], hd = o.head, dp = hd.down ?? .4;
  const P = (x, u, f) => [x, N[1] + u * Math.cos(dp) - f * Math.sin(dp), N[2] + u * Math.sin(dp) + f * Math.cos(dp)];
  const neckCoat = o.neckCoat || coat;
  head.loft([[0, -Math.sin(a) * n.r0 * .4, -Math.cos(a) * n.r0 * .6, n.r0 * .85, n.r0], [0, N[1] * .5, N[2] * .5, (n.r0 + n.r1) / 2 * .85, (n.r0 + n.r1) / 2], [...N, n.r1 * .9, n.r1]], neckCoat, { sides, smooth: n.rings || Math.max(2, Math.round(n.len * 3)) });
  const { l, r, s } = hd, wide = hd.wide || .85;
  head.loft([[...P(0, 0, -l * .22), r * .5 * wide, r * .6], [...P(0, r * .06, -l * .05), r * wide, r], [...P(0, 0, l * .22), r * .92 * wide, r * .9], [...P(0, -r * .1, l * .5), (r + s) * .47 * wide, (r + s) * .47], [...P(0, -r * .15, l * .72), s * (hd.muzzle || wide), s], [...P(0, -r * .16, l * .8), s * .6, s * .6]],
    (x, y, z) => { const f = (z - N[2]) * Math.cos(dp) - (y - N[1]) * Math.sin(dp); const u = (y - N[1]) * Math.cos(dp) + (z - N[2]) * Math.sin(dp); return f > l * (hd.noseAt ?? .7) && u > (hd.noseUp ?? -9) * r ? (hd.nose || '#2c2420') : f > l * .42 && hd.snout ? hd.snout : (hd.coat || (typeof coat === 'function' ? coat(x, y + py, z + pz) : coat)); }, { sides, smooth: 2 });
  mirror(m => {
    const e = P(m * r * wide * .86, r * .32, l * .2); head.ball(...e, r * .15, hd.eye || '#120d0a', { mask: 2, ry: r * .15, rz: r * .17 }); head.ball(e[0] - m * r * .03, e[1] + r * .06, e[2] - r * .02, r * .19, typeof coat === 'string' ? hd.coat || coat : o.legCoat, { ry: r * .17, rz: r * .23 }); head.ball(...P(m * s * .45, -r * .02, l * .745), s * .17, '#0d0908', { mask: 0 });
    const E = o.ear || {}, el = E.l ?? r * .9, ew = E.w ?? r * .32, out = E.out ?? .6;
    const b = P(m * r * wide * .6, r * .7, -l * .05), t = [b[0] + m * el * out, b[1] + el * (E.up ?? .8), b[2] - el * .15];
    head.loft([[...b, ew * .6, ew * .3], [(b[0] + t[0]) / 2, (b[1] + t[1]) / 2, (b[2] + t[2]) / 2, ew, ew * .35], [...t, ew * (E.round ?? .15), ew * .1]], E.coat || hd.coat || (typeof coat === 'string' ? coat : o.legCoat), { sides: 6 });
  });
  o.extras?.(head, P, N, body, Y);

  const legs = [];
  for (const [fx, fz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const g = make(), top = bh * .45 - (fz < 0 ? slope * .9 * bh : slope * .1 * bh), L = by + top, R = o.legR, back = fz < 0 ? 1 : 0, lc = o.legFn || o.legCoat || coat;
    const thick = o.pillar ? 1 : .55;
    g.loft([[0, bh * (back ? .2 : .42), back * R * .5, R * .4, R * .9], [0, -bh * (back ? .12 : -.05), back * R * .3, R * (back ? 1.35 : 1.2) * .8, R * (back ? 1.9 : 1.6)], [0, -L * .3, back * R * .3, R * .95, R * (back ? 1.5 : 1.2)], [0, -L * .56, back * -R * .6, R * (o.pillar ? .95 : .62), R * (o.pillar ? .95 : .7)], [0, -L * .85, 0, R * thick * .85, R * thick * .9], [0, -L * .93, R * .15, R * thick * 1.15, R * thick * 1.3], [0, -L, R * .25, R * thick * 1.2, R * thick * 1.5]],
      (x, y, z) => y < -L * .945 ? (o.hoof || '#2f2822') : typeof lc === 'function' ? lc(x, y + L, z + 9 * fz) : lc, { sides: o.pillar ? 9 : 7, smooth: 3 });
    legs.push({ geo: g.build(), x: fx * (bw * .8 - R * .65), y: L, z: fz > 0 ? len * .33 : -len * .33 });
  }
  const hc = P(0, 0, l * .25);
  return {
    skin: o.coatSkin || 'fur', body: body.build(), head: head.build(), pivot: [0, py, pz], legs, graze: o.graze ?? 1.1,
    hit: { y: by, half: len * .32, r: Math.max(bw, bh) * .98, head: hc, hr: Math.max(r * 1.15, .16) }, radius: Math.max(bw * 1.2, len * .3), length: len
  };
}

const horn = (g, P, col, r, pts) => mirror(m => g.loft(pts.map(([x, u, f, k]) => [...P(m * x, u, f), r * k]), col, { sides: 6, smooth: 3 }));

function cat(k, coat, legCoat, more = {}) {
  return quadruped({ leg: .62 * k, bh: .27 * k, bw: .23 * k, len: 1.65 * k, legR: .1 * k, coat, legCoat, hoof: '#a87c46', neck: { len: .32 * k, up: .55, r0: .22 * k, r1: .17 * k }, head: { l: .52 * k, r: .19 * k, s: .12 * k, down: .25, snout: '#bd9560', noseAt: .74, noseUp: -.12, eye: '#2a1c08', wide: .95 }, ear: { l: .13 * k, w: .08 * k, out: .35, up: .9, round: .7 }, tail: .85 * k, tailR: .03 * k, tailOut: .45, graze: .5, ...more });
}

const builders = {
  lion: () => cat(1, '#ad7c42', '#a97b45', { tuft: '#3f2a18', extras(g, P, N, body, Y) { g.loft([[...P(0, -.03, -.42), .2, .24], [...P(0, -.03, -.28), .38, .43], [...P(0, 0, -.1), .4, .44], [...P(0, .02, .03), .26, .29]], '#7a4a24', { sides: 12, smooth: 2 }); } }),
  lioness: () => cat(.92, '#b98a50', '#b4874f', { tuft: '#3f2a18' }),
  leopard: () => cat(.76, belly('#cf9443', '#ead9b4', .34, .56), '#cc9447', { leg: .43, legR: .085, coatSkin: 'leopard', head: { l: .39, r: .15, s: .088, down: .25, noseAt: .74, noseUp: -.12, eye: '#5a4210', wide: .95 } }),
  cheetah: () => cat(.76, belly('#d3a553', '#efe2c2', .6, .78), '#d0a35a', { leg: .62, bh: .17, bw: .13, len: 1.25, legR: .062, head: { l: .34, r: .115, s: .075, down: .25, noseAt: .74, noseUp: -.12, wide: .95 }, neck: { len: .28, up: .8, r0: .14, r1: .1 }, coatSkin: 'cheetah' }),
  hyena: () => quadruped({ leg: .58, bh: .24, bw: .19, len: 1.15, legR: .075, slope: .55, sides: 12, smooth: 5, coatSkin: 'hyena', coat: '#a08660', legCoat: '#5a4937', hoof: '#2e251d', mane: '#6a5138', neck: { len: .38, up: .7, r0: .2, r1: .15 }, head: { l: .46, r: .16, s: .105, down: .3, snout: '#3f3228', noseAt: .7, coat: '#93795a' }, ear: { l: .16, w: .085, out: .4, round: .8 }, tail: .35, tailR: .035, tuft: '#2c211a', graze: .9 }),
  elephant: () => quadruped({ coatSkin: 'hide', leg: 1.65, bh: .98, bw: .86, len: 3.5, legR: .34, pillar: true, coat: '#85807a', hoof: '#a39a8b', hump: .05, neck: { len: .55, up: .35, r0: .75, r1: .62 }, head: { l: 1.15, r: .62, s: .34, down: .75, nose: '#7c7771', wide: .85 }, ear: { l: .01, w: .01 }, tail: 1.2, tailR: .04, tailOut: .1, tuft: '#2c2826', graze: .22, extras(g, P, N) {
    mirror(m => {
      const b = P(m * .48, .35, -.12);
      g.loft([[b[0] - m * .1, b[1] - .1, b[2], .25, .07], [b[0] + m * .12, b[1] + .12, b[2] - .12, .34, .05], [b[0] + m * .42, b[1] - .3, b[2] - .3, .56, .05], [b[0] + m * .5, b[1] - .8, b[2] - .3, .4, .04], [b[0] + m * .42, b[1] - 1.15, b[2] - .2, .12, .03]], '#7a736d', { sides: 9, smooth: 2 });
      g.loft([[m * .28, N[1] - .5, N[2] + .5, .085], [m * .36, N[1] - .85, N[2] + .85, .075], [m * .34, N[1] - .95, N[2] + 1.3, .05], [m * .3, N[1] - .8, N[2] + 1.6, .01]], '#efe6cf', { sides: 6, smooth: 3 });
    });
    g.loft([[0, N[1] - .3, N[2] + .55, .3], [0, N[1] - .8, N[2] + .85, .22], [0, N[1] - 1.5, N[2] + .9, .16], [0, N[1] - 2.1, N[2] + .88, .115], [0, N[1] - 2.4, N[2] + 1.08, .09]], '#7f7973', { sides: 8, smooth: 4 });
  } }),
  rhino: () => quadruped({ coatSkin: 'hide', leg: .85, bh: .63, bw: .6, len: 2.9, legR: .2, pillar: true, coat: '#777065', hump: .15, neck: { len: .5, up: .1, r0: .52, r1: .38 }, head: { l: 1.05, r: .34, s: .22, down: .55, nose: '#746c62', noseAt: .76 }, ear: { l: .26, w: .09, out: .3 }, tail: .6, graze: .45, extras(g, P) {
    g.loft([[...P(0, .1, .66), .13], [...P(0, .42, .74), .085], [...P(0, .78, .68), .01]], '#5e564c', { sides: 7, smooth: 3 }); g.loft([[...P(0, .18, .4), .1], [...P(0, .42, .42), .01]], '#5e564c', { sides: 7 });
  } }),
  hippo: () => quadruped({ leg: .5, bh: .66, bw: .7, len: 2.9, legR: .2, pillar: true, coatSkin: 'hide', coat: belly('#5f4c4b', '#93695f', .45, .9), neckCoat: '#7d6766', neck: { len: .4, up: .2, r0: .55, r1: .45 }, head: { l: 1.05, coat: '#7d6766', r: .37, s: .34, down: .3, wide: 1, muzzle: 1.2, nose: '#7a5b56', snout: '#6d5450' }, ear: { l: .12, w: .06, out: .4, round: .7 }, tail: .3, legCoat: '#75594f', graze: .3 }),
  buffalo: () => quadruped({ coatSkin: 'fur', leg: .82, bh: .5, bw: .42, len: 2.25, legR: .13, coat: '#3b322c', hump: .15, neck: { len: .45, up: .1, r0: .36, r1: .26 }, head: { l: .75, r: .24, s: .16, down: .7 }, ear: { l: .3, w: .1, out: 1, up: -.15 }, tail: .8, tuft: '#1f1916', graze: .7, extras(g, P) {
    horn(g, P, '#6e655a', .1, [[.02, .22, .05, 1.2], [.22, .24, 0, 1.15], [.45, .08, -.05, .8], [.62, .15, -.05, .5], [.6, .42, -.02, .08]]);
  } }),
  giraffe: () => { return quadruped({ coatSkin: 'giraffe', leg: 2.1, bh: .5, bw: .4, len: 1.9, legR: .13, slope: .5, sides: 16, smooth: 4, coat: '#8f4f22', legCoat: '#e5cf9d', plain: ['#e0cb9c', '#d2a565'], legFn: (x, y) => y > 1.15 ? '#8f4f22' : '#e0cb9c', neck: { len: 2.35, up: 1.15, r0: .36, r1: .14 }, neckCoat: '#8f4f22', head: { l: .72, r: .17, s: .105, down: .4, coat: '#d2a565', snout: '#e2c793' }, ear: { l: .24, w: .07, out: .9, up: .25 }, tail: 1, tuft: '#2a1d14', graze: -.05, extras(g, P) { horn(g, P, '#a0703c', .035, [[.07, .14, -.02, 1], [.08, .3, -.06, .9], [.08, .36, -.07, 1.3]]); } }); },
  zebra: () => quadruped({ leg: .82, bh: .35, bw: .3, len: 1.75, legR: .095, sides: 10, smooth: 4, coatSkin: 'zebra', coat: '#d8d0c0', legCoat: '#d8d0c0', mane: '#2a2522', neck: { len: .72, up: .85, r0: .25, r1: .15, rings: 9 }, head: { l: .66, r: .15, s: .1, down: .75 }, ear: { l: .18, w: .055, out: .25 }, tail: .7, tuft: '#1e1a18', graze: 1.2, extras(g, P, N) { g.loft([[0, .22, -.1, .02, .05], [0, N[1] * .6 + .15, N[2] * .6 - .13, .03, .09], [0, N[1] + .17, N[2] - .06, .025, .06]], '#2a2522', { sides: 5, smooth: 2 }); } }),
  wildebeest: () => quadruped({ leg: .85, bh: .38, bw: .29, len: 1.75, legR: .09, slope: .28, coat: '#6d6156', mane: '#241d19', legCoat: '#7d6a55', smooth: 4, neck: { len: .5, up: .45, r0: .27, r1: .17 }, head: { l: .78, r: .16, s: .11, down: 1.0, coat: '#3a302a' }, ear: { l: .2, w: .06, out: .9, up: .1 }, tail: .8, tuft: '#1c1613', graze: .85, extras(g, P, N) {
    horn(g, P, '#4e453b', .055, [[.05, .14, 0, 1.2], [.25, .1, 0, 1], [.38, .2, 0, .7], [.32, .42, 0, .1]]); g.loft([[0, -.12, .02, .03, .1], [0, N[1] * .6 - .28, N[2] * .6, .03, .16], [0, N[1] - .32, N[2] + .1, .02, .06]], '#1e1815', { sides: 5 });
  } }),
  impala: () => quadruped({ leg: .66, bh: .21, bw: .165, len: 1.1, legR: .055, coat: (x, y) => mix3(y, [[.62, '#efe2c9'], [.68, '#e4c9a0'], [.74, '#c58a54'], [.86, '#9c5527']]), legCoat: '#bd8450', neck: { len: .48, up: 1.0, r0: .14, r1: .085 }, neckCoat: '#b97a45', head: { l: .4, r: .09, s: .055, down: .5, coat: '#b67641', snout: '#cda878' }, ear: { l: .18, w: .045, out: .7, up: .7 }, tail: .28, tuft: '#f3ead8', graze: 1.35, extras(g, P) { horn(g, P, '#3a2e26', .024, [[.035, .08, -.02, 1.2], [.1, .25, -.12, 1], [.19, .4, -.2, .8], [.13, .6, -.12, .15]]); } }),
  kudu: () => quadruped({ leg: .98, bh: .33, bw: .25, len: 1.65, legR: .08, smooth: 4, coat: (x, y, z) => mix3(Math.sin(z * 19) * Math.min(1, Math.max(0, (y - .95) * 6)), [[.8, '#8a6f56'], [.95, '#e0d4be']]), legCoat: '#a58566', neck: { len: .68, up: .85, r0: .23, r1: .13 }, mane: '#5a4635', head: { l: .56, r: .125, s: .08, down: .55, coat: '#80654e' }, ear: { l: .25, w: .08, out: .9, up: .5 }, tail: .5, tuft: '#efe6d4', graze: 1.2, extras(g, P) { const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12, a = t * 10; p.push([.06 + t * .3 + Math.cos(a) * .09 * Math.min(1, t * 4), .1 + t * .95, -.05 - t * .25 + Math.sin(a) * .09, 1.1 - t]); } horn(g, P, '#5b4a3a', .036, p); } }),
  baboon: () => quadruped({ leg: .46, bh: .19, bw: .16, len: .82, legR: .062, slope: .5, coat: '#7a6a48', legCoat: '#6d5d40', hoof: '#2a221b', neck: { len: .2, up: .6, r0: .17, r1: .14 }, head: { l: .4, r: .125, s: .068, down: .35, snout: '#3a2d26', nose: '#1f1815', noseAt: .76, wide: .9 }, ear: { l: .06, w: .045, out: .7, up: .4, round: .8 }, tail: .62, tailR: .026, tailOut: .8, graze: .35, extras(g, P, N, body, Y) { g.loft([[...P(0, -.02, -.26), .12, .13], [...P(0, 0, -.14), .175, .185], [...P(0, .01, -.03), .15, .16], [...P(0, .02, .04), .1, .11]], '#84734d', { sides: 11, smooth: 2 }); mirror(m => body.ball(m * .055, Y(-.5, .1), -.415, .055, '#9c5a50', { mask: 0 })); } }),
  warthog: () => quadruped({ coatSkin: 'hide', leg: .36, bh: .26, bw: .21, len: 1.1, legR: .06, coat: '#7b6759', mane: '#3b2a20', neck: { len: .2, up: .1, r0: .2, r1: .17 }, head: { l: .62, r: .165, s: .12, down: .5, muzzle: 1, nose: '#5b4a40' }, ear: { l: .14, w: .05, out: .5 }, tail: .35, tuft: '#2d211a', graze: .4, extras(g, P) { horn(g, P, '#f0e7d2', .024, [[.1, -.05, .4, 1], [.23, 0, .44, .9], [.25, .16, .42, .2]]); mirror(m => g.box(...P(m * .16, .02, .18), .07, .06, .09, '#66544a')); } }),
  ostrich() {
    const o = quadruped({ leg: 1.15, bh: .36, bw: .34, len: 1.05, legR: .07, coat: (x, y, z) => mix3(Math.max(-z * 2, (Math.abs(x) * 2 - z) * 1.2), [[.62, '#1d1a18'], [.8, '#e9e2d6']]), neck: { len: 1.15, up: 1.35, r0: .1, r1: .05 }, neckCoat: '#c79c86', head: { l: .3, r: .075, s: .035, down: .1, coat: '#b9907a', nose: '#c98f52', noseAt: .4 }, ear: { l: .01, w: .01 }, tail: .3, tailR: .1, tailCoat: '#f0eae0', tailOut: .9, legCoat: '#c79c86', hoof: '#a57f69', graze: 1.6 });
    o.legs = o.legs.slice(0, 2).map(l => ({ ...l, x: l.x * .6, z: -.05 })); return o;
  },
  crocodile() {
    const g = new Geo(), col = belly('#4b5433', '#b3a478', .1, .24);
    g.loft([[0, .16, -2.5, .015], [0, .2, -1.7, .1, .13], [0, .26, -.9, .24, .2], [0, .29, -.2, .38, .24], [0, .29, .5, .36, .22], [0, .28, .95, .25, .18]], col, { sides: 10, smooth: 4 });
    for (let i = 0; i < 17; i++) { const z = -2.2 + i * .19, y = i < 7 ? .27 + i * .04 : .52; mirror(m => g.box(m * (i < 6 ? .03 : .13), y, z, .06, .11, .13, '#3f482b', .2, .5)); }
    const head = new Geo({ plain: ['#f1ead6'] });
    head.loft([[0, .05, -.1, .23, .13], [0, .08, .15, .25, .13], [0, .04, .5, .15, .07], [0, .04, .95, .12, .06], [0, .05, 1.1, .1, .05]], '#56613c', { sides: 8, smooth: 2 });
    head.loft([[0, -.07, -.05, .21, .06], [0, -.07, .4, .15, .045], [0, -.05, 1.05, .1, .035]], '#a89c6e', { sides: 8 });
    mirror(m => { head.ball(m * .13, .2, .15, .075, '#4f5836'); head.ball(m * .165, .235, .18, .045, '#d9a51f', { mask: 2 }); for (let i = 0; i < 7; i++) head.box(m * (.145 - i * .005), -.02, .4 + i * .1, .02, .07, .03, '#f1ead6', .3, .3); });
    const legs = [[1, .62], [-1, .62], [1, -.72], [-1, -.72]].map(([m, z]) => { const l = new Geo(); l.loft([[0, .06, 0, .1], [m * .22, .02, 0, .085], [m * .3, -.18, .04, .055], [m * .33, -.24, .15, .07, .03]], '#4c5635', { sides: 6 }); return { geo: l.build(), x: m * .25, y: .26, z }; });
    return { skin: 'scale', body: g.build(), head: head.build(), pivot: [0, .28, .95], legs, graze: 0, hit: { y: .28, half: 1.2, r: .38, head: [0, .05, .4], hr: .3 }, radius: .8, length: 3.4 };
  }
};

const models = new Map();
/** Each species has a detailed mesh for close range (`near`) and a light one for distance (`far`). */
export function model(name) {
  if (!models.has(name)) {
    const build = (sides, rings) => { quality.sides = sides; quality.rings = rings; const m = builders[name](); quality.sides = quality.rings = 1; return m; }, far = build(.8, 1), near = build(1.6, 4);
    models.set(name, { ...near, near, far });
  }
  return models.get(name);
}

/** fear: runs from hunters. aggro: attacks on sight within this range. charge: attacks when crowded or wounded. */
export const SPECIES = {
  impala: { name: 'Impala', pts: 50, hp: 60, walk: 1.2, run: 13, fear: 26 },
  zebra: { name: 'Zebra', pts: 60, hp: 110, walk: 1.3, run: 13, fear: 24 },
  wildebeest: { name: 'Wildebeest', pts: 60, hp: 120, walk: 1.2, run: 12, fear: 24 },
  warthog: { name: 'Warthog', pts: 70, hp: 80, walk: 1.2, run: 10, fear: 20 },
  baboon: { name: 'Baboon', pts: 90, hp: 70, walk: 1.3, run: 9.5, fear: 15 },
  ostrich: { name: 'Ostrich', pts: 80, hp: 80, walk: 1.5, run: 15, fear: 28 },
  giraffe: { name: 'Giraffe', pts: 100, hp: 240, walk: 1.5, run: 11, fear: 22 },
  kudu: { name: 'Kudu', pts: 120, hp: 120, walk: 1.2, run: 13, fear: 32 },
  hyena: { name: 'Hyena', pts: 120, hp: 90, walk: 1.5, run: 9.6, aggro: 30, dmg: 8, reach: 1.7, danger: 'Hyena pack' },
  buffalo: { name: 'Buffalo', pts: 200, hp: 300, walk: 1.1, run: 10, charge: 13, dmg: 28, reach: 2.4, ram: 7, danger: 'Buffalo' },
  crocodile: { name: 'Crocodile', pts: 220, hp: 170, walk: .8, run: 9.5, aggro: 17, dmg: 34, reach: 2.6, danger: 'Crocodile' },
  hippo: { name: 'Hippo', pts: 220, hp: 340, walk: .9, run: 8.5, charge: 13, dmg: 38, reach: 2.7, ram: 8, danger: 'Hippo' },
  cheetah: { name: 'Cheetah', pts: 250, hp: 90, walk: 1.5, run: 18, fear: 34 },
  lion: { name: 'Lion', pts: 300, hp: 190, walk: 1.2, run: 10.5, aggro: 28, dmg: 17, reach: 2, danger: 'Lion pride' },
  leopard: { name: 'Leopard', pts: 300, hp: 120, walk: 1.3, run: 11, aggro: 15, dmg: 18, reach: 1.8, danger: 'Leopard', stalk: true },
  rhino: { name: 'Rhino', pts: 350, hp: 420, walk: 1, run: 11, charge: 18, dmg: 40, reach: 2.9, ram: 12, danger: 'Rhino' },
  elephant: { name: 'Elephant', pts: 400, hp: 560, walk: 1.2, run: 9.5, charge: 16, dmg: 48, reach: 3.6, ram: 14, danger: 'Elephant' }
};
export const HERDS = [
  ['impala', 11, -45, 55, 14], ['zebra', 9, 45, -45, 14], ['wildebeest', 12, -30, -110, 18], ['giraffe', 5, -95, 15, 16], ['warthog', 4, 38, 42, 6],
  ['elephant', 5, -150, -80, 15], ['buffalo', 9, 30, 150, 14], ['lion', 5, -120, 110, 9], ['hyena', 6, 25, -190, 8], ['ostrich', 5, -200, 30, 12],
  ['kudu', 5, -80, -190, 12], ['rhino', 2, -210, -170, 9], ['cheetah', 3, -190, 180, 7], ['hippo', 4, 'r', -70, 7], ['hippo', 4, 'r', 130, 7],
  ['lion', 4, 200, -40, 9], ['zebra', 8, 210, 80, 16], ['hyena', 6, 220, 170, 8], ['impala', 10, 190, -150, 15], ['elephant', 3, 240, 30, 12], ['rhino', 1, 230, -190, 5], ['wildebeest', 9, 140, 250, 14], ['giraffe', 4, 250, -100, 12],
  ...THICKETS.flatMap((t, i) => [['baboon', 8 + i % 3 * 2, t.x + t.r * .4, t.z - t.r * .3, 11], ['leopard', i % 2 ? 2 : 1, t.x - t.r * .35, t.z + t.r * .3, 9]]),
  ...[-230, -160, -110, -30, 5, 45, 85, 180, 240].map(z => ['crocodile', 1, 'r', z, 9])
];
