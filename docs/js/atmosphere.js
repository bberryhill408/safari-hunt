import * as THREE from '../lib/three.module.min.js';
import { SUN, weatherLight, wetness, time } from './materials.js';
import { hash, lerp, smooth } from './terrain.js';

const C = (hex) => new THREE.Color(hex);
const clouds = C('#c4d1dc'),
  day = C('#fff0d4'),
  amber = C('#ffbd70'),
  blue = C('#81adf8');
const ambient = C('#c6dffb'),
  dusk = C('#efd0b8'),
  night = C('#809cd1');
const earth = C('#bd8b5b'),
  coolEarth = C('#685c66');
const haze = C('#e4d8bc'),
  sunset = C('#f3b97e'),
  mist = C('#a8b0ad'),
  dark = C('#3c5371');

// The weather front takes several minutes to pass through. Cloud cover,
// visibility, rain, and residual ground moisture have independent time scales.
const FRONT = ['clear', 'cloud', 'rain', 'cloud', 'clear', 'clear', 'fog'];
const cloudCover = (kind) => (kind === 'rain' ? 1 : kind === 'cloud' ? 0.69 : kind === 'fog' ? 0.45 : 0);
export function createAtmosphere(scene, sun, renderer) {
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const rain = rainField();
  scene.add(rain, soaringBirds());
  let hour = 6.95,
    elapsed = 0,
    policy = 'auto',
    kind = 'clear';
  let overcast = 0,
    fog = 0,
    rainfall = 0,
    breeze = 0.25;
  const api = {
    get hour() {
      return hour;
    },
    get weather() {
      return kind;
    },
    get rain() {
      return rainfall;
    },
    get wind() {
      return breeze;
    },
    get phase() {
      return hour < 5.5 || hour > 18.5 ? 'night' : hour < 8 ? 'dawn' : hour < 16 ? 'day' : 'dusk';
    },
    reset(h = 6.95) {
      elapsed = 0;
      kind = policy === 'auto' ? 'clear' : policy;
      overcast = cloudCover(kind);
      rainfall = wetness.value = kind === 'rain' ? 1 : 0;
      fog = kind === 'fog' ? 1 : 0;
      breeze = 0.25 + overcast * 0.55;
      api.setHour(h);
    },
    setHour(h) {
      if (Number.isFinite(h)) hour = ((h % 24) + 24) % 24;
    },
    setWeather(w) {
      if (w === 'auto' || FRONT.includes(w)) policy = w;
    },
    update(dt, focus, quality) {
      elapsed += dt;
      hour = (hour + dt / 180) % 24;
      kind = policy === 'auto' ? FRONT[Math.floor(elapsed / 145) % FRONT.length] : policy;
      const k = 1 - Math.exp(-dt / (policy === 'auto' ? 18 : 1.25));
      overcast = lerp(overcast, cloudCover(kind), k);
      fog = lerp(fog, kind === 'fog' ? 1 : 0, k);
      rainfall = lerp(rainfall, kind === 'rain' ? 1 : 0, k);
      breeze = 0.25 + 0.55 * overcast + 0.1 * Math.sin(elapsed * 0.18);
      wetness.value = lerp(wetness.value, rainfall, 1 - Math.exp(-dt / (rainfall > wetness.value ? 5 : 45)));

      // Separate the warm edge of the day from the atmospheric twilight.
      // Keep a little moonlight in the shadows for navigation on phone screens.
      const angle = (Math.PI * (hour - 6)) / 12,
        elevation = Math.sin(angle);
      const daylight = smooth(-0.16, 0.14, elevation);
      const gold = 1 - smooth(0.1, 0.56, elevation);
      SUN.set(
        0.89 * Math.cos(angle) + 0.19,
        Math.max(0.105, Math.abs(elevation) * 0.88),
        0.51 * Math.cos(angle) - 0.21,
      ).normalize();
      weatherLight.value.set(daylight, gold, overcast, fog);
      sun.color
        .copy(day)
        .lerp(amber, gold)
        .lerp(clouds, overcast)
        .lerp(blue, 1 - daylight);
      sun.intensity = lerp(0.85, 3.94 + gold * 0.82, daylight) * (1 - 0.8 * overcast);
      if (hemi) {
        hemi.color
          .copy(ambient)
          .lerp(dusk, gold * 0.22)
          .lerp(clouds, overcast)
          .lerp(night, 1 - daylight);
        hemi.groundColor.copy(earth).lerp(coolEarth, Math.max(1 - daylight, overcast * 0.6));
        hemi.intensity = lerp(1.02, 1.69 + 0.4 * overcast, daylight);
      }
      scene.environmentIntensity = (0.14 + 0.41 * daylight) * (1 - 0.25 * overcast);
      renderer.toneMappingExposure = 1.01 + gold * 0.045;
      scene.fog.color
        .copy(haze)
        .lerp(sunset, gold * 0.78)
        .lerp(mist, Math.max(fog, overcast))
        .lerp(dark, 1 - daylight);
      scene.fog.near = Math.max(6, 35 - 25 * fog - 10 * rainfall);
      scene.fog.far = lerp(
        (quality === 'low' ? 248 : quality === 'medium' ? 320 : 410) - 70 * overcast,
        108,
        fog,
      );
      rain.visible = rainfall > 0.015;
      if (rain.visible) {
        rain.position.copy(focus);
        rain.material.uniforms.alpha.value = rainfall * (0.18 + 0.16 * daylight);
        rain.geometry.setDrawRange(0, 2 * Math.floor((quality === 'low' ? 375 : 1150) * rainfall));
      }
    },
  };
  return api;
}

// Particle positions wrap around the moving camera in the vertex shader.
// One draw, no per-frame vertex uploads, and no work during dry weather.
function rainField() {
  const positions = [],
    phases = [];
  for (let i = 0; i < 1150; i++) {
    const x = hash(i, 3) * 30,
      z = hash(i, 4) * 30,
      y = hash(i, 5) * 14;
    positions.push(x, y, z, x, y, z);
    phases.push(0, 1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('tip', new THREE.Float32BufferAttribute(phases, 1));
  const rain = new THREE.LineSegments(
    geom,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uT: time, alpha: { value: 0 } },
      vertexShader: `
      attribute float tip;
      uniform float uT;
      varying float fade;
      void main() {
        vec3 extent=vec3(30.,14.,30.);
        vec3 offset=mod(position+uT*vec3(2.,-15.,.8)-cameraPosition,extent)-extent*.5;
        fade=(1.-smoothstep(9.,14.,length(offset)))*mix(.3,1.,tip);
        vec3 p=cameraPosition+offset+tip*vec3(.04,-.32,.016);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying float fade;
      uniform float alpha;
      void main(){gl_FragColor=vec4(.81,.91,.95,fade*alpha);}`,
    }),
  );
  rain.frustumCulled = false;
  return rain;
}

// Long, gliding silhouettes above the plains. Wingbeats, banking and the
// circling flight path share one scene clock and a single draw call.
function soaringBirds() {
  const vertices = [],
    seeds = [];
  for (let i = 0; i < 22; i++) {
    for (const side of [-1, 1]) {
      for (const [x, y, z] of [
        [0, 0, 0.3],
        [0, 0, -0.19],
        [0.72, 0.2, -0.11],
        [0.72, 0.2, -0.11],
        [0.46, 0.12, 0.19],
        [0, 0, 0.3],
        [0.72, 0.2, -0.11],
        [1.3, 0.25, 0.17],
        [0.46, 0.12, 0.19],
      ]) {
        vertices.push(side * x, y, z);
        seeds.push(i % 4, hash(i, 4), hash(i, 5));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 3));
  const birds = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { uT: time, sky: weatherLight },
      side: THREE.DoubleSide,
      vertexShader: `
      uniform float uT;
      attribute vec3 seed;
      varying float distant;
      void main() {
        float t=uT*(.102+.04*seed.z)+seed.y*4.+seed.x;
        float group=seed.x*1.57;
        vec3 center=vec3(sin(group),0.,cos(group))*133.;
        vec2 radial=vec2(sin(t),cos(t));
        vec3 p=position*(.59+seed.z*.36);
        float phase=uT*5.5+seed.z*86.;
        p.y+=pow(abs(p.x),1.8)*sin(phase)*.62*smoothstep(.51,.88,sin(t*4.))+.28*p.x;
        p.xz=radial*(p.x+32.+seed.y*24.)+vec2(-radial.y,radial.x)*p.z;
        p.y+=18.+5.*seed.y+7.*seed.z+sin(t*2.)*3.;
        vec4 v=viewMatrix*vec4(center+p,1.);
        distant=smoothstep(105.,325.,length(v.xyz));
        gl_Position=projectionMatrix*v;
      }`,
      fragmentShader: `
      uniform vec4 sky;
      varying float distant;
      void main(){
        if(sky.x<.15||sky.z>.85||sky.w>.25) discard;
        gl_FragColor=vec4(mix(vec3(.25,.21,.16),vec3(.82,.73,.61),distant),1.);
      }`,
    }),
  );
  birds.frustumCulled = false;
  return birds;
}
