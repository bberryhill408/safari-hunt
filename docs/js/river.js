import * as THREE from '../lib/three.module.min.js';
import { H, N, SIZE, WATER, riverDist } from './terrain.js';

// One unfiltered sample supplies all four elevations. Split the quad on
// the same diagonal as terrain.ground, including the two shallow fords.
function riverbed() {
  const data = new Float32Array(N * N * 4);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = z * (N + 1) + x;
      const k = 4 * (z * N + x);
      data[k] = H[i];
      data[k + 1] = H[i + 1];
      data[k + 2] = H[i + N + 1];
      data[k + 3] = H[i + N + 2];
    }
  }
  const map = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType);
  map.needsUpdate = true;
  return map;
}

export function createRiver(skyShader, uniforms, viewer, sand) {
  return new THREE.ShaderMaterial({
    name: 'Reserve river',
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...uniforms,
      bed: { value: riverbed() },
      sand: { value: sand },
      wader: viewer,
      mirror: { value: null },
      mirrorVP: { value: new THREE.Matrix4() },
      reflection: { value: 0 },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec2 uv2x;
      varying vec3 w;
      varying float crossStream;
      varying vec4 projected;
      uniform mat4 mirrorVP;
      void main(){
        w=position;
        crossStream=uv2x.x;
        projected=mirrorVP*vec4(w,1.);
        vec4 mvPosition=modelViewMatrix*vec4(w,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:
      skyShader +
      `
      #include <fog_pars_fragment>
      varying vec3 w;
      varying float crossStream;
      varying vec4 projected;
      uniform sampler2D bed, sand, mirror;
      uniform vec3 wader;
      uniform float reflection;

      float waterDepth(vec2 p) {
        vec2 cell=clamp((p/${SIZE.toFixed(1)}+.5)*${N.toFixed(1)},0.,${N.toFixed(1)}-.001);
        vec4 h=texture2D(bed,(floor(cell)+.5)/${N.toFixed(1)});
        vec2 f=fract(cell);
        float floorY=f.x+f.y<1. ? h.x+dot(h.yz-h.xx,f) : h.w+dot(h.zy-h.ww,1.-f);
        return max(0.,w.y-floorY);
      }
      void main(){
        vec2 p=w.xz;
        float depth=waterDepth(p);
        float pool=smoothstep(.02,.95,depth);
        vec3 view=normalize(cameraPosition-w);
        // A broad current carries intersecting sets of wind ripples. The
        // noise texture's mip levels integrate the finer scales in the distance.
        vec4 silt=texture2D(uNoise,p*.051);
        vec2 q=p+.36*silt.ra;
        vec4 swell=texture2D(uNoise,q*vec2(.25,.14)+vec2(.012,-.055)*uT);
        vec4 wave=texture2D(uNoise,mat2(.88,.47,-.47,.88)*q*vec2(.76,.37)+vec2(-.07,-.11)*uT);
        vec4 chop=texture2D(uNoise,mat2(.92,-.39,.39,.92)*q*vec2(1.73,.71)+vec2(.13,-.2)*uT);
        vec4 fine=texture2D(uNoise,p*vec2(3.9,2.1)+vec2(.23,.2)*uT);
        vec2 slope=(swell.ra-wave.ar)*vec2(.15,.092)
                  +(wave.ra-chop.ar)*vec2(.21,.14)
                  +(fine.ra-chop.ra)*vec2(.12,.086);
        slope*=mix(.48,1.,pool)*(.86+.44*silt.r+.45*sky.z);
        vec2 offset=p-wader.xz;
        float radius=length(offset);
        float wake=sin(radius*17.-uT*6.)*(1.-smoothstep(.25,3.4,radius));
        slope+=offset/max(radius,.25)*wake*.083;
        vec3 normal=normalize(vec3(slope.x,1.,slope.y));
        vec3 r=reflect(-view,normal);
        float day=sky.x;
        float sun=max(dot(r,uSun),0.);
        vec3 light=mix(vec3(.13,.19,.32),vec3(1.,.975,.9),day);
        // The same sky is used by the environment and by every water preset.
        vec3 reflected=skyColor(normalize(vec3(r.x,abs(r.y),r.z)));
        float bank=smoothstep(.23,.42,abs(crossStream-.5));
        vec3 reeds=mix(vec3(.047,.064,.026),vec3(.31,.215,.10),silt.a)*light;
        float horizon=smoothstep(-.04,.12+bank*.11,r.y+.085*(wave.r-.5));
        reflected=mix(reeds,reflected,horizon);
        if (reflection>0. && projected.w>0.) {
          vec2 uv=projected.xy/projected.w*.5+.5;
          // Preserve contact with the bank. Increasing vertical distortion
          // away from the bank breaks reflected trunks into rippled slivers.
          uv+=slope*vec2(.038,.30)*smoothstep(0.,.8,depth);
          vec2 margin=min(uv,1.-uv);
          float weight=smoothstep(0.,.045,min(margin.x,margin.y))*reflection;
          vec4 image=texture2D(mirror,uv);
          reflected=mix(reflected,image.rgb+(1.-image.a)*reflected,weight);
        }
        // Suspended sediment attenuates the riverbed more along shallow views.
        float incidence=clamp(dot(view,normal),0.,1.);
        float path=depth/max(.42,incidence);
        vec3 sediment=mix(vec3(.045,.065,.039),vec3(.112,.108,.055),silt.r);
        vec3 shoal=texture2D(sand,p*.41+slope*.16*pool).rgb*vec3(1.7,1.19,.76);
        vec3 bottom=mix(shoal,sediment,1.-exp(-path*2.1))*light;
        float fresnel=.055+.87*pow(1.-incidence,4.);
        vec3 color=mix(bottom,reflected*vec3(.60,.66,.62),fresnel);
        vec3 glint=mix(vec3(1.,.95,.8),vec3(1.,.6,.21),sky.y);
        color+=glint*(pow(sun,380.)*.95+pow(sun,2200.)*3.)*day*(1.-sky.z);
        float edge=1.-smoothstep(.008,.12,depth);
        color=mix(color,shoal*light,edge*.56);
        color+=vec3(.45,.43,.31)*light*edge*smoothstep(.59,.82,chop.a);
        float opacity=mix(.16,.97,smoothstep(0.,.17,depth));
        gl_FragColor=vec4(color,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// Reproject the last low-resolution reflection between captures. Avoid a
// capture away from the river. On phones reflect the near bank and wildlife
// at a lower resolution, leaving out grass strips and distant trees.
const captures = new WeakMap();
function captureFor(scene) {
  const water = scene.children.find((object) => object.material?.name === 'Reserve river');
  if (!water) return;
  const capture = {
    water,
    sky: scene.children.find(
      (object) => object.geometry?.type === 'SphereGeometry' && object.geometry.parameters.radius === 700,
    ),
    mirror: new THREE.PerspectiveCamera(),
    clip: new THREE.Plane(),
    plane: new THREE.Vector4(),
    corner: new THREE.Vector4(),
    forward: new THREE.Vector3(),
    background: new THREE.Color(),
    stamp: -Infinity,
    omitted: [],
  };
  captures.set(scene, capture);
  water.material.addEventListener('dispose', () => {
    capture.target?.dispose();
    water.material.uniforms.bed.value.dispose();
    captures.delete(scene);
  });
  return capture;
}

export function reflectRiver(renderer, scene, camera, quality) {
  const c = captures.get(scene) || captureFor(scene);
  if (!c) return;
  const { water, mirror, clip, plane, forward, corner, sky } = c;
  const u = water.material.uniforms;
  const ultra = quality === 'ultra';
  const p = camera.position;
  const distance = riverDist(p.x, p.z);
  const compact = quality === 'medium';
  const limit = compact ? 29 : 49;
  if (quality === 'low' || distance >= limit || p.y < WATER + 0.05 || !water.visible) {
    u.reflection.value = 0;
    c.stamp = -Infinity;
    return;
  }
  u.reflection.value = 1 - THREE.MathUtils.smoothstep(distance, compact ? 20 : 34, limit);
  const now = performance.now();
  const width = ultra ? 640 : compact ? 224 : 352;
  if (c.target?.width === width && now - c.stamp < (ultra ? 33 : compact ? 125 : 66)) return;
  if (c.target?.width !== width) {
    c.target?.dispose();
    c.target = new THREE.WebGLRenderTarget(width, ultra ? 384 : compact ? 128 : 208);
    u.mirror.value = c.target.texture;
  }
  c.stamp = now;
  camera.getWorldDirection(forward);
  forward.y *= -1;
  mirror.position.set(p.x, 2 * WATER - p.y, p.z);
  mirror.lookAt(forward.add(mirror.position));
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  const e = mirror.projectionMatrix.elements;
  e[9] *= -1; // reflect the vertical offset of cursor-anchored zoom

  // Make the water surface itself the oblique near plane. This avoids
  // rendering the underwater terrain over the reflected bank.
  clip.normal.set(0, 1, 0);
  clip.constant = -WATER;
  clip.applyMatrix4(mirror.matrixWorldInverse);
  plane.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant);
  corner.set((Math.sign(plane.x) + e[8]) / e[0], (Math.sign(plane.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  const span = plane.dot(corner);
  if (span <= 0.0001) {
    u.reflection.value = 0;
    c.stamp = -Infinity;
    return;
  }
  plane.multiplyScalar(2 / span);
  e[2] = plane.x;
  e[6] = plane.y;
  e[10] = plane.z + 1;
  e[14] = plane.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  u.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);

  const previous = renderer.getRenderTarget();
  const shadows = renderer.shadowMap.autoUpdate;
  const alpha = renderer.getClearAlpha();
  const skyVisible = sky?.visible;
  renderer.getClearColor(c.background);
  try {
    water.visible = false;
    if (sky) sky.visible = false;
    if (compact) {
      for (const item of scene.children) {
        if (!item.visible || !item.userData.skipReflection) continue;
        item.visible = false;
        c.omitted.push(item);
      }
    }
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(c.target);
    renderer.setClearColor(0, 0);
    renderer.render(scene, mirror);
  } finally {
    for (const item of c.omitted) item.visible = true;
    c.omitted.length = 0;
    renderer.setRenderTarget(previous);
    renderer.setClearColor(c.background, alpha);
    renderer.shadowMap.autoUpdate = shadows;
    if (sky) sky.visible = skyVisible;
    water.visible = true;
  }
}
