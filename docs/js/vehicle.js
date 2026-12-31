import * as THREE from '../lib/three.module.min.js';
import { packTruck } from './cargo.js';
import { ground, surfaceAt, WATER } from './terrain.js';
import { collide } from './world.js';
import { wetness, weatherLight } from './materials.js';
import { createChassis } from './chassis.js';

export function createVehicle(car, truck, scene) {
  const dynamics = createChassis(car, truck, { ground, surfaceAt, water: WATER, collide, wetness });
  const lights = truckLights(truck, car);
  packTruck(truck.tilt);
  const fx = tyreEffects(scene, car, dynamics.corners);
  return {
    drive: dynamics.drive,
    pose(dt, driving) {
      dynamics.pose(dt, driving);
      lights(driving);
      fx.advance(dt, driving);
    },
    reset() {
      dynamics.reset();
      fx.reset();
    },
    recover() {
      dynamics.recover();
      fx.reset();
    },
  };
}

// One non-shadowing cone for both headlights. Keep the light count stable
// across day/night transitions to avoid recompiling the landscape shaders.
function truckLights(truck, car) {
  const beam = new THREE.SpotLight(0xffe8bf, 0, 38, 0.54, 0.7, 1.4);
  beam.position.set(0, 1.05, 2.35);
  beam.target.position.set(0, -0.4, 17);
  truck.root.add(beam, beam.target);
  const lamps = { value: new THREE.Vector3() };
  const body = truck.tilt.children[0];
  // Slot 3 includes baked lamp lenses. Clone just this material to avoid
  // changing the tyres and NPC vehicles which share the same atlas.
  const atlas = (body.material[3] = body.material[3].clone());
  atlas.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = lamps;
    shader.vertexShader =
      'varying vec3 panel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npanel = position;');
    shader.fragmentShader =
      'varying vec3 panel; uniform vec3 lamps;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (panel.z < -2.34 && abs(panel.x) > .68 && panel.y > .84 && panel.y < 1.14) {
          if (panel.y > 1. && panel.y < 1.06) totalEmissiveRadiance += vec3(2.5) * lamps.z;
          else totalEmissiveRadiance += vec3(1.,.004,.002) * (.32 * lamps.x + 1.6 * lamps.y);
        }
        if (panel.z > 2.03 && abs(panel.x) > .58 && panel.y > .8 && panel.y < .97) {
          totalEmissiveRadiance += vec3(3.,2.7,2.) * lamps.x;
        }`,
      );
  };
  return (driving) => {
    const light = weatherLight.value;
    const night = driving ? Math.max(1 - light.x, light.w * 0.55) : 0;
    lamps.value.set(night, car.braking ? 1 : 0, car.gear === 'R' ? 1 : 0);
    beam.intensity = night * 170;
  };
}

// Two fixed-size rings, each a single draw. Only upload new tyre marks and
// particle launch parameters. Age, fade and gravity are evaluated on the GPU.
function tyreEffects(scene, car, wheels) {
  const elapsed = { value: 0 };
  function batch(count, vertex, fragment) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const attributes = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    attributes.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('params', attributes);
    const material = new THREE.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { elapsed, weatherLight },
      vertexShader: `
        uniform float elapsed;
        uniform vec4 weatherLight;
        attribute vec4 params;
        varying vec2 p;
        varying vec4 ink;
        void main() {
          p = uv * 2. - 1.;
          float age = elapsed - params.x;
          // Trim expired geometry before rasterizing expanding wakes.
          if (age > params.w) {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
          }
          ${vertex}
          ink.rgb *= mix(.24, 1., weatherLight.x);
        }
      `,
      fragmentShader: `
        varying vec2 p;
        varying vec4 ink;
        void main() {
          ${fragment}
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    let head, expiry;
    return {
      put(matrix, a, b, lifetime) {
        mesh.setMatrixAt(head, matrix);
        attributes.setXYZW(head, elapsed.value, a, b, lifetime);
        head = (head + 1) % count;
        mesh.count = Math.min(count, mesh.count + 1);
        mesh.instanceMatrix.needsUpdate = attributes.needsUpdate = true;
        expiry = Math.max(expiry, elapsed.value + lifetime);
      },
      refresh() {
        mesh.visible = elapsed.value < expiry;
      },
      reset() {
        mesh.count = expiry = head = 0;
        mesh.visible = false;
      },
    };
  }

  const tracks = batch(
    420,
    `
    bool water = params.y < 0.;
    float fade = 1. - smoothstep(params.w * .6, params.w, age);
    vec4 local = vec4(position, 1.);
    if (water) {
      local.xy *= 1. + age * 4.;
      p.x *= params.z;
    }
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * local;
    ink = vec4(water ? vec3(.85, .94, .9) : vec3(.065, .035, .01), params.y * fade);
  `,
    `
    float mask;
    if (ink.a < 0.) {
      float d = abs(length(p) - .64 + .037 * sin(14. * p.y + p.x * 7.));
      mask = (1. - smoothstep(.02, .29, d)) * smoothstep(-.3, .62, p.x);
    } else {
      float tread = smoothstep(-.65, .65, sin(p.y * 13. + abs(p.x) * 5.));
      mask = (1. - smoothstep(.7, 1., abs(p.x))) * (.5 + .5 * tread);
    }
    gl_FragColor = vec4(ink.rgb, abs(ink.a) * mask);
  `,
  );
  const spray = batch(
    120,
    `
    // The first column is particle velocity. The fourth is its starting point.
    bool dust = params.y > 0.;
    float f = min(1., age / params.w);
    vec3 world = instanceMatrix[3].xyz + instanceMatrix[0].xyz * age;
    if (!dust) world.y -= 4.905 * age * age;
    vec4 center = modelViewMatrix * vec4(world, 1.);
    center.xy += position.xy * params.z * (dust ? .35 + f : 1.);
    gl_Position = projectionMatrix * center;
    vec3 color = dust ? vec3(.89, .59, .3)
                      : (params.z > .12 ? vec3(.83, .89, .87) : vec3(.18,.09,.03));
    ink = vec4(color, abs(params.y) * (1. - f) * (1. - f));
  `,
    `
    float r = dot(p,p);
    gl_FragColor = vec4(ink.rgb, ink.a * (1. - smoothstep(0., 1., r)));
  `,
  );
  const stamp = new THREE.Object3D();
  const plume = new THREE.Matrix4();
  const rear = wheels.slice(2);
  let nextSpray;

  function mark(w, wet) {
    const dx = w.wx - w.lastX,
      dz = w.wz - w.lastZ;
    const span = Math.hypot(dx, dz);
    if (span < 0.38 && wet === w.lastWet) return;
    if (span < 1 && wet === w.lastWet) {
      if (wet) {
        stamp.position.set(w.wx, WATER + 0.025, w.wz);
        stamp.rotation.set(-Math.PI / 2, car.yaw, 0, 'YXZ');
        stamp.scale.set(1.1, 0.93, 1);
      } else {
        const x = (w.wx + w.lastX) * 0.5,
          z = (w.wz + w.lastZ) * 0.5;
        const sx = (dz / span) * 0.15,
          sz = (-dx / span) * 0.15;
        const roll = Math.atan2(ground(x + sx, z + sz) - ground(x - sx, z - sz), 0.3);
        const dy = w.floor - w.lastH;
        stamp.position.set(x, ground(x, z) + 0.024, z);
        stamp.rotation.set(-Math.atan2(dy, span), Math.atan2(dx, dz), roll, 'YXZ');
        stamp.rotateX(-Math.PI / 2);
        stamp.scale.set(0.29, Math.hypot(span, dy) + 0.024, 1);
      }
      stamp.updateMatrix();
      const alpha = car.surface === 'mud' ? 0.59 : 0.29 + car.slip * 0.22;
      tracks.put(stamp.matrix, wet ? -0.42 : alpha, w.side, wet ? 1.1 : 7);
    }
    w.lastX = w.wx;
    w.lastZ = w.wz;
    w.lastH = w.floor;
    w.lastWet = wet;
  }

  function emit(w, wet, speed) {
    const mud = car.surface === 'mud' || wetness.value > 0.4;
    const side = w.side * (wet ? 2 + Math.random() * 2.4 : Math.random() * 1.8);
    const ahead = car.v * (wet ? 0.36 : 0.09);
    const up = wet ? 2 + Math.random() * 2.6 : mud ? 2.2 : 0.45 + Math.random();
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw);
    plume.setPosition(w.wx, (wet ? WATER : w.floor) + 0.06, w.wz);
    const e = plume.elements;
    e[0] = s * ahead + c * side;
    e[1] = up * Math.min(1, speed * 0.14);
    e[2] = c * ahead - s * side;
    const size = wet ? 0.13 + Math.random() * 0.19 : mud ? 0.105 : 1.4 + speed * 0.062;
    const opacity = wet ? -0.72 : mud ? -0.82 : Math.min(0.48, speed * 0.021 + car.slip * 0.17);
    const life = wet ? 0.8 : mud ? 0.52 : 1.3;
    spray.put(plume, opacity, size, life);
  }

  return {
    reset() {
      elapsed.value = nextSpray = 0;
      tracks.reset();
      spray.reset();
      for (const w of rear) w.lastWet = null;
    },
    advance(dt, driving) {
      elapsed.value += dt;
      const speed = Math.hypot(car.v, car.lateral);
      const launch = elapsed.value >= nextSpray;
      if (driving && speed > 0.2) {
        for (const w of wheels) {
          const wet = w.floor < WATER && car.y < WATER + 0.2;
          if (!w.front && w.touching) mark(w, wet);
          if (!launch || !w.touching) continue;
          if (wet && speed > 1) emit(w, true, speed);
          else if (!w.front && speed > 4) emit(w, false, speed);
        }
        if (launch) nextSpray = elapsed.value + (car.surface === 'water' ? 0.026 : 0.046);
      }
      tracks.refresh();
      spray.refresh();
    },
  };
}
