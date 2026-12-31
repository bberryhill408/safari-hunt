import * as THREE from '../lib/three.module.min.js';
import { texture } from './assets.js';
import { SIZE, roadMask } from './terrain.js';
export const weatherLight = { value: new THREE.Vector4(1, 1, 0, 0) };
export const wetness = { value: 0 };

export const time = { value: 0 },
  reach = { value: 1 },
  peek = { value: 3 },
  viewer = { value: new THREE.Vector3() };
export const SUN = new THREE.Vector3(-0.118, 0.22, 1.05).normalize();

/** Tiling noise. R soft fbm, G fine grain, B cell distance, A ridged fbm. */
function noiseTexture() {
  const N = 256,
    d = new Uint8Array(N * N * 4),
    rnd = (i, j, s) => {
      const q = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
      return q - Math.floor(q);
    };
  const val = (x, y, p, s) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let f = x - i,
      g = y - j;
    f = f * f * (3 - 2 * f);
    g = g * g * (3 - 2 * g);
    const h = (a, b) => rnd((((i + a) % p) + p) % p, (((j + b) % p) + p) % p, s);
    return (h(0, 0) * (1 - f) + h(1, 0) * f) * (1 - g) + (h(0, 1) * (1 - f) + h(1, 1) * f) * g;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let r = 0,
        a = 0,
        amp = 0.5,
        p = 4;
      for (let o = 0; o < 6; o++) {
        const q = val((x / N) * p, (y / N) * p, p, o);
        r += q * amp;
        a += (1 - Math.abs(q * 2 - 1)) * amp;
        amp *= 0.5;
        p *= 2;
      }
      const g = val(x / 2, y / 2, 128, 9) * 0.55 + rnd(x, y, 3) * 0.45,
        C = 16,
        cx = (x / N) * C,
        cy = (y / N) * C,
        ci = Math.floor(cx),
        cj = Math.floor(cy);
      let m1 = 9,
        m2 = 9;
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++) {
          const u = (ci + i + C) % C,
            w = (cj + j + C) % C,
            q = Math.hypot(ci + i + rnd(u, w, 5) - cx, cj + j + rnd(u, w, 6) - cy);
          if (q < m1) {
            m2 = m1;
            m1 = q;
          } else if (q < m2) m2 = q;
        }
      const k = (y * N + x) * 4;
      d[k] = Math.min(255, r * 260);
      d[k + 1] = g * 255;
      d[k + 2] = Math.min(255, (m2 - m1) * 255);
      d[k + 3] = Math.min(255, a * 260);
    }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const noiseMap = { value: noiseTexture() };

/** Photographic textures, filled in by `loadScenery` before any material is built. */
export const tex = {};
export async function loadScenery() {
  const list = {
    sky: ['sky.jpg'],
    soil: ['soil.jpg', 1],
    turf: ['turf.jpg', 1],
    litter: ['litter.jpg', 1],
    mud: ['mud.jpg', 1],
    soilN: ['soil_n.jpg', 1, 1],
    leaves: ['leaves.webp'],
    bush: ['bush.webp'],
    fern: ['fern.webp'],
    grass: ['grass.webp'],
    rock: ['rock.jpg', 1],
    rockN: ['rock_n.jpg', 1, 1],
    acacia0: ['acacia_bark0.jpg', 1],
    acacia1: ['acacia_bark1.jpg', 1],
    olive0: ['olive_bark0.jpg', 1],
    olive1: ['olive_bark1.jpg', 1],
  };
  await Promise.all(
    Object.entries(list).map(async ([k, [f, repeat, data]]) => {
      tex[k] = await texture(f, { repeat: !!repeat, color: !data, aniso: repeat ? 8 : 2 });
    }),
  );
  tex.sky.generateMipmaps = false;
  tex.sky.minFilter = THREE.LinearFilter;
  tex.sky.wrapS = THREE.RepeatWrapping;
}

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
  fur: [FUR + FURTEX, 0.82, 0.5],
  zebra: [
    FUR +
      `float s=q.x*50.+(n2.r-.5)*7.+sin(q.y*5.)*.9; float k=aa(.02,sin(s)+(n2.a-.5)*.5); col=mix(col,mix(vec3(.80,.76,.68),vec3(.035,.03,.028),k),M);` +
      FURTEX,
    0.8,
    0.4,
  ],
  leopard: [
    FUR +
      `vec3 c=cell(q/.082+(n2.r-.5)*1.1); float ring=(1.-aa(.44,c.x))*aa(.2,c.x)*step(.34,texture2D(uNoise,q*7.).r); col=mix(col,col*vec3(.72,.55,.42),(1.-aa(.3,c.x))*M*.8); col=mix(col,vec3(.03,.02,.015),ring*M);` +
      FURTEX,
    0.8,
    0.5,
  ],
  cheetah: [
    FUR + `vec3 c=cell(q/.058); col=mix(col,vec3(.03,.022,.016),(1.-aa(.27,c.x+(n2.r-.5)*.1))*M);` + FURTEX,
    0.8,
    0.5,
  ],
  hyena: [
    FUR +
      `vec3 c=cell(q/.105+(n2.r-.5)); col=mix(col,vec3(.045,.03,.02),(1.-smoothstep(.24,.42,c.x))*M*.85);` +
      FURTEX,
    0.92,
    0.4,
  ],
  giraffe: [
    FUR +
      `vec3 c=cell(q/.25+(n2.r-.5)*.5); col=mix(col,vec3(.70,.55,.34),(1.-aa(.1,c.y-c.x))*M); col*=mix(1.,.8+.5*c.z,M);` +
      FURTEX,
    0.82,
    0.4,
  ],
  hide: [
    FUR +
      `vec4 w=texture2D(uNoise,vec2(q.x*2.2,q.y*.8)), w2=texture2D(uNoise,q*3.); float cr=w2.a*.45+w.a*.55; col*=mix(1.,.42+.85*cr,M)*(.75+.5*n2.r); H=(cr*.02+w2.r*.012)*M;`,
    0.88,
    0.25,
  ],
  scale: [
    FUR +
      `vec3 c=cell(q/.052); float e=smoothstep(.0,.28,c.y-c.x); col*=mix(1.,.38+.72*e,M)*(.7+.6*n2.r); H=e*.016*M;`,
    0.5,
    0.2,
  ],
  bark: [
    `vec2 q=vAux.xy; vec4 n=texture2D(uNoise,vec2(q.y*1.6,q.x*.28)), n2=texture2D(uNoise,q*.5); col*=.38+.95*n.a*n.a+.35*n2.r; H=n.a*.07;`,
    0.95,
    0,
  ],
  rock: [
    `vec4 n=texture2D(uNoise,vObj.xz*.6+vObj.y*.37), n2=texture2D(uNoise,vObj.yx*.9+vObj.z*.21); col*=.5+.55*n.r+.45*n2.a; H=n.a*.09+n2.r*.05;`,
    0.95,
    0,
  ],
  cloth: [
    `vec2 q=vAux.xy; vec4 n=texture2D(uNoise,q*1.6), n2=texture2D(uNoise,q*14.); float M=step(.5,vAux.z)*step(vAux.z,1.5); col*=mix(1.,.62+.5*n.r+.24*n2.g,M); H=(n.r*.03+n2.g*.0012)*M;`,
    0.9,
    0.15,
  ],
  paint: [
    `vec4 n=texture2D(uNoise,vObj.xz*.5+vObj.y*.4), n2=texture2D(uNoise,vObj.zy*1.7+vObj.x); float d=smoothstep(.95,.2,vObj.y+(n.r-.5)*1.1)*.75+smoothstep(.55,.75,n2.r)*.18; col=mix(col,vec3(.42,.27,.13),clamp(d,0.,.85)*step(vAux.z,1.5)); roughnessFactorX=mix(.38,.95,d);`,
    0.4,
    0,
  ],
};
const cache = {};
/** Standard material with procedural surface detail driven by the `aux` attribute. */
export function surface(kind) {
  if (cache[kind]) return cache[kind];
  const [code, rough, rim] = COATS[kind],
    m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: rough,
      metalness: 0,
      envMapIntensity: kind === 'paint' ? 1 : 0.55,
    });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = noiseMap;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aux; varying vec3 vAux; varying vec3 vObj;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vObj=position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vAux; varying vec3 vObj; float roughnessFactorX=-1.;',
      )
      .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + COMMON)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n{ vec3 col=diffuseColor.rgb; ${code} diffuseColor.rgb=col; }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nif(roughnessFactorX>0.) roughnessFactor=roughnessFactorX; if(vAux.z>1.5) roughnessFactor=.12;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal=bumpN(normal,H,1./(1.+length(vViewPosition)*.05));',
      )
      .replace(
        '#include <opaque_fragment>',
        `float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); outgoingLight+=diffuseColor.rgb*rim*${rim.toFixed(2)}*vec3(1.,.86,.62);\n#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'surface-' + kind;
  return (cache[kind] = m);
}

export function groundMaterial() {
  const road = new THREE.DataTexture(roadMask(2048), 2048, 2048, THREE.RedFormat);
  road.minFilter = road.magFilter = THREE.LinearFilter;
  road.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uNoise: noiseMap,
      tRoad: { value: road },
      tRock: { value: tex.rock },
      uWet: wetness,
      tSoil: { value: tex.soil },
      tTurf: { value: tex.turf },
      tLit: { value: tex.litter },
      tMud: { value: tex.mud },
      tNor: { value: tex.soilN },
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aux; varying vec4 vAux; varying vec3 vObj;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vObj=position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec4 vAux; varying vec3 vObj; uniform sampler2D uNoise,tRoad,tRock,tSoil,tTurf,tLit,tMud,tNor; vec3 gN; float gK, mudSheen; uniform float uWet;
      // Two rotated scales hide the repeat of each photo texture.
      vec3 tile2(sampler2D t, vec2 p, float m){ return mix(texture2D(t,p*.36).rgb,texture2D(t,mat2(.8,.6,-.6,.8)*p*.095+.37).rgb,m); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      { vec2 p=vObj.xz; float dist=length(vViewPosition), m=mix(.32,.8,smoothstep(8.,55.,dist)); gK=1./(1.+dist*.05);
        vec4 a=texture2D(uNoise,p*.021), b=texture2D(uNoise,mat2(.8,.6,-.6,.8)*p*.11);
        vec3 soil=tile2(tSoil,p,m), turf=tile2(tTurf,p,m), lit=tile2(tLit,p,m), mud=texture2D(tMud,p*.3).rgb;
        float g=smoothstep(.3,.62,clamp(vAux.x+(a.r-.5)*1.5+(b.r-.5)*.9+(dot(turf,vec3(.33))-.12),0.,1.));
        vec3 c=mix(soil*vec3(1.55,1.32,1.05),turf*vec3(1.76,1.62,1.03),g); c=mix(c,lit*vec3(.95,.92,.8),smoothstep(.25,.6,vAux.z+(b.r-.5)*.5)); c=mix(c,mud*vec3(.42,.36,.3),smoothstep(.3,.7,vAux.y+(b.r-.5)*.4));
        float roadDist=texture2D(tRoad,p/${SIZE.toFixed(1)}+.5).r*5.;
        float side=roadDist+(a.r-.5)*.35+(b.r-.5)*.6;
        float width=1.-smoothstep(2.28,3.25,side);
        // Two parallel, slightly wandering tyre channels and a compacted crown.
        float lane=abs(roadDist-.92+(a.r-.5)*.27);
        float rut=1.-smoothstep(.14,.39,lane+(b.r-.5)*.08);
        float center=1.-smoothstep(.05,.64,roadDist);
        float stone=smoothstep(.24,.8,vAux.w+.28*(a.r-.5));
        vec3 gravel=tile2(tRock,p,m)*vec3(1.13,.96,.84);
        c=mix(c,gravel,stone*.81);
        vec3 sand=soil*vec3(1.95,1.41,.98);
        sand=mix(sand,gravel*1.4,stone*.72);
        sand=mix(sand,turf*vec3(1.32,1.05,.7),center*.42*smoothstep(.32,.66,a.r));
        sand*=1.-.34*rut-.14*center;
        sand*=mix(.84,1.16,b.r);
        c=mix(c,sand,width*(1.-.52*vAux.y));
        vec3 tint=diffuseColor.rgb/max(dot(diffuseColor.rgb,vec3(.33)),.02);
        float wet=smoothstep(.24,.74,uWet+.44*(a.r-.5)+.16*rut);
        diffuseColor.rgb=c*mix(vec3(1.),tint,.38*(1.-width))*(.69+.62*a.r)*(1.-.3*vAux.z*(1.-width))*(1.-.35*wet);
        gN=texture2D(tNor,p*.36).xyz*2.-1.;
        gK*=1.+rut*.35;
        mudSheen=max(wet,.58*vAux.y); }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(.95,.34,mudSheen);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gN.x,0.,-gN.y,0.)).xyz*.95*gK);',
      );
  };
  return m;
}

/** Alpha-cut foliage that sways in the wind. `fade` hides instances far from the player. */
export function foliage(tex, { sway = 0.05, fade = 0, glow = 0.3, thin = 1, grass = false } = {}) {
  const m = new THREE.MeshLambertMaterial({
    map: tex,
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: grass ? 0.36 : 0.42,
  });
  m.onBeforeCompile = (s) => {
    if (grass) {
      // Suppress the dark border picked up by lower mip levels on fine blades.
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec4 grassMap = texture2D(map,vMapUv);
        diffuseColor *= vec4(.19+.76*grassMap.rgb,grassMap.a);
        if (fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))) > smoothstep(uC*.2,uC*.4,vEye)) discard;`,
      );
    }
    s.uniforms.sky = weatherLight;
    s.uniforms.uT = time;
    s.uniforms.uP = viewer;
    s.uniforms.uR = reach;
    s.uniforms.uC = peek;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uT, uR; uniform vec4 sky; uniform vec3 uP; varying float vEye;',
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=position;
      #ifdef USE_INSTANCING
      vec3 o=instanceMatrix[3].xyz; ${fade ? `transformed*=1.-smoothstep(${(fade * 0.72).toFixed(1)},${fade.toFixed(1)},distance(o.xz,uP.xz)/uR);` : ''}
      float gust=sin(uT*.7+o.x*.05+o.z*.04)*.5+.9; vec2 w=vec2(sin(uT*1.9+o.x*.7+position.y*.6+position.x),cos(uT*1.5+o.z*.6+position.z));
      transformed.xz+=w*gust*(1.+sky.z)*${sway.toFixed(3)}*max(position.y,0.);
      #endif`,
      )
      .replace('#include <project_vertex>', '#include <project_vertex>\nvEye=length(mvPosition.xyz);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uC; uniform vec4 sky; varying float vEye;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>\nif(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))>smoothstep(uC*${(0.62 * thin).toFixed(2)},uC*${(1.02 * thin).toFixed(2)},vEye)) discard;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;',
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight+=diffuseColor.rgb*mix(.09,1.,sky.x)*vec3(1.,.92,.5)*${glow.toFixed(2)};\n#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `leaf-${grass}-${sway}-${fade}-${glow}-${thin}`;
  return m;
}

// Weather uniforms are shared with the river so its reflected skyline,
// solar disc and cloud movement always match the open sky.
const SKY = `
uniform sampler2D uNoise, uSky;
uniform float uT;
uniform vec3 uSun;
uniform vec4 sky;
vec3 skyColor(vec3 n) {
  float day=sky.x, amber=sky.y, cloud=sky.z, fog=sky.w;
  float y=max(n.y,0.), light=max(dot(n,uSun),0.);
  vec2 dir=normalize(n.xz+vec2(.00001));
  float sunward=.5+.5*dot(dir,normalize(uSun.xz));
  vec2 uv=vec2(.5986+(atan(n.x,-n.z)-atan(uSun.x,-uSun.z))/6.283185,
               1.-min(acos(clamp(n.y,-1.,1.))/1.76715,.93));
  vec3 photo=texture2D(uSky,uv).rgb;
  vec3 top=mix(vec3(.059,.278,.59),vec3(.062,.212,.37),amber);
  vec3 horizon=mix(vec3(1.,.94,.77),mix(vec3(.68,.4,.31),vec3(1.54,.52,.132),sunward),amber);
  vec3 color=mix(horizon,top,smoothstep(-.082,.43,y));
  color*=mix(.78,1.3,clamp(dot(photo,vec3(.35)),0.,1.));
  // Two octaves of moving projected cloud banks, lit along their edges.
  vec2 flow=dir*(1.-y)*.14/(y+.12)+vec2(.0018,.0006)*uT;
  vec4 cumulus=texture2D(uNoise,flow);
  float curls=texture2D(uNoise,flow*3.7-.001*uT).r;
  float bank=cumulus.r+.33*curls+cloud*.23;
  float mass=smoothstep(.69,.86,bank)*smoothstep(.065,.3,y);
  vec3 rim=mix(vec3(1.,.96,.85),vec3(1.7,.81,.36),amber);
  vec3 base=mix(vec3(.64,.7,.76),vec3(.42,.33,.35),amber);
  vec3 vapour=mix(rim,base,smoothstep(.72,.94,bank));
  color=mix(color,vapour,mass*.88);
  color=mix(color,vec3(.32,.41,.51)*(.56+.78*cumulus.r),cloud*.91);
  vec3 midnight=mix(vec3(.065,.102,.18),vec3(.006,.012,.047),smoothstep(0.,.52,y));
  if (day < .999) {
    vec2 starsUV=vec2(atan(n.x,-n.z)*84.,asin(clamp(n.y,-1.,1.))*84.);
    float star=texture2D(uNoise,(floor(starsUV)+.5)/256.).g;
    float sparkle=1.-smoothstep(.025,.15,length(fract(starsUV)-.5));
    midnight+=sparkle*smoothstep(.954,1.,star)*(1.-cloud)*smoothstep(.13,.32,y)*1.6;
  }
  color=mix(midnight,color,day);
  vec3 disc=mix(vec3(.4,.61,.99)*.13,mix(vec3(1.),vec3(1.,.52,.15),amber),day);
  color+=disc*(pow(light,14.)*.38+pow(light,105.)*1.6+pow(light,500.)*2.1
               +smoothstep(.99958,.99981,light)*7.)*(1.-cloud)*(1.-.65*mass);

  // Three angular ridgelines. Direction rather than world coordinates avoids
  // a seam at the panorama wrap and keeps distant silhouettes parallax free.
  if(y<.23) {
    vec4 ridge=texture2D(uNoise,dir*1.56);
    vec4 crag=texture2D(uNoise,dir*6.9);
    float farY=.024+ridge.r*.155+crag.r*.03+ridge.a*.028;
    float midY=.019+ridge.a*.104+crag.a*.021;
    float nearY=.011+ridge.b*.004+ridge.b*.021+crag.r*.022+ridge.r*.035;
    float valley=clamp(1.-smoothstep(.01,.15,y),0.,1.);
    vec3 haze=mix(vec3(.078,.12,.2),mix(horizon,vec3(.55,.61,.65),cloud),day);
    vec3 rock=mix(vec3(.017,.039,.078),mix(vec3(.14,.21,.27),vec3(.3,.166,.134),amber*sunward),day);
    vec3 ranges=mix(rock,haze,.4+.2*valley+.05*ridge.a);
    color=mix(color,ranges,1.-smoothstep(farY-.001,farY+.001,y));
    color=mix(color,mix(rock,haze,.12+.23*valley+.08*ridge.r),1.-smoothstep(midY-.001,midY+.001,y));
    color=mix(color,mix(rock,haze,.13*valley),1.-smoothstep(nearY-.001,nearY+.001,y));
    color=mix(color,haze,(1.-smoothstep(0.,.09,y))*.72);
  }
  return mix(color,mix(vec3(.08,.12,.19),vec3(.45,.5,.53),day),fog*.91);
}`;
const skyUniforms = () => ({
  uNoise: noiseMap,
  uSky: { value: tex.sky },
  uT: time,
  uSun: { value: SUN },
  sky: weatherLight,
});
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms(),
    vertexShader:
      'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      SKY +
      `varying vec3 d;void main(){gl_FragColor=vec4(skyColor(normalize(d)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
export function waterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `varying vec3 w; varying vec2 u; attribute vec2 uv2x;
      #include <fog_pars_vertex>
      void main(){u=uv2x;w=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader:
      SKY +
      `varying vec3 w; varying vec2 u; uniform vec3 wader;
      #include <fog_pars_fragment>
      void main(){ vec2 p=w.xz; vec4 a=texture2D(uNoise,p*.045+vec2(.006,.021)*uT),b=texture2D(uNoise,p*.13+vec2(-.018,.034)*uT),c=texture2D(uNoise,p*.021-vec2(0.,.008)*uT);
      vec3 V=normalize(cameraPosition-w); float far=1./(1.+distance(cameraPosition,w)*.03);
      vec3 n=normalize(vec3((a.r-.5)*.55+(b.r-.5)*.7*far,1.,(a.a-.5)*.4+(b.a-.5)*.6*far));
      vec2 offset=p-wader.xz;
      float radius=length(offset);
      float ripple=sin(radius*12.-uT*5.)*(1.-smoothstep(.35,2.65,radius));
      n=normalize(n+vec3(offset.x,0.,offset.y)*ripple*.16);
      float F=.055+.85*pow(1.-max(dot(n,V),0.),4.); vec3 r=reflect(-V,n); r.y=abs(r.y)+.02; r=normalize(r); vec3 refl=skyColor(r)*vec3(.62,.66,.66);
      float bank=1.-smoothstep(.30,.47,abs(u.x-.5)); refl=mix(vec3(.13,.17,.07),refl,smoothstep(.02,.2,r.y+(a.r-.5)*.12+bank*.12));
      vec3 deep=mix(vec3(.17,.15,.07),vec3(.035,.085,.07),bank)*(.8+.5*c.r); vec3 col=mix(deep,refl,clamp(F*1.1,0.,1.)); col*=mix(.32,1.,sky.x); col+=vec3(1.,.8,.5)*pow(max(dot(r,uSun),0.),240.)*3.*(1.-sky.z)*sky.x;
      float foam=smoothstep(.36,.42,abs(u.x-.5)+(b.r-.5)*.09)*smoothstep(.5,.75,b.a); col=mix(col,vec3(.75,.7,.58),foam*.35);
      gl_FragColor=vec4(col,mix(.72,.94,bank));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
    onBeforeCompile(s) {
      Object.assign(s.uniforms, skyUniforms(), { wader: viewer });
    },
  });
}
/** Soft dark discs that ground objects where real shadows are too faint. */
export function contactMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader:
      'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 u;void main(){float d=length(u);gl_FragColor=vec4(.05,.03,.01,.5*(1.-smoothstep(.1,1.,d)));}',
  });
}
/** Scanned rock: photo texture and normal map. */
export const rockMaterial = () =>
  new THREE.MeshStandardMaterial({ map: tex.rock, normalMap: tex.rockN, roughness: 0.92 });
export const barkMaterial = (map) =>
  new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95, color: '#fff2e0' });
