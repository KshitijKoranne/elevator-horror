import './style.css';
import { createStage, manager, DOOR_Z, FAR_Z } from './stage.js';
import { BUILDINGS, STAGE_LINES, TOTAL_SURVIVORS, LAST, levelOf, fromLevel, SPEED, makeRun, rng } from './levels.js';
import { audio } from './audio.js';
import { played } from './stats.js';

const $ = id => document.getElementById(id);
const canvas = $('c');
const S = createStage(canvas);
if (S.mobile) $('hud-hint').textContent = 'Let them in. Tap CLOSE to go down.';

// ---------- save ----------
const save = { unlocked: 0, best: {}, gore: true, quality: S.quality, vol: 0.8 };
try { Object.assign(save, JSON.parse(localStorage.getItem('lfd-save'))); } catch {}
save.best ||= {};
function store() {
  try { localStorage.setItem('lfd-save', JSON.stringify(save)); } catch {}
}
S.setQuality(save.quality); audio.vol = save.vol;

// ---------- screens ----------
const screens = ['title', 'select', 'story', 'result', 'settings', 'howto', 'pause', 'loading'];
function show(name) { if (name === 'title') renderTitle(); for (const s of screens) $('screen-' + s).hidden = s !== name; $('hud').hidden = name !== null; }
let backTo = 'title';
document.querySelectorAll('.back').forEach(b => b.onclick = () => { click(); audio.hush(); show(b.closest('#screen-settings, #screen-howto') ? backTo : 'title'); });

// sound needs a tap first: any tap or key starts it, and wakes it after the phone sleeps
['pointerdown', 'touchend', 'keydown'].forEach(e => addEventListener(e, () => audio.init(), { passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.init(); });
function click() { audio.init().then(() => audio.play('hit2', { vol: 0.25, rate: 1.4 })); menuMusic(true); }
function menuMusic(on) { audio.loop('music', on ? 0.5 : 0); audio.loop('drone', on ? 0.18 : 0.32); }

let go = null; // what the big button does: start, continue, or a friend's challenge
$('btn-play').onclick = () => { click(); go(); };
$('btn-buildings').onclick = () => { click(); renderSelect(); show('select'); };
$('btn-howto').onclick = () => { click(); backTo = 'title'; show('howto'); };
$('btn-pause-howto').onclick = () => { click(); backTo = 'pause'; show('howto'); };
// ---------- world counter: everyone's saves, kept on a tiny server; the game never waits for it ----------
const WORLD = import.meta.env.VITE_WORLD || 'https://last-floor-down.proud-term-da0a.workers.dev/';
async function world(n) {
  try {
    const r = await fetch(n ? WORLD + '?n=' + n : WORLD, { method: n ? 'POST' : 'GET', keepalive: !!n, signal: AbortSignal.timeout(5000) });
    const saved = (await r.json()).saved;
    return r.ok && Number.isInteger(saved) ? saved : null;
  } catch { return null; }
}
function showWorld(el, total) {
  el.hidden = total == null;
  if (total == null) return;
  const b = el.querySelector('b'), from = Math.max(0, +(b.dataset.v || 0) || Math.round(total * 0.8)), t0 = performance.now();
  b.dataset.v = total;
  const tick = now => { const k = Math.min(1, (now - t0) / 1200); b.textContent = Math.round(from + (total - from) * (1 - (1 - k) ** 3)).toLocaleString('en-US'); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function renderTitle() {
  world().then(n => showWorld($('world'), n));
  const fresh = !save.unlocked && !Object.keys(save.best).length;
  const [b, s] = fromLevel(save.unlocked);
  if (!challengeGo) {
    $('btn-play').firstChild.textContent = fresh ? 'Start the shift' : 'Continue';
    $('play-sub').textContent = fresh ? '' : `${BUILDINGS[b].city} · Stage ${s + 1}`;
    go = () => openStory(b, s);
  }
  $('progress').innerHTML = BUILDINGS.map((B, bi) => {
    const pips = B.monsters.map((_, si) => {
      const l = levelOf(bi, si), best = save.best[l] ?? -1;
      return `<i class="${best >= 10 ? 'done' : l <= save.unlocked ? 'open' : ''}"></i>`;
    }).join('');
    return `<div class="${save.unlocked >= levelOf(bi, 0) ? '' : 'locked'}"><span>${B.city}</span><b>${pips}</b></div>`;
  }).join('');
}
// the floor counter in the corner keeps falling while you wait
let titleFloor = 50;
setInterval(() => { if (!$('screen-title').hidden) $('title-floor').textContent = String(titleFloor = titleFloor > 1 ? titleFloor - 1 : 50).padStart(2, '0'); }, 1300);
$('btn-settings').onclick = () => { click(); backTo = 'title'; show('settings'); };
$('opt-gore').checked = save.gore; $('opt-quality').value = save.quality; $('opt-vol').value = save.vol;
$('opt-gore').onchange = e => { save.gore = e.target.checked; store(); };
$('opt-quality').onchange = e => { save.quality = e.target.value; S.setQuality(save.quality); store(); };
$('opt-vol').oninput = e => { save.vol = +e.target.value; audio.setVol(save.vol); store(); };

function renderSelect() {
  $('buildings').innerHTML = '';
  BUILDINGS.forEach((b, bi) => {
    const open = save.unlocked >= levelOf(bi, 0);
    const card = document.createElement('div');
    card.className = 'bcard' + (open ? '' : ' locked');
    card.innerHTML = `<span class="diff">${b.diff} · ${b.city}</span><h3>${b.name}</h3><p>${open ? b.blurb : 'Finish every stage of the building before this one to open it.'}</p><div class="stages" style="--n:${b.monsters.length}"></div>`;
    for (let s = 0; s < b.monsters.length; s++) {
      const lvl = levelOf(bi, s), best = save.best[lvl];
      const btn = document.createElement('button');
      btn.innerHTML = `${s + 1}<span class="best">${best != null ? best + '/15' : lvl <= save.unlocked ? 'new' : '🔒'}</span>`;
      btn.disabled = lvl > save.unlocked;
      btn.onclick = () => { click(); openStory(bi, s); };
      card.querySelector('.stages').append(btn);
    }
    $('buildings').append(card);
  });
}

let pick = { b: 0, s: 0 };
function openStory(b, s, daily = 0) {
  pick = { b, s, daily };
  const B = BUILDINGS[b];
  $('story-place').textContent = `${B.city} · ${B.name} · Stage ${s + 1}`;
  const paras = s === 0 ? B.story : [STAGE_LINES[b][s - 1], B.story[B.story.length - 1]];
  $('story-text').innerHTML = paras.map(p => `<p>${p}</p>`).join('');
  if (daily) {
    $('story-place').textContent = 'Daily shift · ' + formatDay(daily) + ' · ' + B.city;
    $('story-text').innerHTML = '<p>One route for everyone today. Get all 15 people to the ground.</p><p>Wait for survivors to step inside. Press CLOSE before anything else gets in. The doors need a moment to shut.</p>';
  }
  show('story');
  if (!daily) audio.narrate(`story-${b}-${s}`);
}
$('btn-go').onclick = () => { click(); audio.hush(); startRun(pick.b, pick.s, pick.daily); };

// A shared day is pinned even after the daily rollover. All players get the same stops.
const today = () => Math.floor((Date.now() + 19800000) / 86400000);
const formatDay = day => new Date(day * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// daily shifts rotate through the first three buildings, so old daily links still match
const dailyStory = day => openStory(day % 3, 0, day);
$('btn-daily').onclick = () => { click(); dailyStory(today()); };
const params = new URLSearchParams(location.search);
let challengeGo = false;
const challenge = /^(\d)-(\d)-(1[0-5]|[0-9])$/.exec(params.get('r'));
if (challenge && BUILDINGS[challenge[1]] && challenge[2] < BUILDINGS[challenge[1]].monsters.length) {
  const [b, s, n] = challenge.slice(1).map(Number);
  const day = Number(params.get('day'));
  const daily = Number.isInteger(day) && day > 19000 && day <= today() && day % 3 === b && !s ? day : 0;
  const where = daily ? 'the ' + formatDay(daily) + ' daily shift' : BUILDINGS[b].city + ', stage ' + (s + 1);
  $('friend').hidden = false;
  $('friend').textContent = params.has('lost')
    ? `Your friend lost the lift with ${n} aboard on ${where}. Can you survive?`
    : `Your friend saved ${n} of 15 on ${where}. Your turn.`;
  if (daily || levelOf(b, s) <= save.unlocked) {
    challengeGo = true;
    $('btn-play').firstChild.textContent = 'Take the challenge'; $('play-sub').textContent = where;
    go = () => openStory(b, s, daily);
  }
}

// ---------- world state ----------
let actors = [];      // everything in the corridor this stop
let G = null;         // the current run
let doorOpen = 0;
let lightK = 1, lightTarget = 1, lightning = 0, liftLight = 1;
let shake = 0, flash = 0, danger = 0, scare = null;
let look = { x: 0, y: 0, tx: 0, ty: 0 };
let time = 0;

const SURV = { adult: ['surv-man', 'surv-saree', 'surv-guard', 'surv-techie'], child: ['surv-child'], elder: ['surv-elder'], doctor: ['surv-doctor'] };
const VOICE = { 'surv-man': 'm', 'surv-guard': 'm', 'surv-elder': 'm', 'surv-doctor': 'm', 'surv-saree': 'f', 'surv-techie': 'f', 'surv-child': 'c' };
function shout(a, thanks) {
  if (G.voiceT > time) return;
  const g = VOICE[a.sid] || 'm', n = thanks ? (g === 'f' || g === 'c' ? 'v-tf' : 'v-tm') : `v-${g}${1 + Math.floor(Math.random() * (g === 'c' ? 2 : 3))}`;
  G.voiceT = time + 1.4;
  const rate = g === 'c' && thanks ? 1.2 : a.sid === 'surv-elder' ? 0.88 : 0.95 + Math.random() * 0.1;
  audio.play(n, { vol: thanks ? 0.6 : 0.85, pos: thanks ? undefined : [a.pos.x, a.pos.z], rate });
  if (a.twin && !thanks) audio.play(n, { vol: 0.5, pos: [a.twin.pos.x, a.twin.pos.z], rate: rate * 0.94, delay: 0.4 }); // the same words, a moment late
}
function gift(a) {
  G.doctor++; updateHud();
  const f = ['f', 'c'].includes(VOICE[a.sid]);
  G.voiceT = time + 2.5;
  audio.play(f ? 'v-gift-f' : 'v-gift-m', { vol: 0.75, rate: VOICE[a.sid] === 'c' ? 1.15 : 1 });
  audio.play('ding', { rate: 1.45, vol: 0.5 });
  $('hud-hint').textContent = '"Thank you. Take this, it will keep you safe." +1 escape';
  $('hud-hint').style.opacity = 1;
  $('hud-guard').classList.remove('gain'); void $('hud-guard').offsetWidth; $('hud-guard').classList.add('gain');
  const cur = G; G.giftUntil = time + 3.5;
  setTimeout(() => { if (G === cur && !(time < G.giftUntil) && G.phase !== 'wait') $('hud-hint').style.opacity = 0; }, 3600);
}
const HEIGHT = { child: 1.25, elder: 1.62, crawler: 0.95, bloater: 1.85, vetal: 1.7, tall: 2.3 };
const BODY = { shambler: 2, runner: 2, lurker: 1, mimic: 1, stillone: 1, backwalker: 1, shade: 1, hollow: 1, double: 1, peri: 1, sarkata: 1, guest: 1, static: 1, tall: 1 }; // 2: dead from the start
// the quiet ones: each has one small wrong thing about it
const QUIET = { stillone: { frozen: true, tilt: 0.3 }, backwalker: { back: true }, shade: { black: true }, hollow: { hollow: true },
  peri: { feetBack: true }, sarkata: { headless: true }, guest: { float: true }, static: { stutter: true }, tall: {} };
const GAIT = { shambler: 0.9, runner: 2.6, bloater: 0.7, nurse: 1.1, crawler: 2.4, mimic: 1.3 };

function clearActors() { actors.forEach(a => a.dispose()); actors = []; }

async function startRun(b, s, daily = 0) {
  show('loading');
  try { await backgroundReady; await S.setBuilding(BUILDINGS[b].id); }
  catch { show('title'); $('friend').hidden = false; $('friend').textContent = 'The lift lost power. Reload to try again.'; return; }
  played();
  clearActors();
  const run = makeRun(b, s, daily);
  await Promise.race([prefetch(run.stops[0], run.building), new Promise(r => setTimeout(r, 6000))]); // the first floor loads behind the loading screen
  danger = flash = shake = lightning = doorOpen = 0;
  G = { run, b, s, daily, stop: -1, floor: 50, phase: 'ride', t: 0, saved: 0, lost: 0, doctor: 0, from: 50, to: run.stops[0].floor, rideLen: 0, dead: false };
  setRide(50, run.stops[0].floor);
  $('hud-stage').textContent = daily ? 'Daily · ' + BUILDINGS[b].city : `${BUILDINGS[b].city} · Stage ${s + 1}`;
  $('hud-hint').textContent = S.mobile ? 'Let them in. Tap CLOSE to go down.' : 'Let them in. Press CLOSE or Space to go down.';
  $('hud-hint').style.opacity = 0.85;
  updateHud();
  S.warmGhosts();
  menuMusic(false);
  show(null); $('hud').style.opacity = 1;
  $('fade').style.opacity = 0;
}

// while the lift rides, fetch everything the next stop will show
function prefetch(st, building = G.run.building) {
  if (!st) return Promise.resolve();
  const w = [S.warmCorridor(st.floor)];
  if (st.monsters[0]) w.push(S.loadScare(scareOf(st.monsters[0])).catch(() => {}));
  for (const sv of st.survivors) for (const sid of SURV[sv.kind] || SURV.adult) w.push(S.warm(sid.slice(5)));
  for (const m of st.monsters) {
    if (m.type === 'lurker') building.lurk.forEach(k => w.push(S.warm(k, { reveal: true })));
    else if (BODY[m.type]) w.push(S.warm(m.type, { dead: BODY[m.type] === 2, reveal: BODY[m.type] === 1 }));
    else ['mon-' + m.type, 'mon-' + m.type + '2', 'mon-' + m.type + '3'].filter(S.has).forEach(id => w.push(S.preload(id).catch(() => {})));
  }
  return Promise.all(w);
}

function setRide(from, to) {
  prefetch(G.run.stops[G.stop + 1]);
  G.phase = 'ride'; G.t = 0; G.from = from; G.to = to;
  G.rideLen = Math.min(5, Math.max(2.4, (from - to) * 0.32)) * G.run.building.rideSec;
  $('btn-close').disabled = true;
}

function updateHud() {
  $('hud-saved').textContent = `${G.saved} / ${TOTAL_SURVIVORS}`;
  $('hud-guard').textContent = G.doctor ? `${G.doctor} escape${G.doctor === 1 ? '' : 's'} left` : '';
}
function showFloor(f, moving) { $('hud-floor').textContent = String(f).padStart(2, '0'); $('hud-floor').classList.toggle('moving', moving); }

// ---------- a stop ----------
async function arrive() {
  G.stop++;
  const st = G.run.stops[G.stop];
  G.floor = st.floor; G.st = st;
  showFloor(st.floor, false);
  G.phase = 'wait';
  const current = G;
  const pending = setTimeout(() => {
    if (G === current && G.phase === 'wait') {
      $('hud-hint').textContent = 'Waiting for the lift…';
      $('hud-hint').style.opacity = 1;
    }
  }, 1200);
  await S.setCorridor(st.floor);
  if (G !== current) return;
  clearActors();
  const r = rng(st.floor * 131 + G.b * 7 + G.s);
  for (const sv of st.survivors) {
    const list = SURV[sv.kind] || SURV.adult;
    const sid = list[Math.floor(r() * list.length)];
    const a = S.person(sid.slice(5), { height: (HEIGHT[sv.kind] || 1.72) * (0.96 + r() * 0.08), kind: sv.kind }); a.sid = sid;
    a.type = 'survivor'; a.kind = sv.kind; a.speed = SPEED[sv.kind] * (0.92 + r() * 0.16);
    a.stride = { adult: 2.3, child: 1.9, elder: 1.1, doctor: 2.3 }[sv.kind] * (0.9 + r() * 0.2);
    a.delay = sv.delay; a.state = 'wait';
    a.pos.set(sv.x * 0.6, 0, Math.max(sv.z, FAR_Z));
    actors.push(a);
  }
  for (const m of st.monsters) {
    if (m.type === 'lurker') { // looks like one of them until it is close
      const k = G.run.building.lurk;
      m.rev = k[Math.floor(r() * k.length)];
    }
    const h = (HEIGHT[m.rev] || HEIGHT[m.type] || 1.72) * (0.95 + r() * 0.1);
    // people-shaped monsters are real 3D bodies; ghosts and the swollen and crawling things stay photos
    const twin = m.type === 'double' && actors.filter(a => a.type === 'survivor').sort((a, b) => (b.delay - b.pos.z / b.speed) - (a.delay - a.pos.z / a.speed))[0];
    const a = m.type === 'collector' ? S.collector() : twin ? S.person(twin.role, { height: twin.height, avatar: twin.id, reveal: true })
      : BODY[m.type] ? S.person(m.type === 'lurker' ? m.rev : m.type, { height: h, dead: BODY[m.type] === 2, reveal: BODY[m.type] === 1, ...QUIET[m.type] })
      : S.sprite(pickLook(m.type, r), { height: h, ghost: m.type === 'chudail' || m.type === 'nurse' ? 1 : 0 });
    a.type = m.type; a.rate = 0.8 + r() * 0.45;
    a.stride = { shambler: 1.0, runner: 2.6, bloater: 0.9, lurker: 1.6, mimic: 1.5, crawler: 1.1 }[m.type];
    setupMonster(a, m, r);
    if (twin) { a.orig = twin; twin.twin = a; a.pos.set(twin.pos.x + 0.3, 0, twin.pos.z - 1.3); a.delay = G.run.building.twinGap; }
    actors.push(a);
  }
  // Do not start a lethal countdown while the player is still downloading an actor.
  await Promise.all(actors.map(a => a.ready));
  if (G !== current) return;
  clearTimeout(pending);
  if (G.stop === 0) $('hud-hint').textContent = S.mobile ? 'Wait for survivors. Tap CLOSE before it gets in.' : 'Wait for survivors. Press CLOSE or Space before it gets in.';
  else $('hud-hint').style.opacity = 0;
  if (st.monsters[0]) S.loadScare(scareOf(st.monsters[0])).catch(() => {});
  lightTarget = st.dark ? 0.22 : 1;
  G.ghostly = st.monsters.some(m => ['chudail', 'nurse', 'stillone'].includes(m.type));
  G.phase = 'opening'; G.t = 0; G.blinkT = 1.2; G.bangT = 0;
  $('btn-close').disabled = false;
  audio.play('ding', { vol: 0.8 });
  audio.play('door', { vol: 0.7, delay: 0.25 });
  audio.loop('motor', 0);
  if (G.run.building.id !== 'kolkata') audio.loop('rain', 0.35);
}

// a few looks per kind of monster, so a group does not look like copies
function pickLook(type, r) {
  const ids = ['mon-' + type, 'mon-' + type + '2', 'mon-' + type + '3'].filter(S.has);
  return ids.length ? ids[Math.floor(r() * ids.length)] : 'mon-' + type;
}
const SCARE = { stillone: 'chudail', hollow: 'chudail', shade: 'vetal', backwalker: 'mimic', double: 'mimic', peri: 'chudail', tall: 'vetal' };
const scareOf = m => SCARE[m.type] || (m.type !== 'lurker' ? m.type : ['saree', 'child', 'techie'].includes(m.rev) ? 'chudail' : 'mimic');
const BASE = { collector: 1.7, lurker: 2.6, shambler: 1.25, runner: 5.2, bloater: 0.95, chudail: 1.7, nurse: 2.3, crawler: 3.2, vetal: 0, mimic: 3, stillone: 1.6, backwalker: 1.15, shade: 1.0, hollow: 1.35, double: 0, peri: 1.5, sarkata: 1.2, guest: 0.9, static: 1.6, tall: 1.0 };
function setupMonster(a, m, r) {
  a.m = m; a.state = 'stalk'; a.v = BASE[m.type] * m.speed; a.lunge = [0, 1]; a.pause = 0;
  if (m.type === 'bloater') a.lunge = [6, 4];
  if (m.type === 'mimic') a.lunge = [2.6, 7];
  if (m.type === 'crawler') a.lunge = [2.2, 5];
  if (m.type === 'lurker') { const [d, wait] = G.run.building.reveal; a.lunge = [d, 6.5]; a.pause = wait; a.noShadow = true; } // the one tell: no shadow
  if (m.type === 'backwalker') { a.lunge = [3.2, 6]; a.pause = 0.9; }
  if (m.type === 'shade') a.noShadow = true; // a shadow has no shadow
  if (m.type === 'peri') a.lunge = [2.6, 6.5];
  if (m.type === 'sarkata') a.lunge = [2.4, 5.5];
  const x = m.type === 'stillone' ? (r() < 0.5 ? -1 : 1) * (0.8 + r() * 0.3) : m.x != null ? m.x * 0.5 : (r() - 0.5) * 1.2;
  a.startZ = m.type === 'stillone' ? -11 - r() * 5 : FAR_Z; a.x0 = x; a.lastZ = a.startZ; // the still one is already standing there
  a.pos.set(x, 0, a.startZ);
  a.hold = true;
  if (m.type === 'vetal') { a.pos.set(0, 0, -2.9); a.ceiling = true; a.state = 'hang'; a.gait = 0; }
  if (m.type === 'crawler') a.ceiling = true;
}

// where a stalker should be at time t, so it reaches the door exactly at m.arrive
function zAt(a, t) {
  const left = a.m.arrive - t, [ld, lv] = a.lunge, lt = ld / lv;
  let z;
  if (left <= 0) z = DOOR_Z;
  else if (left <= lt) z = DOOR_Z - left * lv;
  else if (left <= lt + a.pause) z = DOOR_Z - ld; // stops, turns, then rushes
  else z = DOOR_Z - ld - (left - lt - a.pause) * a.v;
  return Math.max(z, a.startZ);
}

function closeDoors() {
  if (!G || (G.phase !== 'open' && G.phase !== 'opening')) return;
  G.phase = 'closing';
  $('btn-close').disabled = true;
  audio.play('door', { vol: 0.8, rate: 1.15 });
  if (!(time < G.giftUntil)) $('hud-hint').style.opacity = 0; // let a thank-you finish
}

function depart() {
  for (const a of actors) if (a.type === 'survivor' && !a.inside) {
    G.lost++;
    audio.play(Math.random() < 0.5 ? 'scream' : 'hurt', { vol: 0.5, pos: [a.pos.x, a.pos.z], delay: 0.6 + Math.random() });
  }
  clearActors();
  audio.loop('rain', 0.08);
  const next = G.run.stops[G.stop + 1];
  if (next) setRide(G.floor, next.floor);
  else { setRide(G.floor, 1); G.final = true; }
}

function caught(a) {
  if (G.doctor > 0) { // an escape: it is thrown back out of the lift
    G.doctor--; updateHud();
    // Push back the whole pack so another body cannot consume the save in the same frame.
    for (const enemy of actors) if (enemy.type !== 'survivor') {
      enemy.m.arrive = Math.max(enemy.m.arrive, G.t + 1.6);
      enemy.startZ = Math.min(enemy.startZ, -3.5);
      enemy.pos.z = Math.min(enemy.pos.z, -3.5);
    }
    G.protectedUntil = time + 1.5;
    a.gone = true; a.visible = false; // thrown out for good, it does not come back
    audio.play('hit1', { vol: 1 }); audio.play('growl2', { vol: 0.8, pos: [0, -1] });
    flash = 0.35; shake = 0.4;
    return;
  }
  G.phase = 'dead'; G.t = 0; G.dead = true;
  a.state = 'kill';
  S.loadScare(scareOf(a.m || { type: a.type })).catch(() => {}); scare = { t: 0, gore: save.gore, collector: a.type === 'collector' }; $('hud').style.opacity = 0;
  audio.play('scream', { vol: 1 }); audio.play('sting1', { vol: 1 }); audio.play(save.gore ? 'splat' : 'hit1', { vol: 1, delay: 0.35 });
  flash = save.gore ? 1 : 0.5; shake = 1;
}

function endRun() {
  $('res-world').hidden = true;
  G.worldP?.then(n => showWorld($('res-world'), n));
  const { b, s, saved } = G;
  const lvl = levelOf(b, s);
  const win = !G.dead && saved >= 10;
  save.dailyBest ||= {};
  if (G.daily && !G.dead) save.dailyBest[G.daily] = Math.max(save.dailyBest[G.daily] ?? 0, saved);
  if (!G.daily && !G.dead) save.best[lvl] = Math.max(save.best[lvl] ?? 0, saved);
  let unlock = '';
  if (!G.daily && win && save.unlocked === lvl && lvl < LAST) {
    save.unlocked = lvl + 1;
    unlock = s === BUILDINGS[b].monsters.length - 1 ? `${BUILDINGS[b + 1].name} is now open.` : `Stage ${s + 2} is now open.`;
  }
  if (!G.daily && win && lvl === LAST) { unlock = 'The last lift is down. Your shift is over. For tonight.'; audio.narrate('story-end'); }
  store();
  const B = BUILDINGS[b];
  $('btn-link').textContent = navigator.share ? 'Challenge a friend' : 'Copy challenge';
  $('res-record').textContent = G.daily ? 'Daily best · ' + (save.dailyBest[G.daily] ?? 0) + ' / 15' : save.best[lvl] != null ? 'Stage best · ' + save.best[lvl] + ' / 15' : '';
  $('res-kicker').textContent = G.daily ? 'Daily · ' + formatDay(G.daily) + ' · ' + B.city : `${B.city} · Stage ${s + 1}`;
  $('res-title').textContent = G.dead ? 'It got in.' : `${saved} of 15 made it down`;
  $('res-text').textContent = G.dead
    ? `The doors were still open on floor ${G.floor}. You had ${saved} aboard.`
    : saved === 15 ? 'Every single one. The building is quiet now.'
    : G.daily ? 'Try the same route again. The next one opens at midnight in India.'
    : win ? `${G.lost} never made it to the lift. You did what you could.`
    : `You need at least 10 to open the next stage. Ride it again.`;
  $('res-unlock').textContent = unlock;
  $('btn-next').hidden = !!G.daily || !(lvl < save.unlocked && lvl < LAST);
  G.shareText = G.dead
    ? `The lift at ${B.name} did not make it to the ground. It found me with ${saved} aboard. Last Floor Down`
    : `I brought ${saved} of 15 people down from ${B.name} in Last Floor Down. Can you beat that?`;
  G.shareUrl = `${location.origin}/?r=${b}-${s}-${saved}` + (G.daily ? `&day=${G.daily}` : '') + (G.dead ? '&lost=1' : '');
  audio.stopLoops(); menuMusic(true);
  show('result');
}
$('btn-retry').onclick = () => { click(); startRun(G.b, G.s, G.daily); };
$('btn-next').onclick = () => { click(); const more = G.s + 1 < BUILDINGS[G.b].monsters.length; openStory(G.b + !more, more ? G.s + 1 : 0); };
$('btn-menu').onclick = () => { click(); renderSelect(); show('select'); };
$('btn-share').onclick = () => open(`https://x.com/intent/post?text=${encodeURIComponent(G.shareText)}&url=${encodeURIComponent(G.shareUrl)}`, '_blank', 'noopener');

$('btn-link').onclick = async () => {
  const { shareText: text, shareUrl: url } = G;
  try {
    if (navigator.share) return await navigator.share({ title: 'Last Floor Down', text, url });
    await navigator.clipboard.writeText(url);
    $('btn-link').textContent = 'Link copied';
  } catch (e) {
    if (e.name !== 'AbortError') prompt('Copy this challenge link', url);
  }
};

let paused = false;
function pause() {
  if (!G || paused || $('hud').hidden || ['dead', 'done', 'over'].includes(G.phase)) return;
  paused = true;
  audio.setVol(0);
  show('pause');
}
function resume() {
  paused = false;
  audio.setVol(save.vol);
  show(null);
}
$('btn-pause').onclick = pause;
$('btn-resume').onclick = resume;
$('btn-leave').onclick = () => {
  resume();
  clearActors(); G = null; danger = shake = lightning = flash = 0;
  audio.stopLoops(); menuMusic(true); show('title');
};
addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('keydown', e => {
  if (e.code === 'Escape' && !e.repeat) paused ? resume() : pause();
});
// ---------- input ----------
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { look.tx = (e.clientX / innerWidth - 0.5); look.ty = -(e.clientY / innerHeight - 0.5); } });
$('btn-close').addEventListener('pointerdown', e => { e.preventDefault(); closeDoors(); });
addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'Enter') { if (G && !$('hud').hidden && e.target !== $('btn-pause')) { e.preventDefault(); if (!e.repeat) closeDoors(); } } });

// ---------- per frame ----------
function tickRun(dt) {
  G.t += dt;
  const B = G.run.building;
  if (G.phase === 'wait') return;
  if (G.phase === 'ride') {
    const k = Math.min(1, G.t / G.rideLen);
    showFloor(Math.round(G.from - (G.from - G.to) * k), true);
    shake = Math.max(shake, 0.05);
    liftLight = Math.random() < 0.015 ? 0.45 : 1;
    audio.loop('motor', 0.35, 0.9); audio.loop('hum', 0.25);
    doorOpen = 0;
    if (k >= 1) {
      if (G.final) { G.phase = 'over'; G.t = 0; audio.play('ding'); if (G.saved > 0) G.worldP = world(G.saved); return; } // sent once, the moment the shift is over
      const run = G;
      arrive().catch(() => {
        if (G !== run) return;
        $('btn-leave').click();
        $('friend').hidden = false;
        $('friend').textContent = 'A floor could not load. Reload to reconnect.';
      });
    }
    return;
  }
  liftLight = 1;
  if (G.phase === 'over') { if (G.t > 1.2) $('fade').style.opacity = 1; if (G.t > 2.2) { G.phase = 'done'; endRun(); } return; }
  if (G.phase === 'dead') { scare.t += dt; if (G.t > 1.3) $('fade').style.opacity = 1; if (G.t > 2.6) { G.phase = 'done'; scare = null; endRun(); } return; }
  if (G.phase === 'opening') { doorOpen = Math.min(1, doorOpen + dt / 1.1); if (doorOpen >= 1) G.phase = 'open'; }
  if (G.phase === 'closing') {
    doorOpen = Math.max(0, doorOpen - dt / (B.doorTime * 0.9));
    if (doorOpen <= 0) { audio.play('hit2', { vol: 0.6 }); G.phase = 'shut'; G.t = 0; }
  }
  if (G.phase === 'shut' && G.t > 0.9) depart();

  // lights: flicker, ghost blackouts, lightning outside
  const t = G.t;
  if (G.ghostly && (G.phase === 'open' || G.phase === 'opening')) {
    G.blinkT -= dt;
    if (G.blinkT <= 0) { G.blackout = 0.22 + Math.random() * 0.25; G.blinkT = 1.1 + Math.random() * 1.2; audio.play('fcreak', { vol: 0.25, rate: 1.6 }); }
  }
  if (G.blackout > 0) G.blackout -= dt;
  const dark = G.blackout > 0;
  lightK = dark ? 0.03 : lightTarget * (Math.random() < 0.03 ? 0.45 : 1);
  if (B.id !== 'kolkata' && doorOpen > 0.5 && Math.random() < dt * 0.1) { lightning = 1; audio.play('thunder', { vol: 0.6, delay: 0.4 + Math.random() }); }

  let nearest = 99;
  for (const a of actors) {
    if (a.type === 'survivor') tickSurvivor(a, dt, t);
    else if (!a.gone) { tickMonster(a, dt, t, dark); if (a.visible) nearest = Math.min(nearest, -a.pos.z); }
  }
  danger += ((Math.max(0, 1 - (nearest - 1) / 9)) - danger) * Math.min(1, dt * 3);
  audio.loop('breath', danger > 0.55 ? (danger - 0.5) * 1.2 : 0);
  if (G.phase === 'shut') danger *= 0.9;
}

// walk toward (x, z); true when there
function walk(a, x, z, speed, dt) {
  const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz), s = speed * dt;
  if (d <= s) { a.pos.x = x; a.pos.z = z; return true; }
  a.pos.x += dx / d * s; a.pos.z += dz / d * s; return false;
}

function tickSurvivor(a, dt, t) {
  if (a.inside) { a.enter = Math.min(1, a.enter + dt * 1.6); a.gait = 1.6; return; }
  if (a.state === 'wait') {
    a.hold = true; a.gait = 0;
    if (t > a.delay) {
      a.state = 'run'; a.hold = false; a.rate = a.speed / 3; a.gait = a.speed * 0.75;
      if (Math.random() < 0.6) shout(a); else audio.play('hurt', { vol: 0.35, rate: 0.8 + Math.random() * 0.3, pos: [a.pos.x, a.pos.z] });
    }
    return;
  }
  if (a.state === 'run') {
    a.stepT = (a.stepT || 0) - dt;
    if (a.stepT <= 0) { a.stepT = 0.33; audio.play('step', { vol: 0.35, rate: 0.9 + Math.random() * 0.25, pos: [a.pos.x, a.pos.z] }); }
    if (walk(a, 0, DOOR_Z, a.speed, dt)) {
      if (doorOpen > 0.38) {
        a.inside = true; G.saved++; updateHud();
        if (G.saved % 5 === 0 && G.saved < TOTAL_SURVIVORS) gift(a); // the 5th and 10th: 2 escapes at most
        else if (Math.random() < 0.35) shout(a, true);
      } else { a.state = 'stuck'; a.hold = true; a.gait = 0; }
    }
    return;
  }
  if (a.state === 'stuck' && doorOpen > 0.38 && G.phase !== 'closing') a.state = 'run';
}

function tickMonster(a, dt, t, dark) {
  const type = a.type, p = a.pos;
  if (type === 'collector') {
    const left = a.m.arrive - t;
    // It advances only on the three tolls, then glides through the threshold.
    const beat = left > 3.3 ? 0 : left > 2.3 ? 1 : left > 1.25 ? 2 : 3;
    if (beat !== a.beat) {
      a.beat = beat;
      audio.play(beat ? 'ding' : 'thunder', { rate: 0.55 + beat * 0.17, vol: 0.65 });
      lightning = 0.05;
    }
    p.z = Math.max(a.startZ, DOOR_Z - [12, 7, 4, Math.max(0, left * 1.8)][beat]);
    // The eye peeks past the right jamb before the last toll.
    p.x = Math.min(1.98, Math.max(0, left) * 0.83) + 0.045 * Math.sin(time * 1.2);
    a.alpha = [0.5, 0.78, 0.96, 1][beat];
    p.y = 0.09 + Math.sin(time * 2) * 0.065;
    a.sway = 0.035 * Math.sin(time * 1.6);
  } else if (QUIET[type] || type === 'double') tickQuiet(a, dt, t, dark);
  else if (type === 'vetal') {
    const left = a.m.arrive - t;
    a.sway = Math.sin(time * 0.7) * 0.25;
    if (a.state === 'hang') {
      if (left < 1.6 && !a.warned) { a.warned = true; audio.play('fcreak', { vol: 0.9, pos: [0, -2.9] }); audio.play('growl1', { vol: 0.5, pos: [0, -2.9], rate: 0.7 }); }
      if (left < 0.55) { a.state = 'drop'; a.ceiling = false; a.sway = 0; p.z = -2.6; a.gait = 2.5; audio.play('screech', { vol: 0.9, pos: [0, -2.5] }); }
    } else p.z = Math.min(DOOR_Z, -2.6 + (0.55 - Math.max(0, left)) * 4.1);
  } else if (type === 'chudail' || type === 'nurse') {
    // they only move in the dark: you see them jump closer after a blackout
    const z = zAt(a, t);
    if (type === 'nurse' && z > -2.2) G.blackout = Math.max(G.blackout || 0, Math.random() < 0.3 ? 0.12 : 0);
    if (z > -2.2 || dark || (type === 'chudail' && Math.random() < 0.002)) p.z = z;
    a.visible = type === 'nurse' || !dark;
    a.hold = !dark && z < -2.2; a.gait = type === 'nurse' ? GAIT.nurse : 0;
    if (type === 'chudail') { p.y = 0.1 + Math.sin(time * 1.4) * 0.05; if (!a.hum) { a.hum = 1; audio.play('ghost1', { vol: 0.7, pos: [p.x, p.z], rate: 0.8 }); } }
  } else {
    p.z = zAt(a, t);
    if (p.z > a.startZ + 0.05) {
      if (!a.moving) {
        a.moving = true; a.hold = false; a.gait = GAIT[type];
        if (type === 'lurker') { const g = VOICE['surv-' + a.m.rev]; audio.play(`v-${g}${g === 'c' ? 1 : 2}`, { vol: 0.8, pos: [p.x, p.z], rate: 0.8 }); } // the voice is a little wrong
        const snd = { shambler: 'moan', runner: 'screech', bloater: 'growl1', crawler: 'screech', mimic: 'v-mimic', lurker: 'step' }[type];
        audio.play(snd, { vol: type === 'runner' ? 0.9 : 0.7, pos: [p.x, p.z], rate: type === 'crawler' ? 1.4 : type === 'mimic' ? 0.92 : 0.85 + Math.random() * 0.3 });
      }
    }
    if (type === 'shambler' && Math.random() < dt * 0.25) audio.play('moan', { vol: 0.4, pos: [p.x, p.z], rate: 0.7 + Math.random() * 0.4 });
    if (type === 'crawler' && a.ceiling && p.z > -2.4) { a.ceiling = false; audio.play('splat', { vol: 0.8, pos: [p.x, p.z] }); a.gait = 3; }
    if (type === 'lurker') {
      const left = a.m.arrive - t, still = left > a.lunge[0] / a.lunge[1];
      a.gait = !a.revealed ? 2 : still ? 0 : 3.2;
      a.twitch = a.revealed ? 1 : 0.06; // a small stiffness before
      if (a.revealed) a.glow = Math.max(0.1, a.glow - dt * 1.2);
      if (!a.revealed && left < a.lunge[0] / a.lunge[1] + a.pause) {
        a.revealed = true; a.swap('rev-' + a.m.rev); a.glow = 0.8; shake = Math.max(shake, 0.35);
        G.blackout = Math.max(G.blackout || 0, 0.12); lightning = Math.max(lightning, 0.3);
        audio.play('sting2', { vol: 0.9 }); audio.play('v-mimic', { vol: 0.9, pos: [p.x, p.z], rate: 0.55 }); audio.play('screech', { vol: 0.8, pos: [p.x, p.z], rate: 0.8, delay: 0.25 });
      }
    }
    if (type === 'mimic') {
      a.twitch = p.z > -6 ? Math.min(1, (p.z + 6) / 2) : 0;
      if (p.z > -2.8 && !a.revealed) { a.revealed = true; a.glow = 1; a.gait = 3; audio.play('screech', { vol: 1, pos: [p.x, p.z], rate: 1.2 }); }
    }
    if (type === 'bloater' && p.z > DOOR_Z - 6 && !a.lunged) { a.lunged = true; a.gait = 1.4; audio.play('growl2', { vol: 1, pos: [p.x, p.z], rate: 0.7 }); }
    p.x += (0 - p.x) * Math.min(1, dt * (p.z > -4 ? 2 : 0.15));
  }

  atDoor(a, t, dt);
}

function tickQuiet(a, dt, t, dark) {
  const type = a.type, p = a.pos;
  if (type === 'stillone') { // never seen moving: it only comes closer in the dark
    const z = zAt(a, t);
    if (z > -2.6 && Math.random() < dt * 4) G.blackout = Math.max(G.blackout || 0, 0.14); // the last steps too
    if (dark) p.z = z;
    a.visible = !dark; a.hold = true;
    if (!dark && p.z - a.lastZ > 0.4) { a.lastZ = p.z; audio.play('fcreak', { vol: 0.25, rate: 0.7, pos: [p.x, p.z] }); }
    if (p.z > -2.2) a.revealed = true;
  } else if (type === 'backwalker') { // walks to you backwards, then the head turns round
    const left = a.m.arrive - t, lt = a.lunge[0] / a.lunge[1];
    p.z = zAt(a, t);
    a.hold = left > lt && left <= lt + a.pause;
    if (!a.revealed && left < lt + a.pause) {
      a.revealed = true;
      audio.play('squish', { vol: 0.6, rate: 0.6, pos: [p.x, p.z] }); audio.play('creak', { vol: 0.7, rate: 1.6, pos: [p.x, p.z], delay: 0.15 });
    }
    if (a.revealed && left > lt) a.turn = Math.min(1, a.turn + dt * 2.2);
    if (left <= lt && a.back) { a.back = false; a.turn = 0; a.twitch = 0.5; audio.play('screech', { vol: 0.9, pos: [p.x, p.z], rate: 0.75 }); }
  } else if (type === 'shade') { // a figure with no face that is not always there
    p.z = zAt(a, t); a.hold = p.z <= a.startZ + 0.05;
    a.fl = (a.fl || 0) - dt;
    if (a.fl < -0.4 && Math.random() < dt * 2.5) a.fl = 0.05 + Math.random() * 0.12;
    a.visible = a.fl <= 0;
    if (!a.hum && !a.hold) { a.hum = 1; audio.play('ghosthum', { vol: 0.5, pos: [p.x, p.z], rate: 0.6 }); }
  } else if (type === 'hollow') { // nobody there, only a shadow and wet steps
    p.z = zAt(a, t); a.hold = p.z <= a.startZ + 0.05;
    if (!a.hold) {
      a.stepT = (a.stepT || 0) - dt;
      if (a.stepT <= 0) { a.stepT = 0.55; audio.play('step', { vol: 0.5, rate: 0.7 + Math.random() * 0.1, pos: [p.x, p.z] }); }
    }
    if (!a.breath && p.z > -7) { a.breath = 1; audio.play('breath', { vol: 0.6, pos: [p.x, p.z] }); }
    if (!a.revealed && p.z > -2.4) { a.revealed = true; a.flashT = 0.16; lightning = Math.max(lightning, 0.25); audio.play('sting2', { vol: 0.7 }); }
  } else if (type === 'peri' || type === 'sarkata' || type === 'tall') {
    p.z = zAt(a, t); a.hold = p.z <= a.startZ + 0.05;
    if (!a.hold) {
      a.stepT = (a.stepT || 0) - dt;
      if (a.stepT <= 0) {
        a.stepT = type === 'peri' ? 0.42 : type === 'tall' ? 0.95 : 1.3;
        if (type === 'peri') audio.play('ding', { vol: 0.1, rate: 2.6 + Math.random() * 0.3, pos: [p.x, p.z] }); // anklet bells
        else if (type === 'tall') audio.play('step', { vol: 0.6, rate: 0.55, pos: [p.x, p.z] });
        else audio.play('squish', { vol: 0.35, rate: 0.45, pos: [p.x, p.z] }); // breathing through no throat
      }
    }
    if (type === 'tall' && !a.warned && p.z > -4.5) { a.warned = true; audio.play('growl1', { vol: 0.6, rate: 0.45, pos: [p.x, p.z] }); }
    if (!a.revealed && p.z > (type === 'tall' ? -2.8 : -2.6)) {
      a.revealed = true; a.twitch = 0.3;
      audio.play(type === 'peri' ? 'cackle' : 'growl2', { vol: 0.8, rate: type === 'peri' ? 1 : 0.6, pos: [p.x, p.z] });
    }
  } else if (type === 'guest') { // drifts in a hand above the floor and makes no sound at all
    p.z = zAt(a, t); a.hold = p.z <= a.startZ + 0.05;
    if (!a.revealed && p.z > -2.5) { a.revealed = true; audio.play('sting2', { vol: 0.6 }); audio.play('ghost2', { vol: 0.5, pos: [p.x, p.z], rate: 0.8 }); }
  } else if (type === 'static') { // jumps forward in small skips, like a tape that sticks
    a.hopT = (a.hopT || 0) - dt;
    if (a.hopT <= 0) { a.hopT = p.z > -5 ? 0.12 : 0.22; p.z = zAt(a, t); }
    a.hold = p.z <= a.startZ + 0.05;
    a.buzzT = (a.buzzT || 0) - dt;
    if (!a.hold && a.buzzT <= 0) { a.buzzT = 1.6 + Math.random(); audio.play('static', { vol: 0.45, pos: [p.x, p.z], rate: 0.9 + Math.random() * 0.2 }); }
    if (!a.revealed && p.z > -3) { a.revealed = true; a.twitch = 0.6; }
  } else if (type === 'double') { // a second one of someone you just let in
    const o = a.orig;
    if (a.state === 'stalk') { a.hold = true; if (o.state === 'run' || o.inside) a.state = 'follow'; }
    else {
      a.delay -= dt;
      if (a.delay <= 0) { a.hold = false; walk(a, 0, DOOR_Z, o.speed, dt); }
    }
    if (!a.revealed && p.z > -2.8) { a.revealed = true; a.twitch = 0.4; audio.play('v-mimic', { vol: 0.7, pos: [p.x, p.z], rate: 0.6 }); }
  }
  if (type !== 'double' && (type !== 'stillone' || dark)) p.x += (0 - p.x) * Math.min(1, dt * (p.z > -4 ? 2 : 0.15));
}

function atDoor(a, t, dt) {
  const type = a.type, p = a.pos;
  if (p.z >= DOOR_Z - 0.02 && a.state !== 'bang') {
    if (doorOpen > 0.3 && G.phase !== 'dead') {
      if (type === 'bloater' && G.phase === 'closing' && !a.rammed) { // forces the doors back open a little
        a.rammed = true; doorOpen = Math.min(1, doorOpen + 0.25); shake = 0.6; audio.play('hit1', { vol: 1 });
        a.m.arrive = t + 0.9; a.startZ = -1.6; p.z = -1.6; return;
      }
      if (!(time < G.protectedUntil)) caught(a);
    } else { a.state = 'bang'; a.hold = true; }
  }
  if (a.state === 'bang') {
    G.bangT -= dt;
    if (G.bangT <= 0) { G.bangT = 0.45 + Math.random() * 0.4; audio.play('bang', { vol: 0.7, rate: 0.9 + Math.random() * 0.3 }); shake = Math.max(shake, 0.25); }
  }
}

// ---------- title backdrop ----------
let title = null;
let backgroundReady;
async function boot() {
  manager.onProgress = (u, l, t) => { $('load-bar').style.width = (l / t * 100) + '%'; };
  await S.init();
  show('title');
  if (params.get('daily') === '1' && !challenge) dailyStory(today());
  $('fade').style.opacity = 0;
  backgroundReady = prepareLobby();
  await backgroundReady;
}
async function prepareLobby() {
  await S.setBuilding('mumbai');
  await S.setCorridor(37);
  title = S.person('shambler', { height: 1.75, dead: true });
  title.pos.set(0.15, 0, -19); title.hold = true;
  title.ready.catch(() => {});
  doorOpen = 1;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (paused || !$('screen-title').hidden || (import.meta.env.DEV && window.__hold)) return;
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  step(dt); draw(dt);
}
function draw(dt) {
  S.render(dt, { door: doorOpen, light: lightK, lightning, liftLight, look, shake, danger, flash, scare });
}
// test hook: run the game forward
if (import.meta.env.DEV) window.__lfd = { audio, get G() { return G; }, get actors() { return actors; }, startRun, closeDoors, S, look, step(sec) { for (let i = 0; i < sec * 30; i++) { step(1 / 30); S.render(1 / 30, { door: doorOpen, light: lightK, lightning, liftLight, look, shake, danger, flash, scare }); } }, render() { draw(0); } };
function step(dt) {
  time += dt;
  if (G && G.phase !== 'done') tickRun(dt);
  else { lightK = Math.random() < 0.02 ? 0.35 : 1; doorOpen = 1; liftLight = 1; if (title) title.visible = true; }
  if (G && title) { title.dispose(); title = null; }
  lightning *= Math.pow(0.02, dt);
  look.x += (look.tx - look.x) * Math.min(1, dt * 3); look.y += (look.ty - look.y) * Math.min(1, dt * 3);
  if (S.mobile) { look.tx = Math.sin(time * 0.23) * 0.25; look.ty = Math.sin(time * 0.17) * 0.15; }
  shake *= Math.pow(0.02, dt);
  flash *= Math.pow(0.05, dt);
}

requestAnimationFrame(frame);
boot().catch(() => { document.querySelector("#screen-loading p").textContent = "The building did not load. Reload the page."; });
