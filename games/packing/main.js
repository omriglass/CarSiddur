import { T } from "./strings.js";
import { A } from "./audio.js";
import { check, solve, byId, cellsOf, rotCells, required, driverOk, CELL } from "./rules.js";
import { loadData, buildLevels, endlessLevel } from "./levels.js";
import { Parts, S, makeView, tfOf, addFigure, addLuggage, addTrailer, INK, ACCENT, BAD, GREY, PAPER } from "./render.js";
import { buildScene, fitView, seatNear, trunkCellAt, nearHitch, FLOOR_Z } from "./carview.js";

const $ = (id) => document.getElementById(id);
const cv = $("cv"), ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1;
let levels = [], fleet = [], dataMode = "made";
let cur = null;           // the level being played
let view = null, trayInfo = null, dirty = true;
let drag = null, bounce = null, fly = null, anims = {}, flash = null, msgTimer = 0;
const store = {
  get stars() { try { return JSON.parse(localStorage.getItem("packing.stars") || "{}"); } catch (e) { return {}; } },
  setStar(id, n) { const s = this.stars; if ((s[id] || 0) < n) { s[id] = n; localStorage.setItem("packing.stars", JSON.stringify(s)); } },
  get endless() { return Number(localStorage.getItem("packing.endless") || 1); },
  set endless(n) { localStorage.setItem("packing.endless", String(n)); },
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
const labelOf = (it) => (it.extra ? T.extra : it.type === "adult" ? (it.drives === false ? T.adultNoDrive : T.adult) : it.type === "childSeat" ? T.childSeat : it.type === "booster" ? T.booster : it.type === "luggage" ? T.luggage : T.tow);
const orderW = (i) => (i.extra ? 99 : { luggage: 0, tow: 1, childSeat: 2, booster: 3, adult: 4 }[i.type] * 2 + (i.type === "adult" && i.drives !== false ? 1 : 0));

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
function openLevel(level) {
  const car = level.cars[0];
  cur = { level, items: level.items, ib: byId(level.items), carIdx: 0, car, pl: {}, hist: [], sel: null, wrong: 0, moves: 0, undos: 0, state: "play", hintKey: null, rot: {} };
  for (const i of level.items) if (i.type === "luggage") cur.rot[i.id] = 0;
  $("select").hidden = true; $("play").hidden = false; $("win").hidden = true;
  $("num").textContent = level.num; $("ttl").textContent = level.group === "E" ? T.endless : T.levelWord;
  const chips = $("chips");
  chips.hidden = level.cars.length < 2;
  chips.innerHTML = level.cars.map((c, i) => `<button data-c="${i}" aria-pressed="${i === 0}">${c.name}</button>`).join("");
  chips.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { A.pick(); switchCar(Number(b.dataset.c)); }));
  baseMsg(); relayout(); updateButtons(); dirty = true;
}
function switchCar(i) {
  if (!cur || cur.carIdx === i) return;
  cur.carIdx = i; cur.car = cur.level.cars[i]; cur.pl = {}; cur.hist = []; cur.sel = null; cur.state = "play"; cur.hintKey = null; anims = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  $("chips").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.c) === i)));
  say(`${cur.car.name}`, "info"); relayout(); updateButtons(); dirty = true;
}
function baseMsg() {
  const l = cur.level;
  const first = l.num <= 2 && l.group !== "E" && !Object.keys(store.stars).length;
  say(first ? T.startTip : `${l.cars.length > 1 ? T.pickCar : tagOf(l)} · ${summaryOf(l)}`, "info", true);
}
function say(text, kind = "info", sticky = false) {
  const m = $("msg"); m.textContent = text; m.className = kind === "info" ? "" : kind;
  clearTimeout(msgTimer);
  if (kind === "bad" || (kind === "good" && !sticky)) msgTimer = setTimeout(() => { if (cur && cur.state !== "done") baseMsg(); }, kind === "bad" ? 4200 : 5000);
}
const placedCount = () => Object.keys(cur.pl).length;
const unplaced = () => cur.items.filter((i) => !cur.pl[i.id]).sort((a, b) => orderW(a) - orderW(b) || (a.id < b.id ? -1 : 1));
const stepNo = (id) => [...cur.items].sort((a, b) => orderW(a) - orderW(b) || (a.id < b.id ? -1 : 1)).findIndex((i) => i.id === id) + 1;
const plWithout = (id) => { const p = { ...cur.pl }; delete p[id]; return p; };

function targetOfLuggage(item, cell) {
  const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
  const w = Math.max(...cells.map((c) => c[0])) + 1, h = Math.max(...cells.map((c) => c[1])) + 1;
  return { t: "trunk", ax: cell.cx - Math.floor((w - 1) / 2), ay: cell.cy - Math.floor((h - 1) / 2), rot };
}
function attempt(id, target, from = null) {
  const item = cur.ib[id];
  const err = check(cur.car, cur.ib, plWithout(id), item, target);
  if (err) {
    cur.wrong++;
    const m = T.msg[err.code]; say(typeof m === "function" ? m(err.n) : m, "bad");
    A.no();
    flash = { t: target.t, seat: target.seat, until: performance.now() + 900 };
    if (cur.pl[id]) anims[id] = { t0: performance.now(), type: "wobble" }; else bounce = { id, t0: performance.now() };
    cur.sel = id; dirty = true; updateButtons();
    return false;
  }
  cur.hist.push({ pl: JSON.parse(JSON.stringify(cur.pl)), rot: { ...cur.rot } });
  const was = !!cur.pl[id];
  cur.pl[id] = target; cur.moves++;
  if (target.t === "trunk") cur.rot[id] = target.rot;
  anims[id] = { t0: performance.now(), type: "drop" };
  cur.sel = null; cur.hintKey = null; A.drop();
  baseMsgIfIdle(); updateButtons(); dirty = true; afterPlace();
  return true;
}
const baseMsgIfIdle = () => { if (cur.state === "play") baseMsg(); };
function afterPlace() {
  const req = required(cur.level);
  if (!req.every((i) => cur.pl[i.id])) return;
  if (!driverOk(cur.car, cur.ib, cur.pl)) { say(T.needDriver, "info", true); return; }
  const hasExtra = cur.items.some((i) => i.extra);
  if (!hasExtra || cur.pl["x1"]) { setTimeout(finish, 650); cur.state = "done"; return; }
  cur.state = "extra"; say(`${T.allIn} ${T.extraAsk}`, "good", true); updateButtons();
}
function finish() {
  if (!cur) return;
  const l = cur.level, hasExtra = cur.items.some((i) => i.extra);
  const n = cur.items.length;
  const got = [true, cur.wrong === 0, hasExtra ? !!cur.pl["x1"] : cur.moves <= n && cur.undos === 0];
  const stars = got.filter(Boolean).length;
  cur.state = "done"; store.setStar(l.id, stars);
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
    // rotate around the piece's centre cell
    const old = rotCells(item.cells, p.rot || 0), nw = rotCells(item.cells, rot);
    const ow = Math.max(...old.map((c) => c[0])) + 1, oh = Math.max(...old.map((c) => c[1])) + 1, nw_ = Math.max(...nw.map((c) => c[0])) + 1, nh = Math.max(...nw.map((c) => c[1])) + 1;
    const cx = p.ax + (ow - 1) / 2, cy = p.ay + (oh - 1) / 2;
    const cand = [[Math.round(cx - (nw_ - 1) / 2), Math.round(cy - (nh - 1) / 2)], [p.ax, p.ay]];
    for (const [ax, ay] of cand) {
      const t = { t: "trunk", ax, ay, rot };
      if (!check(cur.car, cur.ib, plWithout(id), item, t)) { cur.hist.push({ pl: JSON.parse(JSON.stringify(cur.pl)), rot: { ...cur.rot } }); cur.pl[id] = t; cur.rot[id] = rot; anims[id] = { t0: performance.now(), type: "drop" }; updateButtons(); dirty = true; return; }
    }
    say(T.msg.rotateFail, "bad"); A.no(); anims[id] = { t0: performance.now(), type: "wobble" };
  } else cur.rot[id] = rot;
  dirty = true;
}
function undo() {
  if (!cur || !cur.hist.length || cur.state === "done") return;
  const h = cur.hist.pop(); cur.pl = h.pl; cur.rot = h.rot; cur.sel = null; cur.undos++; cur.state = "play"; A.pick(); baseMsg(); updateButtons(); dirty = true;
}
function restart() {
  if (!cur) return;
  cur.pl = {}; cur.hist = []; cur.sel = null; cur.wrong = 0; cur.moves = 0; cur.undos = 0; cur.state = "play"; anims = {};
  for (const id in cur.rot) cur.rot[id] = 0;
  A.pick(); baseMsg(); updateButtons(); dirty = true;
}
function hint() {
  if (!cur || cur.state === "done") return;
  const req = cur.items.filter((i) => !i.extra || cur.state === "extra");
  let sol = solve(cur.car, req, cur.pl);
  if (!sol) { const s0 = solve(cur.car, req); say(s0 ? T.noMove : T.msg.noLargeTrunk && T.noMove, "info"); if (s0) { const id = unplaced()[0]?.id; } return; }
  const next = unplaced().find((i) => !i.extra || cur.state === "extra") || null;
  if (!next) return;
  cur.sel = next.id; cur.hintKey = { id: next.id, target: sol[next.id], until: performance.now() + 4000 };
  if (next.type === "luggage") cur.rot[next.id] = sol[next.id].rot || 0;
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
  const rows = Math.ceil(n / cols), cellH = rows >= 3 ? 70 : 88;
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

function tokenParts(item, st) {
  const P = new Parts();
  const style = st === "sel" ? "sel" : st === "ghost" ? "sel" : item.alt && item.type === "luggage" ? "grey" : "paper";
  return { P, style };
}
function drawToken(item, cx, cy, s, st, now) {
  const P = new Parts();
  const style = st || "paper";
  if (item.type === "luggage") {
    const cells = rotCells(item.cells, cur.rot[item.id] || 0);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    const sc = Math.min(s, 56 / Math.max(wU, hU * 0.9 + 0.45));
    const v = makeView(cx, cy, sc);
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0), item, cur.rot[item.id] || 0, item.alt && style === "paper" ? S.grey : S[style]);
    P.draw(ctx, v);
  } else if (item.type === "tow") {
    const v = makeView(cx, cy + 4, s * 0.85); addTrailer(P, tfOf(0, -0.1, 0), S[style]); P.draw(ctx, v);
  } else {
    const v = makeView(cx, cy + 14, s); addFigure(P, tfOf(0, 0, 0), item.type, style); P.draw(ctx, v);
  }
}
function drawText(text, x, y, size = 16, color = INK, align = "center") {
  ctx.font = `800 ${size}px system-ui, "Rubik", "Assistant", "Noto Sans Hebrew", "Arial Hebrew", sans-serif`;
  ctx.direction = "rtl"; ctx.textAlign = align; ctx.textBaseline = "middle"; ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function badge(x, y, n) {
  ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
  drawText(String(n), x, y + 1, 15);
}
function dashRect(x, y, w, h, color, lw = 2.5) {
  ctx.setLineDash([6, 5]); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke(); ctx.setLineDash([]);
}

function validFor(item) {
  const out = { seats: [], trunk: false, hitch: false };
  const pl = plWithout(item.id), car = cur.car;
  if (item.type === "luggage") {
    if (car.largeTrunk) {
      for (let ay = 0; ay < car.trunk.rows && !out.trunk; ay++) for (let ax = 0; ax < car.trunk.cols; ax++) if (!check(car, cur.ib, pl, item, { t: "trunk", ax, ay, rot: cur.rot[item.id] || 0 })) { out.trunk = true; break; }
    }
  } else if (item.type === "tow") out.hitch = !check(car, cur.ib, pl, item, { t: "hitch" });
  else for (const s of car.seats) if (!check(car, cur.ib, pl, item, { t: "seat", seat: s.id })) out.seats.push(s.id);
  return out;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!cur) return;
  const animating = Object.keys(anims).length || bounce || fly || drag || flash || cur.hintKey;
  if (!dirty && !animating) return;
  dirty = false;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const car = cur.car;
  const selItem = cur.sel ? cur.ib[cur.sel] : drag ? cur.ib[drag.id] : null;
  const val = selItem ? validFor(selItem) : { seats: [], trunk: false, hitch: false };
  if (flash && now > flash.until) flash = null;
  if (cur.hintKey && now > cur.hintKey.until) cur.hintKey = null;
  const st = {
    pl: cur.pl, items: cur.ib, sel: cur.sel, hide: drag && cur.pl[drag.id] ? drag.id : null, anim: (id) => animOf(id, now),
    validSeats: val.seats, trunkHint: val.trunk, hitchHint: val.hitch, flash, badId: null,
    hint: cur.hintKey ? cur.hintKey.target : null, hintItem: cur.hintKey ? cur.ib[cur.hintKey.id] : null, preview: drag && drag.preview ? drag.preview : null,
  };
  if (cur.hintKey) { st.validSeats = []; st.trunkHint = false; st.hitchHint = false; }
  const P = buildScene(car, st);
  // wobble offsets: shift an item's world x via its anim.dx
  P.draw(ctx, view);
  // car name and feature tags
  drawText(car.name, W - 12, 14, 21, INK, "right");
  let tx = W - 12 - ctx.measureText(car.name).width - 12;
  const tags = []; if (car.largeTrunk) tags.push(T.carTrunk); else tags.push(T.smallTrunk); if (car.towHitch) tags.push(T.carHitch);
  ctx.font = `800 16px system-ui, "Rubik", "Assistant", "Noto Sans Hebrew", sans-serif`;
  for (const g of tags) {
    const w = ctx.measureText(g).width + 14;
    ctx.beginPath(); ctx.roundRect(tx - w, 3, w, 24, 6); ctx.fillStyle = car.largeTrunk || g === T.carHitch ? PAPER : GREY; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    drawText(g, tx - 7, 15, 16, INK, "right"); tx -= w + 6;
  }
  // "does not drive" marks above seated adults
  for (const [id, p] of Object.entries(cur.pl)) {
    const it = cur.ib[id];
    if (it.type === "adult" && it.drives === false && p.t === "seat" && !(drag && drag.id === id)) {
      const s = car.seats.find((x) => x.id === p.seat); const q = view.p(s.x + 0.45, s.y, FLOOR_Z + 1.3);
      ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, 7); ctx.fillStyle = PAPER; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, 7); ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(q.x - 7, q.y + 7); ctx.lineTo(q.x + 7, q.y - 7); ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.stroke();
    }
  }
  // small trunk label
  if (!car.largeTrunk) { const t = car.trunk; const q = view.p(0, t.y0 + (t.rows * t.cell) / 2, FLOOR_Z + 0.14); drawText("✕", q.x, q.y, 22); }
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
    if (isDrag) { dashRect(cx - p.w / 2 + 3, cy - 2, p.w - 6, p.h - 4, "#a8a392", 2); }
    else {
      drawToken(it, cx, cy + (ti.compact ? 22 : 38) - (selected ? 7 : 0), 44, selected ? "sel" : "paper", now);
      drawText(labelOf(it), cx, cy + p.h - 17, 16, selected ? ACCENT : INK);
      if (!it.extra) badge(ti.compact ? cx + p.w / 2 - 16 : cx, cy + 11, stepNo(it.id));
    }
  });
  if (!list.length && cur.state === "play") drawText("✓", W / 2, ti.top + ti.h / 2 + 8, 34);
  // dashed arrow from the selected token to a place that takes it (assembly-manual style)
  if (cur.sel && !drag && !cur.pl[cur.sel]) {
    const it = cur.ib[cur.sel], i = list.findIndex((q) => q.id === it.id);
    const v2 = validFor(it); let tg = null;
    if (v2.seats.length) { const s2 = car.seats.find((z) => z.id === v2.seats[0]); tg = view.p(s2.x, s2.y, FLOOR_Z + 0.4); }
    else if (v2.trunk) { const t2 = car.trunk; tg = view.p(t2.x0 + t2.cols * t2.cell / 2, t2.y0 + t2.rows * t2.cell / 2, FLOOR_Z + 0.3); }
    else if (v2.hitch) tg = view.p(car.hitch.x, car.hitch.y - 0.5, 0.2);
    if (tg && i >= 0) { const p = trayPos(i); dashedArrow(p.x, p.y - 4, tg.x, tg.y + 14, ACCENT); }
  }
  // fly-back ghost
  if (fly) {
    const t = Math.min(1, (now - fly.t0) / 240), e = 1 - Math.pow(1 - t, 3);
    drawGhost(cur.ib[fly.id], fly.x + (fly.tx - fly.x) * e, fly.y + (fly.ty - fly.y) * e);
    if (t >= 1) { bounce = { id: fly.id, t0: now }; fly = null; }
  }
  if (drag && drag.moved) drawGhost(cur.ib[drag.id], drag.hx, drag.hy);
}
function dashedArrow(x0, y0, x1, y1, color) {
  const mx = (x0 + x1) / 2 + (x1 > x0 ? -1 : 1) * 40, my = (y0 + y1) / 2;
  ctx.save(); ctx.setLineDash([9, 7]); ctx.lineWidth = 3.4; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke(); ctx.setLineDash([]);
  const a = Math.atan2(y1 - my, x1 - mx); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x1 - 15 * Math.cos(a - 0.45), y1 - 15 * Math.sin(a - 0.45)); ctx.lineTo(x1 - 15 * Math.cos(a + 0.45), y1 - 15 * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
}
function drawGhost(item, x, y) {
  const P = new Parts(); const s = view.s * 0.95;
  ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(x + 6, y + 30, 26, 10, 0, 0, 7); ctx.fill(); ctx.restore();
  if (item.type === "luggage") {
    const rot = cur.rot[item.id] || 0, cells = rotCells(item.cells, rot);
    const wU = (Math.max(...cells.map((c) => c[0])) + 1) * CELL, hU = (Math.max(...cells.map((c) => c[1])) + 1) * CELL;
    addLuggage(P, tfOf(-wU / 2, -hU / 2, 0.3), item, rot, S.sel);
  } else if (item.type === "tow") addTrailer(P, tfOf(0, 0, 0.3), S.sel);
  else addFigure(P, tfOf(0, 0, 0.3), item.type, "sel");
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
function carHit(x, y) {
  const car = cur.car;
  const items = Object.entries(cur.pl);
  const s = seatNear(car, view, x, y, 0.6);
  if (s) { const e = items.find(([, p]) => p.t === "seat" && p.seat === s.id); if (e) return cur.ib[e[0]]; }
  const c = trunkCellAt(car, view, x, y);
  if (c.inside) for (const [id, p] of items) if (p.t === "trunk" && cellsOf(cur.ib[id], p).some(([a, b]) => a === c.cx && b === c.cy)) return cur.ib[id];
  if (nearHitch(car, view, x, y)) { const e = items.find(([, p]) => p.t === "hitch"); if (e) return cur.ib[e[0]]; }
  return null;
}
// where would `item` go if released/tapped at (x, y)? null = nowhere in particular
function targetAt(item, x, y) {
  const car = cur.car;
  if (item.type === "luggage") {
    const c = trunkCellAt(car, view, x, y);
    if (c.near && (c.inside || car.largeTrunk)) return targetOfLuggage(item, { cx: Math.max(0, Math.min(car.trunk.cols - 1, c.cx)), cy: Math.max(0, Math.min(car.trunk.rows - 1, c.cy)) });
    if (!car.largeTrunk && c.near) return { t: "trunk", ax: 0, ay: 0, rot: 0 };
    const s = seatNear(car, view, x, y, 0.7); if (s) return { t: "seat", seat: s.id };
    return null;
  }
  if (item.type === "tow") {
    if (nearHitch(car, view, x, y)) return { t: "hitch" };
    const s = seatNear(car, view, x, y, 0.7); if (s) return { t: "seat", seat: s.id };
    const c = trunkCellAt(car, view, x, y); if (c.near) return { t: "trunk", ax: 0, ay: 0, rot: 0 };
    return null;
  }
  const s = seatNear(car, view, x, y, 0.7); if (s) return { t: "seat", seat: s.id };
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
  else { item = carHit(x, y); from = "car"; }
  drag = { id: item ? item.id : null, from, sx: x, sy: y, moved: false, hx: x, hy: y, lift: LIFT(e), startSel: cur.sel, tapX: x, tapY: y };
  if (item && !cur.sel) { /* selection happens on release */ }
});
cv.addEventListener("pointermove", (e) => {
  if (!drag || !drag.id) return;
  const { x, y } = pt(e);
  if (!drag.moved && Math.hypot(x - drag.sx, y - drag.sy) > 9) { drag.moved = true; A.pick(); cur.sel = drag.id; updateButtons(); }
  if (drag.moved) {
    drag.hx = x; drag.hy = y - drag.lift;
    const item = cur.ib[drag.id];
    drag.preview = null;
    if (item.type === "luggage" && cur.car.largeTrunk) {
      const c = trunkCellAt(cur.car, view, drag.hx, drag.hy);
      if (c.inside) { const t = targetOfLuggage(item, c); drag.preview = { cells: cellsOf(item, t), ok: !check(cur.car, cur.ib, plWithout(item.id), item, t) }; }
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
    if (hy > trayInfo.top - 6 && cur.pl[d.id]) { // dropped on the tray: take it out
      cur.hist.push({ pl: JSON.parse(JSON.stringify(cur.pl)), rot: { ...cur.rot } }); delete cur.pl[d.id]; cur.sel = null; A.pick(); updateButtons(); baseMsg(); dirty = true; return;
    }
    const target = hy < trayInfo.top - 6 ? targetAt(item, hx, hy) : null;
    if (!target) { cur.sel = null; if (!cur.pl[d.id]) fly = { id: d.id, x: hx, y: hy, tx: trayPos(unplaced().findIndex((i) => i.id === d.id)).x, ty: trayPos(unplaced().findIndex((i) => i.id === d.id)).y + 24, t0: performance.now() }; updateButtons(); dirty = true; return; }
    const ok = attempt(d.id, target);
    if (!ok && !cur.pl[d.id]) { const i = unplaced().findIndex((q) => q.id === d.id); const p = trayPos(i); fly = { id: d.id, x: hx, y: hy, tx: p.x, ty: p.y + 24, t0: performance.now() }; bounce = null; cur.sel = null; updateButtons(); }
    return;
  }
  tap(x, y, d);
});
cv.addEventListener("pointercancel", () => { drag = null; dirty = true; });

function tap(x, y, d) {
  const selId = cur.sel, sel = selId ? cur.ib[selId] : null;
  if (y >= trayInfo.top) {
    const it = trayHit(x, y);
    if (it) {
      if (sel && it.id === selId && it.type === "luggage") { rotateSel(); return; }
      cur.sel = it.id === selId ? null : it.id; A.pick();
      if (cur.sel) { const v = validFor(it); if (!v.seats.length && !v.trunk && !v.hitch && it.type !== "luggage") { /* nothing fits: tapping a slot will explain */ } }
    } else if (sel && cur.pl[selId]) { cur.hist.push({ pl: JSON.parse(JSON.stringify(cur.pl)), rot: { ...cur.rot } }); delete cur.pl[selId]; cur.sel = null; A.pick(); baseMsg(); }
    else cur.sel = null;
    updateButtons(); dirty = true; return;
  }
  const hit = carHit(x, y);
  if (sel) {
    const t = targetAt(sel, x, y);
    if (t) {
      // tapping the selected item itself deselects; luggage tapped again rotates
      if (hit && hit.id === selId) { if (sel.type === "luggage") rotateSel(); else { cur.sel = null; updateButtons(); dirty = true; } return; }
      attempt(selId, t); return;
    }
    cur.sel = null; updateButtons(); dirty = true; return;
  }
  if (hit) { cur.sel = hit.id; A.pick(); updateButtons(); dirty = true; return; }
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
window.addEventListener("resize", fitApp); window.visualViewport?.addEventListener("resize", fitApp);

(async () => {
  fitApp();
  const data = await loadData();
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
  switchCar: (i) => switchCar(i),
  plan: () => solve(cur.car, cur.items.filter((i) => !i.extra)),
  autosolve() {
    const plan = solve(cur.car, cur.items.filter((i) => !i.extra));
    if (!plan) return false;
    for (const i of unplaced()) { if (i.extra) continue; if (!attempt(i.id, plan[i.id])) return false; }
    return true;
  },
  pos(kind, a, b) {
    const r = cv.getBoundingClientRect(); let q;
    if (kind === "token") { const i = unplaced().findIndex((t) => t.id === a); const p = trayPos(i); q = { x: p.x, y: p.y + 30 }; }
    else if (kind === "seat") { const s = cur.car.seats.find((z) => z.id === a); q = view.p(s.x, s.y, FLOOR_Z + 0.4); }
    else if (kind === "cell") { const t = cur.car.trunk; q = view.p(t.x0 + (a + 0.5) * t.cell, t.y0 + (b + 0.5) * t.cell, FLOOR_Z + 0.2); }
    else if (kind === "hitch") q = view.p(cur.car.hitch.x, cur.car.hitch.y - 0.5, 0.1);
    else if (kind === "tray") q = { x: W / 2, y: trayInfo.top + trayInfo.h - 4 };
    return { x: r.left + q.x, y: r.top + q.y };
  },
  finish: () => finish(),
  get layout() { return { W, H, tray: trayInfo }; },
};
