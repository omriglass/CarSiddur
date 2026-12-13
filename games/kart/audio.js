// Everything is synthesised: an engine with gears, a drift hiss, and short effects.
let ac = null, master, eng, eng2, engF, engG, hiss, hissG, noiseBuf, muted = localStorage.getItem("kart.mute") === "1";
export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem("kart.mute", m ? "1" : "0"); if (master) master.gain.value = m ? 0 : 0.5; }
export function unlock() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  eng = ac.createOscillator(); eng.type = "sawtooth"; eng2 = ac.createOscillator(); eng2.type = "square"; engF = ac.createBiquadFilter(); engF.type = "lowpass"; engF.frequency.value = 500; engF.Q.value = 2; engG = ac.createGain(); engG.gain.value = 0; const low = ac.createGain(); low.gain.value = 0.55; eng.connect(engF); eng2.connect(low).connect(engF); engF.connect(engG).connect(master); eng.start(); eng2.start();
  hiss = ac.createBufferSource(); hiss.buffer = noiseBuf; hiss.loop = true; const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.8; hissG = ac.createGain(); hissG.gain.value = 0; hiss.connect(bp).connect(hissG).connect(master); hiss.start();
}
export function motor(v, on, drift, rug, boost) {
  if (!ac) return; const t = ac.currentTime;
  const gear = Math.min(4, Math.floor(v / 8)), f = 58 + gear * 9 + (v - gear * 8) * 6.5 + (boost ? 26 : 0); // revs climb in each gear and drop at the change
  eng.frequency.setTargetAtTime(f, t, 0.05); eng2.frequency.setTargetAtTime(f / 2, t, 0.05); engF.frequency.setTargetAtTime(320 + f * 3.2 + (boost ? 900 : 0), t, 0.08); engG.gain.setTargetAtTime(on ? 0.11 : 0, t, 0.08);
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
  hit: () => { tone(220, 0.5, "sawtooth", 0.28, -170); tone(90, 0.3, "square", 0.25, -40); }, knock: () => tone(150, 0.09, "square", 0.16, -60), saved: () => tone(700, 0.25, "triangle", 0.3, -300), flash: () => { tone(2400, 0.05, "square", 0.12); tone(1700, 0.2, "sine", 0.15, -900, 0.05); }, perfect: () => [900, 1350, 1800].forEach((f, i) => tone(f, 0.18, "sine", 0.28, 0, i * 0.06)), swallow: () => tone(500, 0.3, "sine", 0.3, -380), dodge: () => tone(620, 0.16, "sine", 0.22, 500), no: () => tone(140, 0.12, "square", 0.14), score: () => { tone(740, 0.09, "triangle", 0.26); tone(1110, 0.16, "triangle", 0.26, 0, 0.08); }, warn: () => [0, 0.12, 0.24].forEach((d) => tone(1250, 0.07, "square", 0.13, 0, d)), boom: () => { tone(90, 0.5, "sawtooth", 0.3, -50); },
  fanfare: () => [[392, 0], [392, 0.16], [392, 0.32], [523, 0.48], [466, 0.8], [523, 0.98], [659, 1.2], [784, 1.45]].forEach(([f, d], i) => { const l = i > 6 ? 1.1 : 0.24; tone(f, l, "sawtooth", 0.13, 0, d); tone(f * 1.5, l, "triangle", 0.12, 0, d); tone(f / 2, l, "square", 0.07, 0, d); }),
  // the special powers
  power: () => [0, 0.05, 0.1, 0.16].forEach((d, i) => tone([392, 523, 659, 988][i], 0.35, "sawtooth", 0.11, 0, d)), land: () => { tone(70, 0.8, "sawtooth", 0.4, -40); tone(45, 0.9, "square", 0.22, -15); }, slowed: () => tone(700, 1.1, "sine", 0.28, -620), swarm: () => [0, 0.07, 0.14, 0.21].forEach((d) => tone(1500, 0.06, "triangle", 0.2, 500, d)), shaken: () => tone(500, 0.15, "triangle", 0.28, 900), eaten: () => { tone(900, 0.5, "sawtooth", 0.2, -850); tone(120, 0.35, "sine", 0.35, 500, 0.45); }, warp: () => { tone(220, 0.35, "sine", 0.3, 1600); tone(1800, 0.4, "triangle", 0.16, -1200, 0.2); }, loose: () => tone(95, 0.35, "square", 0.25, -40), down: () => tone(110, 0.25, "square", 0.22, -60),
  sling: () => { tone(180, 0.5, "sawtooth", 0.13, 620); tone(900, 0.3, "sine", 0.12, 700, 0.05); }, close: () => { tone(740, 0.2, "triangle", 0.2, 420); }, horn: (near = 1) => { for (const f of [392, 494]) tone(f, 0.42, "sawtooth", 0.1 * near, -22); },
  wipe: () => { tone(310, 0.3, "triangle", 0.07, 90); tone(120, 0.4, "sine", 0.12, 40); },
  out: () => { tone(240, 0.3, "square", 0.2, 420); tone(90, 0.25, "square", 0.25, -30, 0.1); },
  mud: () => tone(160, 0.3, "sawtooth", 0.2, -110), swap: () => { tone(300, 0.3, "sine", 0.28, 700); tone(1000, 0.3, "sine", 0.2, -700); }, smoke: () => [0, 0.2].forEach((d) => tone(330, 0.12, "square", 0.12, 0, d)),
};
