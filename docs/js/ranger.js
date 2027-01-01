import * as THREE from '../lib/three.module.min.js';
import { noiseMap } from './materials.js';
import { operatorKit } from './operator-kit.js';

// Retain the original anatomical face and neck. The cap, old headset,
// facial hair cards and sunglasses occupy separate parts of the UV atlas.
export function uniformGeometry(base) {
  const p = base.attributes.position,
    src = base.index.array,
    indices = [];
  for (let i = 0; i < src.length; i += 3) {
    const a = src[i],
      b = src[i + 1],
      c = src[i + 2];
    if (Math.min(p.getY(a), p.getY(b), p.getY(c)) > 1.522) {
      const uv = base.attributes.uv;
      if (uv.getX(a) > 0.25 || uv.getY(a) > 0.25) continue;
    }
    if (Math.min(Math.abs(p.getX(a)), Math.abs(p.getX(b)), Math.abs(p.getX(c))) > 0.649) continue;
    indices.push(a, b, c);
  }
  const g = base.clone();
  // Centre the face under the helmet and build out the jaw beneath the beard.
  const q = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < q.count; i++) {
    const y = q.getY(i);
    if (y < 1.52 || uv.getX(i) > 0.25 || uv.getY(i) > 0.25) continue;
    const beard =
      THREE.MathUtils.smoothstep(q.getZ(i), -0.005, 0.069) *
      (1 - THREE.MathUtils.smoothstep(y, 1.587, 1.638));
    q.setXYZ(i, (q.getX(i) - 0.0076) * (1 + 0.27 * beard), y - 0.008 * beard, q.getZ(i) + 0.003 * beard);
  }
  g.clearGroups();
  g.setIndex(indices);
  return g;
}

// The pack is removable, so it remains a separate draw in the same bake.
export function shadeOperator({ uniform, gear, pack }, data) {
  const parts = [uniform, gear, pack];
  const size = parts.reduce((sum, part) => sum + part.attributes.position.count, 0);
  let offset = 0;
  for (const part of parts) {
    const count = part.attributes.position.count;
    // If an older cached asset has a different vertex count, render it
    // without the bake until the next load.
    const values =
      data?.byteLength === size ? new Uint8Array(data, offset, count) : new Uint8Array(count).fill(255);
    part.setAttribute('ambient', new THREE.BufferAttribute(values, 1, true));
    offset += count;
  }
}

// Bind-space printing keeps the camouflage attached at the elbows and
// knees. Use the original map for fold shadows, stitching and boot laces.
function uniformMaterial(map, fabric) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.88, envMapIntensity: 0.58 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeave = noiseMap;
    shader.uniforms.uFabric = { value: fabric };
    shader.vertexShader =
      'attribute float ambient; varying float vCrease; varying vec3 vCloth;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCloth=position;vCrease=ambient;',
      );
    shader.fragmentShader =
      'uniform sampler2D uWeave,uFabric; varying float vCrease;varying vec3 vCloth;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec3 cloth=texture2D(map,vMapUv).rgb;
        vec2 uv=vec2(vCloth.x+.62*vCloth.z,vCloth.y-.34*vCloth.z+.3*vCloth.x);
        vec4 smallCloth=texture2D(uWeave,uv*vec2(8.7,12.3));
        float light=dot(cloth,vec3(.31,.57,.12));
        vec2 clothTile=1.-abs(mod(uv*vec2(1.33,1.51)+.44,2.)-1.);
        vec3 base=texture2D(uFabric,vec2(.014,.514)+.472*clothTile).rgb;
        float boot=1.-smoothstep(.206,.238,vCloth.y);
        base*=vec3(.93,1.09,.96)*clamp(.47+4.2*light,.44,1.43)*(.73+.4*smallCloth.g);
        base=mix(base,vec3(.235,.159,.091)*clamp(.29+light*3.5,.16,1.6),boot);
        diffuseColor.rgb=base*(.7+.3*smoothstep(.01,.39,vCloth.y));
        if(vMapUv.x<.25&&vMapUv.y<.25&&vCloth.y>1.515){
          // Short sun-bleached beard. Curve the growth line from the ears
          // below the cheek bones and leave the lips and nose uncovered.
          float x=abs(vCloth.x),y=vCloth.y-1.6,z=vCloth.z;
          vec2 grain=vec2(vCloth.x+.41*z,y+.37*z);
          vec4 stubble=texture2D(uWeave,grain*vec2(12.,4.5));
          float beardEdge=-.003+.053*smoothstep(.02,.075,x);
          float beard=1.-smoothstep(beardEdge-.009,beardEdge+.009,y+.015*(stubble.r-.5));
          float lip=1.-smoothstep(.005,.011,abs(y-.005+2.*x*x));
          float moustache=(1.-smoothstep(.015,.026,y+x*.19))*(1.-smoothstep(.022,.042,x));
          beard=max(beard,moustache)*(1.-lip*(1.-smoothstep(.016,.024,x)));
          beard*=smoothstep(-.01,.055,z);
          float fade=smoothstep(-.005,.036,y+.024*sin(vCloth.x*32.)+.018*stubble.g);
          beard=max(beard,fade*(1.-smoothstep(-.034,.023,z)));
          float sunShade=1.-.46*smoothstep(.049,.099,y);
          vec3 skin=cloth*vec3(.74,.66,.57)*(.75+.43*smallCloth.g)*sunShade;
          vec3 bristles=vec3(.068,.047,.034)*(.17+stubble.g*stubble.g*2.65)*(.68+stubble.r);
          diffuseColor.rgb=mix(skin,bristles,beard*.97);
        }
        diffuseColor.rgb*=.38+.62*vCrease;
      `,
      );
  };
  mat.customProgramCacheKey = () => 'operator-ripstop';
  return mat;
}

let shared;
export function outfit(hunter) {
  const { skin, model, partner } = hunter;
  if (!shared) {
    shared = {
      uniform: uniformGeometry(skin.geometry),
      material: uniformMaterial(model.map, model.fabric),
      ...operatorKit(model.joints, model.fabric),
    };
    shadeOperator(shared, model.occlusion);
  }
  skin.geometry = shared.uniform;
  skin.material = shared.material;
  const kit = new THREE.SkinnedMesh(shared.gear, shared.trim);
  kit.name = 'Operator equipment';
  kit.bind(skin.skeleton, skin.bindMatrix);
  kit.frustumCulled = false;
  kit.castShadow = kit.receiveShadow = true;
  hunter.body.add(kit);
  const pack = new THREE.Mesh(shared.pack, shared.trim);
  pack.castShadow = pack.receiveShadow = true;
  hunter.bones[1].add(pack);
  // Identify a teammate with a blue band instead of tinting their whole body.
  if (partner) {
    const band = new THREE.Mesh(shared.band, shared.blue);
    hunter.bones[3].add(band);
  }
  hunter.slung.position.set(-0.058, -0.131, -0.312);
  return pack;
}
