import * as R from "./render.js";
import * as S from "./scene.js";
import * as A from "./audio.js";
import { loadReal, fakeData, buildWorld, COLS, ROWS, TYPES, cx as keyX, cy as keyY } from "./data.js";
import { Sim } from "./sim.js";

const canvas = document.getElementById("c");
R.init(canvas);
let L, W, H;
let screen = "start", mode = "real", paused = false, fast = false;
let real = null, realError = false;
let sim = null, st = null, fx = [], toast = null, tool = "road", tut = null;
let fakeSeed = Number(localStorage.getItem("roads_seed")) || 1;
let ui = { buttons: [] }, cards = [], overAt = 0;
let ptr = null, drag = null, erase = null, held = false, lastRoads = 0, pulse = 0, pulseGood = true;
let tickIn = 0, lookAt = 0, over = null;
const fingers = new Map(); // looking around: pointer id -> { x, y }
let cam = { cx: 6.5, cy: 11.5, z: 40 };

const best = (m) => Number(localStorage.getItem("roads_best_" + m)) || 0;
const say = (text, secs = 3, low = false) => { toast = { text, left: secs, low }; };

function resize() {
  const vv = window.visualViewport;
  W = Math.round(vv ? vv.width : window.innerWidth); H = Math.round(vv ? vv.height : window.innerHeight);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  const q = new URLSearchParams(location.search).get("inset");
  const sa = document.getElementById("sa");
  S.setInset(q !== null ? Number(q) : parseFloat(getComputedStyle(sa).paddingBottom) || 0);
  R.resize(W, H, Math.min(2, window.devicePixelRatio || 1));
  L = S.layout(W, H);
  if (sim) { st = S.buildStatic(sim.world, L); S.applyCamera(L, cam); }
  buildUi();
}
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", resize);

const btn = (id, x, y, w, h, label, extra = {}) => ({ id, x, y, w, h, label, ...extra });

function buildUi() {
  const bw = Math.min(W - 60, 300), bx = (W - bw) / 2;
  if (screen === "start") {
    ui = {
      subtitle: "מבוסס על נסיעות אמיתיות של קיבוץ נבו",
      lines: ["גוררים אצבע מהכניסה הקטנה של הבית אל הכניסה של המקום", "כל יישוב שולח רק למקומות בצבע שלו, והבית הראשי לכולם", "אל תתנו לטבעת של אף בית או מקום להתמלא!"],
      linesY: H < 700 ? 404 : 496,
      best: "שיא: " + best("real") + "   |   דמיוני: " + best("fake"),
      buttons: [
        btn("real", bx, H < 700 ? 252 : 322, bw, 56, realError ? "אין נתוני אמת" : "שחקו עם נתוני הקיבוץ", { active: true }),
        btn("fake", bx, H < 700 ? 316 : 392, bw - 74, 52, "מפה דמיונית " + fakeSeed),
        btn("seed", bx + bw - 62, H < 700 ? 316 : 392, 62, 52, "זרע אחר", { icon: "round" }),
      ],
    };
    return;
  }
  if (screen === "over") {
    const w = Math.min(W - 30, 340), x = W / 2 - w / 2;
    ui = {
      bestLine: "השיא שלכם: " + best(mode),
      factLine: sim.world.fake ? "ערים בדויות, נסיעות אמיתיות בלב" : "בפועל נרשמו " + sim.world.totalRequests + " בקשות בפיילוט",
      buttons: [btn("again", x + 16, 110 + 342, (w - 48) / 2, 52, "שוב"), btn("menu", x + 32 + (w - 48) / 2, 110 + 342, (w - 48) / 2, 52, "תפריט"), btn("look", x + 16, 110 + 406, w - 32, 52, "להסתכל על המפה")],
    };
    return;
  }
  if (screen === "look") { // after losing: the frozen map, free to pan and zoom
    const w = (Math.min(W - 20, 340) - 10) / 2, x = W / 2 - w - 5, y = H - S.BOTTOM + 26;
    ui = { buttons: [btn("again", x, y, w, 50, "שוב"), btn("back", x + w + 10, y, w, 50, "לתוצאה")], toast: performance.now() - lookAt < 3500 ? "גוררים כדי לזוז, צובטים כדי להתקרב" : null };
    return;
  }
  const g = 5, w = Math.min(54, Math.floor((W - 20 - 5 * g) / 6)), h = 54, y = H - S.BOTTOM + 24;
  const defs = [["road", "כביש"], ["erase", "מחק"], ["light", "רמזור"], ["round", "כיכר"], ["hwy", "עילי"], ["undo", "בטל"]];
  const cnt = { light: sim?.inv.light, round: sim?.inv.round, hwy: sim?.inv.hwy };
  ui = {
    tool, ptr, drag, erase, over, pulse, pulseGood,
    buttons: [
      btn("pause", 6, 3, 40, 40, "", { icon: "pause", flat: true }),
      btn("mute", 50, 3, 40, 40, "", { icon: A.isMuted() ? "mute" : "sound", flat: true }),
      btn("fast", 94, 3, 40, 40, "", { icon: "fast", flat: true, active: fast }),
      ...defs.map(([id, label], i) => btn(id, W - 10 - w - i * (w + g), y, w, h, label, { icon: id, active: tool === id, count: cnt[id], flat: cnt[id] === 0, off: id === "undo" && !sim?.canUndo, pulse: tut?.step === 3 && id === "erase" })),
    ],
    hint: null,
    toast: toast && toast.left > 0 ? toast.text : null, toastLow: !!toast?.low,
  };
  if (sim && !tut && !sim.armed) ui.hint = "גררו אצבע מהכניסה של הבית אל הכניסה של " + sim.B[sim.world.start[1]].name;
  if (tut && screen === "play") ui.buttons.push(btn("skip", W / 2 - 40, S.TOP + 54, 80, 30, "דלג", { flat: true }));
  if (screen === "upgrade") {
    const cw = Math.min(W - 40, 330);
    cards = sim.pendingCards.map((opt, i) => ({ opt, x: (W - cw) / 2, y: 170 + i * 210, w: cw, h: 190 }));
  }
}

function startGame(m) {
  mode = m;
  A.unlock();
  const raw = m === "real" ? real : fakeData(fakeSeed);
  const world = buildWorld(raw, m === "real" ? 1 : fakeSeed);
  sim = new Sim(world, m === "real" ? 1 : fakeSeed);
  fx = []; toast = null; tool = "road"; paused = false; fast = false; drag = null; erase = null; ptr = null; lastRoads = sim.inv.roads;
  tut = localStorage.getItem("roads_tut") === "1" ? null : { step: 0, t: 0 };
  screen = "play";
  st = S.buildStatic(world, L);
  cam = S.cameraTarget(sim, L); S.applyCamera(L, cam); sim.viewRect = S.viewRect(L);
  buildUi();
}
function endTut() { tut = null; localStorage.setItem("roads_tut", "1"); }

// ---- input --------------------------------------------------------------------------------------------------------------
const hit = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const footAt = (px, py, pad = 0.3) => { // the active building under a point (a little generous), or -1
  const cx = (px - L.x0) / L.cs, cy = (py - L.y0) / L.cs;
  return sim.B.findIndex((b, i, _a, q = b.house ? -0.02 : pad) => sim.active[i] && cx > b.x - q && cx < b.x + b.w + q && cy > b.y - q && cy < b.y + b.h + q);
};
const dist = (k, px, py) => Math.hypot(S.cellX(L, keyX(k)) - px, S.cellY(L, 0, keyY(k)) - py);
const cellAt = (px, py) => {
  const x = Math.min(COLS - 1, Math.max(0, Math.floor((px - L.x0) / L.cs))), y = Math.min(ROWS - 1, Math.max(0, Math.floor((py - L.y0) / L.cs)));
  return y * COLS + x;
};
const inMap = (px, py) => py > S.TOP && py < H - S.BOTTOM;
// nearest road tile or place to the finger, within maxD pixels
function nearestAnchor(px, py, maxD) {
  let bestK = null, bd = maxD;
  const bi = footAt(px, py, 0.45); // touching a building means its nearest entrance
  if (bi >= 0) { for (const p of sim.B[bi].ports) { const d = dist(p.k, px, py); if (d < bd + L.cs * 1.2 && (bestK === null || d < bd)) { bd = d; bestK = p.k; } } if (bestK !== null) return bestK; }
  const c = cellAt(px, py);
  for (const k of [c, ...sim.around(c)]) { if (!sim.exists(k)) continue; const d = dist(k, px, py); if (d < bd) { bd = d; bestK = k; } }
  return bestK;
}
function roadNear(px, py, wantJunction = false, maxD = L.cs * 0.95) {
  const c = cellAt(px, py);
  let bestK = null, bd = maxD;
  for (const k of [c, ...sim.around(c)]) {
    if (!sim.roads.has(k) || (wantJunction && !sim.isJunction(k))) continue;
    const d = dist(k, px, py);
    if (d < bd) { bd = d; bestK = k; }
  }
  return bestK;
}
// The stroke follows the finger: the head cell chases the finger, diagonals included. Grazing a cell adds nothing,
// moving back over the stroke undoes it.
// Stroke sampler: the finger's bearing from the head picks one of 8 directions (diagonals get a wider sector, the
// current direction is sticky), and the road steps only once the finger is 70% of the way along that step. Tuned on
// synthetic wobbly strokes (a clean 4-cell diagonal: 31/60 before, 57/60 now; straight lines unchanged).
const DIAG_BONUS = 0.15, KEEP_BONUS = 0.2, STEP_AT = 0.7;
function advance(fx, fy) {
  const cells = drag.cells;
  let bi = footAt(fx, fy, 0.25);
  if (bi >= 0 && bi === sim.portOwner.get(cells[0])) bi = -1; // the building the stroke started from is no target
  for (let i = 0; i < 16; i++) {
    const head = cells[cells.length - 1], prev = cells[cells.length - 2];
    if (cells.length > 1 && sim.isHouse(head) && dist(head, fx, fy) > 0.75 * L.cs) { cells.pop(); bi = -1; continue; } // only passing over a house
    if (cells.length > 1 && sim.isPort(head)) break; // a stroke ends at an entrance (a new one may go on from it)
    let tx = fx, ty = fy;
    if (bi >= 0) { // the finger is on a building: aim for its nearest entrance, and join it once beside it
      const ports = sim.B[bi].ports.filter((p) => !cells.includes(p.k)).sort((a, b) => dist(a.k, fx, fy) - dist(b.k, fx, fy));
      const pp = ports.find((p) => sim.around(head).includes(p.k));
      if (pp && cells.length > 0) { cells.push(pp.k); break; }
      if (ports[0]) { tx = S.cellX(L, ports[0].k % COLS); ty = S.cellY(L, 0, (ports[0].k / COLS) | 0); }
    }
    const dH = Math.hypot(S.cellX(L, head % COLS) - tx, S.cellY(L, 0, (head / COLS) | 0) - ty);
    if (prev !== undefined) { const dP = Math.hypot(S.cellX(L, prev % COLS) - tx, S.cellY(L, 0, (prev / COLS) | 0) - ty); if (dP < dH && dP < 0.5 * L.cs && bi < 0) { cells.pop(); continue; } }
    if (dH < 0.45 * L.cs) break;
    const hx = head % COLS, hy = (head / COLS) | 0, px0 = prev === undefined ? 0 : hx - (prev % COLS), py0 = prev === undefined ? 0 : hy - ((prev / COLS) | 0);
    const ox = S.cellX(L, hx), oy = S.cellY(L, 0, hy), bearing = Math.atan2(ty - oy, tx - ox);
    let best = -1, bd = Infinity;
    for (const q of sim.around(head)) {
      if (sim.footOwner.has(q) || sim.isPort(q)) continue; // entrances are joined only by touching their building
      if (cells.includes(q)) continue; // never loop back over the stroke (pop handles going back)
      const qx = (q % COLS) - hx, qy = ((q / COLS) | 0) - hy;
      let diff = Math.abs(bearing - Math.atan2(qy, qx)); if (diff > Math.PI) diff = 2 * Math.PI - diff;
      const cost = diff - (qx && qy ? DIAG_BONUS : 0) - (qx === px0 && qy === py0 ? KEEP_BONUS : 0);
      if (cost < bd) { bd = cost; best = q; }
    }
    if (best < 0) break;
    const sx = S.cellX(L, best % COLS) - ox, sy = S.cellY(L, 0, (best / COLS) | 0) - oy; // the step on screen
    if (((tx - ox) * sx + (ty - oy) * sy) / Math.hypot(sx, sy) < STEP_AT * Math.hypot(sx, sy)) break;
    cells.push(best);
  }
  drag.plan = sim.plan(cells);
}
// the overpass under the finger (it lies on top, so it goes first): one of its points, or null
function deckAt(px, py) {
  for (const o of sim.overs.values()) for (const k of o.nodes) if (dist(k, px, py) < L.cs * 0.55) return k;
  return null;
}
function eraseAlong(a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (L.cs * 0.3)));
  for (let i = 1; i <= n; i++) { const k = roadNear(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, false, L.cs * 0.62), o = deckAt(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n); if (o !== null) erase.add(o); else if (k !== null && !sim.roads.get(k).fixed) erase.add(k); }
}
function applyTokenTool(px, py) {
  const kind = tool;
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
    if (b?.id === "look") { screen = "look"; lookAt = performance.now(); fingers.clear(); buildUi(); }
    if (b?.id === "menu") { screen = "start"; sim = null; buildUi(); }
    return;
  }
  if (screen === "look") {
    const b = ui.buttons.find((b) => hit(b, x, y));
    if (b?.id === "again") startGame(mode);
    else if (b?.id === "back") { screen = "over"; buildUi(); }
    else if (inMap(x, y)) fingers.set(e.pointerId, { x, y });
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
    else if (b.id === "fast") { fast = !fast; say(fast ? "מהירות כפולה" : "מהירות רגילה", 1.2); }
    else if (b.id === "undo") { if (sim.canUndo) { const t = sim.undo(); A.remove(); say(t === "erase" ? "המחיקה בוטלה" : "הכביש בוטל", 1.6); } else A.nope(); return; }
    else if (b.id === "road" || b.id === "erase") { tool = b.id; if (b.id === "erase" && tut?.step === 3) endTut(); }
    else if (b.count > 0) tool = b.id;
    else { say("אין עדיין — מקבלים בסוף שבוע"); A.nope(); }
    A.pluck();
    return;
  }
  if (!inMap(x, y)) return;
  held = true; ptr = { x, y };
  if (tool === "road") { const k = nearestAnchor(x, y, L.cs * 1.05) ?? cellAt(x, y); if (sim.footOwner.has(k) && !sim.isHouse(k)) { held = false; return; } drag = { cells: [k], plan: null }; drag.plan = sim.plan(drag.cells); }
  else if (tool === "erase") { erase = new Set(); const k = roadNear(x, y), o = deckAt(x, y); if (o !== null) erase.add(o); else if (k !== null && !sim.roads.get(k).fixed) erase.add(k); }
  else if (tool === "hwy") { const a = nearestAnchor(x, y, L.cs * 1.05) ?? cellAt(x, y); over = { a: sim.isHouse(a) ? cellAt(x, y) : a, b: null, x, y, ok: false }; }
  else applyTokenTool(x, y);
});
// zoom by f around a screen point, and keep the map within reach
function lookZoom(f, px, py) {
  const z = Math.min(110, Math.max(L.fit * 0.55, cam.z * f)), mx = (px - L.x0) / L.cs, my = (py - L.y0) / L.cs;
  cam.cx = mx + (cam.cx - mx) * (cam.z / z); cam.cy = my + (cam.cy - my) * (cam.z / z); cam.z = z;
  lookMove(0, 0);
}
function lookMove(dx, dy) {
  cam.cx = Math.min(COLS + 1, Math.max(-1, cam.cx - dx / cam.z)); cam.cy = Math.min(ROWS + 1, Math.max(-1, cam.cy - dy / cam.z));
  S.applyCamera(L, cam);
}
canvas.addEventListener("wheel", (e) => { if (screen === "look") { e.preventDefault(); lookZoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); } }, { passive: false });
canvas.addEventListener("pointermove", (e) => {
  if (screen === "look" && fingers.has(e.pointerId)) {
    const was = fingers.get(e.pointerId), now = { x: e.clientX, y: e.clientY }, other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, now);
    if (!other) lookMove(now.x - was.x, now.y - was.y);
    else {
      lookMove((now.x - was.x) / 2, (now.y - was.y) / 2);
      lookZoom(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(20, Math.hypot(was.x - other.x, was.y - other.y)), (now.x + other.x) / 2, (now.y + other.y) / 2);
    }
    return;
  }
  if (!held || screen !== "play" || paused) return;
  for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
    const np = { x: ev.clientX, y: ev.clientY };
    if (drag) advance(np.x, np.y);
    else if (erase) eraseAlong(ptr, np);
    else if (over) over = overTo(np.x, np.y);
    ptr = np;
  }
});
function overTo(x, y) { // the far end of the overpass: the nearest road, entrance or empty cell
  const n = nearestAnchor(x, y, L.cs * 0.95), b = n !== null && n < COLS * ROWS ? n : cellAt(x, y);
  return { a: over.a, b, x: S.cellX(L, keyX(b)), y: S.cellY(L, 0, keyY(b)), ok: !!sim.overPlan(over.a, b) };
}
function release(commit) {
  if (screen === "play" && commit && over && over.b !== null) {
    if (sim.buildOver(over.a, over.b)) { A.build(6); for (const k of [over.a, over.b]) fx.push({ type: "pop", x: keyX(k), y: keyY(k), age: 0 }); if (sim.inv.hwy < 1) tool = "road"; }
    else { say(sim.stepLen(over.a, over.b) < 2 ? "גוררים מנקודה אחת לאחרת, רחוקה יותר" : "שני הקצוות צריכים להיות על כביש או על אדמה פנויה"); A.nope(); }
  }
  over = null;
  if (screen === "play" && commit) {
    if (drag && drag.cells.length >= 2) { // a tap (no drag) never builds anything
      const head = drag.cells[drag.cells.length - 1];
      if (ptr && !sim.exists(head) && !sim.isPort(head)) { // finishing next to a road or an entrance joins it
        const a = nearestAnchor(ptr.x, ptr.y, L.cs * 0.95);
        if (a !== null && a !== head && sim.around(head).includes(a)) { drag.cells.push(a); drag.plan = sim.plan(drag.cells); }
      }
      const over = drag.plan.over.length > 0, river = drag.plan.over.some((k) => sim.world.river.has(k));
      const n = sim.buildStroke(drag.cells);
      drag.plan.ok.forEach((k) => fx.push({ type: "pop", x: k % COLS, y: (k / COLS) | 0, age: 0 }));
      if (n) A.build(Math.min(7, n));
      if (over) { say(river && sim.inv.bridges < 1 ? "כדי לחצות את הנחל צריך גשר" : "נגמר תקציב הכבישים — מחקו כביש או בטלו"); if (!n) A.nope(); }
    }
    if (erase && erase.size) {
      const ks = [...erase], at = new Map(ks.map((k) => [k, [keyX(k), keyY(k)]])), hwy0 = sim.inv.hwy, n = sim.eraseCells(ks);
      if (sim.inv.hwy > hwy0) { A.remove(); say("הכביש העילי חזר", 1.6); }
      ks.forEach((k) => fx.push({ type: "poof", x: at.get(k)[0], y: at.get(k)[1], age: 0 }));
      const m = ks[Math.floor(ks.length / 2)];
      if (n && sim.inv.hwy === hwy0) { fx.push({ type: "float", x: m % COLS, y: (m / COLS) | 0, text: "+" + n, good: true, age: 0 }); A.remove(); }
    }
  }
  drag = null; erase = null; ptr = null; held = false;
}
canvas.addEventListener("pointerup", (e) => { fingers.delete(e.pointerId); release(true); });
canvas.addEventListener("pointercancel", (e) => { fingers.delete(e.pointerId); release(false); });
window.addEventListener("keydown", (e) => { if (e.key === "p" && screen === "play") paused = !paused; if (e.key === "f" && screen === "play") fast = !fast; });

// ---- loop ---------------------------------------------------------------------------------------------------------------
function handleEvents() {
  for (const e of sim.events.splice(0)) {
    if (e.type === "deliver") { fx.push({ type: "deliver", x: e.x, y: e.y, n: e.n, age: 0 }); A.pluck(); }
    else if (e.type === "newBuilding") { const d = sim.B[e.i]; say((d.kind === "home" ? "יישוב חדש: " : "מקום חדש: ") + d.name, 2.5, S.cellY(L, 0, d.y) < L.H / 2); // on the half of the map where the new place is not
      fx.push({ type: "ring", x: d.x + d.w / 2 - 0.5, y: d.y + d.h / 2 - 0.5, age: 0 }); A.newDest(); }
    else if (e.type === "house") { const d = sim.B[e.i]; fx.push({ type: "pop", x: d.x, y: d.y, age: 0 }); }
    else if (e.type === "full") say("כל המקומות נפתחו. מעכשיו הביקוש רק עולה!", 4);
    else if (e.type === "armed") { if (tut && tut.step === 0) { tut.step = 1; tut.t = 0; } A.pluck(); }
    else if (e.type === "over") {
      A.over(); overAt = performance.now();
      if (sim.delivered > best(mode)) localStorage.setItem("roads_best_" + mode, String(sim.delivered));
      screen = "over"; buildUi();
    }
  }
  if (sim.pendingCards && screen === "play") { screen = "upgrade"; drag = null; erase = null; held = false; ptr = null; buildUi(); }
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
    const tg = S.cameraTarget(sim, L, cam.z), k = 1 - Math.exp(-dt / 2);
    if (!held) { // the map never moves under a finger
      cam.cx += (tg.cx - cam.cx) * k; cam.cy += (tg.cy - cam.cy) * k;
      cam.z += (tg.z - cam.z) * k; // together with the pan, so no place ever slides out of sight
    }
    S.applyCamera(L, cam); sim.viewRect = S.viewRect(L);
    for (let i = fast ? 2 : 1; i > 0; i--) { sim.update(dt); handleEvents(); if (screen !== "play") break; }
    const worst = Math.max(0, ...sim.alarm.values()); // the clock ticks while a ring is filling, faster near the end
    if (worst && screen === "play") { tickIn -= dt; if (tickIn <= 0) { A.tick(worst); tickIn = 0.95 - 0.7 * worst; } } else tickIn = 0;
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
  if (sim && (screen === "play" || screen === "upgrade" || screen === "look")) { buildUi(); }
  R.begin();
  if (screen === "start") S.drawStart(L, ui, now);
  else {
    S.drawMap(sim, L, st, fx, now, ui, screen === "upgrade" || paused);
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
  choose: (i) => { sim.choose(sim.pendingCards[i]); screen = "play"; buildUi(); },
  skipTut: () => endTut(),
  setTool: (t) => { tool = t; },
  get ui() { return ui; }, get cam() { return cam; }, get drag() { return drag; },
  ff: (sec) => { for (let t = 0; t < sec && screen === "play"; t += 0.05) { sim.update(0.05); handleEvents(); if (sim.pendingCards) break; } },
  snapCamera: () => { sim.viewRect = null; cam = S.cameraTarget(sim, L); S.applyCamera(L, cam); },
};
