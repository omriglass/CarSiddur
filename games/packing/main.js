import { T } from "./strings.js";
import { A } from "./audio.js";
import { check, reach, byId, cellsOf, rotCells, driverOk, fussyBad, seatsOf, stackLevel, goalOk, fullOk, openCells, toggleReason, searchFor, groupsOf, TY, CELL } from "./rules.js";
import { loadData, buildLevels, endlessLevel } from "./levels.js";
import { Parts, S, makeView, tfOf, addFigure, addLuggage, INK, ACCENT, BAD, GREY, PAPER } from "./render.js";
import { buildScene, fitView, seatNear, trunkCellAt, foldCenter, trailerCenter, trailerY0, cellOrigin, doorSpots, FLOOR_Z, LUGGAGE_Z } from "./carview.js";

const $ = (id) => document.getElementById(id);
const cv = $("cv"), ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1;
let levels = [], fleet = [], dataMode = "made";
let cur = null;           // the level being played
let view = null, trayInfo = null, dirty = true, lastNow = 0;
let drag = null, bounce = null, anims = {}, flash = null, msgTimer = 0, foldAnim = {}, tok = {};
const store = {
  get stars() { try { return JSON.parse(localStorage.getItem("packing.stars3") || "{}"); } catch (e) { return {}; } },
  get seen() { try { return JSON.parse(localStorage.getItem("packing.seen3") || "[]"); } catch (e) { return []; } },
  markSeen(ks) { const a = new Set(this.seen); ks.forEach((k) => a.add(k)); localStorage.setItem("packing.seen3", JSON.stringify([...a])); },
  setStar(id, n) { const s = this.stars; if ((s[id] || 0) < n) { s[id] = n; localStorage.setItem("packing.stars3", JSON.stringify(s)); } },
  get endless() { return Number(localStorage.getItem("packing.endless3") || 1); },
  set endless(n) { localStorage.setItem("packing.endless3", String(n)); },
};

// ---------------------------------------------------------------- text helpers
const starSvg = (on) => `<svg viewBox="0 0 24 24"><path d="M12 2.8l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.6 6.1 20.8l1.2-6.5L2.5 9.7l6.6-.9z" fill="${on ? "#1f56ff" : "#fffdf6"}" stroke="#16140f" stroke-width="2" stroke-linejoin="round"/></svg>`;
const starsHtml = (n) => `<span class="stars">${[0, 1, 2].map((i) => starSvg(i < n)).join("")}</span>`;
function summaryOf(level) {
  const n = { adult: 0, childSeat: 0, booster: 0, luggage: 0 };
  for (const i of level.items) n[i.type]++;
  const parts = [];
  for (const k of ["adult", "childSeat", "booster", "luggage"]) if (n[k]) parts.push(n[k] === 1 && k !== "adult" ? T.sum[k][0] : `${n[k]} ${T.sum[k][n[k] === 1 ? 0 : 1]}`);
  return parts.join(", ");
}
const labelLines = (it) => {
  if (it.type === "adult") return it.build === "wide" ? [T.adult, T.wide] : it.build === "slim" ? [T.adult, T.slim] : it.drives === false ? [T.adult, T.adultNoDrive] : [T.adult];
  if (it.type === "childSeat") return it.fussy ? [T.childSeat, T.fussy] : [T.childSeat];
  if (it.type === "booster") return it.fussy ? [T.booster, T.fussy] : [T.booster];
  return it.half ? [T.luggage, T.flat] : [T.luggage];
};
const orderW = (i) => ({ luggage: 0, childSeat: 2, booster: 3, adult: 4 }[i.type]) * 2 + (i.type === "adult" && i.drives !== false && !i.build ? 1 : 0);

// ---------------------------------------------------------------- level select
function renderSelect() {
  const stars = store.stars;
  const total = levels.length * 3, got = levels.reduce((a, l) => a + (stars[l.id] || 0), 0);
  let h = `<div class="brand"><span class="stepdot">1</span><h1>${T.title}</h1></div>
    <p class="sub">${got}/${total} כוכבים</p>`;
  let tier = -1;
  for (const l of levels) {
    if (l.tier !== tier) { if (tier >= 0) h += "</div>"; tier = l.tier; h += `<div class="tier"><span class="stepdot" style="width:30px;height:30px;font-size:16px;border-width:2.5px">${tier + 1}</span>${T.tiers[tier]}</div><div class="grid">`; }
    h += `<button class="tile" data-i="${l.num - 1}" aria-label="${T.level(l.num)}"><b>${l.num}</b>${starsHtml(stars[l.id] || 0)}</button>`;
  }
  h += `</div><button class="wide" id="go-endless"><span>${T.endless}</span><span>${T.endlessLevel(store.endless)}</span></button>`;
  $("select").innerHTML = h;
  $("select").querySelectorAll(".tile").forEach((b) => b.addEventListener("click", () => { A.unlock(); openLevel(levels[Number(b.dataset.i)]); }));
  $("go-endless").addEventListener("click", () => { A.unlock(); openLevel(endlessLevel(store.endless, fleet)); });
}
function showSelect() {
  cur = null; $("win").hidden = true; $("play").hidden = true; $("select").hidden = false; renderSelect(); $("select").scrollTop = 0;
}

// ---------------------------------------------------------------- play state
const snapshot = () => ({ pl: JSON.parse(JSON.stringify(cur.pl)), rot: { ...cur.rot }, folded: [...cur.folded] });
const pushHist = () => cur.hist.push(snapshot());
const bump = () => { cur.ver++; dirty = true; };
function openLevel(level) {
  const car = level.cars[0];
  cur = { level, items: level.items, ib: byId(level.items), carIdx: 0, car, pl: {}, folded: new Set(), hist: [], sel: null, wrong: 0, moves: 0, undos: 0, state: "play", hintKey: null, rot: {}, hintFold: null, menu: null, stuck: false, ver: 0, valKey: "", val: null };
  anims = {}; foldAnim = {}; tok = {}; flash = null; drag = null;
  for (const i of level.items) if (i.type === "luggage") cur.rot[i.id] = 0;
  cur.fits = level.cars.map((c) => solvable(c, level.items, new Set(), {}));
  $("select").hidden = true; $("play").hidden = false; $("win").hidden = true;
  $("num").textContent = level.group === "E" ? "∞" : level.num; $("ttl").textContent = level.group === "E" ? T.endless : T.levelWord;
  const chips = $("chips");
  chips.hidden = level.cars.length < 2;
  chips.innerHTML = level.cars.map((c, i) => `<button data-c="${i}" aria-pressed="${i === 0}">${c.name}</button>`).join("");
  chips.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { A.pick(); switchCar(Number(b.dataset.c)); }));
  baseMsg(); relayout(); updateButtons(); bump();
}
function solvable(car, items, folded, pl) {
  const s = searchFor(car, items); s.incomplete = false; s.cap = s.nodes + 80000;
  return s.alive(pl, folded);
}
function switchCar(i) {
  if (!cur || cur.carIdx === i) return;
  cur.carIdx = i; cur.car = cur.level.cars[i]; cur.pl = {}; cur.folded = new Set(); cur.hist = []; cur.sel = null; cur.state = "play"; cur.hintKey = null; cur.menu = null; cur.stuck = false; anims = {}; foldAnim = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  $("chips").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.c) === i)));
  say(`${cur.car.name}`, "info"); relayout(); updateButtons(); bump();
}
function baseMsg() {
  const l = cur.level;
  const seen = store.seen, fresh = (l.intro || []).find((k) => !seen.includes(k));
  const first = l.num <= 2 && l.group !== "E";
  if (cur.stuck) { say(T.stuckMsg, "info", true); return; }
  say(fresh ? T.intro[fresh] : first ? T.goal : `${l.cars.length > 1 ? T.pickCar : T.goal}`, "info", true);
}
function say(text, kind = "info", sticky = false) {
  const m = $("msg"); m.textContent = text; m.className = kind === "info" ? "" : kind;
  clearTimeout(msgTimer);
  if (kind === "bad" || (kind === "good" && !sticky)) msgTimer = setTimeout(() => { if (cur && cur.state !== "done") baseMsg(); }, kind === "bad" ? 4600 : 5000);
}
const unplaced = () => cur.items.filter((i) => !cur.pl[i.id]).sort((a, b) => orderW(a) - orderW(b) || (a.id < b.id ? -1 : 1));
const plWithout = (id) => { const p = { ...cur.pl }; delete p[id]; return p; };
const chk = (item, target) => check(cur.car, cur.ib, cur.pl, cur.folded, item, target) || reach(cur.car, cur.ib, cur.pl, cur.folded, item, target);
const errText = (err) => { const m = T.msg[err.code]; return typeof m === "function" ? m(err.n) : m; };

function targetOfLuggage(item, cell) {
  const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
  const w = Math.max(...cells.map((c) => c[0])) + 1, h = Math.max(...cells.map((c) => c[1])) + 1;
  return { t: "trunk", ax: cell.cx - Math.floor((w - 1) / 2), ay: cell.cy - Math.floor((h - 1) / 2), rot };
}
function seatTarget(item, seat) {
  if (item.build !== "wide" || seat.id === cur.car.frontPass) return { t: "seat", seat: seat.id };
  const cand = [];
  const nbs = seat.nb.map((i) => cur.car.seats.find((q) => q.id === i));
  const right = nbs.find((q) => q.x > seat.x), left = nbs.find((q) => q.x < seat.x);
  if (right) cand.push({ t: "seat", seat: seat.id, seat2: right.id });
  if (left) cand.push({ t: "seat", seat: left.id, seat2: seat.id });
  if (!cand.length) return { t: "seat", seat: seat.id };
  return cand.find((c) => !chk(item, c)) || cand[0];
}
const seatOf = (id) => cur.car.seats.find((s) => s.id === id);
const worldOfDoor = (kind, side) => { const d = doorSpots(cur.car); return kind === 3 ? { x: d.trunk.x, y: d.trunk.y } : { x: side === "L" ? -2.3 : 2.3, y: kind === 1 ? d.front.y : d.back.y }; };
// what to draw when a move is refused for a blocked way in: the door, the blocker, the target
function pathFlash(err, target, item) {
  const car = cur.car, f = { until: performance.now() + 1700, bad: new Set(err.blockers || []), doors: new Set(), paths: [], seats: [], cells: [], trailer: false };
  const tc = (x, y) => { const [wx, wy] = cellOrigin(car, x, y); return { x: wx + car.trunk.cell / 2, y: wy + car.trunk.cell / 2 }; };
  if (err.code === "rowBlocked") {
    const ts = seatsOf(target).map(seatOf); f.t = "seat"; f.seats = ts.map((s) => s.id);
    const tgt = ts[0];
    for (const sid of err.seatIds) {
      const q = seatOf(sid), side = q.x < 0 ? "L" : "R";
      f.doors.add("2" + side);
      f.paths.push([worldOfDoor(2, side), { x: q.x, y: q.y }, { x: tgt.x, y: tgt.y }]);
    }
  } else if (err.code === "trunkBlocked") {
    f.doors.add("3M");
    const [cx, cy] = err.cell;
    f.cells = cellsOf(item, target);
    const pts = [worldOfDoor(3)];
    for (const id of err.blockers) { const p = cur.pl[id]; const c = cellsOf(cur.ib[id], p).find(([x]) => x === cx) || cellsOf(cur.ib[id], p)[0]; pts.push(tc(c[0], c[1])); }
    pts.push(tc(cx, cy)); f.paths.push(pts);
  } else if (err.code === "trailerBlocks") {
    f.doors.add("3M"); f.trailer = true; f.cells = cellsOf(item, target);
    const c = trailerCenter(car); f.paths.push([worldOfDoor(3), { x: c.x, y: c.y }, tc(err.cell[0], err.cell[1])]);
  }
  return f;
}
function attempt(id, target) {
  const item = cur.ib[id];
  if (cur.pl[id]) return false;
  const err = chk(item, target);
  if (err) {
    cur.wrong++;
    let txt = errText(err);
    if (cur.level.cars.length > 1 && !cur.fits[cur.carIdx]) { const j = cur.fits.findIndex(Boolean); if (j >= 0) txt += ` · ${T.msg.otherCar(cur.level.cars[j].name)}`; }
    say(txt, "bad"); A.no();
    if (err.door) flash = pathFlash(err, target, item);
    else if (target.t === "trunk") flash = { t: "cells", cells: cellsOf(item, target).filter(([x, y]) => y >= 0), bad: new Set(), doors: new Set(), paths: [], until: performance.now() + 900 };
    else flash = { t: "seat", seats: seatsOf(target), bad: new Set(), doors: new Set(), paths: [], until: performance.now() + 900 };
    bounce = { id, t0: performance.now() };
    cur.sel = id; bump(); updateButtons();
    return false;
  }
  pushHist();
  cur.pl[id] = target.t === "trunk" ? { ...target, z: stackLevel(cur.car, cur.ib, plWithout(id), item, target) } : target; cur.moves++;
  if (target.t === "trunk") cur.rot[id] = target.rot;
  anims[id] = { t0: performance.now(), type: "drop" };
  cur.sel = null; cur.hintKey = null; cur.hintFold = null; cur.menu = null; A.drop();
  if (cur.state === "play") baseMsg();
  after();
  return true;
}
function setFoldAnim(gid, to) { foldAnim[gid] = { t0: performance.now(), to }; }
function toggleFold(gid) {
  const why = toggleReason(cur.car, cur.ib, cur.pl, cur.folded, gid);
  if (why) {
    say(T.msg[why], "bad"); A.no();
    flash = { t: "none", fold: gid, bad: new Set(), doors: new Set(), paths: [], until: performance.now() + 900 }; bump(); return false;
  }
  pushHist();
  const on = !cur.folded.has(gid);
  if (on) cur.folded.add(gid); else cur.folded.delete(gid);
  setFoldAnim(gid, on);
  cur.hintFold = null; cur.menu = null; A.turn(); if (cur.state === "play") baseMsg();
  after();
  return true;
}
// after any change: win check, stuck check
function after() {
  updateButtons(); bump();
  const lv = cur;
  cur.stuck = false;
  if (goalOk(cur.car, cur.items, cur.ib, cur.pl, cur.folded)) { cur.state = "done"; setTimeout(() => { if (cur === lv) finish(); }, 750); return; }
  if (cur.items.every((i) => cur.pl[i.id]) && !fullOk(cur.car, cur.ib, cur.pl, cur.folded) && !(driverOk(cur.car, cur.ib, cur.pl) === false)) say(T.notFull, "info", true);
  setTimeout(() => { if (cur !== lv || lv.state !== "play") return; const ok = solvable(cur.car, cur.items, cur.folded, cur.pl); const s = searchFor(cur.car, cur.items); lv.stuck = !ok && !s.incomplete; if (lv.stuck) say(T.stuckMsg, "info", true); updateButtons(); dirty = true; }, 30);
}
function finish() {
  if (!cur) return;
  const l = cur.level;
  const got = [true, cur.wrong === 0, cur.undos === 0 && !cur.restarts];
  const stars = got.filter(Boolean).length;
  cur.state = "done"; store.setStar(l.id, stars); store.markSeen(l.intro || []);
  if (l.group === "E") store.endless = Math.max(store.endless, l.num + 1);
  A.chime(); say(T.allIn, "good", true);
  const next = l.group === "E" ? "e" : levels[l.num] ? "n" : "";
  const w = $("win");
  w.innerHTML = `<div class="card"><div class="stepdot">${l.group === "E" ? "∞" : l.num}</div><h2>${T.solved}</h2>
    ${got.map((g, i) => `<div class="row ${g ? "pop" : "off"}" style="animation-delay:${i * 0.25}s">${starSvg(g).replace("<svg", `<svg style="animation-delay:${0.25 + i * 0.3}s"`)}<span>${T.stars[i]}</span></div>`).join("")}
    <div class="btns">${next ? `<button class="btn primary" id="w-next">${T.next}</button>` : ""}${stars < 3 ? `<button class="btn" id="w-again">${T.again}</button>` : ""}<button class="btn" id="w-list">${T.back}</button></div></div>`;
  w.hidden = false;
  got.forEach((g, i) => { if (g) setTimeout(() => A.star(), 350 + i * 300); });
  $("w-list").onclick = () => showSelect();
  if ($("w-again")) $("w-again").onclick = () => openLevel(l.group === "E" ? l : levels[l.num - 1]);
  if ($("w-next")) $("w-next").onclick = () => openLevel(l.group === "E" ? endlessLevel(store.endless, fleet) : levels[l.num]);
}

// ---------------------------------------------------------------- actions
function updateButtons() {
  if (!cur) return;
  $("b-undo").disabled = !cur.hist.length;
  $("snd").style.opacity = A.muted ? 0.35 : 1;
  const acts = $("acts"); let h = "";
  const sel = cur.sel && cur.ib[cur.sel];
  if (cur.stuck) h += `<button class="btn primary" id="a-stuck">${T.stuck}</button>`;
  if (sel && sel.type === "luggage" && !cur.pl[sel.id]) h += `<button class="btn" id="a-rot">${T.rotate}</button>`;
  acts.innerHTML = h;
  if ($("a-rot")) $("a-rot").onclick = rotateSel;
  if ($("a-stuck")) $("a-stuck").onclick = undo;
}
function rotateSel() {
  const id = cur.sel; if (!id || cur.pl[id]) return;
  cur.rot[id] = ((cur.rot[id] || 0) + 1) % 4; A.turn(); bump();
}
function restore(h) {
  const old = cur.folded;
  cur.pl = h.pl; cur.rot = h.rot; cur.folded = new Set(h.folded);
  for (const g of groupsOf(cur.car)) if (old.has(g.id) !== cur.folded.has(g.id)) setFoldAnim(g.id, cur.folded.has(g.id));
}
function undo() {
  if (!cur || !cur.hist.length || cur.state === "done") return;
  restore(cur.hist.pop()); cur.sel = null; cur.menu = null; cur.undos++; cur.state = "play"; cur.stuck = false; A.pick(); baseMsg(); updateButtons(); bump(); after2();
}
function after2() { const lv = cur; setTimeout(() => { if (cur !== lv) return; const ok = solvable(cur.car, cur.items, cur.folded, cur.pl); const s = searchFor(cur.car, cur.items); lv.stuck = !ok && !s.incomplete; if (lv.stuck) say(T.stuckMsg, "info", true); updateButtons(); dirty = true; }, 30); }
function restart() {
  if (!cur) return;
  cur.pl = {}; cur.folded = new Set(); cur.hist = []; cur.sel = null; cur.wrong = 0; cur.moves = 0; cur.undos = 0; cur.restarts = (cur.restarts || 0) + 1; cur.state = "play"; cur.stuck = false; cur.menu = null; anims = {}; foldAnim = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  A.pick(); baseMsg(); updateButtons(); bump();
}
function hint() {
  if (!cur || cur.state === "done") return;
  const s = searchFor(cur.car, cur.items); s.incomplete = false; s.cap = s.nodes + 80000;
  const moves = s.plan(cur.pl, cur.folded);
  if (!moves || !moves.length) {
    if (cur.level.cars.length > 1) { const j = cur.level.cars.findIndex((c, i) => i !== cur.carIdx && cur.fits[i]); if (j >= 0) { say(T.msg.otherCar(cur.level.cars[j].name), "info"); return; } }
    say(cur.stuck || !moves ? T.stuckMsg : T.noMove, "info"); return;
  }
  const m = moves[0];
  if (m.k === "toggle") { cur.hintFold = { id: m.g, until: performance.now() + 4500 }; A.pick(); say(T.hintFold, "info"); bump(); return; }
  cur.sel = m.id; cur.hintKey = { id: m.id, target: m.target, until: performance.now() + 4500 };
  if (cur.ib[m.id].type === "luggage") cur.rot[m.id] = m.target.rot || 0;
  A.pick(); say(T.hintLine, "info"); updateButtons(); bump();
}

// ---------------------------------------------------------------- layout & drawing
function relayout() {
  const r = $("stage").getBoundingClientRect();
  W = Math.round(r.width); H = Math.round(r.height); DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * DPR; cv.height = H * DPR;
  if (!cur) return;
  const n = cur.items.length;
  ctx.font = `800 16px ${FONT}`;
  const maxW = Math.max(...cur.items.flatMap((i) => labelLines(i)).map((l) => ctx.measureText(l).width), 44);
  const cols = Math.max(3, Math.min(6, Math.floor((W - 16) / (maxW + 10))));
  const cellW = Math.min(92, (W - 16) / cols);
  const rows = Math.ceil(n / cols), two = cur.items.some((i) => labelLines(i).length > 1);
  const cellH = rows >= 3 ? (two ? 76 : 62) : two ? 94 : 78;
  const trayH = rows * cellH + 26;
  trayInfo = { cols, cellW, cellH, rows, top: H - trayH, h: trayH, x0: (W - cols * cellW) / 2, compact: rows >= 3 };
  $("acts").style.bottom = trayH + 8 + "px";
  view = fitView(cur.car, 0, 28, W, trayInfo.top - 28 - 4, 10);
  tok = {}; dirty = true;
}
const trayPos = (i) => { const col = i % trayInfo.cols, row = Math.floor(i / trayInfo.cols); return { x: W - trayInfo.x0 - (col + 0.5) * trayInfo.cellW, y: trayInfo.top + 28 + row * trayInfo.cellH, w: trayInfo.cellW, h: trayInfo.cellH }; };

function animOf(id, now) {
  const a = anims[id], base = { dz: 0, dx: 0, sz: 1, sxy: 1 };
  if (!a) return base;
  const t = (now - a.t0) / (a.type === "drop" ? 460 : 480);
  if (t >= 1) { delete anims[id]; return base; }
  if (a.type === "drop") {
    const u = 1 - t; base.dz = 0.7 * u * u * u;
    if (t > 0.6) { const k = Math.sin(Math.PI * (t - 0.6) / 0.4); base.sz = 1 - 0.14 * k; base.sxy = 1 + 0.05 * k; }
  } else base.dx = 0.14 * Math.sin(t * 34) * (1 - t);
  return base;
}
const foldK = (gid, now) => {
  const a = foldAnim[gid];
  if (!a) return cur.folded.has(gid) ? 1 : 0;
  const p = (now - a.t0) / 480;
  if (p >= 1) { delete foldAnim[gid]; return a.to ? 1 : 0; }
  return a.to ? p : 1 - p;
};

function drawToken(item, cx, cy, s, st) {
  const P = new Parts();
  const style = st || "paper";
  if (item.type === "luggage") {
    const cells = rotCells(item.cells, cur.rot[item.id] || 0);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    const sc = Math.min(s, 44 / Math.max(wU, hU * 0.9 + 0.45));
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0), item, cur.rot[item.id] || 0, item.alt && style === "paper" ? S.grey : S[style]);
    P.draw(ctx, makeView(cx, cy, sc));
  } else {
    addFigure(P, tfOf(0, 0, 0), item.type, style, { build: item.build, fussy: item.fussy }); P.draw(ctx, makeView(cx, cy + 14, s * (item.build === "wide" ? 0.85 : 1)));
  }
}
const FONT = 'system-ui, "Rubik", "Assistant", "Noto Sans Hebrew", "Arial Hebrew", sans-serif';
function drawText(text, x, y, size = 16, color = INK, align = "center") {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.direction = "rtl"; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function dashRect(x, y, w, h, color, lw = 2.5) {
  ctx.setLineDash([6, 5]); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); ctx.setLineDash([]);
}
function arrowHead(x, y, a, color, n = 13) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - n * Math.cos(a - 0.45), y - n * Math.sin(a - 0.45)); ctx.lineTo(x - n * Math.cos(a + 0.45), y - n * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
}
function dashedArrow(x0, y0, x1, y1, color) {
  const mx = (x0 + x1) / 2 + (x1 > x0 ? -1 : 1) * 40, my = (y0 + y1) / 2;
  ctx.save(); ctx.setLineDash([9, 7]); ctx.lineWidth = 3.4; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); ctx.setLineDash([]);
  arrowHead(x1, y1, Math.atan2(y1 - my, x1 - mx), color, 15); ctx.restore();
}
function polyArrow(pts, color) {
  const ps = pts.map((p) => view.p(p.x, p.y, FLOOR_Z + 0.3));
  ctx.save(); ctx.setLineDash([9, 7]); ctx.lineWidth = 4.2; ctx.strokeStyle = color; ctx.lineCap = "round"; ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.setLineDash([]);
  const a = ps[ps.length - 2], b = ps[ps.length - 1]; arrowHead(b.x, b.y, Math.atan2(b.y - a.y, b.x - a.x), color, 16); ctx.restore();
}
// doors and the trunk door: numbered markers with a dashed arrow showing the way in (assembly-manual style)
function drawDoors(active, bad) {
  const car = cur.car, d = doorSpots(car);
  const marks = [[1, "L", -2.3, d.front.y], [1, "R", 2.3, d.front.y], [2, "L", -2.3, d.back.y], [2, "R", 2.3, d.back.y], [3, "M", d.trunk.x, d.trunk.y]];
  for (const [kind, side, x, y] of marks) {
    const isBad = bad.has(kind + side), on = active.has(kind) && !isBad;
    const col = isBad ? BAD : on ? ACCENT : INK;
    const q = view.p(x, y, FLOOR_Z + 0.2);
    const inner = kind === 3 ? view.p(x, y + 0.85, FLOOR_Z + 0.2) : view.p(x < 0 ? x + 0.8 : x - 0.8, y, FLOOR_Z + 0.2);
    const a = Math.atan2(inner.y - q.y, inner.x - q.x);
    ctx.save(); ctx.setLineDash([7, 5]); ctx.lineWidth = isBad || on ? 3.6 : 2.6; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(q.x + Math.cos(a) * 14, q.y + Math.sin(a) * 14); ctx.lineTo(inner.x, inner.y); ctx.stroke(); ctx.setLineDash([]);
    arrowHead(inner.x, inner.y, a, col, 12); ctx.restore();
    ctx.beginPath(); ctx.arc(q.x, q.y, 13, 0, 7); ctx.fillStyle = isBad ? BAD : on ? ACCENT : PAPER; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = INK; ctx.stroke();
    drawText(String(kind), q.x, q.y + 1, 16, isBad || on ? "#fff" : INK);
  }
}
function menuRect(gid) {
  const car = cur.car;
  let w3, kind;
  if (gid === "tr") { const c = trailerCenter(car); w3 = view.p(c.x, c.y, FLOOR_Z + 0.4); kind = cur.folded.has("tr") ? T.unhitch : T.hitch; }
  else { const g = car.fold.find((q) => q.id === gid), c = foldCenter(car, g); w3 = view.p(c.x, c.y, FLOOR_Z + 1.1); kind = cur.folded.has(gid) ? T.unfold : T.fold; }
  ctx.font = `800 20px ${FONT}`;
  const w = Math.max(104, ctx.measureText(kind).width + 32), h = 46;
  const x = Math.max(6, Math.min(W - w - 6, w3.x - w / 2)), y = Math.max(32, w3.y - 34 - h / 2);
  return { x, y, w, h, label: kind, gid };
}
function drawMenu() {
  if (!cur.menu) return;
  const m = menuRect(cur.menu.gid);
  ctx.beginPath(); ctx.roundRect(m.x, m.y, m.w, m.h, 12); ctx.fillStyle = ACCENT; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  drawText(m.label, m.x + m.w / 2, m.y + m.h / 2 + 1, 20, "#fff");
}

function validFor(item) {
  const key = cur.sel + "|" + cur.ver + "|" + (cur.rot[item.id] || 0);
  if (cur.valKey === key) return cur.val;
  const out = { seats: [], cells: [] };
  const car = cur.car;
  if (item.type === "luggage") {
    const ok = new Set(), rows = [...Array(car.trunk.gridRows).keys()]; if (car.trailer) rows.push(TY, TY + 1);
    for (const y of rows) for (let x = 0; x < car.trunk.cols; x++) { const t = { t: "trunk", ax: x, ay: y, rot: cur.rot[item.id] || 0 }; if (!chk(item, t)) cellsOf(item, t).forEach((c) => ok.add(c.join(","))); }
    out.cells = [...ok].map((k) => k.split(",").map(Number));
  } else for (const s of car.seats) if (!chk(item, seatTarget(item, s))) out.seats.push(s.id);
  cur.valKey = key; cur.val = out;
  return out;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!cur) return;
  const dt = Math.min(64, now - (lastNow || now)); lastNow = now;
  const moving = Object.keys(anims).length || Object.keys(foldAnim).length || bounce || drag || flash || cur.hintKey || cur.hintFold;
  if (!dirty && !moving && !tokMoving) return;
  dirty = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const car = cur.car;
  const selItem = cur.sel && !cur.pl[cur.sel] ? cur.ib[cur.sel] : null;
  const val = selItem ? validFor(selItem) : { seats: [], cells: [] };
  if (flash && now > flash.until) flash = null;
  if (cur.hintKey && now > cur.hintKey.until) cur.hintKey = null;
  if (cur.hintFold && now > cur.hintFold.until) cur.hintFold = null;
  const st = {
    pl: cur.pl, items: cur.ib, sel: cur.sel, anim: (id) => animOf(id, now), fk: (gid) => foldK(gid, now),
    validSeats: cur.hintKey ? [] : val.seats, trunkCells: cur.hintKey ? [] : val.cells, flash,
    bad: flash && flash.bad ? flash.bad : new Set(), badTrailer: !!(flash && flash.trailer), menuGroup: cur.menu && cur.menu.gid !== "tr" ? cur.menu.gid : (cur.hintFold && cur.hintFold.id !== "tr" ? cur.hintFold.id : null),
    hint: cur.hintKey ? cur.hintKey.target : null, hintItem: cur.hintKey ? cur.ib[cur.hintKey.id] : null, preview: drag && drag.preview ? drag.preview : null,
  };
  buildScene(car, st).draw(ctx, view);
  const active = new Set(selItem ? (selItem.type === "luggage" ? [3] : [1, 2]) : []);
  drawDoors(active, flash && flash.doors ? flash.doors : new Set());
  if (flash && flash.paths) for (const p of flash.paths) polyArrow(p, BAD);
  if (car.trailer && !cur.folded.has("tr") && !foldAnim.tr) {
    const t = car.trunk, y0 = trailerY0(car), x0 = t.x0 + t.cell, w = 2 * t.cell;
    const cs = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + w], [x0, y0 + w]].map(([x, y]) => view.p(x, y, FLOOR_Z));
    ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 2.4; ctx.strokeStyle = "#8d887a"; ctx.beginPath(); cs.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y))); ctx.closePath(); ctx.stroke(); ctx.restore();
    const q = view.p(0, y0 + t.cell, FLOOR_Z); drawText(T.trailer, q.x, q.y, 16, "#6a655a");
  }
  if (cur.hintFold && (cur.hintFold.id)) { /* highlight is drawn in the scene */ }
  // car name and feature tags
  drawText(car.name, W - 12, 14, 21, INK, "right");
  let tx = W - 12 - ctx.measureText(car.name).width - 12;
  const tags = []; tags.push(car.largeTrunk ? T.carTrunk : T.smallTrunk); if (car.towHitch) tags.push(T.carHitch);
  ctx.font = `800 16px ${FONT}`;
  for (const g of tags) {
    const w = ctx.measureText(g).width + 14;
    ctx.beginPath(); ctx.roundRect(tx - w, 3, w, 24, 6); ctx.fillStyle = car.largeTrunk || g === T.carHitch ? PAPER : GREY; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    drawText(g, tx - 7, 15, 16, INK, "right"); tx -= w + 6;
  }
  // marks above seated people
  const occ = new Set(); for (const p of Object.values(cur.pl)) if (p.t === "seat") seatsOf(p).forEach((s) => occ.add(s));
  const bad = new Set(fussyBad(car, cur.ib, cur.pl));
  for (const [id, p] of Object.entries(cur.pl)) {
    const it = cur.ib[id];
    if (p.t !== "seat") continue;
    const ss = seatsOf(p).map((i) => car.seats.find((x) => x.id === i)); const cx = ss.reduce((a, s) => a + s.x, 0) / ss.length, cy = ss.reduce((a, s) => a + s.y, 0) / ss.length;
    if (it.type === "adult" && it.drives === false) {
      const q = view.p(cx + 0.45, cy, FLOOR_Z + 1.3);
      ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, 7); ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(q.x - 7, q.y + 7); ctx.lineTo(q.x + 7, q.y - 7); ctx.lineWidth = 2.4; ctx.stroke();
    }
    const row = seatOf(p.seat).row;
    if (bad.has(id) && car.seats.filter((s) => s.row === row).every((s) => occ.has(s.id))) { const q = view.p(cx + 0.4, cy, FLOOR_Z + 1.25); ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, 7); ctx.fillStyle = BAD; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); drawText("!", q.x, q.y + 1, 15, "#fff"); }
  }
  if (!car.largeTrunk) { const t = car.trunk; const q = view.p(0, t.y0 + t.cell + ((t.rows - 1) * t.cell) / 2, FLOOR_Z + 0.14); drawText("✕", q.x, q.y, 22); }
  drawMenu();
  // tray
  const ti = trayInfo;
  ctx.fillStyle = "#ece8da"; ctx.fillRect(0, ti.top, W, ti.h);
  ctx.setLineDash([8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(0, ti.top + 1); ctx.lineTo(W, ti.top + 1); ctx.stroke(); ctx.setLineDash([]);
  drawText(T.waiting, W - 12, ti.top + 15, 16, INK, "right");
  const list = unplaced();
  tokMoving = false;
  list.forEach((it, i) => {
    const p = trayPos(i);
    let t = tok[it.id];
    if (!t) t = tok[it.id] = { x: p.x, y: p.y, l: 0 };
    const k = 1 - Math.exp(-dt / 70);
    t.x += (p.x - t.x) * k; t.y += (p.y - t.y) * k; t.l += ((cur.sel === it.id ? 1 : 0) - t.l) * k;
    if (Math.abs(p.x - t.x) > 0.4 || Math.abs(p.y - t.y) > 0.4 || Math.abs((cur.sel === it.id ? 1 : 0) - t.l) > 0.02) tokMoving = true; else { t.x = p.x; t.y = p.y; t.l = cur.sel === it.id ? 1 : 0; }
    const isDrag = drag && drag.id === it.id && drag.moved;
    const selected = cur.sel === it.id;
    let dx = 0;
    if (bounce && bounce.id === it.id) { const tt = (now - bounce.t0) / 480; if (tt >= 1) bounce = null; else dx = 12 * Math.sin(tt * 36) * (1 - tt); }
    const cx = t.x + dx, cy = t.y;
    if (selected && !isDrag) dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h + 1, ACCENT, 3);
    if (isDrag) dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h - 4, "#a8a392", 2);
    else {
      const lines = labelLines(it);
      drawToken(it, cx, cy + (ti.compact ? 22 : 44) - 6 * t.l, ti.compact ? 36 : 40, selected ? "sel" : "paper");
      lines.forEach((ln, kk) => drawText(ln, cx, cy + p.h - 11 - (lines.length - 1 - kk) * 18, 16, selected ? ACCENT : INK));
    }
  });
  if (!list.length && cur.state === "play") drawText("✓", W / 2, ti.top + ti.h / 2 + 8, 34);
  if (selItem && !drag) {
    const i = list.findIndex((q) => q.id === selItem.id);
    let tg = null;
    if (val.seats.length) { const s2 = car.seats.find((z) => z.id === val.seats[0]); tg = view.p(s2.x, s2.y, FLOOR_Z + 0.4); }
    else if (val.cells.length) { const c = val.cells[0]; const [wx, wy] = cellOrigin(car, c[0], c[1]); tg = view.p(wx + car.trunk.cell / 2, wy + car.trunk.cell / 2, FLOOR_Z + 0.3); }
    if (tg && i >= 0) { const p = trayPos(i); dashedArrow(p.x, p.y - 4, tg.x, tg.y + 14, ACCENT); }
  }
  if (drag && drag.moved) drawGhost(cur.ib[drag.id], drag.hx, drag.hy);
}
let tokMoving = false;
function drawGhost(item, x, y) {
  const P = new Parts(); const s = view.s * 0.95;
  ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(x + 6, y + 30, 26, 10, 0, 0, 7); ctx.fill(); ctx.restore();
  if (item.type === "luggage") {
    const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0.3), item, rot, S.sel);
  } else addFigure(P, tfOf(0, 0, 0.3), item.type, "sel", { build: item.build, fussy: item.fussy });
  P.draw(ctx, makeView(x, y, s));
}

// ---------------------------------------------------------------- pointer input
const LIFT = (e) => (e.pointerType === "mouse" ? 0 : 30);
function pt(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function trayHit(x, y) {
  const list = unplaced();
  for (let i = 0; i < list.length; i++) { const p = trayPos(i); if (Math.abs(x - p.x) < p.w / 2 && y > p.y - 4 && y < p.y + p.h - 2) return list[i]; }
  return null;
}
function targetAt(item, x, y) {
  const car = cur.car;
  if (item.type === "luggage") {
    const c = trunkCellAt(car, view, x, y);
    if (c.near && c.inside) return targetOfLuggage(item, { cx: c.cx, cy: c.cy });
    if (c.near && !c.inside && !c.trailer) return targetOfLuggage(item, { cx: Math.max(0, Math.min(car.trunk.cols - 1, c.cx)), cy: Math.max(0, Math.min(car.trunk.rows - 1, c.cy)) });
    const s = seatNear(car, view, x, y, 0.7); return s ? { t: "seat", seat: s.id } : null;
  }
  const s = seatNear(car, view, x, y, 0.7); if (s) return seatTarget(item, s);
  const c = trunkCellAt(car, view, x, y); if (c.near) return { t: "trunk", ax: 0, ay: 0, rot: 0 };
  return null;
}

cv.addEventListener("pointerdown", (e) => {
  if (!cur || cur.state === "done") return;
  A.unlock();
  const { x, y } = pt(e);
  cv.setPointerCapture(e.pointerId);
  const item = y >= trayInfo.top ? trayHit(x, y) : null;
  drag = { id: item ? item.id : null, sx: x, sy: y, moved: false, hx: x, hy: y, lift: LIFT(e) };
});
cv.addEventListener("pointermove", (e) => {
  if (!drag || !drag.id) return;
  const { x, y } = pt(e);
  if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) > 9) { drag.moved = true; A.pick(); cur.sel = drag.id; cur.menu = null; updateButtons(); }
  if (drag.moved) {
    drag.hx = x; drag.hy = y - drag.lift;
    const item = cur.ib[drag.id];
    drag.preview = null;
    if (item.type === "luggage") {
      const c = trunkCellAt(cur.car, view, drag.hx, drag.hy);
      if (c.inside) { const t = targetOfLuggage(item, c); drag.preview = { cells: cellsOf(item, t), ok: !chk(item, t) }; }
    }
    dirty = true;
  }
});
cv.addEventListener("pointerup", (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  const { x, y } = pt(e);
  if (!cur) return;
  if (d.moved && d.id) {
    const item = cur.ib[d.id];
    const hx = x, hy = y - d.lift;
    const target = hy < trayInfo.top - 6 ? targetAt(item, hx, hy) : null;
    if (!target) { cur.sel = null; updateButtons(); dirty = true; return; }
    if (!attempt(d.id, target)) { bounce = { id: d.id, t0: performance.now() }; cur.sel = null; updateButtons(); }
    return;
  }
  tap(x, y);
});
cv.addEventListener("pointercancel", () => { drag = null; dirty = true; });

function openMenuAt(x, y) {
  const car = cur.car;
  let gid = null;
  const c = trunkCellAt(car, view, x, y);
  if (car.trailer && c.trailer && c.near) gid = "tr";
  if (!gid) {
    const s = seatNear(car, view, x, y, 0.6);
    if (s) { const g = car.fold.find((q) => q.seats.includes(s.id)); if (g) gid = g.id; }
    if (!gid && c.inside && c.cy === car.trunk.rows) { const g = car.fold.find((q) => cur.folded.has(q.id) && q.cols.includes(c.cx)); if (g) gid = g.id; }
  }
  if (!gid) return false;
  const why = toggleReason(car, cur.ib, cur.pl, cur.folded, gid);
  if (why) { say(T.msg[why], "bad"); A.no(); flash = { t: "none", fold: gid, bad: new Set(), doors: new Set(), paths: [], until: performance.now() + 900 }; bump(); return true; }
  cur.menu = { gid }; A.pick(); bump();
  return true;
}
function tap(x, y) {
  const selId = cur.sel, sel = selId ? cur.ib[selId] : null;
  if (cur.menu) {
    const m = menuRect(cur.menu.gid);
    if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) { toggleFold(cur.menu.gid); return; }
    cur.menu = null; bump();
  }
  if (y >= trayInfo.top) {
    const it = trayHit(x, y);
    if (it) {
      if (sel && it.id === selId && it.type === "luggage") { rotateSel(); return; }
      cur.sel = it.id === selId ? null : it.id; A.pick();
    } else cur.sel = null;
    updateButtons(); bump(); return;
  }
  if (sel) {
    const t = targetAt(sel, x, y);
    if (t) { attempt(selId, t); return; }
    cur.sel = null; updateButtons(); bump(); return;
  }
  openMenuAt(x, y);
}

// ---------------------------------------------------------------- wiring
$("b-list").onclick = () => showSelect();
$("b-undo").onclick = undo;
$("b-restart").onclick = restart;
$("b-hint").onclick = hint;
$("b-mute").onclick = () => { A.setMuted(!A.muted); A.pick(); updateButtons(); };
function fitApp() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty("--vh", (vv ? vv.height : window.innerHeight) + "px");
  requestAnimationFrame(() => { if (!$("play").hidden) relayout(); });
}
new ResizeObserver(() => { if (cur && !$("play").hidden) relayout(); }).observe($("stage"));
window.addEventListener("resize", fitApp); window.visualViewport?.addEventListener("resize", fitApp);

(async () => {
  fitApp();
  const b = buildLevels(); levels = b.levels; fleet = b.cars;
  showSelect(); requestAnimationFrame(frame);
  const q = new URLSearchParams(location.search).get("level");
  if (q) openLevel(q.startsWith("e") ? endlessLevel(Number(q.slice(1)), fleet) : levels[Number(q) - 1]);
})();

// ---------------------------------------------------------------- test hook
window.__packing = {
  get levels() { return levels; }, get cur() { return cur; }, get dataMode() { return dataMode; },
  open: (n) => openLevel(typeof n === "number" ? levels[n - 1] : n),
  endless: (n) => openLevel(endlessLevel(n, fleet)),
  attempt: (id, t) => attempt(id, t), select: (id) => { cur.sel = id; updateButtons(); bump(); },
  switchCar: (i) => switchCar(i), toggleFold: (id) => toggleFold(id),
  plan() { const s = searchFor(cur.car, cur.items); s.incomplete = false; s.cap = s.nodes + 200000; const moves = s.plan({}, new Set()); return moves ? { moves } : null; },
  fits: () => cur.fits,
  autosolve() {
    const s = searchFor(cur.car, cur.items); const moves = s.plan(cur.pl, cur.folded);
    if (!moves) return false;
    for (const m of moves) { if (m.k === "toggle") { if (!toggleFold(m.g)) return false; } else if (!attempt(m.id, m.target)) return false; }
    return true;
  },
  pos(kind, a, b) {
    const r = cv.getBoundingClientRect(); let q;
    if (kind === "token") { const i = unplaced().findIndex((t) => t.id === a); const p = trayPos(i); q = { x: p.x, y: p.y + (trayInfo.compact ? 22 : 36) }; }
    else if (kind === "seat") { const s = cur.car.seats.find((z) => z.id === a); q = view.p(s.x, s.y, FLOOR_Z + 0.4); }
    else if (kind === "cell") { const [wx, wy] = cellOrigin(cur.car, a, b); q = view.p(wx + cur.car.trunk.cell / 2, wy + cur.car.trunk.cell / 2, LUGGAGE_Z + 0.2); }
    else if (kind === "foldseat") { if (a === "tr") { const c = trailerCenter(cur.car); q = view.p(c.x, c.y, FLOOR_Z); } else { const g = cur.car.fold.find((z) => z.id === a); const s = cur.car.seats.find((z) => z.id === g.seats[0]); q = view.p(s.x, s.y, FLOOR_Z + 0.4); } }
    else if (kind === "menu") { const m = menuRect(a); q = { x: m.x + m.w / 2, y: m.y + m.h / 2 }; }
    else if (kind === "tray") q = { x: W / 2, y: trayInfo.top + trayInfo.h - 4 };
    return { x: r.left + q.x, y: r.top + q.y };
  },
  finish: () => finish(),
  get layout() { return { W, H, tray: trayInfo }; },
};
