// Music for the rhythm game. Two sources:
//  • a procedural track (Web Audio, no samples): key and chords seeded by the day, its energy following the
//    day's busy hours bar by bar (chart.intensity: 0 pads · 1 kick+hats+bass · 2 +clap/arp · 3 the drop);
//    the melody is the player — every hit plays a note of the current chord's pentatonic scale;
//  • the player's own song (a file): decoded, its beat found (onset envelope → autocorrelation), the chart
//    snapped to those beats; hits play soft clicks over it.

const MINOR_PROGS = [[0, 8, 3, 10], [0, 5, 8, 7], [0, 3, 8, 10], [0, 10, 8, 7], [0, 8, 5, 7]];
const PENTA = [0, 3, 5, 7, 10]; // minor pentatonic
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export function createAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  const master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const music = ctx.createGain(); music.connect(master);   // ducked by the kick in the drop
  const fx = ctx.createGain(); fx.gain.value = 0.9; fx.connect(master);
  // a short echo for the hits
  const delay = ctx.createDelay(1); const fb = ctx.createGain(); const wet = ctx.createGain();
  fb.gain.value = 0.28; wet.gain.value = 0.22;
  delay.connect(fb).connect(delay); delay.connect(wet).connect(master);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const noise = (t, dur, { type = "highpass", freq = 7000, q = 0.7, gain = 0.3, out = music } = {}) => {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  };
  const tone = (t, freq, dur, { type = "sine", gain = 0.2, attack = 0.005, out = music, cutoff = 0, detune = 0 } = {}) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (cutoff) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cutoff; f.Q.value = 2; o.connect(f); node = f; }
    node.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
    return o;
  };
  const kick = (t, duck) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
    if (duck) { music.gain.setValueAtTime(0.35, t); music.gain.linearRampToValueAtTime(1, t + 0.22); }
  };

  let state = null; // the running song
  let muted = false;

  /** song clock: seconds since the song's start, corrected by output latency and the player's offset */
  const songTime = () => (state ? ctx.currentTime - state.t0 - (ctx.outputLatency || ctx.baseLatency || 0) - state.offset : 0);

  function schedule() {
    const s = state; if (!s || s.file) return;
    const step = s.beat / 4;
    while (s.t0 + s.next * step < ctx.currentTime + 0.12) {
      const n = s.next++, t = s.t0 + n * step;
      if (n * step > s.chart.songLen + 2) { s.done = true; return; }
      const bar = Math.floor(n / 16), pos = n % 16;
      const lvl = s.chart.intensity[bar] ?? (n * step < s.chart.intro ? 0 : 1);
      const ending = n * step > s.chart.songLen - 4 * s.beat;
      const root = s.root + s.prog[bar % 4];
      // pads: always, one chord a bar
      if (pos === 0) for (const iv of [0, 3, 7, 12]) {
        tone(t, midi(root + 48 + iv), s.beat * 4.2, { type: "sawtooth", gain: lvl >= 3 ? 0.03 : 0.045, attack: 0.4, cutoff: 500 + lvl * 450, detune: (iv % 2 ? 7 : -7) });
      }
      if (ending) { if (pos === 0) kick(t, false); continue; }
      if (lvl >= 1) {
        if (pos % 4 === 0) kick(t, lvl >= 3);
        if (pos % 4 === 2) noise(t, 0.05, { gain: 0.16 });
        if (pos % 4 === 2) tone(t, midi(root + 36), s.beat * 0.45, { type: "sawtooth", gain: 0.16, cutoff: 380 + lvl * 160 });
      }
      if (lvl >= 2) {
        if (pos === 4 || pos === 12) { noise(t, 0.16, { type: "bandpass", freq: 1500, q: 0.9, gain: 0.35 }); noise(t + 0.012, 0.12, { type: "bandpass", freq: 1200, gain: 0.25 }); }
        if (pos % 2 === 1) noise(t, 0.025, { gain: 0.07, freq: 9000 });
        if (pos % 2 === 0) { const iv = [0, 7, 12, 3, 7, 15, 12, 7][(pos / 2) % 8]; tone(t, midi(root + 60 + iv), step * 1.6, { type: "square", gain: 0.022, cutoff: 2400 }); }
      }
      if (lvl >= 3 && pos % 4 === 0 && pos) tone(t, midi(root + 24), s.beat * 0.9, { type: "sine", gain: 0.25 });
      // a riser into a bar that gets busier
      const nextLvl = s.chart.intensity[bar + 1] ?? 0;
      if (pos === 12 && nextLvl > lvl) noise(t, s.beat, { type: "bandpass", freq: 3000, q: 2, gain: 0.08 });
    }
  }

  return {
    ctx,
    songTime,
    get playing() { return !!state && !state.done; },
    async resume() { if (ctx.state !== "running") await ctx.resume(); },
    setMuted(m) { muted = m; master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02); },
    get muted() { return muted; },
    /** start a chart: procedural music, or the player's decoded song */
    start(chart, { seed = 1, file = null, offsetMs = 0 } = {}) {
      this.stop();
      const r = (seed * 9301 + 49297) % 233280 / 233280;
      state = {
        chart, beat: chart.beat, t0: ctx.currentTime + 0.25, next: 0, offset: offsetMs / 1000, file,
        root: 40 + Math.floor(r * 8), prog: MINOR_PROGS[Math.floor(r * 997) % MINOR_PROGS.length], done: false,
      };
      if (file) {
        const src = ctx.createBufferSource(); src.buffer = file; src.connect(music); src.start(state.t0);
        state.src = src; src.onended = () => { if (state && state.src === src) state.done = true; };
      } else {
        state.timer = setInterval(schedule, 25); schedule();
      }
    },
    stop() {
      if (!state) return;
      clearInterval(state.timer);
      try { state.src?.stop(); } catch { /* already stopped */ }
      music.gain.cancelScheduledValues(ctx.currentTime); music.gain.setValueAtTime(1, ctx.currentTime);
      state = null;
    },
    pause() { if (ctx.state === "running") ctx.suspend(); },
    unpause() { if (ctx.state !== "running") ctx.resume(); },
    /** the player's hit: a note of the chord's pentatonic scale for the lane (procedural) or a click (own song) */
    hit(lane, lanes, kind, quality) {
      const t = ctx.currentTime;
      if (!state || state.file) {
        noise(t, 0.04, { type: "bandpass", freq: 2500 + lane * 400, q: 3, gain: 0.25, out: fx });
        if (kind === "gold") tone(t, 1760, 0.4, { gain: 0.08, out: fx });
        return;
      }
      const bar = Math.max(0, Math.floor(songTime() / (state.beat * 4)));
      const root = state.root + state.prog[bar % 4];
      const deg = Math.round((lane / Math.max(1, lanes - 1)) * 6);
      const n = root + 60 + PENTA[deg % 5] + 12 * Math.floor(deg / 5);
      const g = quality === "perfect" ? 0.16 : 0.11;
      if (kind === "gold") { // a bell: inharmonic partials
        for (const [m, a] of [[1, 0.14], [2.76, 0.06], [5.4, 0.03]]) tone(t, midi(n + 12) * m, 1.2, { gain: a, out: fx });
        tone(t, midi(n + 12), 0.6, { gain: 0.05, out: delay });
        return;
      }
      tone(t, midi(n), kind === "fill" ? 0.18 : 0.32, { type: "triangle", gain: kind === "fill" ? g * 0.7 : g, out: fx });
      tone(t, midi(n + 12), 0.12, { type: "sine", gain: g * 0.4, out: fx });
      if (kind !== "fill") tone(t, midi(n), 0.3, { type: "triangle", gain: 0.05, out: delay });
      delay.delayTime.setValueAtTime(state.beat * 0.75, t);
    },
    holdTick(lane, lanes) {
      if (!state || state.file) return;
      const bar = Math.max(0, Math.floor(songTime() / (state.beat * 4)));
      const n = state.root + state.prog[bar % 4] + 72 + PENTA[lane % 5];
      tone(ctx.currentTime, midi(n), 0.08, { type: "sine", gain: 0.05, out: fx });
    },
    miss() { noise(ctx.currentTime, 0.12, { type: "lowpass", freq: 300, gain: 0.35, out: fx }); },
    ui(kind = "move") {
      const t = ctx.currentTime;
      if (kind === "select") { tone(t, 880, 0.08, { type: "square", gain: 0.04, out: fx }); tone(t + 0.07, 1320, 0.12, { type: "square", gain: 0.04, out: fx }); }
      else tone(t, 660, 0.05, { type: "square", gain: 0.03, out: fx });
    },
    fanfare(stars) {
      const t = ctx.currentTime + 0.05;
      [0, 4, 7, 12, 16].slice(0, 2 + stars).forEach((iv, i) => tone(t + i * 0.12, midi(64 + iv), 0.5, { type: "triangle", gain: 0.12, out: fx }));
    },
  };
}

/** the player's song: decode, find the tempo and the beats */
export async function analyzeSong(ctx, arrayBuffer) {
  const buffer = await ctx.decodeAudioData(arrayBuffer);
  const ch = buffer.numberOfChannels > 1 ? mixDown(buffer) : buffer.getChannelData(0);
  return { buffer, ...findBeats(ch, buffer.sampleRate), duration: buffer.duration };
}

/** pure: samples → { bpm, beats (seconds, half-beat grid) } */
export function findBeats(ch, sr) {
  const hop = Math.round(sr / 200); // 5 ms frames
  const frames = Math.floor(ch.length / hop);
  const energy = new Float32Array(frames);
  let last = 0;
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = f * hop; i < f * hop + hop; i++) { const x = ch[i]; const d = x - last * 0.6; last = x; e += x * x + d * d; }
    energy[f] = Math.log1p(e * 50);
  }
  // onset envelope: rise of energy against a short running average (attacks, not loudness)
  const env = new Float32Array(frames);
  for (let f = 4; f < frames; f++) env[f] = Math.max(0, energy[f] - (energy[f - 2] + energy[f - 3] + energy[f - 4]) / 3);
  const fps = sr / hop;
  // tempo: comb-filter autocorrelation, 70–180 bpm, gently preferring the 90–140 band
  let best = 0, bestLag = 0;
  for (let bpm = 70; bpm <= 180; bpm += 0.1) {
    const lag = (60 / bpm) * fps;
    let s = 0;
    for (let f = 0; f + lag * 4 < frames; f += 3) s += env[f] * (interp(env, f + lag) + interp(env, f + 2 * lag) + 0.5 * interp(env, f + 4 * lag));
    s *= 1 + 0.12 * Math.exp(-Math.pow((bpm - 118) / 30, 2));
    if (s > best) { best = s; bestLag = lag; }
  }
  // phase over the first 20 s, then follow the beat: each next beat snaps to the strongest onset within ±6 %
  let bestPhase = 0, bestSum = -1;
  const lim = Math.min(frames, 20 * fps);
  for (let p = 0; p < bestLag; p += 0.5) {
    let s = 0;
    for (let f = p; f < lim; f += bestLag) s += interp(env, f);
    if (s > bestSum) { bestSum = s; bestPhase = p; }
  }
  const beats = [];
  let f = bestPhase, lag = bestLag;
  const win = Math.max(2, Math.round(bestLag * 0.06));
  while (f < frames) {
    let pk = f, pv = -1;
    for (let k = Math.round(f) - win; k <= Math.round(f) + win; k++) if ((env[k] ?? -1) > pv) { pv = env[k]; pk = k; }
    const strong = pv > 0.3 * (bestSum / Math.max(1, lim / bestLag));
    const at = strong ? pk : f;
    if (beats.length) lag = lag * 0.9 + Math.min(bestLag * 1.06, Math.max(bestLag * 0.94, at - beats.at(-1) * fps)) * 0.1;
    beats.push(at / fps);
    f = at + lag;
  }
  const half = [];
  beats.forEach((b, i) => { half.push(b); if (beats[i + 1]) half.push((b + beats[i + 1]) / 2); });
  return { bpm: (60 * fps) / bestLag, beats: half };
}
function mixDown(buffer) {
  const a = buffer.getChannelData(0), b = buffer.getChannelData(1), out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
  return out;
}
function interp(a, x) { const i = Math.floor(x), f = x - i; return (a[i] ?? 0) * (1 - f) + (a[i + 1] ?? 0) * f; }
