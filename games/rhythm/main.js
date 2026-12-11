// "סידור על הכביש" — a rhythm game on a bus destination sign. Every note is a real ride of a real day:
// a departure (solid), a return home (hollow), a merged ride with several riders (gold, a bell).
// The player stands at the gate (owner 2026-12-12, "what is the meaning of it being real rides"): the day's siddur
// turns into the notes, a hit sends that car out on time, a miss makes it late, the result lists who was late.
import { createLed, text, textWidth, rect, digits, star, button, AMBER, DIM, FAINT, HOT, RED, GREEN } from "./led.js";
import { buildChart, fakeDay, DIFFICULTY } from "./chart.js";
import { createAudio, analyzeSong } from "./audio.js";
import { specialDays } from "./days.js";

const W = 96, H = 200;
const led = createLed(document.getElementById("sign"), W, H, 2);
const { ctx } = led;
const params = new URLSearchParams(location.search);
const AUTO = params.has("auto");

const WEEKDAY = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const DIFF_LABEL = { easy: "קל", normal: "רגיל", hard: "קשה" };
const KEYS = { 4: ["d", "f", "j", "k"], 5: ["d", "f", " ", "j", "k"], 6: ["s", "d", "f", "j", "k", "l"] };
const JUDGE = [{ win: 0.05, name: "perfect", label: "מושלם", pts: 300 }, { win: 0.095, name: "good", label: "טוב", pts: 150 }, { win: 0.145, name: "ok", label: "בסדר", pts: 50 }];
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("rhythm." + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem("rhythm." + k, JSON.stringify(v)); },
};

let data = { cars: [], days: [] };
let audio = null;
let screen = "title";
let difficulty = store.get("difficulty", "normal");
let offsetMs = store.get("offset", 0);
let menuScroll = 0, menuItems = [];
let game = null, result = null, busy = null, special = [];
const t0 = performance.now();
const now = () => (performance.now() - t0) / 1000;

const pad2 = (n) => String(n).padStart(2, "0");
const clock = (min) => `${pad2(Math.floor(min / 60) % 24)}:${pad2(Math.floor(min % 60))}`;
const dayLabel = (date) => { const d = new Date(date + "T12:00:00Z"); return `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}`; };
const dayParts = (date) => { const d = new Date(date + "T12:00:00Z"); return [WEEKDAY[d.getUTCDay()], `${d.getUTCDate()}.${d.getUTCMonth() + 1}`]; };
const placeName = (r) => (!r.to ? null : r.to === "גבעת חביבה" ? "הגבעה" : r.to);
const isOut = (n) => n.kind === "dep" || n.kind === "gold";
const carName = (id) => data.cars.find((c) => c.id === id)?.name ?? "רכב";

fetch("../data/rhythm.json").then((r) => r.json()).then((d) => { data = d; data.days.reverse(); special = specialDays(data.days, carName); }).catch(() => { data = { cars: [], days: [] }; });

// ---------- input
function ensureAudio() { if (!audio) audio = createAudio(); audio.resume(); return audio; }
const canvasEl = document.getElementById("sign");
const pointers = new Map();
canvasEl.addEventListener("pointerdown", (e) => {
  e.preventDefault(); ensureAudio();
  canvasEl.setPointerCapture?.(e.pointerId);
  const p = led.toCell(e.clientX, e.clientY);
  pointers.set(e.pointerId, { start: p, last: p, lane: null, moved: 0 });
  if (screen === "play") { const lane = laneAt(p); if (lane != null && p.y > 40) { pointers.get(e.pointerId).lane = lane; press(lane); } else if (p.y < 32) togglePause(); }
});
canvasEl.addEventListener("pointermove", (e) => {
  const q = pointers.get(e.pointerId); if (!q) return;
  const p = led.toCell(e.clientX, e.clientY);
  if (screen === "menu") { menuScroll = Math.max(0, Math.min(maxScroll(), menuScroll - (p.y - q.last.y))); }
  q.moved += Math.abs(p.y - q.last.y) + Math.abs(p.x - q.last.x); q.last = p;
});
const up = (e) => {
  const q = pointers.get(e.pointerId); if (!q) return;
  pointers.delete(e.pointerId);
  if (screen === "play") { if (q.lane != null) release(q.lane); return; }
  if (q.moved < 4) tap(q.last);
};
canvasEl.addEventListener("pointerup", up);
canvasEl.addEventListener("pointercancel", up);
addEventListener("wheel", (e) => { if (screen === "menu") menuScroll = Math.max(0, Math.min(maxScroll(), menuScroll + e.deltaY / 8)); }, { passive: true });
const keysDown = new Set();
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  ensureAudio();
  const k = e.key.toLowerCase();
  if (screen === "play") {
    if (k === "escape" || k === "p") return togglePause();
    const lane = KEYS[game.chart.lanes].indexOf(k);
    if (lane >= 0) { e.preventDefault(); keysDown.add(lane); press(lane); }
    return;
  }
  if (screen === "title" && (k === "enter" || k === " ")) return goMenu();
  if (screen === "result" && (k === "enter" || k === " ")) return goMenu();
  if (screen === "menu") {
    if (k === "arrowdown") menuScroll = Math.min(maxScroll(), menuScroll + 14);
    if (k === "arrowup") menuScroll = Math.max(0, menuScroll - 14);
    if (k === "enter" && menuItems[0]) menuItems.find((i) => i.kind === "day")?.act();
  }
});
addEventListener("keyup", (e) => {
  if (screen !== "play") return;
  const lane = KEYS[game.chart.lanes].indexOf(e.key.toLowerCase());
  if (lane >= 0 && keysDown.delete(lane)) release(lane);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "play" && !game.paused) togglePause(); });

function tap(p) {
  if (screen === "title") return goMenu();
  if (screen === "menu") { for (const it of menuItems) if (p.y >= it.y && p.y < it.y + it.h && (!it.x0 || (p.x >= it.x0 && p.x < it.x1))) { audio?.ui("select"); return it.act(); } return; }
  if (screen === "pause") { if (p.y > 92 && p.y < 112) return togglePause(); if (p.y > 118 && p.y < 138) return quit(); return; }
  if (screen === "result") { if (p.y > H - 40 && p.y < H - 12) return p.x > W / 2 ? play(result.day, result.song) : goMenu(); }
}

// ---------- screens
function goMenu() { screen = "menu"; audio?.stop(); game = null; }
const maxScroll = () => Math.max(0, (menuItems.at(-1)?.y ?? 0) + menuScroll + 16 - H);

const fileInput = document.getElementById("song");
fileInput.addEventListener("change", async () => {
  const f = fileInput.files[0]; fileInput.value = "";
  if (!f) return;
  busy = "מנתח את השיר…";
  try {
    const a = ensureAudio();
    const song = await analyzeSong(a.ctx, await f.arrayBuffer());
    song.name = f.name.replace(/\.[^.]+$/, "");
    const pool = data.days.length ? data.days : [fakeDay(Date.now() % 1e6, data.cars)];
    busy = null;
    play(pool[Math.floor(Math.random() * pool.length)], song);
  } catch { busy = "את הקובץ הזה לא הצלחתי לנגן"; setTimeout(() => (busy = null), 2500); }
});

function play(day, song = null) {
  const a = ensureAudio();
  const seed = [...day.date].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const bpm = song ? song.bpm : 108 + (seed % 5) * 4;
  const chart = buildChart(day, data.cars, { difficulty, bpm, ...(song ? { beats: song.beats, songLength: Math.min(song.duration - 1, 240) } : {}) });
  game = {
    day, song, chart, notes: chart.notes.map((n) => ({ ...n, judged: null, holding: false, ticks: 0 })),
    score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, good: 0, ok: 0, miss: 0 },
    flash: null, sign: null, lanesLit: new Array(chart.lanes).fill(-9), holds: new Map(), paused: false, startedAt: now(),
    people: 0, rides: new Set(),
  };
  a.start(chart, { seed, file: song?.buffer ?? null, offsetMs });
  screen = "play";
}
function togglePause() {
  if (screen === "play") { screen = "pause"; game.paused = true; audio.pause(); }
  else if (screen === "pause") { screen = "play"; game.paused = false; audio.unpause(); }
}
function quit() { audio.unpause(); goMenu(); }

// ---------- judging
const songNow = () => audio.songTime();
const mult = () => Math.min(4, 1 + Math.floor(game.combo / 12));
function judgeHit(n, j) {
  n.judged = j.name; game.counts[j.name]++;
  game.combo++; game.maxCombo = Math.max(game.maxCombo, game.combo);
  game.score += j.pts * mult() * (n.kind === "gold" ? 2 : 1);
  game.flash = { label: isOut(n) ? "יצאה בזמן!" : j.label, at: now(), color: isOut(n) || j.name === "perfect" ? HOT : AMBER };
  audio.hit(n.lane, game.chart.lanes, n.kind, j.name);
  if (n.ride && !game.rides.has(n.ride)) { game.rides.add(n.ride); game.people += n.ride.people || 1; }
  if (n.kind === "dep" || n.kind === "gold") game.sign = { text: `${carName(n.ride.car)} ← ${placeName(n.ride) || "יצאה"}`, parts: [carName(n.ride.car), placeName(n.ride) || "יצאה"], at: now() };
  if (n.kind === "gold") game.sign = { text: `${carName(n.ride.car)} · ${n.ride.people} נוסעים`, at: now(), gold: true };
  if (n.kind === "ret") game.sign = { text: `${carName(n.ride.car)} חזרה`, at: now() };
  if (n.hold) { n.holding = true; game.holds.set(n.lane, n); }
}
function press(lane) {
  if (!game || game.paused) return;
  game.lanesLit[lane] = now();
  const t = songNow();
  let best = null;
  for (const n of game.notes) {
    if (n.lane !== lane || n.judged) continue;
    const d = Math.abs(n.t - t);
    if (d <= JUDGE[2].win && (!best || d < Math.abs(best.t - t))) best = n;
    if (n.t > t + 0.3) break;
  }
  if (!best) return;
  const d = Math.abs(best.t - t);
  judgeHit(best, JUDGE.find((j) => d <= j.win));
}
function release(lane) {
  const n = game?.holds.get(lane);
  if (!n) return;
  game.holds.delete(lane);
  if (songNow() < n.t + n.hold - 0.12) { n.holding = false; n.broken = true; }
}
function missNote(n) {
  n.judged = "miss"; game.counts.miss++; game.combo = 0;
  game.flash = { label: isOut(n) ? "איחרה!" : "פספוס", at: now(), color: RED };
  if (isOut(n)) game.sign = { text: `${carName(n.ride.car)} איחרה`, at: now(), late: true };
  audio.miss();
}
function update() {
  const t = songNow();
  for (const n of game.notes) {
    if (n.t > t + 0.2) break;
    if (AUTO && !n.judged && t >= n.t) { game.lanesLit[n.lane] = now(); judgeHit(n, JUDGE[0]); continue; }
    if (!n.judged && t > n.t + JUDGE[2].win) missNote(n);
    if (n.holding) {
      const beats = Math.floor((Math.min(t, n.t + n.hold) - n.t) / game.chart.beat);
      while (n.ticks < beats) { n.ticks++; game.score += 40 * mult(); audio.holdTick(n.lane, game.chart.lanes); }
      if (t >= n.t + n.hold) { n.holding = false; game.holds.delete(n.lane); n.done = true; }
      else if (AUTO) game.lanesLit[n.lane] = now();
    }
  }
  if (t > game.chart.songLen + 0.5 || (game.song && !audio.playing)) finish();
}
function finish() {
  const g = game, total = g.notes.length;
  const acc = (g.counts.perfect + g.counts.good * 0.6 + g.counts.ok * 0.25) / Math.max(1, total);
  const stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : acc >= 0.4 ? 1 : 0;
  const key = `best.${g.song ? "song" : g.day.date}.${difficulty}`;
  const prev = store.get(key, null);
  const record = !prev || g.score > prev.score;
  if (record && !g.day.fake && !g.song) store.set(key, { score: g.score, stars });
  const real = g.day.rides;
  result = {
    day: g.day, song: g.song, score: g.score, stars, acc, counts: g.counts, maxCombo: g.maxCombo, record: record && !g.song,
    rides: real.length, people: real.reduce((n, r) => n + (r.people || 1), 0), merged: real.filter((r) => r.merged).length,
    cars: new Set(real.map((r) => r.car)).size, at: now(),
    out: g.notes.filter(isOut).length, late: g.notes.filter((n) => isOut(n) && (!n.judged || n.judged === "miss")).map((n) => n.ride),
  };
  audio.stop(); audio.fanfare(stars);
  screen = "result"; game = null;
}

// ---------- drawing
const HORIZON = 36, HIT = H - 30;
const laneGeom = (lanes) => { const w = Math.floor((W - 6) / lanes); const x0 = Math.round((W - w * lanes) / 2); return { w, x0 }; };
function laneAt(p) { if (!game) return null; const { w, x0 } = laneGeom(game.chart.lanes); const l = Math.floor((p.x - x0) / w); return Math.max(0, Math.min(game.chart.lanes - 1, l)); }
// perspective: z = 0 at the hit line, 1 at the horizon
const S1 = 1 / 4;
const persp = (z) => { const s = 1 / (1 + 3 * Math.max(0, z)); return { s, y: HORIZON + (HIT - HORIZON) * ((s - S1) / (1 - S1)) }; };
const projX = (x, s) => W / 2 + (x - W / 2) * (0.22 + 0.78 * ((s - S1) / (1 - S1)));

function drawRoad(t) {
  const lanes = game.chart.lanes, { w, x0 } = laneGeom(lanes);
  // hills on the horizon
  for (let x = 0; x < W; x++) { const h = 3 + Math.round(2 * Math.sin(x * 0.19) + 1.5 * Math.sin(x * 0.07 + 2)); rect(ctx, x, HORIZON - h, 1, h, FAINT); }
  // lane dividers, dashes moving toward the player
  const beatPhase = (t / game.chart.beat) % 1;
  for (let l = 0; l <= lanes; l++) {
    const x = x0 + l * w;
    for (let k = 0; k < 14; k++) {
      const z = (k + 1 - beatPhase) / 14;
      if (z < 0) continue;
      const a = persp(z), b = persp(z - 0.5 / 14);
      if (l === 0 || l === lanes) { for (let y = Math.round(a.y); y < b.y; y++) rect(ctx, projX(x, a.s), y, 1, 1, DIM); }
      else if (k % 2 === 0) for (let y = Math.round(a.y); y < b.y; y++) rect(ctx, projX(x, a.s), y, 1, 1, FAINT);
    }
  }
  // the stop line, pulsing on the beat
  const pulse = beatPhase < 0.15;
  rect(ctx, x0, HIT, w * lanes, 1, pulse ? AMBER : DIM);
  for (let l = 0; l < lanes; l++) {
    const lit = now() - game.lanesLit[l] < 0.12 || game.holds.has(l);
    const lx = x0 + l * w;
    rect(ctx, lx + 1, HIT + 3, w - 2, 7, lit ? AMBER : FAINT);
    if (lit) rect(ctx, lx + 1, HIT - 4, w - 2, 2, HOT);
  }
}
function drawNotes(t) {
  const lanes = game.chart.lanes, { w, x0 } = laneGeom(lanes), look = game.chart.look;
  for (let i = game.notes.length - 1; i >= 0; i--) {
    const n = game.notes[i];
    const z = (n.t - t) / look;
    if (z > 1.02) continue;
    if (n.judged && !n.holding && !(n.hold && !n.broken && !n.done && n.judged !== "miss")) {
      // a short burst where it was hit
      if (n.judged !== "miss" && t - n.t < 0.18 && t - n.t > -0.1) { const lx = x0 + n.lane * w; rect(ctx, lx, HIT - 3, w, 5, HOT); }
      continue;
    }
    const lx = x0 + n.lane * w;
    // the hold's tail
    if (n.hold) {
      const zEnd = (n.t + n.hold - t) / look, zs = Math.max(0, z);
      if (zEnd > 0) {
        const a = persp(Math.min(1, zEnd)), b = persp(zs);
        for (let y = Math.round(a.y); y <= b.y; y++) {
          const s = S1 + ((y - HORIZON) / (HIT - HORIZON)) * (1 - S1);
          const cx = projX(lx + w / 2, s);
          rect(ctx, cx - 1, y, 2, 1, n.broken ? FAINT : n.holding ? AMBER : DIM);
        }
      }
      if (n.holding) continue;
    }
    if (z < -0.2) continue;
    const { s, y } = persp(z);
    const left = projX(lx + 1, s), right = projX(lx + w - 1, s);
    const h = Math.max(2, Math.round(6 * s + 0.4));
    const col = n.kind === "gold" ? HOT : n.kind === "fill" ? DIM : AMBER;
    if (n.kind === "ret") { rect(ctx, left, y - h, right - left, 1, col); rect(ctx, left, y - 1, right - left, 1, col); rect(ctx, left, y - h, 1, h, col); rect(ctx, right - 1, y - h, 1, h, col); if (h < 4) rect(ctx, (left + right) / 2 - 1, y - h, 2, h, "#000"); }
    else rect(ctx, left, y - h, right - left, h, col);
    if (n.kind === "gold" && Math.floor(t * 8) % 2 === 0) rect(ctx, (left + right) / 2, y - h - 2, 1, 1, HOT);
  }
}
function drawTopSign(t) {
  rect(ctx, 0, 0, W, 31, "#000");
  rect(ctx, 0, 30, W, 1, FAINT);
  const min = game.chart.clockAt(t);
  digits(ctx, clock(min), 3, 2, { k: 2, color: HOT });
  digits(ctx, String(game.score), W - 3, 3, { color: AMBER, align: "right" });
  // route board: the last departure, scrolling if long
  const s = game.sign;
  if (s && now() - s.at < 2.4) {
    const tw = textWidth(ctx, s.text, 8);
    const col = s.late ? RED : s.gold ? HOT : AMBER;
    if (s.parts) {
      // "car ← place" with a drawn arrow (a font arrow is a few dots wide)
      const a = textWidth(ctx, s.parts[0], 8), b = textWidth(ctx, s.parts[1], 8), gap = 13;
      if (a + b + gap <= W - 4) {
        const right = W / 2 + (a + b + gap) / 2;
        text(ctx, s.parts[0], right, 24, { size: 8, color: AMBER });
        const ax = right - a - gap + 2;
        rect(ctx, ax, 20, 9, 1, DIM); rect(ctx, ax + 1, 19, 1, 3, DIM); rect(ctx, ax + 2, 18, 1, 5, DIM); rect(ctx, ax + 3, 17, 1, 7, DIM);
        text(ctx, s.parts[1], right - a - gap, 24, { size: 8, color: HOT });
      } else { const off = ((now() - s.at) * 28) % (tw + W); text(ctx, s.text, W + tw - off, 24, { size: 8, color: col }); }
    } else if (tw <= W - 4) text(ctx, s.text, W / 2, 24, { size: 8, align: "center", color: col });
    else { const off = ((now() - s.at) * 28) % (tw + W); text(ctx, s.text, W + tw - off, 24, { size: 8, color: col }); }
  } else {
    const label = game.song ? `שיר: ${game.song.name}` : game.day.fake ? "יום מומצא" : `${dayLabel(game.day.date)} · ${DIFF_LABEL[difficulty]}`;
    text(ctx, label, W / 2, 24, { size: 7, align: "center", color: DIM });
  }
}
function drawHud(t) {
  if (game.combo >= 5) digits(ctx, game.combo, W / 2, HORIZON + 8, { k: 2, align: "center", color: DIM });
  if (mult() > 1) digits(ctx, `×${mult()}`, W - 3, HORIZON + 4, { color: AMBER, align: "right" });
  const f = game.flash;
  if (f && now() - f.at < 0.45) text(ctx, f.label, W / 2, HIT - 14 - Math.round((now() - f.at) * 10), { size: 8, align: "center", color: f.color });
  // song progress along the bottom
  const p = Math.min(1, Math.max(0, t / game.chart.songLen));
  rect(ctx, 0, H - 2, W, 1, FAINT); rect(ctx, 0, H - 2, W * p, 1, DIM);
  if (t < game.chart.intro) drawIntro(t / game.chart.beat);
}
// the car whose ride comes next in each lane, named at the gate
function drawLaneNames(t) {
  const { lanes } = game.chart, { w, x0 } = laneGeom(lanes);
  for (let l = 0; l < lanes; l++) {
    const n = game.notes.find((m) => m.lane === l && m.ride && !m.judged && m.t > t - 0.15);
    if (!n || n.t - t > game.chart.look * 2) continue;
    const name = carName(n.ride.car), near = n.t - t < game.chart.look;
    let size = 7; while (size > 4.5 && textWidth(ctx, name, size) > w - 1) size -= 0.5;
    text(ctx, name, x0 + l * w + w / 2, HIT + 20, { size, align: "center", color: near ? HOT : DIM });
  }
}
// the intro bars: the day's siddur, row by row; then every row flies to its car's lane and becomes a note
const ROWS = 7;
function drawIntro(b) {
  const { lanes, notes } = game.chart, { w, x0 } = laneGeom(lanes);
  const outs = notes.filter(isOut).slice(0, ROWS), FLY = 8.5;
  if (b < FLY + 3) {
    if (b < FLY) { rect(ctx, 0, 33, W, HIT - 36, "#000"); text(ctx, game.day.fake ? "סידור מומצא" : `הסידור, יום ${dayLabel(game.day.date)}`, W / 2, 45, { size: 8, align: "center", color: HOT }); }
    outs.forEach((n, i) => {
      if (b < 0.5 + i * 0.5) return;
      const y = 60 + i * 12, k = Math.max(0, Math.min(1, (b - FLY - i * 0.25) / 1.2));
      if (k >= 1) return;
      if (k === 0) {
        digits(ctx, clock(n.min), W - 3, y - 6, { color: AMBER, align: "right" });
        const name = carName(n.ride.car), cw = text(ctx, name, W - 25, y, { size: 8, color: n.kind === "gold" ? HOT : AMBER });
        const to = placeName(n.ride), room = W - 25 - cw - 5;
        if (to) { let size = 8; while (size > 5.5 && textWidth(ctx, to, size) > room) size -= 0.5; text(ctx, to, W - 25 - cw - 3, y, { size, color: DIM }); }
      } else {
        const e = k * k, far = persp(0.95), tx = projX(x0 + n.lane * w + w / 2, far.s), cx = W / 2 + (tx - W / 2) * e, cy = y - 3 + (far.y - y + 3) * e, bw = (W - 8) * (1 - k) ** 1.5 + 4;
        rect(ctx, cx - bw / 2, cy - 2, bw, Math.max(1, 5 * (1 - k)), n.kind === "gold" ? HOT : AMBER);
      }
    });
    const more = notes.filter(isOut).length - outs.length;
    if (b > 4.5 && b < FLY && more > 0) text(ctx, `ועוד ${more} נסיעות`, W / 2, 60 + ROWS * 12 + 4, { size: 7, align: "center", color: DIM });
  }
  const left = Math.ceil(16 - b);
  if (b >= FLY + 2.8) { text(ctx, "הקישו כשהרכב", W / 2, 130, { size: 8, align: "center" }); text(ctx, "מגיע לשער", W / 2, 141, { size: 8, align: "center" }); }
  if (left <= 4) digits(ctx, Math.max(1, left), W / 2, 88, { k: 4, align: "center", color: HOT });
}

function drawTitle() {
  const t = now();
  // route number box
  rect(ctx, 6, 14, 26, 22, AMBER); rect(ctx, 8, 16, 22, 18, "#000");
  text(ctx, "07", 19, 31, { size: 13, align: "center", color: AMBER });
  text(ctx, "נבו", W - 6, 24, { size: 9 });
  text(ctx, "←", W - 6, 34, { size: 7, color: DIM });
  // marquee
  const title = "סידור על הכביש ✦ סידור על הכביש ✦ ";
  const tw = textWidth(ctx, title, 15);
  const off = (t * 26) % tw;
  for (let k = -1; k <= 1; k++) text(ctx, title, W + off + k * tw, 66, { size: 15, color: HOT });
  text(ctx, "אתם בשער החניון", W / 2, 88, { size: 8, align: "center", color: AMBER });
  text(ctx, "הוציאו כל רכב בזמן", W / 2, 98, { size: 8, align: "center", color: AMBER });
  // a little bus driving across
  const bx = W - ((t * 22) % (W + 30));
  rect(ctx, bx, 126, 22, 9, AMBER); rect(ctx, bx + 2, 128, 4, 3, "#000"); rect(ctx, bx + 8, 128, 4, 3, "#000"); rect(ctx, bx + 14, 128, 4, 3, "#000");
  rect(ctx, bx + 3, 135, 3, 2, DIM); rect(ctx, bx + 16, 135, 3, 2, DIM);
  rect(ctx, 0, 137, W, 1, FAINT);
  if (Math.floor(t * 2) % 2 === 0) text(ctx, "הקישו להתחלה", W / 2, 166, { size: 8, align: "center" });
  text(ctx, `${data.days.length || "…"} ימים אמיתיים`, W / 2, 186, { size: 7, align: "center", color: FAINT });
}

function drawMenu() {
  menuItems = [];
  const t = now();
  let y = 6 - menuScroll;
  text(ctx, "בחרו יום", W - 4, y + 9, { size: 9, color: HOT }); y += 16;
  // difficulty
  const diffs = ["easy", "normal", "hard"], dw = Math.floor((W - 8) / 3);
  const tf = (label, cx, cy, color) => text(ctx, label, cx, cy, { size: 8, align: "center", color });
  diffs.forEach((d, i) => {
    const x = W - 4 - (i + 1) * dw;
    button(ctx, x + 1, y, dw - 2, 13, DIFF_LABEL[d], d === difficulty, tf);
    menuItems.push({ y, h: 13, x0: x, x1: x + dw, kind: "diff", act: () => { difficulty = d; store.set("difficulty", d); } });
  });
  y += 18;
  const row = (label, sub, act, opts = {}) => {
    const sel = opts.hot;
    rect(ctx, 2, y + 13, W - 4, 1, FAINT);
    if (opts.date) { const wd = text(ctx, label[0], W - 4, y + 9, { size: 8, color: AMBER }); digits(ctx, label[1], W - 8 - wd, y + 4, { color: AMBER, align: "right" }); }
    else text(ctx, label, W - 4, y + 9, { size: 8, color: sel ? HOT : AMBER });
    if (typeof sub === "function") sub(y); else if (sub) digits(ctx, sub, 4, y + 4, { color: opts.subColor ?? DIM });
    menuItems.push({ y, h: 14, kind: opts.kind ?? "row", act });
    y += 15;
  };
  y += 5;
  if (special.length) { text(ctx, "ימים מיוחדים", W - 4, y + 8, { size: 8, color: HOT }); y += 12; }
  for (const sp of special) {
    const best = store.get(`best.${sp.day.date}.${difficulty}`, null);
    if (y > -24 && y < H + 4) {
      text(ctx, sp.title, W - 4, y + 9, { size: 8, color: AMBER });
      text(ctx, `${dayLabel(sp.day.date)} · ${sp.why}`, W - 4, y + 18, { size: 6.5, color: DIM });
      if (best) for (let i = 0; i < 3; i++) star(ctx, 4 + i * 8, y + 2, 1, i < best.stars ? HOT : FAINT);
      rect(ctx, 2, y + 21, W - 4, 1, FAINT);
    }
    menuItems.push({ y, h: 22, kind: "day", act: () => play(sp.day) }); y += 23;
  }
  y += 3;
  row("יום מומצא", null, () => play(fakeDay(Math.floor(Math.random() * 1e6), data.cars)), { hot: true });
  row("שיר משלכם", null, () => fileInput.click(), { hot: true });
  y += 5; text(ctx, "כל הימים", W - 4, y + 8, { size: 8, color: HOT }); y += 12;
  for (const d of data.days) {
    const best = store.get(`best.${d.date}.${difficulty}`, null);
    const sub = best ? (yy) => { for (let i = 0; i < 3; i++) star(ctx, 4 + i * 9, yy + 2, 1, i < best.stars ? HOT : FAINT); } : `${d.rides.length}`;
    if (y > -16 && y < H + 4) row(dayParts(d.date), sub, () => play(d), { kind: "day", date: true });
    else { menuItems.push({ y, h: 14, kind: "day", act: () => play(d) }); y += 15; }
  }
  y += 4;
  row("כיול", (yy) => { digits(ctx, "- +", 4, yy + 4, { color: AMBER }); digits(ctx, `${offsetMs > 0 ? "+" : ""}${offsetMs}`, 50, yy + 4, { color: DIM, align: "right" }); }, () => {}, { kind: "cal" });
  const cal = menuItems.at(-1);
  cal.act = () => {};
  menuItems.push({ y: cal.y, h: 14, x0: 0, x1: 10, act: () => { offsetMs = Math.max(-150, offsetMs - 10); store.set("offset", offsetMs); } });
  menuItems.push({ y: cal.y, h: 14, x0: 10, x1: 24, act: () => { offsetMs = Math.min(250, offsetMs + 10); store.set("offset", offsetMs); } });
  menuItems.push({ y: y, h: 0, kind: "end", act: () => {} });
  // the later item wins a tap: reorder so the − / + hit areas are checked first
  menuItems.sort((a, b) => (b.x0 != null) - (a.x0 != null));
  if (!data.days.length) text(ctx, "טוען…", W / 2, 110, { size: 8, align: "center", color: DIM });
  // scroll hint
  if (maxScroll() > 0) { const p = menuScroll / maxScroll(); rect(ctx, 0, 4 + p * (H - 20), 1, 12, DIM); }
  if (busy) { rect(ctx, 6, 86, W - 12, 26, "#000"); rect(ctx, 6, 86, W - 12, 1, AMBER); rect(ctx, 6, 111, W - 12, 1, AMBER); text(ctx, busy, W / 2, 102, { size: 7, align: "center", color: Math.floor(t * 3) % 2 ? AMBER : HOT }); }
}

function drawPause() {
  rect(ctx, 8, 70, W - 16, 74, "#000");
  rect(ctx, 8, 70, W - 16, 1, AMBER); rect(ctx, 8, 143, W - 16, 1, AMBER);
  text(ctx, "עצירה", W / 2, 84, { size: 9, align: "center", color: HOT });
  const tf = (label, cx, cy, color) => text(ctx, label, cx, cy, { size: 8, align: "center", color });
  button(ctx, 16, 94, W - 32, 16, "המשך", true, tf);
  button(ctx, 16, 120, W - 32, 16, "יציאה", false, tf);
}

function drawResult() {
  const r = result, t = now() - r.at;
  text(ctx, r.song ? `שיר: ${r.song.name}` : r.day.fake ? "יום מומצא" : `${dayLabel(r.day.date)} · ${DIFF_LABEL[difficulty]}`, W / 2, 12, { size: 8, align: "center", color: DIM });
  // stars light up one by one
  for (let i = 0; i < 3; i++) {
    const on = i < r.stars && t > 0.3 + i * 0.35;
    star(ctx, W / 2 + (i - 1) * 26 - 10, 20, 3, on ? HOT : FAINT);
  }
  const shown = Math.round(r.score * Math.min(1, t / 1.2));
  digits(ctx, shown, W / 2, 48, { k: 2, align: "center", color: AMBER });
  if (r.record && t > 1.3 && Math.floor(t * 3) % 2 === 0) text(ctx, "שיא חדש!", W / 2, 72, { size: 7, align: "center", color: GREEN });
  let y = 84;
  if (r.out) { // what it meant: cars that left on time, and who did not
    text(ctx, "יצאו בזמן", W - 6, y + 2, { size: 9, color: HOT });
    digits(ctx, r.out - r.late.length, 6, y - 7, { k: 2, color: r.late.length ? AMBER : GREEN }); 
    text(ctx, `מתוך ${r.out} נסיעות${r.day.fake ? "" : " ביום הזה"}`, W - 6, y + 12, { size: 7, color: DIM });
    y += 25;
    if (!r.late.length) text(ctx, "אף רכב לא איחר!", W / 2, y + 4, { size: 8, align: "center", color: GREEN });
    else {
      text(ctx, "איחרו:", W - 6, y, { size: 7, color: RED }); y += 10;
      const show = r.late.length > 4 ? 3 : 4;
      for (const ride of r.late.slice(0, show)) {
        digits(ctx, clock(ride.start), W - 6, y - 5, { color: DIM, align: "right" });
        const str = `${carName(ride.car)}${placeName(ride) ? " ← " + placeName(ride) : ""}`;
        let size = 7; while (size > 5 && textWidth(ctx, str, size) > W - 34) size -= 0.5;
        text(ctx, str, W - 28, y, { size, color: AMBER }); y += 10;
      }
      if (r.late.length > show) text(ctx, `ועוד ${r.late.length - show}`, W - 6, y, { size: 7, color: DIM });
    }
  }
  text(ctx, "רצף שיא", W - 6, H - 40, { size: 7, color: DIM }); digits(ctx, r.maxCombo, 6, H - 45, { color: DIM });
  const tf = (label, cx, cy, color) => text(ctx, label, cx, cy, { size: 8, align: "center", color });
  button(ctx, W / 2 + 2, H - 34, W / 2 - 6, 15, "שוב", true, tf);
  button(ctx, 4, H - 34, W / 2 - 6, 15, "ימים", false, tf);
}

function frame() {
  led.clear();
  if (screen === "title") drawTitle();
  else if (screen === "menu") drawMenu();
  else if (screen === "play" || screen === "pause") {
    if (screen === "play") update();
    if (game) {
      const t = songNow();
      drawRoad(t); drawNotes(t); drawTopSign(t); drawLaneNames(t); drawHud(t);
      if (screen === "pause") drawPause();
    }
  } else if (screen === "result") drawResult();
  led.present();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hooks (screenshots / automated runs)
window.__rhythm = { time: () => audio.songTime(), freeze: () => audio.pause(), finish: () => finish(), get screen() { return screen; }, play: (i = 0) => play(data.days[i]), playFake: () => play(fakeDay(42, data.cars)), menu: goMenu, get game() { return game; }, get result() { return result; }, setDifficulty: (d) => (difficulty = d), DIFFICULTY };
