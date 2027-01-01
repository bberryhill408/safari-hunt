import { BufferAttribute, Vector4 } from '../lib/three.module.min.js';

export function readOcclusion(buffer) {
  const data = new Uint8Array(buffer);
  const end = data.indexOf(10);
  const offsets = end < 0 ? {} : JSON.parse(new TextDecoder().decode(data.subarray(0, end)));
  return (name, model) => {
    let at = end + 1 + offsets[name];
    for (const geo of [model.geos.near, model.geos.far]) {
      const count = geo.attributes.position.count;
      // A cached older bundle can lack this model. Keep it fully lit.
      const shade =
        at + count <= data.length ? data.subarray(at, at + count) : new Uint8Array(count).fill(255);
      geo.setAttribute('occlusion', new BufferAttribute(shade, 1, true));
      at += count;
    }
  };
}

// Bind-space grain follows the skin as it stretches. The baked visibility
// shades skylight in creases without darkening the sunlit side a second time.
export function coatMaterial(material, noise, model, name, hair = false) {
  const bare = ['hippo', 'elephant', 'rhino', 'crocodile'].includes(name);
  const nap = hair ? 1 : bare ? 0 : 0.78;
  const scale = bare ? 0.68 : hair ? 1.8 : 1.35;
  const params = new Vector4(scale, nap, model.body[0] * 0.62, name === 'elephant' ? 1 : bare ? 0.58 : 0.22);
  const previous = material.onBeforeCompile;
  const mane = name === 'lion' && hair;
  const giraffe = name === 'giraffe';
  const key = material.customProgramCacheKey() + (mane ? '|mane' : giraffe ? '|giraffe' : '');
  material.customProgramCacheKey = () => key + '|wildlife';
  material.onBeforeCompile = (s, renderer) => {
    previous.call(material, s, renderer);
    s.uniforms.uHide = { value: params };
    s.uniforms.uCoat = noise;
    s.vertexShader =
      'attribute float occlusion; varying vec4 vCoat;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCoat=vec4(position,occlusion);',
      );
    s.fragmentShader =
      'varying vec4 vCoat; uniform sampler2D uCoat; uniform vec4 uHide;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        ${
          mane
            ? `
        // Sun-bleached locks over a darker ruff. Break up the straight
        // edges of individual hair cards, especially near their tips.
        float crown=smoothstep(.52,1.18,vCoat.y);
        float strand=texture2D(uCoat,vec2(vMapUv.x*1.45,vMapUv.y*.053)).g;
        diffuseColor.rgb*=mix(vec3(.93,.87,.69),vec3(2.15,2.38,2.51),crown)
                          *(.59+.82*strand);
        diffuseColor.a*=smoothstep(.0,.28,vMapUv.y+.19*strand);`
            : ''
        }
        float nap=uHide.y;
        vec3 bindP=vCoat.xyz;
        vec2 st=vec2(bindP.z+.61*bindP.x,bindP.y+.37*bindP.x-bindP.z*.12)*uHide.x;
        vec4 patchTone=texture2D(uCoat,st*.6);
        // Short hairs sweep back over the flanks. Fine ridges and larger
        // branching creases take over on leathery hides.
        vec2 field=st+vec2(patchTone.r,patchTone.a)*.041;
        vec4 fold=texture2D(uCoat,field*vec2(.86,1.32));
        vec4 fiber=texture2D(uCoat,field*vec2(2.5-1.86*nap,3.15));
        float fur=(fiber.g-.5)*.81+(fiber.a-.5)*.33;
        float ridge=1.-smoothstep(.018,.14,fold.b);
        float wrinkles=(fold.a-.5)*.36-(ridge-.17)*.34+(fiber.g-.5)*.32;
        float relief=mix(wrinkles,fur,nap);
        float soil=1.-smoothstep(.0,uHide.z,bindP.y);
        float pigment=(patchTone.r-.5)*.32+(patchTone.a-.5)*.21;
        diffuseColor.rgb*=clamp(1.+pigment+relief*.69,.42,1.6)*(1.-.23*soil);
        diffuseColor.rgb+=vec3(.018,.010,.004)*soil*patchTone.a;
        diffuseColor.rgb*=mix(.74,1.,vCoat.w);
        ${
          giraffe
            ? `
          // Shade the patched sockets with a dark iris and a filtered catchlight.
          vec2 iris=vec2((bindP.z-1.482)/.054,(bindP.y-4.665)/.033);
          float lid=length(vec2(iris.x,iris.y-.19*iris.x));
          float margin=max(.11,fwidth(lid)*.56);
          float eye=(1.-smoothstep(1.-margin,1.+margin,lid))*smoothstep(.084,.11,abs(bindP.x));
          vec3 brown=mix(vec3(.006,.004,.003),vec3(.062,.029,.009),smoothstep(.4,.83,lid));
          diffuseColor.rgb=mix(diffuseColor.rgb,brown,eye);
          float glint=1.-smoothstep(.02,.155+margin*.3,length(iris-vec2(.24,.28)));
        `
            : ''
        }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.16*relief,.26,1.);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        // Convert the relief to a surface gradient in view space. The
        // mipmapped grain naturally averages out on small distant animals.
        vec3 dpX=-dFdx(vViewPosition),dpY=-dFdy(vViewPosition);
        vec3 rX=cross(dpY,normal),rY=cross(normal,dpX);
        float det=dot(dpX,rX);
        vec3 grad=(dFdx(relief)*rX+dFdy(relief)*rY)*sign(det)/max(abs(det),1.e-8);
        normal=normalize(normal-grad*.0042*uHide.w);`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
        reflectedLight.indirectDiffuse*=mix(.34,1.,vCoat.w)*(1.-.14*soil);
        reflectedLight.indirectSpecular*=mix(.18,1.,vCoat.w);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        ${
          mane
            ? `
        outgoingLight+=(.22+.39*crown)*reflectedLight.indirectDiffuse;`
            : ''
        }
        float rim=1.-saturate(dot(geometryViewDir,normalize(mix(nonPerturbedNormal,normal,.46))));
        float sheen=rim*rim*(.17+.83*rim);
        outgoingLight+=reflectedLight.indirectDiffuse*(.08+sheen*.23)*(1.-soil);
        #if NUM_DIR_LIGHTS > 0
          vec3 toSun=directionalLights[0].direction;
          float wrap=smoothstep(-.38,.62,dot(normal,toSun));
          float behind=saturate(-dot(toSun,geometryViewDir));
          vec3 tips=mix(diffuseColor.rgb,vec3(.42,.31,.19),.22);
          outgoingLight+=tips*directionalLights[0].color*sheen*(.046+.32*nap)
            *(wrap+behind*.48)*(1.+relief)*vCoat.w*(1.-soil*.7);
        #endif
        ${giraffe ? `outgoingLight+=eye*glint*vec3(.26,.29,.32)/(1.+margin*margin*9.);` : ''}
        #include <opaque_fragment>`,
        );
  };
  return material;
}
