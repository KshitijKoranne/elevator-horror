// The picture: photo-real plates in layers, drawn with Three.js.
// Back to front: corridor plate, people and monsters in the corridor,
// the two door halves, the lift interior (with a hole where the doors are),
// then anyone stepping into the lift, then the jump scare.
// World units are lift-plate pixels, y up, origin at the plate centre.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { makePeople } from './people.js';

export const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const ART = '/art/';

// door opening in each lift photo, in image pixels: [left, top, right, bottom]
// eye level sits 76% up the door (1.6 m of a 2.1 m door)
const LIFTS = {
  mumbai: { door: [558, 398, 992, 1322], tint: [1, 0.97, 0.9] },
  kolkata: { door: [572, 382, 982, 1330], tint: [1, 0.93, 0.78] },
  gurugram: { door: [550, 452, 1000, 1366], tint: [0.85, 0.92, 1.05] },
};
const COR_FOV = 68 * Math.PI / 180, EYE = 1.6, CEIL = 2.8;
export const DOOR_Z = -0.35, FAR_Z = -23.4;

const VS = `uniform vec4 uvRect; varying vec2 vUv; varying vec2 vW;
void main(){ vUv = mix(uvRect.xy, uvRect.zw, uv); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `uniform sampler2D map; uniform vec4 clip, uvRect; uniform float clipMode, opacity, wobble, time, lumaKey; uniform vec3 color, add;
varying vec2 vUv; varying vec2 vW;
void main(){
  bool inside = vW.x > clip.x && vW.x < clip.z && vW.y > clip.y && vW.y < clip.w;
  if (clipMode == 1.0 && !inside) discard;
  if (clipMode == 2.0 && inside) discard;
  vec2 uv = vUv;
  uv.x += sin(uv.y * 30.0 + time * 5.0) * wobble * (uvRect.z - uvRect.x) * 0.03;
  vec4 c = texture2D(map, uv);
  if (lumaKey > 0.0) c.a *= smoothstep(0.012, 0.06, c.r - max(c.g, c.b)); // keep only the red of the blood (linear colour)
  if (c.a < 0.02) discard;
  gl_FragColor = vec4(c.rgb * color + add * c.a, c.a * opacity);
  #include <colorspace_fragment>
}`;
function layerMat(map) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      map: { value: map }, uvRect: { value: new THREE.Vector4(0, 0, 1, 1) }, clip: { value: new THREE.Vector4() },
      clipMode: { value: 0 }, opacity: { value: 1 }, lumaKey: { value: 0 }, wobble: { value: 0 }, time: { value: 0 },
      color: { value: new THREE.Color(1, 1, 1) }, add: { value: new THREE.Color(0, 0, 0) },
    },
  });
}
// Integrated motor velocity. Short acceleration and braking ramps, constant cruise.
// Absolute progress keeps reversals, skipped frames and game timing in sync.
function doorTravel(t) {
  if (t <= 0.01) return 0;
  if (t >= 1) return 1;
  const ramp = 0.135, d = Math.min(t, 1 - t), u = d / ramp;
  const run = d < ramp ? d * u * u * (1 - 0.5 * u) : d - 0.5 * ramp;
  const p = run / (1 - ramp);
  return t < 0.5 ? p : 1 - p;
}

// Crop these axis-aligned plates before rasterization, keeping the original photo scale.
const OPENING_VS = `
uniform vec4 uvRect, clip;
#ifdef DOOR_PANEL
uniform vec4 aperture;
#endif
varying vec2 vUv, vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec2 q = w.xy;
  #ifdef DOOR_PANEL
    // Half a screen pixel of coverage at each moving edge, stopping at the centre.
    float side = sign(modelMatrix[3].x - aperture.x);
    q.x -= side * (0.5 - side * position.x) * min(aperture.y, 0.5 * aperture.z);
  #endif
  vW = clamp(q, clip.xy, clip.zw);
  vec2 size = vec2(modelMatrix[0].x, modelMatrix[1].y);
  vUv = mix(uvRect.xy, uvRect.zw, uv + (vW - w.xy) / size);
  w.xy = vW;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Aperture carries the world-space centre, half width, pixel footprint and seal release.
// Sight carries the horizontal vanishing-point offset and inverse eye height above the sill.
const ENTRANCE_FS = `
uniform sampler2D map;
uniform vec4 clip, uvRect, aperture;
uniform vec2 sight;
uniform vec3 color, spillL, spillR;
varying vec2 vUv, vW;
float band(float d, float width){ return 1.0 - smoothstep(0.0, width, d); }
vec3 incident(float x){
  return mix(spillL, spillR, clamp(0.5 + x / (clip.z - clip.x), 0.0, 1.0));
}
void main(){
  float x = vW.x - aperture.x;
  float edge = abs(x) - aperture.y;
  float jamb = min(vW.x - clip.x, clip.z - vW.x);
  float sill = vW.y - clip.y;
  float head = clip.w - vW.y;
  #ifdef DOOR_PANEL
    vec4 c = texture2D(map, clamp(vUv, uvRect.xy, uvRect.zw));
    vec3 rgb = c.rgb * color;
    if (aperture.y > 0.0) {
      float d = max(0.0, edge);
      float px = aperture.z;
      // A dark meeting seal, a rolled steel lip and a broader grazing reflection.
      float lip = band(abs(d - 3.4), max(1.75, px)) * min(1.0, 1.75 / px);
      float seal = 1.0 - 0.54 * band(d, 2.7);
      float pocket = 1.0 - 0.40 * band(jamb, 23.0) - 0.31 * band(head, 34.0) - 0.36 * band(sill, 13.0);
      vec3 reflected = incident(x) * (0.155 * lip + 0.026 * band(d, 24.0));
      reflected *= vec3(0.67) + 0.65 * c.rgb;
      vec3 metal = (rgb * seal + reflected + color * (0.004 * lip)) * pocket;
      rgb = mix(rgb, metal, aperture.w);
      // Integrate the slit across one pixel, including the first fraction of an opening.
      float uncovered = clamp(min(2.0 * aperture.y, 0.5 * px - edge) / px, 0.0, 1.0);
      c.a *= 1.0 - uncovered;
    }
    gl_FragColor = vec4(rgb, c.a);
  #else
    if (jamb > 0.0 && sill > 0.0 && head > 0.0) {
      // The recessed opening shades everything behind the doors in the same pass.
      if (edge >= 0.0 || (edge < -10.0 && head > 28.0 && sill > 148.0)) discard;
      float shade = 0.21 * band(-edge, 10.0) + 0.22 * band(head, 28.0) + 0.35 * band(sill, 10.0);
      if (sill < 148.0) {
        float z = sill * sight.y;
        float projected = abs(x - sight.x * z) - aperture.y * (1.0 - z);
        float penumbra = 3.0 + 0.23 * sill;
        shade += 0.24 * band(sill, 148.0) * smoothstep(-penumbra, penumbra, projected);
      }
      if (shade < 0.002) discard;
      gl_FragColor = vec4(0.0, 0.0, 0.0, min(0.62, shade) * aperture.w);
      return;
    }
    vec4 c = texture2D(map, vUv);
    vec3 rgb = c.rgb * color;
    if (aperture.y > 0.0) {
      if (sill <= 0.0) {
        // Project the opening towards the observer. The two softened edges cancel
        // at closure and spread independently as the light crosses the floor.
        float run = -sill;
        float z = run * sight.y;
        float projected = x + sight.x * z;
        float reach = aperture.y * (1.0 + z);
        float penumbra = 3.0 + 0.34 * run;
        float visible = smoothstep(-penumbra, penumbra, projected + reach)
                      - smoothstep(-penumbra, penumbra, projected - reach);
        float decay = 1.0 / (1.0 + 0.009 * run);
        float rail = 0.085 * band(abs(run - 3.5), 2.1) + 0.022 * band(run, 22.0);
        float contact = (1.0 - visible) * band(run, 25.0) * smoothstep(-4.0, 12.0, jamb);
        rgb *= 1.0 - 0.14 * contact * aperture.w;
        rgb += incident(projected / (1.0 + z)) * visible * decay * decay
             * (vec3(0.038 + rail) + c.rgb * 0.56);
      } else if (min(jamb, head) > -52.0) {
        // Reflected light on the stationary frame becomes strongest as the leaves clear it.
        float depth = max(0.0, -min(jamb, head));
        float grazing = 1.0 / (1.0 + 0.024 * max(0.0, edge));
        float weight = aperture.w * grazing * grazing * band(depth, 52.0);
        rgb += incident(x) * weight * (vec3(0.026 + 0.068 * band(depth, 6.0)) + 0.43 * c.rgb);
      }
    }
    gl_FragColor = vec4(rgb, c.a);
  #endif
  #include <colorspace_fragment>
}`;
const quad = new THREE.PlaneGeometry(1, 1);
const footQuad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

const FX = {
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, vignette: { value: 1.1 },
    aberration: { value: 0.0012 }, danger: { value: 0 }, flash: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, aberration, danger, flash;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time * 61.7) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float d = dot(c, c);
      vec2 off = c * (aberration + danger * 0.006) * (1.0 + d * 4.0);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // Restrict the pulse to peripheral vision so the centre keeps its original colour.
      col *= 1.0 - danger * smoothstep(0.04, 0.36, d) * (0.41 + 0.12 * sin(time * 7.0));
      col += (hash(vUv * 1000.0) - 0.5) * grain;
      col *= 1.0 - smoothstep(0.15, 0.8, d * vignette * (1.0 + danger * 0.5));
      col = mix(col, vec3(0.5, 0.0, 0.0), flash);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

let index = { files: [] };
const sheets = {}, plates = {};
async function plate(id) {
  if (!plates[id]) plates[id] = loader.loadAsync(ART + id + '.webp').then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  return plates[id];
}
const small = matchMedia('(pointer: coarse)').matches;
async function sheet(id) {
  // phones get the 512 px sheet; frames sit in a grid of cols
  if (!sheets[id]) sheets[id] = fetch(ART + id + '.json').then(r => r.json()).then(async m => {
    const s = small && m.sm ? { ...m, ...m.sm } : m;
    return { ...s, cols: s.cols || s.frames, tex: await plate(small && m.sm ? id + '-sm' : id) };
  });
  return sheets[id];
}
const has = id => index.files.includes(id);
const pickId = (want, fallbacks) => [want, ...fallbacks].find(has);

export function createStage(canvas) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  renderer.setClearColor(0x000000, 1);
  // layers: 0 corridor and its photo people, 1 3D people in the corridor, 2 doors and lift,
  // 3 3D people stepping into the lift, 4 the jump scare
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  const camFront = camera.clone(), camTop = camera.clone();
  camFront.layers.set(2); camTop.layers.set(4);
  const persp = new THREE.PerspectiveCamera(), persp2 = new THREE.PerspectiveCamera();
  persp.layers.set(1); persp2.layers.set(3);
  scene.fog = new THREE.Fog(0x000000, 3, 27);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x201810, 1), key = new THREE.DirectionalLight(0xffffff, 1);
  key.position.set(0.4, 3, 2); hemi.layers.enableAll(); key.layers.enableAll(); key.target.layers.enableAll();
  scene.add(hemi, key, key.target);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const passes = [camera, persp, camFront, persp2, camTop].map((c, i) => { const p = new RenderPass(scene, c); p.clear = i === 0; return p; });
  passes.forEach(p => composer.addPass(p));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.35, 0.5, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fx = new ShaderPass(FX);
  composer.addPass(fx);

  // layers
  const cor = new THREE.Mesh(quad, layerMat(null)); cor.renderOrder = 0;
  const doorL = new THREE.Mesh(quad, layerMat(null)), doorR = new THREE.Mesh(quad, layerMat(null));
  doorL.renderOrder = doorR.renderOrder = 500;
  const lift = new THREE.Mesh(quad, layerMat(null)); lift.renderOrder = 600;
  const scare = new THREE.Mesh(quad, layerMat(null)); scare.renderOrder = 900; scare.visible = false;
  const blood = new THREE.Mesh(quad, layerMat(null)); blood.renderOrder = 950; blood.visible = false;
  blood.material.uniforms.lumaKey.value = 1;
  scene.add(cor, doorL, doorR, lift, scare, blood);
  for (const m of [doorL, doorR, lift]) m.layers.set(2);
  for (const m of [scare, blood]) m.layers.set(4);
  const probeL = new THREE.Color(0, 0, 0), probeR = new THREE.Color(0, 0, 0);
  const entrance = {
    aperture: { value: new THREE.Vector4() }, sight: { value: new THREE.Vector2() },
    spillL: { value: new THREE.Color(0, 0, 0) }, spillR: { value: new THREE.Color(0, 0, 0) },
  };
  // These four plates always face the camera. Keep the existing draw order and passes.
  for (const m of [cor, doorL, doorR, lift]) {
    const mat = m.material;
    mat.side = THREE.FrontSide;
    if (m !== lift) mat.vertexShader = OPENING_VS;
    if (m === cor) continue;
    Object.assign(mat.uniforms, entrance);
    mat.fragmentShader = ENTRANCE_FS;
    if (m !== lift) mat.defines = { DOOR_PANEL: 1 };
  }

  let L = null, P = 1536, door = null, corW = 1, f = 1, D0 = 3, vp = new THREE.Vector2();
  const mood = new THREE.Color(0.6, 0.6, 0.6);
  // soft shadow under feet
  const sc = document.createElement('canvas'); sc.width = 64; sc.height = 16;
  const sx = sc.getContext('2d'), gr = sx.createRadialGradient(32, 8, 0, 32, 8, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  sx.setTransform(1, 0, 0, 0.25, 0, 6); sx.fillStyle = gr; sx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(sc);
  const sprites = new Set();
  // A reflection confined to the metal between the jambs.
  const reflection = new THREE.Mesh(quad, layerMat(null));
  reflection.layers.set(2); reflection.renderOrder = 550; reflection.visible = false;
  reflection.material.uniforms.clipMode.value = 1;
  scene.add(reflection);
  const { Person, all: people } = makePeople(scene, shadowTex);
  let view = { w: 1, h: 1, cx: 0, cy: 0 };

  // image pixel -> world
  const wx = x => x - P / 2, wy = y => P / 2 - y;

  async function setBuilding(id) {
    L = LIFTS[id];
    const t = await plate(pickId('lift-' + id, ['lift-mumbai']));
    P = t.image.width;
    const [x0, y0, x1, y1] = L.door;
    door = { x0: wx(x0), x1: wx(x1), y0: wy(y1), y1: wy(y0), w: x1 - x0, h: y1 - y0 };
    door.cx = (door.x0 + door.x1) / 2; door.cy = (door.y0 + door.y1) / 2;
    lift.material.uniforms.map.value = t;
    lift.scale.set(P, P, 1);
    lift.material.uniforms.clip.value.set(door.x0, door.y0, door.x1, door.y1);
    for (const [m, s] of [[doorL, 0], [doorR, 1]]) {
      const u = m.material.uniforms;
      u.map.value = t;
      u.uvRect.value.set((x0 + s * door.w / 2) / P, 1 - y1 / P, (x0 + (s + 1) * door.w / 2) / P, 1 - y0 / P);
      u.clip.value.copy(lift.material.uniforms.clip.value);
      m.scale.set(door.w / 2, door.h, 1);
    }
    vp.set(door.cx, door.y0 + door.h * 0.76);
    stage.building = id;
    stage.corridors = index.files.filter(n => n.startsWith('cor-' + id + '-'));
    if (!stage.corridors.length) stage.corridors = index.files.filter(n => n.startsWith('cor-'));
    await setCorridor(0);
    resize();
  }

  async function setCorridor(n) {
    const id = stage.corridors[n % stage.corridors.length];
    const t = await plate(id);
    const u = cor.material.uniforms;
    u.map.value = t;
    // draw it big enough to fill the door, its vanishing point on the lift's eye level
    const aspect = t.image.height / t.image.width, vpy = aspect > 1 ? 0.5 : 0.46;
    const above = door.y1 - vp.y, below = vp.y - door.y0;
    const corH = Math.max(above / vpy, below / (1 - vpy), door.w * 1.5 * aspect) * 1.06;
    corW = corH / aspect;
    cor.scale.set(corW, corH, 1);
    u.clip.value.set(door.x0, door.y0, door.x1, door.y1);
    u.clipMode.value = 1;
    f = (corW / 2) / Math.tan(COR_FOV / 2);
    D0 = f * 1.7 / (0.82 * door.h); // how far the threshold is from the photo's camera
    cor.userData.vpy = vpy;
    // match people to the corridor's light
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const x = c.getContext('2d'); x.drawImage(t.image, 0, 0, 8, 8);
    const px = x.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
    const m = Math.max(r, g, b) || 1, lum = (r + g + b) / (3 * 64 * 255);
    const k = 0.42 + lum * 0.9;
    mood.setRGB(r / m * k, g / m * k, b / m * k);

    // Reuse the existing thumbnail to measure linear light through each half of the
    // doorway. Fractional cell coverage keeps bright walls outside the view from bleeding in.
    const radius = 4 * door.w / corW;
    const row0 = 8 * (vpy - above / corH), row1 = 8 * (vpy + below / corH);
    const invArea = 1 / Math.max(0.0001, radius * (row1 - row0));
    const swatch = new THREE.Color();
    probeL.setRGB(0, 0, 0); probeR.setRGB(0, 0, 0);
    for (let row = 0; row < 8; row++) {
      const dy = Math.max(0, Math.min(row + 1, row1) - Math.max(row, row0));
      if (!dy) continue;
      for (let col = 0; col < 8; col++) {
        const dx = Math.min(1, radius + 0.5 - Math.abs(col - 3.5));
        if (dx <= 0) continue;
        const i = (row * 8 + col) * 4;
        swatch.setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, THREE.SRGBColorSpace);
        (col < 4 ? probeL : probeR).add(swatch.multiplyScalar(dx * dy * invArea));
      }
    }
  }

  // a person or monster in the corridor; x, y in metres, z in game depth
  class Sprite {
    constructor(id, opt = {}) {
      this.pos = new THREE.Vector3();
      this.mesh = new THREE.Mesh(footQuad, layerMat(null));
      this.mesh.visible = false;
      this.u = this.mesh.material.uniforms;
      this.u.clipMode.value = 1;
      this.height = opt.height || 1.7;
      this.ceiling = !!opt.ceiling;
      this.flip = Math.random() < 0.5;
      this.ghost = opt.ghost || 0;
      this.rate = 1; this.t = Math.random() * 10; this.visible = true; this.alpha = 1; this.glow = 0;
      this.hold = false; this.enter = 0; this.side = Math.random() < 0.5 ? -1 : 1;
      this.gait = 0; this.sway = 0; this.twitch = 0; this.ph = Math.random() * 6;
      if (id) sheet(id).then(s => { this.s = s; this.u.map.value = s.tex; }).catch(() => {});
      this.shadow = new THREE.Mesh(quad, layerMat(shadowTex)); this.shadow.visible = false;
      this.shadow.material.uniforms.clipMode.value = 1;
      scene.add(this.mesh, this.shadow); sprites.add(this);
    }
    swap(id) { return sheet(id).then(s => { this.s = s; this.u.map.value = s.tex; }); }
    dispose() { scene.remove(this.mesh, this.shadow); this.mesh.material.dispose(); this.shadow.material.dispose(); sprites.delete(this); }
  }

  function placeSprite(a, dt, light) {
    const s = a.s;
    if (!s) return;
    // steps follow the ground covered, so feet never slide: one clip loop = one stride (two steps)
    const moved = a.lx == null ? 0 : Math.hypot(a.pos.x - a.lx, a.pos.z - a.lz);
    a.lx = a.pos.x; a.lz = a.pos.z;
    const strided = a.stride && s.frames > 1;
    if (!a.hold) a.t += strided ? moved / a.stride * s.frames / s.fps : dt * a.rate;
    const fr = Math.floor(a.t * s.fps) % s.frames;
    // code-made motion: a step bob and lean for cut-outs, sway, twitch
    let bob = 0, rot = a.sway, sq = 1, jx = 0;
    if (a.gait && !a.hold) {
      a.ph += strided ? moved / a.stride * Math.PI * 2 : dt * a.gait * Math.PI * 2;
      const k = s.frames > 1 ? 0.25 : 1;
      bob = Math.abs(Math.sin(a.ph)) * 0.05 * k; rot += Math.sin(a.ph) * 0.04 * k; sq = 1 - Math.abs(Math.cos(a.ph)) * 0.025 * k;
    }
    if (a.ghost) bob += Math.sin(stage.time * 1.3 + a.ph) * 0.04;
    if (a.twitch && Math.random() < 0.15 * a.twitch) { rot += (Math.random() - 0.5) * 0.25 * a.twitch; jx = (Math.random() - 0.5) * 0.08 * a.twitch; }
    const cx = fr % s.cols, cy = Math.floor(fr / s.cols), rows = Math.ceil(s.frames / s.cols);
    a.u.uvRect.value.set(cx / s.cols, 1 - (cy + 1) / rows, (cx + 1) / s.cols, 1 - cy / rows);
    // stepping into the lift: come close, drift to a side, fade
    const d = Math.max(0.3, D0 + (DOOR_Z - a.pos.z) - a.enter * D0 * 0.45);
    const hpx = f * a.height / d, wpx = hpx * s.w / s.h;
    const camShift = (cor.position.x - door.cx);
    const x = door.cx + camShift * 0.4 + f * (a.pos.x + jx + a.side * a.enter * 0.7) / d;
    const corY = cor.position.y + cor.scale.y * (0.5 - cor.userData.vpy);
    let y = corY - f * (EYE - a.pos.y - bob) / d;
    a.mesh.scale.set(a.flip ? -wpx : wpx, hpx * sq, 1);
    if (a.ceiling) { y = corY + f * (CEIL - EYE) / d; a.mesh.scale.y = -hpx; }
    a.mesh.position.set(x, y, 0);
    a.mesh.rotation.z = a.ceiling ? -rot : rot;
    a.mesh.renderOrder = a.enter > 0 ? 700 : 100 + Math.round(400 - d * 15);
    a.mesh.layers.set(a.enter > 0 ? 2 : 0); a.shadow.layers.set(a.mesh.layers.mask === 1 ? 0 : 2);
    a.u.clipMode.value = a.enter > 0 ? 0 : 1;
    a.u.clip.value.copy(lift.material.uniforms.clip.value);
    const fog = 1 - 0.8 * THREE.MathUtils.smoothstep(d, 3, 22);
    const k = light * fog;
    a.u.color.value.setRGB(mood.r * k, mood.g * k, mood.b * k);
    const sh = a.shadow, su = sh.material.uniforms;
    sh.visible = a.visible && !a.noShadow && !a.ceiling && a.enter === 0 && a.pos.y < 0.3;
    sh.position.set(x, corY - f * EYE / d, 0); sh.scale.set(wpx * 1.5, wpx * 0.35, 1);
    sh.renderOrder = a.mesh.renderOrder - 1; su.clip.value.copy(a.u.clip.value); su.opacity.value = 0.8 * fog;
    a.u.add.value.setRGB(a.glow * 0.5, a.glow * 0.02, a.glow * 0.02);
    a.u.opacity.value = a.alpha * (a.ghost ? 0.78 : 1) * (1 - a.enter);
    a.u.wobble.value = a.ghost;
    a.u.time.value = stage.time;
    a.mesh.visible = a.visible && a.enter < 1;
  }

  function resize() {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setPixelRatio(Math.min(devicePixelRatio, stage.quality === 'low' ? 1 : 1.75));
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    if (!door) return;
    // show as much of the lift as fits, always the whole door with a margin
    let vh = Math.min(P, P / aspect), vw = vh * aspect;
    if (vw < door.w * 1.25) { vw = door.w * 1.25; vh = vw / aspect; }
    if (vh < door.h * 1.12) { vh = door.h * 1.12; vw = vh * aspect; }
    vw = Math.min(vw, P * 1.0); vh = Math.min(vh, P);
    view = { w: vw * 0.97, h: vh * 0.97, cx: door.cx, cy: Math.min(Math.max(door.cy, -P / 2 + vh / 2), P / 2 - vh / 2) };
  }
  addEventListener('resize', resize);

  function setQuality(q) { stage.quality = q; bloom.enabled = q !== 'low'; resize(); }

  // per frame: s = { door 0..1, light, liftLight, look {x,y}, shake, danger, flash, scare }
  function render(dt, s) {
    stage.time += dt;
    if (!door) return;
    const sh = s.shake * 14;
    const jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
    const lx = s.look.x * 40, ly = s.look.y * 30;
    const bob = Math.sin(stage.time * 1.1) * 3;
    camera.left = -view.w / 2; camera.right = view.w / 2; camera.top = view.h / 2; camera.bottom = -view.h / 2;
    camera.position.set(view.cx + jx, view.cy + jy + bob, 5);
    camera.updateProjectionMatrix();
    for (const c of [camFront, camTop]) { c.left = camera.left; c.right = camera.right; c.top = camera.top; c.bottom = camera.bottom; c.position.copy(camera.position); c.updateProjectionMatrix(); }
    // near things move more than far things when the head moves
    lift.position.set(-lx, -ly, 0);
    const lu = lift.material.uniforms; lu.clip.value.set(door.x0 - lx, door.y0 - ly, door.x1 - lx, door.y1 - ly);
    const lk = s.liftLight;
    lu.color.value.setRGB(lk, lk, lk);
    const half = door.w / 2, open = doorTravel(s.door) * half * 0.98;
    const release = THREE.MathUtils.smoothstep(open, 0, 9);
    // The runners sit just behind the jamb. Keep both rigid leaves mechanically coupled.
    const mid = door.cx - lx + THREE.MathUtils.clamp(lx * 0.035, -1.5, 1.5) * release;
    const pixel = view.w / Math.max(1, renderer.domElement.width);
    entrance.aperture.value.set(mid, open, pixel, release);
    doorL.position.set(mid - half / 2 - open, door.cy - ly, 0);
    doorR.position.set(mid + half / 2 + open, door.cy - ly, 0);
    for (const m of [doorL, doorR]) { m.material.uniforms.clip.value.copy(lu.clip.value); m.material.uniforms.color.value.setRGB(lk, lk, lk); }
    const ru = reflection.material.uniforms;
    reflection.visible = !!(s.signal && ru.map.value && !s.door);
    if (reflection.visible) {
      ru.clip.value.copy(lu.clip.value);
      reflection.position.set(door.cx - lx * 0.6, door.cy - ly * 0.6, 0);
      reflection.scale.set(door.h * 0.68, door.h * 1.02, 1);
      ru.opacity.value = s.signal;
      ru.color.value.setRGB(0.62, 0.71, 0.74);
    }
    const vpyWorld = vp.y;
    cor.position.set(door.cx - lx * 0.25, vpyWorld - cor.scale.y * (0.5 - cor.userData.vpy) - ly * 0.25, 0);
    cor.visible = s.door > 0.01;
    const cu = cor.material.uniforms, frame = lu.clip.value;
    const reveal = open + pixel;
    cu.clip.value.set(Math.max(frame.x, mid - reveal), frame.y, Math.min(frame.z, mid + reveal), frame.w);
    entrance.sight.value.set(cor.position.x - mid, 1 / Math.max(1, vpyWorld - ly * 0.25 - frame.y));
    const ck = s.light + s.lightning * 1.3, strike = s.lightning || 0;
    cu.color.value.setRGB(ck * L.tint[0], ck * L.tint[1], ck * L.tint[2]);
    cu.add.value.setRGB(strike * 0.04, strike * 0.055, strike * 0.08);
    entrance.spillL.value.copy(probeL).multiply(cu.color.value).add(cu.add.value);
    entrance.spillR.value.copy(probeR).multiply(cu.color.value).add(cu.add.value);
    for (const a of sprites) { placeSprite(a, dt, s.light + s.lightning * 0.6); if (!cor.visible && !a.enter) a.mesh.visible = false; }
    // the 3D camera sees exactly what the corridor photo's camera saw
    const corY = cor.position.y + cor.scale.y * (0.5 - cor.userData.vpy);
    const cx = (door.cx + (cor.position.x - door.cx) * 0.4 - camera.position.x) / (view.w / 2), cy = (corY - camera.position.y) / (view.h / 2);
    const n = 0.05, fr = 60;
    for (const c of [persp, persp2]) {
      c.position.set(0, EYE, DOOR_Z + D0); c.updateMatrixWorld();
      c.projectionMatrix.set(2 * f / view.w, 0, -cx, 0, 0, 2 * f / view.h, -cy, 0, 0, 0, -(fr + n) / (fr - n), -2 * fr * n / (fr - n), 0, 0, -1, 0);
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
    const lk2 = s.light + s.lightning * 0.6;
    hemi.color.copy(mood).multiplyScalar(2.2 * lk2); hemi.groundColor.copy(mood).multiplyScalar(0.35 * lk2);
    key.color.copy(mood).multiplyScalar(1.6 * lk2);
    for (const p of people) { p.update(dt); if (!cor.visible && !p.enter) p.group.visible = p.shadow.visible = false; }
    // jump scare: the face fills the screen and keeps coming
    if (s.scare) {
      scare.visible = true;
      const k = s.scare.t;
      const z = 1 + k * 0.35;
      scare.position.set(camera.position.x + jx * 2, camera.position.y + jy * 2, 0);
      const img = scare.material.uniforms.map.value?.image;
      const ar = img ? img.width / img.height : 16 / 9;
      const sw = Math.max(view.w, view.h * ar) * z;
      scare.scale.set(sw, sw / ar, 1);
      if (s.scare.collector) scare.position.y -= sw / ar * 0.347;
      scare.material.uniforms.opacity.value = Math.min(1, k * 8);
      // blood hits the screen a moment later, then runs
      const bu = blood.material.uniforms;
      blood.visible = !!(s.scare.gore && bu.map.value && k > 0.35);
      const bs = Math.max(view.w, view.h) * 1.05;
      blood.position.set(camera.position.x, camera.position.y + view.h / 2 - bs * 0.35 - (k - 0.35) * view.h * 0.04, 0); // drip line sits on the top edge
      blood.scale.set(bs, bs, 1);
      bu.opacity.value = Math.min(1, (k - 0.35) * 6);
    } else scare.visible = blood.visible = false;
    fx.uniforms.time.value = stage.time; fx.uniforms.danger.value = s.danger; fx.uniforms.flash.value = s.flash;
    composer.render();
  }

  async function loadScare(type) {
    const id = type === 'collector' ? 'collector' : pickId('jump-' + type, ['jump-shambler', 'jump-chudail', ...index.files.filter(n => n.startsWith('jump-'))]);
    if (id) scare.material.uniforms.map.value = await plate(id);
    if (has('blood') && !blood.material.uniforms.map.value) blood.material.uniforms.map.value = await plate('blood');
  }

  const stage = {
    time: 0, quality: mobile ? 'low' : 'high', mobile, renderer, camera, scene,
    async init() { index = await fetch(ART + 'index.json').then(r => r.json()).catch(() => ({ files: [] })); },
    warmGhosts() {
      plate('switchboard').then(t => { reflection.material.uniforms.map.value = t; }).catch(() => {});
      plate('collector').catch(() => {});
    },
    collector() {
      const a = new Sprite(null, { height: 2.18 });
      a.flip = false;
      plate('collector').then(tex => {
        a.s = { frames: 1, cols: 1, fps: 1, w: 2, h: 3 };
        a.u.map.value = tex;
      }).catch(() => {});
      return a;
    },
    setBuilding, setCorridor, render, resize, setQuality, loadScare, has, preload: sheet,
    person(role, opt = {}) { return new Person(role, { ...opt, building: stage.building }); },
    sprite(type, opt) {
      const any = index.files.filter(n => /^(surv|mon)-/.test(n));
      const fb = type.startsWith('surv') ? ['surv-man', 'surv-saree'] : ['mon-shambler', 'mon-chudail'];
      return new Sprite(pickId(type, [...fb, ...any]), opt);
    },
  };
  return stage;
}
