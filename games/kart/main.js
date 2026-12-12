import { createRenderer, loadPhotos, rgb, MAT } from "./gl.js";
import { TRACKS, buildTrack, angDiff } from "./track.js";
import { CARS, FEEL, DT, hopY } from "./sim.js";
import { RULES, LEVELS, ITEMS, POWERS, SPECIALS, newRace, stepRace, threat } from "./race.js";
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
const env = { fog: rgb(0xb9b6b0), fogSun: rgb(0xf6d9a2), far: 520, half: 8 };

const trackId = "mat1", T = buildTrack(TRACKS[trackId]);
$("msg").className = "small"; $("msg").textContent = "טוען…"; const photos = await loadPhotos().catch(() => null);
let R; try { R = createRenderer($("gl"), photos); $("msg").textContent = ""; } catch (e) { $("msg").textContent = photos ? "המכשיר לא תומך בתלת־ממד" : "הטעינה נכשלה. כדאי לרענן"; throw e; }
if (Q.has("fx")) R.fx = +Q.get("fx");
const world = buildWorld(R, T, photos), M = buildBits(R), MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8 };
const models = Object.fromEntries(CARS.map((c) => [c.id, buildCarModel(R, MODELS[c.model], c.name)])); loadFlags(R);

// ---------- the stage: always sideways ----------
const S = { w: 0, h: 0, turned: false, q: 1 };
const SKIDS = 900, skid = R.dynamic(SKIDS * 6); let skidAt = 0;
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
  A.unlock(); if (G.mode !== "race" || e.target.closest("button,#tune,#help")) return; e.preventDefault(); const act = e.target.closest("[data-act]"); if (act) { press[act.dataset.act] = true; return; }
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
  if (e.code === "Escape" && $("help").classList.contains("open")) { help(false); return; }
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
const G = { mode: "menu", solo: false, level: store.get("level", "mid"), was: new Map(), car: clamp(store.get("car", 3), 0, CARS.length - 1), race: null, me: null, prev: [], vis: [], ghost: null, rec: [], count: 0, acc: 0, parts: [], cam: { a: 0, fov: CAM.fov }, t: 0, auto: Q.has("auto") };
const REC = 6; // a sample of the run every 6 steps = 10 a second
const bestKey = () => `best.${trackId}`;
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
/** The first echo, until there is a best run of your own: a decent computer driver does it in advance. */
function botGhost() { const q = newRace(T, { grid: [3], solo: true, level: "mid" }), c = q.cars[0], pts = []; let n = 0; while (!c.done && c.t < 300) { if (n++ % REC === 0) pts.push(pt(c)); stepRace(q, {}); } pts.push(pt(c)); return { car: 3, time: c.t, pts, bot: true }; }
const pt = (c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.th.toFixed(3), +c.prog.toFixed(1)];
function setMode(m) { G.mode = m; stage.className = (m === "race" ? "race" : m === "end" ? "race end" : "menu") + (G.solo ? " solo" : ""); if (m !== "race") { A.motor(0, false); $("pad").style.display = "none"; steerId = null; touchSteer = 0; driftIds.clear(); } }
function start(solo = false) {
  G.solo = solo; G.race = newRace(T, solo ? { me: G.car, grid: [G.car], solo: true } : { me: G.car, seed: Date.now() % 1e9, level: G.level }); G.race.auto = G.auto; G.me = G.race.cars[G.race.me];
  G.ghost = solo ? store.get(bestKey(), null) || botGhost() : null; G.vis = G.race.cars.map(() => ({ spin: 0 })); G.prev = G.race.cars.map((c) => ({ ...c })); G.rec = []; G.n = 0; G.count = 3.2; G.lastCount = 4; G.acc = 0; G.parts = []; G.gapT = 0; G.smoke = 0; G.flash = 0; G.shake = 0; G.ended = false; press.item = press.fuel = false;
  G.cam.a = G.me.th; G.was.clear(); skid.count = 0; skidAt = 0; G.warn = null; $("feed").textContent = ""; buildGauge(G.me.spec.fuel); setMode("race"); $("gap").textContent = !solo ? "" : G.ghost.bot ? "הבבואה: סיבוב היכרות" : "הבבואה: השיא שלך"; $("gap").className = "tag hud"; say("", 0); shown = {}; hud();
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
// what is written when something happens to you, and when something of yours happens to another car
const WHY = { hole: "נפלת לבור!", tractor: "נתקעת בפקק!", bale: "חבילת קש!", trailer: "הנגרר העיף אותך!", dash: "נגחו בך!", rocket: "רקטה פגעה בך!", back: "חטפת בחזרה!" };
const MINE = { mud: (n) => `בוץ על ${n}!`, hole: (n) => `${n} בבור שלך!`, tractor: (n) => `${n} בפקק שלך!`, bale: (n) => `קש על ${n}!`, trailer: (n) => `הנגרר פגע: ${n}!`, dash: (n) => `נגיחה: ${n}!`, rocket: (n) => `הרקטה פגעה: ${n}!`, back: (n) => `חזר אל ${n}!`, flash: (n) => `${n} בצילום!`, swap: (n) => `התחלפת עם ${n}` };
const TAG = { mud: "בוץ", hole: "בור", tractor: "פקק", bale: "קש", trailer: "נגרר", dash: "נגיחה", rocket: "פגיעה", back: "בומרנג", flash: "צולם", swap: "החלפה" };
/** A line at the top about something you did to somebody. */
function feed(t, good = true) { const d = document.createElement("div"); d.textContent = t; d.className = good ? "" : "bad"; $("feed").prepend(d); while ($("feed").children.length > 3) $("feed").lastChild.remove(); setTimeout(() => d.remove(), 3200); }
const tagOn = (i, text, good) => { G.vis[i].tag = { text, t: 2.4, good }; };

function step() {
  const R0 = G.race, me = R0.me; R0.cars.forEach((c, i) => { G.prev[i] = { ...c, tr: c.tr && { ...c.tr } }; });
  G.was.clear(); for (const h of [...R0.shots, ...R0.hazards]) G.was.set(h.id, { x: h.x, z: h.z, y: h.y, th: h.th });
  if (!G.me.done && G.n++ % REC === 0 && G.solo) G.rec.push(pt(G.me));
  const ev = stepRace(R0, readInput(), F); press.item = press.fuel = false;
  for (const e of ev) {
    const c = R0.cars[e.c], mine = e.c === me, from = e.by >= 0 && e.by !== e.c ? R0.cars[e.by] : null, name = c.spec.name, kind = e.e === "hit" ? e.why : e.e;
    if (e.e.startsWith("boost") || e.e === "nitro") for (let i = 0; i < 8; i++) puff(c, 0.8, [1, 0.6, 0.24], 0.35, false, true);
    if (e.e === "wrong") for (let i = 0; i < 8; i++) puff(c, 1.3, [0.2, 0.2, 0.2], 0.9);
    if (e.e === "box") burst(e.x, 0.9, e.z, e.gold ? 40 : 9, e.gold ? [1, 0.8, 0.3] : [0.55, 0.4, 0.24], e.gold);
    if (e.e === "knock" && e.x !== undefined) burst(e.x, 0.6, e.z, Math.min(40, 8 + e.f * 2), [1, 0.75, 0.35], true);
    if (e.e === "bump") burst(c.x + Math.cos(c.th) * Math.sign(-c.d) * 0.9, 0.6, c.z - Math.sin(c.th) * Math.sign(-c.d) * 0.9, 34, [1, 0.75, 0.35], true);
    if (e.e === "boom") { burst(e.x, 1, e.z, e.kind === "rocket" ? 44 : 22, e.kind === "rocket" ? [1, 0.6, 0.2] : [0.27, 0.18, 0.1], e.kind === "rocket"); if (e.kind === "rocket") for (let i = 0; i < 9; i++) G.parts.push({ x: e.x, y: 1, z: e.z, vx: (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 4, vz: (Math.random() - 0.5) * 6, t: 1, life: 1, s: 1.9, tint: [0.16, 0.15, 0.15] }); }
    if (e.e === "perfect") burst(c.x, 1, c.z, 44, [0.6, 0.9, 1], true); if (e.e === "swallow") burst(c.x, 1, c.z, 12, [0.8, 0.55, 1], true);
    if (e.e === "swap") { G.prev[e.c] = { ...c }; burst(c.x, 1, c.z, 40, [0.55, 0.85, 1], true); }
    // who was hurt, by whom: over the car itself, and in words when it is yours
    if (kind in TAG && !(e.e === "swap" && e.by === e.c)) tagOn(e.c, TAG[kind], e.by === me); if (e.by === me && !mine) { if (kind in MINE) feed(MINE[kind](name)); else if (e.e === "dodge") feed(`בקפיצה מעל: ${name}`, false); else if (e.e === "saved" || e.e === "perfect" || e.e === "swallow") feed(`נעצר במגן: ${name}`, false); if (kind in MINE) A.sfx.score(); }
    if (mine && from && kind in TAG) feed(`${TAG[kind]} מאת ${from.spec.name}`, false);
    if (!mine) continue; A.sfx[e.e]?.(e);
    if (e.e === "lap") say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e.e === "finish") { say("סיום!", 1300); finish(); }
    if (e.e === "bump" || (e.e === "knock" && e.f > 6)) { G.shake = 0.2; navigator.vibrate?.(20); }
    if (e.e === "hit") { G.shake = 0.45; navigator.vibrate?.(60); say(WHY[e.why], 1100, true); }
    if (e.e === "saved") say("המגן עצר את זה", 1000, true); if (e.e === "perfect") say("תזמון מושלם! חזר לשולח", 1200, true); if (e.e === "swallow") say("נכנס לתא המטען!", 1100, true);
    if (e.e === "dodge") say("התחמקות יפה!", 800, true);
    if (e.e === "flash") { G.flash = 1; say("צולמת!", 1000, true); }
    if (e.e === "wrong") say(c.spec.fuel === "diesel" ? "זה בנזין! הרכב על סולר" : "זה סולר! הרכב על בנזין", 1300, true);
    if (e.e === "smoke") say(e.level === 2 ? "נגמרה האוריאה" : "האוריאה עומדת להיגמר", 1300, true);
    if (e.e === "mud") splat(); if (e.e === "swap") { G.cam.a = c.th; if (e.by !== me) say("החליפו איתך!", 1000, true); }
  }
  const th = G.me.done ? null : threat(R0, me); if (th && (!G.warn || G.warn.kind !== th.kind)) A.sfx.warn(); G.warn = th;
  R0.cars.forEach((c, i) => {
    const n = G.n + i, slide = c.drift || (c.hit > 0 && c.v > 6); if (c.drift && n % 2 === 0) puff(c, 0.75, [0.72, 0.7, 0.67], 0.7); if (c.level && n % 2 === 0) puff(c, 0.13, c.level === 2 ? [1, 0.3, 0.5] : [1, 0.66, 0.2], 0.3, false, true);
    else if (c.rug && c.v > 8 && n % 3 === 0) puff(c, 1.1, [0.6, 0.5, 0.37], 0.8);
    if (c.smoke && n % (c.smoke === 2 ? 4 : 12) === 0) puff(c, c.smoke === 2 ? 2.4 : 1.1, [0.13, 0.13, 0.14], c.smoke === 2 ? 1.7 : 0.9, true);
    marks(c, i, slide && !c.rug && hopY(c) <= 0);
  });
  for (const h of R0.shots) if (G.n % 2 === 0) G.parts.push({ x: h.x, y: h.y, z: h.z, vx: 0, vy: 0.5, vz: 0, t: 0.5, life: 0.5, s: h.kind === "rocket" ? 0.8 : 0.35, tint: h.kind === "rocket" ? [0.75, 0.73, 0.7] : [0.3, 0.2, 0.12] });
}
/** Black tyre marks where a car slides, kept in a ring of the last SKIDS pieces. */
function marks(c, i, on) {
  const v = G.vis[i]; if (!on || Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 180) { v.mark = null; return; } if (G.n % 2) return;
  const L = c.spec.size[0] * 0.31, w = c.spec.size[1] * 0.4, yaw = c.th - c.drift * 0.28, s = Math.sin(yaw), k = Math.cos(yaw), now = [-1, 1].map((e) => [c.x - s * L + k * e * w, c.z - k * L - s * e * w]);
  if (v.mark) { const V = [], vx = Math.sin(c.mv), vz = Math.cos(c.mv), q = (p, e) => ({ p: [p[0] + vz * e * 0.11, 0.032, p[1] - vx * e * 0.11], n: [0, 1, 0], c: [1, 1, 1], u: [0.5, 0.5] }); now.forEach((p, n) => { const o = v.mark[n]; V.push(q(o, -1), q(p, -1), q(p, 1), q(o, -1), q(p, 1), q(o, 1)); }); R.write(skid, skidAt * 6, V); skidAt = (skidAt + 2) % SKIDS; skid.count = Math.max(skid.count, Math.min(SKIDS, skidAt || SKIDS) * 6); }
  v.mark = now;
}
/** Sparks (glow) or splinters flying from one point. */
function burst(x, y, z, n, tint, glow = false) { if (Math.abs(x - G.me.x) + Math.abs(z - G.me.z) > 200) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 7; G.parts.push({ x, y, z, vx: Math.cos(a) * v, vy: 1 + Math.random() * 6, vz: Math.sin(a) * v, t: 0.35 + Math.random() * 0.5, life: 0.85, s: glow ? 0.055 : 0.3, tint, glow, fall: 15, roll: glow ? Math.random() * 2 - 1 : 0 }); } }
/** Smoke, dust and sparks behind a car. tall = rises high, so that others see it from afar. */
function puff(c, s, tint, life = 0.45, tall = false, glow = false) { if (Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 260) return; const side = Math.random() < 0.5 ? -1 : 1, th = c.th, back = c.y ? 0 : (c.spec.size[0] / 2) * 0.95; G.parts.push({ x: c.x - Math.sin(th) * back - Math.cos(th) * side * 0.6, z: c.z - Math.cos(th) * back + Math.sin(th) * side * 0.6, y: c.y || 0.35, vx: (Math.random() - 0.5) * 2.5, vy: tall ? 2.5 + Math.random() * 2 : 0.6 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 2.5, t: life, life, s, tint, glow }); while (G.parts.length > 230) G.parts.shift(); }
function ghostAt(t) { const p = G.ghost.pts, u = clamp(t / (REC * DT), 0, p.length - 1), i = Math.min(p.length - 2, Math.floor(u)), a = p[i], b = p[i + 1], f = u - i; return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), th: a[2] + angDiff(b[2], a[2]) * f, prog: lerp(a[3], b[3], f) }; }
function ghostTimeAt(prog) { const p = G.ghost.pts; let a = 0, b = p.length - 1; while (a < b) { const m = (a + b) >> 1; if (p[m][3] < prog) a = m + 1; else b = m; } const q = p[Math.max(0, a - 1)], r = p[a]; return (Math.max(0, a - 1) + (r[3] > q[3] ? clamp((prog - q[3]) / (r[3] - q[3]), 0, 1) : 0)) * REC * DT; }
/** Mud on the windscreen: splashes spread over the picture, painted once per hit, fading as it ends. */
function splat() {
  const c = $("mud"), g = c.getContext("2d"), rn = Math.random; g.clearRect(0, 0, 480, 240);
  for (let i = 0; i < 10; i++) {
    const x = 50 + (i % 5) * 95 + (rn() - 0.5) * 60, y = 60 + Math.floor(i / 5) * 105 + (rn() - 0.5) * 60, r = 12 + rn() * 17, n = 22, P = Array.from({ length: n }, (_, k) => { const a = (k / n) * 6.283, q = r * (0.82 + rn() * 0.3 + (rn() < 0.22 ? 0.35 + rn() * 0.6 : 0)); return [x + Math.cos(a) * q * 1.15, y + Math.sin(a) * q]; });
    g.globalAlpha = 0.85; g.fillStyle = "rgba(64,45,27,.8)"; g.fillRect(x - 1.5 + (rn() - 0.5) * r, y, 1.5 + rn() * 3, r * (1.6 + rn() * 1.8)); g.globalAlpha = 1;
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
const blob = (m, o) => R.draw(M.shadow, { y: 0.045, mat: MAT.shade, tex: world.tex.car, alpha: 0.8, both: true, sx: (m.spec.halfW + 0.22) * SIZE, sz: (m.len / 2 + 0.22) * SIZE, ...o });
const flagBy = (id) => FLAGS.find((f) => f.id === id);
/** How a car stands right now, for everything that is drawn of it; null = not worth drawing. */
function pose(c, i, dt) {
  const spec = c.spec, far = Math.hypot(c.x - R.camPos[0], c.z - R.camPos[2]), vis = G.vis[i]; vis.spin = (vis.spin + c.v * dt * 2.2) % 6.2832; if (!R.sees(c.x, c.z) || far > 420 || (far < 4.6 && c !== G.me && i !== G.race.me)) return null; // a car right at the camera would only block the view
  const turn = c.hit > 0 ? (1 - c.hit / RULES.spin) ** 0.6 * 6.2832 : 0; return { i, c, m: models[spec.id], dist: far, x: c.x, y: hopY(c, F), z: c.z, yaw: c.th - (c.drift || 0) * 0.28 + turn, roll: (c.st || 0) * (c.drift ? 0.07 : 0.035), s: SIZE, color: spec.color, flag: far > 130 ? null : c.bot ? flagBy(spec.flag) : G.flag, steer: -(c.st || 0), spin: vis.spin, t: G.t + i, wind: clamp(c.v / 30, 0, 1.3), far: far > 34, dirt: clamp(c.mud / 1.2, 0, 1) };
}
/** A point of the car: sideways, up and along, in its own metres. */
const spot = (p, x, y, z) => [p.x + (x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) * SIZE, p.y + y * SIZE, p.z + (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) * SIZE];
const BUBBLE = { shield: [0.35, 0.75, 1], seat: [1, 0.62, 0.2], trunk: [0.72, 0.45, 1], sneak: [0.85, 0.95, 1], cruise: [0.35, 1, 0.6], long: [1, 0.85, 0.4] };
/** Light that belongs to a car: lamps, flames, its bubble, and the thread of a swap that is being cast. */
function aura(p) {
  const c = p.c, back = p.m.len / 2, w = p.m.spec.halfW; if (p.dist > 190) return;
  if ((R.camPos[0] - p.x) * Math.sin(p.yaw) + (R.camPos[2] - p.z) * Math.cos(p.yaw) < 0) for (const e of [-1, 1]) glow(...spot(p, e * w * 0.8, p.m.high * 0.57, -back - 0.02), 0.25, [1, 0.1, 0.05], 0.6);
  else for (const e of [-1, 1]) glow(...spot(p, e * w * 0.72, 0.68, back), 0.55, [1, 0.93, 0.8], 0.6);
  if (c.boost > 0 || c.dash > 0) for (const e of [-1, 1]) for (let k = 0; k < 4; k++) glow(...spot(p, e * w * 0.55, 0.3, -back - 0.1 - k * 0.28 * (0.8 + Math.random() * 0.5)), 0.34 - k * 0.05, c.nitro > 0 ? (k < 2 ? [0.5, 0.7, 1] : [0.35, 0.4, 1]) : k < 2 ? [1, 0.75, 0.35] : [1, 0.35, 0.1], 0.85 - k * 0.15);
  for (const [k, tint] of Object.entries(BUBBLE)) if (c[k] > 0) { const fresh = k === "shield" ? clamp((c.shield - RULES.shield + RULES.perfect) / RULES.perfect, 0, 1) : 0, dying = c[k] < 0.7 ? 0.5 + 0.5 * SIN(G.t * 30) : 1; R.draw(M.ball, { x: p.x, y: p.y + 0.75, z: p.z, yaw: p.yaw, sx: w * 1.55, sy: 1.5 + fresh * 0.25, sz: back * 1.28, tint, mat: MAT.bubble, alpha: (0.75 + fresh * 0.25) * dying }); }
  if (c.safe > 0 && c.hit <= 0 && SIN(G.t * 22) > 0) glow(p.x, 0.9 + p.y, p.z, 2.4, [0.8, 0.9, 1], 0.16);
  if (c.cast) { const o = G.now[c.cast.k], q = 1 - c.cast.t / RULES.cast; for (let k = 0; k < 16; k++) { const u = (k / 16 + G.t * 0.9) % 1; glow(lerp(c.x, o.x, u), 1 + SIN(u * 3.14) * 2.2, lerp(c.z, o.z, u), 0.22 + q * 0.25, [0.4, 0.8, 1], 0.8); } for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283 + G.t * 4, r = 3.4 - q * 1.4; glow(o.x + Math.cos(a) * r, 0.5 + q, o.z + Math.sin(a) * r, 0.3, [0.4, 0.8, 1], 0.9); } }
}
const sprite = (x, y, z, s, tint, alpha) => R.draw(M.puff, { x, y, z, s, tint, alpha, mat: MAT.glow, both: true, yaw: Math.atan2(R.camPos[0] - x, R.camPos[2] - z) });
const glow = (x, y, z, s, tint, alpha, long = 1, roll = 0) => R.draw(M.puff, { x, y, z, sx: s, sy: s * long, roll, tint, alpha, add: true, mat: MAT.glow, both: true, yaw: Math.atan2(R.camPos[0] - x, R.camPos[2] - z) });
/** The car picker: the chosen car turns on a table, its neighbours wait beside it at the same scale. */
const SHOW = { at: 0, to: 0, yaw: CARS.map(() => -0.5) }, n8 = CARS.length;
function drawPicker(dt) {
  SHOW.at += (SHOW.to - SHOW.at) * (1 - Math.exp(-9 * dt)); if (Math.abs(SHOW.to - SHOW.at) < 0.002) SHOW.at = SHOW.to;
  const cars = []; CARS.forEach((spec, i) => {
    const off = ((((i - SHOW.at + n8 / 2) % n8) + n8) % n8) - n8 / 2; if (Math.abs(off) > 1.6) return;
    const on = i === G.car, near = clamp(1 - Math.abs(off), 0, 1); SHOW.yaw[i] = on ? SHOW.yaw[i] - dt * 0.45 : SHOW.yaw[i] + angDiff(off > 0 ? 0.6 : -0.6, SHOW.yaw[i]) * (1 - Math.exp(-6 * dt));
    cars.push({ m: models[spec.id], x: -off * 5, y: 0.21 * clamp(near * 2, 0, 1), z: -1.6 * (1 - near), yaw: SHOW.yaw[i], s: SIZE, color: spec.color, flag: on ? G.flag : null, t: G.t, wind: 0.25 });
  });
  R.begin({ pos: [0, 2.3, 11.5], target: [0, 0.75, 0], fov: 0.37 }, env); if (R.fx >= 3) { R.mirror(true); world.yardTall(); for (const c of cars) if (c.y < 0.1) drawCarModel(R, c.m, { ...c, flag: null, far: true }); R.mirror(false); } world.drawYard(SHOW.yaw[G.car]);
  for (const c of cars) blob(c.m, { x: c.x, y: c.y + 0.02, z: c.z, yaw: c.yaw, alpha: 0.7 }); R.shadows(true); for (const c of cars) R.draw(c.m.far, { ...c, mat: MAT.cast, ground: c.y, alpha: 0.6, both: true }); R.shadows(false); for (const c of cars) drawCarModel(R, c.m, c);
}
function draw(dt) {
  R.time = G.t; R.rush = 0; if (G.mode === "menu") { drawPicker(dt); R.end(); return; }
  const u = G.acc / DT, race = G.race, mid = (a, o) => (a ? { ...o, x: lerp(a.x, o.x, u), z: lerp(a.z, o.z, u), y: a.y === undefined ? o.y : lerp(a.y, o.y, u), th: a.th + angDiff(o.th, a.th) * u } : o); // moving things are drawn between two steps
  const cars = (G.now = race.cars.map((c, i) => { const a = G.prev[i]; return { ...mid(a, c), mv: a.mv + angDiff(c.mv, a.mv) * u, tr: c.tr && mid(a.tr, c.tr) }; })), me = cars[race.me], shots = race.shots.map((h) => mid(G.was.get(h.id), h)), hazards = race.hazards.map((h) => (h.kind === "tractor" ? mid(G.was.get(h.id), h) : h));
  R.rush = clamp((me.v - 30) / 26, 0, 0.5) + (me.boost > 0 ? 0.45 : 0); R.begin(camera(dt, me), env); const P = cars.map((c, i) => pose(c, i, dt)).filter(Boolean), t = G.t, on = (o, r = 160) => R.sees(o.x, o.z) && Math.hypot(o.x - me.x, o.z - me.z) < r;
  if (R.fx >= 3) { R.mirror(true); world.drawTall(); for (const p of P) if (p.dist < 60) drawCarModel(R, p.m, { ...p, flag: null, far: true }); R.mirror(false); } world.draw();
  R.draw(skid, { mat: MAT.shade, tex: world.tex.round, alpha: 0.62, both: true });
  for (const p of P) blob(p.m, { x: p.x, z: p.z, yaw: p.yaw, alpha: 0.8 - p.y * 0.5 }); R.shadows(true); for (const p of P) if (p.dist < 120) R.draw(p.m.far, { ...p, mat: MAT.cast, alpha: 0.62, both: true });
  for (const h of hazards) if (h.kind === "tractor" && on(h, 260)) R.draw(M.tractor, { x: h.x, z: h.z, yaw: h.th, mat: MAT.cast, alpha: 0.62, both: true }); for (const c of cars) if (c.tr && on(c.tr)) R.draw(M.trailer, { x: c.tr.x, z: c.tr.z, yaw: c.tr.th, mat: MAT.cast, alpha: 0.62, both: true }); R.shadows(false);
  for (const b of race.boxes) if (b.back <= 0 && on(b)) { const gold = race.gold[b.row] === b.col, y = 0.45 + SIN(t * 2 + b.d) * 0.1; shadow1(b, 0.9); R.draw(gold ? M.gold : M.crate, { x: b.x, y, z: b.z, yaw: b.th + t * (gold ? 1.6 : 0.9) + b.d, mat: MAT.built, tex: world.tex.surf, gloss: gold ? 1 : 0 }); if (gold) { glow(b.x, y + 0.8, b.z, 2.6, [1, 0.72, 0.2], 0.34 + 0.08 * SIN(t * 5)); for (let k = 0; k < 9; k++) { const a = k * 2.4 + t * 1.3, q = (t * 0.6 + k * 0.37) % 1; glow(b.x + Math.cos(a) * 1.25, 0.3 + q * 2.4, b.z + Math.sin(a) * 1.25, 0.17 * Math.abs(SIN(t * 7 + k * 1.9)) + 0.03, [1, 0.95, 0.7], 1 - q); } } }
  for (const b of [...race.cans, ...(race.urea ? [race.urea] : [])]) if (b.back <= 0 && on(b)) { shadow1(b, 0.8); R.draw(M[b.kind], { x: b.x, y: 0.2 + SIN(t * 2.4 + b.s) * 0.06, z: b.z, yaw: b.th + Math.PI + SIN(t * 1.3 + b.s) * 0.5, s: 1.15, mat: MAT.built, tex: world.tex.surf, gloss: 0.5 }); }
  for (const h of hazards) if (on(h, 260)) {
    if (h.kind === "hole") R.draw(M.hole, { x: h.x, z: h.z, gloss: 0 });
    if (h.kind === "bale") { shadow1(h, 1); R.draw(M.bale, { x: h.x, z: h.z, yaw: h.th + h.id, mat: MAT.built, tex: world.tex.surf, gloss: 0 }); }
    if (h.kind === "cam") { const p = T.at(h.s), d = p.half + 1.2; R.draw(M.line, { x: h.x, z: h.z, yaw: p.th, gloss: 0 }); R.draw(M.cam, { x: h.x + p.rx * d, z: h.z + p.rz * d, yaw: p.th }); if (SIN(t * 6) > 0.3) glow(h.x + p.rx * d, 4.35, h.z + p.rz * d, 0.5, [1, 0.6, 0.1], 0.9); }
    if (h.kind === "tractor") { R.draw(M.tractor, { x: h.x, z: h.z, yaw: h.th, gloss: 0.4 }); if (SIN(t * 8) > 0) glow(h.x - Math.sin(h.th) * 0.8, 3.05, h.z - Math.cos(h.th) * 0.8, 0.55, [1, 0.6, 0.1], 0.9); }
  }
  for (const c of cars) if (c.tr && on(c.tr)) R.draw(M.trailer, { x: c.tr.x, z: c.tr.z, yaw: c.tr.th, mat: MAT.built, tex: world.tex.surf, gloss: 0.1 });
  for (const p of P) drawCarModel(R, p.m, p);
  for (const h of shots) if (on(h, 300)) { shadow1(h, h.kind === "rocket" ? 0.5 : 0.6); if (h.kind === "rocket") { R.draw(M.rocket, { x: h.x, y: h.y, z: h.z, yaw: h.th, roll: t * 5, gloss: 0.8 }); for (let k = 0; k < 4; k++) glow(h.x - Math.sin(h.th) * (1 + k * 0.4), h.y, h.z - Math.cos(h.th) * (1 + k * 0.4), 0.6 - k * 0.1, k ? [1, 0.45, 0.1] : [1, 0.9, 0.6], 0.9); } else R.draw(M.lump, { x: h.x, y: h.y, z: h.z, yaw: t * 9, pitch: t * 13, s: 1.15, gloss: 0.6 }); }
  if (G.solo) { const g = ghostAt(me.t), spec = CARS[G.ghost.car], m = models[spec.id]; R.draw(m.body, { x: g.x, z: g.z, yaw: g.th, s: SIZE, alpha: clamp(Math.hypot(g.x - me.x, g.z - me.z) / 14, 0.12, 0.45), paint: m.paint, tint: rgb(spec.color) }); }
  for (const p of G.parts) { p.t -= dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; if (p.fall) p.vy -= p.fall * dt; const k = 1 - p.t / p.life; if (p.t > 0 && R.sees(p.x, p.z)) (p.glow ? glow : sprite)(p.x, p.y, p.z, p.fall ? p.s : p.s * (0.45 + k * 1.4), p.tint, p.glow ? clamp((1 - k) * 2, 0, 1) : clamp((1 - k) * 1.2, 0, 0.55), p.fall && p.glow ? 4.5 : 1, p.roll); }
  G.parts = G.parts.filter((p) => p.t > 0); for (const p of P) aura(p); R.end(); tags(P, dt);
}
/** Names over the cars near you; a car that was just hurt says by what. */
const TAGS = CARS.map(() => { const d = document.createElement("div"); $("tags").append(d); return d; });
function tags(P, dt) {
  TAGS.forEach((el, i) => {
    const v = G.vis[i], p = P.find((q) => q.i === i), hurt = v?.tag; if (hurt && (hurt.t -= dt) <= 0) v.tag = null;
    const at = p && i !== G.race.me && p.dist < (v.tag ? 170 : 42) && p.dist > 5 && R.project(p.x, p.y + p.m.high * SIZE + 0.35, p.z); if (!at || at[0] < 0.03 || at[0] > 0.97 || at[1] < 0.03 || at[1] > 0.95) { el.style.display = "none"; return; }
    const text = v.tag ? `${v.tag.text} · ${p.c.spec.name}` : p.c.spec.name; if (el.textContent !== text) el.textContent = text; el.className = v.tag ? (v.tag.good ? "mine" : "hurt") : "";
    el.style.display = "block"; el.style.opacity = v.tag ? 1 : clamp((42 - p.dist) / 14, 0, 0.85); el.style.transform = `translate(${(at[0] * S.w).toFixed(1)}px,${(at[1] * S.h).toFixed(1)}px) translate(-50%,-100%) scale(${v.tag ? 1 : clamp(16 / p.dist, 0.65, 1).toFixed(2)})`;
  });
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
    const roll = c.roll > 0 && !(c.item in POWERS) ? ROLL[Math.floor(G.t * 14) % ROLL.length] : c.item, gold = roll in POWERS; set("item", (roll || "") + (c.roll > 0 ? "~" : ""), (el) => { el.className = "hud" + (roll ? " has" : "") + (gold ? " gold" : ""); el.innerHTML = roll ? `<svg viewBox="0 0 48 48">${ICON[roll]}</svg><span>${c.roll > 0 ? "" : ITEMS[roll] || POWERS[roll]}</span>` : ""; });
    set("fuel", `${c.fuel}${c.nitro > 0 ? "!" : ""}`, (el) => { el.className = "hud" + (c.fuel ? " has" : "") + (c.nitro > 0 ? " burn" : ""); }); set("fuelFill", Math.round(((Math.min(3, c.fuel + (c.batt || 0))) / 3) * 60), (el, v) => (el.style.transform = `translateY(${60 - v}px)`));
    const w = G.warn, now = w && w.t < 0.5; set("warn", w ? w.kind + (now ? "!" : "") : "", (el) => { el.className = "hud" + (w ? " on" : "") + (now ? " now" : ""); if (w) el.querySelector("b").textContent = now ? "קפיצה!" : WARN[w.kind]; }); if (w) $("warnBar").style.transform = `scaleX(${clamp(w.t / 1.6, 0, 1)})`;
    set("urea", c.urea === null ? "-" : Math.ceil(c.urea * 20), (el, v) => { el.style.display = v === "-" ? "none" : ""; el.className = "tag hud" + (c.smoke ? " low" : ""); el.style.setProperty("--w", v * 5 + "%"); });
  }
  set("mud", Math.ceil(clamp(c.mud * 1.6, 0, 1) * 20), (el, v) => (el.style.opacity = v / 20)); set("haze", c.smoke, (el, v) => (el.style.opacity = v * 0.5)); G.flash = Math.max(0, (G.flash || 0) - 0.04); set("flash", Math.ceil(G.flash * 10), (el, v) => (el.style.opacity = v / 10));
  if (c.wrong > 1.2) say("הפוך!", 400); drawMap();
}
const ROLL = Object.keys(ITEMS), WARN = { mud: "כדור בוץ מאחור", rocket: "רקטה בדרך אליך", swap: "מחליפים איתך" };
/** The fuel gauge is the outline of what you collect, a jerrycan or a barrel, and fills with it. */
const SHAPE = {
  petrol: ["M10 22h26v-7h10v7h2a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z", '<path d="M18 30l28 28M46 30 18 58"/>', "M14 22v-9h19v9", "#e0382c"],
  diesel: ["M12 12q20-8 40 0v10q3 1 0 3v13q3 1 0 3v13q3 1 0 3v3q-20 8-40 0v-3q-3-2 0-3V41q-3-2 0-3V25q-3-2 0-3z", '<path d="M12 23q20 7 40 0M12 40q20 7 40 0M12 12q20 7 40 0"/>', "", "#f0a91c"],
};
function buildGauge(f) { const [d, inner, handle, col] = SHAPE[f]; $("fuel").innerHTML = `<svg viewBox="0 0 64 68"><clipPath id="can"><path d="${d}"/></clipPath><path d="${d}" fill="#0c0f12cc"/><g clip-path="url(#can)"><rect id="fuelFill" x="0" y="5" width="64" height="62" fill="${col}"/><path d="M0 25h64M0 45h64" stroke="#0007" stroke-width="1.5"/></g><g fill="none" stroke="#fff" stroke-width="2" opacity=".35">${inner}</g><path d="${d}${handle}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg><span>${f === "diesel" ? "סולר" : "בנזין"}</span>`; }
// item pictures, 48 × 48
const ICON = {
  shield: '<path d="M24 3 42 10v13c0 11-8 18-18 22C14 41 6 34 6 23V10z" fill="#2f86d6" stroke="#0e2d4a" stroke-width="2"/><path d="M24 7v33C15 36 10 31 10 22v-9z" fill="#8fcbff"/>',
  sneak: '<path d="M3 10h11v28H3zM34 10h11v28H34z" fill="#8a949b"/><path d="M19 44V14l5-9 5 9v30z" fill="#f2f4f5" stroke="#22272b" stroke-width="2"/><path d="M21 15h6v8h-6z" fill="#27323a"/>',
  dash: '<path d="M22 24 8 12h12l17 12-17 12H8z" fill="#ff7a1c" stroke="#5a2204" stroke-width="2"/><path d="M41 6l-3 11 8-3-5 10 5 10-8-3 3 11" fill="none" stroke="#ffd24a" stroke-width="3"/>',
  seat: '<path d="M13 5h14c5 0 6 4 6 8l2 17h6v9H15c-4 0-6-3-6-7z" fill="#e2891c" stroke="#4a2a05" stroke-width="2"/><path d="M16 8l12 22M28 8 18 30" stroke="#22272b" stroke-width="3.500"/><circle cx="23" cy="25" r="3.500" fill="#c9302c"/>',
  trunk: '<path d="M5 27h38v13H5z" fill="#868b91" stroke="#22272b" stroke-width="2"/><path d="M7 27 13 6h26l4 5-30 3z" fill="#aeb4b9" stroke="#22272b" stroke-width="2"/><path d="M14 18h22v9H14z" fill="#17191c"/><path d="M6 31h7v4H6zM35 31h7v4h-7z" fill="#e03a2c"/>',
  cruise: '<circle cx="24" cy="24" r="18" fill="none" stroke="#22272b" stroke-width="5"/><circle cx="24" cy="24" r="6" fill="#22272b"/><path d="M8 22l12 1M40 22l-12 1M24 30v11" stroke="#22272b" stroke-width="5"/><path d="M33 4l10 6-10 6z" fill="#2fae5f"/>',
  long: '<path d="M19 45 22 6h4l3 39z" fill="#4c5156"/><path d="M24 10v4M24 19v5M24 29v7" stroke="#fff" stroke-width="2.500"/><circle cx="36" cy="12" r="7" fill="#ffc233"/><path d="M2 45q9-18 17-20l-2 20zM46 45q-9-18-17-20l2 20z" fill="#c9a24c"/>',
  trailer: '<path d="M3 27h32v6H3zM35 29h10v3H35z" fill="#7a8187"/><path d="M6 13h12v14H6zM20 13h12v14H20z" fill="#dcb04a" stroke="#7a5a14" stroke-width="2"/><circle cx="19" cy="36" r="7" fill="#1c1d1f"/><circle cx="19" cy="36" r="3" fill="#b4babd"/>',
  rocket: '<path d="M14 34C14 18 24 6 43 5c-1 19-13 29-29 29z" fill="#f1f0ea" stroke="#22272b" stroke-width="2"/><path d="M31 7c5-2 9-2 12-2 0 3 0 7-2 12z" fill="#d0281d"/><circle cx="29" cy="19" r="4" fill="#3f8fd0" stroke="#22272b" stroke-width="2"/><path d="M15 24 6 29l8 1zM24 33l-5 9-1-8z" fill="#d0281d"/><path d="M13 35 3 45l5-1 2 3z" fill="#ff9a1c"/>',
  hole: '<path d="M2 18h44v24H2z" fill="#6a6b70"/><path d="M9 31c2-8 9-7 14-8s14 1 16 7-6 9-14 9-18-1-16-8z" fill="#9a9894"/><path d="M13 31c2-5 7-5 11-6s10 1 11 5-5 6-10 6-13-1-12-5z" fill="#17130f"/>',
  cam: '<path d="M22 26h5v20h-5z" fill="#9aa2a7"/><rect x="9" y="8" width="30" height="21" rx="3" fill="#dfe3e4" stroke="#22272b" stroke-width="2"/><circle cx="24" cy="18.500" r="7" fill="#15181c"/><circle cx="24" cy="18.500" r="3" fill="#4f86b5"/><path d="M37 3l8-2-3 6z" fill="#f5c518"/>',
  mud: '<path d="M6 12Q24 2 42 12l3 26H3z" fill="#86a3b5" stroke="#22272b" stroke-width="2"/><path d="M16 14c6-4 8 3 14 1s9 6 5 9 1 9-6 9-5 5-10 2-9 0-9-6 1-12 6-15z" fill="#533a22"/><circle cx="38" cy="32" r="3" fill="#533a22"/>',
  tractor: '<path d="M6 22h22l4 8h8v8H6z" fill="#b5301f"/><path d="M8 8h14v15H8z" fill="#27323a" stroke="#b5301f" stroke-width="3"/><path d="M33 14h3v16h-3z" fill="#222"/><circle cx="14" cy="36" r="9" fill="#1c1d1f"/><circle cx="14" cy="36" r="4" fill="#d8b24a"/><circle cx="38" cy="39" r="6" fill="#1c1d1f"/><circle cx="38" cy="39" r="2.500" fill="#d8b24a"/>',
  swap: '<path d="M6 17h26v-7l12 11-12 11v-7H6z" fill="#3f8fd0"/><path d="M42 31H20v-6L6 36l14 10v-7h22z" fill="#e2891c"/>',
  tank: '<rect x="9" y="11" width="30" height="33" rx="4" fill="#c3261f" stroke="#22272b" stroke-width="2"/><path d="M14 17l20 21M34 17L14 38" stroke="#7d1511" stroke-width="3"/><path d="M14 11V5h14v6M32 11l7-7" stroke="#22272b" stroke-width="4" fill="none"/>',
};

// ---------- loop ----------
let last = performance.now(), slow = 0; const STEPS = [[0.82], [0, 2], [0.68], [0, 1], [0.55], [0.45]]; // [resolution, effects]: what is given up, one after the other
let given = 0; const lower = () => { const k = STEPS[given]; if (!k || Q.has("fx")) return; given++; store.set("given", given); if (k[0]) S.q = k[0]; if (k[1]) R.fx = k[1]; layout(); };
for (let n = store.get("given", 0) - 1; n > 0; n--) lower(); // start where this phone ended last time, one step better
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; G.t += dt;
  if (G.mode === "race" || G.mode === "end") {
    if (G.count > 0) { G.count -= dt; const n = Math.ceil(G.count); if (n !== G.lastCount) { G.lastCount = n; if (n > 0) { say(String(n), 900); A.sfx.count(); } else { say("סעו!", 800); A.sfx.go(); } } }
    if (G.count <= 0) { G.acc += dt; while (G.acc >= DT) { G.acc -= DT; step(); } }
    const c = G.me; A.motor(c.v, G.mode === "race", !!c.drift, c.rug, c.boost > 0); hud();
  }
  // resolution gives way before the frame rate does; before drawing, because a resize empties the picture
  if (!document.hidden && dt < 0.1) { if (dt > 1 / 48) slow++; else slow = Math.max(0, slow - 0.5); if (slow > 40) { slow = 0; lower(); } }
  draw(dt);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) A.motor(0, false); });

// ---------- menu ----------
function menu() { setMode("menu"); $("mute").textContent = A.isMuted() ? "סאונד כבוי" : "סאונד פועל"; }
for (const [id, l] of Object.entries(LEVELS)) { const b = document.createElement("button"); b.textContent = l.name; b.onclick = () => level(id); b.dataset.id = id; $("levels").append(b); }
function level(id) { G.level = LEVELS[id] ? id : "mid"; store.set("level", G.level); for (const b of $("levels").children) { b.classList.toggle("sel", b.dataset.id === G.level); b.setAttribute("aria-pressed", b.dataset.id === G.level); } }
const HOW = {
  shield: "שלוש שניות. מי שמרים אותו ממש לפני הפגיעה, מחזיר אותה לשולח", mud: "עף ישר קדימה: קודם מכוונים. מתחמקים בקפיצה", hole: "נשאר מאחוריך. מתחמקים בקפיצה", cam: "תופסת את מי שעובר מהר. מאטים על השול", tractor: "טרקטור לפני המוביל. רק עוקפים מהצד", swap: "נטען שנייה ומחליף עם מי שלפניך. קפיצה בזמן מבטלת", tank: "ממלא את כל הדלק",
  sneak: "שלוש שניות שעוברים דרך כולם", dash: "נגיחה קצרה: מי שבדרך מסתחרר", seat: "שנייה וחצי שבה כל פגיעה חוזרת לשולח", trunk: "בולע את הפגיעה הבאה, והיא שלך", cruise: "הרכב נוהג לבד, ומהר", long: "מאיץ עוד ועוד, עד שנוגעים במשהו", trailer: "מפיל חבילות קש. מתחמקים בקפיצה", rocket: "מתבייתת על מי שלפניך. מתחמקים בקפיצה ברגע האחרון",
};
function help(on) {
  $("help").classList.toggle("open", on); if (!on) return; const own = Object.fromEntries(CARS.map((c) => [SPECIALS[c.id], c.name])), row = (k) => `<div><svg viewBox="0 0 48 48">${ICON[k]}</svg><p><b>${ITEMS[k] || POWERS[k]}</b>${own[k] ? ` <i>${own[k]}</i>` : ""}<br>${HOW[k]}</p></div>`;
  $("helpBody").innerHTML = `<p>${touch ? "הגז אוטומטי. צד שמאל: גוררים כדי לפנות, והחלקה מהירה למעלה שורפת דלק. צד ימין: נגיעה לקפיצה, החזקה בפנייה להחלקה, ושחרור לדחיפה." : "חיצים לפנייה, רווח לקפיצה (בפנייה: החלקה), X לפריט, חץ למעלה לדלק. הגז אוטומטי."}</p><p>בנזין בג׳ריקן אדום, סולר בחבית שחורה. הסוג הלא נכון מוחק מנה.</p><h3>ארגזים רגילים</h3><section>${Object.keys(ITEMS).map(row).join("")}</section><h3>הארגז הזהוב: הכוח של הרכב שלך</h3><section class="gold">${Object.keys(POWERS).map(row).join("")}</section>`;
}
$("howBtn").onclick = () => help(true); $("helpX").onclick = () => help(false); level(G.level);
const flagOf = (i) => FLAGS.find((f) => f.id === store.get("flag", null)) || FLAGS.find((f) => f.id === CARS[i].flag);
for (const f of FLAGS) { const b = document.createElement("button"), c = flagCanvas(f, 96, 64); b.setAttribute("aria-label", f.name); b.append(c); b.onclick = () => { store.set("flag", f.id); pick(0); }; $("flags").append(b); }
const bar = (n, v) => `<span>${n}<u style="--w:${v * 20}%"></u></span>`;
/** d: 1 = the car waiting on the left, -1 = the one on the right */
function pick(d) {
  SHOW.to += d; G.car = (((G.car + d) % n8) + n8) % n8; const c = CARS[G.car], m = models[c.id]; G.flag = flagOf(G.car); store.set("car", G.car);
  $("name").innerHTML = `${c.name}<small>אורך ${m.len.toFixed(1)} מ׳ · גובה ${m.high.toFixed(1)} מ׳ · ${c.fuel === "diesel" ? "סולר" : "בנזין"} · הכוח: ${POWERS[SPECIALS[c.id]]}</small>`;
  $("stats").innerHTML = bar("מהירות", c.speed) + bar("תאוצה", c.accel) + bar("פניות", c.handling) + bar("משקל", c.weight);
  [...$("flags").children].forEach((b, i) => b.classList.toggle("sel", FLAGS[i] === G.flag));
}
SHOW.at = SHOW.to = G.car; pick(0); $("next").onclick = () => pick(1); $("prev").onclick = () => pick(-1);
let swipe = null; $("menu").addEventListener("pointerdown", (e) => { swipe = e.target.closest("button") ? null : toStage(e).x; });
addEventListener("pointerup", (e) => { if (swipe === null) return; const d = toStage(e).x - swipe; swipe = null; if (G.mode === "menu" && !$("help").classList.contains("open") && Math.abs(d) > 40) pick(d > 0 ? 1 : -1); });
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
