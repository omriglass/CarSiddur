// Soft synthesized sounds. Nothing is loaded; everything is made from oscillators.
let ctx = null, master = null, muted = localStorage.getItem("roads_mute") === "1";
const PENT = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];

export function unlock() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem("roads_mute", muted ? "1" : "0");
  if (master) master.gain.value = muted ? 0 : 0.5;
}
function tone(freq, { type = "triangle", dur = 0.4, vol = 0.18, delay = 0, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
let lastPluck = 0;
export function pluck() {
  if (!ctx) return;
  const now = performance.now();
  if (now - lastPluck < 70) return;
  lastPluck = now;
  tone(PENT[Math.floor(Math.random() * PENT.length)], { dur: 0.5, vol: 0.16 });
}
export const draw = () => tone(196, { type: "sine", dur: 0.06, vol: 0.05 });
export const erase = () => tone(150, { type: "square", dur: 0.08, vol: 0.04 });
export const nope = () => tone(110, { type: "square", dur: 0.14, vol: 0.06, slide: 0.8 });
// a ticking clock while a ring is filling up: tick, tock, and louder as it gets worse (0..1)
let tock = false;
export const tick = (level) => {
  tock = !tock;
  const f = tock ? 1150 : 1500, v = 0.1 + 0.16 * level;
  tone(f, { type: "square", dur: 0.035, vol: v * 0.5, slide: 0.6 }); tone(f * 2.1, { type: "triangle", dur: 0.025, vol: v });
};
export const newDest = () => { tone(392, { dur: 0.35 }); tone(587.3, { dur: 0.5, delay: 0.12 }); };
export const upgrade = () => { tone(329.6, { dur: 0.3 }); tone(440, { dur: 0.3, delay: 0.1 }); tone(659.3, { dur: 0.6, delay: 0.2 }); };
export const over = () => { tone(293.7, { dur: 0.7, slide: 0.5, vol: 0.2 }); tone(220, { dur: 1.0, delay: 0.25, slide: 0.5, vol: 0.2 }); };
export const build = (n = 1) => { tone(PENT[Math.min(7, n)], { dur: 0.22, vol: 0.14 }); tone(PENT[Math.min(7, n) + 0] * 1.5, { dur: 0.3, vol: 0.08, delay: 0.06 }); };
export const remove = () => { tone(420, { type: "triangle", dur: 0.22, vol: 0.14, slide: 0.45 }); };
