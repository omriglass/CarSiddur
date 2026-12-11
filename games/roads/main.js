import * as R from "./render.js";
import * as S from "./scene.js";
import * as A from "./audio.js";
import { loadReal, fakeData, buildWorld, COLS } from "./data.js";
import { Sim } from "./sim.js";

const canvas = document.getElementById("c");
R.init(canvas);
let L, W, H;
let screen = "start", mode = "real", paused = false;
let real = null, realError = false;
let sim = null, st = null, fx = [], toast = null, tool = "road";
let fakeSeed = Number(localStorage.getItem("roads_seed")) || 1;
let ui = { buttons: [] }, cards = [], pointer = null;
let overAt = 0;
let tut = null;

const best = (m) => Number(localStorage.getItem("roads_best_" + m)) || 0;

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
      lines: ["גוררים אצבע כדי לסלול כביש מהבית אל היעד.", "המכוניות נוסעות לבד ומסיעות את הממתינים.", "אל תתנו לתור של אף יעד להתמלא!"],
      linesY: 566,
      best: "שיא: " + best("real") + "   |   דמיוני: " + best("fake"),
      buttons: [
        btn("real", bx, 360, bw, 62, realError ? "אין נתוני אמת" : "שחקו עם נתוני הקיבוץ", { flat: false, active: true }),
        btn("fake", bx, 436, bw - 74, 62, "מפה דמיונית " + fakeSeed),
        btn("seed", bx + bw - 62, 436, 62, 62, "זרע אחר", { icon: "round" }),
      ],
    };
  } else if (screen === "over") {
    const w = Math.min(W - 30, 340), x = W / 2 - w / 2;
    ui = {
      bestLine: "השיא שלכם: " + best(mode),
      factLine: sim.world.fake ? "ערים בדויות, נסיעות אמיתיות בלב" : "בפועל נרשמו " + sim.world.totalRequests + " בקשות בפיילוט",
      buttons: [btn("again", x + 16, 130 + 290, (w - 48) / 2, 52, "שוב"), btn("menu", x + 32 + (w - 48) / 2, 130 + 290, (w - 48) / 2, 52, "תפריט")],
    };
  } else {
    const y = H - S.BOTTOM + 26, w = 60, h = 54, g = 8;
    const defs = [["road", "road", "כביש"], ["erase", "erase", "מחק"], ["hwy", "hwy", "מהיר"], ["round", "round", "כיכר"], ["park", "park", "חניון"]];
    ui = {
      buttons: [
        btn("pause", 6, 3, 40, 40, "", { icon: "pause", flat: true }),
        btn("mute", 50, 3, 40, 40, "", { icon: A.isMuted() ? "mute" : "sound", flat: true }),
        ...defs.map(([id, icon, label], i) => {
          const cnt = id === "hwy" ? sim?.inv.hwy : id === "round" ? sim?.inv.round : id === "park" ? sim?.inv.park : undefined;
          return btn(id, W - 12 - w - i * (w + g), y, w, h, label, { icon, active: tool === id, count: cnt, flat: cnt === 0 });
        }),
      ],
      hint: null,
      toast: toast && toast.left > 0 ? toast.text : null,
    };
    if (sim && !tut && !sim.armed) ui.hint = "גררו אצבע מהבית אל " + sim.world.dests[0].name + " — ומשם הלאה";
    if (tut && screen === "play") ui.buttons.push(btn("skip", W / 2 - 40, S.TOP + 58, 80, 30, "דלג", { flat: true }));
    cards = [];
    if (screen === "upgrade") {
      const cw = Math.min(W - 40, 320);
      sim.pending.forEach((opt, i) => cards.push({ opt, x: (W - cw) / 2, y: 160 + i * 200, w: cw, h: 176 }));
    }
  }
}

function startGame(m) {
  mode = m;
  A.unlock();
  const raw = m === "real" ? real : fakeData(fakeSeed);
  const world = buildWorld(raw, m === "real" ? 1 : fakeSeed);
  sim = new Sim(world, m === "real" ? 1 : fakeSeed);
  fx = []; toast = null; tool = "road"; paused = false;
  tut = localStorage.getItem("roads_tut") === "1" ? null : { step: 0, t: 0 };
  screen = "play";
  st = S.buildStatic(world, L);
  buildUi();
}

function say(text, secs = 3) { toast = { text, left: secs }; }

// ---- input ----------------------------------------------------------------------------------------------------
const hit = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
function cellAt(px, py) {
  const x = Math.floor((px - L.x0) / L.cs), y = Math.floor((py - L.y0) / L.cs);
  return x >= 0 && y >= 0 && x < COLS && y < 26 ? { x, y } : null;
}
function apply(x, y) {
  let r;
  if (tool === "road") {
    r = sim.addRoad(x, y);
    if (r === "ok") A.draw();
    else if (r === "no_budget" && !toast?.left) { say("נגמר תקציב הכבישים — מחקו כביש או חכו לשבוע הבא"); A.nope(); }
    else if (r === "no_bridge" && !toast?.left) { say("כדי לחצות את הנחל צריך גשר"); A.nope(); }
  } else if (tool === "erase") { if (sim.removeRoad(x, y)) A.erase(); }
  else if (tool === "hwy") { sim.setFast(x, y); if (sim.inv.hwy < 1) tool = "road"; }
  else if (tool === "round") { if (sim.setRound(x, y)) A.pluck(); if (sim.inv.round < 1) tool = "road"; }
  else if (tool === "park") {
    const i = sim.world.dests.findIndex((d, j) => sim.active[j] && Math.hypot(d.x - x, d.y - y) <= 1.1);
    if (i >= 0 && sim.buildPark(i)) { A.pluck(); fx.push({ type: "ring", x: sim.world.dests[i].x, y: sim.world.dests[i].y, age: 0 }); }
    if (sim.inv.park < 1) tool = "road";
  }
}
function stepTo(c) {
  let { x, y } = pointer.last, n = 0;
  while ((x !== c.x || y !== c.y) && n++ < 60) {
    if (Math.abs(c.x - x) >= Math.abs(c.y - y)) x += Math.sign(c.x - x); else y += Math.sign(c.y - y);
    apply(x, y);
  }
  pointer.last = c;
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
    else if (b.id === "mute") { A.toggleMute(); }
    else if (b.id === "road" || b.id === "erase") tool = b.id;
    else if (b.count > 0) tool = b.id;
    else { say("אין עדיין — אפשר לקבל בסוף שבוע"); A.nope(); }
    A.pluck();
    return;
  }
  const c = cellAt(x, y);
  if (c) { pointer = { last: c }; apply(c.x, c.y); }
});
canvas.addEventListener("pointermove", (e) => {
  if (!pointer || screen !== "play" || paused) return;
  const c = cellAt(e.clientX, e.clientY);
  if (c && (c.x !== pointer.last.x || c.y !== pointer.last.y)) stepTo(c);
});
const up = () => { pointer = null; };
canvas.addEventListener("pointerup", up);
canvas.addEventListener("pointercancel", up);
window.addEventListener("keydown", (e) => { if (e.key === "p" && screen === "play") paused = !paused; });

function endTut() { tut = null; localStorage.setItem("roads_tut", "1"); }

// ---- loop -----------------------------------------------------------------------------------------------------
function handleEvents() {
  for (const e of sim.events.splice(0)) {
    if (e.type === "deliver") { fx.push({ type: "deliver", x: e.x, y: e.y, n: e.n, age: 0 }); A.pluck(); }
    else if (e.type === "newDest") {
      const d = sim.world.dests[e.i];
      say("יעד חדש: " + d.name + (sim.world.fake ? "" : " (בפיילוט מאז שבוע " + d.firstWeek + ")"), 5);
      fx.push({ type: "ring", x: d.x, y: d.y, age: 0 }); A.newDest();
    } else if (e.type === "armed") { if (tut && tut.step === 0) { tut.step = 1; tut.t = 0; } A.pluck(); }
    else if (e.type === "warn") A.warn();
    else if (e.type === "over") {
      A.over(); overAt = performance.now();
      if (sim.delivered > best(mode)) localStorage.setItem("roads_best_" + mode, String(sim.delivered));
      screen = "over"; buildUi();
    }
  }
  if (sim.pending && screen === "play") { screen = "upgrade"; buildUi(); }
}

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  const now = t / 1000;
  if (screen === "play" && !paused) {
    sim.update(dt);
    handleEvents();
    if (toast) toast.left -= dt;
    if (tut) { tut.t += dt; if (tut.step === 1 && (tut.t > 6 || sim.firstDelivery)) { tut.step = 2; tut.t = 0; } else if (tut.step === 2 && tut.t > 7) endTut(); }
    for (const f of fx) f.age += dt;
    fx = fx.filter((f) => f.age < 1.3).slice(-14);
  }
  if (sim) buildUiLite();
  R.begin();
  if (screen === "start") S.drawStart(L, ui, now);
  else {
    S.drawMap(sim, L, st, fx, now, screen === "upgrade" || screen === "over" || paused);
    S.drawHud(sim, L, screen === "over" ? { ...ui, buttons: [] } : screen === "upgrade" ? { ...ui, noToast: true } : ui);
    if (tut && screen === "play") S.drawTutorial(sim, L, tut, now);
    if (screen === "upgrade") S.drawUpgrade(sim, L, cards, now);
    if (screen === "over") S.drawOver(sim, L, ui);
    if (paused) S.drawPause(L);
  }
  R.end();
  requestAnimationFrame(frame);
}
// the toolbar counts and the toast change every frame; the rest of the layout only on events
function buildUiLite() { if (screen === "play" || screen === "upgrade") { const keep = cards; buildUi(); if (screen === "upgrade") cards = keep; } }

(async () => {
  resize();
  try { real = await loadReal(); } catch (e) { realError = true; }
  buildUi();
  requestAnimationFrame(frame);
})();

window.__roads = {
  get sim() { return sim; }, get layout() { return L; }, get screen() { return screen; },
  start: (m) => startGame(m),
  cell: (x, y) => ({ x: S.cellX(L, x, y), y: S.cellY(L, x, y) }),
  skipTut: () => endTut(),
  choose: (i) => { sim.choose(sim.pending[i]); screen = "play"; buildUi(); },
};
