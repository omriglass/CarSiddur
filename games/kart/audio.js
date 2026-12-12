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
  nitro: () => { tone(120, 0.9, "sawtooth", 0.2, 700); tone(240, 0.5, "square", 0.06, 500); }, fuel: () => { tone(520, 0.09, "sine", 0.25, 160); tone(780, 0.12, "sine", 0.25, 160, 0.08); }, wrong: () => [0, 0.13, 0.3].forEach((d) => tone(110, 0.1, "sawtooth", 0.25, -50, d)),
  urea: () => [600, 900, 1200].forEach((f, i) => tone(f, 0.1, "sine", 0.2, 0, i * 0.06)), box: () => tone(300, 0.12, "triangle", 0.3, -140), item: () => { tone(880, 0.1, "triangle", 0.25); tone(1175, 0.16, "triangle", 0.25, 0, 0.09); }, use: () => tone(420, 0.14, "triangle", 0.25, 260),
  hit: () => { tone(220, 0.5, "sawtooth", 0.28, -170); tone(90, 0.3, "square", 0.25, -40); }, knock: () => tone(150, 0.09, "square", 0.16, -60), saved: () => tone(700, 0.25, "triangle", 0.3, -300), flash: () => { tone(2400, 0.05, "square", 0.12); tone(1700, 0.2, "sine", 0.15, -900, 0.05); }, mud: () => tone(160, 0.3, "sawtooth", 0.2, -110), swap: () => { tone(300, 0.3, "sine", 0.28, 700); tone(1000, 0.3, "sine", 0.2, -700); }, smoke: () => [0, 0.2].forEach((d) => tone(330, 0.12, "square", 0.12, 0, d)),
};
