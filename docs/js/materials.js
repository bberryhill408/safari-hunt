import * as THREE from '../lib/three.module.min.js';

export const time = { value: 0 }, reach = { value: 1 }, peek = { value: 3 }, viewer = { value: new THREE.Vector3() };
export const SUN = new THREE.Vector3(-.62, .5, .56).normalize();

/** Tiling noise. R soft fbm, G fine grain, B cell distance, A ridged fbm. */
function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), rnd = (i, j, s) => { const q = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); };
  const val = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const h = (a, b) => rnd(((i + a) % p + p) % p, ((j + b) % p + p) % p, s); return (h(0, 0) * (1 - f) + h(1, 0) * f) * (1 - g) + (h(0, 1) * (1 - f) + h(1, 1) * f) * g; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let r = 0, a = 0, amp = .5, p = 4; for (let o = 0; o < 6; o++) { const q = val(x / N * p, y / N * p, p, o); r += q * amp; a += (1 - Math.abs(q * 2 - 1)) * amp; amp *= .5; p *= 2; }
    const g = val(x / 2, y / 2, 128, 9) * .55 + rnd(x, y, 3) * .45, C = 16, cx = x / N * C, cy = y / N * C, ci = Math.floor(cx), cj = Math.floor(cy); let m1 = 9, m2 = 9;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const u = (ci + i + C) % C, w = (cj + j + C) % C, q = Math.hypot(ci + i + rnd(u, w, 5) - cx, cj + j + rnd(u, w, 6) - cy); if (q < m1) { m2 = m1; m1 = q; } else if (q < m2) m2 = q; }
    const k = (y * N + x) * 4; d[k] = Math.min(255, r * 260); d[k + 1] = g * 255; d[k + 2] = Math.min(255, (m2 - m1) * 255); d[k + 3] = Math.min(255, a * 260);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const noiseMap = { value: noiseTexture() };

const COMMON = `
uniform sampler2D uNoise; float H = 0.;
vec3 bumpN(vec3 n, float h, float k){ vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(det)*n-g); }
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
vec3 cell(vec2 p){ vec2 i=floor(p), f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y), o=h2(i+g)*.8+.1; float d=length(g+o-f); if(d<a){b=a;a=d;id=o.x;}else if(d<b)b=d; } return vec3(a,b,id); }
float aa(float e, float x){ float w=fwidth(x)*.9+.0001; return smoothstep(e-w,e+w,x); }
`;
const FUR = `vec2 q=vAux.xy; vec4 n=texture2D(uNoise,vec2(q.x*1.1,q.y*5.5)), n2=texture2D(uNoise,q*.9+.3), n3=texture2D(uNoise,vec2(q.x*4.,q.y*18.)); float M=step(.5,vAux.z)*step(vAux.z,1.5);`;
const FURTEX = `col*=mix(1.,.66+.34*n.r+.38*n3.r,M)*(.82+.36*n2.r); H=(n.r*.6+n3.r*.5)*.012*M;`;
const COATS = {
  fur: [FUR + FURTEX, .82, .5],
  zebra: [FUR + `float s=q.x*50.+(n2.r-.5)*7.+sin(q.y*5.)*.9; float k=aa(.02,sin(s)+(n2.a-.5)*.5); col=mix(col,mix(vec3(.80,.76,.68),vec3(.035,.03,.028),k),M);` + FURTEX, .8, .4],
  leopard: [FUR + `vec3 c=cell(q/.082+(n2.r-.5)*1.1); float ring=(1.-aa(.44,c.x))*aa(.2,c.x)*step(.34,texture2D(uNoise,q*7.).r); col=mix(col,col*vec3(.72,.55,.42),(1.-aa(.3,c.x))*M*.8); col=mix(col,vec3(.03,.02,.015),ring*M);` + FURTEX, .8, .5],
  cheetah: [FUR + `vec3 c=cell(q/.058); col=mix(col,vec3(.03,.022,.016),(1.-aa(.27,c.x+(n2.r-.5)*.1))*M);` + FURTEX, .8, .5],
  hyena: [FUR + `vec3 c=cell(q/.105+(n2.r-.5)); col=mix(col,vec3(.045,.03,.02),(1.-smoothstep(.24,.42,c.x))*M*.85);` + FURTEX, .92, .4],
  giraffe: [FUR + `vec3 c=cell(q/.25+(n2.r-.5)*.5); col=mix(col,vec3(.70,.55,.34),(1.-aa(.1,c.y-c.x))*M); col*=mix(1.,.8+.5*c.z,M);` + FURTEX, .82, .4],
  hide: [FUR + `vec4 w=texture2D(uNoise,vec2(q.x*2.2,q.y*.8)), w2=texture2D(uNoise,q*3.); float cr=w2.a*.45+w.a*.55; col*=mix(1.,.42+.85*cr,M)*(.75+.5*n2.r); H=(cr*.02+w2.r*.012)*M;`, .88, .25],
  scale: [FUR + `vec3 c=cell(q/.052); float e=smoothstep(.0,.28,c.y-c.x); col*=mix(1.,.38+.72*e,M)*(.7+.6*n2.r); H=e*.016*M;`, .5, .2],
  bark: [`vec2 q=vAux.xy; vec4 n=texture2D(uNoise,vec2(q.y*1.6,q.x*.28)), n2=texture2D(uNoise,q*.5); col*=.38+.95*n.a*n.a+.35*n2.r; H=n.a*.07;`, .95, 0],
  rock: [`vec4 n=texture2D(uNoise,vObj.xz*.6+vObj.y*.37), n2=texture2D(uNoise,vObj.yx*.9+vObj.z*.21); col*=.5+.55*n.r+.45*n2.a; H=n.a*.09+n2.r*.05;`, .95, 0],
  cloth: [`vec2 q=vAux.xy; vec4 n=texture2D(uNoise,q*1.6), n2=texture2D(uNoise,q*14.); float M=step(.5,vAux.z)*step(vAux.z,1.5); col*=mix(1.,.62+.5*n.r+.24*n2.g,M); H=(n.r*.03+n2.g*.0012)*M;`, .9, .15],
  paint: [`vec4 n=texture2D(uNoise,vObj.xz*.5+vObj.y*.4), n2=texture2D(uNoise,vObj.zy*1.7+vObj.x); float d=smoothstep(.95,.2,vObj.y+(n.r-.5)*1.1)*.75+smoothstep(.55,.75,n2.r)*.18; col=mix(col,vec3(.42,.27,.13),clamp(d,0.,.85)*step(vAux.z,1.5)); roughnessFactorX=mix(.38,.95,d);`, .4, 0]
};
const cache = {};
/** Standard material with procedural surface detail driven by the `aux` attribute. */
export function surface(kind) {
  if (cache[kind]) return cache[kind];
  const [code, rough, rim] = COATS[kind], m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, envMapIntensity: kind === 'paint' ? 1 : .55 });
  m.onBeforeCompile = s => {
    s.uniforms.uNoise = noiseMap;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aux; varying vec3 vAux; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vObj=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAux; varying vec3 vObj; float roughnessFactorX=-1.;')
      .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 col=diffuseColor.rgb; ${code} diffuseColor.rgb=col; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(roughnessFactorX>0.) roughnessFactor=roughnessFactorX; if(vAux.z>1.5) roughnessFactor=.12;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=bumpN(normal,H,1./(1.+length(vViewPosition)*.05));')
      .replace('#include <opaque_fragment>', `float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); outgoingLight+=diffuseColor.rgb*rim*${rim.toFixed(2)}*vec3(1.,.86,.62);\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'surface-' + kind;
  return cache[kind] = m;
}

export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96, envMapIntensity: .5 });
  m.onBeforeCompile = s => {
    s.uniforms.uNoise = noiseMap;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aux; varying vec3 vAux; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vObj=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAux; varying vec3 vObj;').replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + COMMON)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p=vObj.xz; float dist=length(vViewPosition), near=1./(1.+dist*.035);
        vec4 a=texture2D(uNoise,p*.021), b=texture2D(uNoise,mat2(.8,.6,-.6,.8)*p*.11), c=texture2D(uNoise,p*.55), e=texture2D(uNoise,mat2(.6,.8,-.8,.6)*p*2.3);
        float grass=clamp(vAux.x+(a.r-.5)*1.5+(b.r-.5)*.9,0.,1.);
        vec3 soil=diffuseColor.rgb*vec3(1.02,.83,.66)*(.62+.4*c.r+.42*b.r); soil=mix(soil,soil*1.5,smoothstep(.62,.8,e.g)*.3*near);
        vec3 turf=diffuseColor.rgb*(.55+.45*b.r+.55*mix(.5,e.a,near)); turf=mix(turf,turf*vec3(1.35,1.22,.86),smoothstep(.45,.7,c.a)*.5);
        diffuseColor.rgb=mix(soil,turf,smoothstep(.3,.62,grass));
        float crack=smoothstep(.0,.13,texture2D(uNoise,p*.16).b); diffuseColor.rgb*=mix(1.,.62+.38*crack,vAux.y*near);
        diffuseColor.rgb*=1.-.55*vAux.z*(.7+.6*b.r)*.8;
        float peb=smoothstep(.72,.8,e.r)*(1.-grass); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.36,.29),peb*.6*near);
        H=(c.r*.10+e.a*.035+peb*.03+crack*.05*vAux.y)*near; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=bumpN(normal,H,1.);');
  };
  return m;
}

/** Turns a canvas into a texture whose transparent texels keep the average leaf colour, so mipmaps have no dark fringe. */
function cutout(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, size);
  const im = g.getImageData(0, 0, size, size), d = im.data, s = [0, 0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; s[3]++; }
  const out = new Uint8Array(d.length); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, o = ((size - 1 - y) * size + x) * 4, f = d[i + 3] / 255; for (let k = 0; k < 3; k++) out[o + k] = d[i + k] * f + s[k] / s[3] * (1 - f); out[o + 3] = Math.min(255, d[i + 3] * 1.15); }
  const t = new THREE.DataTexture(out, size, size); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}
const R = (a, b) => a + Math.random() * (b - a), straw = (l, w = 0) => `rgb(${l + w | 0},${l + w * .5 | 0},${l * .9 | 0})`, grey = (l, w = 0) => `rgb(${l + w | 0},${l + w * .4 | 0},${l * .72 | 0})`;
export const leafTexture = {
  broad: () => cutout(256, (g, S) => { for (let i = 0; i < 95; i++) { const a = R(0, 6.28), r = Math.sqrt(Math.random()) * S * .38, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, l = R(16, 27), f = a + R(-.9, .9); g.save(); g.translate(x, y); g.rotate(f); const q = 105 + i * 1.3 + R(-22, 22); g.fillStyle = grey(q, R(-10, 14)); g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * .62, l, 0); g.quadraticCurveTo(0, l * .62, -l, 0); g.fill(); g.strokeStyle = grey(q + 32); g.lineWidth = 1.4; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l * .8, 0); g.stroke(); g.restore(); } }),
  fine: () => cutout(256, (g, S) => { for (let i = 0; i < 46; i++) { const a = R(0, 6.28), r = Math.sqrt(Math.random()) * S * .34, L = R(30, 50); g.save(); g.translate(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); g.rotate(a + R(-1, 1)); const q = 110 + i * 2.4 + R(-20, 20); g.fillStyle = grey(q, R(-5, 18)); for (let k = 0; k < 10; k++) for (const s of [1, -1]) { g.beginPath(); g.ellipse(-L / 2 + k * L / 9, s * 6.5, 3, 7.5, s * -.5, 0, 7); g.fill(); } g.strokeStyle = '#7a6040'; g.lineWidth = 2; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke(); g.restore(); } }),
  grass: () => cutout(256, (g, S) => { for (let i = 0; i < 30; i++) { const x = R(S * .12, S * .88), h = R(S * .45, S * .97), b = (x - S / 2) * .35 + R(-30, 30), w = R(2.6, 5), q = R(120, 215), k = g.createLinearGradient(0, S, 0, S - h); k.addColorStop(0, straw(q * .8)); k.addColorStop(.45, straw(q * .9)); k.addColorStop(1, straw(q, 12)); g.fillStyle = k; g.beginPath(); const B = S - R(0, 34) * (Math.abs(x / S - .5) * 2.4 + .25); g.moveTo(x - w * .5, B); g.quadraticCurveTo(x - w * .5, S - h * .6, x + b, S - h); g.quadraticCurveTo(x + w * .9, S - h * .55, x + w * .5, B); g.fill(); if (i % 4 === 0) { g.fillStyle = straw(205, 14); for (let e = 0; e < 5; e++) { g.beginPath(); g.ellipse(x + b * (1 - e * .05), S - h + e * 6 + 4, 3, 6, b * .01, 0, 7); g.fill(); } } } }),
  frond: () => cutout(256, (g, S) => { for (let i = 0; i < 11; i++) { const a = -Math.PI / 2 + (i - 5) * .27 + R(-.06, .06), L = S * R(.72, .95), q = 105 + R(0, 70); g.save(); g.translate(S / 2, S); g.rotate(a); for (let k = 3; k < 26; k++) { const x = k / 26 * L, l = Math.sin(k / 26 * 3) * 24 + 3; g.strokeStyle = grey(q + k * 1.5); g.lineWidth = 4.2; for (const s of [1, -1]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + l * .55, s * l); g.stroke(); } } g.strokeStyle = grey(q + 35); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); g.restore(); } })
};
/** Alpha-cut foliage that sways in the wind. `fade` hides instances far from the player. */
export function foliage(tex, { sway = .05, fade = 0, glow = .3, thin = 1 } = {}) {
  const m = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide, alphaTest: .38, alphaToCoverage: true });
  m.onBeforeCompile = s => {
    s.uniforms.uT = time; s.uniforms.uP = viewer; s.uniforms.uR = reach; s.uniforms.uC = peek;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uR; uniform vec3 uP; varying float vEye;').replace('#include <begin_vertex>', `vec3 transformed=position;
      #ifdef USE_INSTANCING
      vec3 o=instanceMatrix[3].xyz; ${fade ? `transformed*=1.-smoothstep(${(fade * .72).toFixed(1)},${fade.toFixed(1)},distance(o.xz,uP.xz)/uR);` : ''}
      float gust=sin(uT*.7+o.x*.05+o.z*.04)*.5+.9; vec2 w=vec2(sin(uT*1.9+o.x*.7+position.y*.6+position.x),cos(uT*1.5+o.z*.6+position.z));
      transformed.xz+=w*gust*${sway.toFixed(3)}*max(position.y,0.);
      #endif`).replace('#include <project_vertex>', '#include <project_vertex>\nvEye=length(mvPosition.xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uC; varying float vEye;').replace('#include <map_fragment>', `#include <map_fragment>\nif(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))>smoothstep(uC*${(.62 * thin).toFixed(2)},uC*${(1.02 * thin).toFixed(2)},vEye)) discard;`).replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;').replace('#include <opaque_fragment>', `outgoingLight+=diffuseColor.rgb*vec3(1.,.9,.55)*${glow.toFixed(2)};\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `leaf-${sway}-${fade}-${glow}-${thin}`;
  return m;
}

const SKY = `uniform sampler2D uNoise; uniform float uT; uniform vec3 uSun;
vec3 skyColor(vec3 n){ float h=max(n.y,0.), s=max(dot(n,uSun),0.); vec3 c=mix(vec3(.93,.72,.47),vec3(.30,.52,.78),smoothstep(0.,.2,h)); c=mix(c,vec3(.07,.21,.50),smoothstep(.18,.9,h)); return c+vec3(1.,.62,.28)*(pow(s,7.)*.32+pow(s,70.)*.5); }
vec4 clouds(vec3 n){ if(n.y<.015) return vec4(0.); vec2 p=n.xz/(n.y+.16)*.085+uT*.0011; float d=texture2D(uNoise,p).r*.62+texture2D(uNoise,p*3.1+.4).r*.28+texture2D(uNoise,p*9.).r*.1, l=texture2D(uNoise,p+uSun.xz*.018).r*.62+texture2D(uNoise,p*3.1+.4+uSun.xz*.04).r*.28; float a=smoothstep(.54,.72,d)*smoothstep(.015,.16,n.y); return vec4(mix(vec3(1.,.93,.82),vec3(.58,.56,.62),clamp((l-.36)*3.2,0.,1.)),a*.92); }`;
export function skyMaterial() {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uNoise: noiseMap, uT: time, uSun: { value: SUN } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: SKY + `varying vec3 d;void main(){vec3 n=normalize(d),c=skyColor(n);vec4 k=clouds(n);c=mix(c,k.rgb*1.05,k.a);c+=vec3(6.,4.6,3.)*smoothstep(.9985,.9993,dot(n,uSun))*(1.-k.a*.8);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
}
export function waterMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `varying vec3 w; varying vec2 u; attribute vec2 uv2x;
      #include <fog_pars_vertex>
      void main(){u=uv2x;w=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: SKY + `varying vec3 w; varying vec2 u;
      #include <fog_pars_fragment>
      void main(){ vec2 p=w.xz; vec4 a=texture2D(uNoise,p*.045+vec2(.006,.021)*uT),b=texture2D(uNoise,p*.13+vec2(-.018,.034)*uT),c=texture2D(uNoise,p*.021-vec2(0.,.008)*uT);
      vec3 V=normalize(cameraPosition-w); float far=1./(1.+distance(cameraPosition,w)*.03);
      vec3 n=normalize(vec3((a.r-.5)*.55+(b.r-.5)*.7*far,1.,(a.a-.5)*.4+(b.a-.5)*.6*far));
      float F=.04+.96*pow(1.-max(dot(n,V),0.),4.); vec3 r=reflect(-V,n); r.y=abs(r.y)+.02; r=normalize(r); vec4 k=clouds(r); vec3 refl=mix(skyColor(r),k.rgb,k.a*.8);
      float bank=1.-smoothstep(.30,.47,abs(u.x-.5)); refl=mix(vec3(.13,.17,.07),refl,smoothstep(.02,.2,r.y+(a.r-.5)*.12+bank*.12));
      vec3 deep=mix(vec3(.17,.15,.07),vec3(.035,.085,.07),bank)*(.8+.5*c.r); vec3 col=mix(deep,refl,clamp(F*1.1,0.,1.)); col+=vec3(1.,.8,.5)*pow(max(dot(r,uSun),0.),240.)*3.;
      float foam=smoothstep(.36,.42,abs(u.x-.5)+(b.r-.5)*.09)*smoothstep(.5,.75,b.a); col=mix(col,vec3(.75,.7,.58),foam*.35);
      gl_FragColor=vec4(col,mix(.72,.94,bank));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`, onBeforeCompile(s) { Object.assign(s.uniforms, { uNoise: noiseMap, uT: time, uSun: { value: SUN } }); } });
}
/** Soft dark discs that ground objects where real shadows are too faint. */
export function contactMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){float d=length(u);gl_FragColor=vec4(.05,.03,.01,.5*smoothstep(1.,.1,d));}' });
}
