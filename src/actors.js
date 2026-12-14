// Survivors and monsters. All share one animated body rig for now;
// each type gets its own look, movement and warning sign.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadModel, COR } from './world.js';

let base = null, clips = {};
export async function loadActors() {
  base = await loadModel('ual');
  for (const c of base.animations) clips[c.name] = c;
}

const v = new THREE.Vector3();
const SKIN = ['#c99a78', '#a87454', '#8a5a3c', '#e0b394', '#6e4630'];
const CLOTH = ['#6d1f1f', '#2a3f5f', '#6b6b3a', '#3d3d3d', '#7a5a2a', '#2f5a4a', '#8a8070'];

// simple procedural texture: skin with clothes painted on by height (uv.y)
function bodyTexture(skin, top, bottom, grime = 0, blood = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = skin; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  for (let i = 0; i < grime * 60; i++) { x.fillStyle = `rgba(30,25,15,${Math.random() * 0.3})`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 14, 0, 7); x.fill(); }
  for (let i = 0; i < blood * 40; i++) { x.fillStyle = `rgba(${70 + Math.random() * 40},0,0,${0.4 + Math.random() * 0.5})`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 10, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeMaterial(type, gore, pick) {
  if (type === 'chudail' || type === 'nurse') {
    return new THREE.MeshStandardMaterial({ color: type === 'nurse' ? 0xe8efe8 : 0xd8d2c8, emissive: type === 'nurse' ? 0x6f8f80 : 0x5a6a80, emissiveIntensity: 0.55, roughness: 0.9, transparent: true, opacity: 0.62, depthWrite: false });
  }
  const survivorLike = type === 'survivor' || type === 'mimic';
  const skin = survivorLike ? pick(SKIN) : type === 'bloater' ? '#7d8a6a' : type === 'runner' ? '#8f8a80' : '#8a9286';
  const tex = bodyTexture(skin, pick(CLOTH), pick(CLOTH), survivorLike ? 0.3 : 1, !survivorLike && gore ? 1 : 0);
  return new THREE.MeshStandardMaterial({ map: tex, color: survivorLike ? 0xffffff : 0xd8d8d8, roughness: survivorLike ? 0.75 : 0.55, metalness: 0 });
}

const EYE = { shambler: 0xffd28a, runner: 0xfff0a0, bloater: 0xa8ff60, chudail: 0xffffff, nurse: 0x9fffe0, crawler: 0xff2a10, vetal: 0xff3a10, mimic: 0xff1a00 };

export class Actor {
  constructor(type, opts = {}) {
    this.type = type; this.opts = opts;
    const r = opts.rand || Math.random; const pick = a => a[Math.floor(r() * a.length)];
    this.root = new THREE.Group();
    this.model = SkeletonUtils.clone(base.scene);
    this.root.add(this.model);
    this.mat = makeMaterial(type, opts.gore, pick);
    this.model.traverse(o => {
      if (o.isSkinnedMesh) { o.material = this.mat; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      if (o.isBone) this.bones = this.bones || {}, this.bones[o.name] = o;
    });
    // size: rig is ~1.8 m; tweak per type
    const sc = { child: 0.62, elder: 0.95, bloater: 1.08 }[opts.kind || type] || 0.95 + r() * 0.1;
    this.model.scale.setScalar(sc);
    if (type === 'bloater') this.model.scale.set(sc * 1.45, sc, sc * 1.35);
    if (type === 'nurse' || type === 'chudail') this.model.scale.y *= 1.08;

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.speed = 0; this.path = []; this.state = 'wait'; this.t = 0; this.inside = false;

    // glowing eyes on the head bone
    const head = this.bones?.['DEF-head'];
    if (head && type !== 'survivor') {
      this.eyes = new THREE.Group();
      const em = new THREE.MeshBasicMaterial({ color: EYE[type] || 0xffffff, toneMapped: false });
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), em); e.position.set(s * 0.032, 0.09, 0.085); this.eyes.add(e); }
      head.add(this.eyes);
      this.eyes.visible = type !== 'mimic';
      this.eyeLight = new THREE.PointLight(EYE[type], type === 'mimic' ? 0 : 0.25, 1.2, 2); this.eyeLight.position.set(0, 0.09, 0.2); head.add(this.eyeLight);
    }
    if (type === 'chudail' && head) { // long hair hanging over the face
      const hm = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
      const hair = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 0.75, 18, 6, true), hm);
      hair.position.set(0, -0.2, 0.02); head.add(hair);
    }
    if (type === 'nurse' && head) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.12), new THREE.MeshStandardMaterial({ color: 0xf2f2ea, roughness: 0.8 }));
      cap.position.set(0, 0.2, 0.01); head.add(cap);
    }
  }

  play(name, fade = 0.25, timeScale = 1) {
    const clip = clips[name]; if (!clip) return;
    const a = this.actions[name] || (this.actions[name] = this.mixer.clipAction(clip));
    a.timeScale = timeScale;
    if (this.current === a) return;
    a.reset().fadeIn(fade).play();
    if (this.current) this.current.fadeOut(fade);
    this.current = a;
  }

  face(x, z, dt, rate = 8) {
    const ang = Math.atan2(x - this.root.position.x, z - this.root.position.z);
    let d = ang - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.root.rotation.y += d * Math.min(1, dt * rate);
  }

  // walk along this.path; returns true when it reached the end
  move(dt, speed) {
    const p = this.path[0]; if (!p) return true;
    v.set(p[0] - this.root.position.x, 0, p[1] - this.root.position.z);
    const d = v.length();
    if (d < 0.08) { this.path.shift(); return !this.path.length; }
    v.multiplyScalar(Math.min(1, (speed * dt) / d));
    this.root.position.add(v);
    this.face(p[0], p[1], dt);
    return false;
  }

  // extra pose on top of the animation: zombies hunch and reach
  pose(t) {
    const b = this.bones; if (!b) return;
    const ty = this.type;
    if (ty === 'shambler' || ty === 'bloater') {
      b['DEF-spine.003'] && (b['DEF-spine.003'].rotation.x += 0.35);
      b['DEF-head'] && (b['DEF-head'].rotation.z += 0.35 * Math.sin(t * 1.3), b['DEF-head'].rotation.x += 0.25);
    }
    if (ty === 'runner') b['DEF-spine.002'] && (b['DEF-spine.002'].rotation.x += 0.3);
    if (ty === 'chudail') b['DEF-head'] && (b['DEF-head'].rotation.x += 0.5, b['DEF-head'].rotation.z += 0.25);
    if (ty === 'mimic' && this.twitch > 0) b['DEF-head'] && (b['DEF-head'].rotation.z += Math.sin(t * 40) * 0.5 * this.twitch, b['DEF-head'].rotation.y += Math.sin(t * 23) * 0.6 * this.twitch);
    if (ty === 'vetal' && this.state === 'hang') b['DEF-spine.001'] && (b['DEF-spine.001'].rotation.z += Math.sin(t * 1.7) * 0.15);
  }

  update(dt, t) {
    this.mixer.update(this.frozen ? 0 : dt);
    this.pose(t);
  }

  dispose() { this.root.removeFromParent(); this.mat.map?.dispose(); this.mat.dispose(); }
}

export const DOOR_Z = -0.35; // just outside the lift
export const SLOTS = [[-0.62, 1.95], [0.62, 1.95], [-0.62, 1.4], [0.62, 1.4], [-0.62, 0.85], [0.62, 0.85], [-0.25, 2.0], [0.25, 2.0]];
export const FAR_Z = -COR.len + 0.6;
