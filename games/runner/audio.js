// Procedural sound effects (Web Audio). Everything is created lazily on the first user gesture.
let ctx = null, master = null, engine = null, engGain = null, muted = localStorage.getItem("runner.mute") === "1";
export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem("runner.mute", m ? "1" : "0"); if (master) master.gain.value = m ? 0 : 0.5; }
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
    engine = ctx.createOscillator(); engine.type = "sawtooth"; engGain = ctx.createGain(); engGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 380;
    engine.connect(lp); lp.connect(engGain); engGain.connect(master); engine.start();
  }
  if (ctx.state === "suspended") ctx.resume();
}
/** `bad`: 0 normal, 1 low fuel (the engine sputters), 2 empty (a weak, coughing drone) */
export function engineSet(speed, on, bad = 0) {
  if (!ctx) return; const t = ctx.currentTime;
  const cut = bad === 1 && Math.random() < 0.25, wob = bad ? 1 - 0.18 * Math.random() : 1;
  engine.frequency.setTargetAtTime((48 + speed * 3.4) * (bad === 2 ? 0.6 : wob), t, 0.05);
  engGain.gain.setTargetAtTime(on ? (cut ? 0.004 : bad === 2 ? 0.025 : 0.05) : 0, t, 0.04);
}
function tone(freq, dur, type = "square", vol = 0.2, slide = 0, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.3, f = 900) {
  if (!ctx) return; const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(); s.buffer = b; const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = f; const g = ctx.createGain(); g.gain.value = vol;
  s.connect(lp); lp.connect(g); g.connect(master); s.start();
}
export const sfx = {
  pick: () => { tone(660, 0.12, "triangle", 0.25); tone(990, 0.2, "triangle", 0.25, 0, 0.08); },
  fuel: () => { tone(520, 0.08, "square", 0.12); tone(780, 0.14, "square", 0.12, 0, 0.07); },
  crash: () => { noise(0.35, 0.5, 700); tone(150, 0.3, "sawtooth", 0.25, -90); },
  hop: () => tone(300, 0.18, "sine", 0.22, 380),
  lane: () => tone(240, 0.06, "triangle", 0.08, 60),
  honk: () => { tone(330, 0.25, "square", 0.12); tone(415, 0.25, "square", 0.1); },
  arrive: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, "triangle", 0.22, 0, i * 0.1)),
  drop: () => tone(880, 0.1, "sine", 0.18, -300),
  tick: () => tone(1200, 0.05, "square", 0.1),
  win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "triangle", 0.24, 0, i * 0.11)),
  fail: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, "triangle", 0.22, 0, i * 0.16)),
  thump: () => { noise(0.3, 0.45, 500); tone(110, 0.25, "sine", 0.35, -60); },
  shutter: () => { noise(0.08, 0.5, 6000); tone(1800, 0.05, "square", 0.12); tone(300, 0.2, "sawtooth", 0.16, -200, 0.08); },
  click: () => tone(700, 0.05, "square", 0.1),
};
