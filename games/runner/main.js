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
const RAMP_AIR_T = 0.95, RAMP_AIR_SPEED = 20;
const SEATS = 4, HOME_Z = -24, RING_R = 5.9, TURN_T = 3.6;
const DAY = { fog: rgb(0xf4c6a4), top: rgb(0xd68c9c), mid: rgb(0xeda89c), low: rgb(0xf8d0a0), sun: rgb(0xfff1b4), shade: [1, 0.9, 1.06], sunY: 0.5, sunX: -0.3 };
const DUSK = { fog: rgb(0xf0a07a), top: rgb(0xa0688c), mid: rgb(0xd8806e), low: rgb(0xf3a560), sun: rgb(0xffa83a), shade: [0.96, 0.8, 1.1], sunY: 0.4, sunX: -0.25 };
const envAt = (d) => ({ fog: mix3(DAY.fog, DUSK.fog, d), skyTop: mix3(DAY.top, DUSK.top, d), skyMid: mix3(DAY.mid, DUSK.mid, d), skyLow: mix3(DAY.low, DUSK.low, d), sun: mix3(DAY.sun, DUSK.sun, d), shade: mix3(DAY.shade, DUSK.shade, d), sunY: lerp(DAY.sunY, DUSK.sunY, d), sunX: lerp(DAY.sunX, DUSK.sunX, d), fogN: 45, fogF: 200 });

const canvas = $("gl");
let R, M, TILES;
const G = { mode: "menu", chains: [], ci: 0, run: null, idleS: 0, t: 0, scale: 1, fixedScale: /[?&]q=1/.test(location.search), seenTut: store.get("tutorial", false), real: false, gas: false, keyGas: false, camH: 0, boost: 0 };

// ---------------------------------------------------------------- level
const V0 = 17, RAMP = 0.8, GASK = 0.42, KMH = 2.9, LIMIT_F = [1.03, 0.97, 0.9, 0.88, 0.86];
const FUEL_FULL_F = 0.5, CAN_FUEL = 20, EMPTY_F = 0.3, CAM_PENALTY = 3, LOW_FUEL = 25;
/** base speed along the ride: calm start, steadily faster, a small step at each stop, the destination and the U-turn */
function baseSpeed(prog, stepK) { return V0 * (1 + RAMP * prog + stepK); }
const kmhOf = (speed) => Math.round(speed * KMH);
function genLevel(ride, key, ri) {
  const rnd = rngFrom(strHash(key + ride.dest) + Math.round(ride.km * 13));
  const T = clamp(50 + Math.sqrt(ride.km) * 3, 54, 70), half = Math.round(T * 11.5), L = 2 * half - 10;
  const level = ri + G.boost, items = [], occ = [];
  const add = (it) => { it.leg = it.s > half ? 1 : 0; items.push(it); return it; };
  const free = (s, r) => !occ.some((o) => Math.abs(o.s - s) < o.r + r);
  const m = ride.stations.length;
  /** the steps added to the base speed by the stations, the destination and the U-turn, before position s */
  const stepAt = (s, sp) => sp.filter((p) => p < s).length * 0.03 + (s > half ? 0.08 : 0);
  // riders → zones between stops, each gets off at one stop (the last stop is the destination)
  const riders = ride.riders.map((name, i) => ({ id: i, name, v: i % 6, drop: -1, zone: 0, boarded: false, delivered: false }));
  const sPos = [];
  for (let k = 1; k <= m; k++) sPos.push(Math.round(95 + ((half - 140) * k) / (m + 1)));
  const spAt = (s) => baseSpeed(clamp(s / L, 0, 1), stepAt(s, sPos));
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
  sPos.forEach((s, k) => { add({ t: "station", s, k, name: ride.stations[k] }); occ.push({ s, r: 18 }); });
  let lastLane = 1;
  for (let z = 0; z <= m; z++) {
    const lo = z === 0 ? 90 : sPos[z - 1] + 40, hi = z === m ? half - 60 : sPos[z] - 46, zr = riders.filter((rd) => rd.zone === z);
    zr.forEach((rd, i) => {
      const s = lo + ((hi - lo) * (i + 0.5)) / zr.length + (rnd() - 0.5) * 8;
      let lane = Math.floor(rnd() * 3); if (lane === lastLane) lane = (lane + 1 + Math.floor(rnd() * 2)) % 3; lastLane = lane;
      add({ t: "person", s, lane, rider: rd }); occ.push({ s, r: 10 });
    });
  }
  // set pieces, a few more of them (and new kinds) as the day's rides go on
  const kinds = level < 1 ? ["bridge"] : level < 2 ? ["bridge", "gap", "grid"] : ["bridge", "works", "gap", "grid", "gap"];
  const pieces = (from, to, n) => {
    for (let i = 0; i < n; i++) {
      const kind = kinds[Math.floor(rnd() * kinds.length)];
      for (let tries = 0; tries < 40; tries++) {
        const s = from + (to - from) * (tries < 3 ? (i + 0.3 + rnd() * 0.4) / n : rnd()), sp = spAt(s);
        // a bridge / roadworks lasts about 2.7 s at the speed of that place, a cattle grid about 1 s
        const len = kind === "gap" ? 20 : kind === "grid" ? clamp(Math.round((sp * 1.0) / 4) * 4, 12, 32) : clamp(Math.round((sp * 2.7) / 4) * 4, 40, 72);
        if (!free(s + len / 2, len / 2 + 14)) continue;
        const sign = { bridge: "גשר צר: נתיב אחד פתוח", works: "עבודות בכביש: נתיב אחד פתוח", gap: "בור בכביש! רמפה וקפיצה", grid: "סורג בקר: משחררים את הגז" }[kind];
        add(kind === "gap" ? { t: "gap", s, sign } : kind === "grid" ? { t: "grid", s, len, sign } : { t: "corridor", v: kind, s, len, open: Math.floor(rnd() * 3), sign });
        occ.push(kind === "gap" ? { s: s + 20, r: 40 } : { s: s + len / 2, r: len / 2 + 17 }); break;
      }
    }
  };
  pieces(sPos.length ? sPos[0] - 20 : 120, half - 80, 1 + (level > 0 ? 1 : 0) + (level > 2 ? 1 : 0)); pieces(half + 80, L - 90, 1 + (level > 1 ? 1 : 0));
  // speed cameras (from the second ride), each with a warning gantry well ahead; the limit is a little above the plain, gas-free speed there
  if (level >= 1) {
    const cams = (from, to, n) => {
      for (let i = 0; i < n; i++) for (let tries = 0; tries < 40; tries++) {
        const s = from + (to - from) * (tries < 4 ? (i + 0.4 + rnd() * 0.3) / n : rnd());
        if (!free(s, 28)) continue;
        const limit = Math.ceil((spAt(s) * KMH + 8) / 10) * 10;
        add({ t: "camera", s, limit, sign: `מצלמת מהירות · ${limit}` }); occ.push({ s, r: 14 }); break;
      }
    };
    cams(sPos.length ? sPos[0] + 60 : 200, half - 90, 1 + (level > 2 ? 1 : 0)); cams(half + 120, L - 100, 1);
  }
  // fuel cans: every few seconds; a can sits in a lane with a hazard just after it, so getting it is a choice (hop it or swerve after)
  const nCans = Math.round(L / 200);
  for (let k = 1; k <= nCans; k++) {
    let ss = (k * L) / (nCans + 1) + (rnd() - 0.5) * 30; if (Math.abs(ss - half) < 50) ss += 90;
    for (let t = 0; t < 12 && !free(ss, 12); t++) ss += 12;
    const lane = Math.floor(rnd() * 3);
    add({ t: "can", s: ss, lane }); occ.push({ s: ss, r: 8 });
    if (rnd() < 0.75 && free(ss + 14, 6)) { add({ t: rnd() > 0.5 ? "cones" : "pothole", s: ss + 14, lane, low: true, hw: 0.9, dl: 0.9 }); occ.push({ s: ss + 14, r: 6 }); }
  }
  const lanesOf = (l) => [l - 1, l, l + 1].filter((x) => x >= 0 && x < 3);
  const one = (kind, s, lane, sp) => {
    switch (kind) {
      case "tractor": return add({ t: "tractor", s, lane, low: false, hw: 1.0, dl: 2.5, v: 6, moving: false, drops: level >= 1 && rnd() > 0.5 });
      case "sheep": return add({ t: "sheep", s, lane, low: false, hw: 0.95, dl: 1.2, ph: rnd() * 6 });
      case "barrier": return add({ t: "barrier", s, lane, low: true, hw: 1.0, dl: 0.7 });
      case "cones": return add({ t: "cones", s, lane, low: true, hw: 0.8, dl: 0.8 });
      default: return add({ t: "pothole", s, lane, low: true, hw: 0.95, dl: 1.0 });
    }
  };
  const walker = (kind, s, lane, o) => add({ t: "walker", kind, s, lane, x: o.x ?? LANES[lane], vx: o.vx, trig: o.trig, hw: o.hw, dl: o.dl, low: o.low, ph: rnd() * 6 });
  /** the roadside creatures that run or wander across; they are not tied to a lane, so they never take away the free line */
  const critter = (s, level, sp) => {
    const pool = ["hen", "hen"]; if (level >= 1) pool.push("birds", "donkey"); if (level >= 2) pool.push("dog", "camel", "birds");
    const k = pool[Math.floor(rnd() * pool.length)], side = rnd() > 0.5 ? 1 : -1, lane = Math.floor(rnd() * 3);
    switch (k) {
      case "hen": walker("hen", s, lane, { x: side * 6.5, vx: -side * 4.6, trig: sp * 1.5, hw: 0.45, dl: 0.6, low: true }); break;
      case "dog": walker("dog", s, lane, { x: side * 6, vx: -side * 3.6, trig: sp * 1.6, hw: 0.55, dl: 0.9, low: true }); break;
      case "donkey": walker("donkey", s, lane, { vx: (rnd() > 0.5 ? 1 : -1) * 0.9, trig: sp * 3.4, hw: 0.8, dl: 1.2, low: false }); break;
      case "camel": walker("camel", s, lane, { vx: (rnd() > 0.5 ? 1 : -1) * 0.8, trig: sp * 3.4, hw: 1.0, dl: 1.5, low: false }); break;
      default: add({ t: "birds", s, x: side * 9, vx: -side * 5.8, trig: sp * 2, hw: 1.9, dl: 1.6, ph: rnd() * 6 });
    }
  };
  // the road: slots of single obstacles or patterns. `path` is the lane a careful driver holds; every pattern leaves a free line within one lane of it
  let path = 1;
  const slot = (s, prog) => {
    const sp = spAt(s), pool = ["pothole", "cones"];
    if (prog > 0.12 || level > 0) pool.push("sheep", "barrier", "tractor");
    if (level >= 1) pool.push("tractor");
    const r = rnd(), early = prog < 0.15 && level < 1;
    const pickKind = () => pool[Math.floor(rnd() * pool.length)];
    const blockPair = (at, free1, kind) => { for (let l = 0; l < 3; l++) if (l !== free1) one(kind, at + (rnd() - 0.5) * 0.6, l, sp); };
    if (r < 0.24) { critter(s, level, sp); occ.push({ s, r: 5 }); return 5; }
    if (early || r < 0.55) {
      let lane = Math.floor(rnd() * 3); const k = pickKind(); one(k, s, lane, sp);
      if (lane === path) path = lanesOf(path).filter((x) => x !== lane)[Math.floor(rnd() * (lanesOf(path).length - 1))];
      occ.push({ s, r: 3 }); return 3;
    }
    const roomFor = (ext) => free(s + ext / 2, ext / 2 + 6);
    if (r < 0.74) { // two lanes blocked at once (a convoy of tractors on later rides)
      const f = lanesOf(path)[Math.floor(rnd() * lanesOf(path).length)], k = level >= 1 && rnd() < 0.3 ? "tractor" : pickKind();
      blockPair(s, f, k); path = f; occ.push({ s, r: 3 }); return 3;
    }
    if (r < 0.88 && roomFor(sp * 0.95 + 3)) { // lane change, then a hop: a pair blocked, then a low obstacle in the free lane
      const f = lanesOf(path)[Math.floor(rnd() * lanesOf(path).length)], k = rnd() > 0.5 ? "barrier" : "cones", d = sp * 0.95;
      blockPair(s, f, rnd() > 0.5 ? "barrier" : "tractor"); one(k, s + d, f, sp); path = f; occ.push({ s: s + d / 2, r: d / 2 + 3 }); return d + 3;
    }
    // slalom: pairs, the free lane alternating between neighbours
    let n = 3 + (rnd() > 0.5 ? 1 : 0); const d = sp * 0.9;
    while (n > 1 && !roomFor(n * d + 3)) n--;
    if (n < 2) { const f = lanesOf(path)[Math.floor(rnd() * lanesOf(path).length)]; blockPair(s, f, pickKind()); path = f; occ.push({ s, r: 3 }); return 3; }
    const k = rnd() > 0.5 ? "barrier" : "cones";
    let f = lanesOf(path)[Math.floor(rnd() * lanesOf(path).length)];
    for (let i = 0; i < n; i++) { blockPair(s + i * d, f, k); const nb = lanesOf(f).filter((x) => x !== f); f = nb[Math.floor(rnd() * nb.length)]; }
    path = f; occ.push({ s: s + (n * d) / 2, r: (n * d) / 2 + 3 }); return n * d + 3;
  };
  const run = (from, to) => {
    let s = from;
    while (s < to) {
      const prog = s / L, sp = spAt(s);
      if (!free(s, 12)) { s += 7; continue; }
      const used = slot(s, prog);
      s += used + sp * lerp(1.5, 1.1, prog) * (0.85 + rnd() * 0.4);
    }
  };
  run(75, half - 50); run(half + 40, L - 60);
  items.sort((a, b) => a.s - b.s);
  // the timer: the time a run WITHOUT gas needs (stops, destination and U-turn steps included), times a factor that tightens ride by ride
  let t0 = 6.4;
  for (let s = 0; s < L; s += 2) t0 += 2 / baseSpeed(s / L, stepAt(s, sPos));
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
    tickAt: 99, fuelWarned: false, rampAir: null, squash: 0, camLimit: 0, camFlash: 0, lowFuel: false, sput: 0, stepK: 0, combo: 0, comboBest: 0, bonus: 0, dropQ: [], late: false, dir: -1, bendK: 1, hudKey: "", warned: {},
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
  const mode = G.botMode || "gas", decent = mode === "decent", LA = decent ? clamp(r.speed * 0.8, 14, 34) : clamp(r.speed * 1.8, 30, 70);
  if (decent) { r.botT = (r.botT || 0) - 0.02; if (r.botT > 0) return botGas(r); r.botT = 0.22 + Math.random() * 0.12; }
  const clear = [LA, LA, LA], pick = [0, 0, 0], cur = r.lane, legNow = r.phase === "back" ? 1 : 0;
  for (const it of r.items) {
    const ds = it.s - r.s; if (it.leg !== legNow || ds > LA || it.done || it.hit || ds < -(it.t === "corridor" ? it.len : (it.dl || 1) + 1.2)) continue;
    if (it.t === "person") { pick[it.lane] += 14; continue; }
    if (it.t === "can") { if (!G.botNoCan) pick[it.lane] += r.fuel < 60 ? 12 : 6; continue; }
    if (it.t === "station" || it.t === "gap" || it.t === "grid" || it.t === "camera") continue;
    const lanes = it.t === "corridor" ? [0, 1, 2].filter((l) => l !== it.open) : it.t === "walker" || it.t === "birds" ? [laneOf(it.x + (it.vx || 0) * 0.5)] : it.t === "bale" ? [laneOf(it.lat)] : [it.lane];
    const d = it.t === "corridor" ? Math.max(0, ds) : it.low || it.t === "birds" || (it.t === "walker" && it.low) ? ds + 7 : ds;
    for (const l of lanes) clear[l] = Math.min(clear[l], d);
  }
  let best = cur, bs = -1e9;
  for (let l = 0; l < 3; l++) { const sc = clear[l] + (pick[l] && pick[l] > 0 && clear[l] > 12 ? pick[l] : 0) - Math.abs(l - cur) * 2.5 + (l === cur ? 3 : 0); if (sc > bs) { bs = sc; best = l; } }
  if (best !== cur && Math.abs(r.x - laneX(cur)) < 0.4 && (clear[cur] < LA || bs > 0)) { const step = Math.sign(best - cur); setLane(step); }
  botGas(r);
  for (const it of r.items) { const ds = it.s - r.s; if (it.leg !== legNow) continue; if ((it.low || it.t === "birds") && !it.hit && ds > r.speed * 0.16 && ds < r.speed * 0.32 && r.y < 0.05 && (it.lane === r.lane || it.t === "walker" || it.t === "birds")) hop(); }
}
function botGas(r) {
  const mode = G.botMode || "gas", legNow = r.phase === "back" ? 1 : 0; let grid = false, rampNear = false, camNear = false;
  for (const it of r.items) { const ds = it.s - r.s; if (it.leg !== legNow) continue; if (it.t === "grid" && ds > -2 && ds < it.len + 24) grid = true; if (it.t === "camera" && ds > -3 && ds < 150) camNear = true; }
  G.botGas = mode === "none" ? false : mode === "decent" ? !grid && !camNear && r.fuel > 30 && Math.floor(r.time / 4) % 2 === 0 : !grid && !camNear && r.fuel > 15;
}

const HAZ = new Set(["pothole", "cones", "barrier", "sheep", "tractor", "walker", "birds", "bale"]);
function timePop(r, sec, label) {
  r.timeLeft += sec; r.bonus += sec;
  const d = document.createElement("div"); d.className = "tpop" + (sec < 0 ? " red" : ""); d.dir = "ltr"; d.textContent = (sec > 0 ? "+" : "") + sec + (label ? " " + label : ""); $("hud").appendChild(d); setTimeout(() => d.remove(), 1300);
}
function crash(r, why) {
  (r.cl ||= []).push({ s: Math.round(r.s), v: Math.round(r.speed), f: Math.round(r.fuel), hit: r.hitT || why, y: +r.y.toFixed(1), lane: r.lane, x: +r.x.toFixed(1), near: r.items.filter((i) => i.leg === (r.phase === "back" ? 1 : 0) && i.s - r.s > -8 && i.s - r.s < 70 && i.t !== "person").map((i) => `${i.t}${i.kind || ""}:${i.lane ?? (i.x !== undefined ? i.x.toFixed(0) : "")}@${Math.round(i.s - r.s)}`).join(" ") }); r.hitT = "";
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
  const gasWant = gasOn() && r.fuel > 0 && r.phase !== "arrive" && r.phase !== "turn" ? 1 : 0;
  r.gasV += (gasWant - r.gasV) * Math.min(1, dt * (gasWant ? 4 : 6));
  const prog = clamp(r.s / r.L, 0, 1), leg = r.phase === "back" || r.phase === "done" ? 1 : 0;
  let base = baseSpeed(prog, r.stepK) * (1 + GASK * r.gasV);
  if (r.fuel <= 0) base *= EMPTY_F / (1 + GASK * r.gasV);
  else if (r.fuel < LOW_FUEL * 0.5) base *= Math.sin(r.time * 19) > 0.8 ? 0.82 : 1; // a sputtering engine stutters
  const target = r.phase === "done" ? 0 : 1;
  r.speedMul += (target - r.speedMul) * Math.min(1, dt * (r.phase === "done" ? 2.5 : 1.7));
  r.x += (laneX(r.lane) - r.x) * Math.min(1, dt * (12 + r.speed * 0.4));
  r.vy -= 26 * dt; r.y = Math.max(0, r.y + r.vy * dt); if (r.y === 0 && r.vy < 0) r.vy = 0;
  r.inv = Math.max(0, r.inv - dt); r.shake = Math.max(0, r.shake - dt);
  if (r.phase === "out" || r.phase === "back" || r.phase === "done") {
    r.speed = base * r.speedMul; if (r.rampAir) r.speed = Math.max(r.speed, RAMP_AIR_SPEED); r.s += r.speed * dt;
    if (r.phase !== "done") {
      r.fuel = Math.max(0, r.fuel - dt * (100 / (r.t0 * FUEL_FULL_F)) * (1 + 1.3 * r.gasV));
      r.timeLeft -= dt;
      if (r.fuel <= 0 && !r.fuelWarned) { r.fuelWarned = true; toast("נגמר הדלק! זוחלים…", 2200, true); }
      else if (r.fuel < LOW_FUEL && !r.lowFuel) { r.lowFuel = true; toast("מעט דלק! חפשו ג׳ריקן", 1600, true); }
      if (r.fuel >= LOW_FUEL) r.lowFuel = false;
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
  if (r.rampAir && r.y <= 0 && r.vy <= 0) { // landing from the ramp: a thump, dust and a squash
    r.rampAir = null; r.shake = Math.max(r.shake, 0.3); r.squash = 1; A.sfx.thump();
    for (let i = 0; i < 14; i++) r.puffs.push({ lx: 0, age: Math.random() * 0.15, big: 3.6, ...carLocal(r, (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 2.2), -1.5 + Math.random() * 4.5) });
  }
  r.squash = Math.max(0, r.squash - dt * 3.5);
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
    if (!it.warned && it.sign && ds < (it.t === "camera" ? 95 : 45 + r.speed * 2.4) && ds > 8) {
      it.warned = true;
      if (it.t === "camera") { const first = !store.get("camSeen", false); store.set("camSeen", true); toast(first ? `מצלמת מהירות! משחררים את הגז ויורדים מתחת ל-${it.limit}` : it.sign, first ? 3000 : 2000, true); }
      else if (!r.items.some((c) => c.t === "camera" && !c.done && !c.passed && c.leg === it.leg && c.s > r.s && c.s - r.s < 95)) toast(it.sign, 2600, true);
    }
    if (it.done) continue;
    const dx = Math.abs(r.x - laneX(it.lane ?? 1));
    switch (it.t) {
      case "person":
        if (ds < 4 && ds > -4 && dx < 1.5 && Math.abs(ds) < 2.6) {
          const idx = r.seats.indexOf(null);
          if (idx < 0) { if (!it.warnedFull) { it.warnedFull = true; toast("הרכב מלא! מחכים לתחנה", 1400, true); } break; }
          it.done = true; it.pt = 0; it.fromX = r.x; r.seats[idx] = it.rider; it.rider.boarded = true; r.picked++; r.flights.push(it); timePop(r, 2);
          A.sfx.pick(); toast(`${it.rider.name} עולה! יורד/ת ב${it.rider.drop >= r.m ? r.ride.dest : r.ride.stations[it.rider.drop]}`, 1700);
        }
        break;
      case "station":
        if (r.s >= it.s) {
          it.done = true; const out = r.seats.filter((rd) => rd && rd.drop === it.k);
          r.stepK += 0.03;
          if (out.length) { out.forEach((rd, i) => r.dropQ.push({ at: r.time + i * 0.25, rd, s: it.s, name: it.name })); toast(`ירדו: ${out.map((rd) => rd.name).join(", ")}`, 1900); }
          else toast(`תחנה: ${it.name}`, 1000);
        }
        break;
      case "can":
        if (ds < 4 && ds > -4 && dx < 1.4 && Math.abs(ds) < 2.5) { it.done = true; r.fuel = Math.min(100, r.fuel + CAN_FUEL); A.sfx.fuel(); if (r.fuel > 0) r.fuelWarned = false; r.canGot = (r.canGot || 0) + 1; toast("דלק נוסף!", 800); }
        break;
      case "corridor":
        if (r.s > it.s && r.s < it.s + it.len && Math.abs(r.x - laneX(it.open)) > 1.15 && r.inv <= 0 && !it.hit) { it.hit = true; crash(r, "נתיב סגור!"); r.lane = it.open; }
        break;
      case "grid":
        if (r.s > it.s && r.s < it.s + it.len && r.gasV > 0.45 && !it.hit) { it.hit = true; crash(r, "הסורג מקשקש! שחררו את הגז"); }
        break;
      case "gap": {
        // taking the ramp is deterministic: a fixed-length flight (RAMP_AIR_T) at a speed that never falls below RAMP_AIR_SPEED always clears the pit;
        // only missing the ramp (e.g. hopping over it) leaves the car on the road when the pit begins
        if (!it.launched && r.s >= it.s + 0.8 && r.s < it.s + 7 && r.y < 1.2) { it.launched = true; r.rampAir = it; r.vy = RAMP_AIR_T * 13; r.y = Math.max(r.y, 0.05); A.sfx.hop(); toast("קפיצה!", 700); }
        if (!it.launched && !it.fell && r.s > it.s + 2.4 && r.s < it.s + 16.4 && r.y < 0.4) { it.fell = true; crash(r, "נפלתם לבור!"); r.s = it.s + 17.5; r.y = 0; r.vy = 0; }
        break;
      }
      case "camera":
        if (!it.shot && r.s >= it.s) {
          it.shot = true;
          if (kmhOf(r.speed) > it.limit) { r.camFlash = 1; A.sfx.shutter(); toast("נתפסתם!", 1600, true); timePop(r, -CAM_PENALTY, "מצלמה"); r.fined = (r.fined || 0) + 1; }
          else { timePop(r, 1, "מצלמה"); A.sfx.fuel(); r.camOk = (r.camOk || 0) + 1; }
        }
        break;
      case "walker": case "birds": case "bale": {
        const x = it.t === "bale" ? it.lat : it.t === "walker" || it.t === "birds" ? it.x : laneX(it.lane);
        const hw = it.t === "bale" ? 0.95 : it.hw, dl = it.t === "bale" ? 1.0 : it.dl;
        const cleared = it.t === "birds" ? r.y > 1.0 : it.t === "bale" ? false : it.low && r.y > 0.5;
        const dsx = it.t === "bale" ? it.s - r.s : ds;
        if (Math.abs(r.x - x) < hw + 0.5 && Math.abs(dsx) < dl + 0.7 && !cleared && r.inv <= 0) { r.hitT = it.t + (it.kind || ""); it.hit = true; it.fly = 0.001; it.flyDir = r.x > x ? 1 : -1; crash(r); if (it.kind === "dog") A.sfx.honk(); }
        break;
      }
      default:
        if (!it.hit) {
          const lowClear = it.low && r.y > 0.5;
          if (dx < it.hw + 0.5 && Math.abs(ds) < it.dl + 0.7 && !lowClear && r.inv <= 0) { r.hitT = it.t + (it.kind || ""); it.hit = true; it.fly = 0.001; it.flyDir = r.x > laneX(it.lane) ? 1 : -1; crash(r); if (it.t === "tractor") A.sfx.honk(); }
        }
    }
  }
  while (r.dropQ.length && r.dropQ[0].at <= r.time) { const q = r.dropQ.shift(); dropOff(r, q.rd, q.s, q.name); }
  for (const f of r.flights) { f.pt += dt / 0.3; if (f.pt >= 1 && !f.landed) { f.landed = true; f.rider.landed = true; f.rider.popT = 0; } }
  for (const e of r.exits) e.t += dt;
  for (const rd of r.riders) if (rd.popT !== undefined) rd.popT += dt;
  r.puffT -= dt; if (r.puffT <= 0 && r.speed > 6 && r.y < 0.05 && r.phase !== "turn") { r.puffT = 0.07; for (const sx of [-0.9, 0.9]) r.puffs.push({ lx: sx, age: 0, ...carLocal(r, sx, 1.9) }); }
  r.puffs = r.puffs.filter((p) => (p.age += dt) < 0.5);
}
/** per-frame side effects that need not run at every sim step: engine sound, camera zone, HUD */
function post(r) {
  A.engineSet(r.speed * 0.8, true, r.fuel <= 0 ? 2 : r.fuel < LOW_FUEL ? 1 : 0);
  r.camLimit = 0;
  if (r.phase === "out" || r.phase === "back") { const leg = r.phase === "back" ? 1 : 0; for (const it of r.items) if (it.t === "camera" && it.leg === leg) { const ds = it.s - r.s; if (ds > -6 && ds < 130) { r.camLimit = it.limit; break; } } }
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
  $("fuelFill").style.transform = `scaleX(${r.fuel / 100})`; $("hFuel").classList.toggle("low", r.fuel < LOW_FUEL); $("hFuel").classList.toggle("empty", r.fuel <= 0);
  $("bGas").classList.toggle("dead", r.fuel <= 0);
  const kmh = r.phase === "turn" ? 25 : kmhOf(r.speed), over = r.camLimit > 0 && kmh > r.camLimit;
  $("spdN").textContent = kmh; $("spdArc").style.strokeDashoffset = String(188 - 188 * clamp(kmh / 160, 0, 1));
  $("spd").classList.toggle("over", over); $("spd").classList.toggle("fast", !over && kmh > 105);
  $("spdLim").classList.toggle("hidden", !r.camLimit); if (r.camLimit) $("spdLim").firstChild.textContent = r.camLimit;
  $("flash").style.opacity = r.camFlash > 0 ? String(clamp(r.camFlash, 0, 1) * 0.9) : "0";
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
const grow = (ds) => clamp((158 - ds) / 26, 0.001, 1);
const KS = 1.45;
const carLocal = (r, lx, lz) => { const p = r.carPose || { x: 0, z: 0, th: 0 }; return { x: p.x + lx * Math.cos(p.th) + lz * Math.sin(p.th), z: p.z - lx * Math.sin(p.th) + lz * Math.cos(p.th) }; };

function drawGate(z, front, back, bg, fg, sc, ahead) {
  if (ahead < -14 || ahead > 165) return;
  R.draw(M.gate, { z, s: sc });
  R.drawTex(M.signQuad, signTexture(front, bg, fg), { x: 0, y: 4.95 * sc, z: z + 0.36 * sc, s: sc });
  R.drawTex(M.signQuad, signTexture(back, bg, fg), { x: 0, y: 4.95 * sc, z: z - 0.36 * sc, s: sc, yaw: Math.PI });
}

const labelPool = [];
function setLabels(list) {
  const box = $("labels");
  while (labelPool.length < list.length) { const d = document.createElement("div"); d.className = "plabel"; box.appendChild(d); labelPool.push(d); }
  const placed = [];
  for (const l of [...list].sort((a, b) => b.y - a.y)) { l.px = clamp(l.x, 60, innerWidth - 60); l.py = clamp(l.y, 200, innerHeight - 120); for (let k = 0; k < 4 && placed.some((p) => Math.abs(p.px - l.px) < 130 && Math.abs(p.py - l.py) < 52); k++) l.py -= 54; placed.push(l); }
  labelPool.forEach((d, i) => {
    const l = list[i]; if (!l) { d.style.display = "none"; return; }
    if (d._k !== l.html) { d.innerHTML = l.html; d._k = l.html; }
    d.className = "plabel" + (l.cls ? " " + l.cls : ""); d.style.display = "block";
    d.style.left = l.px + "px"; d.style.top = Math.max(200, l.py) + "px";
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
  const spN = r ? clamp((r.speed - 14) / 26, 0, 1) : 0, vfov = clamp(2 * Math.atan(0.74 * (asp < 1 ? 1 : 0.8)), 1.0, 1.4) + 0.14 * spN;
  const D = clamp(5.8 / (Math.tan(vfov / 2) * Math.min(asp, 1.2)), 9, 15), y = r ? r.y : 0;
  const sh = r && r.shake > 0 ? (Math.random() - 0.5) * r.shake * 0.9 : r && (r.phase === "out" || r.phase === "back") && r.fuel < LOW_FUEL * 0.5 && r.fuel > 0 ? (Math.random() - 0.5) * 0.12 : 0;
  const p0x = cx - rx * lat, p0z = cz - rz * lat;
  const latW = r && r.phase !== "turn" ? (dir > 0 ? -1 : 1) * lat : 0; // car lateral along `right`
  const camPos = [p0x - fx * D + rx * lat * 0.6 + sh, 2.2 + D * 0.32 + y * 0.25, p0z - fz * D + rz * lat * 0.6], target = [p0x + fx * 9 + rx * lat * 0.5, 1.3, p0z + fz * 9 + rz * lat * 0.5];
  const sv = r ? r.s : idleS, bk = r ? r.bendK : 1;
  const curve = (Math.sin(sv * 0.011) * 0.0011 + Math.sin(sv * 0.0043 + 1.3) * 0.0009) * bk, hill = (Math.sin(sv * 0.007 + 0.5) + 0.6) * 0.00035 * bk;
  const carZ = r && r.phase === "turn" ? 0 : cz;
  R.begin({ pos: camPos, target, fov: vfov, bend: [curve, hill], carZ, dir: turning ? -1 : dir }, env);
  R.draw(M.hills1, { x: camPos[0] + fx * 190, z: camPos[2] + fz * 190, y: -0.5, sx: 1.6, sy: 1.15, sz: 1, yaw: -hc, tint: [1, 0.96, 1], outline: false });
  R.draw(M.hills2, { x: camPos[0] + fx * 150 + rx * 40, z: camPos[2] + fz * 150 + rz * 40, y: -0.5, sx: 1.4, sy: 0.9, sz: 1, yaw: -hc, tint: [1.05, 1, 1], outline: false });
  const wide = r && r.phase === "turn", zLo = wide ? cz - 120 : dir < 0 ? cz - 172 : cz - 22, zHi = wide ? cz + 120 : dir < 0 ? cz + 22 : cz + 172;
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
      const ds = it.s - r.s, ext = it.t === "corridor" || it.t === "grid" ? it.len : it.t === "gap" ? 22 : 4; // culled by its far END, so a long bridge stays drawn until it is behind the camera
      if (ds + ext < -22 || ds > (it.t === "camera" ? 270 : 165) || (it.done && it.t !== "person" && it.t !== "station")) continue;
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
          if (ds < 110 && ds > 2) labels.push({ ds, w: [x0, 4.7, z], html: `${esc(it.rider.name)}<small>ל${esc(it.rider.drop >= r.m ? r.ride.dest : r.ride.stations[it.rider.drop])}</small>` });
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
        case "camera": {
          drawGate(wz(r, legNow, it.s - 105), it.sign, it.sign, "#f08a24", "#1b1214", 0.8, ds - 105);
          R.draw(M.camLine, { x: 0, z, outline: false });
          R.draw(M.camPole, { x: X(4.4), z, s: g, yaw: yawL, outlineFar: 90 });
          if (it.shot && it.shotFlash === undefined) it.shotFlash = G.t;
          if (it.shotFlash !== undefined && G.t - it.shotFlash < 0.25) R.draw(M.glow, { x: X(4.4), y: 3.4, z, s: 3, outline: false, alpha: 0.9 });
          break; }
        case "grid": R.draw(M.grid, { x: 0, z: wz(r, legNow, it.s + it.len / 2), sz: it.len / 8, outline: false }); for (const sx of [-3.5, 3.5]) R.draw(M.warnPost, { x: sx, z: wz(r, legNow, it.s), s: g * 1.3, outlineFar: 90 }); break;
        case "corridor": {
          const n = Math.floor(it.len / 4);
          if (it.v === "bridge") R.draw(M.deck, { x: 0, z: wz(r, legNow, it.s + it.len / 2), sz: it.len / 4, outline: false });
          for (let i = 0; i < n; i++) {
            const dz = i * 4 + 2, zz = wz(r, legNow, it.s + dz), g = grow(ds + dz);
            if (ds + dz < -20 || ds + dz > 165) continue;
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
    for (const p of r.puffs) { const k = p.age / 0.5; R.draw(M.puff, { x: p.x, y: 0.3 + k * 0.5 * (p.big ? 2.5 : 1), z: p.z, s: (0.12 + k * 0.3) * (1 - k * 0.5) * (p.big || 1), alpha: (p.big ? 0.8 : 0.5) * (1 - k), outline: false }); }
    const car = M.carFor(r.ch.carIdx), dxl = laneX(r.lane) - r.x, blink = r.inv > 0 && Math.floor(G.t * 14) % 2 === 0, cy = r.y + Math.sin(r.bob) * 0.025;
    R.draw(M.blob, { x: cx, z: cz + 0.2 * Math.cos(th), sx: 1.2, sz: 2.2, yaw: th, outline: false, alpha: 0.3 * (1 - clamp(r.y / 3, 0, 0.6)) });
    R.draw(car, { x: cx, y: cy, z: cz, yaw: th, roll: dxl * 0.035 * (back ? -1 : 1), flash: blink ? 0.7 : 0, hull: 0.06, sx: 1 + r.squash * 0.12, sy: 1 - r.squash * 0.2, sz: 1 + r.squash * 0.05 });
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
const STEP = 0.02;
function frame(now) {
  requestAnimationFrame(frame);
  const dtRaw = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; G.dt = dtRaw;
  if (!R) return;
  G.t += dtRaw;
  const ts = G.freeze ? 0 : G.timeScale || 1;
  if (G.mode === "run") {
    const n = Math.max(1, Math.ceil(dtRaw / STEP)), h = dtRaw / n;
    for (let k = 0; k < ts; k++) for (let i = 0; i < n; i++) update(h);
    G.run.camFlash = Math.max(0, G.run.camFlash - dtRaw * 2.6); post(G.run);
    drawScene(G.run, 0); drawFx(G.run.phase === "turn" || G.run.phase === "arrive" ? 0 : clamp((G.run.speed - 22) / 22, 0, 1));
  }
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
  if (Math.abs(dx) > 22 && Math.abs(dx) > Math.abs(dy) * 0.8) { setLane(dx > 0 ? 1 : -1); touch.x = e.clientX; touch.y = e.clientY; touch.moved = true; }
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
  sim: (ci, ri, mode, boost = 0) => { G.ci = ci; G.boost = boost; G.seenTut = true; startRun(ci, ri); const r = G.run; G.auto = true; G.botMode = mode; const dtt = STEP; let n = 0; while (r.phase !== "done" && n++ < 50 * 400) update(dtt); G.auto = false; G.botGas = false; return { late: r.late, left: +r.timeLeft.toFixed(1), limit: r.limit, t0: Math.round(r.t0), crashes: r.crashes, delivered: r.delivered, riders: r.riders.length, bonus: r.bonus, t: +r.time.toFixed(1), combo: r.comboBest, fined: r.fined || 0, cans: r.canGot || 0, nCans: r.items.filter((i) => i.t === "can").length, fuel: Math.round(r.fuel), cams: r.items.filter((i) => i.t === "camera").length, cl: r.cl }; },
  /** survivability + spacing check of one generated ride: DP over the blocked lanes; a lane change takes `react` seconds at the top (gas) speed there */
  verify: (ci, ri, react = 0.35) => {
    G.ci = ci; G.boost = 0; G.seenTut = true; startRun(ci, ri); const r = G.run, bad = [], minRatio = { v: 9 };
    const vAt = (s) => baseSpeed(clamp(s / r.L, 0, 1), s > r.half ? 0.14 : 0.06) * (1 + GASK);
    for (const leg of [0, 1]) {
      const cols = []; // [s, blocked lane set]
      for (const it of r.items.filter((i) => i.leg === leg).sort((a, b) => a.s - b.s)) {
        let bl = null, s0 = it.s, len = 0;
        if (it.t === "corridor") { bl = [0, 1, 2].filter((l) => l !== it.open); len = it.len; }
        else if (it.t === "tractor" || it.t === "sheep" || it.t === "barrier" || it.t === "cones" || it.t === "pothole") bl = [it.lane];
        if (!bl) continue;
        const last = cols[cols.length - 1];
        if (last && Math.abs(last.s - s0) < 3.5) { for (const l of bl) if (!last.bl.includes(l)) last.bl.push(l); last.e = Math.max(last.e, s0 + len); }
        else cols.push({ s: s0, e: s0 + len, bl: [...bl] });
      }
      let reach = [true, true, true], prev = null;
      for (const c of cols) {
        if (prev) { const D = c.s - prev.e, k = Math.floor(D / (vAt(c.s) * react)); minRatio.v = Math.min(minRatio.v, D / vAt(c.s));
          const nr = [false, false, false]; for (let l = 0; l < 3; l++) if (reach[l]) for (let m = 0; m < 3; m++) if (Math.abs(m - l) <= k) nr[m] = true; reach = nr; }
        reach = reach.map((ok, l) => ok && !c.bl.includes(l));
        if (!reach.some(Boolean)) { bad.push(`leg${leg}@${Math.round(c.s)}`); reach = [true, true, true]; }
        prev = c;
      }
    }
    // gaps between things happening (everything but set-piece signs and persons waiting); in seconds at the base speed
    const ev = r.items.filter((i) => true).map((i) => ({ s: i.s + (i.len ? i.len : 0), s0: i.s, leg: i.leg })).sort((a, b) => a.s0 - b.s0);
    let maxGap = 0, at = 0; for (let i = 1; i < ev.length; i++) { if (ev[i].leg !== ev[i - 1].leg) continue; const g = (ev[i].s0 - ev[i - 1].s) / (vAt(ev[i].s0) / (1 + GASK)); if (g > maxGap) { maxGap = g; at = Math.round(ev[i].s0); } }
    return { bad, minGapSec: +minRatio.v.toFixed(2), maxEmptySec: +maxGap.toFixed(1), at, n: r.items.length, L: r.L, t0: Math.round(r.t0), obst: r.items.filter((i) => HAZ.has(i.t) || i.t === "corridor").length };
  },
  /** plays one ramp-and-hole like a person: real lane/hop/gas input at chosen distances before the ramp, at a chosen point of the ride (early = slow, late = fast) */
  gapTest: (o) => {
    G.ci = o.ci ?? G.ci; G.boost = 0; G.seenTut = true; startRun(G.ci, 0); const r = G.run;
    const at = r.half - 60, gap = { t: "gap", s: at, leg: 0, sign: "", done: false, hit: false, fly: 0, age: 0 };
    r.items = [gap]; r.L = at / Math.max(0.02, o.prog ?? 0.3); r.s = at - 90; r.speedMul = 1; r.timeLeft = 999; r.fuel = o.fuel ?? 100; r.stepK = o.stepK ?? 0.03; G.auto = false; G.gas = !!o.gas; r.gasV = o.gas ? 1 : 0; r.lane = o.lane ?? 1; r.x = laneX(r.lane);
    const acts = (o.acts || []).map((a) => ({ ...a, did: false })); let maxY = 0, n = 0, v0 = 0;
    while (r.s < at + 45 && n++ < 3000) {
      for (const a of acts) if (!a.did && at - r.s <= a.m) { a.did = true; if (a.hop) hop(); else setLane(a.d); }
      update(STEP); if (n === 1) v0 = r.speed; if (r.s > at + 2.4 && r.s < at + 16.4) maxY = Math.max(maxY, r.y);
    }
    G.gas = false; return { launched: !!gap.launched, fell: !!gap.fell, crashes: r.crashes, maxY: +maxY.toFixed(2), kmh: kmhOf(r.speed), s: Math.round(r.s - at) };
  },
  step: (n = 1) => { for (let i = 0; i < n; i++) update(STEP); }, set freeze(v) { G.freeze = v; },
  warp: (s) => { const r = G.run; if (r) r.s = s; },
  snap: () => { const r = G.run; return r && { s: Math.round(r.s), L: r.L, phase: r.phase, delivered: r.delivered, picked: r.picked, riders: r.riders.length, crashes: r.crashes, timeLeft: +r.timeLeft.toFixed(1), fuel: Math.round(r.fuel), seats: r.seats.map((x) => x ? x.name : "-").join(",") }; },
  calls: () => R.calls, resize,
};
boot();
