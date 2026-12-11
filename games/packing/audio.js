// Procedural sound: soft clicks, a thud when something settles, a gentle low tone for a refused move, a chime on solve.
let ctx = null, muted = localStorage.getItem("packing.mute") === "1";
const ac = () => { if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); } if (ctx.state === "suspended") ctx.resume(); return ctx; };
function tone(f, t0, dur, type = "sine", vol = 0.12, f2) {
  const c = ac(); if (!c || muted) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, c.currentTime + t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, c.currentTime + t0 + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
  o.connect(g).connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + 0.05);
}
export const A = {
  get muted() { return muted; },
  setMuted(m) { muted = m; localStorage.setItem("packing.mute", m ? "1" : "0"); },
  unlock() { ac(); },
  pick() { tone(620, 0, 0.07, "triangle", 0.09); },
  drop() { tone(150, 0, 0.16, "sine", 0.2, 70); tone(900, 0, 0.04, "triangle", 0.05); },
  turn() { tone(480, 0, 0.05, "triangle", 0.08); tone(640, 0.05, 0.06, "triangle", 0.08); },
  no() { tone(220, 0, 0.14, "sine", 0.1, 180); tone(196, 0.13, 0.2, "sine", 0.09, 150); },
  chime() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.5, "sine", 0.1)); },
  star() { tone(1175, 0, 0.3, "sine", 0.08); },
};
