// Render in linear light until the very last pass. The aim reticle, UI and map
// remain native-resolution HTML over the finished view.
import * as THREE from '../lib/three.module.min.js';
import { SUN, weatherLight, noiseMap, time } from './materials.js';

const vertexShader = `
varying vec2 st;
void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}
`;

// Soft highlight diffusion and occluded light radiating out from the sun.
// Sample the HDR view at quarter resolution and blur in the final pass.
const scatter = `
varying vec2 st;
uniform highp sampler2D source;
uniform vec2 pixel;
uniform vec3 disk;
void main(){
  vec2 dx=vec2(pixel.x,pixel.y);
  vec3 c=texture2D(source,st+dx).rgb+texture2D(source,st-dx).rgb+
         texture2D(source,st+vec2(dx.x,-dx.y)).rgb+texture2D(source,st+vec2(-dx.x,dx.y)).rgb;
  c*=.25;
  vec3 glow=min(vec3(3.),max(c-.64,vec3(0.)));
  vec2 ray=disk.xy-st;
  float w=disk.z*(1.-smoothstep(.0,.6,length(ray)));
  float veil=0.;
  if(w>.01) {
    for(int i=0;i<12;i++) {
      vec3 light=textureLod(source,st+ray*(.037*float(i)+.01),0.).rgb;
      veil+=smoothstep(.68,2.4,dot(light,vec3(.25,.65,.1)));
    }
  }
  gl_FragColor=vec4(glow,veil*w/12.);
}`;

const grade = `
varying vec2 st;
uniform highp sampler2D source, depth, glow, grain;
uniform vec2 pixel;
uniform vec3 disk;
uniform vec4 sky;
uniform mat4 inverseView, inverseLens;
uniform float clock, subjectDepth, focusWeight;
vec3 positionAt(vec2 uv){
  vec4 p=inverseLens*vec4(uv*2.-1.,textureLod(depth,uv,0.).x*2.-1.,1.);
  return p.xyz/p.w;
}
// Derivatives across a depth discontinuity can point almost straight through
// the scene. Use the shorter neighbour along each axis when estimating a normal.
vec3 edge(vec3 p, vec2 dp) {
  vec3 a=positionAt(st+dp)-p,b=p-positionAt(st-dp);
  return abs(a.z)<abs(b.z)?a:b;
}
float contact(vec3 p,float random){
  vec3 normal=normalize(cross(edge(p,vec2(pixel.x,0.)),edge(p,vec2(0.,pixel.y))));
  float apparent=-p.z*min(1.,inverseLens[1][1]*1.732);
  float radius=clamp(.11+apparent*.018,.12,.6);
  float extent=clamp(radius/(-2.*p.z*inverseLens[1][1]),.002,.044);
  float angle=6.283*random, weight=0.;
  vec2 sweep=vec2(cos(angle),sin(angle));
  vec2 stepSize=extent*vec2(pixel.x/pixel.y,1.);
  for(int i=0;i<10;i++) {
    float ring=(float(i)+.8)*.1;
    vec3 v=positionAt(st+stepSize*sweep*ring)-p;
    float distance2=dot(v,v);
    float occ=max(0.,dot(normal,v)*inversesqrt(.00001+distance2)-.115);
    weight+=occ*(1.-smoothstep(.04,1.,distance2/(radius*radius)));
    sweep=mat2(-.7374,.6755,-.6755,-.7374)*sweep;
  }
  return min(.55,weight*.157)*(1.-smoothstep(16.,43.,apparent));
}
// Telephoto background separation on the existing HDR pass. Keep the full
// animal and the ground by its feet sharp. Reject foreground samples to
// prevent dark fringes leaking out of a silhouette into the sky.
vec3 backdrop(vec3 center, float radius){
  vec3 sum=center;
  float count=1.;
  vec2 sweep=vec2(1.,0.);
  for(int i=0;i<8;i++) {
    vec2 uv=st+sweep*pixel*radius*sqrt((float(i)+1.)*.125);
    float w=smoothstep(4.,10.,-positionAt(uv).z-subjectDepth);
    sum+=textureLod(source,uv,0.).rgb*w;
    count+=w;
    sweep=mat2(-.7374,.6755,-.6755,-.7374)*sweep;
  }
  return sum/count;
}
void main(){
  vec3 p=positionAt(st);
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  vec3 c=texture2D(source,st).rgb;
  float blur=subjectDepth>0. ? focusWeight*smoothstep(10.,max(30.,subjectDepth*.48),-p.z-subjectDepth)
                             *(1.-smoothstep(.022,.071,inverseLens[1][1])) : 0.;
  if(blur>.08) c=backdrop(c,blur*min(1.65,.0018/pixel.y));
  else if(-p.z*min(1.,inverseLens[1][1]*1.732)<44.) c*=1.-contact(p,noise);
  if(-p.z<395.) {
    vec3 world=(inverseView*vec4(p,1.)).xyz;
    // World-anchored cloud shadows move independently of the camera.
    float sheet=textureLod(grain,world.xz*.00165+vec2(.0005,.00022)*clock,0.).r;
    float shade=smoothstep(.57,.79,sheet)*sky.x*(1.-sky.z);
    c*=vec3(1.)-vec3(.285,.235,.16)*shade;
    float rayLength=length(p);
    float aerial=(1.-exp(-rayLength*.0038))*sky.x;
    vec3 air=mix(vec3(.61,.75,.85),vec3(1.1,.66,.33),sky.y);
    c=mix(c,air,aerial*mix(.045,.23,smoothstep(.05,.45,inverseLens[1][1]))*(1.-smoothstep(110.,390.,rayLength)));
  }
  vec2 d=pixel*5.;
  vec4 bloom=texture2D(glow,st)*.20;
  bloom+=.125*(texture2D(glow,st+vec2(d.x,0.))+texture2D(glow,st-vec2(d.x,0.))
              +texture2D(glow,st+vec2(0.,d.y))+texture2D(glow,st-vec2(0.,d.y)));
  d*=1.5;
  bloom+=.075*(texture2D(glow,st+d)+texture2D(glow,st-d)
              +texture2D(glow,st+vec2(-d.x,d.y))+texture2D(glow,st+vec2(d.x,-d.y)));
  c+=.085*bloom.rgb+bloom.a*vec3(.19,.13,.068);
  // Cooler shade and warm highlights, with a gentle toe to retain detail in dark hides.
  vec2 frame=(st-.5)*2.;
  c*=1.-.13*smoothstep(.22,1.85,dot(frame,frame));
  c+=vec3(.007,.009,.011)*sky.x/(1.+4.*c);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  float value=dot(gl_FragColor.rgb,vec3(.22,.69,.09));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(value),.047);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(noise-.5)*.013;
}`;

// Direct-to-screen path for phones and Safari. Three includes this hook only
// when tone mapping to the canvas, so mirror and environment maps stay linear.
// Keep the same lifted shadows and warm highlights without an HDR framebuffer.
function installDirectGrade() {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping(vec3 color) {
        color=max(color,vec3(0.));
        color+=vec3(.009,.012,.015)/(1.+4.*color);
        vec3 film=ACESFilmicToneMapping(color);
        float luma=dot(film,vec3(.22,.69,.09));
        return mix(film,vec3(luma),.060);
      }`,
  );
  // The scope uses the same visibility limit as the world. Recover
  // contrast in clear air as the field narrows, preserving rain and fog.
  const chunks = THREE.ShaderChunk;
  const optic = 'varying float vOptic;\n';
  chunks.fog_pars_vertex = optic + chunks.fog_pars_vertex;
  chunks.fog_pars_fragment = optic + chunks.fog_pars_fragment;
  chunks.fog_vertex += '\nvOptic = smoothstep(2.2, 16., projectionMatrix[1][1]);';
  THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
    'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    `float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
     float contrast = vOptic * smoothstep(120.,236.,fogFar);
     float glass = smoothstep(.41,1.,(vFogDepth-fogNear)/(fogFar-fogNear));
     fogFactor = mix(fogFactor, .095*fogFactor+.905*glass*glass, contrast);
     #ifdef TONE_MAPPING
       float vapour=1.-exp(-.011*max(0.,vFogDepth-2.));
       fogFactor=mix(fogFactor,1.,vapour*mix(.27,.039,contrast));
       // Forward scattering in sunlit dust. Use the actual light direction
       // and intensity so the veil falls away at night and under rain clouds.
       #if (defined(STANDARD) || defined(LAMBERT)) && NUM_DIR_LIGHTS > 0
         float toward=clamp(dot(-normalize(vViewPosition),directionalLights[0].direction),0.,1.);
         vec3 sunlight=directionalLights[0].color;
         float dust=1.-exp(-.069*max(0.,vFogDepth-3.));
         float forwardLight=(.018*pow(toward,12.)+.122*pow(toward,110.))*dust*(1.-.85*contrast);
         gl_FragColor.rgb+=(1.-gl_FragColor.rgb)*sunlight*forwardLight;
       #endif
     #endif`,
  );
}

export function createFilmLight(renderer, scene, camera) {
  // Safari can report half-float support yet produce black holes in alpha-cut
  // tree canopies. Use direct ACES rendering there, even with High reflections.
  installDirectGrade();
  const webkit = navigator.vendor === 'Apple Computer, Inc.' || /iPhone|iPad|iPod/.test(navigator.userAgent);
  const supported =
    !webkit &&
    (renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'));
  const size = new THREE.Vector2(),
    v = new THREE.Vector3();
  let buffer, haze;
  const params = {
    source: { value: null },
    glow: { value: null },
    depth: { value: null },
    pixel: { value: new THREE.Vector2() },
    disk: { value: new THREE.Vector3() },
    sky: weatherLight,
    grain: noiseMap,
    subjectDepth: { value: 0 },
    focusWeight: { value: 0 },
    clock: time,
    inverseView: { value: camera.matrixWorld },
    inverseLens: { value: camera.projectionMatrixInverse },
  };
  const surface = new THREE.PlaneGeometry(2, 2);
  const pass = (fragmentShader) => {
    const screen = new THREE.Mesh(
      surface,
      new THREE.ShaderMaterial({
        uniforms: params,
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    );
    screen.frustumCulled = false;
    return screen;
  };
  const bloom = pass(scatter),
    finish = pass(grade);
  renderer.info.autoReset = false;
  function resize(quality) {
    // Medium is the default on phones. Keep it to one render and avoid the
    // extra color and depth buffers on tile-based mobile GPUs.
    const off = quality === 'low' || quality === 'medium' || !supported;
    const samples = quality === 'ultra' ? 4 : 2;
    if (buffer && (off || buffer.samples !== samples)) {
      buffer.dispose();
      haze.dispose();
      buffer = haze = null;
    }
    renderer.toneMapping = off ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
    if (off) return;
    renderer.getDrawingBufferSize(size);
    const { x: w, y: h } = size;
    if (!buffer) {
      buffer = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        depthTexture: new THREE.DepthTexture(w, h),
        samples,
      });
      haze = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    }
    buffer.setSize(w, h);
    haze.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    params.source.value = buffer.texture;
    params.depth.value = buffer.depthTexture;
    params.glow.value = haze.texture;
    params.pixel.value.set(1 / w, 1 / h);
  }
  function draw(focus) {
    if (!buffer) {
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(buffer);
    renderer.render(scene, camera);
    params.subjectDepth.value = 0;
    if (focus) {
      v.copy(focus).applyMatrix4(camera.matrixWorldInverse);
      const height = -v.z / camera.projectionMatrix.elements[5];
      // The ground anchor can be on a neighbouring member of the herd.
      // Keep that whole group in focus instead of pulsing the blur as
      // an animal crosses the edge of the sight.
      if (v.z < 0) {
        const projection = camera.projectionMatrix.elements;
        const x = v.x + (v.z * projection[8]) / projection[0];
        const y = v.y + (v.z * projection[9]) / projection[5];
        const edge = Math.max(Math.abs(x) - height * camera.aspect, Math.abs(y) - height - 2);
        params.focusWeight.value = Math.min(1, Math.max(0, (18 - edge) / 8));
        params.subjectDepth.value = -v.z;
      }
    }
    v.copy(SUN).transformDirection(camera.matrixWorldInverse);
    const shining = v.z < -0.35 ? weatherLight.value.x * (1 - weatherLight.value.z) : 0;
    if (shining) v.applyMatrix4(camera.projectionMatrix);
    params.disk.value.set(0.5 + v.x * 0.5, 0.5 + v.y * 0.5, shining);
    renderer.setRenderTarget(haze);
    renderer.render(bloom, camera);
    renderer.setRenderTarget(null);
    renderer.render(finish, camera);
  }
  return { draw, resize };
}
