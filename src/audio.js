// Sound: one WebAudio graph. Loops for the motor, rain and drone,
// one-shots placed in 3D so a monster down the corridor sounds far away.
const NAMES = ['bang', 'breath', 'cackle', 'creak', 'ding', 'door', 'drone', 'fcreak', 'ghost1', 'ghost2', 'ghosthum', 'growl1', 'growl2',
  'hit1', 'hit2', 'hum', 'hurt', 'moan', 'motor', 'music', 'rain', 'scream', 'screech', 'splat', 'squish', 'step', 'sting1', 'sting2', 'thunder',
  'v-m1', 'v-m2', 'v-m3', 'v-f1', 'v-f2', 'v-f3', 'v-c1', 'v-c2', 'v-tm', 'v-tf', 'v-mimic', 'v-gift-m', 'v-gift-f', 'static'];

let ctx, master, mix, room, buf = {}, loops = {}, want = {}, story, keep, narrationId = 0;
const targets = new WeakMap();
function smooth(param, value, time) {
  if ((targets.get(param) ?? param.value) === value) return;
  targets.set(param, value);
  param.setTargetAtTime(value, ctx.currentTime, time);
}

export const audio = {
  vol: 0.8,
  async init() {
    if (ctx) return ctx.state === 'running' || ctx.resume();
    // iPhone: play through the silent switch like a video does
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    else { keep = new Audio(silence()); keep.loop = true; keep.play().catch(() => {}); }
    ctx = new AudioContext();
    ctx.resume();
    master = ctx.createGain(); master.gain.value = this.vol;
    // Shared room and peak control before the volume fader.
    mix = ctx.createGain(); mix.gain.value = 0.6;
    room = ctx.createConvolver(); room.buffer = impulse(1.6, ctx.sampleRate);
    const wet = ctx.createGain(); wet.gain.value = 0.16;
    const peaks = ctx.createDynamicsCompressor();
    peaks.threshold.value = -8; peaks.knee.value = 6; peaks.ratio.value = 12;
    peaks.attack.value = 0.003; peaks.release.value = 0.16;
    mix.connect(peaks); mix.connect(room); room.connect(wet); wet.connect(peaks);
    peaks.connect(master); master.connect(ctx.destination);
    await Promise.all(NAMES.map(async n => {
      try { buf[n] = await ctx.decodeAudioData(await (await fetch(`/snd/${n}.mp3`)).arrayBuffer()); } catch { /* missing sound is not fatal */ }
    }));
    for (const n in want) this.loop(n, ...want[n]); // loops asked for while loading
  },
  get info() { return (ctx ? ctx.state : 'none') + ' ' + Object.keys(buf).length + ' loops:' + Object.keys(loops).join(','); },
  setVol(v) { this.vol = v; if (master) smooth(master.gain, v, 0.05); },

  // one-shot. pos = [x, z] in the corridor (lift is at z 0); omitted = inside the lift
  play(name, { vol = 1, rate = 1, pos, delay = 0 } = {}) {
    if (!ctx || !buf[name]) return;
    const s = ctx.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol;
    let out = g;
    if (pos) {
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 1.2;
      p.positionX.value = pos[0]; p.positionY.value = 1.5; p.positionZ.value = pos[1] - 1.75;
      const far = Math.min(1, Math.max(0, (Math.hypot(pos[0], 1.5, pos[1] - 1.75) - p.refDistance) / 12));
      if (far > 0) {
        const air = ctx.createBiquadFilter(); air.type = 'lowpass';
        air.frequency.value = Math.min(ctx.sampleRate * 0.48, 18000 / (1 + 4 * far)); air.Q.value = -3;
        g.connect(air); air.connect(p);
        const send = ctx.createGain(); send.gain.value = 0.8 * far;
        p.connect(send); send.connect(room);
      } else g.connect(p);
      out = p;
    }
    out.connect(mix);
    s.connect(g); s.start(ctx.currentTime + delay);
    return s;
  },

  // named looping sound with smooth volume
  loop(name, vol, rate = 1) {
    if (!ctx || !buf[name]) {
      const prev = want[name];
      if (!prev || prev[0] !== vol || prev[1] !== rate) want[name] = [vol, rate];
      return;
    }
    let l = loops[name];
    if (!l) {
      delete want[name];
      const s = ctx.createBufferSource(); s.buffer = buf[name]; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(mix); s.start();
      l = loops[name] = { s, g };
    }
    smooth(l.g.gain, vol, 0.25);
    smooth(l.s.playbackRate, rate, 0.3);
  },
  // story narration: loaded when needed, one at a time
  async narrate(name) {
    this.hush();
    const id = narrationId;
    await this.init();
    if (id !== narrationId) return;
    try { buf[name] ||= await ctx.decodeAudioData(await (await fetch(`/snd/${name}.mp3`)).arrayBuffer()); } catch { return; }
    if (id === narrationId) story = this.play(name, { vol: 0.9 });
  },
  hush() { narrationId++; try { story?.stop(); } catch { /* already stopped */ } story = null; },
  stopLoops() { want = {}; for (const k in loops) smooth(loops[k].g.gain, 0, 0.3); },
};

// a short silent wav, to unlock iPhone sound
function silence() {
  const n = 800, b = new DataView(new ArrayBuffer(44 + n));
  [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']].forEach(([o, t]) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))));
  b.setUint32(4, 36 + n, true); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}

function impulse(sec, rate) {
  const n = Math.round(rate * sec), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  return b;
}
