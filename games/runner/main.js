import { createRenderer, rgb } from "./gl.js";
import { buildMeshes, buildTiles } from "./meshes.js";
import * as A from "./audio.js";
import { loadChains, dayLabel } from "./data.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const store = {
  get(k, d) { try { const v = localStorage.getItem("runner." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("runner." + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
function rngFrom(seed) { let s = (seed >>> 0) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function hash(i, k = 0) { let h = (Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const strHash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const LANES = [-2.1, 0, 2.1];
const SEATS = 4, HOME_Z = -24, RING_R = 5.9, TURN_T = 3.6;
const DAY = { fog: rgb(0xf4c6a4), top: rgb(0xd68c9c), mid: rgb(0xeda89c), low: rgb(0xf8d0a0), sun: rgb(0xfff1b4), shade: [1, 0.9, 1.06], sunY: 0.5, sunX: -0.3 };
const DUSK = { fog: rgb(0xf0a07a), top: rgb(0xa0688c), mid: rgb(0xd8806e), low: rgb(0xf3a560), sun: rgb(0xffa83a), shade: [0.96, 0.8, 1.1], sunY: 0.4, sunX: -0.25 };
const envAt = (d) => ({ fog: mix3(DAY.fog, DUSK.fog, d), skyTop: mix3(DAY.top, DUSK.top, d), skyMid: mix3(DAY.mid, DUSK.mid, d), skyLow: mix3(DAY.low, DUSK.low, d), sun: mix3(DAY.sun, DUSK.sun, d), shade: mix3(DAY.shade, DUSK.shade, d), sunY: lerp(DAY.sunY, DUSK.sunY, d), sunX: lerp(DAY.sunX, DUSK.sunX, d), fogN: 45, fogF: 200 });

const canvas = $("gl");
let R, M, TILES;
const G = { mode: "menu", chains: [], ci: 0, run: null, idleS: 0, t: 0, scale: 1, fixedScale: /[?&]q=1/.test(location.search), seenTut: store.get("tutorial", false), real: false, gas: false, keyGas: false, camH: 0, boost: 0 };

// ---------------------------------------------------------------- level
const V0 = 11.5, RAMP = 0.7, LIMIT_F = [1.02, 0.96, 0.89, 0.85, 0.83];
/** base speed along the ride: calm start, steadily faster, a small step at each stop, the destination and the U-turn */
function baseSpeed(prog, stepK) { return V0 * (1 + RAMP * prog + stepK); }
function genLevel(ride, key, ri) {
  const rnd = rngFrom(strHash(key + ride.dest) + Math.round(ride.km * 13));
  const T = clamp(44 + Math.sqrt(ride.km) * 4.2, 48, 80), half = Math.round((T * 15) / 2), L = 2 * half - 10;
  const level = ri + G.boost, items = [], occ = [];
  const add = (it) => { it.leg = it.s > half ? 1 : 0; items.push(it); return it; };
  const free = (s, r) => !occ.some((o) => Math.abs(o.s - s) < o.r + r);
  // riders → zones between stops, each gets off at one stop (the last stop is the destination)
  const riders = ride.riders.map((name, i) => ({ id: i, name, v: i % 6, drop: -1, zone: 0, boarded: false, delivered: false }));
  const m = ride.stations.length, sPos = [];
  for (let k = 1; k <= m; k++) sPos.push(Math.round(95 + ((half - 140) * k) / (m + 1)));
  const waiting = riders.slice(), aboard = [];
  for (let z = 0; z <= m; z++) {
    const batch = waiting.splice(0, SEATS - aboard.length); batch.forEach((rd) => (rd.zone = z)); aboard.push(...batch);
    if (z < m) {
      const cap = waiting.length ? aboard.length : Math.max(1, aboard.length - (m - z - 1));
      const n = clamp(waiting.length ? Math.min(waiting.length, aboard.length) : 1 + (rnd() > 0.5 ? 1 : 0), 1, Math.max(1, cap));
      aboard.splice(0, n).forEach((rd) => (rd.drop = z));
    }
  }
  riders.forEach((rd) => { if (rd.drop < 0) rd.drop = m; });
  sPos.forEach((s, k) => { add({ t: "station", s, k, name: ride.stations[k] }); occ.push({ s, r: 30 }); });
  let lastLane = 1;
  for (let z = 0; z <= m; z++) {
    const lo = z === 0 ? 80 : sPos[z - 1] + 38, hi = z === m ? half - 55 : sPos[z] - 42, zr = riders.filter((rd) => rd.zone === z);
    zr.forEach((rd, i) => {
      const s = lo + ((hi - lo) * (i + 0.5)) / zr.length + (rnd() - 0.5) * 8;
      let lane = Math.floor(rnd() * 3); if (lane === lastLane) lane = (lane + 1 + Math.floor(rnd() * 2)) % 3; lastLane = lane;
      add({ t: "person", s, lane, rider: rd }); occ.push({ s, r: 14 });
    });
  }
  // set pieces, a few more of them (and new kinds) as the day's rides go on
  const kinds = level < 1 ? ["bridge"] : level < 2 ? ["bridge", "gap", "grid"] : ["bridge", "works", "gap", "grid", "gap"];
  const pieces = (from, to, n) => {
    for (let i = 0; i < n; i++) {
      const kind = kinds[Math.floor(rnd() * kinds.length)], len = kind === "gap" ? 20 : kind === "grid" ? 8 : 24;
      for (let tries = 0; tries < 40; tries++) {
        const s = from + (to - from) * (tries < 3 ? (i + 0.3 + rnd() * 0.4) / n : rnd());
        if (!free(s, len / 2 + 14)) continue;
        const sign = { bridge: "גשר צר: נתיב אחד פתוח", works: "עבודות בכביש: נתיב אחד פתוח", gap: "בור בכביש! רמפה וקפיצה", grid: "סורג בקר: משחררים את הגז" }[kind];
        add(kind === "gap" ? { t: "gap", s, sign } : kind === "grid" ? { t: "grid", s, len, sign } : { t: "corridor", v: kind, s, len, open: Math.floor(rnd() * 3), sign });
        occ.push({ s: s + len / 2, r: len / 2 + 10 }); break;
      }
    }
  };
  pieces(sPos.length ? sPos[0] - 20 : 120, half - 70, 1 + (level > 0 ? 1 : 0)); pieces(half + 70, L - 80, 1 + (level > 1 ? 1 : 0));
  const obstacle = (s, prog) => {
    const lane = Math.floor(rnd() * 3), pool = ["pothole", "cones"];
    if (prog > 0.12 || level > 0) pool.push("sheep", "barrier", "tractor", "hen");
    if (level >= 1) pool.push("birds", "donkey", "tractor");
    if (level >= 2) pool.push("dog", "camel", "birds");
    const k = pool[Math.floor(rnd() * pool.length)];
    const walker = (kind, o) => add({ t: "walker", kind, s, lane, x: o.x ?? LANES[lane], vx: o.vx, trig: o.trig, hw: o.hw, dl: o.dl, low: o.low, ph: rnd() * 6 });
    const side = rnd() > 0.5 ? 1 : -1;
    switch (k) {
      case "tractor": add({ t: "tractor", s, lane, low: false, hw: 1.0, dl: 2.5, v: 6.5, moving: false, drops: level >= 1 && rnd() > 0.45 }); break;
      case "sheep": { const lanes = rnd() > 0.5 ? [lane, (lane + 1) % 3] : [lane]; for (const l of lanes) add({ t: "sheep", s: s + (rnd() - 0.5) * 2, lane: l, low: false, hw: 0.95, dl: 1.2, ph: rnd() * 6 }); break; }
      case "barrier": add({ t: "barrier", s, lane, low: true, hw: 1.0, dl: 0.7 }); break;
      case "cones": add({ t: "cones", s, lane, low: true, hw: 0.8, dl: 0.8 }); break;
      case "hen": walker("hen", { x: side * 6.5, vx: -side * 4.2, trig: 38, hw: 0.45, dl: 0.6, low: true }); break;
      case "dog": walker("dog", { x: side * 6, vx: -side * 3.4, trig: 42, hw: 0.55, dl: 0.9, low: true }); break;
      case "donkey": walker("donkey", { vx: (rnd() > 0.5 ? 1 : -1) * 0.9, trig: 90, hw: 0.8, dl: 1.2, low: false }); break;
      case "camel": walker("camel", { vx: (rnd() > 0.5 ? 1 : -1) * 0.8, trig: 90, hw: 1.0, dl: 1.5, low: false }); break;
      case "birds": add({ t: "birds", s, x: side * 9, vx: -side * 5.5, trig: 62, hw: 1.9, dl: 1.6, ph: rnd() * 6 }); break;
      default: add({ t: "pothole", s, lane, low: true, hw: 0.95, dl: 1.0 });
    }
  };
  const run = (from, to, g0, g1) => {
    let s = from;
    while (s < to) { const prog = (s - from) / (to - from); s += lerp(g0, g1, prog) + rnd() * 12; if (s > to || !free(s, 22)) continue; obstacle(s, s / L); occ.push({ s, r: 12 }); }
  };
  run(75, half - 45, 44, 31); run(half + 45, L - 55, 38, 27);
  for (let s = 140; s < L - 60; s += L / 6) { let ss = s + (rnd() - 0.5) * 30; if (Math.abs(ss - half) < 40) ss += 60; for (let k = 0; k < 6 && !free(ss, 12); k++) ss += 14; add({ t: "can", s: ss, lane: Math.floor(rnd() * 3) }); occ.push({ s: ss, r: 8 }); }
  items.sort((a, b) => a.s - b.s);
  // the timer: the time a run WITHOUT gas needs (stops, destination and U-turn steps included), times a factor that tightens ride by ride
  let t0 = 6.4, stepK = 0;
  for (let s = 0; s < L; s += 2) { if (sPos.some((p) => Math.abs(p - s) < 1)) stepK += 0.03; if (Math.abs(s - half) < 1) stepK += 0.08; t0 += 2 / baseSpeed(s / L, stepK); }
  return { T, L, half, items, riders, m, t0, limit: Math.round(t0 * LIMIT_F[Math.min(level, 4)] - 2.6 * riders.length) };
}

// ---------------------------------------------------------------- world mapping
const wz = (r, leg, s) => (leg ? s - 2 * r.half - 6 : -s);
const wx = (leg, lat) => (leg ? -lat : lat);
const RING = (r) => ({ x: 0, z: -(r.half + 3) - RING_R });
function turnPose(r, u) {
  const C = RING(r), a = Math.PI * 2 * (u * 0.7 + 0.3 * smooth(u));
  let h = (Math.PI / 2 - a) * smooth(u / 0.1); h += (Math.PI / 2) * smooth((u - 0.9) / 0.1);
  return { x: C.x + RING_R * Math.sin(a), z: C.z + RING_R * Math.cos(a), h };
}

// ---------------------------------------------------------------- run state
function startRun(ci, ri) {
  const ch = G.chains[ci], ride = ch.rides[ri], lv = genLevel(ride, ch.key + ri, ri);
  G.run = {
    ci, ri, ch, ride, ...lv, s: 0, x: 0, lane: 1, y: 0, vy: 0, speedMul: 0.2, gasV: 0, speed: 0, fuel: 100, time: 0, timeLeft: lv.limit, seats: Array(SEATS).fill(null),
    picked: 0, delivered: 0, crashes: 0, inv: 0, shake: 0, phase: "out", phaseT: 0, dusk: 0, done: false, over: 0, puffs: [], puffT: 0, flights: [], exits: [], bob: 0,
    tickAt: 99, fuelWarned: false, stepK: 0, combo: 0, comboBest: 0, bonus: 0, dropQ: [], late: false, dir: -1, bendK: 1, hudKey: "", warned: {},
  };
  for (const it of G.run.items) { it.done = false; it.hit = false; it.fly = 0; it.active = false; it.age = 0; }
  G.camH = 0; G.gas = false;
  setMode("run");
  $("hTitle").textContent = "← " + ride.dest;
  buildSeatsHud();
  toast(ride.driver ? `${ride.driver} נוהג/ת · ${ride.riders.length} מחכים` : `${ride.riders.length} מחכים בדרך`, 2400);
  updateMuteBtn();
}
function buildSeatsHud() { $("hSeats").innerHTML = Array.from({ length: SEATS }, () => '<span class="seat">—</span>').join(""); }
let toastTimer = 0;
function toast(msg, ms = 1400, warn = false) {
  const t = $("toast"); t.className = warn ? "warn" : ""; t.innerHTML = ""; const sp = document.createElement("span"); sp.textContent = msg; t.appendChild(sp);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.innerHTML = ""; }, ms);
}
const laneX = (l) => LANES[l];
const laneOf = (x) => (x < -1.05 ? 0 : x > 1.05 ? 2 : 1);
function setLane(d) { const r = G.run; if (!r || r.done || G.mode !== "run" || r.phase === "arrive" || r.phase === "turn") return; const nl = clamp(r.lane + d, 0, 2); if (nl !== r.lane) { r.lane = nl; A.sfx.lane(); } }
function hop() { const r = G.run; if (!r || G.mode !== "run" || r.y > 0.05 || r.phase === "arrive" || r.phase === "turn") return; r.vy = 9.2; A.sfx.hop(); }
const gasOn = () => G.gas || G.keyGas || G.botGas;

function bot(r) {
  const cost = [0, 0, 0]; let grid = false, rampNear = false;
  const mode = G.botMode || "gas", LA = mode === "decent" ? clamp(r.speed * 0.9, 12, 38) : 38;
  for (const it of r.items) {
    const ds = it.s - r.s; if (it.leg !== (r.phase === "back" ? 1 : 0)) continue;
    if (it.t === "grid" && ds > -2 && ds < it.len + 24) grid = true;
    if (it.t === "gap" && ds > -3 && ds < 40) rampNear = true;
    if (ds < -1 || ds > LA || it.done || it.hit) continue;
    const w = 1.2 - ds / LA;
    if (it.t === "person") cost[it.lane] -= 8 * w; else if (it.t === "can") cost[it.lane] -= 1.5 * w;
    else if (it.t === "station" || it.t === "gap" || it.t === "grid") continue;
    else if (it.t === "corridor") { for (let l = 0; l < 3; l++) if (l !== it.open) cost[l] += 20; }
    else if (it.t === "walker" || it.t === "birds") cost[laneOf(it.x + (it.vx || 0) * 0.4)] += (it.low ? 2 : 10) * w;
    else if (it.t === "bale") cost[laneOf(it.lat)] += 12 * w;
    else cost[it.lane] += (it.low ? 3 : 12) * w * (it.t === "tractor" ? 1.2 : 1);
  }
  let best = r.lane, bc = 1e9;
  for (let l = 0; l < 3; l++) { const c = cost[l] + Math.abs(l - r.lane) * 0.8; if (c < bc) { bc = c; best = l; } }
  if (best !== r.lane && Math.abs(r.x - laneX(r.lane)) < 0.3) setLane(Math.sign(best - r.lane));
  G.botGas = mode === "none" ? rampNear && false : mode === "decent" ? (!grid && r.fuel > 30 && Math.floor(r.time / 4) % 2 === 0) || rampNear : (!grid && r.fuel > 30) || rampNear;
  for (const it of r.items) { const ds = it.s - r.s; if (it.leg !== (r.phase === "back" ? 1 : 0)) continue; if ((it.low || it.t === "birds" || it.t === "walker" && it.low) && !it.hit && ds > 3 && ds < 8.5 && r.y < 0.05 && (it.lane === r.lane || it.t === "walker" || it.t === "birds")) hop(); }
}

const HAZ = new Set(["pothole", "cones", "barrier", "sheep", "tractor", "walker", "birds", "bale"]);
function timePop(r, sec, label) {
  r.timeLeft += sec; r.bonus += sec;
  const d = document.createElement("div"); d.className = "tpop"; d.dir = "ltr"; d.textContent = "+" + sec + (label ? " " + label : ""); $("hud").appendChild(d); setTimeout(() => d.remove(), 1300);
}
function crash(r, why) {
  r.crashes++; r.combo = 0; r.inv = 1.3; r.shake = 0.4; r.speedMul = 0.35; A.sfx.crash();
  toast(why || ["אאוץ׳!", "קראש!", "הופה!"][r.crashes % 3], 900, true);
}
function dropOff(r, rd, atS, name) {
  const idx = r.seats.indexOf(rd); if (idx < 0) return; r.seats[idx] = null; rd.delivered = true; r.delivered++;
  timePop(r, 1);
  r.exits.push({ rd, t: 0, s: atS, leg: r.phase === "arrive" ? 0 : r.dir > 0 ? 1 : 0, fromX: r.x });
  A.sfx.drop();
}

function update(dt) {
  const r = G.run; if (!r) return;
  r.time += dt;
  if (G.auto) bot(r);
  r.gasV += ((gasOn() && r.fuel > 0 && r.phase !== "arrive" && r.phase !== "turn" ? 1 : 0) - r.gasV) * Math.min(1, dt * 4);
  const prog = clamp(r.s / r.L, 0, 1), leg = r.phase === "back" || r.phase === "done" ? 1 : 0;
  let base = baseSpeed(prog, r.stepK) * (1 + 0.38 * r.gasV);
  if (r.fuel <= 0) base *= 0.5;
  const target = r.phase === "done" ? 0 : 1;
  r.speedMul += (target - r.speedMul) * Math.min(1, dt * (r.phase === "done" ? 2.5 : 1.7));
  r.x += (laneX(r.lane) - r.x) * Math.min(1, dt * 12);
  r.vy -= 26 * dt; r.y = Math.max(0, r.y + r.vy * dt); if (r.y === 0 && r.vy < 0) r.vy = 0;
  r.inv = Math.max(0, r.inv - dt); r.shake = Math.max(0, r.shake - dt);
  if (r.phase === "out" || r.phase === "back" || r.phase === "done") {
    r.speed = base * r.speedMul; r.s += r.speed * dt;
    if (r.phase !== "done") {
      r.fuel = Math.max(0, r.fuel - dt * (100 / (r.t0 * 1.2)) * (1 + 1.3 * r.gasV));
      r.timeLeft -= dt;
      if (r.fuel <= 0 && !r.fuelWarned) { r.fuelWarned = true; toast("נגמר הדלק! מחפשים ג׳ריקן", 1800, true); }
      if (r.timeLeft < 10 && r.timeLeft > 0 && Math.floor(r.timeLeft) !== r.tickAt) { r.tickAt = Math.floor(r.timeLeft); A.sfx.tick(); }
    }
  } else { r.timeLeft -= dt; }
  r.bob += dt * r.speed * 0.9;
  if (r.timeLeft <= 0 && r.phase !== "done") { r.timeLeft = 0; r.late = true; r.phase = "done"; r.phaseT = 0; r.leaving = []; finishRun(); }
  // phases: the destination, the roundabout U-turn, the way back
  if (r.phase === "out" && r.s >= r.half) {
    r.phase = "arrive"; r.stepK += 0.04; r.phaseT = 0; r.lane = 1; r.s0 = r.s; r.dropN = 0; A.sfx.arrive();
    const gone = r.seats.filter(Boolean); toast(`הגעתם: ${r.ride.dest}`, 2400); r.leaving = gone.slice();
  }
  if (r.phase === "arrive") {
    r.phaseT += dt; r.dusk = Math.min(1, r.phaseT / 4); r.bendK = Math.max(0, 1 - r.phaseT / 0.8);
    r.s = lerp(r.s0, r.half + 3, smooth(r.phaseT / 2)); r.speed = (r.half + 3 - r.s0) / 2 * (1 - smooth(r.phaseT / 2) * 0.6);
    r.x += (0 - r.x) * Math.min(1, dt * 8);
    if (r.leaving.length && r.phaseT > 0.5 + r.dropN * 0.35) { dropOff(r, r.leaving.shift(), r.half, r.ride.dest); r.dropN++; }
    if (r.phaseT > 2.4 && !r.leaving.length || r.phaseT > 3.4) { r.phase = "turn"; r.phaseT = 0; r.x = 0; toast("פרסה במעגל התנועה!", 1500); }
  } else if (r.phase === "turn") {
    r.phaseT += dt; r.dusk = 1; r.speed = 9;
    if (r.phaseT >= TURN_T) { r.phase = "back"; r.stepK += 0.04; r.dir = 1; r.speedMul = 0.3; r.phaseT = 0; r.bendK = 0; toast("עכשיו חזרה הביתה! בזמן!", 2000); }
  } else if (r.phase === "back") { r.dusk = 1; r.bendK = Math.min(1, r.bendK + dt / 2); }
  if (r.phase === "back" && r.s >= r.L) { r.phase = "done"; r.phaseT = 0; finishRun(); }
  if (r.phase === "done") { r.phaseT += dt; r.over += dt; if (r.over > 1.8 && G.mode === "run") showResult(); }
  // items
  const live = r.phase === "out" || r.phase === "back" || r.phase === "done";
  for (const it of r.items) {
    if (it.leg !== leg) continue;
    const ds = it.s - r.s;
    if (it.t === "tractor") {
      if (ds < 95 && ds > -20) it.moving = true; if (it.moving) it.s += it.v * dt;
      if (it.drops && !it.dropped && ds < 30 && ds > 12 && live) { it.dropped = true; r.items.push({ t: "bale", s: it.s - 3, lat: laneX(it.lane), leg: it.leg, age: 0, hit: false, done: false, fly: 0 }); }
    } else if (it.t === "bale") { it.age += dt; if (it.age > 0.4) it.s -= 3.2 * dt; it.lat += Math.sin(it.age * 2) * dt * 0.6; }
    else if (it.t === "walker") {
      if (ds < it.trig) it.active = true;
      if (it.active) { it.x += it.vx * dt; if (it.kind === "camel" || it.kind === "donkey") { if (it.x > 2.6) it.vx = -Math.abs(it.vx); if (it.x < -2.6) it.vx = Math.abs(it.vx); } }
    } else if (it.t === "birds") { if (ds < it.trig) it.active = true; if (it.active) it.x += it.vx * dt; }
    if (it.fly > 0) it.fly += dt;
    if (live && !it.passed && ds < -2.5) {
      it.passed = true;
      if (!it.hit && HAZ.has(it.t)) { const lat = it.t === "walker" || it.t === "birds" ? it.x : it.t === "bale" ? it.lat : laneX(it.lane ?? 1); if (Math.abs(r.x - lat) < 3.0) { r.combo++; r.comboBest = Math.max(r.comboBest, r.combo); if (r.combo % 4 === 0) { timePop(r, 1, "קומבו"); A.sfx.fuel(); } } }
    }
    if (!live || r.phase === "done") continue;
    if (!it.warned && it.sign && ds < 75 && ds > 20) { it.warned = true; toast(it.sign, 2600, true); }
    if (it.done) continue;
    const dx = Math.abs(r.x - laneX(it.lane ?? 1));
    switch (it.t) {
      case "person":
        if (ds < 4 && ds > -4 && dx < 1.5 && Math.abs(ds) < 2.2) {
          const idx = r.seats.indexOf(null);
          if (idx < 0) { if (!it.warnedFull) { it.warnedFull = true; toast("הרכב מלא! מחכים לתחנה", 1400, true); } break; }
          it.done = true; it.pt = 0; it.fromX = r.x; r.seats[idx] = it.rider; it.rider.boarded = true; r.picked++; r.flights.push(it); timePop(r, 2);
          A.sfx.pick(); toast(`${it.rider.name} עולה! יורד/ת ב${it.rider.drop >= r.m ? r.ride.dest : r.ride.stations[it.rider.drop]}`, 1700);
        }
        break;
      case "station":
        if (r.s >= it.s) {
          it.done = true; const out = r.seats.filter((rd) => rd && rd.drop === it.k);
          if (out.length) { out.forEach((rd, i) => r.dropQ.push({ at: r.time + i * 0.25, rd, s: it.s, name: it.name })); r.stepK += 0.03; toast(`ירדו: ${out.map((rd) => rd.name).join(", ")}`, 1900); }
          else toast(`תחנה: ${it.name}`, 1000);
        }
        break;
      case "can":
        if (ds < 4 && ds > -4 && dx < 1.4 && Math.abs(ds) < 2) { it.done = true; r.fuel = Math.min(100, r.fuel + 30); A.sfx.fuel(); if (r.fuel > 25) r.fuelWarned = false; toast("דלק נוסף!", 800); }
        break;
      case "corridor":
        if (r.s > it.s && r.s < it.s + it.len && Math.abs(r.x - laneX(it.open)) > 1.15 && r.inv <= 0 && !it.hit) { it.hit = true; crash(r, "נתיב סגור!"); r.lane = it.open; }
        break;
      case "grid":
        if (r.s > it.s && r.s < it.s + it.len && r.gasV > 0.45 && !it.hit) { it.hit = true; crash(r, "הסורג מקשקש! שחררו את הגז"); }
        break;
      case "gap": {
        if (!it.launched && r.s >= it.s + 1.4 && r.s < it.s + 6 && r.y < 0.3) { it.launched = true; r.vy = clamp(7.5 + r.speed * 0.3, 9, 17); r.y = 0.05; A.sfx.hop(); toast("קפיצה!", 700); }
        if (!it.fell && r.s > it.s + 2.4 && r.s < it.s + 16.4 && r.y < 0.4) { it.fell = true; crash(r, "נפלתם לבור!"); r.s = it.s + 17.5; r.y = 0; r.vy = 0; }
        break;
      }
      case "walker": case "birds": case "bale": {
        const x = it.t === "bale" ? it.lat : it.t === "walker" || it.t === "birds" ? it.x : laneX(it.lane);
        const hw = it.t === "bale" ? 0.95 : it.hw, dl = it.t === "bale" ? 1.0 : it.dl;
        const cleared = it.t === "birds" ? r.y > 1.0 : it.t === "bale" ? false : it.low && r.y > 0.5;
        const dsx = it.t === "bale" ? it.s - r.s : ds;
        if (Math.abs(r.x - x) < hw + 0.5 && Math.abs(dsx) < dl + 0.7 && !cleared && r.inv <= 0) { it.hit = true; it.fly = 0.001; it.flyDir = r.x > x ? 1 : -1; crash(r); if (it.kind === "dog") A.sfx.honk(); }
        break;
      }
      default:
        if (!it.hit) {
          const lowClear = it.low && r.y > 0.5;
          if (dx < it.hw + 0.5 && Math.abs(ds) < it.dl + 0.7 && !lowClear && r.inv <= 0) { it.hit = true; it.fly = 0.001; it.flyDir = r.x > laneX(it.lane) ? 1 : -1; crash(r); if (it.t === "tractor") A.sfx.honk(); }
        }
    }
  }
  while (r.dropQ.length && r.dropQ[0].at <= r.time) { const q = r.dropQ.shift(); dropOff(r, q.rd, q.s, q.name); }
  for (const f of r.flights) { f.pt += dt / 0.3; if (f.pt >= 1 && !f.landed) { f.landed = true; f.rider.landed = true; f.rider.popT = 0; } }
  for (const e of r.exits) e.t += dt;
  for (const rd of r.riders) if (rd.popT !== undefined) rd.popT += dt;
  r.puffT -= dt; if (r.puffT <= 0 && r.speed > 6 && r.y < 0.05 && r.phase !== "turn") { r.puffT = 0.07; for (const sx of [-0.9, 0.9]) r.puffs.push({ lx: sx, age: 0, ...carLocal(r, sx, 1.9) }); }
  r.puffs = r.puffs.filter((p) => (p.age += dt) < 0.5);
  A.engineSet(r.speed * (1 + 0.1 * r.gasV) * 1.25, true);
  updateHud();
}

function finishRun() {
  const r = G.run; r.done = true;
  const onTime = !r.late, all = r.delivered >= r.riders.length, clean = r.crashes === 0;
  r.stars = [all, onTime, clean]; const n = r.stars.filter(Boolean).length;
  r.score = Math.max(0, r.delivered * 250 + Math.round(r.fuel) * 2 + Math.max(0, Math.round(r.timeLeft)) * 10 + n * 300 - r.crashes * 60);
  (n >= 2 ? A.sfx.win : A.sfx.fail)();
  const bestKey = `best.${r.ch.key}.${r.ri}`, prev = store.get(bestKey, null);
  r.newBest = !prev || r.score > prev.score; r.prevBest = prev;
  store.set(bestKey, { score: Math.max(r.score, prev?.score || 0), stars: Math.max(n, prev?.stars || 0) });
  const pk = "prog." + r.ch.key; store.set(pk, Math.max(store.get(pk, 0), r.ri + 1));
  toast("הגעתם הביתה!", 1500);
}

// ---------------------------------------------------------------- HUD
const fmt = (t) => { const a = Math.abs(Math.ceil(t)); return Math.floor(a / 60) + ":" + String(a % 60).padStart(2, "0"); };
function updateHud() {
  const r = G.run; if (!r) return;
  const tm = $("hTimer"); $("hTime").textContent = fmt(r.timeLeft);
  tm.className = "chip" + (r.timeLeft < 10 ? " warn" : "");
  const p = clamp(r.s / r.L, 0, 1);
  $("trFill").style.width = p * 100 + "%"; $("trCar").style.right = p * 100 + "%"; $("trFlag").style.right = (r.half / r.L) * 100 + "%";
  $("fuelFill").style.transform = `scaleX(${r.fuel / 100})`; $("hFuel").classList.toggle("low", r.fuel < 25);
  const key = r.seats.map((rd) => (rd ? rd.name + rd.landed : "-")).join("|");
  if (key !== r.hudKey) { r.hudKey = key; const seats = $("hSeats").children; for (let i = 0; i < seats.length; i++) { seats[i].textContent = r.seats[i] ? r.seats[i].name : "—"; seats[i].classList.toggle("on", !!r.seats[i]); } }
  $("bGas").classList.toggle("held", gasOn());
}

// ---------------------------------------------------------------- render
let signTex = {};
function signTexture(text, bg, fg) {
  const k = text + bg + fg; if (signTex[k]) return signTex[k];
  const c = document.createElement("canvas"); c.width = 1024; c.height = 110; const x = c.getContext("2d");
  x.fillStyle = bg; x.fillRect(0, 0, 1024, 110); x.strokeStyle = "#1b1214"; x.lineWidth = 12; x.strokeRect(6, 6, 1012, 98);
  x.direction = "rtl"; x.textAlign = "center"; x.textBaseline = "middle"; let fs = 84;
  const fam = '"Rubik","Assistant","Heebo","Segoe UI",system-ui,Arial,sans-serif';
  do { x.font = `900 ${fs}px ${fam}`; fs -= 6; } while (x.measureText(text).width > 940 && fs > 40);
  x.fillStyle = fg; x.fillText(text, 512, 60);
  return (signTex[k] = R.texture(c));
}
const grow = (ds) => clamp((130 - ds) / 24, 0.001, 1);
const KS = 1.45;
const carLocal = (r, lx, lz) => { const p = r.carPose || { x: 0, z: 0, th: 0 }; return { x: p.x + lx * Math.cos(p.th) + lz * Math.sin(p.th), z: p.z - lx * Math.sin(p.th) + lz * Math.cos(p.th) }; };

function drawGate(z, front, back, bg, fg, sc, ahead) {
  if (ahead < -14 || ahead > 135) return;
  R.draw(M.gate, { z, s: sc });
  R.drawTex(M.signQuad, signTexture(front, bg, fg), { x: 0, y: 4.95 * sc, z: z + 0.36 * sc, s: sc });
  R.drawTex(M.signQuad, signTexture(back, bg, fg), { x: 0, y: 4.95 * sc, z: z - 0.36 * sc, s: sc, yaw: Math.PI });
}

const labelPool = [];
function setLabels(list) {
  const box = $("labels");
  while (labelPool.length < list.length) { const d = document.createElement("div"); d.className = "plabel"; box.appendChild(d); labelPool.push(d); }
  const placed = [];
  for (const l of [...list].sort((a, b) => b.y - a.y)) { l.px = clamp(l.x, 60, innerWidth - 60); l.py = clamp(l.y, 120, innerHeight - 120); for (let k = 0; k < 4 && placed.some((p) => Math.abs(p.px - l.px) < 130 && Math.abs(p.py - l.py) < 52); k++) l.py -= 54; placed.push(l); }
  labelPool.forEach((d, i) => {
    const l = list[i]; if (!l) { d.style.display = "none"; return; }
    if (d._k !== l.html) { d.innerHTML = l.html; d._k = l.html; }
    d.className = "plabel" + (l.cls ? " " + l.cls : ""); d.style.display = "block";
    d.style.left = l.px + "px"; d.style.top = Math.max(100, l.py) + "px";
  });
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function drawScene(r, idleS) {
  const T = TILES.LEN, env = envAt(r ? r.dusk : 0), asp = R.width / R.height;
  const turning = r && (r.phase === "turn" || r.phase === "arrive");
  let dir = r ? r.dir : -1, cx = 0, cz = -idleS, h = 0, lat = 0;
  if (r) {
    if (r.phase === "turn") { const p = turnPose(r, r.phaseT / TURN_T); cx = p.x; cz = p.z; h = p.h; lat = 0; }
    else { cz = wz(r, dir > 0 ? 1 : 0, r.s); cx = wx(dir > 0 ? 1 : 0, r.x); h = dir > 0 ? Math.PI : 0; lat = r.x; }
  }
  // chase camera, smoothly following the car's heading (it swings round the roundabout)
  let dh = h - G.camH; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); G.camH += dh * Math.min(1, G.dt * (r && r.phase === "turn" ? 6 : 8)); const hc = G.camH;
  const fx = Math.sin(hc), fz = -Math.cos(hc), rx = Math.cos(hc), rz = Math.sin(hc);
  const spN = r ? clamp((r.speed - 10) / 18, 0, 1) : 0, vfov = clamp(2 * Math.atan(0.74 * (asp < 1 ? 1 : 0.8)), 1.0, 1.4) + 0.14 * spN;
  const D = clamp(5.8 / (Math.tan(vfov / 2) * Math.min(asp, 1.2)), 9, 15), y = r ? r.y : 0;
  const sh = r && r.shake > 0 ? (Math.random() - 0.5) * r.shake * 0.9 : 0;
  const p0x = cx - rx * lat, p0z = cz - rz * lat;
  const latW = r && r.phase !== "turn" ? (dir > 0 ? -1 : 1) * lat : 0; // car lateral along `right`
  const camPos = [p0x - fx * D + rx * lat * 0.6 + sh, 2.2 + D * 0.32 + y * 0.25, p0z - fz * D + rz * lat * 0.6], target = [p0x + fx * 9 + rx * lat * 0.5, 1.3, p0z + fz * 9 + rz * lat * 0.5];
  const sv = r ? r.s : idleS, bk = r ? r.bendK : 1;
  const curve = (Math.sin(sv * 0.011) * 0.0011 + Math.sin(sv * 0.0043 + 1.3) * 0.0009) * bk, hill = (Math.sin(sv * 0.007 + 0.5) + 0.6) * 0.00035 * bk;
  const carZ = r && r.phase === "turn" ? 0 : cz;
  R.begin({ pos: camPos, target, fov: vfov, bend: [curve, hill], carZ, dir: turning ? -1 : dir }, env);
  R.draw(M.hills1, { x: camPos[0] + fx * 190, z: camPos[2] + fz * 190, y: -0.5, sx: 1.6, sy: 1.15, sz: 1, yaw: -hc, tint: [1, 0.96, 1], outline: false });
  R.draw(M.hills2, { x: camPos[0] + fx * 150 + rx * 40, z: camPos[2] + fz * 150 + rz * 40, y: -0.5, sx: 1.4, sy: 0.9, sz: 1, yaw: -hc, tint: [1.05, 1, 1], outline: false });
  const wide = r && r.phase === "turn", zLo = wide ? cz - 120 : dir < 0 ? cz - 140 : cz - 22, zHi = wide ? cz + 120 : dir < 0 ? cz + 22 : cz + 140;
  const ahead = (z) => (wide ? Math.abs(z - cz) : (z - cz) * dir);
  for (let i = Math.floor(-zHi / T); i <= Math.ceil(-zLo / T); i++) R.draw(TILES.tiles[Math.floor(hash(i, 9) * 5)], { z: -i * T, outline: false });
  const P = 9, half = r ? r.half : -1;
  for (let i = Math.floor(-zHi / P); i <= Math.ceil(-zLo / P); i++) {
    for (const side of [-1, 1]) {
      const theme = Math.floor(hash(Math.floor(i / 12), side + 3) * 5), a = hash(i, side * 5 + 1), b = hash(i, side * 7 + 2);
      const ps = i * P + a * P, z = -ps, g = grow(ahead(z));
      if (r && ps > half - 6 && ps < half + 30) continue;
      const base = { z, s: g };
      if (theme === 0) R.draw(M.cypress, { ...base, x: side * (4.9 + b * 0.3), s: g * (0.9 + a * 0.35) });
      else if (theme === 1) { R.draw(M.olive, { ...base, x: side * (6.5 + b * 13), s: g * (0.9 + a * 0.4), yaw: a * 6 }); if (a > 0.5) R.draw(M.bush, { ...base, x: side * (4.6 + b * 2), s: g }); }
      else if (theme === 2) { if (a > 0.3) R.draw(M.bale, { ...base, x: side * (5.2 + b * 9), s: g, yaw: b * 3 }); if (b > 0.7) R.draw(M.sunflower, { ...base, x: side * (4.5 + a * 2), s: g * 1.2 }); R.draw(M.fence, { z: z - 1, x: side * 4.2, s: g, yaw: Math.PI / 2 }); }
      else if (theme === 3) { if (i % 3 === 0) R.draw(M.house, { ...base, x: side * (10 + b * 8), s: g, yaw: side * -0.15 }); R.draw(M.cypress, { ...base, x: side * 4.9, s: g * 0.9, z: z - 4 }); }
      else { R.draw(M.fence, { z: z - 2, x: side * 4.3, s: g, yaw: Math.PI / 2 }); R.draw(M.bush, { ...base, x: side * (6 + b * 6), s: g * (0.8 + a * 0.6) }); if (a > 0.7) R.draw(M.rockS, { ...base, x: side * (5 + b * 4), s: g }); }
      if (i % 4 === 0 && side < 0) R.draw(M.pole, { z: -(i * P), x: -4.1, s: g });
    }
  }
  const labels = [];
  if (r) {
    const legNow = r.phase === "back" || r.phase === "done" ? 1 : 0, back = legNow === 1, yawL = back ? Math.PI : 0;
    drawGate(HOME_Z, "גבעת חביבה — יוצאים!", "הגעתם הביתה — גבעת חביבה", "#fff3d4", "#1b1214", 1, ahead(HOME_Z));
    drawGate(-r.half, r.ride.dest, "להתראות, " + r.ride.dest, "#2a8a86", "#fff3d4", 1, ahead(-r.half));
    R.draw(M.tower, { x: -9, z: HOME_Z, s: grow(ahead(HOME_Z)) }); R.draw(M.tower, { x: 9, z: HOME_Z - 30, s: grow(ahead(HOME_Z - 30)) });
    R.draw(M.checker, { z: HOME_Z + 4, outline: false });
    const C = RING(r); R.draw(M.roundabout, { x: C.x, z: C.z, outline: false });
    R.draw(M.olive, { x: C.x, z: C.z, s: 0.8 }); R.draw(M.cypress, { x: C.x + 1.5, z: C.z + 1.2, s: 0.7 }); R.draw(M.cypress, { x: C.x - 1.4, z: C.z - 1.0, s: 0.7 });
    // stations and items of the current leg
    const near = [];
    for (const it of r.items) {
      if (it.leg !== legNow || (it.t === "station" && back)) continue;
      const ds = it.s - r.s; if (ds < -10 || ds > 128 || (it.done && it.t !== "person" && it.t !== "station")) continue;
      const g = grow(ds), lat0 = it.lane !== undefined ? laneX(it.lane) : 0, z = wz(r, legNow, it.s), X = (l) => wx(legNow, l);
      const D3 = (mesh, l, dz, o = {}) => R.draw(mesh, { x: X(l), z: wz(r, legNow, it.s - dz), yaw: yawL + (o.yaw || 0), ...o, ...(o.yaw === undefined ? {} : { yaw: yawL + o.yaw }) });
      switch (it.t) {
        case "station": drawGate(z, "תחנה: " + it.name, "תחנה: " + it.name, "#f08a24", "#1b1214", 0.8, ds); if (ds < 70 && !it.done) labels.push({ ds, x: 0, y: 0, html: "", st: it }); break;
        case "person": {
          if (it.done) { if (it.landed) break; const k = clamp(it.pt, 0, 1), cp = r.carPose || { x: 0, z: 0 }, px0 = X(it.fromX !== undefined ? lat0 : lat0);
            R.draw(M.people[it.rider.v], { x: lerp(X(lat0), cp.x, k), y: lerp(0, 1.4, k) + Math.sin(k * 3.14) * 1.2 + r.y, z: lerp(z, cp.z + 1.4 * (back ? -1 : 1), k), s: lerp(KS, 0.4, k), outlineFar: 25 }); break; }
          const wave = Math.sin(G.t * 9 + it.rider.v), x0 = X(lat0), sx = x0 > 0.5 ? 3.9 : -3.9, bl = back ? -1 : 1;
          R.draw(M.ring, { x: x0, z, s: g * 1.2 * (1 + 0.08 * Math.sin(G.t * 5)), outline: false });
          R.draw(M.people[it.rider.v], { x: x0, z, s: g * KS, y: Math.abs(Math.sin(G.t * 4 + it.rider.v)) * 0.12, yaw: yawL, outlineFar: 90 });
          R.draw(M.arm[it.rider.v], { x: x0 + 0.34 * KS * bl, y: 1.0 * g * KS, z, s: g * KS, roll: (2.6 + wave * 0.5) * bl, yaw: yawL, outlineFar: 90 });
          R.draw(M.stopSign, { x: sx, z: z - 0.4, s: g * 1.3 });
          R.draw(M.arrow, { x: x0, y: 3.3 * g + 0.2 + Math.sin(G.t * 5) * 0.25, z, s: g, yaw: G.t * 2, outlineFar: 90 });
          if (ds < 68 && ds > 2) labels.push({ ds, w: [x0, 4.7, z], html: `${esc(it.rider.name)}<small>ל${esc(it.rider.drop >= r.m ? r.ride.dest : r.ride.stations[it.rider.drop])}</small>` });
          break; }
        case "can": R.draw(M.can, { x: X(lat0), y: 0.35 + Math.sin(G.t * 4) * 0.12, z, s: g * 1.5, yaw: G.t * 2.2, outlineFar: 90 }); R.draw(M.glow, { x: X(lat0), z, s: g * (1 + 0.1 * Math.sin(G.t * 6)), outline: false, alpha: 0.9 }); break;
        case "pothole": R.draw(M.pothole, { x: X(lat0), z, s: g, outline: false }); break;
        case "cones": for (const [dx, dz] of [[-0.45, 0], [0.45, 0], [0, -0.55]]) R.draw(M.cone, { x: X(lat0 + dx + (it.fly ? it.flyDir * it.fly * 7 : 0)), y: it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 2 : 0, z: wz(r, legNow, it.s - dz), s: g * 1.2, roll: it.fly * 9 * (it.flyDir || 1), outlineFar: 90 }); break;
        case "barrier": R.draw(M.barrier, { x: X(lat0 + (it.fly ? it.flyDir * it.fly * 6 : 0)), y: it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 1.5 : 0, z, s: g * 1.1, roll: it.fly * 5 * (it.flyDir || 1), yaw: yawL, outlineFar: 90 }); break;
        case "sheep": { const w = Math.sin(G.t * 3 + it.ph), off = it.fly ? it.flyDir * it.fly * 8 : w * 0.3;
          for (const [dx, dz, sc] of [[-0.45, 0.2, 1], [0.5, -0.2, 0.9], [0, -0.9, 0.95]]) R.draw(M.sheep, { x: X(lat0 + dx * 0.9 + off), y: Math.abs(Math.sin(G.t * 6 + dx * 9 + it.ph)) * 0.12 + (it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 1.5 : 0), z: wz(r, legNow, it.s - dz), s: g * sc * 1.25, yaw: Math.PI * (w > 0 ? 0.5 : -0.5), outlineFar: 90 });
          break; }
        case "tractor": R.draw(M.tractor, { x: X(lat0 + (it.fly ? it.flyDir * it.fly * 1.5 : 0)), y: Math.sin(G.t * 28) * 0.02, z, s: g * 0.85, yaw: yawL, outlineFar: 90 }); R.draw(M.blob, { x: X(lat0), z, sx: 1.4 * g, sz: 2.6 * g, outline: false, alpha: 0.28 }); break;
        case "bale": { const fall = clamp(it.age / 0.45, 0, 1); R.draw(M.bale, { x: X(it.lat + (it.fly ? it.flyDir * it.fly * 6 : 0)), y: (1 - fall * fall) * 1.8 + 0.1, z, s: 1.3, yaw: G.t * 5 + 1.57, roll: 0, outlineFar: 90 }); R.draw(M.blob, { x: X(it.lat), z, sx: 1.2, sz: 1.2, outline: false, alpha: 0.3 }); break; }
        case "walker": {
          const m = M[it.kind], run = it.active && it.kind !== "camel" && it.kind !== "donkey", face = Math.sign(it.vx) * (back ? -1 : 1);
          const sc = (it.kind === "hen" ? 1.5 : it.kind === "dog" ? 1.4 : 1.0) * g, bob = run ? Math.abs(Math.sin(G.t * 16 + it.ph)) * 0.18 : Math.abs(Math.sin(G.t * 3 + it.ph)) * 0.04;
          R.draw(m, { x: X(it.x), y: bob + (it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 1.2 : 0), z, s: sc, yaw: run || it.active ? yawL + (it.vx > 0 ? -Math.PI / 2 : Math.PI / 2) * (back ? -1 : 1) : yawL, outlineFar: 90 });
          R.draw(M.blob, { x: X(it.x), z, sx: 0.8 * sc, sz: 0.8 * sc, outline: false, alpha: 0.25 });
          if (ds < 80 && !it.done && !it.hit && (it.kind === "camel" || it.kind === "donkey" || (run))) { /* readable by animation */ }
          break; }
        case "birds": {
          for (let i = 0; i < 6; i++) { const bx = it.x + [-2.0, 0, 2.0, -1.0, 1.0, 0][i], bz = [0, -1.6, 0.2, 1.8, -3.0, 3.2][i], fl = Math.sin(G.t * 14 + i * 1.7) * 0.7, face = it.vx > 0 ? -Math.PI / 2 : Math.PI / 2;
            const o = { x: X(bx), y: 1.9 + Math.sin(G.t * 3 + i) * 0.1, z: wz(r, legNow, it.s - bz), s: g * 2.8, hull: 0.028, yaw: face + yawL, outlineFar: 120 };
            R.draw(M.birdBody, o); R.draw(M.wingR, { ...o, roll: fl }); R.draw(M.wingL, { ...o, roll: -fl });
            R.draw(M.blob, { x: X(bx), z: wz(r, legNow, it.s - bz), sx: 0.4, sz: 0.5, outline: false, alpha: 0.25 }); }
          break; }
        case "gap": {
          R.draw(M.pit, { x: 0, z: wz(r, legNow, it.s + 9.4), outline: false }); R.draw(M.ramp, { x: 0, z: z, yaw: yawL, s: g, outlineFar: 90 });
          for (const sx of [-3.5, 3.5]) R.draw(M.warnPost, { x: sx, z: wz(r, legNow, it.s - 4), s: g * 1.3, outlineFar: 90 });
          break; }
        case "grid": R.draw(M.grid, { x: 0, z: wz(r, legNow, it.s + it.len / 2), sz: 1, outline: false }); for (const sx of [-3.5, 3.5]) R.draw(M.warnPost, { x: sx, z: wz(r, legNow, it.s), s: g * 1.3, outlineFar: 90 }); break;
        case "corridor": {
          const n = Math.floor(it.len / 4);
          if (it.v === "bridge") R.draw(M.deck, { x: 0, z: wz(r, legNow, it.s + it.len / 2), sz: it.len / 4, outline: false });
          for (let i = 0; i < n; i++) {
            const dz = i * 4 + 2, zz = wz(r, legNow, it.s + dz);
            for (let l = 0; l < 3; l++) if (l !== it.open) { if (it.v === "bridge") R.draw(M.laneBlock, { x: X(laneX(l)), z: zz, s: g, yaw: yawL, outlineFar: 70 }); else { R.draw(M.barrier, { x: X(laneX(l)), z: zz, s: g * 1.1, yaw: yawL, outlineFar: 70 }); if (i % 2 === 0) R.draw(M.cone, { x: X(laneX(l) + 0.9), z: zz + 1.4, s: g, outlineFar: 70 }); } }
            if (it.v === "bridge") for (const sx of [-3.45, 3.45]) R.draw(M.rail, { x: sx, z: zz, s: g, yaw: yawL, outlineFar: 70 });
          }
          break; }
      }
    }
    // dropped riders waving at the roadside
    for (const e of r.exits) {
      const lg = e.leg, k = smooth(e.t / 1.0), z0 = wz(r, lg, e.s), sideX = (lg ? -1 : 1) * 4.7, ex = lerp(wx(lg, e.fromX), sideX, k), ez = lerp(z0 + (lg ? -1 : 1) * 0, z0, 1);
      if (lg !== legNow && !(r.phase === "turn" || r.phase === "arrive")) continue;
      R.draw(M.people[e.rd.v], { x: ex, y: Math.sin(k * 3.14) * 1.0, z: ez, s: KS, yaw: lg ? Math.PI : 0, outlineFar: 60 });
      R.draw(M.arm[e.rd.v], { x: ex + 0.34 * KS * (lg ? -1 : 1), y: 1.0 * KS + Math.sin(k * 3.14), z: ez, s: KS, roll: (2.6 + Math.sin(G.t * 9) * 0.5) * (lg ? -1 : 1), yaw: lg ? Math.PI : 0, outlineFar: 60 });
    }
    // dust, car, heads
    const th = -(h + (r.phase === "turn" ? 0 : (laneX(r.lane) - r.x) * 0.12));
    r.carPose = { x: cx, z: cz, th };
    for (const p of r.puffs) { const k = p.age / 0.5; R.draw(M.puff, { x: p.x, y: 0.3 + k * 0.5, z: p.z, s: (0.12 + k * 0.3) * (1 - k * 0.5), alpha: 0.5 * (1 - k), outline: false }); }
    const car = M.carFor(r.ch.carIdx), dxl = laneX(r.lane) - r.x, blink = r.inv > 0 && Math.floor(G.t * 14) % 2 === 0, cy = r.y + Math.sin(r.bob) * 0.025;
    R.draw(M.blob, { x: cx, z: cz + 0.2 * Math.cos(th), sx: 1.2, sz: 2.2, yaw: th, outline: false, alpha: 0.3 * (1 - clamp(r.y / 3, 0, 0.6)) });
    R.draw(car, { x: cx, y: cy, z: cz, yaw: th, roll: dxl * 0.035 * (back ? -1 : 1), flash: blink ? 0.7 : 0, hull: 0.06 });
    for (let i = 0; i < SEATS; i++) {
      const rd = r.seats[i]; if (!rd || !rd.landed) continue;
      const pop = rd.popT !== undefined ? clamp(rd.popT / 0.25, 0, 1) : 1, sc = pop < 1 ? 0.5 + pop * 0.9 : 1 + Math.sin(G.t * 6 + i) * 0.03, q = carLocal(r, -0.6 + i * 0.4, 1.12);
      R.draw(M.heads[rd.v % 4], { x: q.x, y: cy + 1.42, z: q.z, s: sc, yaw: th, outlineFar: 40 });
    }
    // labels: the nearest waiting riders and the next stop
    labels.sort((a, b) => a.ds - b.ds);
    const out = [];
    for (const l of labels.slice(0, 3)) {
      if (l.st) { const sp = R.project([0, 5.4, wz(r, legNow, l.st.s)]); if (sp) out.push({ x: sp.x, y: sp.y + 30, html: "תחנה: " + esc(l.st.name), cls: "stop" }); continue; }
      const sp = R.project(l.w); if (sp) out.push({ x: sp.x, y: sp.y, html: l.html });
    }
    setLabels(out);
  } else setLabels([]);
}

// ---------------------------------------------------------------- speed lines
const fx = $("fx"), fxc = fx.getContext("2d"), STREAKS = Array.from({ length: 34 }, (_, i) => ({ a: (i / 34) * Math.PI * 2 + hash(i, 4), p: hash(i, 5), l: 0.5 + hash(i, 6) }));
function drawFx(sp) {
  const w = fx.clientWidth, h = fx.clientHeight; if (fx.width !== w || fx.height !== h) { fx.width = w; fx.height = h; }
  fxc.clearRect(0, 0, w, h); if (sp < 0.12) return;
  const cx = w / 2, cy = h * 0.46, diag = Math.hypot(w, h) / 2;
  fxc.lineCap = "round";
  for (const s of STREAKS) {
    s.p = (s.p + (0.5 + sp * 2.2) * G.dt) % 1; const r0 = diag * (0.55 + 0.5 * s.p * s.p), r1 = r0 + diag * 0.2 * s.l * (0.5 + sp);
    const ca = Math.cos(s.a), sa = Math.sin(s.a); if (Math.abs(ca) < 0.2) continue;
    fxc.strokeStyle = `rgba(255,248,225,${Math.min(0.95, 1.1 * sp * (0.4 + s.p))})`; fxc.lineWidth = 3 + sp * 4;
    fxc.beginPath(); fxc.moveTo(cx + ca * r0, cy + sa * r0 * 0.8); fxc.lineTo(cx + ca * r1, cy + sa * r1 * 0.8); fxc.stroke();
  }
}

// ---------------------------------------------------------------- loop
let last = 0, fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dtRaw = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; G.dt = dtRaw;
  if (!R) return;
  G.t += dtRaw;
  const ts = G.timeScale || 1;
  if (G.mode === "run") { for (let k = 0; k < ts; k++) update(dtRaw); drawScene(G.run, 0); drawFx(G.run.phase === "turn" || G.run.phase === "arrive" ? 0 : clamp((G.run.speed - 13) / 14, 0, 1)); }
  else {
    drawFx(0); if (G.mode !== "pause") G.idleS += dtRaw * 11;
    A.engineSet(0, false);
    const show = (G.mode === "pause" || G.mode === "result") && G.run;
    drawScene(show ? G.run : null, G.idleS);
  }
  if (!G.fixedScale) { fpsAcc += dtRaw; fpsN++; if (fpsN >= 90) { const avg = fpsAcc / fpsN; fpsAcc = 0; fpsN = 0; if (avg > 0.024 && G.scale > 0.55) { G.scale *= 0.82; resize(); } } }
}
function resize() {
  const vv = window.visualViewport, w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
  R.resize(w, h, G.scale);
}

// ---------------------------------------------------------------- screens
function setMode(m) {
  G.mode = m;
  for (const id of ["menu", "tut", "pause", "result"]) $(id).classList.toggle("hidden", id !== m);
  $("hud").classList.toggle("hidden", !(m === "run" || m === "pause"));
  $("labels").classList.toggle("hidden", !(m === "run" || m === "pause"));
  if (m !== "run") { A.engineSet(0, false); G.gas = false; }
}
function updateMuteBtn() { $("bMute").textContent = A.isMuted() ? "✕" : "♪"; $("bMute").style.opacity = A.isMuted() ? 0.6 : 1; }
function stars(n) { return "★".repeat(n) + "☆".repeat(3 - n); }
function renderMenu() {
  const ch = G.chains[G.ci]; if (!ch) return;
  $("dayName").innerHTML = `${dayLabel(ch.date)}<small>הרכב: ${ch.car}</small>`;
  $("dOld").disabled = G.ci <= 0; $("dNew").disabled = G.ci >= G.chains.length - 1;
  const done = store.get("prog." + ch.key, 0), ol = $("rides"); ol.innerHTML = "";
  const nextIdx = Math.min(done, ch.rides.length - 1);
  ch.rides.forEach((rd, i) => {
    const best = store.get(`best.${ch.key}.${i}`, null), li = document.createElement("li");
    li.className = i > done ? "lock" : i === nextIdx ? "next" : "";
    li.innerHTML = `<span class="n">${i > done ? "🔒" : i + 1}</span><span class="t">${esc(rd.dest)}<small>${Math.round(rd.km)} ק״מ · ${rd.people} נוסעים/ות${rd.driver ? " · נהג/ת: " + esc(rd.driver) : ""}</small></span><span class="st">${i > done ? "" : stars(best ? best.stars : 0)}</span>`;
    if (i <= done) li.onclick = () => { A.unlock(); A.sfx.click(); begin(i); };
    ol.appendChild(li);
  });
  G.nextIdx = nextIdx;
  const sel = ol.querySelector(".next"); if (sel) sel.scrollIntoView({ block: "nearest" });
}
function begin(ri) { if (!G.seenTut) { showTutorial(() => startRun(G.ci, ri)); } else startRun(G.ci, ri); }

const TUT = [
  { t: "החליקו ימינה ושמאלה כדי להחליף נתיב", svg: '<rect x="150" y="40" width="60" height="90" rx="14" fill="#e0533a" stroke="#1b1214" stroke-width="5"/><path d="M130 85 H40 M62 62 L40 85 L62 108" stroke="#1b1214" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M230 85 H320 M298 62 L320 85 L298 108" stroke="#1b1214" stroke-width="9" fill="none" stroke-linecap="round"/>', sub: "במחשב: חצים ימינה ושמאלה. אפשר גם ללחוץ על צד המסך" },
  { t: "כפתור הגז בפינה: מחזיקים ונוסעים מהר. כפתור הקפיצה: קופצים מעל מכשולים ורמפות", svg: '<circle cx="95" cy="85" r="52" fill="#d8452e" stroke="#1b1214" stroke-width="6"/><text x="95" y="97" font-size="34" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">GAS</text><circle cx="265" cy="85" r="52" fill="#2a8a86" stroke="#1b1214" stroke-width="6"/><path d="M265 55 L240 95 H290 Z" fill="#fff3d4" stroke="#1b1214" stroke-width="5"/>', sub: "מהר חוסך זמן אבל שורף דלק. במחשב: חץ למעלה או W = גז, רווח = קפיצה" },
  { t: "אוספים את מי שמחכה, כל אחד/ת יורד/ת בתחנה שלו/ה. בסוף חוזרים הביתה בזמן", svg: '<circle cx="250" cy="70" r="46" fill="none" stroke="#f6c026" stroke-width="9"/><circle cx="250" cy="52" r="15" fill="#e8b48a" stroke="#1b1214" stroke-width="5"/><rect x="233" y="68" width="34" height="46" rx="12" fill="#2f8f9d" stroke="#1b1214" stroke-width="5"/><rect x="60" y="50" width="70" height="80" rx="14" fill="#e0533a" stroke="#1b1214" stroke-width="5"/><path d="M140 90 H200" stroke="#1b1214" stroke-width="8" stroke-dasharray="2 14" stroke-linecap="round"/>', sub: "יש 4 מושבים. השם על השלט אומר מי זה/זו ולאן" },
];
function showTutorial(done) {
  let i = 0; setMode("tut");
  const draw = () => {
    const s = TUT[i], last = i === TUT.length - 1;
    $("tutPanel").innerHTML = `<div class="dots">${TUT.map((_, k) => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</div><svg viewBox="0 0 360 170">${s.svg}</svg><p>${s.t}</p><p style="font-size:18px;font-weight:700">${s.sub}</p><button class="big alt" id="tNext">${last ? "יאללה, יוצאים!" : "הבא"}</button><button class="link" id="tSkip">דלג על ההסבר</button>`;
    $("tNext").onclick = () => { A.sfx.click(); if (last) fin(); else { i++; draw(); } };
    $("tSkip").onclick = fin;
  };
  const fin = () => { G.seenTut = true; store.set("tutorial", true); done(); };
  draw();
}
function showResult() {
  const r = G.run; if (G.mode === "result") return; setMode("result");
  const n = r.stars.filter(Boolean).length, ch = r.ch, hasNext = r.ri + 1 < ch.rides.length;
  const lateTxt = !r.late ? `חזרתם בזמן · נשארו <span dir="ltr">${fmt(r.timeLeft)}</span>` : `הזמן נגמר לפני שהגעתם הביתה`;
  const nextRide = hasNext ? ch.rides[r.ri + 1] : null;
  const note = nextRide ? `הרכב ${ch.car} מחכה לנסיעה הבאה: ${nextRide.dest}` : `זו הייתה הנסיעה האחרונה של ${ch.car} ביום הזה`;
  const missed = r.riders.filter((rd) => !rd.delivered).map((rd) => rd.name);
  $("resPanel").innerHTML = `<h2>${r.late ? "איחרתם!" : n === 3 ? "מושלם!" : n === 0 ? "הגעתם, בקושי" : "הגעתם הביתה!"}</h2>
    <div class="score" style="font-size:40px;color:#c98a00;-webkit-text-stroke:1.5px #1b1214">${stars(n)}</div>
    <div class="crit ${r.stars[0] ? "ok" : ""}"><span class="s">★</span><span>${r.stars[0] ? `כולם הגיעו ליעד שלהם (${r.riders.length})` : `לא הגיעו: ${esc(missed.join(", "))}`}</span></div>
    <div class="crit ${r.stars[1] ? "ok" : ""}"><span class="s">★</span><span>${lateTxt}</span></div>
    <div class="crit ${r.stars[2] ? "ok" : ""}"><span class="s">★</span>${r.crashes ? r.crashes + " תאונות" : "בלי תאונות"}</div>
    <div class="score">${r.score} נקודות${r.newBest ? " · שיא חדש!" : r.prevBest ? ` · השיא: ${r.prevBest.score}` : ""}</div>
    <p style="font-size:18px">${note}</p>
    <div class="row">${hasNext ? '<button class="big" id="rNext">הנסיעה הבאה</button>' : ""}<button class="big alt" id="rAgain">שוב</button></div><button class="link" id="rMenu">חזרה לתפריט</button>`;
  $("rNext")?.addEventListener("click", () => { A.sfx.click(); startRun(G.ci, r.ri + 1); });
  $("rAgain").onclick = () => { A.sfx.click(); startRun(G.ci, r.ri); };
  $("rMenu").onclick = toMenu;
}
function toMenu() { A.sfx.click(); setMode("menu"); renderMenu(); }

// ---------------------------------------------------------------- input
let touch = null;
addEventListener("pointerdown", (e) => { A.unlock(); if (G.mode !== "run" || e.target.closest("button") || touch) return; touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; });
addEventListener("pointermove", (e) => {
  if (!touch || G.mode !== "run" || e.pointerId !== touch.id) return; const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 0.8) { setLane(dx > 0 ? 1 : -1); touch.x = e.clientX; touch.y = e.clientY; touch.moved = true; }
  else if (dy < -34 && -dy > Math.abs(dx)) { hop(); touch.y = e.clientY; touch.moved = true; }
});
addEventListener("pointerup", (e) => {
  if (!touch || e.pointerId !== touch.id) return; const t = touch; touch = null;
  if (G.mode === "run" && !t.moved && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12 && performance.now() - t.t < 350) setLane(e.clientX < innerWidth / 2 ? -1 : 1);
});
addEventListener("pointercancel", (e) => { if (touch && e.pointerId === touch.id) touch = null; });
addEventListener("keydown", (e) => {
  A.unlock(); const k = e.key;
  if (G.mode === "run") {
    if (k === "ArrowLeft" || k === "a") setLane(-1); else if (k === "ArrowRight" || k === "d") setLane(1);
    else if (k === "ArrowUp" || k === "w") { e.preventDefault(); G.keyGas = true; }
    else if (k === " " || k === "ArrowDown") { e.preventDefault(); hop(); }
    else if (k === "p" || k === "Escape") pause(true);
  } else if (G.mode === "pause" && (k === "p" || k === "Escape")) pause(false);
  else if (G.mode === "menu" && k === "Enter") begin(G.nextIdx);
});
addEventListener("keyup", (e) => { if (e.key === "ArrowUp" || e.key === "w") G.keyGas = false; });
function pause(on) { if (on && G.mode === "run") { setMode("pause"); $("hud").classList.remove("hidden"); $("labels").classList.remove("hidden"); A.engineSet(0, false); G.keyGas = false; } else if (!on && G.mode === "pause") { setMode("run"); } }
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });
function bindHold(el, on, off) {
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); A.unlock(); try { el.setPointerCapture(e.pointerId); } catch { /* ok */ } on(); });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, () => off());
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ---------------------------------------------------------------- boot
async function boot() {
  try { R = createRenderer(canvas); } catch (e) { document.body.insertAdjacentHTML("beforeend", '<p style="position:fixed;inset:20% 10%;font-size:24px;font-weight:900;background:#fff3d4;padding:16px;border:4px solid #1b1214;border-radius:16px">הדפדפן לא תומך ב-WebGL, אי אפשר לשחק</p>'); return; }
  if (G.fixedScale) G.scale = 1;
  resize(); addEventListener("resize", resize); window.visualViewport?.addEventListener("resize", resize);
  M = buildMeshes(R); TILES = buildTiles(R);
  const { chains, real } = await loadChains(); G.chains = chains; G.real = real; G.ci = chains.length - 1;
  renderMenu();
  $("dOld").onclick = () => { G.ci = Math.max(0, G.ci - 1); A.sfx.click(); renderMenu(); };
  $("dNew").onclick = () => { G.ci = Math.min(G.chains.length - 1, G.ci + 1); A.sfx.click(); renderMenu(); };
  $("bGo").onclick = () => { A.unlock(); A.sfx.click(); begin(G.nextIdx); };
  $("bHelp").onclick = () => { A.unlock(); showTutorial(toMenu); };
  $("bPause").onclick = () => pause(true);
  $("bResume").onclick = () => pause(false);
  $("bQuit").onclick = toMenu;
  $("bMute").onclick = () => { A.unlock(); A.setMuted(!A.isMuted()); updateMuteBtn(); };
  bindHold($("bGas"), () => { G.gas = true; }, () => { G.gas = false; });
  bindHold($("bHop"), () => hop(), () => {});
  updateMuteBtn();
  requestAnimationFrame(frame);
}
window.__runner = {
  G, get mode() { return G.mode; }, get run() { return G.run; }, get ready() { return !!R && G.chains.length > 0; },
  start: (ci = G.ci, ri = 0, boost = 0) => { G.ci = ci; G.boost = boost; G.seenTut = true; startRun(ci, ri); },
  swipe: (d) => setLane(d), hop, set auto(v) { G.auto = v; G.botGas = false; }, set speed(v) { G.timeScale = v; },
  skipTutorial: () => { G.seenTut = true; store.set("tutorial", true); },
  set botMode(v) { G.botMode = v; },
  sim: (ci, ri, mode, boost = 0) => { G.ci = ci; G.boost = boost; G.seenTut = true; startRun(ci, ri); const r = G.run; G.auto = true; G.botMode = mode; const dtt = 1 / 30; let n = 0; while (r.phase !== "done" && n++ < 30 * 400) update(dtt); G.auto = false; G.botGas = false; return { late: r.late, left: +r.timeLeft.toFixed(1), limit: r.limit, t0: Math.round(r.t0), crashes: r.crashes, delivered: r.delivered, riders: r.riders.length, bonus: r.bonus, t: +r.time.toFixed(1), combo: r.comboBest }; },
  warp: (s) => { const r = G.run; if (r) r.s = s; },
  snap: () => { const r = G.run; return r && { s: Math.round(r.s), L: r.L, phase: r.phase, delivered: r.delivered, picked: r.picked, riders: r.riders.length, crashes: r.crashes, timeLeft: +r.timeLeft.toFixed(1), fuel: Math.round(r.fuel), seats: r.seats.map((x) => x ? x.name : "-").join(",") }; },
  calls: () => R.calls, resize,
};
boot();
