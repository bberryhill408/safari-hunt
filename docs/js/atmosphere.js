import * as THREE from '../lib/three.module.min.js';
import { SUN, weatherLight, wetness, time } from './materials.js';
import { hash, lerp, smooth } from './terrain.js';

const C = hex => new THREE.Color(hex);
const clouds = C('#c4d1dc'), day = C('#fff0d4'), amber = C('#ffbd70'), blue = C('#81adf8');
const ambient = C('#c6dffb'), dusk = C('#efd0b8'), night = C('#809cd1');
const earth = C('#bd8b5b'), coolEarth = C('#685c66');
const haze = C('#e4d8bc'), sunset = C('#f3b97e'), mist = C('#a8b0ad'), dark = C('#3c5371');

// The weather front takes several minutes to pass through. Cloud cover,
// visibility, rain, and residual ground moisture have independent time scales.
const FRONT = ['clear','cloud','rain','cloud','clear','clear','fog'];
export function createAtmosphere(scene, sun, renderer) {
  const hemi = scene.children.find(o => o.isHemisphereLight);
  const rain = rainField();
  scene.add(rain);
  let hour = 6.95, elapsed = 0, policy = 'auto', kind = 'clear';
  let overcast = 0, fog = 0, rainfall = 0, breeze = .25;
  const api = {
    get hour() { return hour; },
    get weather() { return kind; },
    get rain() { return rainfall; },
    get wind() { return breeze; },
    get phase() {
      return hour < 5.5 || hour > 18.5 ? 'night' : hour < 8 ? 'dawn' : hour < 16 ? 'day' : 'dusk';
    },
    setHour(h) { if (Number.isFinite(h)) hour = ((h % 24) + 24) % 24; },
    setWeather(w) { if (w === 'auto' || FRONT.includes(w)) policy = w; },
    update(dt, focus, quality) {
      elapsed += dt;
      hour = (hour + dt / 180) % 24;
      kind = policy === 'auto' ? FRONT[Math.floor(elapsed / 145) % FRONT.length] : policy;
      const k = 1 - Math.exp(-dt / (policy === 'auto' ? 18 : 1.25));
      overcast = lerp(overcast, kind === 'rain' ? 1 : kind === 'cloud' ? .69 : kind === 'fog' ? .45 : 0, k);
      fog = lerp(fog, kind === 'fog' ? 1 : 0, k);
      rainfall = lerp(rainfall, kind === 'rain' ? 1 : 0, k);
      breeze = .25 + .55 * overcast + .1 * Math.sin(elapsed * .18);
      wetness.value = lerp(wetness.value, rainfall, 1 - Math.exp(-dt / (rainfall > wetness.value ? 5 : 45)));

      // Separate the warm edge of the day from the atmospheric twilight.
      // Keep a little moonlight in the shadows for navigation on phone screens.
      const angle = Math.PI * (hour - 6) / 12, elevation = Math.sin(angle);
      const daylight = smooth(-.16,.14,elevation);
      const gold = 1 - smooth(.16,.65,elevation);
      SUN.set(-.24 * Math.cos(angle), Math.max(.105,Math.abs(elevation)), Math.cos(angle) + .08).normalize();
      weatherLight.value.set(daylight, gold, overcast, fog);
      sun.color.copy(day).lerp(amber,gold).lerp(clouds,overcast).lerp(blue,1-daylight);
      sun.intensity = lerp(.85,4.2 + gold * .55,daylight) * (1 - .8 * overcast);
      if (hemi) {
        hemi.color.copy(ambient).lerp(dusk,gold * .22).lerp(clouds,overcast).lerp(night,1-daylight);
        hemi.groundColor.copy(earth).lerp(coolEarth,Math.max(1-daylight,overcast * .6));
        hemi.intensity = lerp(1.02,1.38 + .48 * overcast,daylight);
      }
      scene.environmentIntensity = (.14 + .41 * daylight) * (1 - .25 * overcast);
      renderer.toneMappingExposure = 1.04 + gold * .08;
      scene.fog.color.copy(haze).lerp(sunset,gold * .78).lerp(mist,Math.max(fog,overcast)).lerp(dark,1-daylight);
      scene.fog.near = Math.max(6,35 - 25 * fog - 10 * rainfall);
      scene.fog.far = lerp((quality === 'low' ? 248 : quality === 'medium' ? 320 : 410) - 70 * overcast,108,fog);
      rain.visible = rainfall > .015;
      if (rain.visible) {
        rain.position.copy(focus);
        rain.material.uniforms.alpha.value = rainfall * (.18 + .16 * daylight);
        rain.geometry.setDrawRange(0, 2 * Math.floor((quality === 'low' ? 375 : 1150) * rainfall));
      }
    }
  };
  return api;
}

// Particle positions wrap around the moving camera in the vertex shader.
// One draw, no per-frame vertex uploads, and no work during dry weather.
function rainField() {
  const positions = [], phases = [];
  for (let i = 0; i < 1150; i++) {
    const x = hash(i,3) * 30, z = hash(i,4) * 30, y = hash(i,5) * 14;
    positions.push(x,y,z, x,y,z);
    phases.push(0,1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geom.setAttribute('tip',new THREE.Float32BufferAttribute(phases,1));
  const rain = new THREE.LineSegments(geom,new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms:{uT:time, alpha:{value:0}},
    vertexShader:`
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
    fragmentShader:`
      varying float fade;
      uniform float alpha;
      void main(){gl_FragColor=vec4(.81,.91,.95,fade*alpha);}`
  }));
  rain.frustumCulled = false;
  return rain;
}
