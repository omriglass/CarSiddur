// Everything that is drawn, flat and minimal: map, cars, waiting people, HUD, screens.
import * as R from "./render.js";
import { COLS, ROWS } from "./data.js";

const DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "שבת"];
export const TOP = 46, BOTTOM = 84;
const { PAL, INK, SOFT, ROAD, ACCENT, BG } = R;

export function layout(W, H) {
  const availH = H - TOP - BOTTOM;
  const cs = Math.max(22, Math.min(W / COLS, availH / ROWS));
  return { W, H, cs, x0: (W - COLS * cs) / 2, y0: TOP + (availH - ROWS * cs) / 2 };
}
export const cellX = (L, x) => L.x0 + (x + 0.5) * L.cs;
export const cellY = (L, x, y) => L.y0 + (y + 0.5) * L.cs;
const kx = (L, k) => cellX(L, k % COLS), ky = (L, k) => cellY(L, 0, (k / COLS) | 0);
export function buildStatic() { return {}; }

function nightLevel(h) {
  const s = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  return h >= 12 ? s(18, 21, h) : 1 - s(5, 7.5, h);
}

// ---- labels: greedy placement (below, above, right, left of the pin; smaller font if nothing fits) ----------------
function labels(sim, L, st) {
  const n = sim.active.filter(Boolean).length;
  if (st.lab && st.lab.n === n) return st.lab;
  const cs = L.cs, world = sim.world, out = { n, home: null, d: [], rects: [] };
  const big = (d) => d.requests >= 15;
  const items = [{ id: "home", x: cellX(L, world.home.x), y: cellY(L, 0, world.home.y), name: world.home.name, fs: 15, hw: cs * 1.3, up: cs * 0.6, down: cs * 0.75 + 54 }];
  world.dests.forEach((d, i) => { if (sim.active[i]) items.push({ id: i, x: cellX(L, d.x), y: cellY(L, 0, d.y), name: d.name, fs: big(d) ? 14 : 12, hw: cs * 0.5 + 6, up: cs * 0.5 + 8, down: cs * 0.5 + 8 }); });
  const pins = items.map((it) => ({ x0: it.x - it.hw, x1: it.x + it.hw, y0: it.y - it.up, y1: it.y + it.down }));
  const placed = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  items.forEach((it, k) => {
    for (const fs of [it.fs, 12]) {
      const w = R.measure(it.name, fs) + 4, h = fs + 4;
      const cands = (it.id === "home" ? [[it.x, it.y - it.up - h / 2], [it.x, it.y + it.down + h / 2]] : [[it.x, it.y + it.down + h / 2], [it.x, it.y - it.up - h / 2]]).concat([ [it.x + it.hw + w / 2 + 2, it.y], [it.x - it.hw - w / 2 - 2, it.y]]);
      for (const [cx, cy] of cands) {
        const r = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
        if (r.x0 < 2 || r.x1 > L.W - 2 || r.y0 < TOP + 2 || r.y1 > L.H - BOTTOM) continue;
        if (pins.some((p, j) => j !== k && hit(r, p)) || placed.some((p) => hit(r, p))) continue;
        placed.push(r); out.rects.push(r); const res = { x: cx, y: cy, fs }; if (it.id === "home") out.home = res; else out.d[it.id] = res; return;
      }
    }
    const fs = 12, h = fs + 4, res = { x: Math.min(L.W - R.measure(it.name, fs) / 2 - 2, Math.max(R.measure(it.name, fs) / 2 + 2, it.x)), y: it.y + it.down + h / 2, fs };
    placed.push({ x0: res.x - 30, x1: res.x + 30, y0: res.y - h / 2, y1: res.y + h / 2 }); out.rects.push(placed[placed.length - 1]);
    if (it.id === "home") out.home = res; else out.d[it.id] = res;
  });
  st.lab = out;
  return out;
}

const around = (cx, cy, rad, n, a0, step) => Array.from({ length: n }, (_, i) => { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step; return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; });

// ---- the map ----------------------------------------------------------------------------------------------------
export function drawMap(sim, L, st, fx, now, bare = false) {
  const G = R.G, cs = L.cs, world = sim.world;
  if (bare) return;
  // wadi: flat pale blue cells
  G.fillStyle = "#d3e6f0";
  for (const k of world.river) G.fillRect(L.x0 + (k % COLS) * cs - 0.5, L.y0 + ((k / COLS) | 0) * cs - 0.5, cs + 1, cs + 1);
  // roads: one thin grey stroke, highways in amber
  const all = new Path2D(), fast = new Path2D();
  const link = (path, a, b) => { path.moveTo(kx(L, a), ky(L, a)); path.lineTo(kx(L, b), ky(L, b)); };
  for (const [k, r] of sim.roads) {
    all.moveTo(kx(L, k), ky(L, k)); all.lineTo(kx(L, k) + 0.01, ky(L, k));
    for (const q of sim.neighbors(k)) {
      const rq = sim.roads.get(q);
      if (!sim.isNode(q) || (rq && q < k)) continue;
      link(all, k, q); if (r.fast && rq && rq.fast) link(fast, k, q);
    }
  }
  G.strokeStyle = ROAD; G.lineWidth = cs * 0.3; G.stroke(all);
  G.strokeStyle = "#f2a541"; G.lineWidth = cs * 0.3; G.stroke(fast);
  for (const [k, r] of sim.roads) {
    const x = kx(L, k), y = ky(L, k);
    if (r.bridge) { G.strokeStyle = INK; G.lineWidth = 2; G.beginPath(); G.moveTo(x - cs * 0.32, y - cs * 0.3); G.lineTo(x + cs * 0.32, y - cs * 0.3); G.moveTo(x - cs * 0.32, y + cs * 0.3); G.lineTo(x + cs * 0.32, y + cs * 0.3); G.stroke(); }
    if (r.round) { G.beginPath(); G.arc(x, y, cs * 0.34, 0, 6.28); G.fillStyle = BG; G.fill(); G.strokeStyle = r.fast ? "#f2a541" : ROAD; G.lineWidth = cs * 0.14; G.stroke(); }
  }
  // home
  const hx = cellX(L, world.home.x), hy = cellY(L, 0, world.home.y), hr = cs * 0.5;
  G.fillStyle = INK; G.beginPath(); G.moveTo(hx - hr, hy + hr * 0.8); G.lineTo(hx - hr, hy - hr * 0.1); G.lineTo(hx, hy - hr); G.lineTo(hx + hr, hy - hr * 0.1); G.lineTo(hx + hr, hy + hr * 0.8); G.closePath(); G.fill();
  const lab = labels(sim, L, st);
  R.text(world.home.name, lab.home.x, lab.home.y, lab.home.fs, { halo: true });
  // waiting at the gate: one row of small marks per place (its colour + shape), oldest first, next to the house
  const rowsQ = world.dests.map((d, i) => ({ i, n: sim.toQ[i].length, t: sim.toQ[i][0]?.t ?? 1e9 })).filter((o) => o.n > 0).sort((a, b) => a.t - b.t).slice(0, 6);
  rowsQ.forEach((o, j) => {
    const d = world.dests[o.i], y = hy + hr + 12 + j * 9;
    for (let m = 0; m < Math.min(o.n, 8); m++) R.mark(d.shape, d.ink, hx - hr + 4 + m * 9, y, 3.8);
    if (o.n > 8) R.text("+" + (o.n - 8), hx - hr + 4 + 8 * 9 + 6, y, 11, { align: "left", dir: "ltr", weight: "600" });
  });
  // places
  world.dests.forEach((d, i) => {
    if (!sim.active[i]) return;
    const x = cellX(L, d.x), y = cellY(L, 0, d.y);
    const age = sim.time - sim.appearAt[i], grow = sim.appearAt[i] < 0 ? 1 : Math.min(1, age / 0.6), sc = grow < 1 ? 1.2 * Math.sin(grow * 1.57) : 1;
    const r = cs * 0.46 * sc, rr = r + 6;
    G.strokeStyle = SOFT; G.lineWidth = 2.5; G.beginPath(); G.arc(x, y, rr, 0, 6.28); G.stroke();
    const fill = Math.max(sim.ring[i], sim.pile(i) > sim.capOf(i) ? 0.03 : 0);
    if (fill > 0) {
      const blink = sim.ring[i] > 0.6 && Math.floor(now * 5) % 2 === 0;
      G.strokeStyle = blink ? "#9d0208" : ACCENT; G.lineWidth = 4; G.lineCap = "butt"; G.beginPath(); G.arc(x, y, rr, -Math.PI / 2, -Math.PI / 2 + fill * 6.2832); G.stroke(); G.lineCap = "round";
    }
    R.mark(d.shape, d.ink, x, y, r + 1);
    around(x, y, rr + 9, Math.min(sim.homeQ[i].length, 10), Math.PI * 0.9, 0.42).forEach((p) => R.mark(d.shape, d.ink, p[0], p[1], 4));
    for (let j = 0; j < sim.park[i]; j++) { G.fillStyle = INK; G.fillRect(x + r + 4 + j * 8, y - r - 8, 6, 6); }
    R.text(d.name, lab.d[i].x, lab.d[i].y, lab.d[i].fs, { halo: true });
  });
  // cars: small rectangles, in the colour of the place they carry someone to
  const idle = new Map();
  sim.cars.forEach((c) => {
    let x, y, ang = c.ang;
    if (c.path && c.pi < c.path.length - 1) {
      const a = c.path[c.pi], b = c.path[c.pi + 1];
      x = kx(L, a) + (kx(L, b) - kx(L, a)) * c.p; y = ky(L, a) + (ky(L, b) - ky(L, a)) * c.p;
    } else {
      x = kx(L, c.cell); y = ky(L, c.cell);
      if (c.cell === sim.homeKey) { const n = idle.get(c.cell) ?? 0; idle.set(c.cell, n + 1); x -= cs * 0.9 + (n % 2) * 12; y += -4 + Math.floor(n / 2) * 8; ang = 0; }
    }
    const w = cs * 0.52, h = cs * 0.3;
    G.save(); G.translate(x, y); G.rotate(ang);
    R.rrect(-w / 2, -h / 2, w, h, 3, c.cargo ? PAL[world.dests[c.cargo.dest].ink] : "#59606a", "#fff", 1.5);
    G.restore();
    if (c.path && c.leftAt !== undefined && sim.time - c.leftAt < 1.5) {
      const tw = R.measure(c.name, 12) / 2 + 2, ty = y + h / 2 + 10;
      const box = { x0: x - tw, x1: x + tw, y0: ty - 8, y1: ty + 8 };
      if (!lab.rects.some((q) => box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0)) R.text(c.name, x, ty, 12, { halo: true, weight: "600", alpha: Math.min(1, (1.5 - (sim.time - c.leftAt)) * 2) });
    }
  });
  // night: a flat dark-blue wash over the map
  const nl = nightLevel(sim.hour);
  if (nl > 0.02) { G.fillStyle = `rgba(20,30,70,${(nl * 0.22).toFixed(3)})`; G.fillRect(L.x0 - 6, L.y0 - 6, COLS * cs + 12, ROWS * cs + 12); }
  for (const f of fx) {
    const a = f.age, x = cellX(L, f.x), y = cellY(L, 0, f.y);
    if (f.type === "deliver" && a < 0.8) {
      const tx = x + cs * 0.5, ty = y - cs * 0.4 - a * 16, tw = R.measure("+" + f.n, 13) / 2 + 2;
      if (!lab.rects.some((q) => tx - tw < q.x1 && tx + tw > q.x0 && ty - 8 < q.y1 && ty + 8 > q.y0)) R.text("+" + f.n, tx, ty, 13, { alpha: 1 - a / 0.8, dir: "ltr", halo: true });
    } else if (f.type === "ring" && a < 1.2) {
      G.globalAlpha = 1 - a / 1.2; G.strokeStyle = INK; G.lineWidth = 3; G.beginPath(); G.arc(x, y, a * 60, 0, 6.28); G.stroke(); G.globalAlpha = 1;
    }
  }
}

// ---- HUD --------------------------------------------------------------------------------------------------------
export function drawHud(sim, L, ui) {
  const G = R.G, { W, H } = L;
  G.fillStyle = BG; G.fillRect(0, 0, W, TOP); G.fillRect(0, H - BOTTOM, W, BOTTOM);
  G.fillStyle = SOFT; G.fillRect(0, TOP - 1, W, 1); G.fillRect(0, H - BOTTOM, W, 1);
  G.fillStyle = INK; G.fillRect(0, TOP - 3, W * ((sim.hours % 168) / 168), 3); // week progress
  R.text(String(sim.delivered), W - 14, 22, 24, { align: "right" });
  R.text("נוסעים", W - 14 - R.measure(String(sim.delivered), 24) - 8, 24, 16, { align: "right", weight: "500" });
  const dayName = sim.dow === 6 ? "שבת" : DAYS[sim.dow];
  const hh = String(Math.floor(sim.hour)).padStart(2, "0") + ":" + String(Math.floor(((sim.hour % 1) * 60) / 15) * 15).padStart(2, "0");
  R.text("שבוע " + sim.week + " · " + dayName + " " + hh, W / 2 - 8, 22, 16);
  const inv = sim.inv;
  R.text("כביש " + inv.roads + " · גשר " + inv.bridges + (sim.cap > 1 ? " · קארפול " + sim.cap : ""), W / 2, H - BOTTOM + 14, 14, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
  const box = (text, y) => { const w = Math.min(W - 24, 330); R.rrect(W / 2 - w / 2, y, w, 40, 8, "#fff", INK, 1.5); R.text(text, W / 2, y + 20, 15); };
  if (ui.hint) box(ui.hint, TOP + 10);
  if (ui.toast && !ui.noToast) box(ui.toast, TOP + 10 + (ui.hint ? 48 : 0));
}

export function drawButton(b) {
  const G = R.G, on = b.active, off = b.flat && b.count === 0;
  G.save();
  if (off) G.globalAlpha = 0.45;
  const fg = on ? "#fff" : INK;
  const iconOnly = b.icon === "pause" || b.icon === "play" || b.icon === "sound" || b.icon === "mute";
  if (!iconOnly) R.rrect(b.x, b.y, b.w, b.h, 8, on ? INK : "#fff", on ? INK : SOFT, 1.5);
  const cx = b.x + b.w / 2, cy = b.y + (b.label && b.icon ? b.h * 0.38 : b.h / 2);
  G.strokeStyle = fg; G.fillStyle = fg; G.lineWidth = 2.4;
  switch (b.icon) {
    case "road": G.beginPath(); G.moveTo(cx - 11, cy + 7); G.quadraticCurveTo(cx - 2, cy - 11, cx + 11, cy - 6); G.stroke(); break;
    case "erase": G.save(); G.translate(cx, cy); G.rotate(-0.5); G.strokeRect(-10, -6, 20, 12); G.restore(); break;
    case "hwy": G.strokeStyle = on ? "#fff" : "#f2a541"; G.lineWidth = 5; G.beginPath(); G.moveTo(cx - 11, cy + 6); G.lineTo(cx + 11, cy - 6); G.stroke(); break;
    case "round": G.beginPath(); G.arc(cx, cy, 9, 0, 6.28); G.stroke(); break;
    case "park": G.fillRect(cx - 9, cy - 9, 18, 18); G.fillStyle = on ? INK : "#fff"; G.font = `700 14px ${R.FONT}`; G.textAlign = "center"; G.textBaseline = "middle"; G.fillText("P", cx, cy + 1); break;
    case "pause": G.fillRect(cx - 7, cy - 8, 5, 16); G.fillRect(cx + 2, cy - 8, 5, 16); break;
    case "sound": case "mute":
      G.beginPath(); G.moveTo(cx - 9, cy - 4); G.lineTo(cx - 4, cy - 4); G.lineTo(cx + 2, cy - 9); G.lineTo(cx + 2, cy + 9); G.lineTo(cx - 4, cy + 4); G.lineTo(cx - 9, cy + 4); G.closePath(); G.fill();
      if (b.icon === "sound") { G.beginPath(); G.arc(cx + 3, cy, 6, -0.9, 0.9); G.stroke(); } else { G.strokeStyle = ACCENT; G.beginPath(); G.moveTo(cx + 4, cy - 7); G.lineTo(cx + 11, cy + 7); G.stroke(); }
      break;
    default: break;
  }
  G.restore();
  if (b.label && b.icon && !iconOnly) R.text(b.label + (b.count !== undefined ? " " + b.count : ""), cx, b.y + b.h - 12, 12, { color: fg, weight: "600", alpha: off ? 0.45 : 1 });
  else if (b.label) R.text(b.label, cx, b.y + b.h / 2, 18, { color: fg });
}

// ---- screens ----------------------------------------------------------------------------------------------------
export function drawUpgrade(sim, L, cards) {
  const { W } = L;
  R.text("סוף שבוע " + (sim.week - 1), W / 2, 96, 26);
  R.text("בחרו שדרוג אחד", W / 2, 130, 17, { weight: "500" });
  cards.forEach((c) => {
    R.rrect(c.x, c.y, c.w, c.h, 10, "#fff", INK, 2);
    R.text(c.opt.title, c.x + c.w / 2, c.y + 46, 26);
    R.text(c.opt.sub, c.x + c.w / 2, c.y + 88, 20, { color: ACCENT });
    R.text(c.opt.desc, c.x + c.w / 2, c.y + 128, 15, { weight: "500" });
  });
}

export function drawStart(L, ui, now) {
  const { W, H } = L, G = R.G;
  // a tiny decorative map: home, three places, roads
  const cx = W / 2, cy = 200, cl = [[-90, -40], [80, -60], [20, 60]];
  G.strokeStyle = ROAD; G.lineWidth = 9; G.beginPath(); cl.forEach(([x, y]) => { G.moveTo(cx, cy); G.lineTo(cx + x, cy + y); }); G.stroke();
  G.fillStyle = INK; G.beginPath(); G.moveTo(cx - 20, cy + 16); G.lineTo(cx - 20, cy - 4); G.lineTo(cx, cy - 22); G.lineTo(cx + 20, cy - 4); G.lineTo(cx + 20, cy + 16); G.closePath(); G.fill();
  cl.forEach(([x, y], i) => { R.mark(i * 2 + 1, i * 3 + 1, cx + x, cy + y, 17); });
  const t = (now * 0.5) % 1; G.fillStyle = PAL[1]; G.fillRect(cx + cl[1][0] * t - 7, cy + cl[1][1] * t - 4, 14, 8);
  R.text("סידור כבישים", W / 2, 96, 40);
  R.text(ui.subtitle, W / 2, 300, 16, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
  ui.lines.forEach((s, i) => R.text(s, W / 2, ui.linesY + i * 26, 16, { weight: "500" }));
  if (ui.best) R.text(ui.best, W / 2, H - 28, 14, { weight: "500" });
}

export function drawOver(sim, L, ui) {
  const { W } = L;
  const w = Math.min(W - 30, 340), x = W / 2 - w / 2, y = 130;
  R.rrect(x, y, w, 360, 10, "#fff", INK, 2);
  R.text("הכביש נסתם", W / 2, y + 52, 32);
  R.text("התור אל " + sim.world.dests[sim.over.i].name + " עלה על גדותיו", W / 2, y + 94, 16, { weight: "500" });
  R.text(String(sim.delivered), W / 2, y + 160, 64, { color: ACCENT });
  R.text("נוסעים הגיעו", W / 2, y + 210, 18);
  R.text(ui.bestLine, W / 2, y + 242, 16, { weight: "500" });
  R.text(ui.factLine, W / 2, y + 270, 14, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
}

export function drawPause(L) {
  R.G.fillStyle = "rgba(246,243,234,0.85)"; R.G.fillRect(0, TOP, L.W, L.H - TOP - BOTTOM);
  R.text("הפסקה", L.W / 2, L.H / 2 - 20, 40);
  R.text("הקישו להמשך", L.W / 2, L.H / 2 + 24, 18, { weight: "500" });
}

// ---- first-play tutorial ----------------------------------------------------------------------------------------
export function drawTutorial(sim, L, tut, now) {
  const G = R.G, { W } = L, world = sim.world, d0 = world.dests[0];
  const hx = cellX(L, world.home.x), hy = cellY(L, 0, world.home.y), dx = cellX(L, d0.x), dy = cellY(L, 0, d0.y);
  const texts = ["גררו אצבע מהבית אל " + d0.name, "רכב יוצא! הוא נוסע לבד ומסיע את הממתינים", "אל תתנו לטבעת האדומה להתמלא"];
  const w = Math.min(W - 24, 330);
  R.rrect(W / 2 - w / 2, TOP + 10, w, 40, 8, "#fff", INK, 1.5);
  R.text(texts[tut.step], W / 2, TOP + 30, 15);
  R.text((tut.step + 1) + "/3", W / 2 + w / 2 - 20, TOP + 20, 11, { weight: "500" });
  if (tut.step === 0) {
    const pts = [[hx, hy], [dx, hy], [dx, dy]];
    const len = Math.abs(dx - hx) + Math.abs(dy - hy), t = Math.min(1, ((now * 0.45) % 1.3));
    G.save(); G.strokeStyle = ACCENT; G.lineWidth = 4; G.setLineDash([9, 8]); G.beginPath(); pts.forEach((p, i) => (i ? G.lineTo(p[0], p[1]) : G.moveTo(p[0], p[1]))); G.stroke(); G.restore();
    let rem = t * len, fx = hx, fy = hy;
    for (let i = 1; i < pts.length; i++) { const sl = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (rem <= sl || i === pts.length - 1) { const f = sl ? Math.min(1, rem / sl) : 0; fx = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f; fy = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f; break; } rem -= sl; }
    G.fillStyle = ACCENT; G.beginPath(); G.arc(fx, fy, 11, 0, 6.28); G.fill(); G.strokeStyle = "#fff"; G.lineWidth = 2.5; G.stroke();
  } else if (tut.step === 2) {
    G.strokeStyle = ACCENT; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(now * 6); G.beginPath(); G.arc(dx, dy, L.cs * 0.46 + 14, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
}
