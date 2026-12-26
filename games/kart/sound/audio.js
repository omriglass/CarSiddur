// The sound of the race. Engine, impacts, horn and breaking wood are recordings (sounds.wav, public domain, see tools/sounds.mjs);
// tyres, wind and air are shaped noise; signals are soft mallets. Everything runs through one compressor and a little room.
import { SOUNDS } from "./sounds.js";
import { makePlaces } from "./places.js";
const keep = {
  get: () => {
    try {
      return localStorage.getItem("kart.mute") === "1";
    } catch {
      return false;
    }
  },
  set: (m) => {
    try {
      localStorage.setItem("kart.mute", m ? "1" : "0");
    } catch {
      /* private window */
    }
  },
};
const LOUD = 0.8,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let ac = null,
  master,
  out,
  room,
  noise,
  bank = null,
  E = null,
  muted = keep.get();
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  keep.set(m);
  if (master) master.gain.setTargetAtTime(m ? 0 : LOUD, ac.currentTime, 0.03);
}
export function unlock() {
  if (ac) {
    if (ac.state !== "running") ac.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) build(new AC(), new URL("./sounds.wav", import.meta.url).href);
}
const node = (type, set = {}) => {
  const n = ac["create" + type]();
  for (const [k, v] of Object.entries(set))
    if (n[k] instanceof AudioParam) n[k].value = v;
    else n[k] = v;
  return n;
};
const chain = (...L) => {
    L.reduce((a, b) => a.connect(b));
    return L.at(-1);
  },
  loop = (buffer) => {
    const s = node("BufferSource", { buffer, loop: true });
    s.start(0, Math.random() * buffer.duration * 0.9);
    return s;
  };
/** Also used with an offline context, to look at what comes out (.debug). */
export async function build(context, url) {
  ac = context;
  master = node("Gain", { gain: muted ? 0 : LOUD });
  const press = node("DynamicsCompressor", { threshold: -16, knee: 12, ratio: 5, attack: 0.004, release: 0.18 });
  chain(master, press, ac.destination);
  out = node("Gain", { gain: 1.7 });
  out.connect(master);
  const R = ac.sampleRate;
  noise = ac.createBuffer(1, R * 2, R);
  const d = noise.getChannelData(0);
  let b0 = 0,
    b1 = 0,
    b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099;
    b1 = 0.963 * b1 + w * 0.2965;
    b2 = 0.57 * b2 + w * 1.0527;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
  } // pink: white noise hisses
  const hall = ac.createBuffer(2, R * 0.9, R);
  for (let c = 0; c < 2; c++) {
    const h = hall.getChannelData(c);
    for (let i = 0; i < h.length; i++) h[i] = (Math.random() * 2 - 1) * Math.exp((-6.5 * i) / h.length);
  }
  room = node("Gain", { gain: 0.16 });
  chain(room, node("BiquadFilter", { type: "lowpass", frequency: 3200 }), node("Convolver", { buffer: hall }), master);
  const band = (f, q, type = "bandpass") => {
    const g = node("Gain", { gain: 0 }),
      x = node("BiquadFilter", { type, frequency: f, Q: q });
    chain(loop(noise), x, g, master);
    return { f: x.frequency, g: g.gain };
  };
  E = {
    wind: band(420, 0.5),
    air: band(900, 0.8),
    dirt: band(260, 0.7, "lowpass"),
    skid: [band(930, 11), band(1410, 14), band(2250, 9)],
    gear: 0,
    t: 0,
    on: false,
  };
  const wob = node("Oscillator", { frequency: 6.3 }),
    far = node("Gain", { gain: 45 });
  wob.connect(far);
  wob.start();
  for (const s of E.skid) far.connect(s.f);
  const file = await (await fetch(url)).arrayBuffer(),
    all = await new Promise((ok, no) => ac.decodeAudioData(file, ok, no)),
    part = {};
  for (const [k, [a, l]] of Object.entries(SOUNDS)) {
    const q = all.sampleRate,
      n = Math.floor(l * q),
      x = ac.createBuffer(1, n, q);
    x.getChannelData(0).set(all.getChannelData(0).subarray(Math.floor(a * q), Math.floor(a * q) + n));
    part[k] = x;
  }
  bank = part;
  const s = loop(bank.engine),
    s2 = loop(bank.engine),
    bite = node("WaveShaper", {
      curve: Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 2.6)),
      oversample: "2x",
    }),
    tone = node("BiquadFilter", { type: "lowpass", frequency: 900, Q: 0.4 }),
    g = node("Gain", { gain: 0 }),
    low = node("Gain", { gain: 0.45 });
  chain(s, bite);
  chain(s2, low, bite);
  chain(
    bite,
    node("BiquadFilter", { type: "highpass", frequency: 95 }),
    node("BiquadFilter", { type: "peaking", frequency: 420, Q: 0.8, gain: 5 }),
    tone,
    g,
    master,
  );
  Object.assign(E, { rate: s.playbackRate, rate2: s2.playbackRate, tone: tone.frequency, eng: g.gain }); // small speakers cannot play the deep notes: their overtones carry the engine
}
const TOPS = [0, 8, 15.5, 23.5, 33, 60],
  LOW = [0.75, 1.05, 1.2, 1.3, 1.34],
  HIGH = [1.75, 1.85, 1.9, 1.95, 2.35]; // up to which speed each gear goes, and how fast the engine turns at its two ends
/** Every picture: how the own car sounds now. diesel turns slower and growls. */
export function motor(v, on, drift, rug, boost, diesel) {
  if (!E) return;
  const t = ac.currentTime,
    to = (p, x, s = 0.06) => p.setTargetAtTime(x, t, s),
    q = clamp(v / 34, 0, 1.4);
  to(E.wind.g, on ? 0.34 * q * q : 0, 0.15);
  to(E.wind.f, 300 + 420 * q, 0.2);
  to(E.air.g, on && boost ? 0.5 : 0, boost ? 0.05 : 0.35);
  to(E.air.f, boost ? 1500 : 700, 0.4);
  to(E.dirt.g, on && rug && v > 2 ? 0.5 * Math.min(1, q + 0.2) : 0, 0.05);
  const slide = on && drift && !rug && v > 6 ? 1 : 0;
  E.skid.forEach((s, i) => {
    to(s.g, slide * [1.5, 1.1, 0.35][i], slide ? 0.09 : 0.05);
    to(s.f, [880, 1330, 2200][i] * (0.9 + q * 0.16), 0.2);
  });
  if (!E.rate) return;
  let k = E.gear;
  if (v > TOPS[k + 1] && k < 4) k++;
  else if (k && v < TOPS[k] - 1.6) k--;
  const up = k > E.gear;
  if (k !== E.gear) {
    E.gear = k;
    E.t = t;
  }
  const u = clamp((v - TOPS[k]) / (TOPS[k + 1] - TOPS[k]), 0, 1),
    r = (LOW[k] + (HIGH[k] - LOW[k]) * u) * (diesel ? 0.82 : 1) * (boost ? 1.07 : 1),
    shift = up && t - E.t < 0.11 ? 0.45 : 1; // off the gas for a moment while the gear changes
  to(E.rate, r, 0.05);
  to(E.rate2, r * 0.503, 0.05);
  to(E.tone, (diesel ? 750 : 1000) + 1500 * u + (boost ? 1600 : 0), 0.08);
  to(E.eng, on ? (0.075 + 0.03 * u + (boost ? 0.035 : 0)) * shift : 0, 0.05);
}
/** The sounds of the place one drives through. */
export const PLACES = makePlaces(() => ac && bank && { ac, master, out, room, engine: bank.engine });
// ---------- short sounds ----------
let last = {}; /** A recording: how loud, how fast (never twice exactly the same), how much of the room. */
function play(k, vol = 1, rate = 1, delay = 0, wet = 0.5, cut = 0) {
  if (!bank) return;
  const t = ac.currentTime + delay;
  if (!delay && t - (last[k] ?? -1) < 0.05) return;
  if (!delay) last[k] = t;
  const s = node("BufferSource", { buffer: bank[k] }),
    g = node("Gain", { gain: vol }),
    w = node("Gain", { gain: wet });
  s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
  let o = s;
  if (cut) o = s.connect(node("BiquadFilter", { type: "lowpass", frequency: cut }));
  o.connect(g);
  g.connect(out);
  chain(g, w, room);
  s.start(t);
}
/** A soft mallet: a clean note with a short knock. */
function bell(f, len = 0.4, vol = 0.2, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay;
  for (const [m, v, l] of [
    [1, 1, 1],
    [2, 0.22, 0.6],
    [3.93, 0.2, 0.18],
  ]) {
    const o = node("Oscillator", { frequency: f * m }),
      g = node("Gain", { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0004, t + len * l);
    o.connect(g);
    g.connect(out);
    g.connect(room);
    o.start(t);
    o.stop(t + len * l + 0.02);
  }
}
/** Air that rushes by: noise that slides from one pitch to another. */
function rush(a, b, len, vol, delay = 0, q = 1.1) {
  if (!ac) return;
  const t = ac.currentTime + delay,
    s = node("BufferSource", { buffer: noise, loop: true }),
    f = node("BiquadFilter", { type: "bandpass", Q: q }),
    g = node("Gain", { gain: 0 });
  f.frequency.setValueAtTime(a, t);
  f.frequency.exponentialRampToValueAtTime(b, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + len * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  chain(s, f, g, out);
  g.connect(room);
  s.start(t, Math.random());
  s.stop(t + len + 0.02);
}
/** A deep blow that is felt more than heard. */
function thump(f, len, vol, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay,
    o = node("Oscillator", { type: "triangle" }),
    g = node("Gain", { gain: 0 });
  o.frequency.setValueAtTime(f * 2.4, t);
  o.frequency.exponentialRampToValueAtTime(f, t + len * 0.35);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0006, t + len);
  chain(o, g, out);
  o.start(t);
  o.stop(t + len + 0.02);
}
/** A brass note for the winners: bright at its beginning, then rounder. */
function brass(f, len, vol, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay,
    x = node("BiquadFilter", { type: "lowpass", Q: 0.6 }),
    g = node("Gain", { gain: 0 });
  x.frequency.setValueAtTime(500, t);
  x.frequency.linearRampToValueAtTime(2400, t + 0.06);
  x.frequency.setTargetAtTime(1200, t + 0.08, 0.2);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.035);
  g.gain.setValueAtTime(vol, t + len * 0.75);
  g.gain.linearRampToValueAtTime(0, t + len);
  for (const c of [-5, 4]) {
    const o = node("Oscillator", { type: "sawtooth", frequency: f, detune: c });
    o.connect(x);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  chain(x, g, out);
  g.connect(room);
}
const run = (L, step, len, vol) => L.forEach((f, i) => bell(f, len, vol, i * step));
export const sfx = {
  hop: () => {
    play("spring", 0.22, 1.5);
    rush(500, 1300, 0.2, 0.3);
  },
  charge1: () => bell(784, 0.25, 0.16),
  star: () => run([1319, 1760], 0.05, 0.28, 0.13),
  /** The n-th gate in a row: one step higher every time, up to an octave and a half. */
  gate: (n) => {
    const f = 659 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][Math.min(8, n - 1)] / 12);
    run([f, f * 1.5], 0.05, 0.26, 0.12);
  },
  charge2: () => run([988, 1319], 0.07, 0.3, 0.17),
  boost1: () => rush(500, 2600, 0.5, 0.8),
  boost2: () => {
    rush(400, 3200, 0.8, 1);
    thump(70, 0.35, 0.3);
  },
  bump: () => {
    play("bump", 0.75, 1, 0, 0.5, 2600);
    thump(75, 0.2, 0.35);
  },
  knock: (e) => {
    const f = clamp((e?.f ?? 4) / 10, 0.25, 1);
    play("knock", 0.55 * f, 0.85);
    if (f > 0.5) thump(80, 0.16, 0.3 * f);
  },
  lap: () => run([659, 988], 0.1, 0.5, 0.22),
  finish: () => run([523, 659, 784, 1047], 0.11, 0.8, 0.22),
  count: () => bell(523, 0.5, 0.3),
  go: () => {
    bell(1047, 1, 0.3);
    bell(784, 0.9, 0.18);
    rush(400, 2200, 0.7, 0.5);
  },
  nitro: () => {
    rush(300, 3400, 1, 1.2);
    thump(60, 0.5, 0.45);
    play("boom", 0.35, 0.8, 0, 0.5, 1800);
  },
  fuel: () => {
    play("plop", 0.5, 0.9);
    play("can", 0.28, 1.5, 0.05);
    bell(880, 0.25, 0.1, 0.06);
  },
  /** A whole tank at the station. */
  filled: () => {
    play("plop", 0.6, 0.8);
    play("can", 0.3, 1.2, 0.05);
    run([523, 659, 784, 1047], 0.07, 0.4, 0.15);
  },
  wrong: () => {
    play("thud", 0.6, 0.8);
    play("thud", 0.5, 0.7, 0.16);
    rush(600, 160, 0.5, 0.5);
  },
  urea: () => {
    play("plop", 0.5, 1.2);
    run([659, 880, 1175], 0.06, 0.3, 0.13);
  },
  box: () => play("wood", 0.7, 1.1),
  /** A button of a menu. */
  tap: () => play("plop", 0.3, 1.7),
  item: () => run([880, 1319], 0.08, 0.35, 0.17),
  use: () => {
    play("swish2", 0.6);
    rush(700, 1800, 0.25, 0.5);
  },
  hit: () => {
    play("crash", 0.9, 0.9);
    play("glass", 0.35, 1, 0.06);
    thump(55, 0.4, 0.6);
  },
  crack: () => play("glass", 0.3, 1.5),
  shatter: () => {
    play("glass", 0.75, 0.95);
    play("glass", 0.4, 1.4, 0.05);
  },
  /** Sheet metal: a part comes loose, or falls off. */
  clank: (f = 1) => {
    play("crash2", 0.4 * f, 0.75);
    play("can", 0.45 * f, 0.6, 0.07);
    if (f > 0.8) play("can", 0.3, 0.8, 0.5);
  },
  saved: () => {
    play("crash2", 0.35, 1.5);
    bell(740, 0.4, 0.2);
  },
  ticket: () => {
    play("click", 0.9, 1.2);
    run([740, 554], 0.16, 0.4, 0.2);
  },
  escaped: () => run([784, 988], 0.09, 0.35, 0.16),
  wet: () => play("splash", 0.6, 1.3),
  toll: () => run([1319, 1760], 0.05, 0.4, 0.16),
  /** Every pearl a step higher; then the string breaks, and they patter over the road. */
  pearl: (e) => run([[784, 880, 988, 1175, 1319, 1568, 1760, 1976][Math.min(7, (e?.n || 1) - 1)]], 0.05, 0.4, 0.2),
  necklace: () => run([1175, 1568, 1976, 2349], 0.06, 0.7, 0.2),
  snap: (e) =>
    Array.from({ length: Math.min(8, e?.n || 4) }, (_, i) =>
      bell(1900 + ((i * 7) % 5) * 260, 0.09, 0.1, 0.05 + i * 0.07 + (i % 3) * 0.02),
    ),
  rolled: () => Array.from({ length: 6 }, (_, i) => bell(1700 + ((i * 3) % 5) * 300, 0.08, 0.12, i * 0.06)),
  start: () => {
    rush(300, 2800, 0.8, 1);
    run([784, 1175, 1568], 0.06, 0.4, 0.15);
  },
  back: () => rush(900, 300, 0.3, 0.5),
  bush: () => rush(1800, 700, 0.18, 0.5),
  hump: () => sfx.land(),
  /** Down the steps on four wheels. */
  stairs: () => {
    for (let i = 0; i < 7; i++) {
      play("thud", 0.55, 1.2 + (i % 2) * 0.25, i * 0.062, 0.3);
      if (i % 3 === 1) play("can", 0.16, 0.8, i * 0.062, 0.3);
    }
  },
  hurdle: () => run([988, 1319], 0.05, 0.3, 0.14),
  siren: () => [0, 0.32].forEach((d) => [698, 932].forEach((f, i) => brass(f, 0.15, 0.05, d + i * 0.16))),
  /** The bell of the Carmelit before its doors close. */
  chime: (v = 1) => {
    bell(784, 0.7, 0.16 * v);
    bell(622, 0.9, 0.16 * v, 0.32);
  },
  /** A train far away: two notes at once. */
  whistle: (v = 1) => {
    for (const [d, l] of [[0, 0.5], [0.7, 1.1]]) for (const f of [311, 370, 466]) brass(f, l, 0.05 * v, d); // prettier-ignore
  },
  /** The brakes of a bus let go of their air. */
  hiss: (v = 1) => rush(5200, 2600, 0.7, 0.35 * v, 0, 0.6),
  moo: () => {
    brass(147, 0.75, 0.16);
    brass(110, 0.5, 0.12, 0.55);
  },
  perfect: () => run([988, 1319, 1760], 0.06, 0.5, 0.18),
  swallow: () => rush(1600, 180, 0.5, 0.9, 0, 2.5),
  dodge: () => {
    play("swish", 0.4);
    rush(900, 2400, 0.22, 0.6);
  },
  /** The garage: a spray gun, film that is smoothed down, a nut runner, a welding torch. */
  spray: () => [0, 0.34, 0.68, 1.02, 1.36, 1.7].forEach((d, i) => rush(3200, 4200 - (i % 2) * 900, 0.4, 0.55, d, 0.8)),
  film: () => {
    [0, 0.5, 1.0, 1.5].forEach((d) => rush(700, 2100, 0.42, 0.4, d));
    play("swish2", 0.5, 0.8, 1.9);
  },
  ratchet: () => {
    for (let i = 0; i < 9; i++) play("click", 0.4, 1.7 + (i % 2) * 0.2, i * 0.045);
    rush(900, 1500, 0.4, 0.3);
    play("can", 0.3, 1.6, 0.42);
  },
  weld: () => {
    for (let i = 0; i < 12; i++)
      rush(2400 + Math.random() * 3000, 1800, 0.05, 0.7, i * 0.055 + Math.random() * 0.02, 1.5);
  },
  slap: () => {
    play("thud", 0.35, 1.9);
    play("swish2", 0.45, 1.1, 0.12);
    play("swish2", 0.35, 1.3, 0.4);
  },
  whoosh: () => play("swish", 0.5, 0.8),
  /** Somebody talks: a short hum, high or low. */
  voice: (f) => {
    if (!ac) return;
    const t = ac.currentTime;
    const o = node("Oscillator", { frequency: f, type: "triangle" });
    const g = node("Gain", { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.085);
    o.frequency.linearRampToValueAtTime(f * 0.86, t + 0.085);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.1);
  },
  no: () => {
    play("click", 0.5, 0.7);
    bell(196, 0.18, 0.16);
  },
  score: () => run([784, 1175], 0.08, 0.35, 0.18),
  warn: () => [0, 0.13, 0.26].forEach((d) => bell(1175, 0.12, 0.2, d)),
  boom: () => {
    play("boom", 1, 0.75, 0, 0.9);
    thump(42, 0.7, 0.6);
    rush(2600, 260, 0.9, 2.2, 0, 0.6);
    play("crash", 0.35, 0.6, 0.03);
  },
  fanfare: () =>
    [
      [392, 0],
      [392, 0.16],
      [392, 0.32],
      [523, 0.48],
      [466, 0.8],
      [523, 0.98],
      [659, 1.2],
      [784, 1.45],
    ].forEach(([f, d], i) => {
      const l = i > 6 ? 1.3 : 0.24;
      brass(f, l, 0.13, d);
      brass(f * 0.75, l, 0.08, d);
      brass(f / 2, l, 0.1, d);
      if (i > 6) bell(f * 2, 1.4, 0.1, d);
    }),
  // the special powers
  power: () => {
    rush(300, 2600, 0.6, 0.8);
    run([523, 659, 784, 1047], 0.05, 0.6, 0.14);
  },
  land: () => {
    play("thud", 1, 0.55, 0, 0.9);
    thump(38, 0.9, 1);
    play("boom", 0.6, 0.6, 0, 0.9, 1500);
    rush(1800, 300, 0.7, 1.6, 0, 0.6);
  },
  slowed: () => {
    rush(1800, 140, 1.2, 0.8, 0, 2);
    bell(330, 0.9, 0.14);
    bell(220, 1.1, 0.14, 0.25);
  },
  swarm: () => [0, 0.08, 0.17, 0.25].forEach((d, i) => play("plop", 0.5, 1.6 + i * 0.15, d)),
  shaken: () => {
    play("spring", 0.4, 1.3);
    bell(1047, 0.3, 0.14, 0.05);
  },
  eaten: () => {
    rush(2400, 120, 0.6, 1.1, 0, 2.5);
    play("thud", 0.7, 0.7, 0.5);
  },
  warp: () => {
    rush(200, 4200, 0.45, 1, 0, 2);
    bell(1568, 0.6, 0.12, 0.3);
  },
  loose: () => {
    play("can", 0.6, 0.8);
    play("crash2", 0.3, 0.9, 0.08);
  },
  down: () => {
    play("thud", 0.8, 0.8);
    thump(60, 0.3, 0.5);
    rush(1400, 400, 0.3, 0.9);
  },
  sling: () => rush(350, 2900, 0.6, 0.9),
  close: () => {
    rush(1500, 420, 0.4, 1.1);
  },
  horn: (near = 1) => play("horn", 0.5 * (typeof near === "number" ? near : 1), 1),
  wipe: () => rush(700, 420, 0.3, 0.3),
  out: () => {
    play("thud", 0.6);
    rush(200, 1500, 0.4, 0.8);
  },
  mud: () => {
    play("splash", 1, 0.85);
    play("plop", 0.5, 0.6, 0.04);
  },
  swap: () => {
    rush(400, 2600, 0.35, 0.8, 0, 2);
    rush(2600, 400, 0.35, 0.8, 0.12, 2);
    bell(880, 0.4, 0.13, 0.1);
  },
  smoke: () => {
    rush(500, 200, 0.5, 0.6);
    bell(294, 0.3, 0.15);
  },
  // the items for good drivers
  volley: () => {
    play("wood", 0.9, 1.7);
    bell(620, 0.08, 0.12);
  },
  froze: () => run([523, 392], 0.09, 0.3, 0.15),
  /** "One, two, three …": what the salted fish counts to. */
  chant: (n) => brass([262, 294, 330, 392][n % 4], 0.2, 0.12),
  stare: () => [233, 247].forEach((f) => brass(f, 0.7, 0.1)),
  drum: (e) => {
    const n = e?.n || 1;
    if (n % 2) thump(85, 0.3, 0.8);
    else play("wood", 0.7, 2.2);
    play("knock", 0.25, 1.5 + n * 0.1, 0.05);
  },
  solo: () => {
    [0, 0.09, 0.18, 0.3, 0.36, 0.42, 0.54].forEach((d, i) =>
      i % 3 ? play("wood", 0.7, 1.8 + (i % 2) * 0.5, d) : thump(80, 0.25, 0.8, d),
    );
    play("boom", 0.5, 1, 0.6);
  },
  pickup: () => {
    play("spring", 0.3, 1.1);
    run([659, 784, 988], 0.07, 0.3, 0.15);
  },
  dropoff: () => run([784, 988, 1175, 1568], 0.08, 0.5, 0.18),
  bail: () => run([494, 392, 330], 0.12, 0.3, 0.15),
  hooked: () => {
    play("can", 0.6, 1.4);
    rush(500, 1500, 0.3, 0.5);
  },
  fling: () => {
    play("spring", 0.5, 0.8);
    rush(400, 3300, 0.7, 1.1);
  },
  pooled: () => run([523, 659, 784, 1047, 1319], 0.07, 0.6, 0.18),
  fire: () => rush(180, 900, 0.8, 0.9, 0, 0.7),
  // beside the road
  pin: () => play("thud", 0.45, 1.3 + Math.random() * 0.5),
  bowled: (e) => (e?.n >= 10 ? run([523, 659, 784, 1047, 1319, 1568], 0.06, 0.6, 0.2) : bell(784, 0.3, 0.15)),
  judged: (e) => run(e?.n > 8 ? [784, 988, 1175] : e?.n > 5 ? [659, 784] : [330, 262], 0.1, 0.4, 0.17),
  bouquet: () => run([659, 784, 988, 1319], 0.1, 0.7, 0.17),
  found: () => {
    play("start", 0.5, 0.8);
    run([392, 523, 659, 784, 1047], 0.09, 0.7, 0.18);
  },
  washed: () => play("splash", 0.7, 1.1),
  glass: () => {
    play("glass", 0.7, 1.2);
    [392, 440, 523, 440, 392, 330].forEach((f, i) => brass(f, 0.13, 0.05, 0.35 + i * 0.15)); // and the accordion goes on
  },
  wings: () => [0, 0.07, 0.15, 0.22, 0.31, 0.42].forEach((d) => rush(900, 500, 0.09, 0.35, d)),
  engine: () => play("start", 0.5, 1, 0, 0.3),
};
