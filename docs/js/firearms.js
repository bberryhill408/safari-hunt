import { Group, Matrix4, MeshStandardMaterial, Vector3 } from '../lib/three.module.min.js';
import { Geo, mesh } from './geo.js';
import { noiseMap } from './materials.js';

// The local origin is above the firing hand and +Z points forward.
// Batch the detail by finish, keeping just the animated cylinder or lever separate.
const finish = (roughness, metalness) =>
  new MeshStandardMaterial({ vertexColors: true, roughness, metalness });
const stainless = finish(0.24, 0.68),
  satin = finish(0.39, 0.34),
  rubber = finish(0.84, 0.02);
// Satin bluing and brushed steel share the same shader and environment reflections.
stainless.envMapIntensity = 1.45;
satin.envMapIntensity = 1.18;
stainless.onBeforeCompile = satin.onBeforeCompile = (shader) => {
  shader.uniforms.brushMap = noiseMap;
  shader.vertexShader =
    'varying vec2 brushUV;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nbrushUV = vec2(position.z*1.7, (position.y + position.x*.6)*12.);',
    );
  shader.fragmentShader =
    'uniform sampler2D brushMap; varying vec2 brushUV;\n' +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 scuff = texture2D(brushMap, brushUV).rg-.5;
      diffuseColor.rgb *= 1. + dot(scuff,vec2(.48,.37));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + scuff.r*.14, .17, .7);`,
      );
};
const lens = finish(0.09, 0.5);
lens.emissive.set('#103c40');
const walnut = finish(0.44, 0.04);
// Use local space so the wood figure wraps the stock and follows the moving rifle.
walnut.onBeforeCompile = (shader) => {
  shader.uniforms.woodMap = noiseMap;
  shader.vertexShader =
    'varying vec3 grainPos;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngrainPos = position;');
  shader.fragmentShader =
    'uniform sampler2D woodMap; varying vec3 grainPos;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    vec2 uvWood = vec2(grainPos.z, grainPos.y + grainPos.x*.45);
    float bend = texture2D(woodMap,uvWood*vec2(1.4,2.8)).r;
    float vein = uvWood.y*172. + uvWood.x*35. + bend*9.;
    vec2 grain = texture2D(woodMap,vec2(uvWood.x*1.8,vein*.084)).rg-.5;
    float figure = sin(vein + sin(vein*.43)*1.4) * (1.-smoothstep(1.,5.,fwidth(vein)));
    diffuseColor.rgb *= (1. + grain.r*.89 + grain.g*.24 + figure*.26) * mix(.55,1.24,bend);
  `,
    );
};
const black = '#202327',
  charcoal = '#44474a',
  nickel = '#c5cbca',
  gold = '#d8a453';
function tube(part, y, profile, color, sides = 16) {
  part.loft(
    profile.map(([z, r]) => [0, y, z, r]),
    color,
    { sides, flat: true },
  );
}
function pin(part, y, z, r, span, color) {
  part.loft(
    [
      [-span, y, z, r],
      [span, y, z, r],
    ],
    color,
    { sides: 10, flat: true },
  );
}
function curve(part, profile, color, r) {
  part.loft(
    profile.map(([z, y]) => [0, y, z, r]),
    color,
    { sides: 8, smooth: 3 },
  );
}

function magnum() {
  const g = new Group(),
    silver = new Geo({ round: 0.004 }),
    trim = new Geo(),
    grip = new Geo();
  g.name = '.500 Magnum';
  grip.loft(
    [
      [0, -0.026, 0.004, 0.023, 0.026],
      [0, -0.058, -0.005, 0.024, 0.027],
      [0, -0.092, -0.021, 0.022, 0.03],
      [0, -0.13, -0.035, 0.021, 0.029],
      [0, -0.143, -0.037, 0.019, 0.027],
      [0, -0.148, -0.037, 0.014, 0.022],
    ],
    '#2e2925',
    { sides: 14, smooth: 2 },
  );
  for (let i = 0; i < 3; i++)
    grip.ball(0, -0.078 - 0.022 * i, 0.012 - 0.01 * i, 0.021, '#393531', { ry: 0.009, rz: 0.011 });
  pin(trim, -0.078, -0.012, 0.008, 0.024, gold);
  pin(trim, -0.078, -0.012, 0.005, 0.025, black);
  // Bright frame, full-length underlug, vented muzzle and a high-contrast front blade.
  silver.box(0, -0.019, 0.008, 0.044, 0.079, 0.067, nickel, 0.84, 0.72);
  silver.box(0, 0.013, 0.07, 0.028, 0.011, 0.132, nickel);
  silver.box(0, -0.05, 0.066, 0.036, 0.018, 0.12, nickel);
  silver.box(0, -0.021, 0.115, 0.04, 0.071, 0.018, nickel);
  silver.box(0, -0.016, 0.196, 0.029, 0.038, 0.16, nickel);
  tube(
    silver,
    0,
    [
      [0.119, 0.022],
      [0.132, 0.019],
      [0.278, 0.0175],
      [0.282, 0.021],
      [0.314, 0.021],
      [0.317, 0.018],
    ],
    nickel,
  );
  tube(
    trim,
    0,
    [
      [0.317, 0.012],
      [0.318, 0.012],
    ],
    '#111418',
  );
  trim.box(0, 0.018, 0.199, 0.009, 0.006, 0.16, charcoal);
  trim.box(0, 0.024, 0.268, 0.006, 0.014, 0.016, black, 0.75, 0.52);
  trim.box(0, 0.026, 0.262, 0.004, 0.008, 0.003, '#ef5a29');
  trim.box(0, 0.021, 0.035, 0.021, 0.006, 0.049, black);
  for (let i = 0; i < 3; i++) pin(trim, 0.004, 0.29 + i * 0.009, 0.003, 0.0212, black);
  silver.box(0, 0.003, -0.022, 0.015, 0.03, 0.013, charcoal, 1, 1, -0.013);
  curve(
    silver,
    [
      [0.017, -0.05],
      [0.012, -0.075],
      [0.024, -0.09],
      [0.061, -0.086],
      [0.073, -0.07],
      [0.066, -0.055],
    ],
    nickel,
    0.005,
  );
  curve(
    trim,
    [
      [0.036, -0.056],
      [0.03, -0.069],
      [0.037, -0.079],
    ],
    black,
    0.003,
  );
  pin(trim, -0.018, 0.007, 0.005, 0.0224, charcoal);
  // Sculpt five scallops into the drum so the reflections turn with each shot.
  const drum = new Geo();
  tube(
    drum,
    0,
    [
      [-0.042, 0.027],
      [-0.039, 0.031],
      [-0.018, 0.031],
      [-0.012, 0.031],
      [0.033, 0.031],
      [0.038, 0.028],
    ],
    nickel,
    40,
  );
  const cyl = mesh(drum, stainless);
  const pos = cyl.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    if (z < -0.017) continue;
    const scale = 1 - 0.16 * Math.max(0, Math.sin(5 * Math.atan2(y, x))) ** 2;
    pos.setXYZ(i, x * scale, y * scale, z);
  }
  cyl.geometry.computeVertexNormals();
  cyl.name = 'cycle';
  cyl.position.set(0, -0.016, 0.068);
  g.add(mesh(silver, stainless), mesh(trim, satin), mesh(grip, rubber), cyl);
  return g;
}

function marlin() {
  const g = new Group(),
    stock = new Geo(),
    metal = new Geo({ round: 0.004 }),
    dark = new Geo(),
    optic = dark,
    glass = new Geo();
  g.name = 'Marlin .45-70';
  stock.loft(
    [
      [0, -0.074, -0.316, 0.023, 0.069],
      [0, -0.071, -0.29, 0.025, 0.069],
      [0, -0.059, -0.174, 0.024, 0.056],
      [0, -0.051, -0.125, 0.021, 0.041],
      [0, -0.043, -0.067, 0.018, 0.025],
      [0, -0.041, -0.014, 0.019, 0.033],
      [0, -0.03, 0.019, 0.018, 0.032],
    ],
    (x, y) => (y < -0.1 ? '#76371a' : y > -0.033 ? '#bd7843' : '#95542f'),
    { sides: 16, smooth: 3 },
  );
  dark.loft(
    [
      [0, -0.074, -0.334, 0.02, 0.066],
      [0, -0.074, -0.319, 0.024, 0.07],
      [0, -0.074, -0.314, 0.024, 0.07],
    ],
    black,
    { sides: 16, flat: true },
  );
  // Oiled leather cartridge cuff on the stock. The brass rims catch the sky while slung.
  dark.loft(
    [
      [0, -0.07, -0.293, 0.026, 0.07],
      [0, -0.069, -0.282, 0.027, 0.07],
      [0, -0.063, -0.208, 0.026, 0.063],
      [0, -0.062, -0.2, 0.025, 0.062],
    ],
    (x, y, z) => (z < -0.29 || z > -0.205 ? '#b48352' : '#58351f'),
    { sides: 16 },
  );
  for (let i = 0; i < 4; i++) {
    const z = -0.277 + i * 0.02,
      y = -0.072 + i * 0.002;
    metal.loft(
      [
        [0.031, y - 0.028, z, 0.004],
        [0.031, y - 0.02, z, 0.007],
        [0.031, y + 0.025, z, 0.007],
        [0.031, y + 0.028, z, 0.008],
      ],
      (x, h) => (h < y - 0.018 ? '#c47849' : '#efb560'),
      { sides: 8, flat: true },
    );
    dark.box(0.038, y, z, 0.007, 0.024, 0.019, '#684029');
  }
  pin(metal, -0.054, -0.154, 0.006, 0.024, gold);
  stock.loft(
    [
      [0, -0.025, 0.165, 0.02, 0.027],
      [0, -0.026, 0.207, 0.026, 0.033],
      [0, -0.025, 0.358, 0.025, 0.032],
      [0, -0.022, 0.403, 0.021, 0.027],
      [0, -0.021, 0.416, 0.018, 0.024],
    ],
    (x, y) => (y < -0.03 ? '#793c1c' : '#b8773e'),
    { sides: 14, smooth: 2 },
  );
  metal.box(0, -0.017, 0.092, 0.044, 0.075, 0.163, nickel);
  metal.box(0, -0.04, 0.034, 0.041, 0.048, 0.09, nickel, 0.93, 0.8);
  metal.box(0, 0.008, 0.009, 0.014, 0.038, 0.016, charcoal, 1, 1, -0.031);
  for (const sign of [-1, 1]) {
    dark.box(sign * 0.022, -0.026, 0.113, 0.002, 0.015, 0.078, black);
    dark.box(sign * 0.023, -0.025, 0.112, 0.002, 0.011, 0.069, '#737a79');
  }
  for (const z of [0.028, 0.058, 0.153]) pin(dark, -0.004, z, 0.004, 0.0228, charcoal);
  tube(
    metal,
    0,
    [
      [0.168, 0.018],
      [0.237, 0.016],
      [0.65, 0.012],
      [0.654, 0.011],
    ],
    '#868e91',
  );
  tube(
    dark,
    0,
    [
      [0.654, 0.008],
      [0.655, 0.008],
    ],
    black,
  );
  tube(
    dark,
    -0.026,
    [
      [0.397, 0.011],
      [0.622, 0.011],
      [0.629, 0.009],
    ],
    charcoal,
  );
  for (const z of [0.41, 0.61]) metal.box(0, -0.013, z, 0.034, 0.059, 0.015, '#666965');
  metal.box(0, 0.017, 0.639, 0.006, 0.014, 0.019, black);
  // The loop rotates about its hinge beneath the receiver.
  const iron = new Geo();
  curve(
    iron,
    [
      [0, 0],
      [-0.006, -0.032],
      [-0.043, -0.056],
      [-0.151, -0.068],
      [-0.184, -0.047],
      [-0.167, -0.019],
      [-0.068, -0.011],
      [0, 0],
    ],
    '#535a5b',
    0.006,
  );
  curve(
    iron,
    [
      [-0.06, -0.013],
      [-0.062, -0.03],
      [-0.036, -0.051],
    ],
    '#535a5b',
    0.004,
  );
  curve(
    dark,
    [
      [0.043, -0.058],
      [0.035, -0.073],
      [0.047, -0.085],
    ],
    gold,
    0.004,
  );
  const lever = mesh(iron, stainless);
  lever.name = 'cycle';
  lever.position.set(0, -0.048, 0.087);
  // Scope tube, bell, eyepiece, power ring, split mounts and capped turrets.
  const h = 0.077;
  dark.box(0, 0.023, 0.103, 0.024, 0.011, 0.192, black);
  for (const z of [0.05, 0.164]) {
    dark.box(0, 0.044, z, 0.026, 0.037, 0.02, charcoal);
    tube(
      dark,
      h,
      [
        [z - 0.009, 0.0235],
        [z + 0.009, 0.0235],
      ],
      charcoal,
    );
    pin(metal, 0.036, z, 0.004, 0.017, nickel);
  }
  tube(
    optic,
    h,
    [
      [-0.094, 0.028],
      [-0.023, 0.028],
      [0.012, 0.017],
      [0.195, 0.017],
      [0.262, 0.035],
      [0.312, 0.035],
    ],
    '#232729',
    24,
  );
  tube(
    optic,
    h,
    [
      [-0.077, 0.03],
      [-0.048, 0.03],
    ],
    charcoal,
  );
  for (const z of [-0.071, -0.063, -0.055])
    tube(
      optic,
      h,
      [
        [z, 0.031],
        [z + 0.002, 0.031],
      ],
      black,
    );
  tube(
    metal,
    h,
    [
      [0.286, 0.0355],
      [0.29, 0.0355],
    ],
    gold,
  );
  optic.loft(
    [
      [0, 0.088, 0.106, 0.015],
      [0, 0.112, 0.106, 0.015],
    ],
    charcoal,
    { sides: 16, flat: true },
  );
  pin(optic, h, 0.106, 0.015, 0.03, charcoal);
  pin(optic, h, 0.106, 0.011, 0.031, black);
  tube(
    glass,
    h,
    [
      [-0.095, 0.024],
      [-0.094, 0.024],
    ],
    '#478586',
    24,
  );
  tube(
    glass,
    h,
    [
      [0.312, 0.031],
      [0.313, 0.031],
    ],
    '#46859c',
    24,
  );
  g.add(mesh(stock, walnut), mesh(metal, stainless), mesh(dark, satin), mesh(glass, lens, false), lever);
  return g;
}

// Share immutable geometry and materials between players, but never their poses.
const templates = {};
export function huntingGun(kind) {
  const rifle = kind === 'rifle';
  const model = (templates[kind] ||= rifle ? marlin() : magnum());
  const g = model.clone();
  g.kind = kind;
  g.cycle = g.getObjectByName('cycle');
  g.grip = rifle ? [0, -0.053, -0.03] : [0, -0.082, -0.012];
  g.fore = rifle ? [0.02, -0.062, 0.157] : [0.036, -0.082, 0.034];
  g.muzzle = rifle ? 0.655 : 0.318;
  return g;
}

export function slungRifle() {
  const g = huntingGun('rifle');
  const s = Math.sin(0.65),
    c = Math.cos(0.65);
  g.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(-c, s, 0), new Vector3(s, c, 0)),
  );
  g.position.set(-0.106, -0.133, -0.355);
  // Leather webbing loops over the stock and fore-end into the canvas pack.
  const straps = new Geo();
  for (const z of [-0.04, 0.343]) {
    straps.box(0.029, -0.03, z, 0.008, 0.092, 0.035, '#744323');
    for (const y of [-0.076, 0.016]) straps.box(-0.038, y, z, 0.14, 0.008, 0.035, '#623b25');
    straps.box(0.035, -0.019, z, 0.006, 0.024, 0.029, gold);
    straps.box(0.039, -0.019, z, 0.004, 0.012, 0.019, '#683d26');
  }
  g.add(mesh(straps, satin));
  return g;
}
