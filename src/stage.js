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

export const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const ART = '/art/';

// door opening in each lift photo, in image pixels: [left, top, right, bottom]
// horizon = image y of eye level; k = how wide the corridor photo is drawn, in door widths
const LIFTS = {
  mumbai: { door: [540, 380, 996, 1170], horizon: 700, tint: [1, 0.97, 0.9] },
  kolkata: { door: [540, 380, 996, 1170], horizon: 700, tint: [1, 0.93, 0.78] },
  gurugram: { door: [540, 380, 996, 1170], horizon: 700, tint: [0.85, 0.92, 1.05] },
};
const COR_FOV = 68 * Math.PI / 180, EYE = 1.6, CEIL = 2.8;
export const DOOR_Z = -0.35, FAR_Z = -23.4;

const VS = `uniform vec4 uvRect; varying vec2 vUv; varying vec2 vW;
void main(){ vUv = mix(uvRect.xy, uvRect.zw, uv); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `uniform sampler2D map; uniform vec4 clip, uvRect; uniform float clipMode, opacity, wobble, time; uniform vec3 color, add;
varying vec2 vUv; varying vec2 vW;
void main(){
  bool inside = vW.x > clip.x && vW.x < clip.z && vW.y > clip.y && vW.y < clip.w;
  if (clipMode == 1.0 && !inside) discard;
  if (clipMode == 2.0 && inside) discard;
  vec2 uv = vUv;
  uv.x += sin(uv.y * 30.0 + time * 5.0) * wobble * (uvRect.z - uvRect.x) * 0.03;
  vec4 c = texture2D(map, uv);
  if (c.a < 0.02) discard;
  gl_FragColor = vec4(c.rgb * color + add * c.a, c.a * opacity);
  #include <colorspace_fragment>
}`;
function layerMat(map) {
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      map: { value: map }, uvRect: { value: new THREE.Vector4(0, 0, 1, 1) }, clip: { value: new THREE.Vector4() },
      clipMode: { value: 0 }, opacity: { value: 1 }, wobble: { value: 0 }, time: { value: 0 },
      color: { value: new THREE.Color(1, 1, 1) }, add: { value: new THREE.Color(0, 0, 0) },
    },
  });
}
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
      col = mix(col, col * vec3(1.6, 0.35, 0.3), danger * 0.3 * (0.6 + 0.4 * sin(time * 9.0)));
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
async function sheet(id) {
  if (!sheets[id]) sheets[id] = Promise.all([fetch(ART + id + '.json').then(r => r.json()), plate(id)]).then(([meta, tex]) => ({ ...meta, tex }));
  return sheets[id];
}
const has = id => index.files.includes(id);
const pickId = (want, fallbacks) => [want, ...fallbacks].find(has);

export function createStage(canvas) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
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
  scene.add(cor, doorL, doorR, lift, scare);
  for (const m of [doorL, doorR]) m.material.uniforms.clipMode.value = 1;
  lift.material.uniforms.clipMode.value = 2;

  let L = null, P = 1536, door = null, corW = 1, f = 1, vp = new THREE.Vector2();
  const sprites = new Set();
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
    vp.set(door.cx, wy(L.horizon));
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
    // draw it big enough to fill the door, eye level on the lift's horizon
    const aspect = t.image.height / t.image.width;
    corW = Math.max(door.w * 2.1, (door.h * 1.15) / aspect);
    cor.scale.set(corW, corW * aspect, 1);
    u.clip.value.set(door.x0, door.y0, door.x1, door.y1);
    u.clipMode.value = 1;
    f = (corW / 2) / Math.tan(COR_FOV / 2);
    cor.userData.vpy = 0.46; // vanishing point height in the photo, from the top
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
      this.ghost = opt.ghost || 0;
      this.rate = 1; this.t = Math.random() * 10; this.visible = true; this.alpha = 1; this.glow = 0;
      this.hold = false; this.enter = 0; this.side = Math.random() < 0.5 ? -1 : 1;
      sheet(id).then(s => { this.s = s; this.u.map.value = s.tex; });
      scene.add(this.mesh); sprites.add(this);
    }
    dispose() { scene.remove(this.mesh); this.mesh.material.dispose(); sprites.delete(this); }
  }

  function placeSprite(a, dt, light) {
    const s = a.s;
    if (!s) return;
    if (!a.hold) a.t += dt * a.rate;
    const fr = Math.floor(a.t * s.fps) % s.frames;
    a.u.uvRect.value.set(fr / s.frames, 0, (fr + 1) / s.frames, 1);
    // stepping into the lift: come close, drift to a side, fade
    const d = Math.max(0.35, 0.9 + (DOOR_Z - a.pos.z) - a.enter * 0.55);
    const hpx = f * a.height / d, wpx = hpx * s.w / s.h;
    const camShift = (cor.position.x - door.cx);
    const x = door.cx + camShift * 0.4 + f * (a.pos.x + a.side * a.enter * 0.7) / d;
    const corY = cor.position.y + cor.scale.y * (0.5 - cor.userData.vpy);
    let y = corY - f * (EYE - a.pos.y) / d;
    a.mesh.scale.set(wpx, hpx, 1);
    if (a.ceiling) { y = corY + f * (CEIL - EYE) / d; a.mesh.scale.y = -hpx; }
    a.mesh.position.set(x, y, 0);
    a.mesh.renderOrder = a.enter > 0 ? 700 : 100 + Math.round(400 - d * 15);
    a.u.clipMode.value = a.enter > 0 ? 0 : 1;
    a.u.clip.value.set(door.x0, door.y0, door.x1, door.y1);
    const fog = 1 - 0.8 * THREE.MathUtils.smoothstep(d, 3, 22);
    const k = light * fog;
    a.u.color.value.setRGB(L.tint[0] * k, L.tint[1] * k, L.tint[2] * k);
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
    // near things move more than far things when the head moves
    lift.position.set(-lx, -ly, 0);
    const lu = lift.material.uniforms; lu.clip.value.set(door.x0 - lx, door.y0 - ly, door.x1 - lx, door.y1 - ly);
    const lk = s.liftLight;
    lu.color.value.setRGB(lk, lk, lk);
    const half = door.w / 2, open = s.door * half * 0.98;
    doorL.position.set(door.x0 + half / 2 - open - lx, door.cy - ly, 0);
    doorR.position.set(door.x0 + half * 1.5 + open - lx, door.cy - ly, 0);
    for (const m of [doorL, doorR]) { m.material.uniforms.clip.value.copy(lu.clip.value); m.material.uniforms.color.value.setRGB(lk, lk, lk); }
    const vpyWorld = vp.y;
    cor.position.set(door.cx - lx * 0.25, vpyWorld - cor.scale.y * (0.5 - cor.userData.vpy) - ly * 0.25, 0);
    cor.visible = s.door > 0.01;
    cor.material.uniforms.clip.value.copy(lu.clip.value);
    const ck = s.light;
    cor.material.uniforms.color.value.setRGB(ck * L.tint[0], ck * L.tint[1], ck * L.tint[2]);
    cor.material.uniforms.add.value.setRGB(s.lightning * 0.5, s.lightning * 0.55, s.lightning * 0.7);
    for (const a of sprites) { placeSprite(a, dt, s.light + s.lightning * 0.6); if (!cor.visible && !a.enter) a.mesh.visible = false; }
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
      scare.material.uniforms.opacity.value = Math.min(1, k * 8);
    } else scare.visible = false;
    fx.uniforms.time.value = stage.time; fx.uniforms.danger.value = s.danger; fx.uniforms.flash.value = s.flash;
    composer.render();
  }

  async function loadScare(type) {
    const id = pickId('jump-' + type, ['jump-shambler', 'jump-chudail']);
    if (id) scare.material.uniforms.map.value = await plate(id);
  }

  const stage = {
    time: 0, quality: mobile ? 'low' : 'high', mobile, renderer, camera, scene,
    async init() { index = await fetch(ART + 'index.json').then(r => r.json()).catch(() => ({ files: [] })); },
    setBuilding, setCorridor, render, resize, setQuality, loadScare,
    sprite(type, opt) {
      const fb = type.startsWith('surv') ? ['surv-man', 'surv-saree'] : ['mon-shambler', 'mon-chudail'];
      return new Sprite(pickId(type, fb), opt);
    },
  };
  return stage;
}
