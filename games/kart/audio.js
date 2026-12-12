// Everything is synthesised: a soft toy motor, a drift hiss, and short effects.
let ac = null, master, eng, engG, hiss, hissG, noiseBuf, muted = localStorage.getItem("kart.mute") === "1";
export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem("kart.mute", m ? "1" : "0"); if (master) master.gain.value = m ? 0 : 0.5; }
export function unlock() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  eng = ac.createOscillator(); eng.type = "triangle"; const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; engG = ac.createGain(); engG.gain.value = 0; eng.connect(f).connect(engG).connect(master); eng.start();
  hiss = ac.createBufferSource(); hiss.buffer = noiseBuf; hiss.loop = true; const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.8; hissG = ac.createGain(); hissG.gain.value = 0; hiss.connect(bp).connect(hissG).connect(master); hiss.start();
}
export function motor(v, on, drift, rug, boost) {
  if (!ac) return; const t = ac.currentTime;
  eng.frequency.setTargetAtTime(60 + v * 5.2 + (boost ? 40 : 0), t, 0.06); engG.gain.setTargetAtTime(on ? 0.16 : 0, t, 0.08);
  hissG.gain.setTargetAtTime(on ? (drift ? 0.16 : rug ? 0.1 : 0) : 0, t, 0.05);
}
function tone(f, dur, type, vol, slide = 0, delay = 0) { if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02); }
export const sfx = {
  hop: () => tone(260, 0.08, "sine", 0.2, 120), charge1: () => tone(660, 0.12, "sine", 0.22, 200), charge2: () => { tone(880, 0.1, "sine", 0.22, 200); tone(1320, 0.14, "sine", 0.2, 0, 0.07); },
  boost1: () => tone(200, 0.4, "sawtooth", 0.16, 500), boost2: () => tone(200, 0.7, "sawtooth", 0.2, 900), bump: () => tone(130, 0.16, "square", 0.22, -80),
  lap: () => [0, 1].forEach((i) => tone([660, 990][i], 0.16, "triangle", 0.3, 0, i * 0.1)), finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, "triangle", 0.3, 0, i * 0.12)),
  count: () => tone(440, 0.14, "triangle", 0.35), go: () => tone(880, 0.4, "triangle", 0.35),
};
