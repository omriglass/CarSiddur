import { createRenderer, rgb } from "./gl.js";
import { buildMeshes, buildTiles, PAL } from "./meshes.js";
import * as A from "./audio.js";
import { loadChains, dayLabel, hhmm } from "./data.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const store = {
  get(k, d) { try { const v = localStorage.getItem("runner." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("runner." + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
function rngFrom(seed) { let s = (seed >>> 0) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function hash(i, k = 0) { let h = (Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const strHash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const LANES = [-2.1, 0, 2.1];
const SEATS = 4;
const DAY = { fog: rgb(0xf4c6a4), top: rgb(0xd68c9c), mid: rgb(0xeda89c), low: rgb(0xf8d0a0), sun: rgb(0xfff1b4), shade: [1, 0.9, 1.06], sunY: 0.5, sunX: -0.3 };
const DUSK = { fog: rgb(0xf0a07a), top: rgb(0xa0688c), mid: rgb(0xd8806e), low: rgb(0xf3a560), sun: rgb(0xffa83a), shade: [0.96, 0.8, 1.1], sunY: 0.4, sunX: -0.25 };
const envAt = (d) => ({ fog: mix3(DAY.fog, DUSK.fog, d), skyTop: mix3(DAY.top, DUSK.top, d), skyMid: mix3(DAY.mid, DUSK.mid, d), skyLow: mix3(DAY.low, DUSK.low, d), sun: mix3(DAY.sun, DUSK.sun, d), shade: mix3(DAY.shade, DUSK.shade, d), sunY: lerp(DAY.sunY, DUSK.sunY, d), sunX: lerp(DAY.sunX, DUSK.sunX, d), fogN: 45, fogF: 200 });

const canvas = $("gl");
let R, M, TILES, tex = {};
const G = { mode: "menu", chains: [], ci: 0, run: null, idleS: 0, t: 0, scale: 1, fixedScale: /[?&]q=1/.test(location.search), seenTut: store.get("tutorial", false), real: false };

// ---------------------------------------------------------------- level
function genLevel(ride, key) {
  const rnd = rngFrom(strHash(key + ride.dest) + ride.km * 13);
  const T = clamp(44 + Math.sqrt(ride.km) * 4.2, 48, 80), L = Math.round(T * 19.5), half = Math.round(L / 2);
  const items = [], n = ride.people;
  const add = (it) => items.push(it);
  const lastLane = { v: 1 };
  for (let i = 0; i < n; i++) {
    const s = 105 + ((half - 175) * (i + 0.5)) / n + (rnd() - 0.5) * 16;
    let lane = Math.floor(rnd() * 3); if (lane === lastLane.v && rnd() > 0.35) lane = (lane + 1 + Math.floor(rnd() * 2)) % 3; lastLane.v = lane;
    add({ t: "person", s, lane, v: Math.floor(rnd() * 6), kid: i < ride.kids, id: "p" + i });
  }
  const near = (s, r) => items.some((it) => (it.t === "person" || it.t === "can") && Math.abs(it.s - s) < r);
  const obstacle = (s, level) => {
    const lane = Math.floor(rnd() * 3), r = rnd();
    const kinds = level < 0.15 ? ["pothole", "cones"] : level < 0.5 ? ["pothole", "cones", "sheep", "barrier", "tractor"] : ["pothole", "cones", "sheep", "barrier", "tractor", "tractor", "sheep"];
    const k = kinds[Math.floor(rnd() * kinds.length)];
    if (k === "tractor") add({ t: "tractor", s, lane, low: false, hw: 1.0, dl: 2.5, v: 6.5, moving: false });
    else if (k === "sheep") { const lanes = r > 0.5 ? [lane, (lane + 1) % 3] : [lane]; for (const l of lanes) add({ t: "sheep", s: s + (rnd() - 0.5) * 2, lane: l, low: false, hw: 0.95, dl: 1.2, ph: rnd() * 6 }); }
    else if (k === "barrier") add({ t: "barrier", s, lane, low: true, hw: 1.0, dl: 0.7 });
    else if (k === "cones") add({ t: "cones", s, lane, low: true, hw: 0.8, dl: 0.8 });
    else add({ t: "pothole", s, lane, low: true, hw: 0.95, dl: 1.0 });
  };
  const run = (from, to, g0, g1) => {
    let s = from;
    while (s < to) {
      const prog = (s - from) / (to - from);
      s += lerp(g0, g1, prog) + rnd() * 12;
      if (s > to || near(s, 24)) continue;
      obstacle(s, s / L);
    }
  };
  run(75, half - 45, 44, 31); run(half + 45, L - 55, 38, 27);
  // fuel
  for (let s = 140; s < L - 60; s += L / 6) { let ss = s + (rnd() - 0.5) * 30; if (Math.abs(ss - half) < 40) ss += 60; if (items.some((it) => Math.abs(it.s - ss) < 10)) ss += 14; add({ t: "can", s: ss, lane: Math.floor(rnd() * 3), id: "c" + s }); }
  items.sort((a, b) => a.s - b.s);
  return { T, L, half, items, limit: Math.round(L / 19.5 * 1.12 + 3) };
}

// ---------------------------------------------------------------- run state
function startRun(ci, ri) {
  const ch = G.chains[ci], ride = ch.rides[ri], lv = genLevel(ride, ch.key + ri);
  G.run = {
    ci, ri, ch, ride, ...lv, s: 0, x: 0, lane: 1, y: 0, vy: 0, speedMul: 0.2, speed: 0, fuel: 100, time: 0, timeLeft: lv.limit, seats: Array(SEATS).fill(0),
    picked: 0, crashes: 0, inv: 0, shake: 0, phase: "out", phaseT: 0, dusk: 0, done: false, over: 0, puffs: [], puffT: 0, flights: [], score: 0, bob: 0, tickAt: 99, fuelWarned: false, intro: 2.2, dropAt: 0.6,
  };
  for (const it of G.run.items) { it.done = false; it.hit = false; it.fly = 0; it.dy = 0; it.moving = false; it.off = 0; it.sOff = 0; }
  setMode("run");
  $("hTitle").textContent = "← " + ride.dest;
  buildSeatsHud();
  toast(`נוסעים/ות לאסוף: ${ride.people}`, 2200);
  updateMuteBtn();
}
function buildSeatsHud() { $("hSeats").innerHTML = Array.from({ length: SEATS }, () => '<span class="seat"></span>').join(""); }
let toastTimer = 0;
function toast(msg, ms = 1400, warn = false) {
  const t = $("toast"); t.className = warn ? "warn" : ""; t.innerHTML = ""; const sp = document.createElement("span"); sp.textContent = msg; t.appendChild(sp);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.innerHTML = ""; }, ms);
}
const laneX = (l) => LANES[l];
function setLane(d) { const r = G.run; if (!r || r.done || G.mode !== "run") return; const nl = clamp(r.lane + d, 0, 2); if (nl !== r.lane) { r.lane = nl; A.sfx.lane(); } }
function hop() { const r = G.run; if (!r || G.mode !== "run" || r.y > 0.05) return; r.vy = 9.2; A.sfx.hop(); }

function bot(r) {
  const cost = [0, 0, 0];
  for (const it of r.items) {
    const ds = it.s - r.s; if (ds < -1 || ds > 38 || it.done || it.hit) continue;
    const w = 1.2 - ds / 38;
    if (it.t === "person") cost[it.lane] -= 8 * w; else if (it.t === "can") cost[it.lane] -= 1.5 * w;
    else cost[it.lane] += (it.low ? 3 : 12) * w * (it.t === "tractor" ? 1.2 : 1);
  }
  let best = r.lane, bc = 1e9;
  for (let l = 0; l < 3; l++) { const c = cost[l] + Math.abs(l - r.lane) * 0.8; if (c < bc) { bc = c; best = l; } }
  if (best !== r.lane && Math.abs(r.x - laneX(r.lane)) < 0.3) setLane(Math.sign(best - r.lane));
  for (const it of r.items) { const ds = it.s - r.s; if (it.low && !it.hit && it.lane === r.lane && ds > 3 && ds < 8.5 && r.y < 0.05) hop(); }
}

function update(dt) {
  const r = G.run; if (!r) return;
  r.time += dt;
  if (G.auto) bot(r);
  const prog = r.s / r.L;
  let base = 16 + 7.5 * prog;
  if (r.fuel <= 0) base *= 0.55;
  let target = 1;
  if (r.phase === "arrive") target = 0.3;
  if (r.phase === "done") target = 0;
  if (r.intro > 0) { r.intro -= dt; }
  r.speedMul += (target - r.speedMul) * Math.min(1, dt * (r.phase === "done" ? 2.5 : 1.7));
  r.speed = base * r.speedMul;
  r.s += r.speed * dt;
  r.x += (laneX(r.lane) - r.x) * Math.min(1, dt * 12);
  r.vy -= 26 * dt; r.y = Math.max(0, r.y + r.vy * dt); if (r.y === 0 && r.vy < 0) r.vy = 0;
  r.inv = Math.max(0, r.inv - dt); r.shake = Math.max(0, r.shake - dt);
  r.bob += dt * r.speed * 0.9;
  if (r.phase !== "done") {
    r.fuel = Math.max(0, r.fuel - dt * (100 / (r.L / 19.5 * 0.97)));
    r.timeLeft -= dt;
    if (r.fuel <= 0 && !r.fuelWarned) { r.fuelWarned = true; toast("נגמר הדלק! מחפשים ג׳ריקן", 1800, true); }
    if (r.timeLeft < 10 && r.timeLeft > 0 && Math.floor(r.timeLeft) !== r.tickAt) { r.tickAt = Math.floor(r.timeLeft); A.sfx.tick(); }
  }
  // phases
  if (r.phase === "out" && r.s >= r.half) {
    r.phase = "arrive"; r.phaseT = 0; A.sfx.arrive(); toast(`הגעתם: ${r.ride.dest}`, 2400);
  }
  if (r.phase === "arrive") {
    r.phaseT += dt; r.dusk = Math.min(1, r.phaseT / 3);
    const idx = r.seats.findIndex((v) => v === 1);
    if (idx >= 0 && r.phaseT > r.dropAt) { r.seats[idx] = 0; r.dropAt = r.phaseT + 0.25; A.sfx.drop(); }
    if (r.phaseT > 2.6) { r.phase = "back"; r.dusk = 1; toast("עכשיו חזרה הביתה! בזמן!", 2000); }
  } else if (r.phase === "back") r.dusk = 1;
  if ((r.phase === "back") && r.s >= r.L) { r.phase = "done"; r.phaseT = 0; finishRun(); }
  if (r.phase === "done") { r.phaseT += dt; r.over += dt; if (r.over > 1.6 && G.mode === "run") showResult(); }
  // items
  for (const it of r.items) {
    const ds = it.s - r.s;
    if (it.t === "tractor") { if (ds < 95 && ds > -20) it.moving = true; if (it.moving) it.s += it.v * dt; }
    if (it.fly > 0) { it.fly += dt; }
    if (it.done || it.hit && it.t !== "tractor") continue;
    if (ds > 4 || ds < -4) continue;
    const dx = Math.abs(r.x - laneX(it.lane));
    if (it.t === "person") {
      if (dx < 1.5 && Math.abs(ds) < 2.2 && r.seats.indexOf(0) >= 0) {
        it.done = true; it.pt = 0; r.flights.push(it); r.picked++;
        const idx = r.seats.indexOf(0); r.seats[idx] = 2; it.seat = idx; r.seatPop = r.seatPop || {}; 
        A.sfx.pick(); toast(`אספת! ${r.picked}/${r.ride.people}`, 1100);
      }
    } else if (it.t === "can") {
      if (dx < 1.4 && Math.abs(ds) < 2) { it.done = true; r.fuel = Math.min(100, r.fuel + 30); A.sfx.fuel(); if (r.fuel > 25) r.fuelWarned = false; toast("דלק נוסף!", 800); }
    } else if (!it.hit) {
      const lowClear = it.low && r.y > 0.5;
      if (dx < it.hw + 0.5 && Math.abs(ds) < it.dl + 0.7 && !lowClear && r.inv <= 0) {
        it.hit = true; it.fly = 0.001; it.flyDir = r.x > laneX(it.lane) ? 1 : -1;
        r.crashes++; r.inv = 1.3; r.shake = 0.4; r.speedMul = 0.35; A.sfx.crash(); if (it.t === "tractor") A.sfx.honk();
        toast(["אאוץ׳!", "קראש!", "הופה!"][r.crashes % 3], 900, true);
      }
    }
  }
  for (const f of r.flights) { f.pt += dt / 0.3; if (f.pt >= 1 && !f.landed) { f.landed = true; r.seats[f.seat] = 1; r.seatPop = r.seatPop || {}; r.seatPop[f.seat] = 0; } }
  if (r.seatPop) for (const k in r.seatPop) r.seatPop[k] += dt;
  // dust
  r.puffT -= dt; if (r.puffT <= 0 && r.speed > 6 && r.y < 0.05) { r.puffT = 0.07; for (const sx of [-0.9, 0.9]) r.puffs.push({ x: r.x + sx, z: -r.s + 1.9, age: 0 }); }
  r.puffs = r.puffs.filter((p) => (p.age += dt) < 0.5);
  A.engineSet(r.speed, true);
  updateHud();
}

function finishRun() {
  const r = G.run; r.done = true;
  const onTime = r.timeLeft >= 0, all = r.picked >= r.ride.people, clean = r.crashes === 0;
  r.stars = [all, onTime, clean]; const n = r.stars.filter(Boolean).length;
  r.score = Math.max(0, r.picked * 250 + Math.round(r.fuel) * 2 + Math.max(0, Math.round(r.timeLeft)) * 10 + n * 300 - r.crashes * 60);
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
  const tm = $("hTimer"); $("hTime").textContent = (r.timeLeft < 0 ? "+" : "") + fmt(r.timeLeft);
  tm.className = "chip" + (r.timeLeft < 0 ? " late" : r.timeLeft < 10 ? " warn" : "");
  const p = clamp(r.s / r.L, 0, 1);
  $("trFill").style.width = p * 100 + "%"; $("trCar").style.right = `calc(${p * 100}% * 1)`; $("trFlag").style.right = "50%";
  $("trCar").style.right = p * 100 + "%";
  $("fuelFill").style.transform = `scaleX(${r.fuel / 100})`; $("hFuel").classList.toggle("low", r.fuel < 25);
  const seats = $("hSeats").children; for (let i = 0; i < seats.length; i++) seats[i].classList.toggle("on", r.seats[i] === 1);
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
const KS = (it) => (it.kid ? 1.1 : 1.45);
const grow = (ds) => clamp((130 - ds) / 24, 0.001, 1);
const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

function drawGate(sPos, text, bg, fg, s0) {
  const ds = sPos - s0; if (ds < -12 || ds > 135) return;
  const z = -sPos; R.draw(M.gate, { z, outline: true });
  R.drawTex(M.signQuad, signTexture(text, bg, fg), { x: 0, y: 4.95, z: z + 0.36 });
}

function drawScene(r, camS) {
  const T = TILES.LEN, s = camS;
  const env = envAt(r ? r.dusk : 0);
  const sh = r && r.shake > 0 ? (Math.random() - 0.5) * r.shake * 0.9 : 0;
  const x = r ? r.x : 0, y = r ? r.y : 0;
  const asp = R.width / R.height;
  const vfov = clamp(2 * Math.atan(0.74 * (asp < 1 ? 1 : 0.8)), 1.0, 1.4) ; // radians
  const D = clamp(5.8 / (Math.tan(vfov / 2) * Math.min(asp, 1.2)), 9, 15);
  const camZ = -s + D, carZ = -s;
  const camPos = [x * 0.6 + sh, 2.2 + D * 0.32 + y * 0.25, camZ], target = [x * 0.5, 1.3, carZ - 9];
  const curve = Math.sin(s * 0.011) * 0.0011 + Math.sin(s * 0.0043 + 1.3) * 0.0009, hill = (Math.sin(s * 0.007 + 0.5) + 0.6) * 0.00035;
  R.begin({ pos: camPos, target, fov: vfov, bend: [curve, hill], carZ }, env);
  // far hills
  R.draw(M.hills1, { x: camPos[0] * 0.9, y: -0.5, z: camZ - 190, sx: 1.6, sy: 1.15, sz: 1, tint: [1, 0.96, 1], outline: false });
  R.draw(M.hills2, { x: camPos[0] * 0.9 + 40, y: -0.5, z: camZ - 150, sx: 1.4, sy: 0.9, sz: 1, tint: [1.05, 1.0, 1.0], outline: false });
  // road + fields
  const i0 = Math.floor((s - 20) / T), i1 = Math.floor((s + 140) / T);
  for (let i = i0; i <= i1; i++) R.draw(TILES.tiles[Math.floor(hash(i, 9) * 5)], { z: -i * T, outline: false });
  // scenery
  const P = 9, p0 = Math.floor((s - 14) / P), p1 = Math.floor((s + 128) / P);
  for (let i = p0; i <= p1; i++) {
    for (const side of [-1, 1]) {
      const theme = Math.floor(hash(Math.floor(i / 12), side + 3) * 5), a = hash(i, side * 5 + 1), b = hash(i, side * 7 + 2);
      const ps = i * P + a * P, z = -ps, g = grow(ps - s); if (ps - s < -14) continue;
      const base = { z, s: g };
      if (theme === 0) R.draw(M.cypress, { ...base, x: side * (4.9 + b * 0.3), s: g * (0.9 + a * 0.35) });
      else if (theme === 1) { R.draw(M.olive, { ...base, x: side * (6.5 + b * 13), s: g * (0.9 + a * 0.4), yaw: a * 6 }); if (a > 0.5) R.draw(M.bush, { ...base, x: side * (4.6 + b * 2), s: g }); }
      else if (theme === 2) { if (a > 0.3) R.draw(M.bale, { ...base, x: side * (5.2 + b * 9), s: g, yaw: b * 3 }); if (b > 0.7) R.draw(M.sunflower, { ...base, x: side * (4.5 + a * 2), s: g * 1.2 }); R.draw(M.fence, { z: z - 1, x: side * 4.2, s: g, yaw: Math.PI / 2 }); }
      else if (theme === 3) { if (i % 3 === 0) R.draw(M.house, { ...base, x: side * (10 + b * 8), s: g, yaw: side * -0.15 }); R.draw(M.cypress, { ...base, x: side * 4.9, s: g * 0.9, z: z - 4 }); }
      else { R.draw(M.fence, { z: z - 2, x: side * 4.3, s: g, yaw: Math.PI / 2 }); R.draw(M.bush, { ...base, x: side * (6 + b * 6), s: g * (0.8 + a * 0.6) }); if (a > 0.7) R.draw(M.rockS, { ...base, x: side * (5 + b * 4), s: g }); }
      if (i % 4 === 0 && side < 0) R.draw(M.pole, { z: -(i * P), x: -4.1, s: g });
    }
  }
  // gates
  if (r) {
    drawGate(24, "גבעת חביבה — יוצאים!", "#fff3d4", "#1b1214", s);
    drawGate(r.half, r.ride.dest, "#2a8a86", "#fff3d4", s);
    drawGate(r.L, "הגעתם הביתה — גבעת חביבה", "#fff3d4", "#d8452e", s);
    R.draw(M.tower, { x: -9, z: -24, s: grow(24 - s) });
    R.draw(M.tower, { x: 9, z: -r.L, s: grow(r.L - s), yaw: 0 });
    if (r.L - s < 135) R.draw(M.checker, { z: -r.L + 0.8, outline: false });
    // items
    for (const it of r.items) {
      const ds = it.s - s; if (ds < -8 || ds > 128 || (it.done && it.t !== "person")) continue;
      const g = grow(ds), x0 = laneX(it.lane), z = -it.s;
      switch (it.t) {
        case "person": {
          if (it.done) { if (it.landed) break; const k = clamp(it.pt, 0, 1), cz = -r.s + 1.4;
            R.draw(M.people[it.v], { x: lerp(x0, r.x, k), y: lerp(0, 1.4, k) + Math.sin(k * 3.14) * 1.2 + r.y, z: lerp(z, cz, k), s: lerp(KS(it), 0.4, k), outlineFar: 25 }); break; }
          const sx = x0 > 0.5 ? 3.9 : x0 < -0.5 ? -3.9 : 3.9; const wave = Math.sin(G.t * 9 + it.v);
          R.draw(M.ring, { x: x0, z, s: g * 1.2 * (1 + 0.08 * Math.sin(G.t * 5)), outline: false });
          R.draw(M.people[it.v], { x: x0, z, s: g * (KS(it)), y: Math.abs(Math.sin(G.t * 4 + it.v)) * 0.12, outlineFar: 90 });
          R.draw(M.arm[it.v], { x: x0 + 0.34 * (KS(it)), y: 1.0 * g * (KS(it)), z, s: g * (KS(it)), roll: 2.6 + wave * 0.5, outlineFar: 90 });
          R.draw(M.stopSign, { x: sx, z: z - 0.4, s: g * 1.3 });
          R.draw(M.arrow, { x: x0, y: 3.3 * g + 0.2 + Math.sin(G.t * 5) * 0.25, z, s: g * 1.0, yaw: G.t * 2, outlineFar: 90 });
          break; }
        case "can": R.draw(M.can, { x: x0, y: 0.35 + Math.sin(G.t * 4) * 0.12, z, s: g * 1.5, yaw: G.t * 2.2, outlineFar: 90 }); R.draw(M.glow, { x: x0, z, s: g * (1 + 0.1 * Math.sin(G.t * 6)), outline: false, alpha: 0.9 }); break;
        case "pothole": R.draw(M.pothole, { x: x0, z, s: g, outline: false }); break;
        case "cones": for (const [dx, dz] of [[-0.45, 0], [0.45, 0], [0, -0.55]]) R.draw(M.cone, { x: x0 + dx + (it.fly ? it.flyDir * it.fly * 7 : 0), y: it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 2 : 0, z: z + dz, s: g * 1.2, roll: it.fly * 9 * (it.flyDir || 1), outlineFar: 90 }); break;
        case "barrier": R.draw(M.barrier, { x: x0 + (it.fly ? it.flyDir * it.fly * 6 : 0), y: it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 1.5 : 0, z, s: g * 1.1, roll: it.fly * 5 * (it.flyDir || 1), outlineFar: 90 }); break;
        case "sheep": { const w = Math.sin(G.t * 3 + it.ph), off = it.fly ? it.flyDir * it.fly * 8 : w * 0.3;
          for (const [dx, dz, sc] of [[-0.45, 0.2, 1], [0.5, -0.2, 0.9], [0, -0.9, 0.95]]) R.draw(M.sheep, { x: x0 + dx * 0.9 + off, y: Math.abs(Math.sin(G.t * 6 + dx * 9 + it.ph)) * 0.12 + (it.fly ? Math.sin(Math.min(1, it.fly * 2) * 3.14) * 1.5 : 0), z: z + dz, s: g * sc * 1.25, yaw: Math.PI * (w > 0 ? 0.5 : -0.5) + (it.fly ? it.fly * 4 : 0) * 0, outlineFar: 90 });
          break; }
        case "tractor": R.draw(M.tractor, { x: x0 + (it.fly ? it.flyDir * it.fly * 1.5 : 0), y: Math.sin(G.t * 28) * 0.02, z, s: g * 0.85, outlineFar: 90 }); R.draw(M.blob, { x: x0, z, sx: 1.4 * g, sz: 2.6 * g, outline: false, alpha: 0.28, tint: [1, 1, 1] }); break;
      }
    }
    // dust puffs
    for (const p of r.puffs) { const k = p.age / 0.5; R.draw(M.puff, { x: p.x, y: 0.3 + k * 0.5, z: p.z, s: (0.12 + k * 0.3) * (1 - k * 0.5), alpha: 0.5 * (1 - k), outline: false }); }
    // car
    const car = M.carFor(r.ch.carIdx), dxl = laneX(r.lane) - r.x, blink = r.inv > 0 && Math.floor(G.t * 14) % 2 === 0;
    const cy = r.y + Math.sin(r.bob) * 0.025;
    R.draw(M.blob, { x: r.x, z: carZ + 0.2, sx: 1.2, sz: 2.2, outline: false, alpha: 0.3 * (1 - clamp(r.y / 3, 0, 0.6)) });
    R.draw(car, { x: r.x, y: cy, z: carZ, yaw: -dxl * 0.12, roll: dxl * 0.035, flash: blink ? 0.7 : 0, hull: 0.06 });
    for (let i = 0; i < SEATS; i++) if (r.seats[i] === 1) {
      const pop = r.seatPop && r.seatPop[i] !== undefined ? clamp(r.seatPop[i] / 0.25, 0, 1) : 1, sc = pop < 1 ? 0.5 + pop * 0.9 : 1 + Math.sin(G.t * 6 + i) * 0.03;
      R.draw(M.heads[i % 4], { x: r.x + (-0.6 + i * 0.4) * Math.cos(-dxl * 0.12), y: cy + 1.42, z: carZ + 1.12, s: sc, yaw: -dxl * 0.12, outlineFar: 40 });
    }
  }
}

// ---------------------------------------------------------------- loop
let last = 0, fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dtRaw = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  if (!R) return;
  G.t += dtRaw;
  const ts = G.timeScale || 1;
  if (G.mode === "run") {
    for (let k = 0; k < ts; k++) update(dtRaw);
    drawScene(G.run, G.run.s);
  } else {
    if (G.mode !== "pause") G.idleS += dtRaw * 11;
    A.engineSet(0, false);
    drawScene(G.mode === "pause" || G.mode === "result" ? G.run : null, G.mode === "pause" || G.mode === "result" ? G.run.s : G.idleS);
    if (!G.run || G.mode === "menu" || G.mode === "tut") { /* idle: no car, a calm drive-by */ }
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
  if (m !== "run") A.engineSet(0, false);
}
function updateMuteBtn() { $("bMute").textContent = A.isMuted() ? "✕" : "♪"; $("bMute").style.opacity = A.isMuted() ? 0.6 : 1; }
function stars(n) { return "★".repeat(n) + "☆".repeat(3 - n); }
function renderMenu() {
  const ch = G.chains[G.ci]; if (!ch) return;
  $("dayName").innerHTML = `${dayLabel(ch.date)}<small>הרכב: ${ch.car}</small>`;
  $("dOld").disabled = G.ci <= 0; $("dNew").disabled = G.ci >= G.chains.length - 1;
  const done = store.get("prog." + ch.key, 0), ol = $("rides"); ol.innerHTML = "";
  let nextIdx = Math.min(done, ch.rides.length - 1);
  ch.rides.forEach((rd, i) => {
    const best = store.get(`best.${ch.key}.${i}`, null), li = document.createElement("li");
    li.className = i > done ? "lock" : i === nextIdx ? "next" : "";
    li.innerHTML = `<span class="n">${i > done ? "🔒" : i + 1}</span><span class="t">${rd.dest}<small>${Math.round(rd.km)} ק״מ · ${rd.people} ${rd.people === 1 ? "נוסע/ת" : "נוסעים/ות"}</small></span><span class="st">${i > done ? "" : stars(best ? best.stars : 0)}</span>`;
    if (i <= done) li.onclick = () => { A.unlock(); A.sfx.click(); begin(i); };
    ol.appendChild(li);
  });
  G.nextIdx = nextIdx;
  const sel = ol.querySelector(".next"); if (sel) sel.scrollIntoView({ block: "nearest" });
}
function begin(ri) { if (!G.seenTut) { showTutorial(() => startRun(G.ci, ri)); } else startRun(G.ci, ri); }

const TUT = [
  { t: "החליקו ימינה ושמאלה כדי להחליף נתיב", svg: '<rect x="150" y="40" width="60" height="90" rx="14" fill="#e0533a" stroke="#1b1214" stroke-width="5"/><path d="M130 85 H40 M62 62 L40 85 L62 108" stroke="#1b1214" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M230 85 H320 M298 62 L320 85 L298 108" stroke="#1b1214" stroke-width="9" fill="none" stroke-linecap="round"/>', sub: "במחשב: מקשי החצים. אפשר גם ללחוץ על צד המסך" },
  { t: "עוברים דרך הטרמפיסטים בצד הדרך כדי לאסוף אותם", svg: '<circle cx="250" cy="70" r="46" fill="none" stroke="#f6c026" stroke-width="9"/><circle cx="250" cy="52" r="15" fill="#e8b48a" stroke="#1b1214" stroke-width="5"/><rect x="233" y="68" width="34" height="46" rx="12" fill="#2f8f9d" stroke="#1b1214" stroke-width="5"/><rect x="60" y="50" width="70" height="80" rx="14" fill="#e0533a" stroke="#1b1214" stroke-width="5"/><path d="M140 90 H200" stroke="#1b1214" stroke-width="8" stroke-dasharray="2 14" stroke-linecap="round"/>', sub: "יש מקום ל-4 נוסעים/ות. הם יורדים ביעד" },
  { t: "מתחמקים ממכשולים. החלקה למעלה = קפיצה. חוזרים לפני שנגמר הזמן!", svg: '<path d="M30 130 Q110 20 190 130" stroke="#1b1214" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="1 15"/><rect x="85" y="35" width="50" height="40" rx="10" fill="#e0533a" stroke="#1b1214" stroke-width="5"/><path d="M215 125 L235 70 L255 125 Z" fill="#f08a24" stroke="#1b1214" stroke-width="5"/><circle cx="310" cy="85" r="34" fill="#d8452e" stroke="#1b1214" stroke-width="5"/><text x="310" y="104" font-size="54" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">!</text>', sub: "קונוסים וכורים אפשר לקפוץ. טרקטורים וכבשים רק לעקוף" },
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
  const lateTxt = r.timeLeft >= 0 ? `חזרתם בזמן · נשארו <span dir="ltr">${fmt(r.timeLeft)}</span>` : `איחרתם ב-<span dir="ltr">${fmt(r.timeLeft)}</span>`;
  const nextRide = hasNext ? ch.rides[r.ri + 1] : null;
  const note = nextRide ? `הרכב ${ch.car} מחכה לנסיעה הבאה: ${nextRide.dest} ב-${hhmm(nextRide.start)}` : `זו הייתה הנסיעה האחרונה של ${ch.car} ביום הזה`;
  $("resPanel").innerHTML = `<h2>${n === 3 ? "מושלם!" : n === 0 ? "הגעתם, בקושי" : "הגעתם הביתה!"}</h2>
    <div class="score" style="font-size:40px;color:#c98a00;-webkit-text-stroke:1.5px #1b1214">${stars(n)}</div>
    <div class="crit ${r.stars[0] ? "ok" : ""}"><span class="s">★</span>אספתם ${r.picked} מתוך ${r.ride.people} נוסעים/ות</div>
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
addEventListener("pointerdown", (e) => { A.unlock(); if (G.mode !== "run" || e.target.closest("button")) return; touch = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; });
addEventListener("pointermove", (e) => {
  if (!touch || G.mode !== "run") return; const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 0.8) { setLane(dx > 0 ? 1 : -1); touch.x = e.clientX; touch.y = e.clientY; touch.moved = true; }
  else if (dy < -34 && -dy > Math.abs(dx)) { hop(); touch.y = e.clientY; touch.moved = true; }
});
addEventListener("pointerup", (e) => {
  if (!touch) return; const t = touch; touch = null;
  if (G.mode === "run" && !t.moved && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12 && performance.now() - t.t < 350) setLane(e.clientX < innerWidth / 2 ? -1 : 1);
});
addEventListener("pointercancel", () => { touch = null; });
addEventListener("keydown", (e) => {
  A.unlock();
  const k = e.key;
  if (G.mode === "run") {
    if (k === "ArrowLeft" || k === "a") setLane(-1); else if (k === "ArrowRight" || k === "d") setLane(1);
    else if (k === "ArrowUp" || k === " " || k === "w") { e.preventDefault(); hop(); }
    else if (k === "p" || k === "Escape") pause(true);
  } else if (G.mode === "pause" && (k === "p" || k === "Escape")) pause(false);
  else if (G.mode === "menu" && (k === "Enter")) begin(G.nextIdx);
});
function pause(on) { if (on && G.mode === "run") { setMode("pause"); $("hud").classList.remove("hidden"); A.engineSet(0, false); } else if (!on && G.mode === "pause") { setMode("run"); } }
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });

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
  updateMuteBtn();
  requestAnimationFrame(frame);
}
window.__runner = {
  G, get mode() { return G.mode; }, get run() { return G.run; }, get ready() { return !!R && G.chains.length > 0; },
  start: (ci = G.ci, ri = 0, tut = false) => { G.ci = ci; if (!tut) G.seenTut = true; startRun(ci, ri); },
  swipe: (d) => setLane(d), hop, set auto(v) { G.auto = v; }, set speed(v) { G.timeScale = v; },
  skipTutorial: () => { G.seenTut = true; store.set("tutorial", true); },
  snap: () => { const r = G.run; return r && { s: Math.round(r.s), L: r.L, phase: r.phase, picked: r.picked, people: r.ride.people, crashes: r.crashes, timeLeft: +r.timeLeft.toFixed(1), fuel: Math.round(r.fuel), seats: r.seats.join("") }; },
  calls: () => R.calls, resize,
};
boot();
