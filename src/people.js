// Real 3D people (Microsoft Rocketbox, MIT) with real walks and runs.
// Feet move with the ground: each clip plays at the speed the person really moves.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const DIR = '/3d/';
const gltf = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const small = matchMedia('(pointer: coarse)').matches;

// who plays each part
// each new ghost has its own body and its own colour: drained white, an old photo, a broken signal
const GT = { value: 0 };
const LOOK = {
  peri: 'float l = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(l), vec3(1.), .5) * vec3(.9, .95, 1.);',
  guest: 'float l = dot(diffuseColor.rgb, vec3(.3, .59, .11)) * 1.15; diffuseColor.rgb = vec3(l, l * .82, l * .6);',
  static: `float band = floor(gl_FragCoord.y / 5. + floor(uT * 9.) * 13.); float n = fract(sin(band * 91.7) * 43758.5);
    if (n > .9) discard;
    if (n > .74) diffuseColor.rgb = vec3(texture2D(map, vMapUv + vec2(.012, 0)).r * 1.5, diffuseColor.g * .25, texture2D(map, vMapUv - vec2(.012, 0)).b * 1.6);`,
};
function look(mat, role) {
  if (!LOOK[role]) return;
  mat.customProgramCacheKey = () => role;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uT = GT;
    sh.fragmentShader = 'uniform float uT;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + LOOK[role]);
  };
}
const CAST = {
  man: ['Male_Adult_17', 'Male_Adult_15', 'Wood_Male_01'],
  saree: ['Female_Adult_06', 'Female_Adult_11'],
  guard: ['Security_Male_01'],
  techie: ['Business_Female_01', 'Female_Adult_03'],
  child: ['Male_Child_01', 'Female_Child_02'],
  elder: ['Male_Adult_03', 'Male_Adult_14'],
  doctor: ['Medical_Male_03', 'Medical_Male_01'],
  shambler: ['Construction_Male_08', 'Male_Adult_12', 'Male_Adult_05', 'Female_Adult_09'],
  'shambler-kolkata': ['Medical_Male_04', 'Medical_Female_01', 'Male_Adult_12'],
  runner: ['Male_Adult_04', 'Male_Adult_09', 'Sports_Female_02'],
  mimic: ['Male_Adult_17', 'Wood_Male_01'],
  stillone: ['Female_Adult_11', 'Female_Adult_06', 'Female_Child_02'],
  backwalker: ['Male_Adult_15', 'Female_Adult_03', 'Male_Adult_03'],
  shade: ['Male_Adult_09', 'Male_Adult_17'],
  hollow: ['Male_Adult_12', 'Female_Adult_09'],
  peri: ['Female_Adult_02'],
  sarkata: ['Gardener_Male_01'],
  guest: ['Female_Party_02'],
  static: ['Male_Adult_13'],
  tall: ['Business_Male_03'],
};
// the walks each part can use; the one nearest the real speed plays
const GAITS = {
  survivor: ['walk_neutral_01', 'walk_fast_01', 'run_neutral', 'run_fast_01'],
  elder: ['walk_slow_01', 'walk_fast_01'],
  shambler: ['walk_drunk', 'walk_injured', 'walk_bruised'],
  runner: ['run_injured', 'run_fast_01'],
  mimic: ['walk_fast_01', 'run_neutral', 'run_fast_01'],
  dead: ['run_fast_01', 'run_injured'],
  shade: ['walk_slow_01', 'walk_neutral_01'],
  hollow: ['walk_neutral_01', 'walk_slow_01'],
  peri: ['walk_neutral_01', 'walk_fast_01'],
  sarkata: ['walk_injured', 'walk_slow_01'],
  guest: ['walk_slow_01', 'walk_neutral_01'],
  static: ['walk_neutral_01', 'walk_fast_01', 'run_neutral'],
  tall: ['walk_slow_01', 'walk_neutral_01'],
};
export const isPerson = role => role in CAST;

let man = null;
const avatars = {}, clips = {}, texs = {};
const ready = () => man || (man = fetch(DIR + 'people.json').then(r => r.json()));

function tex(name) {
  if (!texs[name]) {
    let done; const ready = new Promise(r => { done = r; });
    const t = texLoader.load(DIR + 'tex/' + name + '.webp', done, undefined, done);
    t.ready = ready;
    t.flipY = false; t.anisotropy = 4;
    if (!name.includes('_n')) t.colorSpace = THREE.SRGBColorSpace;
    texs[name] = t;
  }
  return texs[name];
}
const sfx = small ? '-s' : '';

function loadAvatar(id) {
  return avatars[id] || (avatars[id] = gltf.loadAsync(DIR + id + '.glb').then(g => {
    g.scene.traverse(o => { if (o.name.startsWith('Bip02')) o.name = 'Bip01' + o.name.slice(5); });
    return g.scene;
  }));
}

// one clip, fitted to a body: no travel (the game moves people), bob scaled to leg length
const baseClip = name => clips[name] || (clips[name] = gltf.loadAsync(DIR + 'clip-' + name + '.glb').then(g => {
  let y0 = 0.9;
  g.scene.traverse(o => { if (o.name === 'Bip01') y0 = o.position.y; });
  return { clip: g.animations[0], y0 };
}));
async function loadClip(name, hipY) {
  const key = name + '@' + hipY.toFixed(2);
  if (clips[key]) return clips[key];
  const base = await baseClip(name);
  const c = base.clip.clone();
  c.name = name;
  c.tracks = c.tracks.filter(t => t.name === 'Bip01.position' || (t.name.endsWith('.quaternion') && !t.name.includes('Nub')));
  const root = c.tracks.find(t => t.name === 'Bip01.position');
  if (root) {
    const v = root.values, n = v.length / 3, k = hipY / base.y0;
    const x0 = v[0], z0 = v[2], dx = v[v.length - 3] - x0, dz = v[v.length - 1] - z0;
    const times = root.times, span = times[n - 1] - times[0];
    for (let i = 0; i < n; i++) {
      const s = span > 0 ? (times[i] - times[0]) / span : 0;
      v[i * 3] = (v[i * 3] - x0 - dx * s) * k;
      v[i * 3 + 1] *= k;
      v[i * 3 + 2] = (v[i * 3 + 2] - z0 - dz * s) * k;
    }
  }
  return (clips[key] = c);
}

const JAW = new THREE.Quaternion(), AXIS = new THREE.Vector3(0, 0, 1);
const shadowMat = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.98, side: THREE.DoubleSide });

// fetch a part's bodies and pictures ahead of time, so the lift never waits for a download
export function warm(role, opt = {}) {
  const list = CAST[role + '-' + opt.building] || CAST[role];
  if (!list) return Promise.resolve();
  return ready().then(m => {
    const w = [...new Set([...Object.values(GAITS).flat(), 'idle_neutral_01'])].flatMap(n => ['f_' + n, 'm_' + n]).filter(n => m.clips[n]).map(baseClip);
    for (const id of list) {
      const info = m.avatars[id]; if (!info) continue;
      w.push(loadAvatar(id));
      for (const [name, t] of Object.entries(info.mats)) {
        if (t.c) w.push(tex(t.c + sfx).ready);
        if (t.c && (opt.dead || opt.reveal) && /_(head|body)$/.test(name)) w.push(tex(t.c.replace(/_c$/, '_z') + sfx).ready);
        if (t.n && !small) w.push(tex(t.n).ready);
      }
    }
    return Promise.all(w);
  }).catch(() => {});
}

export function makePeople(scene, shadowTex) {
  const all = new Set();
  const floorShadow = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  class Person {
    constructor(role, opt = {}) {
      this.role = role;
      this.pos = new THREE.Vector3();
      this.group = new THREE.Group();
      this.group.visible = false;
      this.visible = true; this.alpha = 1; this.glow = 0; this.hold = false; this.enter = 0;
      this.side = Math.random() < 0.5 ? -1 : 1; this.gait = 0; this.sway = 0; this.twitch = 0; this.ph = 0;
      this.height = opt.height || 1.72; this.dead = !!opt.dead; this.kind = opt.kind;
      this.speedNow = 0; this.jaw = 0; this.turn = 0; this.tilt = opt.tilt || 0;
      this.frozen = !!opt.frozen; this.back = !!opt.back; this.yaw = this.back ? Math.PI : 0; this.black = !!opt.black; this.hollow = !!opt.hollow;
      this.feetBack = !!opt.feetBack; this.headless = !!opt.headless; this.float = !!opt.float; this.stutter = !!opt.stutter; this.acc = 0;
      const list = CAST[role + '-' + opt.building] || CAST[role];
      this.id = opt.avatar || list[Math.floor(Math.random() * list.length)];
      this.shadow = new THREE.Mesh(floorShadow, shadowMat(shadowTex));
      this.shadow.renderOrder = -1;
      scene.add(this.group, this.shadow);
      all.add(this);
      this.ready = this.load(opt);
    }
    async load(opt) {
      const m = await ready();
      const id = this.id;
      this.female = id.includes('Female');
      const info = m.avatars[id];
      const src = await loadAvatar(id);
      if (this.gone) return;
      const body = clone(src);
      this.mats = [];
      body.traverse(o => {
        if (o.isSkinnedMesh || o.isMesh) {
          o.frustumCulled = false;
          const mats = (Array.isArray(o.material) ? o.material : [o.material]).map(old => {
            const t = info.mats[old.name] || {};
            const mat = new THREE.MeshStandardMaterial({
              name: old.name, roughness: 0.78, metalness: 0,
              map: t.c ? tex(t.c + sfx) : null,
              normalMap: t.n && !small ? tex(t.n) : null,
              alphaTest: t.alpha ? 0.45 : 0, side: t.alpha ? THREE.DoubleSide : THREE.FrontSide,
            });
            mat.userData = { c: t.c, part: old.name.split('_')[1] };
            look(mat, this.role);
            if (this.black) { mat.color.setRGB(0.012, 0.012, 0.014); mat.normalMap = null; mat.roughness = 1; } // a shape with no face
            this.mats.push(mat);
            return mat;
          });
          o.material = Array.isArray(o.material) ? mats : mats[0];
          o.layers.set(this.layer);
        }
        if (o.isBone) {
          if (o.name === 'Bip01_MJaw') { this.jawBone = o; this.jawRest = o.quaternion.clone(); }
          if (o.name === 'Bip01_Head') this.head = o;
          if (o.name === 'Bip01_Neck') this.neck = o;
          if (o.name === 'Bip01_Spine2' || (o.name === 'Bip01_Spine1' && !this.chest)) this.chest = o;
        }
      });
      // match the game's height for this person
      const s = this.height / info.h;
      body.scale.setScalar(s);
      let hip = 0.9;
      body.traverse(o => { if (o.name === 'Bip01') hip = o.position.y; });
      this.hip = hip; this.legK = info.h / 1.81; // shorter legs take shorter steps
      this.body = body;
      this.group.add(body);
      this.mixer = new THREE.AnimationMixer(body);
      this.actions = {};
      const prefix = this.female ? 'f_' : 'm_';
      const names = new Set([...Object.values(GAITS).flat(), 'idle_neutral_01']);
      await Promise.all([...names].map(async n => {
        const [a1, a2] = this.female ? ['f_', 'm_'] : ['m_', 'f_'];
        const file = m.clips[a1 + n] ? a1 + n : a2 + n;
        if (!m.clips[file]) return;
        const c = await loadClip(file, hip).catch(() => null);
        if (!c) return;
        const a = this.mixer.clipAction(c);
        a.speed0 = m.clips[file].speed * this.legK * s;
        a.play(); a.weight = 0; a.setEffectiveWeight(0);
        a.time = Math.random() * c.duration;
        this.actions[n] = a;
      }));
      this.actionList = Object.entries(this.actions);
      this.poseBones = [this.neck, this.head, this.chest, ].filter(Boolean);
      if (this.headless && this.head) this.head.scale.setScalar(0.001); // nothing above the collar
      this.bent = this.poseBones.map(b => b.quaternion.clone());
      this.jerkX = this.jerkZ = this.lookLead = 0;
      // show nobody half-painted: wait for the pictures, and the dead ones if this one will turn
      const waits = this.mats.flatMap(m => [m.map, m.normalMap].filter(Boolean).map(t => t.ready));
      if (this.dead || opt.reveal) for (const m of this.mats) if (m.userData.c && /head|body/.test(m.userData.part)) waits.push(tex(m.userData.c.replace(/_c$/, '_z') + sfx).ready);
      await Promise.all(waits);
      if (this.dead) this.setDead();
      this.loaded = true;
    }
    get layer() { return this.enter > 0 ? 3 : 1; }
    setDead() {
      this.dead = true;
      for (const mat of this.mats || []) if (mat.userData.c && /head|body/.test(mat.userData.part)) {
        mat.map = tex(mat.userData.c.replace(/_c$/, '_z') + sfx);
        mat.needsUpdate = true;
      }
    }
    swap() { this.revealed = true; return Promise.resolve(); } // the game asks for the true face
    pick() {
      const role = this.dead && this.revealed ? 'dead' : this.role === 'elder' ? 'elder' : this.role in GAITS ? this.role : 'survivor';
      const v = this.speedNow;
      if (this.hold || v < 0.15) return 'idle_neutral_01';
      let best = null, bd = 1e9;
      for (const n of GAITS[role]) {
        const a = this.actions[n]; if (!a) continue;
        const d = Math.abs(Math.log(v / a.speed0));
        if (d < bd - (n === this.cur ? -0.25 : 0)) { bd = d; best = n; }
      }
      return best || 'idle_neutral_01';
    }
    update(dt, cam) {
      const g = this.group;
      // place: walking into the lift they come forward and step to one side
      const e = this.enter;
      const px = this.pos.x + this.side * e * 0.65, pz = this.pos.z + e * 1.1;
      // Measured travel drives the feet. Smoothed speed chooses the gait.
      let strideSpeed = this.speedNow;
      if (this.lx != null && dt > 0) {
        const v = Math.hypot(px - this.lx, pz - this.lz) / dt;
        strideSpeed = Math.min(v, 9);
        this.speedNow += (strideSpeed - this.speedNow) * Math.min(1, dt * 8);
        if (v > 0.05) this.yawT = Math.atan2(px - this.lx, pz - this.lz);
      }
      this.lx = px; this.lz = pz;
      if (this.revealed && !this.dead) { this.setDead(); }
      g.visible = !!(this.visible && this.loaded) && this.enter < 1; // undefined would still draw
      this.shadow.visible = g.visible && !this.noShadow && this.enter === 0;
      if (this.hollow && !(this.flashT > 0)) g.visible = false; // nothing there but its shadow
      this.flashT -= dt;
      if (!this.loaded) return;
      // cross-fade to the walk that fits the speed
      const want = this.pick(), snap = !this.cur, back = (this.back && !this.revealed) || this.feetBack; // her steps go the wrong way: she comes towards you walking backwards // first frame: no blend from the stiff rest pose
      const idle = 'idle_neutral_01';
      const limping = this.role === 'shambler' || this.role === 'shambler-kolkata';
      if (want !== this.cur) {
        const from = this.actions[this.cur], to = this.actions[want];
        const period = from?.getClip().duration;
        // Carry the stride phase through walk/run transitions.
        if (period && to && this.cur !== idle && want !== idle) to.time = from.time / period * to.getClip().duration;
        this.cur = want; this.fade = 0;
      }
      let lurch = 0;
      for (const [n, a] of this.actionList) {
        const target = n === want ? 1 : 0;
        if (!target && !a.weight) continue;
        const w = snap ? target : a.weight + (target - a.weight) * Math.min(1, dt * 6);
        a.setEffectiveWeight(w < 0.0001 ? 0 : w);
        if (n === idle) a.timeScale = this.dead ? 0.6 : 1;
        else if (a.speed0 > 0) {
          a.timeScale = Math.min(2.2, strideSpeed / a.speed0) * (back ? -1 : 1);
          if (limping) lurch += a.weight * Math.sin(2 * Math.PI * a.time / (a.getClip().duration || 1));
        }
      }
      // Restore the clean animation pose before applying additive bends.
      const bones = this.poseBones;
      for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(this.bent[i]);
      // the static one plays a few frames a second, like a bad tape
      const mdt = this.stutter && !snap ? ((this.acc += dt) >= 0.17 ? this.acc : 0) : dt;
      if (mdt) this.acc = 0;
      if ((!this.frozen || snap) && mdt) {
        this.mixer.update(mdt);
        for (let i = 0; i < bones.length; i++) this.bent[i].copy(bones[i].quaternion);
      }
      // the true face: the jaw drops far too wide, the head jerks
      this.jaw += ((this.revealed ? 1 : 0) - this.jaw) * Math.min(1, dt * 5);
      if (this.jawBone && this.jaw > 0.01) {
        this.jawBone.quaternion.copy(this.jawRest).multiply(JAW.setFromAxisAngle(AXIS, this.jaw));
        this.jawBone.scale.setScalar(1 + this.jaw * 0.25);
      }
      // Distinct silhouettes above the hips keep the captured foot contacts intact.
      if (!this.frozen && limping) {
        const slump = this.side * (0.16 + 0.075 * lurch);
        this.chest?.rotateY(slump);
        this.neck?.rotateY(-slump * 0.55);
        this.head?.rotateZ(0.19 - 0.085 * lurch);
      } else if (!this.frozen && this.role === 'runner') {
        const lean = 0.21 * Math.min(1, this.speedNow / 2.5);
        this.chest?.rotateZ(lean);
        this.neck?.rotateZ(-lean * 1.15);
      } else if (this.role === 'tall' && !this.frozen) { // stooped, looking down into the lift
        this.chest?.rotateZ(0.22);
        this.neck?.rotateZ(0.12);
      } else if (this.role === 'mimic' && this.revealed) {
        const kink = this.side * this.jaw * 0.36;
        this.neck?.rotateY(kink);
        this.head?.rotateY(-kink * 1.55);
      }
      if (this.tilt && this.head) this.head.rotateY(this.tilt); // head a little too far to one side
      if (this.neck && this.turn > 0.01) this.neck.rotateX(this.turn * Math.PI); // the head turns round on its own
      if (this.head && this.twitch > 0) {
        // Sharp impulses with a brief recoil, consistent across refresh rates.
        const p = 1 - Math.pow(Math.max(0, 1 - 0.2 * this.twitch), dt * 60);
        const decay = Math.exp(-32 * dt);
        this.jerkX = Math.random() < p ? (Math.random() - 0.5) * 0.9 : this.jerkX * decay;
        this.jerkZ = Math.random() < p ? (Math.random() - 0.5) * 0.7 : this.jerkZ * decay;
        this.head.rotateX(this.jerkX * this.twitch);
        this.head.rotateZ(this.jerkZ * this.twitch);
      } else this.jerkX = this.jerkZ = 0;
      if (this.stutter) { GT.value += dt; } // the signal tears sideways
      g.position.set(px + (this.stutter && Math.random() < 0.06 ? (Math.random() - 0.5) * 0.3 : 0), this.pos.y + (this.float ? 0.13 + Math.sin(this.ph += dt * 1.7) * 0.025 : 0), pz); // a hand's width above the floor
      const yaw = (this.hold || this.speedNow < 0.15 ? 0 : (this.yawT ?? 0)) + (this.back ? Math.PI : 0);
      const dy = yaw - this.yaw, lead = Math.sin(dy);
      this.yaw += Math.atan2(lead, Math.cos(dy)) * Math.min(1, dt * 6);
      g.rotation.y = this.yaw + this.sway;
      // Eyes and head anticipate a turn while the shoulders catch up.
      if (this.neck && !this.frozen && !this.back && !this.turn && !this.revealed) {
        const look = want === idle ? 0 : lead * (this.role === 'runner' ? 0.31 : 0.19);
        this.lookLead += (look - this.lookLead) * Math.min(1, dt * 14);
        this.neck.rotateX(this.lookLead);
      } else this.lookLead = 0;
      const layer = this.layer;
      for (const mat of this.mats) {
        mat.emissive.setRGB(this.glow * 0.12, 0, 0);
        const fade = (1 - e) * this.alpha * (this.float ? 0.8 : 1); // the guest is not all there
        mat.transparent = fade < 0.99; mat.opacity = fade; mat.depthWrite = fade > 0.5;
      }
      if (this.layerNow !== layer) { this.layerNow = layer; this.body.traverse(o => o.layers.set(layer)); }
      this.shadow.position.set(g.position.x, this.pos.y + 0.005, g.position.z);
      const sw = this.height * 0.52;
      this.shadow.scale.set(sw, 1, sw * 1.12);
      this.shadow.layers.set(1);
    }
    dispose() {
      this.gone = true;
      scene.remove(this.group, this.shadow); all.delete(this);
      this.mats?.forEach(m => m.dispose()); this.shadow.material.dispose();
      this.mixer?.stopAllAction();
    }
  }
  return { Person, all };
}
