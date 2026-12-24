// The sounds of a place: rain, the murmur of a market, crickets, a train that goes by. None of them is a recording: each is built once from noise and simple tones when a track first
// needs it, and then only made louder and softer by how near one is (app/ambience.js says how near). Everything goes through the same desk as the rest (audio.js).
const RATE = 22050;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rng = (s) => () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296;
};

/** A voice: a buzz as deep as f0 through two hollows (vowels), one syllable after another. say = [[start, length, vowel, pitch 1 = f0, how loud] …] */
const VOWELS = [[730, 1180], [420, 1950], [310, 860], [520, 1750], [600, 1000], [350, 2200]]; // prettier-ignore
function talk(out, f0, say, vol, r) {
  for (const [t0, len, v, pitch, loud] of say) {
    const [F1, F2] = VOWELS[v];
    const [n0, n] = [Math.floor(t0 * RATE), Math.floor(len * RATE)];
    const res = [F1, F2, 2650].map((f, k) => {
      const q = Math.exp((-Math.PI * (90 + k * 60)) / RATE);
      return { a: 2 * q * Math.cos((TAU * f) / RATE), b: -q * q, g: (1 - q) * 2 * Math.sin((TAU * f) / RATE) * [1, 1.5, 0.9][k], y1: 0, y2: 0 }; // prettier-ignore
    });
    let ph = r();
    let was = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      ph += (f0 * pitch * (1 + 0.05 * Math.sin(u * 5) - 0.07 * u)) / RATE;
      ph -= Math.floor(ph);
      const buzz = (ph < 0.12 ? ph / 0.12 : (1 - ph) / 0.88) * 2 - 1 + (r() - 0.5) * 0.35;
      const edge = buzz - 0.93 * was; // a voice that is raised is sharper
      was = buzz;
      let y = 0;
      for (const o of res) {
        const s = o.g * edge + o.a * o.y1 + o.b * o.y2;
        o.y2 = o.y1;
        o.y1 = s;
        y += s;
      }
      const at = (n0 + i) % out.length;
      out[at] += y * vol * loud * Math.min(1, u * 9) * Math.min(1, (1 - u) * 4);
    }
  }
}
/** The end is laid over the beginning, so that nobody hears where it starts again. */
function seam(x, sec = 0.4) {
  const f = Math.floor(sec * RATE);
  const y = x.slice(0, x.length - f);
  for (let i = 0; i < f; i++) y[i] = y[i] * Math.sin(((i / f) * Math.PI) / 2) + x[x.length - f + i] * Math.cos(((i / f) * Math.PI) / 2); // prettier-ignore
  return y;
}
const level = (x, peak = 0.9) => {
  let m = 1e-6;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
};
const pink = (n, r) => {
  let [a, b, c] = [0, 0, 0];
  return Float32Array.from({ length: n }, () => {
    const w = r() * 2 - 1;
    a = 0.99765 * a + w * 0.099;
    b = 0.963 * b + w * 0.2965;
    c = 0.57 * c + w * 1.0527;
    return (a + b + c + w * 0.18) * 0.2;
  });
};
const MAKE = {
  /** Many people at once, none of whom one understands. */
  market() {
    const r = rng(7);
    const out = new Float32Array(RATE * 5);
    for (let v = 0; v < 16; v++) {
      const f0 = v % 2 ? 105 + r() * 45 : 185 + r() * 60;
      const say = [];
      for (let t = r() * 0.6; t < 4.8;) {
        const len = 0.09 + r() * 0.13;
        say.push([t, len, Math.floor(r() * 6), 0.9 + r() * 0.3, 0.5 + r() * 0.5]);
        t += len + (r() < 0.16 ? 0.4 + r() * 0.6 : 0.02);
      }
      talk(out, f0, say, 0.3 + r() * 0.7, r);
    }
    return level(out, 0.7);
  },
  /** Somebody praises his tomatoes. Three ways. */
  shout0: () =>
    shout(3, 165, [
      [0, 0.16, 0, 1.3, 0.8],
      [0.2, 0.13, 3, 1.45, 0.9],
      [0.36, 0.55, 0, 1.75, 1],
    ]),
  shout1: () => shout(5, 140, [[0, 0.14, 1, 1.5, 0.9], [0.17, 0.14, 1, 1.5, 0.9], [0.34, 0.14, 1, 1.6, 1], [0.52, 0.5, 4, 1.35, 1]]), // prettier-ignore
  shout2: () =>
    shout(9, 235, [
      [0, 0.4, 0, 1.4, 1],
      [0.46, 0.18, 2, 1.2, 0.8],
      [0.68, 0.42, 5, 1.1, 0.9],
    ]),
  rain() {
    const r = rng(3);
    const n = RATE * 4;
    const x = pink(n, r);
    let low = 0;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      low += (x[i] - low) * 0.16;
      out[i] = (x[i] - low) * 0.8;
    }
    // drops on a tin roof
    for (let k = 0; k < 520; k++) {
      const at = Math.floor(r() * (n - 500));
      const f = 900 + r() * 2600;
      const v = 0.05 + r() ** 3 * 0.5;
      for (let i = 0; i < 420; i++) out[at + i] += Math.sin((i * f * TAU) / RATE) * Math.exp(-i / 60) * v;
    }
    return seam(level(out, 0.6));
  },
  crickets() {
    const r = rng(11);
    const n = RATE * 4;
    const out = new Float32Array(n);
    for (let v = 0; v < 5; v++) {
      const f = 3700 + v * 260 + r() * 120;
      const rate = 1.9 + r() * 0.9;
      const off = r();
      const vol = 0.3 + r() * 0.7;
      for (let i = 0; i < n; i++) {
        const u = ((i / RATE) * rate + off) % 1;
        if (u > 0.42) continue;
        const trill = Math.max(0, Math.sin(u * TAU * 11)) ** 2;
        out[i] += Math.sin((i * f * TAU) / RATE) * trill * vol * 0.3;
      }
    }
    return seam(level(out, 0.5));
  },
  /** Tyres on a motorway, far away. */
  highway() {
    const r = rng(17);
    const n = RATE * 6;
    const x = pink(n, r);
    let low = 0;
    return seam(level(x.map((v, i) => ((low += (v - low) * 0.09), low * (0.7 + 0.3 * Math.sin((i / n) * TAU * 3 + 1) * Math.sin((i / n) * TAU * 2)))), 0.6)); // prettier-ignore
  },
  /** The wheels of a train over the joints, and its weight. */
  train() {
    const r = rng(23);
    const n = Math.floor(RATE * 3.2);
    const x = pink(n, r);
    let low = 0;
    const out = x.map((v) => ((low += (v - low) * 0.07), low * 1.4));
    for (let t = 0; t < 3.1; t += 0.8)
      for (const [d, v] of [[0, 1], [0.13, 0.8], [0.4, 0.55], [0.53, 0.5]]) {
        const at = Math.floor((t + d) * RATE);
        for (let i = 0; i < 1400 && at + i < n; i++) out[at + i] += (Math.sin((i * 190 * TAU) / RATE) + (r() - 0.5) * 1.6) * Math.exp(-i / 230) * v * 0.55; // prettier-ignore
      } // prettier-ignore
    return level(out, 0.7);
  },
  thunder() {
    const r = rng(31);
    const n = RATE * 4;
    let [a, b] = [0, 0];
    const bumps = [[0, 1], [0.35, 0.8], [0.9, 0.9], [1.5, 0.5], [2.1, 0.35]]; // prettier-ignore
    const out = Float32Array.from({ length: n }, (_, i) => {
      const t = i / RATE;
      a += (r() * 2 - 1 - a) * 0.028;
      b += (a - b) * 0.2;
      return b * bumps.reduce((s, [at, v]) => s + (t < at ? 0 : v * Math.min(1, (t - at) * 18) * Math.exp(-(t - at) * 2.4)), 0); // prettier-ignore
    });
    return level(out, 0.95);
  },
  drip() {
    const n = RATE * 5;
    const r = rng(41);
    const out = new Float32Array(n);
    for (let k = 0; k < 7; k++) {
      const at = Math.floor(r() * (n - 6000));
      const f = 700 + r() * 900;
      const v = 0.4 + r() * 0.6;
      for (let i = 0; i < 2600; i++) out[at + i] += Math.sin((i * f * (1 + i * 0.00022) * TAU) / RATE) * Math.exp(-i / 420) * v; // prettier-ignore
    }
    return level(out, 0.6);
  },
};
function shout(seed, f0, say) {
  const out = new Float32Array(Math.floor(RATE * (say.at(-1)[0] + say.at(-1)[1] + 0.05)));
  talk(out, f0, say, 1, rng(seed));
  return level(out, 0.8);
}

/** ask() → the desk of audio.js: { ac, master, out, room, engine: the recording of a motor }, or null while there is no sound yet. */
export function makePlaces(ask) {
  const ready = {};
  const layers = {};
  const buffer = (ac, k) => {
    if (ready[k]) return ready[k];
    const x = MAKE[k]();
    ready[k] = ac.createBuffer(1, x.length, RATE);
    ready[k].getChannelData(0).set(x);
    return ready[k];
  };
  /** Sounds that go on: k = its name, vol 0 … 1, pan −1 (left) … 1, how fast it runs. It is built, and starts, when it is first heard; and stops when it has long been silent. */
  const loop = (k, vol, pan = 0, rate = 1, cut = 0) => {
    const D = ask();
    if (!D) return;
    const t = D.ac.currentTime;
    let o = layers[k];
    if (!o) {
      if (vol < 0.004) return;
      const s = D.ac.createBufferSource();
      s.buffer = k === "bus" ? D.engine : buffer(D.ac, k);
      if (!s.buffer) return;
      s.loop = true;
      const f = D.ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = cut || 9000;
      const g = D.ac.createGain();
      g.gain.value = 0;
      const p = D.ac.createStereoPanner?.() || D.ac.createGain();
      s.connect(f).connect(g).connect(p).connect(D.master);
      s.start(0, (0.37 * s.buffer.duration) % s.buffer.duration);
      o = layers[k] = { s, f, g, p, quiet: 0 };
    }
    o.g.gain.setTargetAtTime(clamp(vol, 0, 1.5), t, 0.18);
    o.p.pan?.setTargetAtTime(clamp(pan, -0.9, 0.9), t, 0.12);
    o.s.playbackRate.setTargetAtTime(rate, t, 0.1);
    if (cut) o.f.frequency.setTargetAtTime(cut, t, 0.2);
    o.quiet = vol < 0.004 ? o.quiet || t : 0;
    if (o.quiet && t - o.quiet > 4) {
      o.s.stop();
      o.s.disconnect();
      o.p.disconnect();
      delete layers[k];
    }
  };
  /** A sound that is heard once. */
  const once = (k, vol, pan = 0, rate = 1, wet = 0.4, delay = 0) => {
    const D = ask();
    if (!D || vol < 0.01) return;
    const s = D.ac.createBufferSource();
    s.buffer = buffer(D.ac, k);
    s.playbackRate.value = rate;
    const g = D.ac.createGain();
    g.gain.value = vol;
    const p = D.ac.createStereoPanner?.() || D.ac.createGain();
    if (p.pan) p.pan.value = clamp(pan, -0.9, 0.9);
    const w = D.ac.createGain();
    w.gain.value = wet;
    s.connect(g).connect(p).connect(D.master);
    g.connect(w).connect(D.room);
    s.start(D.ac.currentTime + delay);
  };
  /** A bird: a few quick notes that slide. */
  const bird = (vol, pan) => {
    const D = ask();
    if (!D) return;
    const f0 = 2300 + Math.random() * 1900;
    const n = 2 + Math.floor(Math.random() * 5);
    const step = 0.07 + Math.random() * 0.09;
    const up = Math.random() < 0.5 ? 1.25 : 0.78;
    const p = D.ac.createStereoPanner?.() || D.ac.createGain();
    if (p.pan) p.pan.value = clamp(pan, -0.9, 0.9);
    p.connect(D.master);
    p.connect(D.room);
    for (let i = 0; i < n; i++) {
      const t = D.ac.currentTime + 0.02 + i * step;
      const o = D.ac.createOscillator();
      const g = D.ac.createGain();
      const f = f0 * (1 + (i % 3) * 0.06);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * up, t + step * 0.7);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t + step * 0.85);
      o.connect(g).connect(p);
      o.start(t);
      o.stop(t + step);
    }
  };
  /** Nothing more is heard of the place: the race is over. */
  const hush = () => {
    for (const k of Object.keys(layers)) loop(k, 0);
  };
  /** Build what a track will need while it is loaded, not in the middle of the race. */
  const prepare = (names) => {
    const D = ask();
    if (D) for (const k of names) if (MAKE[k]) buffer(D.ac, k);
  };
  return { loop, once, bird, hush, prepare, MAKE, RATE };
}
