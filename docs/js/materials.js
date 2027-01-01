import * as THREE from '../lib/three.module.min.js';
import { texture } from './assets.js';
import { SIZE, roadMask } from './terrain.js';
export const weatherLight = { value: new THREE.Vector4(1, 1, 0, 0) };
export const wetness = { value: 0 };

export const time = { value: 0 },
  reach = { value: 1 },
  peek = { value: 3 },
  groundFocus = { value: new THREE.Vector3() },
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
    sky: ['kloofendal.jpg'],
    hills: ['golden-gate.jpg'],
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
  // Avoid a high-LOD seam where atan wraps from +pi to -pi.
  tex.sky.generateMipmaps = tex.hills.generateMipmaps = false;
  tex.sky.minFilter = tex.hills.minFilter = THREE.LinearFilter;
  tex.sky.wrapS = tex.hills.wrapS = THREE.RepeatWrapping;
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
  ostrich: [
    FUR +
      FURTEX +
      `
    float leg=1.-smoothstep(.88,1.12,vObj.y);
    float scaleLines=sin(q.x*405.+n.r*3.)*(1.-smoothstep(.003,.012,fwidth(q.x)));
    col*=1.+M*((n.g-.5)*.7+(n2.a-.5)*.32+leg*.105*scaleLines);
    H+=M*leg*.0014*scaleLines;`,
    0.83,
    0.19,
  ],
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
    `vec2 q=vAux.xy; vec4 n=texture2D(uNoise,q*1.6), n2=texture2D(uNoise,q*14.); float M=step(.5,vAux.z)*step(vAux.z,1.5);
      vec4 stain=texture2D(uNoise,vObj.xz*.22+vObj.y*.04);
      float fold=sin(49.*q.x+3.*n.r+q.y*1.7)*smoothstep(1.65,2.95,q.y);
      float oxide=smoothstep(.32,.71,stain.r+.28*stain.a);
      col*=mix(1.,.48+.48*n.r+.18*n2.g+.18*oxide+.048*fold,M);
      H=(n.r*.04+n2.g*.0012+.004*fold)*M;`,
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
      uTime: time,
      uSkyLight: weatherLight,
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
      varying vec4 vAux; varying vec3 vObj; uniform sampler2D uNoise,tRoad,tRock,tSoil,tTurf,tLit,tMud,tNor; vec3 gN; float gK, mudSheen; uniform float uWet, uTime; uniform vec4 uSkyLight;
      // Two rotated scales hide the repeat of each photo texture.
      vec3 tile2(sampler2D t, vec2 p, float m){ return mix(texture2D(t,p*.36).rgb,texture2D(t,mat2(.8,.6,-.6,.8)*p*.095+.37).rgb,m); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      { vec2 p=vObj.xz; float dist=length(vViewPosition)*mix(1.,.09,vOptic), m=mix(.32,.8,smoothstep(8.,55.,dist)); gK=1./(1.+dist*.05);
        vec4 a=texture2D(uNoise,p*.021), b=texture2D(uNoise,mat2(.8,.6,-.6,.8)*p*.11);
        vec3 soil=tile2(tSoil,p,m), turf=tile2(tTurf,p,m), lit=tile2(tLit,p,m), mud=texture2D(tMud,p*.3).rgb;
        float g=smoothstep(.3,.62,clamp(vAux.x+(a.r-.5)*1.5+(b.r-.5)*.9+(dot(turf,vec3(.33))-.12),0.,1.));
        vec3 c=mix(soil*vec3(1.87,1.91,1.56),turf*vec3(.91,.97,.76),g); c=mix(c,lit*vec3(.95,.92,.8),smoothstep(.25,.6,vAux.z+(b.r-.5)*.5)); c=mix(c,mud*vec3(.47,.45,.32),smoothstep(.3,.7,vAux.y+(b.r-.5)*.4));
        // Sand alternates with damp silt and exposed roots along the bank.
        float waterline=1.-smoothstep(-1.1,-.48,vObj.y+.25*(b.r-.5));
        c*=1.-vec3(.58,.51,.42)*waterline;
        float roadDist=texture2D(tRoad,p/${SIZE.toFixed(1)}+.5).r*5.;
        float side=roadDist+(a.r-.5)*.92+(b.r-.5)*1.1;
        float width=1.-smoothstep(2.28,3.25,side);
        // Two parallel, slightly wandering tyre channels and a compacted crown.
        float lane=abs(roadDist-.92+(a.r-.5)*.27);
        float rut=1.-smoothstep(.14,.39,lane+(b.r-.5)*.08);
        float center=1.-smoothstep(.05,.64,roadDist);
        float stone=smoothstep(.24,.8,vAux.w+.28*(a.r-.5));
        vec3 gravel=tile2(tRock,p,m)*vec3(1.13,.96,.84);
        c=mix(c,gravel,stone*.81);
        vec3 sand=soil*vec3(2.43,2.23,1.47);
        sand=mix(sand,gravel*1.4,stone*.72);
        sand=mix(sand,turf*vec3(1.32,1.05,.7),center*.42*smoothstep(.32,.66,a.r));
        sand*=1.-(.23+.23*a.a)*rut-.095*center;
        sand*=mix(.84,1.16,b.r);
        c=mix(c,sand,width*(1.-.52*vAux.y));
        vec3 tint=diffuseColor.rgb/max(dot(diffuseColor.rgb,vec3(.33)),.02);
        float wet=smoothstep(.24,.74,uWet+.44*(a.r-.5)+.16*rut);
        diffuseColor.rgb=c*mix(vec3(1.),tint,.38*(1.-width))*(.57+.68*a.r)*(1.-.3*vAux.z*(1.-width))*(1.-.35*wet);
        gN=texture2D(tNor,p*.36).xyz*2.-1.;
        // Shallow granular relief catches grazing sunlight on the road.
        vec2 crumb=texture2D(tNor,mat2(.6,.8,-.8,.6)*p*1.12).xy*2.-1.;
        gN.xy+=crumb*(.53+.32*width)*gK;
        gK*=.82+rut*.25;
        #ifdef TONE_MAPPING
          float cover=texture2D(uNoise,p*.0027+vec2(.0005,.00022)*uTime).r;
          diffuseColor.rgb*=1.-vec3(.32,.27,.17)*smoothstep(.52,.79,cover)*uSkyLight.x*(1.-uSkyLight.z);
        #endif
        mudSheen=max(wet,max(.58*vAux.y,waterline)); }`,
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
export function foliage(
  tex,
  {
    sway = 0.05,
    fade = 0,
    glow = 0.3,
    thin = 1,
    grass = false,
    far = false,
    canopy = false,
    anchor = viewer,
  } = {},
) {
  const m = new THREE.MeshLambertMaterial({
    map: tex,
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: grass ? 0.31 : 0.42,
    alphaToCoverage: grass || canopy,
  });
  m.onBeforeCompile = (s) => {
    if (grass) {
      // Compensate for transparent texels in the smaller mip levels.
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec4 blade=texture2D(map,vMapUv);
        diffuseColor.a *= blade.a*(1.+.38*smoothstep(9.,45.,vEye));
        float straw=dot(blade.rgb,vec3(.36,.51,.13))/max(.32,blade.a);
        diffuseColor.rgb *= (.12+.79*min(1.,straw))*mix(vec3(.77,.71,.62),vec3(.98,.97,.91),vMapUv.y);
        if (fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))) > smoothstep(uC*.2,uC*.4,vEye)) discard;`,
      );
    }
    s.uniforms.sky = weatherLight;
    s.uniforms.uT = time;
    s.uniforms.uP = anchor;
    s.uniforms.uSun = { value: SUN };
    s.uniforms.uR = reach;
    s.uniforms.uC = peek;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uT, uR; uniform vec4 sky; uniform vec3 uP, uSun; varying float vEye;',
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=position;
      #ifdef USE_INSTANCING
      vec3 o=instanceMatrix[3].xyz;
      ${
        fade
          ? `float range=distance(o.xz,uP.xz)/uR;
             transformed*=1.-smoothstep(${(fade * 0.72).toFixed(1)},${fade.toFixed(1)},range);`
          : ''
      }
      ${grass ? 'float optic=smoothstep(2.,14.,projectionMatrix[1][1]);' : ''}
      ${
        far
          ? `// Avoid flat, full-width strips behind the animal in a narrow lens.
        transformed*=smoothstep(mix(15.,5.,optic),mix(29.,24.,optic),range);
        transformed.xz*=1.-optic*(.35+.24*fract(dot(o.xz,vec2(.74,.23))));
        transformed.y*=1.-optic*(.23+.34*fract(dot(o.xz,vec2(.551,.379))));`
          : grass
            ? 'transformed.y*=1.-optic*.38;'
            : ''
      }
      float gust=sin(uT*1.34-o.x*.37-o.z*.2)*.52+.6;
      vec2 wind=vec2(.84,.36)*gust+.28*vec2(sin(uT*2.6+o.z+position.y),cos(uT*2.1+o.x+position.x));
      transformed.xz+=vec2(dot(wind,instanceMatrix[0].xz),dot(wind,instanceMatrix[2].xz))
        *(1.+sky.z)*${sway.toFixed(3)}*max(transformed.y,0.);
      ${
        grass
          ? `vMapUv.x=vMapUv.x*${far ? '2.' : '1.'}+.25*floor(4.*fract(dot(o.xz,vec2(.73,.569))));
             float transmission=max(0.,dot(normalize(o-cameraPosition),uSun));
             vColor.rgb*=1.+vec3(.39,.27,.12)*sky.x*(1.-sky.z)*transmission*transmission*position.y;`
          : ''
      }
      ${
        canopy
          ? `float crown=smoothstep(.7,4.9,position.y);
             float patchLight=sin(position.x*2.9+position.z*3.1+o.x)*sin(position.y*3.2+o.z);
             vColor.rgb*=mix(vec3(.68,.79,.91),vec3(1.07,1.09,1.05),crown)+.13*patchLight;`
          : ''
      }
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
        `${far ? 'diffuseColor*=texture2D(map,vMapUv,1.25*vOptic);' : '#include <map_fragment>'}\nif(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))>smoothstep(uC*${(0.62 * thin).toFixed(2)},uC*${(1.02 * thin).toFixed(2)},vEye)) discard;`,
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
  m.customProgramCacheKey = () => `leaf-${grass}-${far}-${canopy}-${sway}-${fade}-${glow}-${thin}`;
  return m;
}

// Weather uniforms are shared with the river so its reflected skyline,
// solar disc and cloud movement always match the open sky.
const SKY = `
uniform sampler2D uNoise, uSky, uHills;
uniform float uT;
uniform vec3 uSun;
uniform vec4 sky;
vec3 skyColor(vec3 n) {
  float daylight=sky.x, amber=sky.y, cloud=sky.z, fog=sky.w;
  float y=clamp(n.y,0.,1.), light=max(dot(n,uSun),0.);
  vec2 dir=normalize(n.xz+vec2(.00001));
  float sunward=.5+.5*dot(dir,normalize(uSun.xz+vec2(.00001)));

  // The skyline is a fixed strip of a 360-degree South African landscape.
  // The moving cloud layer above it shares the same azimuth in the water.
  float az=atan(n.x,-n.z)*.15915494;
  float lat=asin(y)*.6366198;
  vec3 high=texture2D(uSky,vec2(.84+az+uT*.000105,lat)).rgb;
  vec3 low=texture2D(uHills,vec2(.84+az,(96.+lat*900.)/448.)).rgb;
  vec3 photo=mix(low,high,smoothstep(.18,.37,lat));
  float mass=smoothstep(.34,.84,photo.r/(photo.b+.02));
  float brightness=smoothstep(.16,.9,photo.r);
  vec3 blue=photo*vec3(.53,.93,1.13);
  vec3 clouds=photo*vec3(1.36,1.31,1.22);
  vec3 color=mix(blue,clouds,mass);
  vec3 haze=mix(vec3(.53,.66,.79),vec3(.94,.63,.41),amber);
  float dust=.49*exp(-y*14.)+.043;
  color=mix(color,haze,dust);
  color=mix(color,color*vec3(1.18,.79,.6)+vec3(.42,.125,.02)*sunward*exp(-y*4.),amber);
  color+=pow(light,7.)*vec3(.19,.132,.096)*(1.-.65*cloud);
  // A second, lower cloud layer carries the storm front.
  vec2 flow=dir*(1.-y)*.14/(y+.12)+vec2(.0018,.0006)*uT;
  float rainCloud=texture2D(uNoise,flow).r;
  color=mix(color,vec3(.25,.34,.43)*(.4+.72*rainCloud+.5*brightness),cloud*.90);
  vec3 midnight=mix(vec3(.065,.102,.18),vec3(.004,.011,.036),smoothstep(0.,.52,y));
  if (daylight < .999) {
    vec2 starsUV=vec2(atan(n.x,-n.z)*84.,asin(clamp(n.y,-1.,1.))*84.);
    float star=texture2D(uNoise,(floor(starsUV)+.5)/256.).g;
    float sparkle=1.-smoothstep(.025,.15,length(fract(starsUV)-.5));
    midnight+=sparkle*smoothstep(.954,1.,star)*(1.-cloud)*(1.-mass)*smoothstep(.13,.32,y)*1.6;
  }
  color=mix(midnight,color,daylight);
  vec3 radiance=mix(vec3(.4,.61,.99)*.14,mix(vec3(1.,.95,.8),vec3(1.,.55,.2),amber),daylight);
  color+=radiance*(pow(light,14.)*.095+pow(light,99.)*.78+pow(light,680.)*2.3
            +smoothstep(.99982,.99995,light)*16.)*(1.-cloud)*(1.-.72*mass);

  return mix(color,mix(vec3(.08,.12,.19),vec3(.45,.5,.53),daylight),fog*.91);
}
`;
const skyUniforms = () => ({
  uNoise: noiseMap,
  uSky: { value: tex.sky },
  uHills: { value: tex.hills },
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
import { createRiver } from './river.js';
export function waterMaterial() {
  return createRiver(SKY, skyUniforms(), viewer, tex.soil);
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
