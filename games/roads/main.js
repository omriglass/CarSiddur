import * as R from "./render.js";
import * as S from "./scene.js";
import * as A from "./audio.js";
import { loadReal, fakeData, buildWorld, COLS, ROWS } from "./data.js";
import { Sim } from "./sim.js";

const canvas = document.getElementById("c");
R.init(canvas);
let L, W, H;
let screen = "start", mode = "real", paused = false;
let real = null, realError = false;
let sim = null, st = null, fx = [], toast = null, tool = "road", tut = null;
let fakeSeed = Number(localStorage.getItem("roads_seed")) || 1;
let ui = { buttons: [] }, cards = [], overAt = 0;
let ptr = null, drag = null, erase = null, held = false, lastRoads = 0, pulse = 0, pulseGood = true;

const best = (m) => Number(localStorage.getItem("roads_best_" + m)) || 0;
const say = (text, secs = 3) => { toast = { text, left: secs }; };

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  R.resize(W, H, Math.min(2, window.devicePixelRatio || 1));
  L = S.layout(W, H);
  if (sim) st = S.buildStatic(sim.world, L);
  buildUi();
}
window.addEventListener("resize", resize);

const btn = (id, x, y, w, h, label, extra = {}) => ({ id, x, y, w, h, label, ...extra });

function buildUi() {
  const bw = Math.min(W - 60, 300), bx = (W - bw) / 2;
  if (screen === "start") {
    ui = {
      subtitle: "מבוסס על נסיעות אמיתיות של קיבוץ נבו",
      lines: ["גוררים אצבע כדי לסלול כביש מהבית אל המקום.", "המכוניות נוסעות לבד ומסיעות את הממתינים.", "אל תתנו לטבעת של אף מקום להתמלא!"],
      linesY: 566,
      best: "שיא: " + best("real") + "   |   דמיוני: " + best("fake"),
      buttons: [
        btn("real", bx, 360, bw, 62, realError ? "אין נתוני אמת" : "שחקו עם נתוני הקיבוץ", { active: true }),
        btn("fake", bx, 436, bw - 74, 62, "מפה דמיונית " + fakeSeed),
        btn("seed", bx + bw - 62, 436, 62, 62, "זרע אחר", { icon: "round" }),
      ],
    };
    return;
  }
  if (screen === "over") {
    const w = Math.min(W - 30, 340), x = W / 2 - w / 2;
    ui = {
      bestLine: "השיא שלכם: " + best(mode),
      factLine: sim.world.fake ? "ערים בדויות, נסיעות אמיתיות בלב" : "בפועל נרשמו " + sim.world.totalRequests + " בקשות בפיילוט",
      buttons: [btn("again", x + 16, 130 + 290, (w - 48) / 2, 52, "שוב"), btn("menu", x + 32 + (w - 48) / 2, 130 + 290, (w - 48) / 2, 52, "תפריט")],
    };
    return;
  }
  const y = H - S.BOTTOM + 26, w = 60, h = 54, g = 8;
  const defs = [["road", "כביש"], ["erase", "מחק"], ["light", "רמזור"], ["round", "כיכר"], ["hwy", "מהיר"]];
  const cnt = { light: sim?.inv.light, round: sim?.inv.round, hwy: sim?.inv.hwy };
  ui = {
    tool, ptr, drag, erase, pulse, pulseGood,
    buttons: [
      btn("pause", 6, 3, 40, 40, "", { icon: "pause", flat: true }),
      btn("mute", 50, 3, 40, 40, "", { icon: A.isMuted() ? "mute" : "sound", flat: true }),
      ...defs.map(([id, label], i) => btn(id, W - 12 - w - i * (w + g), y, w, h, label, { icon: id, active: tool === id, count: cnt[id], flat: cnt[id] === 0, pulse: tut?.step === 3 && id === "erase" })),
    ],
    hint: null,
    toast: toast && toast.left > 0 ? toast.text : null,
  };
  if (sim && !tut && !sim.armed) ui.hint = "גררו אצבע מהבית אל " + sim.world.dests[0].name;
  if (tut && screen === "play") ui.buttons.push(btn("skip", W / 2 - 40, S.TOP + 54, 80, 30, "דלג", { flat: true }));
  if (screen === "upgrade") {
    const cw = Math.min(W - 40, 330);
    cards = sim.pending.map((opt, i) => ({ opt, x: (W - cw) / 2, y: 170 + i * 210, w: cw, h: 190 }));
  }
}

function startGame(m) {
  mode = m;
  A.unlock();
  const raw = m === "real" ? real : fakeData(fakeSeed);
  const world = buildWorld(raw, m === "real" ? 1 : fakeSeed);
  sim = new Sim(world, m === "real" ? 1 : fakeSeed);
  fx = []; toast = null; tool = "road"; paused = false; drag = null; erase = null; ptr = null; lastRoads = sim.inv.roads;
  tut = localStorage.getItem("roads_tut") === "1" ? null : { step: 0, t: 0 };
  screen = "play";
  st = S.buildStatic(world, L);
  buildUi();
}
function endTut() { tut = null; localStorage.setItem("roads_tut", "1"); }

// ---- input --------------------------------------------------------------------------------------------------------------
const hit = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const cellAtClamped = (px, py) => {
  const x = Math.min(COLS - 1, Math.max(0, Math.floor((px - L.x0) / L.cs))), y = Math.min(ROWS - 1, Math.max(0, Math.floor((py - L.y0) / L.cs)));
  return y * COLS + x;
};
const inMap = (px, py) => px >= L.x0 - 8 && px <= L.x0 + COLS * L.cs + 8 && py >= L.y0 - 8 && py <= L.y0 + ROWS * L.cs + 8;
// the nearest built road tile within reach of the finger (forgiving: a bit more than its own cell)
function roadNear(px, py, wantJunction = false) {
  const cx = Math.floor((px - L.x0) / L.cs), cy = Math.floor((py - L.y0) / L.cs);
  let bestK = null, bd = L.cs * 0.95;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    const k = y * COLS + x, r = sim.roads.get(k);
    if (!r || (wantJunction && !sim.isJunction(k))) continue;
    const d = Math.hypot(S.cellX(L, x) - px, S.cellY(L, 0, y) - py);
    if (d < bd) { bd = d; bestK = k; }
  }
  return bestK;
}
const chain = (a, b) => { // cells between two cells, stepping along the longer axis (diagonals become a staircase)
  const out = []; let x = a % COLS, y = (a / COLS) | 0; const tx = b % COLS, ty = (b / COLS) | 0;
  while ((x !== tx || y !== ty) && out.length < 60) { if (Math.abs(tx - x) >= Math.abs(ty - y)) x += Math.sign(tx - x); else y += Math.sign(ty - y); out.push(y * COLS + x); }
  return out;
};
function dragTo(px, py) {
  const k = cellAtClamped(px, py), last = drag.cells[drag.cells.length - 1];
  if (k === last) return;
  for (const c of chain(last, k)) {
    const prev = drag.cells[drag.cells.length - 2];
    if (c === prev) drag.cells.pop(); // dragging back undoes
    else drag.cells.push(c);
  }
  drag.plan = sim.plan(drag.cells);
}
function applyTokenTool(px, py) {
  const kind = tool;
  if (kind === "hwy") { const k = roadNear(px, py); if (k !== null && sim.setFast(k)) { A.pluck(); fx.push({ type: "pop", x: k % COLS, y: (k / COLS) | 0, age: 0 }); } if (sim.inv.hwy < 1) tool = "road"; return; }
  const k = roadNear(px, py, true);
  if (k === null) { say("אפשר רק בצומת — איפה ששלושה כבישים נפגשים"); A.nope(); return; }
  if (sim.setCtl(k, kind === "round" ? "round" : "light")) { A.pluck(); fx.push({ type: "pop", x: k % COLS, y: (k / COLS) | 0, age: 0 }); }
  if (sim.inv[kind === "round" ? "round" : "light"] < 1) tool = "road";
}

canvas.addEventListener("pointerdown", (e) => {
  A.unlock();
  const x = e.clientX, y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  if (screen === "start") {
    const b = ui.buttons.find((b) => hit(b, x, y));
    if (!b) return;
    if (b.id === "real" && real) startGame("real");
    else if (b.id === "fake") startGame("fake");
    else if (b.id === "seed") { fakeSeed = (fakeSeed % 99) + 1; localStorage.setItem("roads_seed", fakeSeed); buildUi(); A.pluck(); }
    return;
  }
  if (screen === "over") {
    if (performance.now() - overAt < 700) return;
    const b = ui.buttons.find((b) => hit(b, x, y));
    if (b?.id === "again") startGame(mode);
    if (b?.id === "menu") { screen = "start"; sim = null; buildUi(); }
    return;
  }
  if (screen === "upgrade") {
    const c = cards.find((c) => hit(c, x, y));
    if (c) { sim.choose(c.opt); screen = "play"; A.upgrade(); buildUi(); }
    return;
  }
  if (paused) { paused = false; return; }
  const b = ui.buttons.find((b) => hit(b, x, y));
  if (b) {
    if (b.id === "skip") endTut();
    else if (b.id === "pause") paused = true;
    else if (b.id === "mute") A.toggleMute();
    else if (b.id === "road" || b.id === "erase") { tool = b.id; if (b.id === "erase" && tut?.step === 3) endTut(); }
    else if (b.count > 0) tool = b.id;
    else { say("אין עדיין — מקבלים בסוף שבוע"); A.nope(); }
    A.pluck();
    return;
  }
  if (!inMap(x, y)) return;
  held = true; ptr = { x, y };
  if (tool === "road") { const k = cellAtClamped(x, y); drag = { cells: [k], plan: null }; drag.plan = sim.plan(drag.cells); }
  else if (tool === "erase") { erase = new Set(); const k = roadNear(x, y); if (k !== null) erase.add(k); }
  else applyTokenTool(x, y);
});
canvas.addEventListener("pointermove", (e) => {
  if (!held || screen !== "play" || paused) return;
  ptr = { x: e.clientX, y: e.clientY };
  if (drag) dragTo(ptr.x, ptr.y);
  else if (erase) { const k = roadNear(ptr.x, ptr.y); if (k !== null) erase.add(k); }
  else if (tool === "hwy") applyTokenTool(ptr.x, ptr.y);
});
function release(commit) {
  if (screen === "play" && commit) {
    if (drag && drag.plan.ok.length) {
      const n = sim.buildCells(drag.plan.ok);
      drag.plan.ok.forEach((k) => fx.push({ type: "pop", x: k % COLS, y: (k / COLS) | 0, age: 0 }));
      A.build(Math.min(7, n));
      if (drag.plan.over.length) say("נגמר תקציב הכבישים — מחקו כביש או חכו לסוף השבוע");
    } else if (drag && drag.plan.over.length) { say(sim.inv.bridges < 1 && drag.plan.over.some((k) => sim.world.river.has(k)) ? "כדי לחצות את הנחל צריך גשר" : "נגמר תקציב הכבישים — מחקו כביש או חכו לסוף השבוע"); A.nope(); }
    if (erase && erase.size) {
      const ks = [...erase], n = sim.removeCells(ks);
      ks.forEach((k) => fx.push({ type: "poof", x: k % COLS, y: (k / COLS) | 0, age: 0 }));
      const m = ks[Math.floor(ks.length / 2)];
      fx.push({ type: "float", x: m % COLS, y: (m / COLS) | 0, text: "+" + n, good: true, age: 0 });
      A.remove();
    }
  }
  drag = null; erase = null; ptr = null; held = false;
}
canvas.addEventListener("pointerup", () => release(true));
canvas.addEventListener("pointercancel", () => release(false));
window.addEventListener("keydown", (e) => { if (e.key === "p" && screen === "play") paused = !paused; });

// ---- loop ---------------------------------------------------------------------------------------------------------------
function handleEvents() {
  for (const e of sim.events.splice(0)) {
    if (e.type === "deliver") { fx.push({ type: "deliver", x: e.x, y: e.y, n: e.n, age: 0 }); A.pluck(); }
    else if (e.type === "newDest") { const d = sim.world.dests[e.i]; say("מקום חדש: " + d.name, 4); fx.push({ type: "ring", x: d.x, y: d.y, age: 0 }); A.newDest(); }
    else if (e.type === "armed") { if (tut && tut.step === 0) { tut.step = 1; tut.t = 0; } A.pluck(); }
    else if (e.type === "warn") A.warn();
    else if (e.type === "over") {
      A.over(); overAt = performance.now();
      if (sim.delivered > best(mode)) localStorage.setItem("roads_best_" + mode, String(sim.delivered));
      screen = "over"; buildUi();
    }
  }
  if (sim.pending && screen === "play") { screen = "upgrade"; drag = null; erase = null; held = false; ptr = null; buildUi(); }
}

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const now = t / 1000;
  if (sim && (screen === "play" || screen === "upgrade")) {
    if (sim.inv.roads !== lastRoads) { pulse = 1; pulseGood = sim.inv.roads > lastRoads; lastRoads = sim.inv.roads; }
    pulse = Math.max(0, pulse - dt * 1.8);
  }
  if (screen === "play" && !paused) {
    sim.update(dt);
    handleEvents();
    if (toast) toast.left -= dt;
    for (const f of fx) f.age += dt;
    fx = fx.filter((f) => f.age < 1.3).slice(-30);
    if (tut) {
      tut.t += dt;
      if (tut.step === 1 && (tut.t > 6 || sim.firstDelivery)) { tut.step = 2; tut.t = 0; }
      else if (tut.step === 2 && tut.t > 7) { tut.step = 3; tut.t = 0; }
      else if (tut.step === 3 && tut.t > 9) endTut();
    }
  }
  if (sim && (screen === "play" || screen === "upgrade")) { buildUi(); }
  R.begin();
  if (screen === "start") S.drawStart(L, ui, now);
  else {
    S.drawMap(sim, L, st, fx, now, ui, screen === "upgrade" || screen === "over" || paused);
    S.drawHud(sim, L, screen === "over" ? { ...ui, buttons: [] } : screen === "upgrade" ? { ...ui, noToast: true, buttons: ui.buttons.filter((b) => !["skip"].includes(b.id)) } : ui);
    if (tut && screen === "play") S.drawTutorial(sim, L, tut, now);
    if (screen === "upgrade") S.drawUpgrade(sim, L, cards, now);
    if (screen === "over") S.drawOver(sim, L, ui);
    if (paused) S.drawPause(L);
  }
  R.end();
  requestAnimationFrame(frame);
}

(async () => {
  resize();
  try { real = await loadReal(); } catch (e) { realError = true; }
  buildUi();
  requestAnimationFrame(frame);
})();

window.__roads = {
  get sim() { return sim; }, get layout() { return L; }, get screen() { return screen; },
  start: (m) => startGame(m),
  cell: (x, y) => ({ x: S.cellX(L, x), y: S.cellY(L, 0, y) }),
  choose: (i) => { sim.choose(sim.pending[i]); screen = "play"; buildUi(); },
  skipTut: () => endTut(),
  setTool: (t) => { tool = t; },
};
