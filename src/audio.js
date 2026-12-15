// Sound: one WebAudio graph. Loops for the motor, rain and drone,
// one-shots placed in 3D so a monster down the corridor sounds far away.
const NAMES = ['bang', 'breath', 'cackle', 'creak', 'ding', 'door', 'drone', 'fcreak', 'ghost1', 'ghost2', 'ghosthum', 'growl1', 'growl2',
  'hit1', 'hit2', 'hum', 'hurt', 'moan', 'motor', 'music', 'rain', 'scream', 'screech', 'splat', 'squish', 'step', 'sting1', 'sting2', 'thunder',
  'v-m1', 'v-m2', 'v-m3', 'v-f1', 'v-f2', 'v-f3', 'v-c1', 'v-c2', 'v-tm', 'v-tf', 'v-mimic'];

let ctx, master, buf = {}, loops = {}, story;

export const audio = {
  vol: 0.8,
  async init() {
    if (ctx) return ctx.resume();
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = this.vol;
    // a little room reverb on everything
    const conv = ctx.createConvolver(); conv.buffer = impulse(1.6);
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    master.connect(ctx.destination); master.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
    await Promise.all(NAMES.map(async n => {
      try { buf[n] = await ctx.decodeAudioData(await (await fetch(`/snd/${n}.mp3`)).arrayBuffer()); } catch { /* missing sound is not fatal */ }
    }));
  },
  setVol(v) { this.vol = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },

  // one-shot. pos = [x, z] in the corridor (lift is at z 0); omitted = inside the lift
  play(name, { vol = 1, rate = 1, pos, delay = 0 } = {}) {
    if (!ctx || !buf[name]) return;
    const s = ctx.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol;
    let out = g;
    if (pos) {
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.rolloffFactor = 1.2;
      p.positionX.value = pos[0]; p.positionY.value = 1.5; p.positionZ.value = pos[1] - 1.75;
      g.connect(p); out = p;
    }
    out.connect(master);
    s.connect(g); s.start(ctx.currentTime + delay);
    return s;
  },

  // named looping sound with smooth volume
  loop(name, vol, rate = 1) {
    if (!ctx || !buf[name]) return;
    let l = loops[name];
    if (!l) {
      const s = ctx.createBufferSource(); s.buffer = buf[name]; s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(g); g.connect(master); s.start();
      l = loops[name] = { s, g };
    }
    l.g.gain.setTargetAtTime(vol, ctx.currentTime, 0.25);
    l.s.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.3);
  },
  // story narration: loaded when needed, one at a time
  async narrate(name) {
    this.hush();
    await this.init();
    try { buf[name] ||= await ctx.decodeAudioData(await (await fetch(`/snd/${name}.mp3`)).arrayBuffer()); } catch { return; }
    this.hush(); story = this.play(name, { vol: 0.9 });
  },
  hush() { try { story?.stop(); } catch { /* already stopped */ } story = null; },
  stopLoops() { for (const k in loops) loops[k].g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); },
};

function impulse(sec) {
  const n = 44100 * sec, b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: 44100 });
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  return b;
}
