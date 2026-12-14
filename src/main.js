import './style.css';
import * as THREE from 'three';
import { createRenderer, buildLift, buildCorridor, manager, COR } from './world.js';
import { BUILDINGS, TOTAL_SURVIVORS, makeRun, rng } from './levels.js';
import { loadActors, Actor, DOOR_Z, FAR_Z } from './actors.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('c');
const R = createRenderer(canvas);
const { scene, camera, fx } = R;
const lift = buildLift(scene);

// ---------- save ----------
const save = Object.assign({ unlocked: 0, best: {}, gore: true, quality: 'high', vol: 0.8 }, JSON.parse(localStorage.getItem('lfd-save') || '{}'));
const store = () => localStorage.setItem('lfd-save', JSON.stringify(save));
R.setQuality(save.quality); audio.vol = save.vol;

// ---------- screens ----------
const screens = ['title', 'select', 'story', 'result', 'settings', 'loading'];
function show(name) { for (const s of screens) $('screen-' + s).hidden = s !== name; $('hud').hidden = name !== null; }
let backTo = 'title';
document.querySelectorAll('.back').forEach(b => b.onclick = () => { click(); show(b.closest('#screen-settings') ? backTo : 'title'); });

function click() { audio.init().then(() => audio.play('hit2', { vol: 0.25, rate: 1.4 })); menuMusic(true); }
function menuMusic(on) { audio.loop('music', on ? 0.5 : 0); audio.loop('drone', on ? 0.18 : 0.32); }

$('btn-play').onclick = () => { click(); renderSelect(); show('select'); };
$('btn-settings').onclick = () => { click(); backTo = 'title'; show('settings'); };
$('opt-gore').checked = save.gore; $('opt-quality').value = save.quality; $('opt-vol').value = save.vol;
$('opt-gore').onchange = e => { save.gore = e.target.checked; store(); };
$('opt-quality').onchange = e => { save.quality = e.target.value; R.setQuality(save.quality); store(); };
$('opt-vol').oninput = e => { save.vol = +e.target.value; audio.setVol(save.vol); store(); };

function renderSelect() {
  $('buildings').innerHTML = '';
  BUILDINGS.forEach((b, bi) => {
    const open = save.unlocked >= bi * 5;
    const card = document.createElement('div');
    card.className = 'bcard' + (open ? '' : ' locked');
    card.innerHTML = `<span class="diff">${b.diff} · ${b.city}</span><h3>${b.name}</h3><p>${open ? b.blurb : 'Finish every stage of the building before this one to open it.'}</p><div class="stages"></div>`;
    for (let s = 0; s < 5; s++) {
      const lvl = bi * 5 + s, best = save.best[lvl];
      const btn = document.createElement('button');
      btn.innerHTML = `${s + 1}<span class="best">${best != null ? best + '/15' : lvl <= save.unlocked ? 'new' : 'locked'}</span>`;
      btn.disabled = lvl > save.unlocked;
      btn.onclick = () => { click(); openStory(bi, s); };
      card.querySelector('.stages').append(btn);
    }
    $('buildings').append(card);
  });
}

let pick = { b: 0, s: 0 };
function openStory(b, s) {
  pick = { b, s };
  const B = BUILDINGS[b];
  $('story-place').textContent = `${B.city} · ${B.name} · Stage ${s + 1}`;
  const paras = s === 0 ? B.story : [STAGE_LINES[b][s - 1], B.story[B.story.length - 1]];
  $('story-text').innerHTML = paras.map(p => `<p>${p}</p>`).join('');
  show('story');
}
const STAGE_LINES = [
  ['The second night. The rain is worse and the power is gone below floor 20.', 'Three nights now. You have stopped counting the screams.', 'Someone has been knocking on the lift doors between floors.', 'Last night at Sagar Darshan. After this, the building is theirs.'],
  ['The ward lights are failing faster tonight.', 'You found a nurse\'s cap in the lift this morning. You did not leave it there.', 'Floor 31 smells of formalin and something worse.', 'The old wing ends tonight, one way or another.'],
  ['The badge readers are still beeping. Nobody is swiping in.', 'Something is hanging in the lobbies now. It was not there yesterday.', 'You heard your own voice calling from floor 40.', 'Tower B. Final shift. Bring them down.'],
];
$('btn-go').onclick = () => { click(); startRun(pick.b, pick.s); };

// friend's score in the link: ?r=building-stage-saved
const shared = new URLSearchParams(location.search).get('r');
if (shared) {
  const [b, s, n] = shared.split('-').map(Number);
  if (BUILDINGS[b] && s >= 0 && s < 5 && n >= 0 && n <= 15) {
    $('friend').hidden = false;
    $('friend').textContent = `A friend brought ${n} of 15 people out of ${BUILDINGS[b].name}, stage ${s + 1}. Can you beat that?`;
  }
}

// ---------- world state ----------
const corridors = {};
let cor = null;
async function useBuilding(id) {
  if (!corridors[id]) corridors[id] = await buildCorridor(scene, id);
  for (const k in corridors) corridors[k].group.visible = k === id;
  cor = corridors[id];
  scene.fog.color.set(cor.style.fog);
}

let actors = [];      // everything in the corridor this stop
let riders = [];      // survivors standing in the lift
let G = null;         // the current run
let doorOpen = 0;
let lightK = 1, lightTarget = 1;
let shake = 0, flash = 0, danger = 0;
let look = { x: 0, y: 0, tx: 0, ty: 0 };
let time = 0;

function clearActors() { actors.forEach(a => a.dispose()); actors = []; }
function clearRiders() { riders.forEach(a => a.dispose()); riders = []; }

async function startRun(b, s) {
  show('loading');
  await useBuilding(BUILDINGS[b].id);
  clearActors(); clearRiders();
  const run = makeRun(b, s);
  G = { run, b, s, stop: -1, floor: 50, phase: 'ride', t: 0, saved: 0, lost: 0, doctor: 0, from: 50, to: run.stops[0].floor, rideLen: 0, dead: false };
  setRide(50, run.stops[0].floor);
  $('hud-stage').textContent = `${BUILDINGS[b].city} · Stage ${s + 1}`;
  $('hud-hint').style.opacity = 0.55;
  updateHud();
  menuMusic(false);
  show(null);
  $('fade').style.opacity = 0;
}

function setRide(from, to) {
  G.phase = 'ride'; G.t = 0; G.from = from; G.to = to;
  G.rideLen = Math.min(5, Math.max(2.4, (from - to) * 0.32)) * G.run.building.rideSec;
  cor.group.visible = false;
}

function updateHud() { $('hud-saved').textContent = `${G.saved} / ${TOTAL_SURVIVORS} saved`; }

// ---------- a stop ----------
function arrive() {
  G.stop++;
  const st = G.run.stops[G.stop];
  G.floor = st.floor; G.st = st;
  lift.disp.draw(st.floor, false);
  cor.group.visible = true;
  cor.dress(st.floor, save.gore);
  clearActors();
  const r = rng(st.floor * 131 + G.b * 7 + G.s);
  // survivors
  for (const sv of st.survivors) {
    const a = new Actor('survivor', { kind: sv.kind, rand: r });
    a.kind = sv.kind; a.speed = { child: 2.8, elder: 2.7 }[sv.kind] || 3;
    a.delay = sv.delay; a.state = 'wait';
    const door = cor.sideDoors.find(d => Math.abs(d.z - sv.z) < 1.4);
    if (door) { a.root.position.set(door.s * 1.25, 0, door.z); a.fromDoor = door; }
    else a.root.position.set(sv.x * 0.6, 0, Math.max(sv.z, FAR_Z));
    a.root.rotation.y = 0;
    a.play('Idle_Loop', 0);
    a.path = [[a.root.position.x * 0.3, -1.2], [0, DOOR_Z + 0.1]];
    actors.push(a); scene.add(a.root);
  }
  // monsters
  for (const m of st.monsters) {
    const a = new Actor(m.type, { gore: save.gore, rand: r });
    setupMonster(a, m, r);
    actors.push(a); scene.add(a.root);
  }
  // lights for this floor
  lightTarget = st.dark ? 0.12 : 1;
  G.ghostly = st.monsters.some(m => m.type === 'chudail' || m.type === 'nurse');
  G.phase = 'opening'; G.t = 0; G.blinkT = 1.2; G.bangT = 0;
  audio.play('ding', { vol: 0.8 });
  audio.play('door', { vol: 0.7, delay: 0.25 });
  audio.loop('motor', 0);
  if (cor.style.end === 'window') audio.loop('rain', 0.35);
}

const BASE = { shambler: 1.25, runner: 5.2, bloater: 0.95, chudail: 1.7, nurse: 2.3, crawler: 3.2, vetal: 0, mimic: 3 };
function setupMonster(a, m, r) {
  a.m = m; a.state = 'stalk'; a.v = BASE[m.type] * m.speed; a.lunge = [0, 1];
  if (m.type === 'bloater') a.lunge = [6, 4];
  if (m.type === 'mimic') a.lunge = [2.6, 7];
  if (m.type === 'crawler') a.lunge = [2.2, 5];
  let x = m.x != null ? m.x * 0.5 : (r() - 0.5) * 1.2, z = FAR_Z;
  if ((m.type === 'shambler' || m.type === 'runner') && r() < 0.45) {
    const d = cor.sideDoors[Math.floor(r() * cor.sideDoors.length)];
    a.fromDoor = d; x = d.s * 1.25; z = d.z;
  }
  a.startZ = z; a.x0 = x;
  a.root.position.set(x, 0, z);
  a.root.rotation.y = 0;
  const anim = { shambler: ['Walk_Loop', 0.75], runner: ['Sprint_Loop', 1.1], bloater: ['Walk_Loop', 0.55], chudail: ['Walk_Formal_Loop', 0.5], nurse: ['Walk_Formal_Loop', 1], crawler: ['Crouch_Fwd_Loop', 1.4], vetal: ['Crouch_Idle_Loop', 1], mimic: ['Jog_Fwd_Loop', 1] }[m.type];
  a.walkAnim = anim; a.play(m.type === 'vetal' ? 'Crouch_Idle_Loop' : 'Idle_Loop', 0);
  if (m.type === 'vetal') { // hangs upside down from the ceiling right outside the lift
    a.root.position.set(0, COR.h - 0.05, -2.9); a.root.rotation.z = Math.PI; a.state = 'hang';
  }
  if (m.type === 'crawler') { a.root.position.y = COR.h; a.root.rotation.z = Math.PI; a.ceil = true; }
}

// where a stalker should be at time t, so it reaches the door exactly at m.arrive
function zAt(a, t) {
  const left = a.m.arrive - t, [ld, lv] = a.lunge, lt = ld / lv;
  let z;
  if (left <= 0) z = DOOR_Z;
  else if (left <= lt) z = DOOR_Z - left * lv;
  else z = DOOR_Z - ld - (left - lt) * a.v;
  return Math.max(z, a.startZ);
}

function closeDoors() {
  if (!G || (G.phase !== 'open' && G.phase !== 'opening')) return;
  G.phase = 'closing';
  audio.play('door', { vol: 0.8, rate: 1.15 });
  $('hud-hint').style.opacity = 0;
}

function depart() {
  // anyone still outside is left behind
  for (const a of actors) if (a.type === 'survivor' && !a.inside) {
    G.lost++;
    audio.play(Math.random() < 0.5 ? 'scream' : 'hurt', { vol: 0.5, pos: [a.root.position.x, a.root.position.z], delay: 0.6 + Math.random() });
  }
  // move the people who got in to standing places in the lift
  const inNow = actors.filter(a => a.type === 'survivor' && a.inside);
  actors = actors.filter(a => !inNow.includes(a));
  clearActors();
  for (const a of inNow) riders.push(a);
  while (riders.length > 5) riders.shift().dispose();
  const SL = [[-0.68, 0.75], [0.68, 0.8], [-0.7, 1.3], [0.7, 1.35], [-0.45, 0.4]];
  riders.forEach((a, i) => { a.root.position.set(SL[i][0], 0, SL[i][1]); a.root.rotation.set(0, Math.PI + (SL[i][0] > 0 ? 0.5 : -0.5), 0); a.play('Idle_Loop', 0.4); a.path = []; });
  audio.loop('rain', 0.08);
  const next = G.run.stops[G.stop + 1];
  if (next) setRide(G.floor, next.floor);
  else { setRide(G.floor, 1); G.final = true; }
}

function caught(a) {
  if (G.doctor > 0) { // the doctor shoves it back out once
    G.doctor--; a.m.arrive = G.t + 1.6; a.startZ = -3.5; a.root.position.z = -3.5;
    audio.play('hit1', { vol: 1 }); audio.play('growl2', { vol: 0.8, pos: [0, -1] });
    flash = 0.35; shake = 0.4;
    return;
  }
  G.phase = 'dead'; G.t = 0; G.dead = true;
  a.state = 'kill'; a.root.rotation.set(0, Math.PI, 0); a.root.position.y = 0;
  a.play(a.type === 'mimic' || a.type === 'runner' ? 'Sprint_Loop' : 'Hit_Chest', 0.05, 1.6);
  audio.play('scream', { vol: 1 }); audio.play('sting1', { vol: 1 }); audio.play(save.gore ? 'splat' : 'hit1', { vol: 1, delay: 0.35 });
  flash = 1; shake = 1;
}

function endRun() {
  const { b, s, saved } = G;
  const lvl = b * 5 + s;
  const win = !G.dead && saved >= 10;
  if (!G.dead) save.best[lvl] = Math.max(save.best[lvl] ?? 0, saved);
  let unlock = '';
  if (win && save.unlocked === lvl && lvl < 14) {
    save.unlocked = lvl + 1;
    unlock = s === 4 ? `${BUILDINGS[b + 1].name} is now open.` : `Stage ${s + 2} is now open.`;
  }
  store();
  const B = BUILDINGS[b];
  $('res-kicker').textContent = `${B.city} · Stage ${s + 1}`;
  $('res-title').textContent = G.dead ? 'It got in.' : `${saved} of 15 made it down`;
  $('res-text').textContent = G.dead
    ? `You brought ${saved} people down before the lift was lost on floor ${G.floor}.`
    : saved === 15 ? 'Every single one. The building is quiet now.'
    : win ? `${G.lost} never made it to the lift. You did what you could.`
    : `You need at least 10 to open the next stage. Ride it again.`;
  $('res-unlock').textContent = unlock;
  $('btn-next').hidden = !(lvl < save.unlocked && lvl < 14);
  G.shareText = G.dead
    ? `The lift at ${B.name} did not make it to the ground. ${saved} of 15 got out before it found me. Last Floor Down`
    : `I brought ${saved} of 15 people down from ${B.name} in Last Floor Down. Can you beat that?`;
  G.shareUrl = `${location.origin}/?r=${b}-${s}-${saved}`;
  audio.stopLoops(); menuMusic(true);
  show('result');
}
$('btn-retry').onclick = () => { click(); startRun(G.b, G.s); };
$('btn-next').onclick = () => { click(); const l = G.b * 5 + G.s + 1; openStory(Math.floor(l / 5), l % 5); };
$('btn-menu').onclick = () => { click(); renderSelect(); show('select'); };
$('btn-share').onclick = () => open(`https://x.com/intent/post?text=${encodeURIComponent(G.shareText)}&url=${encodeURIComponent(G.shareUrl)}`, '_blank', 'noopener');

// ---------- input ----------
addEventListener('pointermove', e => { look.tx = -(e.clientX / innerWidth - 0.5) * 0.55; look.ty = -(e.clientY / innerHeight - 0.5) * 0.28; });
canvas.addEventListener('pointerdown', closeDoors);
addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'Enter') { if (G && !$('hud').hidden) { e.preventDefault(); closeDoors(); } } });

// ---------- per frame ----------
function tickRun(dt) {
  G.t += dt;
  const B = G.run.building;
  if (G.phase === 'ride') {
    const k = Math.min(1, G.t / G.rideLen);
    const f = Math.round(G.from - (G.from - G.to) * k);
    lift.disp.draw(f, true);
    shake = Math.max(shake, 0.06);
    audio.loop('motor', 0.35, 0.9); audio.loop('hum', 0.25);
    doorOpen = 0;
    if (k >= 1) {
      if (G.final) { G.phase = 'over'; G.t = 0; audio.play('ding'); return; }
      arrive();
    }
    return;
  }
  if (G.phase === 'over') { if (G.t > 1.2) { $('fade').style.opacity = 1; } if (G.t > 2.2) { G.phase = 'done'; endRun(); } return; }
  if (G.phase === 'dead') { if (G.t > 1.1) $('fade').style.opacity = 1; if (G.t > 2.4) { G.phase = 'done'; endRun(); } }
  if (G.phase === 'opening') { doorOpen = Math.min(1, doorOpen + dt / 1.1); if (doorOpen >= 1) G.phase = 'open'; }
  if (G.phase === 'closing') {
    doorOpen = Math.max(0, doorOpen - dt / (B.doorTime * 0.9));
    if (doorOpen <= 0) { audio.play('hit2', { vol: 0.6 }); G.phase = 'shut'; G.t = 0; }
  }
  if (G.phase === 'shut' && G.t > 0.9) depart();

  // lights: flicker, ghost blackouts
  const t = G.t;
  if (G.ghostly && (G.phase === 'open' || G.phase === 'opening')) {
    G.blinkT -= dt;
    if (G.blinkT <= 0) { G.blackout = 0.22 + Math.random() * 0.25; G.blinkT = 1.1 + Math.random() * 1.2; audio.play('fcreak', { vol: 0.25, rate: 1.6 }); }
  }
  if (G.blackout > 0) G.blackout -= dt;
  const dark = G.blackout > 0;
  lightK = dark ? 0.02 : lightTarget * (Math.random() < 0.03 ? 0.4 : 1);

  // people and things in the corridor
  let nearest = 99;
  for (const a of actors) {
    a.update(dt, time);
    if (a.type === 'survivor') tickSurvivor(a, dt, t);
    else if (a.state !== 'kill') { tickMonster(a, dt, t, dark); if (a.root.visible) nearest = Math.min(nearest, -a.root.position.z); }
    else { // jumpscare: lunge into the camera
      a.root.position.lerp(new THREE.Vector3(0, -0.1, 1.15), Math.min(1, dt * 9));
    }
  }
  danger += ((G.phase === 'dead' ? 1 : Math.max(0, 1 - (nearest - 1) / 9)) - danger) * Math.min(1, dt * 3);
  audio.loop('breath', danger > 0.55 ? (danger - 0.5) * 1.2 : 0);
  if (G.phase === 'shut' || G.phase === 'ride') danger *= 0.9;
}

function tickSurvivor(a, dt, t) {
  if (a.inside) { // walk to a free spot inside, then turn and wait
    if (!a.move(dt, 1.6)) a.play('Walk_Loop', 0.2); else { a.play('Idle_Loop', 0.3); a.face(0, -3, dt, 4); }
    return;
  }
  if (a.state === 'wait') {
    if (t > a.delay) {
      a.state = 'run'; a.play('Jog_Fwd_Loop', 0.15, a.speed / 3);
      if (a.fromDoor) { a.fromDoor.open = 1; audio.play('creak', { vol: 0.5, pos: [a.root.position.x, a.root.position.z] }); }
      audio.play(Math.random() < 0.5 ? 'hurt' : 'step', { vol: 0.35, rate: 0.8 + Math.random() * 0.3, pos: [a.root.position.x, a.root.position.z] });
    }
    return;
  }
  if (a.state === 'run') {
    a.stepT = (a.stepT || 0) - dt;
    if (a.stepT <= 0) { a.stepT = 0.33; audio.play('step', { vol: 0.35, rate: 0.9 + Math.random() * 0.25, pos: [a.root.position.x, a.root.position.z] }); }
    const done = a.move(dt, a.speed);
    if (done || a.root.position.z > DOOR_Z - 0.05) {
      if (doorOpen > 0.38) {
        a.inside = true; G.saved++; updateHud();
        if (a.kind === 'doctor') G.doctor++;
        const SL = [[-0.6, 0.7], [0.6, 0.75], [-0.62, 1.25], [0.62, 1.3], [-0.3, 0.55], [0.3, 0.6]];
        const n = actors.filter(x => x.inside).length - 1;
        a.path = [[0, 0.35], SL[n % SL.length]];
      } else { a.state = 'stuck'; a.play('Push_Loop', 0.2); }
    }
    return;
  }
  if (a.state === 'stuck') a.face(0, 1, dt);
}

function tickMonster(a, dt, t, dark) {
  const type = a.type, p = a.root.position;
  if (type === 'vetal') {
    const left = a.m.arrive - t;
    if (a.state === 'hang') {
      a.root.rotation.y = Math.sin(time * 0.7) * 0.3;
      if (left < 1.6 && !a.warned) { a.warned = true; audio.play('fcreak', { vol: 0.9, pos: [0, -2.9] }); audio.play('growl1', { vol: 0.5, pos: [0, -2.9], rate: 0.7 }); }
      if (left < 0.55) { a.state = 'drop'; a.root.rotation.set(0, 0, 0); p.y = 0; p.z = -2.6; a.play('Sprint_Loop', 0.05, 1.3); audio.play('screech', { vol: 0.9, pos: [0, -2.5] }); }
      return;
    }
    p.z = Math.min(DOOR_Z, -2.6 + (0.55 - Math.max(0, left)) * 4.1);
  } else if (type === 'chudail' || type === 'nurse') {
    // they only move in the dark: you see them jump closer after a blackout
    const z = zAt(a, t);
    const mustMove = z > -2.2 || dark || (type === 'chudail' && Math.random() < 0.002);
    if (type === 'nurse') { a.frozen = !dark && z < -2.2; if (z > -2.2) { G.blackout = Math.max(G.blackout || 0, Math.random() < 0.3 ? 0.12 : 0); } }
    if (mustMove) p.z = z;
    a.root.visible = type === 'nurse' || !dark;
    if (type === 'chudail') { p.y = 0.12 + Math.sin(time * 1.4) * 0.05; if (!a.hum) { a.hum = 1; audio.play('ghost1', { vol: 0.7, pos: [p.x, p.z], rate: 0.8 }); } }
    if (p.z > a.startZ + 0.1) a.play(...a.walkAnim);
  } else {
    p.z = zAt(a, t);
    if (p.z > a.startZ + 0.05) {
      if (!a.moving) {
        a.moving = true; a.play(...a.walkAnim);
        if (a.fromDoor) a.fromDoor.open = 1;
        const snd = { shambler: 'moan', runner: 'screech', bloater: 'growl1', crawler: 'screech', mimic: 'step' }[type];
        audio.play(snd, { vol: type === 'runner' ? 0.9 : 0.7, pos: [p.x, p.z], rate: type === 'crawler' ? 1.4 : 0.85 + Math.random() * 0.3 });
      }
      if (a.fromDoor && p.z > a.startZ + 0.2) p.x += (a.x0 * 0.25 - p.x) * Math.min(1, dt * 3);
    } else a.play(type === 'crawler' ? 'Crouch_Idle_Loop' : 'Idle_Loop');
    if (type === 'shambler' && Math.random() < dt * 0.25) audio.play('moan', { vol: 0.4, pos: [p.x, p.z], rate: 0.7 + Math.random() * 0.4 });
    if (type === 'crawler' && a.ceil && p.z > -2.4) { a.ceil = false; a.root.rotation.z = 0; p.y = 0; audio.play('splat', { vol: 0.8, pos: [p.x, p.z] }); a.play('Sprint_Loop', 0.05, 1.2); }
    if (type === 'mimic') {
      a.twitch = p.z > -6 ? Math.min(1, (p.z + 6) / 2) : 0;
      if (p.z > -2.8 && !a.revealed) { a.revealed = true; a.eyes.visible = true; a.eyeLight.intensity = 1.5; a.play('Sprint_Loop', 0.05, 1.3); audio.play('screech', { vol: 1, pos: [p.x, p.z], rate: 1.2 }); }
    }
    if (type === 'bloater' && p.z > DOOR_Z - 6 && !a.lunged) { a.lunged = true; a.play('Sprint_Loop', 0.2, 0.8); audio.play('growl2', { vol: 1, pos: [p.x, p.z], rate: 0.7 }); }
    p.x += (0 - p.x) * Math.min(1, dt * (p.z > -4 ? 2 : 0.15));
  }
  if (a.root.visible) a.face(p.x * 0.5, 1, dt, 5);

  // at the door
  if (p.z >= DOOR_Z - 0.02 && a.state !== 'bang') {
    if (doorOpen > 0.3 && G.phase !== 'dead') {
      if (type === 'bloater' && G.phase === 'closing' && !a.rammed) { // forces the doors back open a little
        a.rammed = true; doorOpen = Math.min(1, doorOpen + 0.25); shake = 0.6; audio.play('hit1', { vol: 1 });
        a.m.arrive = t + 0.9; a.startZ = -1.6; p.z = -1.6; return;
      }
      caught(a);
    } else { a.state = 'bang'; a.play('Push_Loop', 0.2); }
  }
  if (a.state === 'bang') {
    G.bangT -= dt;
    if (G.bangT <= 0) { G.bangT = 0.45 + Math.random() * 0.4; audio.play('bang', { vol: 0.7, rate: 0.9 + Math.random() * 0.3 }); shake = Math.max(shake, 0.25); }
  }
}

// ---------- title backdrop ----------
let titleShade = null;
async function boot() {
  manager.onProgress = (u, l, t) => { $('load-bar').style.width = (l / t * 100) + '%'; };
  await Promise.all([loadActors(), useBuilding('mumbai')]);
  cor.dress(37, save.gore);
  titleShade = new Actor('shambler', { gore: save.gore });
  titleShade.root.position.set(0.3, 0, -19); titleShade.play('Idle_Loop', 0);
  scene.add(titleShade.root);
  doorOpen = 1;
  // compile shaders up front so the first stop does not stutter
  R.renderer.compile(scene, camera);
  show('title');
  $('fade').style.opacity = 0;
}

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  if (window.__hold) return;
  step(Math.min(clock.getDelta(), 0.05));
  R.composer.render();
}
// test hook: run the game forward without drawing
window.__lfd = { get G() { return G; }, startRun, closeDoors, scene, camera, R, look, step(sec) { for (let i = 0; i < sec * 30; i++) step(1 / 30); }, render() { R.composer.render(); } };
function step(dt) {
  time += dt;
  if (G && G.phase !== 'done') tickRun(dt);
  else if (titleShade) { titleShade.update(dt, time); lightK = Math.random() < 0.02 ? 0.3 : 1; doorOpen = 1; }

  lift.setDoor(doorOpen);
  lift.setLight(G && G.phase === 'ride' && Math.random() < 0.01 ? 0.5 : 1);
  if (cor) {
    cor.lights.forEach((l, i) => {
      const k = lightK * (l.flick > 0 ? (Math.random() < 0.5 ? 0.1 : 1) : 1);
      if (Math.random() < 0.002) l.flick = 0.3; l.flick -= dt;
      l.L.intensity = l.base * k; l.glow.forEach(m => m.emissiveIntensity = 2.5 * k);
    });
    cor.fans.forEach(f => f.rotation.y += dt * 2.2);
    cor.sideDoors.forEach(d => { if (d.open) d.hinge.rotation.y += (-d.s * 1.3 - d.hinge.rotation.y) * Math.min(1, dt * 4); });
    if (cor.lightning) {
      cor.lightning.intensity *= 0.82;
      if (cor.style.end === 'window' && doorOpen > 0.5 && Math.random() < dt * 0.12) { cor.lightning.intensity = 60; audio.play('thunder', { vol: 0.6, delay: 0.4 + Math.random() }); }
    }
  }
  riders.forEach(a => a.update(dt, time));

  // camera: look around a little, breathe, shake
  look.x += (look.tx - look.x) * Math.min(1, dt * 4); look.y += (look.ty - look.y) * Math.min(1, dt * 4);
  shake *= Math.pow(0.02, dt);
  const sh = shake * 0.035;
  camera.position.set(Math.sin(time * 0.6) * 0.01 + (Math.random() - 0.5) * sh, 1.62 + Math.sin(time * 1.1) * 0.008 + (Math.random() - 0.5) * sh, 1.75);
  camera.rotation.set(look.y, look.x, (Math.random() - 0.5) * sh * 0.5, 'YXZ');

  flash *= Math.pow(0.05, dt);
  fx.uniforms.time.value = time; fx.uniforms.danger.value = danger; fx.uniforms.flash.value = flash;
}

R.resize();
frame();
boot();
