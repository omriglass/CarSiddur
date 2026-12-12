import { createRenderer, rgb } from "./gl.js";
import { TRACKS, buildTrack, angDiff } from "./track.js";
import { CARS, FEEL, DT, newCar, stepCar, botInput } from "./sim.js";
import { buildWorld, buildBits } from "./meshes.js";
import { buildCarModel, drawCarModel } from "./carkit.js";
import { FLAGS, flagCanvas, loadFlags } from "./flags.js";
import megane from "./cars/megane.js"; import mazda2 from "./cars/mazda2.js"; import p2008 from "./cars/p2008.js"; import focus from "./cars/focus.js"; import arkana from "./cars/arkana.js"; import combo from "./cars/combo.js"; import tiggo8 from "./cars/tiggo8.js";
import * as A from "./audio.js";

const $ = (id) => document.getElementById(id), stage = $("stage"), Q = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("kart." + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("kart." + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const touch = matchMedia("(pointer: coarse)").matches;
const CAM = { dist: 8.2, height: 3.7, ahead: 7, lag: 6.5, fov: 0.98 };
const F = { ...FEEL, ...(Q.has("tune") ? store.get("feel", {}) : {}) };
const env = { fog: rgb(0xf3e3c6), skyTop: rgb(0xbfe0ea), skyLow: rgb(0xf3e3c6), shade: [0.93, 0.93, 1], fogN: 120, fogF: 400 };

const trackId = "mat1", T = buildTrack(TRACKS[trackId]);
let R; try { R = createRenderer($("gl")); } catch { $("msg").className = "small"; $("msg").textContent = "המכשיר לא תומך בתלת־ממד"; }
const world = buildWorld(R, T), M = buildBits(R), MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8 };
const models = Object.fromEntries(CARS.map((c) => [c.id, buildCarModel(R, MODELS[c.model], c.name)])); loadFlags(R);

// ---------- the stage: always sideways ----------
const S = { w: 0, h: 0, turned: false, q: 1 };
function layout() {
  const W = innerWidth, H = innerHeight; S.turned = touch && H > W; S.w = S.turned ? H : W; S.h = S.turned ? W : H;
  stage.style.width = S.w + "px"; stage.style.height = S.h + "px";
  stage.style.transform = S.turned ? `translate(${W}px,0) rotate(90deg)` : "none";
  // notch: top of an upright phone is the left side of the stage
  const sr = S.turned ? "env(safe-area-inset-bottom)" : "env(safe-area-inset-right)", sl = S.turned ? "env(safe-area-inset-top)" : "env(safe-area-inset-left)";
  stage.style.setProperty("--sr", `calc(${sr} + 10px)`); stage.style.setProperty("--sl", `calc(${sl} + 10px)`);
  R.resize(S.w, S.h, S.q);
}
addEventListener("resize", layout); layout();
const toStage = (e) => (S.turned ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });

// ---------- input ----------
const inp = { steer: 0, drift: false, brake: false }, keys = new Set(); let steerId = null, steer0 = 0, driftIds = new Set(), touchSteer = 0;
const RANGE = 58;
stage.addEventListener("pointerdown", (e) => {
  A.unlock(); if (G.mode !== "race" || e.target.closest("button,#tune")) return; e.preventDefault();
  const p = toStage(e);
  if (p.x < S.w / 2 && steerId === null) { steerId = e.pointerId; steer0 = p.x; touchSteer = 0; const pad = $("pad"); pad.style.display = "block"; pad.style.left = p.x + "px"; pad.style.top = p.y + "px"; knob(); }
  else if (p.x >= S.w / 2) driftIds.add(e.pointerId);
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== steerId) return; const x = toStage(e).x; let d = x - steer0;
  if (Math.abs(d) > RANGE) { steer0 = x - Math.sign(d) * RANGE; d = Math.sign(d) * RANGE; } // the centre follows the thumb
  const u = d / RANGE; touchSteer = Math.sign(u) * Math.pow(Math.abs(u), 1.25); knob();
});
const up = (e) => { driftIds.delete(e.pointerId); if (e.pointerId === steerId) { steerId = null; touchSteer = 0; $("pad").style.display = "none"; } };
addEventListener("pointerup", up); addEventListener("pointercancel", up); addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", () => { keys.clear(); driftIds.clear(); steerId = null; touchSteer = 0; $("pad").style.display = "none"; });
const knob = () => { $("knob").style.transform = `translateX(${touchSteer * 50}px)`; };
addEventListener("keydown", (e) => {
  if (/^Arrow|^Space$/.test(e.code)) e.preventDefault(); if (e.repeat) return; A.unlock(); keys.add(e.code);
  if (G.mode === "menu" && /^Arrow(Left|Right)$/.test(e.code)) pick(e.code === "ArrowLeft" ? 1 : -1);
  if (e.code === "Enter") { if (G.mode === "menu") start(); else if (G.mode === "end") start(); } if (e.code === "Escape" && G.mode !== "menu") menu();
});
addEventListener("keyup", (e) => keys.delete(e.code));
function readInput() {
  const l = keys.has("ArrowLeft") || keys.has("KeyA"), r = keys.has("ArrowRight") || keys.has("KeyD");
  inp.steer = l || r ? (r ? 1 : 0) - (l ? 1 : 0) : touchSteer;
  inp.drift = driftIds.size > 0 || keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight"); inp.brake = keys.has("ArrowDown") || keys.has("KeyS");
  return inp;
}

// ---------- race ----------
const G = { mode: "menu", car: clamp(store.get("car", 3), 0, CARS.length - 1), me: null, prev: null, ghost: null, rec: [], count: 0, acc: 0, parts: [], cam: { x: 0, z: 0, a: 0, fov: CAM.fov }, t: 0, auto: Q.has("auto"), mem: {} };
const REC = 6; // a ghost sample every 6 steps = 10 a second
const bestKey = () => `best.${trackId}`;
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;

/** The first opponent, until there is a best run of your own: a decent bot drives the race in advance. */
function botGhost() { const c = newCar(T, CARS[3]), m = {}, pts = []; let n = 0; while (!c.done && c.t < 300) { if (n++ % REC === 0) pts.push(pt(c)); stepCar(c, botInput(c, T, 0.3, m), T); } pts.push(pt(c)); return { car: 3, time: c.t, pts, bot: true }; }
const pt = (c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.th.toFixed(3), +c.prog.toFixed(1)];
function setMode(m) { G.mode = m; stage.className = m === "race" ? "race" : m === "end" ? "race end" : "menu"; if (m !== "race") { A.motor(0, false); $("pad").style.display = "none"; steerId = null; touchSteer = 0; driftIds.clear(); } }
function start() {
  G.me = newCar(T, CARS[G.car]); G.prev = { ...G.me }; G.ghost = store.get(bestKey(), null) || botGhost(); G.rec = []; G.n = 0; G.count = 3.2; G.lastCount = 4; G.acc = 0; G.parts = []; G.mem = {}; G.gapT = 0;
  G.cam.a = G.me.th; camera(1, G.me, 1); setMode("race"); $("gap").textContent = G.ghost.bot ? "הצל: סיבוב היכרות" : "הצל: השיא שלך"; $("gap").className = "tag hud"; store.set("car", G.car);
}
function finish() {
  const c = G.me, old = store.get(bestKey(), null), best = !old || c.t < old.time; G.rec.push(pt(c));
  if (best && !G.auto) store.set(bestKey(), { car: G.car, time: c.t, pts: G.rec, feel: undefined });
  const d = G.ghost.time - c.t;
  $("eT").textContent = best ? "שיא חדש!" : d > 0 ? "ניצחון על הצל" : "הצל ניצח";
  $("eP").innerHTML = `זמן: <bdi dir="ltr">${fmt(c.t)}</bdi> · ההקפה הכי טובה: <bdi dir="ltr">${fmt(Math.min(...c.laps))}</bdi><br>${d > 0 ? "לפני" : "אחרי"} הצל ב־<bdi dir="ltr">${Math.abs(d).toFixed(2)}</bdi> שניות`;
  setTimeout(() => { if (G.mode === "race" && G.me === c) setMode("end"); }, 1300);
}
function say(t, ms = 900, small = false) { $("msg").textContent = t; $("msg").className = small ? "small" : ""; clearTimeout(say.t); say.t = setTimeout(() => ($("msg").textContent = ""), ms); }

function step() {
  const c = G.me; G.prev = { ...c };
  if (c.done) { stepCar(c, botInput(c, T, 0.3, G.mem), T, F); return; }
  if (G.n++ % REC === 0) G.rec.push(pt(c));
  for (const e of stepCar(c, G.auto ? botInput(c, T, 1, G.mem) : readInput(), T, F)) {
    A.sfx[e]?.();
    if (e === "lap") say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e === "finish") { say("סיום!", 1300); finish(); }
    if (e.startsWith("boost")) for (let i = 0; i < 10; i++) puff(c, 1, 0xffd27a);
    if (e === "bump") { G.shake = 0.25; navigator.vibrate?.(25); }
  }
  if (c.drift && G.n % 3 === 0) puff(c, 0.6, c.level === 2 ? 0xff5d8f : c.level === 1 ? 0xffb43a : 0xe9e6e0);
  else if (c.boost > 0 && G.n % 2 === 0) puff(c, 0.7, 0xffc04d);
  else if (c.rug && c.v > 8 && G.n % 5 === 0) puff(c, 0.6, 0x9cc47c);
}
function puff(c, s, col) { const side = Math.random() < 0.5 ? -1 : 1, th = c.th; G.parts.push({ x: c.x - Math.sin(th) * 1.9 - Math.cos(th) * side * 0.8, z: c.z - Math.cos(th) * 1.9 + Math.sin(th) * side * 0.8, y: 0.3, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, t: 0.45, s, tint: rgb(col) }); if (G.parts.length > 70) G.parts.shift(); }
function ghostAt(t) { const p = G.ghost.pts, u = clamp(t / (REC * DT), 0, p.length - 1), i = Math.min(p.length - 2, Math.floor(u)), a = p[i], b = p[i + 1], f = u - i; return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), th: a[2] + angDiff(b[2], a[2]) * f, prog: lerp(a[3], b[3], f) }; }
function ghostTimeAt(prog) { const p = G.ghost.pts; let a = 0, b = p.length - 1; while (a < b) { const m = (a + b) >> 1; if (p[m][3] < prog) a = m + 1; else b = m; } const q = p[Math.max(0, a - 1)], r = p[a]; return (Math.max(0, a - 1) + (r[3] > q[3] ? clamp((prog - q[3]) / (r[3] - q[3]), 0, 1) : 0)) * REC * DT; }

// ---------- drawing ----------
function camera(dt, c, snap = 0) {
  const K = G.cam, aim = c.th + angDiff(c.mv, c.th) * 0.55;
  K.a += angDiff(aim, K.a) * (snap || 1 - Math.exp(-CAM.lag * dt));
  const fast = clamp((c.v - 20) / 22, 0, 1), fov = CAM.fov + 0.1 * fast + (c.boost > 0 ? 0.12 : 0); K.fov += (fov - K.fov) * Math.min(1, dt * 5);
  G.shake = Math.max(0, (G.shake || 0) - dt); const sh = (G.shake || 0) * 1.4;
  const x = c.x - Math.sin(K.a) * CAM.dist, z = c.z - Math.cos(K.a) * CAM.dist;
  return { pos: [x + (Math.random() - 0.5) * sh, CAM.height + (Math.random() - 0.5) * sh, z], target: [c.x + Math.sin(K.a) * CAM.ahead, 1.2, c.z + Math.cos(K.a) * CAM.ahead], fov: K.fov };
}
const hex = (c) => "#" + c.toString(16).padStart(6, "0");
const SIN = Math.sin;
const SIZE = 0.92, lightEnv = { ...env, fogN: 16, fogF: 34 }; // one scale for all cars: the toys are as different in size as the real ones
const shadow = (m, o) => R.draw(M.shadow, { y: 0.06, alpha: 0.32, outline: false, gloss: 0, sx: (m.spec.halfW + 0.38) * SIZE, sz: (m.len / 2 + 0.3) * SIZE, ...o });
function drawCar(c, spec, o = {}) {
  const m = models[spec.id], hop = c.hop ? SIN((0.22 - c.hop) / 0.22 * Math.PI) * 0.55 : 0, yaw = c.th - (c.drift || 0) * 0.28, roll = (c.st || 0) * (c.drift ? 0.1 : 0.05);
  if (o.ghost) { R.draw(m.body, { x: c.x, z: c.z, yaw, s: SIZE, alpha: o.alpha, outline: false, paint: m.paint, tint: rgb(spec.color) }); return; }
  shadow(m, { x: c.x, z: c.z, yaw }); G.spin = ((G.spin || 0) + c.v * o.dt * 2.2) % 6.2832;
  drawCarModel(R, m, { x: c.x, y: hop, z: c.z, yaw, roll, s: SIZE, color: spec.color, flag: o.flag, steer: -(c.st || 0), spin: G.spin, t: G.t, wind: clamp(c.v / 30, 0, 1.3) });
}
/** The car picker: the chosen car turns on a table, its neighbours wait beside it at the same scale. */
const SHOW = { at: 0, to: 0, yaw: CARS.map(() => -0.5) }, n8 = CARS.length;
function drawPicker(dt) {
  SHOW.at += (SHOW.to - SHOW.at) * (1 - Math.exp(-9 * dt)); if (Math.abs(SHOW.to - SHOW.at) < 0.002) SHOW.at = SHOW.to;
  R.begin({ pos: [0, 2.5, 11.5], target: [0, 0.62, 0], fov: 0.37 }, lightEnv); R.draw(M.floor, { outline: false, weave: true });
  R.draw(M.table, { yaw: SHOW.yaw[G.car], outline: false, gloss: 0.2 });
  CARS.forEach((spec, i) => {
    const off = ((((i - SHOW.at + n8 / 2) % n8) + n8) % n8) - n8 / 2; if (Math.abs(off) > 1.6) return;
    const m = models[spec.id], on = i === G.car, near = clamp(1 - Math.abs(off), 0, 1);
    SHOW.yaw[i] = on ? SHOW.yaw[i] - dt * 0.45 : SHOW.yaw[i] + angDiff(off > 0 ? 0.6 : -0.6, SHOW.yaw[i]) * (1 - Math.exp(-6 * dt));
    const x = -off * 5, y = 0.25 * clamp(near * 2, 0, 1), z = -1.6 * (1 - near), yaw = SHOW.yaw[i];
    shadow(m, { x, y: y + 0.02, z, yaw }); drawCarModel(R, m, { x, y, z, yaw, s: SIZE, color: spec.color, flag: on ? G.flag : null, t: G.t, wind: 0.25 });
  });
}
function draw(dt) {
  if (G.mode === "menu") { drawPicker(dt); return; }
  let c = G.me, cam; { const u = G.acc / DT, a = G.prev; c = { ...c, x: lerp(a.x, c.x, u), z: lerp(a.z, c.z, u), th: a.th + angDiff(c.th, a.th) * u, mv: a.mv + angDiff(c.mv, a.mv) * u }; cam = camera(dt, c); }
  R.begin(cam, env);
  R.draw(world.floor, { outline: false, gloss: 0 }); R.draw(world.ground, { outline: false, weave: true }); R.draw(world.deco, { outline: false, gloss: 0.4 });
  R.draw(world.bar, { x: world.gate.x, z: world.gate.z, yaw: world.gate.th, outline: false });
  {
    drawCar(c, c.spec, { flag: G.flag, dt });
    for (const p of G.parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; R.draw(M.puff, { x: p.x, y: p.y, z: p.z, s: p.s * (0.25 + (0.45 - p.t) * 1.3), tint: p.tint, alpha: clamp(p.t * 2.4, 0, 1), outline: false, gloss: 0 }); }
    G.parts = G.parts.filter((p) => p.t > 0);
    const g = ghostAt(c.t), near = Math.hypot(g.x - c.x, g.z - c.z); drawCar(g, CARS[G.ghost.car], { ghost: true, alpha: clamp(near / 14, 0.12, 0.45) });
  }
}
const map = $("map"), mc = map.getContext("2d"), MB_ = world.box, ms = Math.min(204 / (MB_.x1 - MB_.x0), 156 / (MB_.z1 - MB_.z0));
// x grows to the left when looking along +z, so the map mirrors x to match what the driver sees
const mp = (x, z) => [112 - (x - (MB_.x0 + MB_.x1) / 2) * ms, 88 - (z - (MB_.z0 + MB_.z1) / 2) * ms];
function drawMap() {
  mc.clearRect(0, 0, 224, 176); mc.beginPath(); T.pts.forEach((p, i) => { const [x, y] = mp(p.x, p.z); if (i) mc.lineTo(x, y); else mc.moveTo(x, y); }); mc.closePath(); mc.lineJoin = "round";
  mc.lineWidth = 15; mc.strokeStyle = "#2a2320"; mc.stroke(); mc.lineWidth = 9; mc.strokeStyle = "#fffaf0"; mc.stroke();
  const dot = (o, col, r) => { const [x, y] = mp(o.x, o.z); mc.beginPath(); mc.arc(x, y, r, 0, 7); mc.fillStyle = col; mc.fill(); mc.lineWidth = 3; mc.strokeStyle = "#2a2320"; mc.stroke(); };
  dot(ghostAt(G.me.t), "#b9b1a4", 8); dot(G.me, hex(G.flag.color), 11);
}
function hud() {
  const c = G.me; $("lap").textContent = `הקפה ${Math.min(Math.max(1, c.lap), T.laps)} מתוך ${T.laps}`; $("time").textContent = fmt(c.t); $("speed").textContent = Math.round(c.v * 3.6);
  $("drift").className = "hud" + (inp.drift ? " on" : "") + (c.level ? " l" + c.level : "");
  if (!c.done && c.t > 3 && G.t - G.gapT > 0.3) { G.gapT = G.t; const d = c.t - ghostTimeAt(c.prog), el = $("gap"); el.textContent = `${d <= 0 ? "לפני" : "אחרי"} הצל ב־${Math.abs(d).toFixed(1)} שנ׳`; el.className = "tag hud " + (d <= 0 ? "good" : "bad"); }
  if (c.wrong > 1.2) say("הפוך!", 400); drawMap();
}

// ---------- loop ----------
let last = performance.now(), slow = 0, fast = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; G.t += dt;
  if (G.mode === "race" || G.mode === "end") {
    if (G.count > 0) { G.count -= dt; const n = Math.ceil(G.count); if (n !== G.lastCount) { G.lastCount = n; if (n > 0) { say(String(n), 900); A.sfx.count(); } else { say("סעו!", 800); A.sfx.go(); } } }
    if (G.count <= 0) { G.acc += dt; while (G.acc >= DT) { G.acc -= DT; step(); } }
    const c = G.me; A.motor(c.v, G.mode === "race", !!c.drift, c.rug, c.boost > 0); hud();
  }
  // resolution gives way before the frame rate does; before drawing, because a resize empties the picture
  if (!document.hidden && dt < 0.1) { if (dt > 1 / 48) { slow++; fast = 0; } else { slow = Math.max(0, slow - 0.5); fast++; } if (slow > 40 && S.q > 0.5) { S.q = Math.max(0.5, S.q - 0.15); slow = 0; layout(); } }
  draw(dt);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) A.motor(0, false); });

// ---------- menu ----------
function menu() { setMode("menu"); $("mute").textContent = A.isMuted() ? "סאונד כבוי" : "סאונד פועל"; $("how").textContent = touch ? "הגז אוטומטי. שמאל: גוררים כדי לפנות. ימין: מחזיקים בפנייה להחלקה, ומשחררים לדחיפה." : "חיצים לפנייה, רווח בפנייה להחלקה ושחרור לדחיפה. הגז אוטומטי."; }
const flagOf = (i) => FLAGS.find((f) => f.id === store.get("flag", null)) || FLAGS.find((f) => f.id === CARS[i].flag);
for (const f of FLAGS) { const b = document.createElement("button"), c = flagCanvas(f, 96, 64); b.setAttribute("aria-label", f.name); b.append(c); b.onclick = () => { store.set("flag", f.id); pick(0); }; $("flags").append(b); }
const bar = (n, v) => `<span>${n}<u style="--w:${v * 20}%"></u></span>`;
/** d: 1 = the car waiting on the left, -1 = the one on the right */
function pick(d) {
  SHOW.to += d; G.car = (((G.car + d) % n8) + n8) % n8; const c = CARS[G.car], m = models[c.id]; G.flag = flagOf(G.car); store.set("car", G.car);
  $("name").innerHTML = `${c.name}<small>אורך ${m.len.toFixed(1)} מ׳ · גובה ${m.high.toFixed(1)} מ׳</small>`;
  $("stats").innerHTML = bar("מהירות", c.speed) + bar("תאוצה", c.accel) + bar("פניות", c.handling) + bar("משקל", c.weight);
  [...$("flags").children].forEach((b, i) => b.classList.toggle("sel", FLAGS[i] === G.flag));
}
SHOW.at = SHOW.to = G.car; pick(0); $("next").onclick = () => pick(1); $("prev").onclick = () => pick(-1);
let swipe = null; $("menu").addEventListener("pointerdown", (e) => { swipe = e.target.closest("button") ? null : toStage(e).x; });
addEventListener("pointerup", (e) => { if (swipe === null) return; const d = toStage(e).x - swipe; swipe = null; if (G.mode === "menu" && Math.abs(d) > 40) pick(d > 0 ? 1 : -1); });
$("go").onclick = start; $("again").onclick = start; $("back").onclick = menu; $("quit").onclick = menu; $("mute").onclick = () => { A.unlock(); A.setMuted(!A.isMuted()); menu(); };

// ---------- tuning panel (?tune=1) ----------
if (Q.has("tune")) {
  const box = $("tune"), RG = { top: [15, 50], accel: [5, 40], turn: [0.8, 3], steerIn: [3, 25], grip: [2, 20], driftGrip: [1, 9], driftTurn: [0.9, 2], driftHold: [0, 0.7], charge1: [0.3, 2], charge2: [0.8, 4], boost1: [0.2, 2], boost2: [0.4, 3], boostTop: [1, 1.8], boostPull: [15, 90], rug: [0.2, 1] }, CG = { dist: [4, 16], height: [1.5, 10], ahead: [0, 20], lag: [2, 16], fov: [0.6, 1.4] };
  Object.assign(CAM, store.get("cam", {}));
  const rows = (o, rg, save) => Object.entries(rg).forEach(([k, [a, b]]) => { const l = document.createElement("label"); l.innerHTML = `<span>${k}</span><input type="range" min="${a}" max="${b}" step="${(b - a) / 200}" value="${o[k]}"><output>${(+o[k]).toFixed(2)}</output>`; l.querySelector("input").oninput = (e) => { o[k] = +e.target.value; l.querySelector("output").textContent = o[k].toFixed(2); save(); }; box.append(l); });
  rows(F, RG, () => store.set("feel", F)); rows(CAM, CG, () => store.set("cam", CAM));
  const reset = document.createElement("button"); reset.textContent = "reset all"; reset.onclick = () => { localStorage.removeItem("kart.feel"); localStorage.removeItem("kart.cam"); location.reload(); };
  const out = document.createElement("textarea"); out.readOnly = true; out.style.cssText = "width:100%;height:90px;user-select:text;-webkit-user-select:text"; const show = document.createElement("button"); show.textContent = "show values"; show.onclick = () => { out.value = JSON.stringify({ F, CAM }, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v)); out.select(); };
  box.append(reset, show, out); $("tuneBtn").style.display = "block"; $("tuneBtn").onclick = () => box.classList.toggle("open");
}
window.__kart = { G, T, S, F, CAM, start, R };
menu(); requestAnimationFrame(frame);
