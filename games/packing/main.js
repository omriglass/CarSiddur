import { T } from "./strings.js";
import { A } from "./audio.js";
import { check, solve, byId, cellsOf, rotCells, required, driverOk, fussyBad, seatsOf, isCovered, stackLevel, cellOpen, CELL } from "./rules.js";
import { loadData, buildLevels, endlessLevel } from "./levels.js";
import { Parts, S, makeView, tfOf, addFigure, addLuggage, addTrailer, INK, ACCENT, BAD, GREY, PAPER } from "./render.js";
import { buildScene, fitView, seatNear, trunkCellAt, nearHitch, foldCenter, FLOOR_Z, LUGGAGE_Z } from "./carview.js";

const $ = (id) => document.getElementById(id);
const cv = $("cv"), ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1;
let levels = [], fleet = [], dataMode = "made";
let cur = null;           // the level being played
let view = null, trayInfo = null, dirty = true;
let drag = null, bounce = null, fly = null, anims = {}, flash = null, msgTimer = 0;
const store = {
  get stars() { try { return JSON.parse(localStorage.getItem("packing.stars2") || "{}"); } catch (e) { return {}; } },
  get seen() { try { return JSON.parse(localStorage.getItem("packing.seen") || "[]"); } catch (e) { return []; } },
  markSeen(ks) { const a = new Set(this.seen); ks.forEach((k) => a.add(k)); localStorage.setItem("packing.seen", JSON.stringify([...a])); },
  setStar(id, n) { const s = this.stars; if ((s[id] || 0) < n) { s[id] = n; localStorage.setItem("packing.stars2", JSON.stringify(s)); } },
  get endless() { return Number(localStorage.getItem("packing.endless2") || 1); },
  set endless(n) { localStorage.setItem("packing.endless2", String(n)); },
};

// ---------------------------------------------------------------- icons / text helpers
const starSvg = (on) => `<svg viewBox="0 0 24 24"><path d="M12 2.8l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.6 6.1 20.8l1.2-6.5L2.5 9.7l6.6-.9z" fill="${on ? "#1f56ff" : "#fffdf6"}" stroke="#16140f" stroke-width="2" stroke-linejoin="round"/></svg>`;
const starsHtml = (n) => `<span class="stars">${[0, 1, 2].map((i) => starSvg(i < n)).join("")}</span>`;
function summaryOf(level) {
  const n = { adult: 0, childSeat: 0, booster: 0, luggage: 0, tow: 0 };
  for (const i of level.items) if (!i.extra) n[i.type]++;
  const parts = [];
  for (const k of ["adult", "childSeat", "booster", "luggage", "tow"]) if (n[k]) parts.push(n[k] === 1 && k !== "adult" ? T.sum[k][0] : `${n[k]} ${T.sum[k][n[k] === 1 ? 0 : 1]}`);
  return parts.join(", ");
}
const tagOf = (level) => (level.merged ? T.merged : level.source === "real" ? T.real : T.made);
const labelLines = (it) => {
  if (it.extra) return [T.extra];
  if (it.type === "adult") return it.build === "wide" ? [T.adult, T.wide] : it.build === "slim" ? [T.adult, T.slim] : it.drives === false ? [T.adult, T.adultNoDrive] : [T.adult];
  if (it.type === "childSeat") return it.fussy ? [T.childSeat, T.fussy] : [T.childSeat];
  if (it.type === "booster") return it.fussy ? [T.booster, T.fussy] : [T.booster];
  return it.type === "luggage" ? (it.half ? [T.luggage, T.flat] : [T.luggage]) : [T.tow];
};
const orderW = (i) => (i.extra ? 99 : { luggage: 0, tow: 1, childSeat: 2, booster: 3, adult: 4 }[i.type] * 2 + (i.type === "adult" && i.drives !== false && !i.build ? 1 : 0));

// ---------------------------------------------------------------- level select
function renderSelect() {
  const stars = store.stars;
  const total = levels.length * 3, got = levels.reduce((a, l) => a + (stars[l.id] || 0), 0);
  let h = `<div class="brand"><span class="stepdot">1</span><h1>${T.title}</h1></div>
    <p class="sub">${dataMode === "real" ? "נסיעות אמיתיות" : "נסיעות לדוגמה"} · ${got}/${total} כוכבים</p>`;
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
function openLevel(level) {
  const car = level.cars[0];
  cur = { level, items: level.items, ib: byId(level.items), carIdx: 0, car, pl: {}, folded: new Set(), hist: [], sel: null, wrong: 0, moves: 0, undos: 0, state: "play", hintKey: null, rot: {}, hintFold: null };
  for (const i of level.items) if (i.type === "luggage") cur.rot[i.id] = 0;
  cur.fits = level.cars.map((c) => !!solve(c, level.items.filter((i) => !i.extra), {}, [], 150000));
  $("select").hidden = true; $("play").hidden = false; $("win").hidden = true;
  $("num").textContent = level.group === "E" ? "∞" : level.num; $("ttl").textContent = level.group === "E" ? T.endless : T.levelWord;
  const chips = $("chips");
  chips.hidden = level.cars.length < 2;
  chips.innerHTML = level.cars.map((c, i) => `<button data-c="${i}" aria-pressed="${i === 0}">${c.name}</button>`).join("");
  chips.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { A.pick(); switchCar(Number(b.dataset.c)); }));
  baseMsg(); relayout(); updateButtons(); dirty = true;
}
function switchCar(i) {
  if (!cur || cur.carIdx === i) return;
  cur.carIdx = i; cur.car = cur.level.cars[i]; cur.pl = {}; cur.folded = new Set(); cur.hist = []; cur.sel = null; cur.state = "play"; cur.hintKey = null; anims = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  $("chips").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.c) === i)));
  say(`${cur.car.name}`, "info"); relayout(); updateButtons(); dirty = true;
}
function baseMsg() {
  const l = cur.level;
  const seen = store.seen, fresh = (l.intro || []).find((k) => !seen.includes(k));
  const first = l.num <= 2 && l.group !== "E" && !Object.keys(store.stars).length;
  say(fresh ? T.intro[fresh] : first ? T.startTip : `${l.cars.length > 1 ? T.pickCar : tagOf(l)} · ${summaryOf(l)}`, "info", true);
}
function say(text, kind = "info", sticky = false) {
  const m = $("msg"); m.textContent = text; m.className = kind === "info" ? "" : kind;
  clearTimeout(msgTimer);
  if (kind === "bad" || (kind === "good" && !sticky)) msgTimer = setTimeout(() => { if (cur && cur.state !== "done") baseMsg(); }, kind === "bad" ? 4600 : 5000);
}
const unplaced = () => cur.items.filter((i) => !cur.pl[i.id]).sort((a, b) => orderW(a) - orderW(b) || (a.id < b.id ? -1 : 1));
const stepNo = (id) => [...cur.items].sort((a, b) => orderW(a) - orderW(b) || (a.id < b.id ? -1 : 1)).findIndex((i) => i.id === id) + 1;
const plWithout = (id) => { const p = { ...cur.pl }; delete p[id]; return p; };
const chk = (item, target) => check(cur.car, cur.ib, plWithout(item.id), cur.folded, item, target);
const errText = (err) => { const m = T.msg[err.code]; return typeof m === "function" ? m(err.n) : m; };

function targetOfLuggage(item, cell) {
  const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
  const w = Math.max(...cells.map((c) => c[0])) + 1, h = Math.max(...cells.map((c) => c[1])) + 1;
  return { t: "trunk", ax: cell.cx - Math.floor((w - 1) / 2), ay: cell.cy - Math.floor((h - 1) / 2), rot };
}
// the seat target(s) a drop/tap on `seat` means for this item (a wide adult needs a neighbour)
function seatTarget(item, seat) {
  if (item.build !== "wide" || seat.id === cur.car.frontPass) return { t: "seat", seat: seat.id };
  const cand = [];
  const right = seat.nb.map((i) => cur.car.seats.find((q) => q.id === i)).find((q) => q.x > seat.x), left = seat.nb.map((i) => cur.car.seats.find((q) => q.id === i)).find((q) => q.x < seat.x);
  if (right) cand.push({ t: "seat", seat: seat.id, seat2: right.id });
  if (left) cand.push({ t: "seat", seat: left.id, seat2: seat.id });
  if (!cand.length) return { t: "seat", seat: seat.id };
  return cand.find((c) => !chk(item, c)) || cand[0];
}
function attempt(id, target) {
  const item = cur.ib[id];
  if (cur.pl[id] && isCovered(cur.ib, cur.pl, id)) { say(T.msg.underStack, "bad"); A.no(); anims[id] = { t0: performance.now(), type: "wobble" }; return false; }
  const err = chk(item, target);
  if (err) {
    cur.wrong++;
    let txt = errText(err);
    if (cur.level.cars.length > 1 && !cur.fits[cur.carIdx]) { const j = cur.fits.findIndex(Boolean); if (j >= 0) txt += ` · ${T.msg.otherCar(cur.level.cars[j].name)}`; }
    say(txt, "bad"); A.no();
    flash = { t: target.t, seats: target.t === "seat" ? seatsOf(target) : [], until: performance.now() + 900 };
    if (cur.pl[id]) anims[id] = { t0: performance.now(), type: "wobble" }; else bounce = { id, t0: performance.now() };
    cur.sel = id; dirty = true; updateButtons();
    return false;
  }
  pushHist();
  cur.pl[id] = target.t === "trunk" ? { ...target, z: stackLevel(cur.car, cur.ib, plWithout(id), item, target) } : target; cur.moves++;
  if (target.t === "trunk") cur.rot[id] = target.rot;
  anims[id] = { t0: performance.now(), type: "drop" };
  cur.sel = null; cur.hintKey = null; cur.hintFold = null; A.drop();
  if (cur.state === "play") baseMsg();
  updateButtons(); dirty = true; afterPlace();
  return true;
}
function toggleFold(gid) {
  const g = cur.car.fold.find((q) => q.id === gid), folding = !cur.folded.has(gid);
  let code = null;
  if (folding) {
    for (const p of Object.values(cur.pl)) if (p.t === "seat" && seatsOf(p).some((s) => g.seats.includes(s))) code = "foldBusy";
  } else {
    for (const [id, p] of Object.entries(cur.pl)) if (p.t === "trunk" && cellsOf(cur.ib[id], p).some(([x, y]) => y >= cur.car.trunk.rows && g.cols.includes(x))) code = "foldLoad";
  }
  if (code) { say(T.msg[code], "bad"); A.no(); flash = { t: "fold", id: gid, until: performance.now() + 900 }; dirty = true; return false; }
  pushHist();
  if (folding) cur.folded.add(gid); else cur.folded.delete(gid);
  cur.hintFold = null; A.turn(); if (cur.state === "play") baseMsg(); dirty = true; updateButtons();
  return true;
}
function afterPlace() {
  const req = required(cur.level);
  if (!req.every((i) => cur.pl[i.id])) return;
  if (!driverOk(cur.car, cur.ib, cur.pl)) { say(T.needDriver, "info", true); return; }
  if (fussyBad(cur.car, cur.ib, cur.pl).length) { say(T.msg.fussyNeeds, "info", true); return; }
  const hasExtra = cur.items.some((i) => i.extra);
  if (!hasExtra || cur.pl["x1"]) { const lv = cur; setTimeout(() => { if (cur === lv) finish(); }, 650); cur.state = "done"; return; }
  cur.state = "extra"; say(`${T.allIn} ${T.extraAsk}`, "good", true); updateButtons();
}
function finish() {
  if (!cur) return;
  const l = cur.level, hasExtra = cur.items.some((i) => i.extra);
  const n = cur.items.length;
  const got = [true, cur.wrong === 0, hasExtra ? !!cur.pl["x1"] : cur.moves <= n + cur.car.fold.length && cur.undos === 0];
  const stars = got.filter(Boolean).length;
  cur.state = "done"; store.setStar(l.id, stars); store.markSeen(l.intro || []);
  if (l.group === "E") store.endless = Math.max(store.endless, l.num + 1);
  A.chime(); say(T.allIn, "good", true);
  const labels = hasExtra ? T.starsExtra : T.stars;
  const next = l.group === "E" ? "e" : levels[l.num] ? "n" : "";
  const w = $("win");
  w.innerHTML = `<div class="card"><div class="stepdot">${l.group === "E" ? "∞" : l.num}</div><h2>${T.solved}</h2>
    ${got.map((g, i) => `<div class="row ${g ? "pop" : "off"}" style="animation-delay:${i * 0.25}s">${starSvg(g).replace("<svg", `<svg style="animation-delay:${0.25 + i * 0.3}s"`)}<span>${labels[i]}</span></div>`).join("")}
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
  if (sel && sel.type === "luggage") h += `<button class="btn" id="a-rot">${T.rotate}</button>`;
  if (cur.state === "extra") h += `<button class="btn primary" id="a-fin">${T.done}</button>`;
  acts.innerHTML = h;
  if ($("a-rot")) $("a-rot").onclick = rotateSel;
  if ($("a-fin")) $("a-fin").onclick = () => finish();
}
function rotateSel() {
  const id = cur.sel; if (!id) return;
  const item = cur.ib[id], rot = ((cur.rot[id] || 0) + 1) % 4;
  A.turn();
  const p = cur.pl[id];
  if (p && p.t === "trunk") {
    if (isCovered(cur.ib, cur.pl, id)) { say(T.msg.underStack, "bad"); A.no(); return; }
    const old = rotCells(item.cells, p.rot || 0), nw = rotCells(item.cells, rot);
    const ow = Math.max(...old.map((c) => c[0])) + 1, oh = Math.max(...old.map((c) => c[1])) + 1, nw_ = Math.max(...nw.map((c) => c[0])) + 1, nh = Math.max(...nw.map((c) => c[1])) + 1;
    const cx = p.ax + (ow - 1) / 2, cy = p.ay + (oh - 1) / 2;
    const cand = [[Math.round(cx - (nw_ - 1) / 2), Math.round(cy - (nh - 1) / 2)], [p.ax, p.ay]];
    for (const [ax, ay] of cand) {
      const t = { t: "trunk", ax, ay, rot };
      if (!chk(item, t)) { pushHist(); cur.pl[id] = { ...t, z: stackLevel(cur.car, cur.ib, plWithout(id), item, t) }; cur.rot[id] = rot; anims[id] = { t0: performance.now(), type: "drop" }; updateButtons(); dirty = true; return; }
    }
    say(T.msg.rotateFail, "bad"); A.no(); anims[id] = { t0: performance.now(), type: "wobble" };
  } else cur.rot[id] = rot;
  dirty = true;
}
function restore(h) { cur.pl = h.pl; cur.rot = h.rot; cur.folded = new Set(h.folded); }
function undo() {
  if (!cur || !cur.hist.length || cur.state === "done") return;
  restore(cur.hist.pop()); cur.sel = null; cur.undos++; cur.state = "play"; A.pick(); baseMsg(); updateButtons(); dirty = true;
}
function restart() {
  if (!cur) return;
  cur.pl = {}; cur.folded = new Set(); cur.hist = []; cur.sel = null; cur.wrong = 0; cur.moves = 0; cur.undos = 0; cur.state = "play"; anims = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  A.pick(); baseMsg(); updateButtons(); dirty = true;
}
function hint() {
  if (!cur || cur.state === "done") return;
  const req = cur.items.filter((i) => !i.extra || cur.state === "extra");
  const fixedFolded = [...cur.folded];
  const sol = solve(cur.car, req, cur.pl, fixedFolded, 150000);
  if (!sol) {
    const s0 = solve(cur.car, req, {}, [], 150000);
    if (!s0) { const j = cur.level.cars.findIndex((c) => c !== cur.car && solve(c, req, {}, [], 150000)); say(j >= 0 ? T.msg.otherCar(cur.level.cars[j].name) : T.noMove, "info"); }
    else say(T.noMove, "info");
    return;
  }
  const need = sol.folded.find((g) => !cur.folded.has(g));
  const loose = sol.folded.length ? null : [...cur.folded].find((g) => !sol.folded.includes(g));
  const next = unplaced().find((i) => !i.extra || cur.state === "extra") || null;
  if (need && (!next || sol.pl[next.id].t === "trunk" || sol.folded.length)) { cur.hintFold = { id: need, until: performance.now() + 4500 }; A.pick(); say(T.hintFold, "info"); dirty = true; return; }
  if (!next) return;
  cur.sel = next.id; cur.hintKey = { id: next.id, target: sol.pl[next.id], until: performance.now() + 4500 };
  if (next.type === "luggage") cur.rot[next.id] = sol.pl[next.id].rot || 0;
  A.pick(); say(T.hintLine, "info"); updateButtons(); dirty = true;
}

// ---------------------------------------------------------------- layout & drawing
function relayout() {
  const r = $("stage").getBoundingClientRect();
  W = Math.round(r.width); H = Math.round(r.height); DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * DPR; cv.height = H * DPR;
  if (!cur) return;
  const n = cur.items.length;
  const cols = Math.max(3, Math.min(5, Math.floor((W - 24) / 80)));
  const cellW = Math.min(92, (W - 24) / cols);
  const rows = Math.ceil(n / cols), two = cur.items.some((i) => labelLines(i).length > 1);
  const cellH = rows >= 3 ? (two ? 84 : 72) : two ? 94 : 78;
  const trayH = rows * cellH + 30;
  trayInfo = { cols, cellW, cellH, rows, top: H - trayH, h: trayH, x0: (W - cols * cellW) / 2, compact: rows >= 3 };
  $("acts").style.bottom = trayH + 8 + "px";
  view = fitView(cur.car, 0, 28, W, trayInfo.top - 28 - 4, 10);
  dirty = true;
}
const trayPos = (i) => { const col = i % trayInfo.cols, row = Math.floor(i / trayInfo.cols); return { x: W - trayInfo.x0 - (col + 0.5) * trayInfo.cellW, y: trayInfo.top + 28 + row * trayInfo.cellH, w: trayInfo.cellW, h: trayInfo.cellH }; };

function easeDrop(t) { return t < 0.55 ? 0.95 * Math.pow(1 - t / 0.55, 2) : 0; }
function animOf(id, now) {
  const a = anims[id], base = { dz: 0, dx: 0, sz: 1, sxy: 1 };
  if (cur.sel === id) base.dz = 0.14;
  if (!a) return base;
  const t = (now - a.t0) / (a.type === "drop" ? 520 : 480);
  if (t >= 1) { delete anims[id]; return base; }
  if (a.type === "drop") {
    base.dz = easeDrop(t);
    if (t > 0.5) { const k = Math.sin(Math.PI * Math.min(1, (t - 0.5) / 0.5)); base.sz = 1 - 0.22 * k; base.sxy = 1 + 0.08 * k; }
  } else base.dx = 0.14 * Math.sin(t * 34) * (1 - t);
  return base;
}

function drawToken(item, cx, cy, s, st) {
  const P = new Parts();
  const style = st || "paper";
  if (item.type === "luggage") {
    const cells = rotCells(item.cells, cur.rot[item.id] || 0);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    const sc = Math.min(s, 56 / Math.max(wU, hU * 0.9 + 0.45));
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0), item, cur.rot[item.id] || 0, item.alt && style === "paper" ? S.grey : S[style]);
    P.draw(ctx, makeView(cx, cy, sc));
  } else if (item.type === "tow") {
    addTrailer(P, tfOf(0, -0.1, 0), S[style]); P.draw(ctx, makeView(cx, cy + 4, s * 0.85));
  } else {
    addFigure(P, tfOf(0, 0, 0), item.type, style, { build: item.build, fussy: item.fussy }); P.draw(ctx, makeView(cx, cy + 14, s * (item.build === "wide" ? 0.85 : 1)));
  }
}
const FONT = 'system-ui, "Rubik", "Assistant", "Noto Sans Hebrew", "Arial Hebrew", sans-serif';
function drawText(text, x, y, size = 16, color = INK, align = "center") {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.direction = "rtl"; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function badge(x, y, n) {
  ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
  drawText(String(n), x, y + 1, 15);
}
function dashRect(x, y, w, h, color, lw = 2.5) {
  ctx.setLineDash([6, 5]); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); ctx.setLineDash([]);
}
function dashedArrow(x0, y0, x1, y1, color) {
  const mx = (x0 + x1) / 2 + (x1 > x0 ? -1 : 1) * 40, my = (y0 + y1) / 2;
  ctx.save(); ctx.setLineDash([9, 7]); ctx.lineWidth = 3.4; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); ctx.setLineDash([]);
  const a = Math.atan2(y1 - my, x1 - mx); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x1 - 15 * Math.cos(a - 0.45), y1 - 15 * Math.sin(a - 0.45)); ctx.lineTo(x1 - 15 * Math.cos(a + 0.45), y1 - 15 * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
}

function validFor(item) {
  const out = { seats: [], cells: [], hitch: false };
  const car = cur.car;
  if (item.type === "luggage") {
    for (let y = 0; y < car.trunk.gridRows; y++) for (let x = 0; x < car.trunk.cols; x++) if (cellOpen(car, cur.folded, x, y) && (item.half || car.largeTrunk || item.cells.length < 2)) out.cells.push([x, y]);
    if (!out.cells.some(([x, y]) => { for (let rot = 0; rot < 4; rot++) { const t = { t: "trunk", ax: x, ay: y, rot }; if (!chk(item, t)) return true; } return false; })) out.cells = [];
    else { // show only cells where some placement of the piece would work
      const ok = new Set();
      for (let y = 0; y < car.trunk.gridRows; y++) for (let x = 0; x < car.trunk.cols; x++) { const t = { t: "trunk", ax: x, ay: y, rot: cur.rot[item.id] || 0 }; if (!chk(item, t)) cellsOf(item, t).forEach((c) => ok.add(c.join(","))); }
      out.cells = [...ok].map((k) => k.split(",").map(Number));
    }
  } else if (item.type === "tow") out.hitch = !chk(item, { t: "hitch" });
  else for (const s of car.seats) if (!chk(item, seatTarget(item, s)) && (item.build !== "wide" || true)) out.seats.push(s.id);
  return out;
}
const toggleAt = (g) => { const c = foldCenter(cur.car, g); return view.p(c.x < 0 ? -2.3 : 2.3, c.y, FLOOR_Z + 0.2); };

function frame(now) {
  requestAnimationFrame(frame);
  if (!cur) return;
  const animating = Object.keys(anims).length || bounce || fly || drag || flash || cur.hintKey || cur.hintFold;
  if (!dirty && !animating) return;
  dirty = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const car = cur.car;
  const selItem = cur.sel ? cur.ib[cur.sel] : drag && drag.id ? cur.ib[drag.id] : null;
  const val = selItem ? validFor(selItem) : { seats: [], cells: [], hitch: false };
  if (flash && now > flash.until) flash = null;
  if (cur.hintKey && now > cur.hintKey.until) cur.hintKey = null;
  if (cur.hintFold && now > cur.hintFold.until) cur.hintFold = null;
  const st = {
    pl: cur.pl, items: cur.ib, folded: cur.folded, sel: cur.sel, hide: drag && drag.moved && cur.pl[drag.id] ? drag.id : null, anim: (id) => animOf(id, now),
    validSeats: cur.hintKey ? [] : val.seats, trunkCells: cur.hintKey ? [] : val.cells, hitchHint: cur.hintKey ? false : val.hitch, flash,
    hint: cur.hintKey ? cur.hintKey.target : null, hintItem: cur.hintKey ? cur.ib[cur.hintKey.id] : null, preview: drag && drag.preview ? drag.preview : null,
  };
  buildScene(car, st).draw(ctx, view);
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
  // marks above seated people: does not drive, tired child still without an adult
  const bad = new Set(fussyBad(car, cur.ib, cur.pl));
  for (const [id, p] of Object.entries(cur.pl)) {
    const it = cur.ib[id];
    if (p.t !== "seat" || (drag && drag.moved && drag.id === id)) continue;
    const ss = seatsOf(p).map((i) => car.seats.find((x) => x.id === i)); const cx = ss.reduce((a, s) => a + s.x, 0) / ss.length, cy = ss.reduce((a, s) => a + s.y, 0) / ss.length;
    if (it.type === "adult" && it.drives === false) {
      const q = view.p(cx + 0.45, cy, FLOOR_Z + 1.3);
      ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, 7); ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(q.x - 7, q.y + 7); ctx.lineTo(q.x + 7, q.y - 7); ctx.lineWidth = 2.4; ctx.stroke();
    }
    if (bad.has(id)) { const q = view.p(cx + 0.4, cy, FLOOR_Z + 1.25); ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, 7); ctx.fillStyle = BAD; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); drawText("!", q.x, q.y + 1, 15, "#fff"); }
  }
  // small trunk: closed compartment mark
  if (!car.largeTrunk) { const t = car.trunk; const q = view.p(0, t.y0 + t.cell + ((t.rows - 1) * t.cell) / 2, FLOOR_Z + 0.14); drawText("✕", q.x, q.y, 22); }
  // fold toggles (line-art fold arrow) on every foldable seat group
  for (const g of car.fold) {
    const q = toggleAt(g), on = cur.folded.has(g.id), hintOn = cur.hintFold && cur.hintFold.id === g.id;
    ctx.beginPath(); ctx.arc(q.x, q.y, 17, 0, 7); ctx.fillStyle = on || hintOn ? ACCENT : PAPER; ctx.fill(); ctx.lineWidth = hintOn ? 4 : 2.6; ctx.strokeStyle = INK; ctx.stroke();
    ctx.save(); ctx.strokeStyle = on || hintOn ? "#fff" : INK; ctx.fillStyle = on || hintOn ? "#fff" : INK; ctx.lineWidth = 2.6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(q.x, q.y + 1, 8, on ? Math.PI * 0.15 : Math.PI * 0.85, on ? Math.PI * 1.15 : Math.PI * 1.85, !!on); ctx.stroke();
    const ax = q.x + (on ? -7.5 : 7.5), ay = q.y - 3; ctx.beginPath(); ctx.moveTo(ax, ay - 5); ctx.lineTo(ax + (on ? -5 : 5), ay + 3); ctx.lineTo(ax + (on ? 4 : -4), ay + 3); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // tray
  const ti = trayInfo;
  ctx.fillStyle = "#ece8da"; ctx.fillRect(0, ti.top, W, ti.h);
  ctx.setLineDash([8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(0, ti.top + 1); ctx.lineTo(W, ti.top + 1); ctx.stroke(); ctx.setLineDash([]);
  drawText(T.waiting, W - 12, ti.top + 15, 16, INK, "right");
  const list = unplaced();
  list.forEach((it, i) => {
    const p = trayPos(i);
    const isDrag = drag && drag.id === it.id && drag.moved;
    const selected = cur.sel === it.id;
    let dx = 0;
    if (bounce && bounce.id === it.id) { const t = (now - bounce.t0) / 480; if (t >= 1) bounce = null; else dx = 12 * Math.sin(t * 36) * (1 - t); }
    const cx = p.x + dx, cy = p.y;
    if (it.extra) dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h - 4, "#7a7566", 2);
    if (selected && !isDrag) dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h + 1, ACCENT, 3);
    if (isDrag) dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h - 4, "#a8a392", 2);
    else {
      const lines = labelLines(it);
      const base = ti.compact ? 34 : 50;
      drawToken(it, cx, cy + (ti.compact ? 22 : 44) - (selected ? 6 : 0), ti.compact ? 36 : 40, selected ? "sel" : "paper");
      lines.forEach((ln, k) => drawText(ln, cx, cy + p.h - 11 - (lines.length - 1 - k) * 18, 16, selected ? ACCENT : INK));
      if (!it.extra) badge(ti.compact ? cx + p.w / 2 - 16 : cx, cy + 11, stepNo(it.id));
    }
  });
  if (!list.length && cur.state === "play") drawText("✓", W / 2, ti.top + ti.h / 2 + 8, 34);
  // dashed arrow from the selected token to a place that takes it (assembly-manual style)
  if (cur.sel && !drag && !cur.pl[cur.sel]) {
    const it = cur.ib[cur.sel], i = list.findIndex((q) => q.id === it.id);
    let tg = null;
    if (val.seats.length) { const s2 = car.seats.find((z) => z.id === val.seats[0]); tg = view.p(s2.x, s2.y, FLOOR_Z + 0.4); }
    else if (val.cells.length) { const c = val.cells[0], t2 = car.trunk; tg = view.p(t2.x0 + (c[0] + 0.5) * t2.cell, t2.y0 + (c[1] + 0.5) * t2.cell, FLOOR_Z + 0.3); }
    else if (val.hitch) tg = view.p(car.hitch.x, car.hitch.y - 0.5, 0.2);
    if (tg && i >= 0) { const p = trayPos(i); dashedArrow(p.x, p.y - 4, tg.x, tg.y + 14, ACCENT); }
  }
  if (fly) {
    const t = Math.min(1, (now - fly.t0) / 240), e = 1 - Math.pow(1 - t, 3);
    drawGhost(cur.ib[fly.id], fly.x + (fly.tx - fly.x) * e, fly.y + (fly.ty - fly.y) * e);
    if (t >= 1) { bounce = { id: fly.id, t0: now }; fly = null; }
  }
  if (drag && drag.moved) drawGhost(cur.ib[drag.id], drag.hx, drag.hy);
}
function drawGhost(item, x, y) {
  const P = new Parts(); const s = view.s * 0.95;
  ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(x + 6, y + 30, 26, 10, 0, 0, 7); ctx.fill(); ctx.restore();
  if (item.type === "luggage") {
    const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0.3), item, rot, S.sel);
  } else if (item.type === "tow") addTrailer(P, tfOf(0, 0, 0.3), S.sel);
  else addFigure(P, tfOf(0, 0, 0.3), item.type, "sel", { build: item.build, fussy: item.fussy });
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
function foldHit(x, y) {
  for (const g of cur.car.fold) { const q = toggleAt(g); if (Math.hypot(x - q.x, y - q.y) < 23) return g; }
  return null;
}
function carHit(x, y) {
  const car = cur.car;
  const items = Object.entries(cur.pl);
  const s = seatNear(car, view, x, y, 0.6);
  if (s) { const e = items.find(([, p]) => p.t === "seat" && seatsOf(p).includes(s.id)); if (e) return cur.ib[e[0]]; }
  const c = trunkCellAt(car, view, x, y);
  if (c.inside) {
    let best = null;
    for (const [id, p] of items) if (p.t === "trunk" && cellsOf(cur.ib[id], p).some(([a, b]) => a === c.cx && b === c.cy)) if (!best || (p.z || 0) >= (cur.pl[best].z || 0)) best = id;
    if (best) return cur.ib[best];
  }
  if (nearHitch(car, view, x, y)) { const e = items.find(([, p]) => p.t === "hitch"); if (e) return cur.ib[e[0]]; }
  return null;
}
// where would `item` go if released/tapped at (x, y)? null = nowhere in particular
function targetAt(item, x, y) {
  const car = cur.car;
  const seatT = (s) => (s ? (item.type === "adult" || item.type === "childSeat" || item.type === "booster" ? seatTarget(item, s) : { t: "seat", seat: s.id }) : null);
  if (item.type === "luggage") {
    const c = trunkCellAt(car, view, x, y);
    if (c.near && c.inside) {
      const cell = { cx: Math.max(0, Math.min(car.trunk.cols - 1, c.cx)), cy: Math.max(0, Math.min(car.trunk.gridRows - 1, c.cy)) };
      if (cell.cy < car.trunk.rows || cellOpen(car, cur.folded, cell.cx, cell.cy)) return targetOfLuggage(item, cell);
    }
    if (c.near && !c.inside) return targetOfLuggage(item, { cx: Math.max(0, Math.min(car.trunk.cols - 1, c.cx)), cy: Math.max(0, Math.min(car.trunk.rows - 1, c.cy)) });
    return seatT(seatNear(car, view, x, y, 0.7));
  }
  if (item.type === "tow") {
    if (nearHitch(car, view, x, y)) return { t: "hitch" };
    const s = seatNear(car, view, x, y, 0.7); if (s) return { t: "seat", seat: s.id };
    const c = trunkCellAt(car, view, x, y); if (c.near) return { t: "trunk", ax: 0, ay: 0, rot: 0 };
    return null;
  }
  const s = seatNear(car, view, x, y, 0.7); if (s) return seatT(s);
  const c = trunkCellAt(car, view, x, y); if (c.near) return { t: "trunk", ax: 0, ay: 0, rot: 0 };
  if (nearHitch(car, view, x, y)) return { t: "hitch" };
  return null;
}

cv.addEventListener("pointerdown", (e) => {
  if (!cur || cur.state === "done") return;
  A.unlock();
  const { x, y } = pt(e);
  cv.setPointerCapture(e.pointerId);
  let item = null, from = null;
  if (y >= trayInfo.top) { item = trayHit(x, y); from = "tray"; }
  else if (!foldHit(x, y)) { item = carHit(x, y); from = "car"; }
  drag = { id: item ? item.id : null, from, sx: x, sy: y, moved: false, hx: x, hy: y, lift: LIFT(e), startSel: cur.sel };
});
cv.addEventListener("pointermove", (e) => {
  if (!drag || !drag.id) return;
  const { x, y } = pt(e);
  if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) > 9) {
    if (cur.pl[drag.id] && isCovered(cur.ib, cur.pl, drag.id)) { say(T.msg.underStack, "bad"); A.no(); anims[drag.id] = { t0: performance.now(), type: "wobble" }; drag = null; dirty = true; return; }
    drag.moved = true; A.pick(); cur.sel = drag.id; updateButtons();
  }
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
    if (hy > trayInfo.top - 6 && cur.pl[d.id]) { pushHist(); delete cur.pl[d.id]; cur.sel = null; A.pick(); updateButtons(); baseMsg(); dirty = true; return; }
    const target = hy < trayInfo.top - 6 ? targetAt(item, hx, hy) : null;
    const backToTray = () => { const i = unplaced().findIndex((q) => q.id === d.id); const p = trayPos(i); fly = { id: d.id, x: hx, y: hy, tx: p.x, ty: p.y + 24, t0: performance.now() }; };
    if (!target) { cur.sel = null; if (!cur.pl[d.id]) backToTray(); updateButtons(); dirty = true; return; }
    const ok = attempt(d.id, target);
    if (!ok && !cur.pl[d.id]) { backToTray(); bounce = null; cur.sel = null; updateButtons(); }
    return;
  }
  tap(x, y);
});
cv.addEventListener("pointercancel", () => { drag = null; dirty = true; });

function tap(x, y) {
  const selId = cur.sel, sel = selId ? cur.ib[selId] : null;
  if (y >= trayInfo.top) {
    const it = trayHit(x, y);
    if (it) {
      if (sel && it.id === selId && it.type === "luggage") { rotateSel(); return; }
      cur.sel = it.id === selId ? null : it.id; A.pick();
    } else if (sel && cur.pl[selId]) { pushHist(); delete cur.pl[selId]; cur.sel = null; A.pick(); baseMsg(); }
    else cur.sel = null;
    updateButtons(); dirty = true; return;
  }
  const fg = foldHit(x, y);
  if (fg) { toggleFold(fg.id); return; }
  const hit = carHit(x, y);
  if (sel) {
    const t = targetAt(sel, x, y);
    if (t) {
      if (hit && hit.id === selId) { if (sel.type === "luggage") rotateSel(); else { cur.sel = null; updateButtons(); dirty = true; } return; }
      attempt(selId, t); return;
    }
    cur.sel = null; updateButtons(); dirty = true; return;
  }
  if (hit) {
    if (isCovered(cur.ib, cur.pl, hit.id)) { say(T.msg.underStack, "bad"); A.no(); anims[hit.id] = { t0: performance.now(), type: "wobble" }; dirty = true; return; }
    cur.sel = hit.id; A.pick(); updateButtons(); dirty = true; return;
  }
  cur.sel = null; updateButtons(); dirty = true;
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
  $("select").innerHTML = `<div class="brand"><span class="stepdot">1</span><h1>${T.title}</h1></div><p class="sub">${T.loading}</p>`;
  const data = await loadData();
  await new Promise((r) => setTimeout(r, 30)); // let the loading text paint before the level search runs
  dataMode = data ? "real" : "made";
  const b = buildLevels(data); levels = b.levels; fleet = b.cars;
  showSelect(); requestAnimationFrame(frame);
  const q = new URLSearchParams(location.search).get("level");
  if (q) openLevel(q.startsWith("e") ? endlessLevel(Number(q.slice(1)), fleet) : levels[Number(q) - 1]);
})();

// ---------------------------------------------------------------- test hook
window.__packing = {
  get levels() { return levels; }, get cur() { return cur; }, get dataMode() { return dataMode; },
  open: (n) => openLevel(typeof n === "number" ? levels[n - 1] : n),
  endless: (n) => openLevel(endlessLevel(n, fleet)),
  attempt: (id, t) => attempt(id, t), select: (id) => { cur.sel = id; updateButtons(); dirty = true; },
  switchCar: (i) => switchCar(i), toggleFold: (id) => toggleFold(id),
  plan: () => solve(cur.car, cur.items.filter((i) => !i.extra), {}, [], 150000),
  fits: () => cur.fits,
  autosolve() {
    const plan = solve(cur.car, cur.items.filter((i) => !i.extra), {}, [], 150000);
    if (!plan) return false;
    for (const g of plan.folded) if (!toggleFold(g)) return false;
    for (const i of unplaced()) { if (i.extra) continue; if (!attempt(i.id, plan.pl[i.id])) return false; }
    return true;
  },
  pos(kind, a, b) {
    const r = cv.getBoundingClientRect(); let q;
    if (kind === "token") { const i = unplaced().findIndex((t) => t.id === a); const p = trayPos(i); q = { x: p.x, y: p.y + (trayInfo.compact ? 22 : 36) }; }
    else if (kind === "seat") { const s = cur.car.seats.find((z) => z.id === a); q = view.p(s.x, s.y, FLOOR_Z + 0.4); }
    else if (kind === "cell") { const t = cur.car.trunk; q = view.p(t.x0 + (a + 0.5) * t.cell, t.y0 + (b + 0.5) * t.cell, LUGGAGE_Z + 0.2); }
    else if (kind === "fold") q = toggleAt(cur.car.fold.find((g) => g.id === a));
    else if (kind === "hitch") q = view.p(cur.car.hitch.x, cur.car.hitch.y - 0.5, 0.1);
    else if (kind === "tray") q = { x: W / 2, y: trayInfo.top + trayInfo.h - 4 };
    return { x: r.left + q.x, y: r.top + q.y };
  },
  finish: () => finish(),
  get layout() { return { W, H, tray: trayInfo }; },
};
