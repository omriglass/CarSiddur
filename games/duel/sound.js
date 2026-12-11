// Synthesized mechanical sounds (Web Audio). No samples, works offline.
let recent = [];
let ctx = null, noise = null, last = 0;
let muted = localStorage.getItem("duel.muted") === "1";
export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem("duel.muted", m ? "1" : "0"); }
export function unlock() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function burst(freq, dur, gain, type = "highpass", q = 0.7, when = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  src.connect(f); f.connect(g); g.connect(ctx.destination);
  src.start(t, Math.random() * 0.3, dur + 0.02);
}
function tone(freq, dur, gain, type = "square", when = 0, slide = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
export function click() {
  const n = performance.now(); if (n - last < 40) return; last = n;
  recent = recent.filter((x) => n - x < 400); if (recent.length >= 6) return; recent.push(n);
  burst(1800 + Math.random() * 1500, 0.022, (0.07 + Math.random() * 0.05) * (recent.length > 3 ? 0.5 : 1));
}
export const thunk = () => { burst(400, 0.12, 0.35, "lowpass"); tone(95, 0.12, 0.25, "sine", 0, 60); };
export const buzz = () => { tone(120, 0.18, 0.12, "square"); tone(113, 0.18, 0.1, "square"); };
export const combo = () => { [0, 0.07, 0.14].forEach((w, i) => { burst(2500, 0.03, 0.12, "highpass", 0.7, w); tone(520 * (1 + i * 0.25), 0.1, 0.06, "triangle", w); }); };
export const warn = () => { tone(440, 0.12, 0.08, "triangle"); tone(330, 0.18, 0.08, "triangle", 0.13); };
export const tick = () => tone(900, 0.03, 0.04, "square");
export const hit = () => { burst(200, 0.25, 0.4, "lowpass"); tone(70, 0.3, 0.3, "sawtooth", 0, 40); };
export const fanfare = (win) => { const n = win ? [392, 494, 587, 784] : [330, 277, 233, 196]; n.forEach((f, i) => tone(f, 0.18, 0.09, "triangle", i * 0.14)); };
