// Renderer, post effects, the lift and the corridor of each building.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { rng } from './levels.js';

export const LIFT = { w: 2.0, d: 2.2, h: 2.5, doorW: 1.2, doorH: 2.15 };
export const COR = { w: 3.2, h: 2.9, len: 24 };

export const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const texCache = {};
const modelCache = {};

function tex(file, srgb, rx = 1, ry = 1) {
  const key = file + rx + 'x' + ry;
  if (!texCache[key]) {
    const t = texLoader.load('/tex/' + file + '.webp');
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    texCache[key] = t;
  }
  return texCache[key];
}

// A real-texture PBR material. repeat = how many times the texture tiles.
export function pbr(name, rx = 1, ry = 1, extra = {}) {
  const arm = tex(name + '_arm', false, rx, ry);
  return new THREE.MeshStandardMaterial({
    map: tex(name + '_diff', true, rx, ry), normalMap: tex(name + '_nor_gl', false, rx, ry),
    aoMap: arm, roughnessMap: arm, metalnessMap: arm, metalness: 1, roughness: 1, ...extra,
  });
}

export function loadModel(name) {
  if (!modelCache[name]) modelCache[name] = gltfLoader.loadAsync('/models/' + name + '.glb');
  return modelCache[name];
}

async function prop(name, scale = 1) {
  const g = await loadModel(name);
  const o = g.scene.clone(true);
  o.scale.setScalar(scale);
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}

// ---------- renderer and post effects ----------

const FX = {
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.07 }, vignette: { value: 1.15 },
    aberration: { value: 0.0015 }, danger: { value: 0 }, fade: { value: 0 }, flash: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, aberration, danger, fade, flash;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time * 61.7) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float d = dot(c, c);
      vec2 off = c * (aberration + danger * 0.006) * (1.0 + d * 4.0);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // slightly crushed, cold-green grade
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, 0.78);
      col *= vec3(0.96, 1.0, 0.97);
      col = mix(col, col * vec3(1.6, 0.35, 0.3), danger * 0.35 * (0.6 + 0.4 * sin(time * 9.0)));
      col += (hash(vUv * 1000.0) - 0.5) * grain;
      col *= 1.0 - smoothstep(0.12, 0.75, d * vignette * (1.0 + danger * 0.5));
      col = mix(col, vec3(0.55, 0.0, 0.0), flash);
      col *= 1.0 - fade;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.12;
  scene.fog = new THREE.FogExp2(0x050606, 0.06);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.03, 60);
  camera.position.set(0, 1.62, 1.75);
  scene.add(camera);

  // the liftman's torch
  const torch = new THREE.SpotLight(0xffe0b0, 9, 22, 0.42, 0.75, 1.4);
  torch.position.set(0.25, -0.25, 0);
  torch.castShadow = true;
  torch.shadow.mapSize.set(1024, 1024);
  torch.shadow.bias = -0.0005;
  torch.shadow.camera.near = 0.1;
  camera.add(torch);
  torch.target.position.set(0, -0.6, -6);
  camera.add(torch.target);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 0.45, distanceFallOff: 1, thickness: 1.2 });
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fx = new ShaderPass(FX);
  composer.addPass(fx);

  function setQuality(q) {
    const hi = q !== 'low';
    gtao.enabled = hi;
    renderer.shadowMap.type = hi ? THREE.PCFShadowMap : THREE.PCFShadowMap;
    renderer.setPixelRatio(Math.min(devicePixelRatio, hi ? 1.75 : 1));
    resize();
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 78 : 62; // wider view on tall phone screens
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  return { renderer, scene, camera, composer, fx, torch, setQuality, resize };
}

// ---------- the lift ----------

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.draw = (...a) => { draw(c.getContext('2d'), w, h, ...a); t.needsUpdate = true; };
  return t;
}

export function buildLift(scene) {
  const g = new THREE.Group();
  const { w, d, h, doorW, doorH } = LIFT;
  const steel = pbr('metal_plate', 1.2, 1.4, { color: 0xb8bcc0, metalness: 1, roughness: 0.9 });
  const darkSteel = pbr('metal_plate', 0.6, 0.3, { color: 0x6a6e72 });
  const floorM = pbr('rubber_tiles', 2, 2.2, { color: 0x555555, metalness: 0 });

  const plane = (W, H, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); p.receiveShadow = true; return p; };
  const floor = plane(w, d, floorM); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, d / 2); g.add(floor);
  const ceil = plane(w, d, darkSteel); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, d / 2); g.add(ceil);
  const left = plane(d, h, steel); left.rotation.y = Math.PI / 2; left.position.set(-w / 2, h / 2, d / 2); g.add(left);
  const right = plane(d, h, steel); right.rotation.y = -Math.PI / 2; right.position.set(w / 2, h / 2, d / 2); g.add(right);
  const back = plane(w, h, steel); back.rotation.y = Math.PI; back.position.set(0, h / 2, d); g.add(back);

  // front wall around the door opening, seen from inside
  const side = (w - doorW) / 2;
  const fl = plane(side, h, steel); fl.position.set(-doorW / 2 - side / 2, h / 2, 0.08); g.add(fl);
  const fr = plane(side, h, steel); fr.position.set(doorW / 2 + side / 2, h / 2, 0.08); g.add(fr);
  const ft = plane(doorW, h - doorH, steel); ft.position.set(0, doorH + (h - doorH) / 2, 0.08); g.add(ft);
  // door jambs (thickness of the front wall)
  const jambM = new THREE.MeshStandardMaterial({ color: 0x9a9fa4, metalness: 1, roughness: 0.35 });
  for (const s of [-1, 1]) {
    const j = new THREE.Mesh(new THREE.BoxGeometry(0.03, doorH, 0.14), jambM); j.position.set(s * (doorW / 2 + 0.015), doorH / 2, 0.01); j.castShadow = j.receiveShadow = true; g.add(j);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.06, 0.03, 0.14), jambM); lintel.position.set(0, doorH + 0.015, 0.01); g.add(lintel);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.06, 0.012, 0.16), new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 1, roughness: 0.45 }));
  sill.position.set(0, 0.006, 0.0); sill.receiveShadow = true; g.add(sill);

  // the doors
  const doorM = pbr('metal_plate', 0.5, 1.2, { color: 0xc4c8cc, roughness: 0.75 });
  const doors = [-1, 1].map(s => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(doorW / 2 + 0.02, doorH, 0.03), doorM);
    p.castShadow = p.receiveShadow = true; p.position.set(s * doorW / 4, doorH / 2, 0.035); p.userData.s = s; g.add(p); return p;
  });

  // handrails
  const railM = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, metalness: 1, roughness: 0.18 });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, d - 0.5, 16), railM);
    r.rotation.x = Math.PI / 2; r.position.set(s * (w / 2 - 0.06), 0.95, d / 2 + 0.1); r.castShadow = true; g.add(r);
  }

  // control panel with glowing buttons
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 0.2), new THREE.MeshStandardMaterial({ color: 0x222426, metalness: 1, roughness: 0.4 }));
  panel.position.set(w / 2 - 0.012, 1.25, 0.45); g.add(panel);
  const btnM = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xff8a1e, emissiveIntensity: 0.6 });
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 20), i === 9 ? btnM : new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 1, roughness: 0.3 }));
    b.rotation.z = Math.PI / 2; b.position.set(w / 2 - 0.026, 1.03 + Math.floor(i / 2) * 0.09, 0.41 + (i % 2) * 0.08); g.add(b);
  }

  // floor display above the doors
  const disp = canvasTex(256, 112, (ctx, W, H, floor, dir) => {
    ctx.fillStyle = '#080000'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ff3a1a'; ctx.shadowColor = '#ff2a00'; ctx.shadowBlur = 14;
    ctx.font = 'bold 84px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(floor).padStart(2, '0'), W / 2 + 26, H / 2 + 4);
    ctx.font = 'bold 56px sans-serif'; ctx.fillText(dir ? '▼' : '■', 44, H / 2 + 2);
  });
  disp.draw(50, false);
  const dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.15), new THREE.MeshBasicMaterial({ map: disp, toneMapped: false }));
  dispMesh.position.set(0, 2.33, 0.085); g.add(dispMesh);

  // ceiling light panel
  const lightPanelM = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff3e0, emissiveIntensity: 2.2 });
  const lp = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), lightPanelM); lp.rotation.x = Math.PI / 2; lp.position.set(0, h - 0.005, d / 2); g.add(lp);
  const area = new THREE.RectAreaLight(0xfff1dc, 4.5, 1.1, 1.3); area.position.set(0, h - 0.01, d / 2); area.lookAt(0, 0, d / 2); g.add(area);
  const fill = new THREE.PointLight(0xffe8cc, 1.2, 4, 2); fill.position.set(0, 2.2, 1.2); g.add(fill);

  scene.add(g);
  return {
    group: g, doors, disp,
    setDoor(open) { // 0 closed .. 1 open
      for (const p of doors) p.position.x = p.userData.s * (doorW / 4 + open * (doorW / 2 - 0.02));
    },
    setLight(k) { lightPanelM.emissiveIntensity = 2.2 * k; area.intensity = 4.5 * k; fill.intensity = 1.2 * k; },
  };
}

// ---------- corridors ----------

const STYLE = {
  mumbai: {
    wall: ['blue_plaster_weathered', 0x9aa7a0], lower: null, floor: ['old_mosaic_floor', 0xb0a89a], ceil: ['ceiling_interior', 0x9a978f],
    door: ['distressed_painted_planks', 0x7a8f8a], lobby: ['blue_plaster_weathered', 0x8f9a95],
    light: 0xffe8c4, fog: 0x0a0b0b, end: 'window',
    props: [['plastic_monobloc_chair_01', 1], ['trashbag', 1], ['wooden_stool_01', 1], ['brass_diya_lantern', 1], ['plastic_crate_01', 1], ['cardboard_box_01', 1], ['korean_fire_extinguisher_01', 1]],
    wallProps: [['power_box_01', 1], ['wall_clock', 1]], fan: true,
  },
  kolkata: {
    wall: ['beige_wall_002', 0x9fb59f], lower: ['long_white_tiles', 0xb9c4b4], floor: ['worn_tile_floor', 0x9c9e92], ceil: ['chipped_concrete', 0x8f938c],
    door: ['green_rough_planks', 0x7e9a84], lobby: ['beige_wall_002', 0x93a893],
    light: 0xd9ffe6, fog: 0x070a08, end: 'exit',
    props: [['old_bed_frame', 1], ['tool_cart', 1], ['WetFloorSign_01', 1], ['plastic_monobloc_chair_01', 1], ['trashbag', 1], ['korean_fire_extinguisher_01', 1], ['steel_frame_shelves_01', 0.1]],
    wallProps: [['power_box_01', 1], ['wall_clock', 1]],
  },
  gurugram: {
    wall: ['concrete_wall_008', 0x9aa0a8], lower: null, floor: ['marble_mosaic_tiles', 0x8e9096], ceil: ['painted_metal_shutter', 0x6f747a],
    door: ['dark_wood', 0x8a7a70], lobby: ['concrete_wall_008', 0x8d939b],
    light: 0xdbe7ff, fog: 0x05070a, end: 'glass',
    props: [['metal_office_desk', 1], ['plastic_crate_01', 1], ['cardboard_box_01', 1], ['WetFloorSign_01', 1], ['korean_fire_extinguisher_01', 1], ['plastic_monobloc_chair_01', 1]],
    wallProps: [['security_camera_01', 1], ['power_box_01', 1]], duct: true,
  },
};

export async function buildCorridor(scene, id) {
  const S = STYLE[id];
  const g = new THREE.Group();
  const { w, h, len } = COR;
  const { doorW, doorH } = LIFT;
  const m = (a, rx, ry, ex) => pbr(a[0], rx, ry, { color: a[1], ...ex });
  const plane = (W, H, mat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat); p.receiveShadow = true; return p; };

  const floor = plane(w, len, m(S.floor, w / 1.6, len / 1.6, { metalness: 0 })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -len / 2); g.add(floor);
  const ceil = plane(w, len, m(S.ceil, w / 2, len / 2)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, h, -len / 2); g.add(ceil);
  const lowH = S.lower ? 1.3 : 0;
  for (const s of [-1, 1]) {
    const up = plane(len, h - lowH, m(S.wall, len / 2.2, (h - lowH) / 2.2, { metalness: 0 }));
    up.rotation.y = -s * Math.PI / 2; up.position.set(s * w / 2, lowH + (h - lowH) / 2, -len / 2); g.add(up);
    if (S.lower) {
      const lo = plane(len, lowH, m(S.lower, len / 1.5, lowH / 1.5, { metalness: 0 }));
      lo.rotation.y = -s * Math.PI / 2; lo.position.set(s * w / 2, lowH / 2, -len / 2); g.add(lo);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, len), new THREE.MeshStandardMaterial({ color: 0x3e5a44, roughness: 0.6 }));
      trim.position.set(s * (w / 2 - 0.015), lowH, -len / 2); g.add(trim);
    }
    // skirting
    const sk = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, len), new THREE.MeshStandardMaterial({ color: 0x1e1c1a, roughness: 0.8 }));
    sk.position.set(s * (w / 2 - 0.01), 0.05, -len / 2); sk.receiveShadow = true; g.add(sk);
  }
  // lobby wall with the lift opening (faces the corridor)
  const lobM = m(S.lobby, 1, 1.4, { metalness: 0 });
  const side = (w - doorW) / 2;
  for (const s of [-1, 1]) { const p = plane(side, h, lobM); p.rotation.y = Math.PI; p.position.set(s * (doorW / 2 + side / 2), h / 2, -0.02); g.add(p); }
  const top = plane(doorW, h - doorH, lobM); top.rotation.y = Math.PI; top.position.set(0, doorH + (h - doorH) / 2, -0.02); g.add(top);
  const frameM = new THREE.MeshStandardMaterial({ color: 0x8c9095, metalness: 1, roughness: 0.4 });
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH + 0.08, 0.05), frameM); f.position.set(s * (doorW / 2 + 0.04), (doorH + 0.08) / 2, -0.04); f.castShadow = true; g.add(f); }
  const ft = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.16, 0.08, 0.05), frameM); ft.position.set(0, doorH + 0.04, -0.04); g.add(ft);

  // side doors to flats / wards / offices
  const doorMat = m(S.door, 1, 2, { metalness: 0 });
  const frame2 = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.7 });
  const sideDoors = [];
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1, z = -4.5 - i * 3.1;
    const d = new THREE.Group();
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.05, 0.95), doorMat); leaf.position.set(0, 1.025, 0.475); leaf.castShadow = leaf.receiveShadow = true;
    const hinge = new THREE.Group(); hinge.position.z = -0.475; hinge.add(leaf); d.add(hinge);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 1, roughness: 0.3 }));
    leaf.add(knob); knob.position.set(-s * 0.04, -0.03, 0.35);
    for (const [bw, bh, bz, by] of [[0.08, 2.15, -0.52, 1.075], [0.08, 2.15, 0.52, 1.075], [0.08, 0.08, 0, 2.11]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, bh, bz === 0 ? 1.1 : bw), frame2); b.position.set(0, by, bz); d.add(b);
    }
    const voidP = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.05), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    voidP.rotation.y = -s * Math.PI / 2; voidP.position.set(s * 0.025, 1.025, 0); d.add(voidP);
    d.position.set(s * (w / 2 - 0.03), 0, z); g.add(d);
    sideDoors.push({ hinge, s, z });
  }

  // ceiling lights: fixture + spot light each
  const lights = [];
  const fixture = await loadModel('mounted_fluorescent_lights');
  for (let i = 0; i < 5; i++) {
    const z = -2.2 - i * 5;
    const f = fixture.scene.clone(true); f.position.set(0, h, z); f.rotation.y = Math.PI / 2;
    const glow = [];
    f.traverse(o => { if (o.isMesh) { o.castShadow = false; if (o.material.emissiveMap || o.material.emissive?.getHex()) { o.material = o.material.clone(); o.material.emissive.set(S.light); glow.push(o.material); } } });
    g.add(f);
    const L = new THREE.SpotLight(S.light, 14, 11, 1.25, 0.85, 1.5);
    L.position.set(0, h - 0.08, z); L.target.position.set(0, 0, z - 0.3);
    if (i < 3) { L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -0.0004; L.shadow.camera.near = 0.2; L.shadow.radius = 4; }
    g.add(L, L.target);
    lights.push({ L, glow, base: 14, z, on: 1, flick: 0 });
  }

  // far end
  const endM = m(S.wall, w / 2.2, h / 2.2, { metalness: 0 });
  const end = plane(w, h, endM); end.position.set(0, h / 2, -len); g.add(end);
  let lightning = null, sky = null;
  if (S.end === 'window' || S.end === 'glass') {
    const ww = S.end === 'glass' ? w - 0.2 : 1.3, wh = S.end === 'glass' ? h - 0.3 : 1.3, wy = S.end === 'glass' ? h / 2 : 1.55;
    sky = canvasTex(512, 512, (ctx, W, H, kind) => {
      const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#05080d'); gr.addColorStop(1, kind === 'glass' ? '#141a24' : '#0b1016'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
      const r = rng(7);
      for (let i = 0; i < 26; i++) { // distant towers
        const bx = r() * W, bw = 20 + r() * 50, bh = H * (0.25 + r() * 0.6);
        ctx.fillStyle = '#04060a'; ctx.fillRect(bx, H - bh, bw, bh);
        for (let y = H - bh + 6; y < H - 4; y += 9) for (let x = bx + 4; x < bx + bw - 4; x += 8) if (r() < (kind === 'glass' ? 0.16 : 0.05)) { ctx.fillStyle = r() < 0.7 ? '#c9a45a' : '#8fb1d8'; ctx.globalAlpha = 0.25 + r() * 0.6; ctx.fillRect(x, y, 3, 4); ctx.globalAlpha = 1; }
      }
      if (kind !== 'glass') for (let i = 0; i < 380; i++) { ctx.strokeStyle = 'rgba(160,180,200,0.12)'; const x = r() * W, y = r() * H; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 18); ctx.stroke(); }
    });
    sky.draw(S.end);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: sky, toneMapped: false, color: 0x888888 }));
    win.position.set(0, wy, -len + 0.02); g.add(win);
    const bars = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.8, roughness: 0.6 });
    const n = S.end === 'glass' ? 4 : 5;
    for (let i = 1; i < n; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(S.end === 'glass' ? 0.05 : 0.02, wh, 0.04), bars); b.position.set(-ww / 2 + (ww / n) * i, wy, -len + 0.04); g.add(b); }
    lightning = new THREE.PointLight(0xb8cfff, 0, 30, 1.2); lightning.position.set(0, wy, -len + 1); g.add(lightning);
  } else {
    // hospital: double doors under a red exit sign
    for (const s of [-1, 1]) { const dd = new THREE.Mesh(new THREE.BoxGeometry(0.78, 2.1, 0.06), doorMat); dd.position.set(s * 0.4, 1.05, -len + 0.03); dd.receiveShadow = true; g.add(dd);
      const wnd = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, metalness: 0.5 })); wnd.position.set(s * 0.4, 1.5, -len + 0.065); g.add(wnd); }
    const sign = canvasTex(256, 96, (ctx, W, H) => { ctx.fillStyle = '#1a0000'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#ff2a1a'; ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('EXIT', W / 2, H / 2 + 2); });
    sign.draw();
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.19), new THREE.MeshBasicMaterial({ map: sign, toneMapped: false })); sm.position.set(0, 2.4, -len + 0.05); g.add(sm);
    const red = new THREE.PointLight(0xff2010, 1.5, 6, 2); red.position.set(0, 2.3, -len + 0.5); g.add(red);
  }

  // hanging floor sign
  const floorSign = canvasTex(256, 128, (ctx, W, H, n) => {
    ctx.fillStyle = id === 'gurugram' ? '#16191d' : id === 'kolkata' ? '#e9ecdd' : '#f0e8cf'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = id === 'gurugram' ? '#59616c' : '#33302a'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.fillStyle = id === 'gurugram' ? '#e6ecf2' : id === 'kolkata' ? '#1f5a34' : '#8c1d12';
    ctx.font = 'bold 40px "Special Elite", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('FLOOR ' + n, W / 2, H / 2 + 3);
    // grime
    const r = rng(n * 31); for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(40,30,20,${r() * 0.12})`; ctx.beginPath(); ctx.arc(r() * W, r() * H, r() * 18, 0, 7); ctx.fill(); }
  });
  const fsm = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshStandardMaterial({ map: floorSign, roughness: 0.8, side: THREE.DoubleSide }));
  fsm.position.set(0, 2.42, -3.4); fsm.castShadow = true; g.add(fsm);

  if (S.duct) { const d = await prop('modular_airduct_rectangular_01', 0.45); d.position.set(0.9, h - 0.2, -10); d.rotation.y = Math.PI / 2; g.add(d); }
  const fans = [];
  if (S.fan) for (const z of [-4.7, -14.7]) { const f = await prop('ceiling_fan', 0.8); f.position.set(0, h, z); g.add(f); fans.push(f); }

  // props, re-shuffled for every floor
  const propGroup = new THREE.Group(); g.add(propGroup);
  const protos = await Promise.all(S.props.map(([n, sc]) => prop(n, sc)));
  const wallProtos = await Promise.all(S.wallProps.map(([n, sc]) => prop(n, sc)));
  // blood decals for gore mode
  const bloodTex = canvasTex(256, 256, (ctx, W, H, seed) => {
    ctx.clearRect(0, 0, W, H); const r = rng(seed);
    for (let i = 0; i < 26; i++) { const x = W / 2 + (r() - 0.5) * W * 0.6, y = H / 2 + (r() - 0.5) * H * 0.6, rad = 4 + r() * 34; const gr = ctx.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(70,4,2,0.95)'); gr.addColorStop(0.7, 'rgba(50,2,1,0.8)'); gr.addColorStop(1, 'rgba(40,0,0,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); }
    for (let i = 0; i < 10; i++) { ctx.strokeStyle = 'rgba(60,3,2,0.8)'; ctx.lineWidth = 2 + r() * 4; const x = W / 2 + (r() - 0.5) * W * 0.4; ctx.beginPath(); ctx.moveTo(x, H / 2); ctx.lineTo(x + (r() - 0.5) * 20, H / 2 + r() * H * 0.45); ctx.stroke(); }
  });
  bloodTex.draw(3);
  const bloodM = new THREE.MeshStandardMaterial({ map: bloodTex, transparent: true, roughness: 0.25, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const bloodGroup = new THREE.Group(); g.add(bloodGroup);

  function dress(floorNo, gore) {
    propGroup.clear(); bloodGroup.clear();
    const r = rng(floorNo * 7919 + id.length);
    const used = [];
    const n = 4 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const p = protos[Math.floor(r() * protos.length)].clone(true);
      const s = r() < 0.5 ? -1 : 1;
      let z = -2.5 - r() * 20;
      if (sideDoors.some(d => d.s === s && Math.abs(d.z - z) < 0.75) || used.some(u => u.s === s && Math.abs(u.z - z) < 1.2)) continue;
      used.push({ s, z });
      p.position.set(s * (w / 2 - 0.42), 0, z); p.rotation.y = (r() - 0.5) * 1.2 + (s > 0 ? -Math.PI / 2 : Math.PI / 2);
      if (r() < 0.15) { p.rotation.z = s * 1.4; p.position.y = 0.2; } // knocked over
      propGroup.add(p);
    }
    for (let i = 0; i < 2; i++) {
      const p = wallProtos[i % wallProtos.length].clone(true); const s = i ? 1 : -1;
      const z = -2 - r() * 18;
      p.position.set(s * (w / 2 - 0.02), p.name.includes('camera') ? h - 0.3 : 1.7, z); p.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      propGroup.add(p);
    }
    floorSign.draw(floorNo);
    sideDoors.forEach((d, i) => { d.hinge.rotation.y = r() < 0.25 ? -d.s * (0.3 + r() * 0.9) : 0; });
    if (gore) for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bloodM);
      const onWall = r() < 0.5, s = r() < 0.5 ? -1 : 1, z = -2 - r() * 19, sc = 0.6 + r() * 1.2;
      if (onWall) { b.position.set(s * (w / 2 - 0.01), 0.6 + r() * 1.4, z); b.rotation.y = -s * Math.PI / 2; }
      else { b.position.set((r() - 0.5) * 2, 0.005, z); b.rotation.x = -Math.PI / 2; b.rotation.z = r() * 6; }
      b.scale.setScalar(sc); bloodGroup.add(b);
    }
  }

  scene.add(g);
  scene.fog.color.set(S.fog);
  return { group: g, lights, lightning, fans, dress, sideDoors, style: S };
}
