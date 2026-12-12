import { createRenderer, rgb, MAT } from "./gl.js";
import { TRACKS, buildTrack, angDiff } from "./track.js";
import { CARS, FEEL, DT, hopY } from "./sim.js";
import { RULES, ITEMS, newRace, stepRace } from "./race.js";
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
const env = { fog: rgb(0xd5dcd8), far: 620, half: 8 };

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
const RANGE = 58, press = { item: false, fuel: false }; let flickY = 0, flickT = 0;
stage.addEventListener("pointerdown", (e) => {
  A.unlock(); if (G.mode !== "race" || e.target.closest("button,#tune")) return; e.preventDefault(); const act = e.target.closest("[data-act]"); if (act) { press[act.dataset.act] = true; return; }
  const p = toStage(e);
  if (p.x < S.w / 2 && steerId === null) { steerId = e.pointerId; steer0 = p.x; flickY = p.y; flickT = performance.now(); touchSteer = 0; const pad = $("pad"); pad.style.display = "block"; pad.style.left = p.x + "px"; pad.style.top = p.y + "px"; knob(); }
  else if (p.x >= S.w / 2) driftIds.add(e.pointerId);
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== steerId) return; const { x, y } = toStage(e), now = performance.now(); let d = x - steer0;
  if (Math.abs(d) > RANGE) { steer0 = x - Math.sign(d) * RANGE; d = Math.sign(d) * RANGE; } // the centre follows the thumb
  if (now - flickT > 140 || y > flickY) { flickY = y; flickT = now; } else if (flickY - y > 34) { press.fuel = true; flickY = -1e9; } // a quick flick up burns fuel
  const u = d / RANGE; touchSteer = Math.sign(u) * Math.pow(Math.abs(u), 1.25); knob();
});
const up = (e) => { driftIds.delete(e.pointerId); if (e.pointerId === steerId) { steerId = null; touchSteer = 0; $("pad").style.display = "none"; } };
addEventListener("pointerup", up); addEventListener("pointercancel", up); addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", () => { keys.clear(); driftIds.clear(); steerId = null; touchSteer = 0; $("pad").style.display = "none"; });
const knob = () => { $("knob").style.transform = `translateX(${touchSteer * 50}px)`; };
addEventListener("keydown", (e) => {
  if (/^Arrow|^Space$/.test(e.code)) e.preventDefault(); if (e.repeat) return; A.unlock(); keys.add(e.code);
  if (G.mode === "menu" && /^Arrow(Left|Right)$/.test(e.code)) pick(e.code === "ArrowLeft" ? 1 : -1);
  if (e.code === "Enter") { if (G.mode !== "race") start(G.solo); } if (e.code === "Escape" && G.mode !== "menu") menu(); if (e.code === "KeyX" || e.code === "Enter") press.item = true; if (e.code === "ArrowUp" || e.code === "KeyW") press.fuel = true;
});
addEventListener("keyup", (e) => keys.delete(e.code));
function readInput() {
  const l = keys.has("ArrowLeft") || keys.has("KeyA"), r = keys.has("ArrowRight") || keys.has("KeyD");
  inp.steer = l || r ? (r ? 1 : 0) - (l ? 1 : 0) : touchSteer;
  inp.drift = driftIds.size > 0 || keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight"); inp.brake = keys.has("ArrowDown") || keys.has("KeyS"); inp.item = press.item; inp.fuel = press.fuel;
  return inp;
}

// ---------- race ----------
// solo = against the clock, with the echo of your best run; otherwise eight cars with items and fuel
const G = { mode: "menu", solo: false, car: clamp(store.get("car", 3), 0, CARS.length - 1), race: null, me: null, prev: [], vis: [], ghost: null, rec: [], count: 0, acc: 0, parts: [], cam: { a: 0, fov: CAM.fov }, t: 0, auto: Q.has("auto") };
const REC = 6; // a sample of the run every 6 steps = 10 a second
const bestKey = () => `best.${trackId}`;
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
/** The first echo, until there is a best run of your own: a decent computer driver does it in advance. */
function botGhost() { const q = newRace(T, { grid: [3], solo: true, skill: 0.3 }), c = q.cars[0], pts = []; let n = 0; while (!c.done && c.t < 300) { if (n++ % REC === 0) pts.push(pt(c)); stepRace(q, {}); } pts.push(pt(c)); return { car: 3, time: c.t, pts, bot: true }; }
const pt = (c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.th.toFixed(3), +c.prog.toFixed(1)];
function setMode(m) { G.mode = m; stage.className = (m === "race" ? "race" : m === "end" ? "race end" : "menu") + (G.solo ? " solo" : ""); if (m !== "race") { A.motor(0, false); $("pad").style.display = "none"; steerId = null; touchSteer = 0; driftIds.clear(); } }
function start(solo = false) {
  G.solo = solo; G.race = newRace(T, solo ? { me: G.car, grid: [G.car], solo: true } : { me: G.car, seed: Date.now() % 1e9, skill: 0.6 }); G.race.auto = G.auto; G.me = G.race.cars[G.race.me];
  G.ghost = solo ? store.get(bestKey(), null) || botGhost() : null; G.vis = G.race.cars.map(() => ({ spin: 0 })); G.prev = G.race.cars.map((c) => ({ ...c })); G.rec = []; G.n = 0; G.count = 3.2; G.lastCount = 4; G.acc = 0; G.parts = []; G.gapT = 0; G.smoke = 0; G.flash = 0; G.shake = 0; G.ended = false; press.item = press.fuel = false;
  G.cam.a = G.me.th; setMode("race"); $("gap").textContent = !solo ? "" : G.ghost.bot ? "הבבואה: סיבוב היכרות" : "הבבואה: השיא שלך"; $("gap").className = "tag hud"; say("", 0); shown = {}; hud();
}
function finish() {
  const c = G.me; G.ended = true;
  if (G.solo) {
    const old = store.get(bestKey(), null), best = !old || c.t < old.time, d = G.ghost.time - c.t; G.rec.push(pt(c));
    if (best && !G.auto) store.set(bestKey(), { car: G.car, time: c.t, pts: G.rec });
    $("eT").textContent = best ? "שיא חדש!" : d > 0 ? "ניצחון על הבבואה" : "הבבואה ניצחה";
    $("eP").innerHTML = `זמן: <bdi dir="ltr">${fmt(c.t)}</bdi> · ההקפה הכי טובה: <bdi dir="ltr">${fmt(Math.min(...c.laps))}</bdi><br>${d > 0 ? "לפני" : "אחרי"} הבבואה ב־<bdi dir="ltr">${Math.abs(d).toFixed(2)}</bdi> שניות`;
  } else {
    const k = G.race.done.indexOf(G.race.me) + 1; $("eT").textContent = k === 1 ? "מקום ראשון!" : `מקום ${k}`;
    const L = G.race.cars.slice().sort((a, b) => (a.doneAt ?? 1e9) - (b.doneAt ?? 1e9) || b.prog - a.prog);
    $("eP").innerHTML = `<span class="table">${L.map((q, i) => `<span class="${q === c ? "me" : ""}"><b>${i + 1}</b>${q.spec.name}<bdi dir="ltr">${q.doneAt ? fmt(q.doneAt) : ""}</bdi></span>`).join("")}</span>`;
  }
  setTimeout(() => { if (G.mode === "race" && G.me === c) setMode("end"); }, 1500);
}
function say(t, ms = 900, small = false) { $("msg").textContent = t; $("msg").className = small ? "small" : ""; clearTimeout(say.t); say.t = setTimeout(() => ($("msg").textContent = ""), ms); }
const WHY = { hole: "נפלת לבור!", tractor: "נתקעת בפקק!" };

function step() {
  const R0 = G.race, me = R0.me; R0.cars.forEach((c, i) => { G.prev[i] = { ...c }; });
  if (!G.me.done && G.n++ % REC === 0 && G.solo) G.rec.push(pt(G.me));
  const ev = stepRace(R0, readInput(), F); press.item = press.fuel = false;
  for (const e of ev) {
    const c = R0.cars[e.c], mine = e.c === me;
    if (e.e.startsWith("boost") || e.e === "nitro") for (let i = 0; i < 8; i++) puff(c, 0.8, [1, 0.72, 0.35], 0.35);
    if (e.e === "wrong") for (let i = 0; i < 8; i++) puff(c, 1.3, [0.2, 0.2, 0.2], 0.9);
    if (e.e === "box") for (let i = 0; i < 7; i++) puff({ ...c, x: e.x, z: e.z, y: 0.9 }, 0.5, [0.62, 0.45, 0.27], 0.5);
    if (e.e === "swap") { G.prev[e.c] = { ...c }; for (let i = 0; i < 10; i++) puff(c, 1.4, [0.95, 0.95, 1], 0.6); }
    if (!mine) continue; A.sfx[e.e]?.();
    if (e.e === "lap") say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e.e === "finish") { say("סיום!", 1300); finish(); }
    if (e.e === "bump" || (e.e === "knock" && e.f > 6)) { G.shake = 0.2; navigator.vibrate?.(20); }
    if (e.e === "hit") { G.shake = 0.45; navigator.vibrate?.(60); say(WHY[e.why], 1100, true); }
    if (e.e === "saved") say("החגורה הצילה אותך", 1000, true);
    if (e.e === "flash") { G.flash = 1; say("צולמת!", 1000, true); }
    if (e.e === "wrong") say(c.spec.fuel === "diesel" ? "זה בנזין! הרכב על סולר" : "זה סולר! הרכב על בנזין", 1300, true);
    if (e.e === "smoke") say(e.level === 2 ? "נגמרה האוריאה" : "האוריאה עומדת להיגמר", 1300, true);
    if (e.e === "mud") splat(); if (e.e === "swap") { G.cam.a = c.th; say("החלפת רכבים!", 1000, true); }
  }
  R0.cars.forEach((c, i) => {
    const n = G.n + i, lit = c.boost > 0; if (c.drift && n % 3 === 0) puff(c, 0.55, c.level === 2 ? [1, 0.36, 0.55] : c.level === 1 ? [1, 0.7, 0.25] : [0.85, 0.85, 0.84], 0.45);
    else if (lit && n % 2 === 0) puff(c, 0.5, [1, 0.62, 0.22], 0.2); else if (c.rug && c.v > 8 && n % 4 === 0) puff(c, 0.9, [0.63, 0.54, 0.4], 0.6);
    if (c.smoke && n % (c.smoke === 2 ? 4 : 12) === 0) puff(c, c.smoke === 2 ? 2.4 : 1.1, [0.13, 0.13, 0.14], c.smoke === 2 ? 1.7 : 0.9, true);
  });
}
/** Smoke, dust and sparks behind a car. tall = rises high, so that others see it from afar. */
function puff(c, s, tint, life = 0.45, tall = false) { if (Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 260) return; const side = Math.random() < 0.5 ? -1 : 1, th = c.th, back = c.y ? 0 : (c.spec.size[0] / 2) * 0.95; G.parts.push({ x: c.x - Math.sin(th) * back - Math.cos(th) * side * 0.6, z: c.z - Math.cos(th) * back + Math.sin(th) * side * 0.6, y: c.y || 0.35, vx: (Math.random() - 0.5) * 2.5, vy: tall ? 2.5 + Math.random() * 2 : 0.6 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 2.5, t: life, life, s, tint }); if (G.parts.length > 170) G.parts.shift(); }
function ghostAt(t) { const p = G.ghost.pts, u = clamp(t / (REC * DT), 0, p.length - 1), i = Math.min(p.length - 2, Math.floor(u)), a = p[i], b = p[i + 1], f = u - i; return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), th: a[2] + angDiff(b[2], a[2]) * f, prog: lerp(a[3], b[3], f) }; }
function ghostTimeAt(prog) { const p = G.ghost.pts; let a = 0, b = p.length - 1; while (a < b) { const m = (a + b) >> 1; if (p[m][3] < prog) a = m + 1; else b = m; } const q = p[Math.max(0, a - 1)], r = p[a]; return (Math.max(0, a - 1) + (r[3] > q[3] ? clamp((prog - q[3]) / (r[3] - q[3]), 0, 1) : 0)) * REC * DT; }
/** Mud on the windscreen: splashes spread over the picture, painted once per hit, fading as it ends. */
function splat() {
  const c = $("mud"), g = c.getContext("2d"), rn = Math.random; g.clearRect(0, 0, 480, 240);
  for (let i = 0; i < 10; i++) {
    const x = 50 + (i % 5) * 95 + (rn() - 0.5) * 60, y = 60 + Math.floor(i / 5) * 105 + (rn() - 0.5) * 60, r = 13 + rn() * 17, n = 11, P = Array.from({ length: n }, (_, k) => { const a = (k / n) * 6.283, q = r * (k % 2 ? 0.75 : 1 + rn() * 0.75); return [x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q]; });
    const tone = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r * 1.6); tone.addColorStop(0, "rgba(98,72,44,.95)"); tone.addColorStop(1, "rgba(58,40,24,.9)"); g.fillStyle = tone;
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; g.beginPath(); g.moveTo(...mid(P[n - 1], P[0])); P.forEach((p, k) => g.quadraticCurveTo(...p, ...mid(p, P[(k + 1) % n]))); g.fill();
    for (let k = 0; k < 7; k++) { const a = rn() * 6.283, q = r * (1.3 + rn() * 1.1); g.beginPath(); g.ellipse(x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q, 1 + rn() * 4, 1 + rn() * 3, a, 0, 7); g.fill(); }
  }
}

// ---------- drawing ----------
function camera(dt, c) {
  const K = G.cam, aim = c.th + angDiff(c.mv, c.th) * 0.55;
  K.a += angDiff(aim, K.a) * (1 - Math.exp(-CAM.lag * dt));
  const fast = clamp((c.v - 20) / 22, 0, 1), fov = CAM.fov + 0.1 * fast + (c.boost > 0 ? 0.12 : 0); K.fov += (fov - K.fov) * Math.min(1, dt * 5);
  G.shake = Math.max(0, (G.shake || 0) - dt); const sh = (G.shake || 0) * 1.1;
  const x = c.x - Math.sin(K.a) * CAM.dist, z = c.z - Math.cos(K.a) * CAM.dist;
  return { pos: [x + (Math.random() - 0.5) * sh, CAM.height + (Math.random() - 0.5) * sh, z], target: [c.x + Math.sin(K.a) * CAM.ahead, 1.2, c.z + Math.cos(K.a) * CAM.ahead], fov: K.fov };
}
const hex = (c) => "#" + c.toString(16).padStart(6, "0");
const SIN = Math.sin, SIZE = 0.92; // one scale for all cars, so they differ in size as the real ones do
const shadow = (m, o) => R.draw(M.shadow, { y: 0.045, mat: MAT.shade, tex: world.tex.car, alpha: 0.72, both: true, sx: (m.spec.halfW + 0.3) * SIZE, sz: (m.len / 2 + 0.3) * SIZE, ...o });
const flagBy = (id) => FLAGS.find((f) => f.id === id);
function drawCar(c, i, dt) {
  const spec = c.spec, m = models[spec.id], far = Math.hypot(c.x - R.camPos[0], c.z - R.camPos[2]), vis = G.vis[i]; vis.spin = (vis.spin + c.v * dt * 2.2) % 6.2832; if (!R.sees(c.x, c.z) || far > 420 || (far < 4.6 && c !== G.me && i !== G.race.me)) return; // a car right at the camera would only block the view
  const y = hopY(c, F), turn = c.hit > 0 ? (1 - c.hit / RULES.spin) ** 0.6 * 6.2832 : 0, yaw = c.th - (c.drift || 0) * 0.28 + turn, roll = (c.st || 0) * (c.drift ? 0.07 : 0.035);
  shadow(m, { x: c.x + y * 0.5, z: c.z - y * 0.45, yaw, alpha: 0.72 - y * 0.3 });
  drawCarModel(R, m, { x: c.x, y, z: c.z, yaw, roll, s: SIZE, color: spec.color, flag: far > 130 ? null : c.bot ? flagBy(spec.flag) : G.flag, steer: -(c.st || 0), spin: vis.spin, t: G.t + i, wind: clamp(c.v / 30, 0, 1.3), far: far > 34 });
}
const sprite = (x, y, z, s, tint, alpha) => R.draw(M.puff, { x, y, z, s, tint, alpha, mat: MAT.glow, both: true, yaw: Math.atan2(R.camPos[0] - x, R.camPos[2] - z) });
/** The car picker: the chosen car turns on a table, its neighbours wait beside it at the same scale. */
const SHOW = { at: 0, to: 0, yaw: CARS.map(() => -0.5) }, n8 = CARS.length;
function drawPicker(dt) {
  SHOW.at += (SHOW.to - SHOW.at) * (1 - Math.exp(-9 * dt)); if (Math.abs(SHOW.to - SHOW.at) < 0.002) SHOW.at = SHOW.to;
  R.begin({ pos: [0, 2.3, 11.5], target: [0, 0.75, 0], fov: 0.37 }, env); world.drawYard(SHOW.yaw[G.car]);
  CARS.forEach((spec, i) => {
    const off = ((((i - SHOW.at + n8 / 2) % n8) + n8) % n8) - n8 / 2; if (Math.abs(off) > 1.6) return;
    const m = models[spec.id], on = i === G.car, near = clamp(1 - Math.abs(off), 0, 1);
    SHOW.yaw[i] = on ? SHOW.yaw[i] - dt * 0.45 : SHOW.yaw[i] + angDiff(off > 0 ? 0.6 : -0.6, SHOW.yaw[i]) * (1 - Math.exp(-6 * dt));
    const x = -off * 5, y = 0.21 * clamp(near * 2, 0, 1), z = -1.6 * (1 - near), yaw = SHOW.yaw[i];
    shadow(m, { x, y: y + 0.02, z, yaw }); drawCarModel(R, m, { x, y, z, yaw, s: SIZE, color: spec.color, flag: on ? G.flag : null, t: G.t, wind: 0.25 });
  });
}
function draw(dt) {
  R.time = G.t; if (G.mode === "menu") { drawPicker(dt); return; }
  const u = G.acc / DT, race = G.race, cars = race.cars.map((c, i) => { const a = G.prev[i]; return { ...c, x: lerp(a.x, c.x, u), z: lerp(a.z, c.z, u), th: a.th + angDiff(c.th, a.th) * u, mv: a.mv + angDiff(c.mv, a.mv) * u }; }), me = cars[race.me];
  R.begin(camera(dt, me), env); world.draw();
  const t = G.t, on = (o, r = 160) => R.sees(o.x, o.z) && Math.hypot(o.x - me.x, o.z - me.z) < r;
  for (const b of race.boxes) if (b.back <= 0 && on(b)) { shadow1(b, 0.9); R.draw(M.crate, { x: b.x, y: 0.45 + SIN(t * 2 + b.d) * 0.1, z: b.z, yaw: b.th + t * 0.9 + b.d, mat: MAT.built, tex: world.tex.surf, gloss: 0 }); }
  for (const b of [...race.cans, ...(race.urea ? [race.urea] : [])]) if (b.back <= 0 && on(b)) { shadow1(b, 0.8); R.draw(M[b.kind], { x: b.x, y: 0.2 + SIN(t * 2.4 + b.s) * 0.06, z: b.z, yaw: b.th + SIN(t * 1.3 + b.s) * 0.5, s: 1.15, mat: MAT.built, tex: world.tex.surf, gloss: 0.2 }); }
  for (const h of race.hazards) if (on(h, 260)) {
    if (h.kind === "hole") R.draw(M.hole, { x: h.x, z: h.z, gloss: 0 });
    if (h.kind === "cam") { const p = T.at(h.s), d = p.half + 1.2; R.draw(M.line, { x: h.x, z: h.z, yaw: p.th, gloss: 0 }); R.draw(M.cam, { x: h.x + p.rx * d, z: h.z + p.rz * d, yaw: p.th }); }
    if (h.kind === "tractor") { R.draw(M.shadow, { x: h.x, y: 0.045, z: h.z, yaw: h.th, sx: 1.6, sz: 2.7, mat: MAT.shade, tex: world.tex.car, alpha: 0.7, both: true }); R.draw(M.tractor, { x: h.x, z: h.z, yaw: h.th }); }
  }
  cars.forEach((c, i) => drawCar(c, i, dt));
  if (G.solo) { const g = ghostAt(me.t), spec = CARS[G.ghost.car], m = models[spec.id]; R.draw(m.body, { x: g.x, z: g.z, yaw: g.th, s: SIZE, alpha: clamp(Math.hypot(g.x - me.x, g.z - me.z) / 14, 0.12, 0.45), paint: m.paint, tint: rgb(spec.color) }); }
  for (const c of cars) if (c.belt > 0 && on(c)) sprite(c.x, 0.9, c.z, 2.9, [0.55, 0.8, 1], 0.3 + 0.08 * SIN(t * 6));
  for (const p of G.parts) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const k = 1 - p.t / p.life; if (p.t > 0 && R.sees(p.x, p.z)) sprite(p.x, p.y, p.z, p.s * (0.45 + k * 1.2), p.tint, clamp((1 - k) * 1.5, 0, 0.8)); }
  G.parts = G.parts.filter((p) => p.t > 0);
}
const shadow1 = (b, s) => R.draw(M.shadow, { x: b.x, y: 0.045, z: b.z, s, mat: MAT.shade, tex: world.tex.round, alpha: 0.6, both: true });
const map = $("map"), mc = map.getContext("2d"), MB_ = world.box, ms = Math.min(204 / (MB_.x1 - MB_.x0), 156 / (MB_.z1 - MB_.z0));
// x grows to the left when looking along +z, so the map mirrors x to match what the driver sees
const mp = (x, z) => [112 - (x - (MB_.x0 + MB_.x1) / 2) * ms, 88 - (z - (MB_.z0 + MB_.z1) / 2) * ms];
function drawMap() {
  mc.clearRect(0, 0, 224, 176); mc.beginPath(); T.pts.forEach((p, i) => { const [x, y] = mp(p.x, p.z); if (i) mc.lineTo(x, y); else mc.moveTo(x, y); }); mc.closePath(); mc.lineJoin = "round";
  mc.lineWidth = 14; mc.strokeStyle = "rgba(12,16,20,.55)"; mc.stroke(); mc.lineWidth = 7; mc.strokeStyle = "#f4f4f0"; mc.stroke();
  const dot = (o, col, r, edge = "#15181b") => { const [x, y] = mp(o.x, o.z); mc.beginPath(); mc.arc(x, y, r, 0, 7); mc.fillStyle = col; mc.fill(); mc.lineWidth = 2.5; mc.strokeStyle = edge; mc.stroke(); };
  if (G.solo) dot(ghostAt(G.me.t), "#b9b1a4", 8);
  for (const c of G.race.cars) if (c.smoke === 2) { const [x, y] = mp(c.x, c.z); mc.fillStyle = "rgba(25,25,25,.55)"; mc.beginPath(); mc.arc(x, y, 17, 0, 7); mc.fill(); }
  for (const c of G.race.cars) if (c !== G.me) dot(c, hex(flagBy(c.spec.flag).color), 7); dot(G.me, hex(G.flag.color), 11, "#fff");
}
let shown = {}; const set = (id, v, f = (el, x) => (el.textContent = x)) => { if (shown[id] !== v) { shown[id] = v; f($(id), v); } };
function hud() {
  const c = G.me, race = G.race; set("lap", `הקפה ${Math.min(Math.max(1, c.lap), T.laps)} מתוך ${T.laps}`); set("time", fmt(c.t)); set("speed", String(Math.round(c.v * 3.6)));
  set("drift", (inp.drift ? "on" : "") + (c.level ? " l" + c.level : ""), (el, v) => (el.className = "hud " + v));
  if (G.solo) { if (!c.done && c.t > 3 && G.t - G.gapT > 0.3) { G.gapT = G.t; const d = c.t - ghostTimeAt(c.prog), el = $("gap"); el.textContent = `${d <= 0 ? "לפני" : "אחרי"} הבבואה ב־${Math.abs(d).toFixed(1)} שנ׳`; el.className = "tag hud " + (d <= 0 ? "good" : "bad"); } }
  else {
    set("place", c.place, (el, v) => (el.innerHTML = `${v}<small>מתוך 8</small>`));
    const roll = c.roll > 0 ? Object.keys(ITEMS)[Math.floor(G.t * 14) % 7] : c.item; set("item", (roll || "") + (c.roll > 0 ? "~" : ""), (el) => { el.className = "hud" + (roll ? " has" : ""); el.innerHTML = roll ? `<svg viewBox="0 0 48 48">${ICON[roll]}</svg><span>${c.roll > 0 ? "" : ITEMS[roll]}</span>` : ""; });
    set("fuel", `${c.fuel}${c.nitro > 0 ? "!" : ""}`, (el) => { el.className = "hud " + c.spec.fuel + (c.fuel ? " has" : "") + (c.nitro > 0 ? " burn" : ""); el.innerHTML = `<i>${[2, 1, 0].map((k) => `<u class="${c.fuel > k ? "f" : ""}"></u>`).join("")}</i><span>${c.spec.fuel === "diesel" ? "סולר" : "בנזין"}</span>`; });
    set("urea", c.urea === null ? "-" : Math.ceil(c.urea * 20), (el, v) => { el.style.display = v === "-" ? "none" : ""; el.className = "tag hud" + (c.smoke ? " low" : ""); el.style.setProperty("--w", v * 5 + "%"); });
  }
  set("mud", Math.ceil(clamp(c.mud * 1.6, 0, 1) * 20), (el, v) => (el.style.opacity = v / 20)); set("haze", c.smoke, (el, v) => (el.style.opacity = v * 0.5)); G.flash = Math.max(0, (G.flash || 0) - 0.04); set("flash", Math.ceil(G.flash * 10), (el, v) => (el.style.opacity = v / 10));
  if (c.wrong > 1.2) say("הפוך!", 400); drawMap();
}
// item pictures, 48 × 48
const ICON = {
  belt: '<path d="M8 4 38 40" stroke="#3d444b" stroke-width="9"/><path d="M8 4 38 40" stroke="#6b747d" stroke-width="4"/><rect x="25" y="28" width="18" height="15" rx="3" fill="#c9ced2" stroke="#22272b" stroke-width="2"/><rect x="30" y="32" width="8" height="6" rx="1.5" fill="#c9302c"/>',
  hole: '<path d="M2 18h44v24H2z" fill="#6a6b70"/><path d="M9 31c2-8 9-7 14-8s14 1 16 7-6 9-14 9-18-1-16-8z" fill="#9a9894"/><path d="M13 31c2-5 7-5 11-6s10 1 11 5-5 6-10 6-13-1-12-5z" fill="#17130f"/>',
  cam: '<path d="M22 26h5v20h-5z" fill="#9aa2a7"/><rect x="9" y="8" width="30" height="21" rx="3" fill="#dfe3e4" stroke="#22272b" stroke-width="2"/><circle cx="24" cy="18.500" r="7" fill="#15181c"/><circle cx="24" cy="18.500" r="3" fill="#4f86b5"/><path d="M37 3l8-2-3 6z" fill="#f5c518"/>',
  mud: '<path d="M6 12Q24 2 42 12l3 26H3z" fill="#86a3b5" stroke="#22272b" stroke-width="2"/><path d="M16 14c6-4 8 3 14 1s9 6 5 9 1 9-6 9-5 5-10 2-9 0-9-6 1-12 6-15z" fill="#533a22"/><circle cx="38" cy="32" r="3" fill="#533a22"/>',
  tractor: '<path d="M6 22h22l4 8h8v8H6z" fill="#b5301f"/><path d="M8 8h14v15H8z" fill="#27323a" stroke="#b5301f" stroke-width="3"/><path d="M33 14h3v16h-3z" fill="#222"/><circle cx="14" cy="36" r="9" fill="#1c1d1f"/><circle cx="14" cy="36" r="4" fill="#d8b24a"/><circle cx="38" cy="39" r="6" fill="#1c1d1f"/><circle cx="38" cy="39" r="2.500" fill="#d8b24a"/>',
  swap: '<path d="M6 17h26v-7l12 11-12 11v-7H6z" fill="#3f8fd0"/><path d="M42 31H20v-6L6 36l14 10v-7h22z" fill="#e2891c"/>',
  tank: '<rect x="9" y="11" width="30" height="33" rx="4" fill="#c3261f" stroke="#22272b" stroke-width="2"/><path d="M14 17l20 21M34 17L14 38" stroke="#7d1511" stroke-width="3"/><path d="M14 11V5h14v6M32 11l7-7" stroke="#22272b" stroke-width="4" fill="none"/>',
};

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
function menu() { setMode("menu"); $("mute").textContent = A.isMuted() ? "סאונד כבוי" : "סאונד פועל"; $("how").textContent = touch ? "הגז אוטומטי. שמאל: גוררים כדי לפנות. ימין: נגיעה לקפיצה, החזקה בפנייה להחלקה ושחרור לדחיפה." : "חיצים לפנייה, רווח לקפיצה (בפנייה: החלקה), X לפריט, חץ למעלה לדלק. הגז אוטומטי."; }
const flagOf = (i) => FLAGS.find((f) => f.id === store.get("flag", null)) || FLAGS.find((f) => f.id === CARS[i].flag);
for (const f of FLAGS) { const b = document.createElement("button"), c = flagCanvas(f, 96, 64); b.setAttribute("aria-label", f.name); b.append(c); b.onclick = () => { store.set("flag", f.id); pick(0); }; $("flags").append(b); }
const bar = (n, v) => `<span>${n}<u style="--w:${v * 20}%"></u></span>`;
/** d: 1 = the car waiting on the left, -1 = the one on the right */
function pick(d) {
  SHOW.to += d; G.car = (((G.car + d) % n8) + n8) % n8; const c = CARS[G.car], m = models[c.id]; G.flag = flagOf(G.car); store.set("car", G.car);
  $("name").innerHTML = `${c.name}<small>אורך ${m.len.toFixed(1)} מ׳ · גובה ${m.high.toFixed(1)} מ׳ · ${c.fuel === "diesel" ? "סולר" : "בנזין"}</small>`;
  $("stats").innerHTML = bar("מהירות", c.speed) + bar("תאוצה", c.accel) + bar("פניות", c.handling) + bar("משקל", c.weight);
  [...$("flags").children].forEach((b, i) => b.classList.toggle("sel", FLAGS[i] === G.flag));
}
SHOW.at = SHOW.to = G.car; pick(0); $("next").onclick = () => pick(1); $("prev").onclick = () => pick(-1);
let swipe = null; $("menu").addEventListener("pointerdown", (e) => { swipe = e.target.closest("button") ? null : toStage(e).x; });
addEventListener("pointerup", (e) => { if (swipe === null) return; const d = toStage(e).x - swipe; swipe = null; if (G.mode === "menu" && Math.abs(d) > 40) pick(d > 0 ? 1 : -1); });
$("go").onclick = () => start(false); $("clock").onclick = () => start(true); $("again").onclick = () => start(G.solo); $("back").onclick = menu; $("quit").onclick = menu; $("mute").onclick = () => { A.unlock(); A.setMuted(!A.isMuted()); menu(); };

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
window.__kart = { G, T, S, F, CAM, start, step, R };
menu(); requestAnimationFrame(frame);
