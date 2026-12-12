// Everything that is drawn: flat, minimal. Map, roads, buildings, cars, HUD, screens.
import * as R from "./render.js";
import { COLS, ROWS, TYPES, cx as keyX, cy as keyY } from "./data.js";
import { REVEAL_EVERY } from "./sim.js";
import { ringArc, RING_R, LANE } from "./sim.js";

const DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "שבת"];
export const TOP = 70;
export let BOTTOM = 84;
export const setInset = (px) => { BOTTOM = 84 + Math.round(px); };
export const MAX_Z = 52;
const { PAL, INK, SOFT, ACCENT, BG } = R;
const EDGE = "#a9b0b9", SURF = "#d7dbe0", HEDGE = "#cf8a1e", HSURF = "#f6bb4e", GOOD = "#2f9e6b", BAD = "#e63946";
const GRASS = "#e9f0d8", TUFT = "#d9e5c0", WATER = "#cfe4f1", WATER2 = "#b6d4e8", SAND = "#efe3bf", ROOF = "#c9573a", HOMEBODY = "#f4e8d3";
export const TCOL = TYPES.map((t) => t.color);
const homeCol = (b) => (b.type >= 0 ? TCOL[b.type] : ROOF); // a home's colour is the kind of place it sends to
const homeLabel = (b) => b.name;

export function layout(W, H) {
  const availH = H - TOP - BOTTOM;
  const fit = Math.max(16, Math.min(W / COLS, availH / ROWS));
  return { W, H, fit, cs: fit, x0: (W - COLS * fit) / 2, y0: TOP + (availH - ROWS * fit) / 2 };
}
// camera: { cx, cy, z } = centre in cell units (cell i spans i..i+1) and pixels per cell
export function applyCamera(L, cam) {
  L.cs = cam.z; L.x0 = L.W / 2 - cam.cx * cam.z; L.y0 = (TOP + L.H - BOTTOM) / 2 - cam.cy * cam.z;
}
export function viewRect(L) { return { x0: -L.x0 / L.cs, x1: (L.W - L.x0) / L.cs, y0: (TOP - L.y0) / L.cs, y1: (L.H - BOTTOM - L.y0) / L.cs }; }
// the cells a building really covers: footprint plus its driveway cells
export function bbox(b) {
  if (b.house) return { x0: Math.min(b.x, b.block.x0), x1: Math.max(b.x + 1, b.block.x1), y0: Math.min(b.y, b.block.y0), y1: Math.max(b.y + 1, b.block.y1) }; // room for the whole town
  return { x0: Math.min(b.x, ...b.ports.map((p) => p.x)), x1: Math.max(b.x + b.w, ...b.ports.map((p) => p.x + 1)), y0: Math.min(b.y, ...b.ports.map((p) => p.y)), y1: Math.max(b.y + b.h, ...b.ports.map((p) => p.y + 1)) };
}
// where the camera wants to be: framing every building shown, and the next one shortly before it appears
export function cameraTarget(sim, L, curZ) {
  const ids = [];
  sim.B.forEach((b, i) => { if (sim.active[i]) ids.push(i); });
  const nxt = sim.nextBuilding();
  if (nxt >= 0 && sim.armed && sim.time >= sim.nextReveal - 22) ids.push(nxt);
  const bs = ids.map((i) => bbox(sim.B[i]));
  const x0 = Math.min(...bs.map((b) => b.x0)), x1 = Math.max(...bs.map((b) => b.x1)), y0 = Math.min(...bs.map((b) => b.y0)), y1 = Math.max(...bs.map((b) => b.y1));
  const vw = L.W, vh = L.H - TOP - BOTTOM, mx = 0.9, my = 1.8;
  const z = Math.min(MAX_Z, Math.max(L.fit, Math.min(vw / (x1 - x0 + 2 * mx), vh / (y1 - y0 + 2 * my))));
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const zc = curZ ?? z, hw = vw / (2 * zc), hh = vh / (2 * zc);
  cx = COLS <= 2 * hw ? COLS / 2 : Math.min(COLS - hw, Math.max(hw, cx));
  cy = ROWS <= 2 * hh ? ROWS / 2 : Math.min(ROWS - hh, Math.max(hh, cy));
  return { cx, cy, z };
}
export const cellX = (L, x) => L.x0 + (x + 0.5) * L.cs;
export const cellY = (L, x, y) => L.y0 + (y + 0.5) * L.cs;
const kx = (L, k) => cellX(L, keyX(k)), ky = (L, k) => cellY(L, 0, keyY(k));
export function buildStatic() { return {}; }
const wcache = new Map();
const mw = (str, fs, wt) => { const k = str + fs + wt; let w = wcache.get(k); if (w === undefined) { w = R.measure(str, fs, wt); wcache.set(k, w); } return w; };

function nightLevel(h) {
  const s = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  return h >= 12 ? s(18, 21, h) : 1 - s(5, 7.5, h);
}
const hash = (x, y, n) => { let h = (x * 374761393 + y * 668265263 + n * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---- labels: greedy placement on a solid backing (below, above, right, left of the building) ------------------------
function labels(sim, L) {
  const cs = L.cs, out = { b: [], rects: [] }, items = [];
  sim.B.forEach((b, i) => {
    if (!sim.active[i]) return;
    let bb = bbox(b);
    if (b.house) { // a town has one label, on its first house, clear of all its houses
      const own = sim.B.filter((o, j) => sim.active[j] && o.house && o.town === b.town);
      if (!b.first) return;
      bb = { x0: Math.min(...own.map((o) => o.x)), x1: Math.max(...own.map((o) => o.x + 1)), y0: Math.min(...own.map((o) => o.y)), y1: Math.max(...own.map((o) => o.y + 1)) };
    }
    items.push({ i, b, x: L.x0 + (b.house ? (bb.x0 + bb.x1) / 2 : b.x + b.w / 2) * cs, r: { x0: L.x0 + bb.x0 * cs, x1: L.x0 + bb.x1 * cs + (b.kind === "home" && !b.house ? cs * 0.45 : 0), y0: L.y0 + bb.y0 * cs, y1: L.y0 + bb.y1 * cs }, fs: b.unique ? 16 : b.house ? 13 : b.kind === "home" ? 15 : 14 });
  });
  const pins = items.map((it) => it.r);
  const placed = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  items.sort((a, b) => (b.b.unique ? 1 : 0) - (a.b.unique ? 1 : 0) || a.i - b.i);
  items.forEach((it) => {
    const k = pins.indexOf(it.r);
    for (const fs of [it.fs, 13]) {
      const w = mw(it.b.name, fs, "700") + 14, h = fs + 8;
      const cands = [[it.x, it.r.y1 + h / 2 + 1], [it.x, it.r.y0 - h / 2 - 1], [it.r.x1 + w / 2 + 2, (it.r.y0 + it.r.y1) / 2], [it.r.x0 - w / 2 - 2, (it.r.y0 + it.r.y1) / 2]];
      for (const [cx, cy] of cands) {
        const r = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
        if (r.x0 < 2 || r.x1 > L.W - 2 || r.y0 < TOP + 2 || r.y1 > L.H - BOTTOM) continue;
        if (pins.some((p, j) => j !== k && hit(r, p)) || placed.some((p) => hit(r, p))) continue;
        placed.push(r); out.rects.push(r); out.b[it.i] = { x: cx, y: cy, fs, w, h }; return;
      }
    }
    const fs = 13, w = mw(it.b.name, fs, "700") + 14, h = fs + 8, cx = Math.min(L.W - w / 2 - 2, Math.max(w / 2 + 2, it.x)), cy = it.r.y1 + h / 2 + 1;
    const r = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 }; placed.push(r); out.rects.push(r); out.b[it.i] = { x: cx, y: cy, fs, w, h };
  });
  return out;
}
const hitRect = (rects, x0, y0, x1, y1) => rects.some((q) => x0 < q.x1 && x1 > q.x0 && y0 < q.y1 && y1 > q.y0);

// ---- car pose: smooth curve through the cells, in the right-hand lane ---------------------------------------------------
export function carPose(L, c, ctlAt) {
  const path = c.path, n = path.length, s = c.pi + c.p, round = (i) => i > 0 && i < n - 1 && ctlAt?.(path[i]) === "round";
  const P = (j) => [kx(L, path[j]), ky(L, path[j])];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const at = (v) => {
    const i = Math.max(0, Math.min(n - 1, Math.round(v))), t = Math.min(1, Math.max(0, v - (i - 0.5))), q = 1 - t, C = P(i);
    if (round(i)) { // round the island
      const r = ringArc(path, i), th = r.from - r.sweep * t, e = (2 * t - 1) ** 4, R0 = (RING_R + ((t < 0.5 ? r.r0 : r.r1) - RING_R) * e) * L.cs;
      return { x: C[0] + Math.cos(th) * R0, y: C[1] + Math.sin(th) * R0, ang: 0 };
    }
    const A = i > 0 ? mid(P(i - 1), C) : [2 * C[0] - (P(1)[0] + C[0]) / 2, 2 * C[1] - (P(1)[1] + C[1]) / 2];
    const B = i < n - 1 ? mid(C, P(i + 1)) : [2 * C[0] - A[0], 2 * C[1] - A[1]];
    const x = q * q * A[0] + 2 * q * t * C[0] + t * t * B[0], y = q * q * A[1] + 2 * q * t * C[1] + t * t * B[1];
    const dx = 2 * q * (C[0] - A[0]) + 2 * t * (B[0] - C[0]), dy = 2 * q * (C[1] - A[1]) + 2 * t * (B[1] - C[1]), len = Math.hypot(dx, dy) || 1;
    return { x: x + (-dy / len) * L.cs * LANE, y: y + (dx / len) * L.cs * LANE, ang: Math.atan2(dy, dx) };
  };
  const p = at(s);
  if (round(Math.round(s)) || round(Math.round(s + 0.12)) || round(Math.round(s - 0.12))) { const u = at(s - 0.12), v = at(s + 0.12); p.ang = Math.atan2(v.y - u.y, v.x - u.x); }
  return p;
}
function drawCar(G, x, y, ang, color, cs, n = 0) {
  const len = cs * 0.56, wid = cs * 0.32;
  G.save(); G.translate(x, y); G.rotate(ang);
  G.fillStyle = "rgba(0,0,0,0.18)"; G.beginPath(); G.roundRect(-len / 2 + 1.5, -wid / 2 + 2.5, len, wid, wid * 0.42); G.fill();
  G.fillStyle = "#2b2f36"; // wheels peeking out
  for (const sx of [-0.28, 0.27]) for (const sy of [-1, 1]) { G.beginPath(); G.roundRect(len * sx - len * 0.1, sy * wid * 0.5 - (sy > 0 ? 0 : wid * 0.07) - wid * 0.01, len * 0.2, wid * 0.08, 1.2); G.fill(); }
  G.fillStyle = color; G.beginPath(); G.roundRect(-len / 2, -wid / 2, len, wid, wid * 0.42); G.fill();
  G.fillStyle = "rgba(255,255,255,0.22)"; G.beginPath(); G.roundRect(-len * 0.46, -wid * 0.46, len * 0.92, wid * 0.3, wid * 0.2); G.fill(); // glossy top
  G.fillStyle = "rgba(255,255,255,0.8)"; G.beginPath(); G.roundRect(len * 0.06, -wid * 0.36, len * 0.24, wid * 0.72, wid * 0.14); G.fill(); // windscreen
  G.fillStyle = "rgba(0,0,0,0.16)"; G.beginPath(); G.roundRect(-len * 0.33, -wid * 0.34, len * 0.34, wid * 0.68, wid * 0.14); G.fill(); // roof
  G.fillStyle = "#fff6c8"; for (const s of [-1, 1]) { G.beginPath(); G.arc(len * 0.47, s * wid * 0.28, Math.max(1, wid * 0.08), 0, 6.28); G.fill(); }
  G.fillStyle = "#e63946"; for (const s of [-1, 1]) { G.beginPath(); G.arc(-len * 0.47, s * wid * 0.28, Math.max(0.8, wid * 0.06), 0, 6.28); G.fill(); }
  G.restore();
}

const around = (cx, cy, rad, n, a0, step) => Array.from({ length: n }, (_, i) => { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step; return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; });

// kind glyphs, drawn in a box of size s centred on (cx, cy)
function glyph(t, cx, cy, s, col, unique = false) {
  const G = R.G; G.save(); G.fillStyle = col; G.strokeStyle = col; G.lineCap = "round"; G.lineJoin = "round";
  if (t === 0) { // city and sea: towers over a wave
    const hs = unique ? [0.5, 0.95, 0.7, 0.4] : [0.55, 0.9, 0.65], bw = s / (hs.length + 0.6);
    hs.forEach((h, i) => G.fillRect(cx - s / 2 + 0.2 * bw + i * bw * 1.1, cy + s * 0.18 - h * s * 0.7, bw * 0.9, h * s * 0.7));
    G.lineWidth = Math.max(1.5, s * 0.08); G.beginPath(); G.moveTo(cx - s / 2, cy + s * 0.36); G.quadraticCurveTo(cx - s / 4, cy + s * 0.22, cx, cy + s * 0.36); G.quadraticCurveTo(cx + s / 4, cy + s * 0.5, cx + s / 2, cy + s * 0.36); G.stroke();
  } else if (t === 1) { // cross
    const a = s * 0.2, l = s * 0.5; G.fillRect(cx - a, cy - l, a * 2, l * 2); G.fillRect(cx - l, cy - a, l * 2, a * 2);
  } else if (t === 2) { // train
    G.beginPath(); G.roundRect(cx - s * 0.32, cy - s * 0.42, s * 0.64, s * 0.72, s * 0.14); G.fill();
    G.fillStyle = "#fff"; G.fillRect(cx - s * 0.22, cy - s * 0.3, s * 0.44, s * 0.24); G.beginPath(); G.arc(cx - s * 0.16, cy + s * 0.12, s * 0.06, 0, 6.28); G.arc(cx + s * 0.16, cy + s * 0.12, s * 0.06, 0, 6.28); G.fill();
    G.strokeStyle = col; G.lineWidth = Math.max(1.5, s * 0.07); G.beginPath(); G.moveTo(cx - s * 0.4, cy + s * 0.46); G.lineTo(cx + s * 0.4, cy + s * 0.46); G.stroke();
  } else if (t === 4) { // the sea: a sun over two waves
    G.beginPath(); G.arc(cx, cy - s * 0.2, s * 0.22, 0, 6.28); G.fill(); G.lineWidth = Math.max(1.8, s * 0.1);
    for (const o of [0.16, 0.4]) { G.beginPath(); G.moveTo(cx - s / 2, cy + s * o); G.quadraticCurveTo(cx - s / 4, cy + s * (o - 0.16), cx, cy + s * o); G.quadraticCurveTo(cx + s / 4, cy + s * (o + 0.16), cx + s / 2, cy + s * o); G.stroke(); }
  } else { // tree
    G.beginPath(); G.arc(cx, cy - s * 0.12, s * 0.34, 0, 6.28); G.fill(); G.arc(cx - s * 0.2, cy + s * 0.04, s * 0.22, 0, 6.28); G.fill(); G.beginPath(); G.arc(cx + s * 0.2, cy + s * 0.04, s * 0.22, 0, 6.28); G.fill();
    G.fillRect(cx - s * 0.06, cy + s * 0.1, s * 0.12, s * 0.34);
  }
  G.restore();
}
function houseGlyph(cx, cy, s, col, fill = true) {
  const G = R.G; G.save(); G.fillStyle = col; G.strokeStyle = col; G.lineWidth = 2; G.lineJoin = "round";
  G.beginPath(); G.moveTo(cx - s * 0.5, cy + s * 0.42); G.lineTo(cx - s * 0.5, cy - s * 0.05); G.lineTo(cx, cy - s * 0.5); G.lineTo(cx + s * 0.5, cy - s * 0.05); G.lineTo(cx + s * 0.5, cy + s * 0.42); G.closePath(); fill ? G.fill() : G.stroke(); G.restore();
}
export { glyph, houseGlyph };

// ---- tiny icons (toolbar, cards) -----------------------------------------------------------------------------------------
export function icon(kind, cx, cy, s, fg = INK) {
  const G = R.G; G.save(); G.lineCap = "round"; G.lineJoin = "round";
  switch (kind) {
    case "road": G.strokeStyle = EDGE; G.lineWidth = s * 0.5; G.beginPath(); G.moveTo(cx - s * 0.5, cy + s * 0.3); G.quadraticCurveTo(cx - s * 0.1, cy - s * 0.5, cx + s * 0.5, cy - s * 0.2); G.stroke(); G.strokeStyle = fg === "#fff" ? "#fff" : SURF; G.lineWidth = s * 0.34; G.stroke(); break;
    case "erase": G.save(); G.translate(cx, cy); G.rotate(-0.5); G.fillStyle = fg === "#fff" ? "#fff" : BAD; G.beginPath(); G.roundRect(-s * 0.5, -s * 0.28, s, s * 0.56, 3); G.fill(); G.fillStyle = fg === "#fff" ? INK : "#fff"; G.fillRect(-s * 0.1, -s * 0.28, 2.5, s * 0.56); G.restore(); break;
    case "light": G.fillStyle = fg === "#fff" ? "#fff" : INK; G.beginPath(); G.roundRect(cx - s * 0.2, cy - s * 0.5, s * 0.4, s, 4); G.fill(); [["#e63946", -0.3], ["#f2a541", 0], [GOOD, 0.3]].forEach(([c, o]) => { G.fillStyle = c; G.beginPath(); G.arc(cx, cy + o * s, s * 0.09, 0, 6.28); G.fill(); }); break;
    case "round": G.strokeStyle = fg === "#fff" ? "#fff" : EDGE; G.lineWidth = s * 0.3; G.beginPath(); G.arc(cx, cy, s * 0.38, 0, 6.28); G.stroke(); G.fillStyle = "#8fcf9f"; G.beginPath(); G.arc(cx, cy, s * 0.14, 0, 6.28); G.fill(); break;
    case "hwy": G.strokeStyle = HEDGE; G.lineWidth = s * 0.46; G.beginPath(); G.moveTo(cx - s * 0.5, cy + s * 0.3); G.lineTo(cx + s * 0.5, cy - s * 0.3); G.stroke(); G.strokeStyle = HSURF; G.lineWidth = s * 0.3; G.stroke(); break;
    case "bridge": G.fillStyle = "#cfe3ee"; G.fillRect(cx - s * 0.5, cy - s * 0.4, s, s * 0.8); G.strokeStyle = EDGE; G.lineWidth = s * 0.34; G.beginPath(); G.moveTo(cx - s * 0.6, cy); G.lineTo(cx + s * 0.6, cy); G.stroke(); G.strokeStyle = "#8a6d3b"; G.lineWidth = 2.5; [-0.3, 0.3].forEach((o) => { G.beginPath(); G.moveTo(cx - s * 0.2, cy + o * s); G.lineTo(cx + s * 0.2, cy + o * s); G.stroke(); }); break;
    case "car": drawCar(G, cx, cy, -0.3, PAL[1], s * 1.7); break;
    case "undo": G.strokeStyle = fg; G.lineWidth = 2.6; G.beginPath(); G.arc(cx + 1, cy + 1, s * 0.34, Math.PI * 1.1, Math.PI * 2.15); G.stroke(); G.fillStyle = fg; G.beginPath(); G.moveTo(cx - s * 0.5, cy - s * 0.05); G.lineTo(cx - s * 0.16, cy - s * 0.12); G.lineTo(cx - s * 0.32, cy + s * 0.22); G.closePath(); G.fill(); break;
    case "park": G.fillStyle = fg === "#fff" ? "#fff" : "#3d5a98"; G.beginPath(); G.roundRect(cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.84, 6); G.fill(); R.text("P", cx, cy + 1, s * 0.8, { color: fg === "#fff" ? INK : "#fff" }); break;
    default: break;
  }
  G.restore();
}

// ---- the map ------------------------------------------------------------------------------------------------------------------
function wrap(str, maxW, size, wt = "700") {
  const words = str.split(" "), lines = [];
  let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (cur && R.measure(t, size, wt) > maxW) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
export { wrap };

// buildings touching the cell from the side (not through a driveway): the contact point on the building edge
function contactOf(sim, L, k) {
  const x = k % COLS, y = (k / COLS) | 0, out = [];
  if (sim.isPort(k)) return out;
  sim.B.forEach((b, i) => {
    if (!sim.active[i] || b.house) return;
    const inX = x >= b.x && x < b.x + b.w, inY = y >= b.y && y < b.y + b.h;
    if (inX && y === b.y - 1) out.push({ i, px: cellX(L, x), py: L.y0 + b.y * L.cs });
    else if (inX && y === b.y + b.h) out.push({ i, px: cellX(L, x), py: L.y0 + (b.y + b.h) * L.cs });
    else if (inY && x === b.x - 1) out.push({ i, px: L.x0 + b.x * L.cs, py: cellY(L, 0, y) });
    else if (inY && x === b.x + b.w) out.push({ i, px: L.x0 + (b.x + b.w) * L.cs, py: cellY(L, 0, y) });
  });
  return out;
}

function drawBuilding(sim, L, i, now) {
  const G = R.G, b = sim.B[i], cs = L.cs, x0 = L.x0 + b.x * cs, y0 = L.y0 + b.y * cs, w = b.w * cs, h = b.h * cs, m = cs * 0.08;
  const age = sim.time - sim.appearAt[i], grow = sim.appearAt[i] <= 0 ? 1 : Math.min(1, age / 0.6);
  G.save();
  if (grow < 1) { const s = 0.5 + 0.55 * Math.sin(grow * 1.5708); G.translate(x0 + w / 2, y0 + h / 2); G.scale(s, s); G.translate(-(x0 + w / 2), -(y0 + h / 2)); G.globalAlpha = Math.min(1, grow * 2); }
  const bx = x0 + m, by = y0 + m, bw = w - 2 * m, bh = h - 2 * m, rr = cs * 0.14;
  if (!b.house) { G.save(); G.shadowColor = "rgba(45,55,30,0.30)"; G.shadowBlur = cs * 0.26; G.shadowOffsetY = cs * 0.1; G.fillStyle = "#fff"; G.beginPath(); G.roundRect(bx, by, bw, bh, rr); G.fill(); G.restore(); }
  if (b.house) { // the threshold of its driveway, in the town's colour
    const k = b.ports[0].k, d = sim.driveway(i);
    if (d !== undefined) { const a = Math.atan2(ky(L, d) - ky(L, k), kx(L, d) - kx(L, k)), far = (Math.abs(Math.cos(a)) > 0.9 || Math.abs(Math.sin(a)) > 0.9 ? 0.5 : 0.6) * cs; G.save(); G.translate(kx(L, k), ky(L, k)); G.rotate(a); G.fillStyle = homeCol(b); G.fillRect(far - cs * 0.08, -cs * 0.25, cs * 0.14, cs * 0.5); G.restore(); }
  }
  if (b.house) { // a small house: walls, a gable roof in the town's colour, a door
    const c = homeCol(b), ax = bx + bw / 2;
    G.fillStyle = HOMEBODY; G.beginPath(); G.roundRect(bx + bw * 0.06, by + bh * 0.4, bw * 0.88, bh * 0.58, 2); G.fill();
    G.fillStyle = c; G.beginPath(); G.moveTo(bx - bw * 0.04, by + bh * 0.55); G.lineTo(ax, by - bh * 0.04); G.lineTo(bx + bw * 1.04, by + bh * 0.55); G.closePath(); G.fill();
    G.fillStyle = "rgba(0,0,0,0.12)"; G.beginPath(); G.moveTo(ax, by - bh * 0.04); G.lineTo(bx + bw * 1.04, by + bh * 0.55); G.lineTo(ax, by + bh * 0.55); G.closePath(); G.fill();
    G.fillStyle = "#6b5a49"; G.fillRect(ax - bw * 0.1, by + bh * 0.68, bw * 0.2, bh * 0.3);
    G.restore(); return;
  }
  if (b.kind === "home") {
    G.fillStyle = HOMEBODY; G.beginPath(); G.roundRect(bx, by, bw, bh, rr); G.fill();
    const rh = bh * (b.h === 1 ? 0.58 : 0.5);
    G.fillStyle = homeCol(b); G.beginPath(); G.roundRect(bx - m * 0.4, by - m * 0.3, bw + m * 0.8, rh, rr); G.fill();
    if (b.type < 0) { // sends everywhere: all four colours on the roof
      G.fillStyle = "#fff"; G.fillRect(bx + bw * 0.06, by + rh * 0.12, bw * 0.88, rh * 0.36);
      TCOL.forEach((c, j) => { G.fillStyle = c; G.fillRect(bx + bw * (0.08 + j * 0.17), by + rh * 0.17, bw * 0.155, rh * 0.26); });
    } else { G.fillStyle = "rgba(255,255,255,0.18)"; G.fillRect(bx + bw * 0.04, by + rh * 0.18, bw * 0.92, rh * 0.14); } // roof tile line
    G.fillStyle = "rgba(0,0,0,0.16)"; G.fillRect(bx + bw * 0.04, by + rh * 0.62, bw * 0.92, rh * 0.1);
    G.fillStyle = "#8a4a33"; G.fillRect(bx + bw * 0.78, by - m * 0.9, cs * 0.16, cs * 0.26); // chimney
    const dy = by + rh + (bh - rh) * 0.1, dh = by + bh - dy;
    G.fillStyle = "#6b5a49"; G.beginPath(); G.roundRect(bx + bw / 2 - cs * 0.13, dy, cs * 0.26, dh, 3); G.fill();
    G.fillStyle = "#9cc7e3"; for (const sx of [0.2, 0.74]) { G.beginPath(); G.roundRect(bx + bw * sx - cs * 0.12, dy, cs * 0.24, Math.min(dh, cs * 0.3), 2); G.fill(); }
    if (b.h === 2) { G.fillStyle = "#6aa84f"; G.beginPath(); G.arc(bx + bw * 0.13, by + bh * 0.88, cs * 0.17, 0, 6.28); G.fill(); G.beginPath(); G.arc(bx + bw * 0.9, by + bh * 0.9, cs * 0.14, 0, 6.28); G.fill(); }
  } else {
    const col = TCOL[b.type];
    G.fillStyle = "#fffdf8"; G.beginPath(); G.roundRect(bx, by, bw, bh, rr); G.fill();
    G.strokeStyle = b.unique ? col : "rgba(0,0,0,0.10)"; G.lineWidth = b.unique ? Math.max(2.5, cs * 0.07) : 1.2; G.beginPath(); G.roundRect(bx, by, bw, bh, rr); G.stroke();
    // awning with scallops
    const aw = cs * 0.3, n = Math.max(3, Math.round(bw / (cs * 0.5))), sw = bw / n;
    G.save(); G.beginPath(); G.roundRect(bx, by, bw, bh, rr); G.clip();
    G.fillStyle = col; G.fillRect(bx, by, bw, aw);
    G.fillStyle = "rgba(255,255,255,0.35)"; for (let j = 0; j < n; j += 2) G.fillRect(bx + j * sw, by, sw, aw);
    G.restore();
    for (let j = 0; j < n; j++) { G.fillStyle = j % 2 ? col : "#fff"; if (j % 2 === 0) { G.fillStyle = col; G.globalAlpha = 0.55; } G.beginPath(); G.arc(bx + (j + 0.5) * sw, by + aw, sw / 2, 0, Math.PI); G.fill(); G.globalAlpha = 1; }
    for (let j = 1; j < n; j += 2) { G.fillStyle = col; G.beginPath(); G.arc(bx + (j + 0.5) * sw, by + aw, sw / 2, 0, Math.PI); G.fill(); }
    const gy = by + aw + (bh - aw) / 2 + cs * 0.04;
    glyph(b.type, bx + bw / 2, gy, Math.min(bw * 0.5, (bh - aw) * 0.78), col, b.unique);
    if (b.unique) { // a flag on the roof and a base band
      G.strokeStyle = "#5a5f68"; G.lineWidth = 2; G.beginPath(); G.moveTo(bx + bw * 0.1, by - 1); G.lineTo(bx + bw * 0.1, by - cs * 0.42); G.stroke();
      G.fillStyle = col; G.beginPath(); G.moveTo(bx + bw * 0.1, by - cs * 0.42); G.lineTo(bx + bw * 0.1 + cs * 0.3, by - cs * 0.33); G.lineTo(bx + bw * 0.1, by - cs * 0.24); G.closePath(); G.fill();
      G.fillStyle = col; G.globalAlpha = 0.22; G.fillRect(bx + 2, by + bh - cs * 0.14, bw - 4, cs * 0.12); G.globalAlpha = 1;
    }
  }
  G.restore();
  // the driveway threshold(s): a colour strip across the doorway
  const tc = b.kind === "home" ? homeCol(b) : TCOL[b.type];
  for (const p of b.ports) {
    if (p.side === "c") continue;
    const px = cellX(L, p.x), py = cellY(L, 0, p.y), t = cs * 0.09, ww = cs * 0.5;
    G.fillStyle = tc;
    if (p.side === "n") G.fillRect(px - ww / 2, py + cs / 2 - t, ww, t * 1.6);
    else if (p.side === "s") G.fillRect(px - ww / 2, py - cs / 2 - t * 0.6, ww, t * 1.6);
    else if (p.side === "w") G.fillRect(px + cs / 2 - t, py - ww / 2, t * 1.6, ww);
    else G.fillRect(px - cs / 2 - t * 0.6, py - ww / 2, t * 1.6, ww);
  }
}

function drawOvers(sim, L) {
  const G = R.G, cs = L.cs;
  for (const o of sim.overs.values()) {
    const pts = [o.a, ...o.nodes, o.b].map((k) => [kx(L, k), ky(L, k)]), line = (dx, dy) => { G.beginPath(); pts.forEach(([x, y], i) => (i ? G.lineTo(x + dx, y + dy) : G.moveTo(x + dx, y + dy))); };
    G.lineJoin = "round"; G.lineCap = "round";
    line(cs * 0.12, cs * 0.3); G.strokeStyle = "rgba(40,50,30,0.2)"; G.lineWidth = cs * 0.74; G.stroke();
    line(0, 0); G.strokeStyle = HEDGE; G.lineWidth = cs * 0.8; G.stroke(); G.strokeStyle = HSURF; G.lineWidth = cs * 0.62; G.stroke();
    G.strokeStyle = "rgba(255,255,255,0.8)"; G.lineWidth = Math.max(1, cs * 0.04); G.setLineDash([cs * 0.2, cs * 0.2]); G.stroke(); G.setLineDash([]);
    for (const [x, y] of [pts[0], pts[pts.length - 1]]) { G.fillStyle = HEDGE; G.beginPath(); G.arc(x, y, cs * 0.3, 0, 6.28); G.fill(); G.fillStyle = "#fff"; G.beginPath(); G.arc(x, y, cs * 0.15, 0, 6.28); G.fill(); }
  }
}
export function drawMap(sim, L, st, fx, now, ui, bare = false) {
  const G = R.G, cs = L.cs, world = sim.world;
  if (bare) return;
  G.save(); G.beginPath(); G.rect(0, TOP, L.W, L.H - TOP - BOTTOM); G.clip();
  const vr = viewRect(L), vx0 = Math.floor(vr.x0) - 1, vx1 = Math.ceil(vr.x1), vy0 = Math.floor(vr.y0) - 1, vy1 = Math.ceil(vr.y1);
  const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS, wet = (x, y) => (inside(x, y) ? world.river.has(y * COLS + x) : world.riverOut.has((y + 200) * 1000 + x + 200));
  G.fillStyle = GRASS; G.fillRect(0, TOP, L.W, L.H - TOP - BOTTOM); // the land has no edge
  G.strokeStyle = TUFT; G.lineWidth = Math.max(1.2, cs * 0.04); G.lineCap = "round";
  G.beginPath();
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) {
    if (wet(x, y)) continue;
    for (let n = 0; n < 2; n++) if (hash(x, y, n) < 0.55) { const tx = L.x0 + (x + 0.15 + 0.7 * hash(x, y, n + 5)) * cs, ty = L.y0 + (y + 0.2 + 0.65 * hash(x, y, n + 9)) * cs, s = cs * 0.09; G.moveTo(tx - s, ty); G.lineTo(tx - s * 0.3, ty - s * 1.6); G.moveTo(tx, ty); G.lineTo(tx, ty - s * 2); G.moveTo(tx + s, ty); G.lineTo(tx + s * 0.3, ty - s * 1.6); }
  }
  G.stroke();
  // the wadi with sandy banks
  const rv = [];
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) if (wet(x, y)) rv.push([x, y]);
  G.fillStyle = SAND; for (const [x, y] of rv) { G.beginPath(); G.roundRect(L.x0 + x * cs - cs * 0.13, L.y0 + y * cs - cs * 0.13, cs * 1.26, cs * 1.26, cs * 0.3); G.fill(); }
  G.fillStyle = WATER; for (const [x, y] of rv) { G.beginPath(); G.roundRect(L.x0 + x * cs - 0.5, L.y0 + y * cs - 0.5, cs + 1, cs + 1, cs * 0.18); G.fill(); }
  G.strokeStyle = WATER2; G.lineWidth = Math.max(1.4, cs * 0.05); G.beginPath();
  for (const [x, y] of rv) if (hash(x, y, 3) < 0.7) { const tx = L.x0 + (x + 0.5) * cs, ty = L.y0 + (y + 0.3 + 0.4 * hash(x, y, 4)) * cs; G.moveTo(tx - cs * 0.22, ty); G.quadraticCurveTo(tx - cs * 0.11, ty - cs * 0.1, tx, ty); G.quadraticCurveTo(tx + cs * 0.11, ty + cs * 0.1, tx + cs * 0.22, ty); }
  G.stroke();
  if (ui.tool === "erase") { G.strokeStyle = "rgba(230,57,70,0.5)"; G.lineWidth = 4; G.strokeRect(2, TOP + 2, L.W - 4, L.H - TOP - BOTTOM - 4); }
  // groves beyond the part you can build on
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) if (!inside(x, y) && hash(x, y, 21) < 0.3 && ![-1, 0, 1].some((d) => wet(x, y + d) || wet(x + d, y))) {
    const r = cs * (0.24 + 0.16 * hash(x, y, 22)), tx = L.x0 + (x + 0.5) * cs, ty = L.y0 + (y + 0.5) * cs;
    G.fillStyle = "rgba(60,80,40,0.16)"; G.beginPath(); G.arc(tx + r * 0.2, ty + r * 0.3, r, 0, 6.28); G.fill();
    G.fillStyle = hash(x, y, 23) < 0.5 ? "#a9c98a" : "#9bbf80"; G.beginPath(); G.arc(tx, ty, r, 0, 6.28); G.fill();
    G.fillStyle = "rgba(255,255,255,0.2)"; G.beginPath(); G.arc(tx - r * 0.28, ty - r * 0.3, r * 0.45, 0, 6.28); G.fill();
  }
  // roads, including the driveway stubs up to the building edge
  const all = new Path2D();
  const link = (path, a, b) => { path.moveTo(kx(L, a), ky(L, a)); path.lineTo(kx(L, b), ky(L, b)); };
  for (const [k, r] of sim.roads) {
    if (r.air) continue;
    if (r.bridge) { G.fillStyle = "#b99a62"; G.fillRect(L.x0 + (k % COLS) * cs + cs * 0.06, L.y0 + ((k / COLS) | 0) * cs + cs * 0.06, cs * 0.88, cs * 0.88); }
    all.moveTo(kx(L, k), ky(L, k)); all.lineTo(kx(L, k) + 0.01, ky(L, k));
    if (r.port !== undefined && sim.B[r.port].house) { const d = sim.driveway(r.port); if (d !== undefined) { const x = kx(L, k), y = ky(L, k), l = Math.hypot(kx(L, d) - x, ky(L, d) - y); all.moveTo(x, y); all.lineTo(x + ((kx(L, d) - x) / l) * cs * 0.7, y + ((ky(L, d) - y) / l) * cs * 0.7); } }
    else if (r.port !== undefined) { const side = sim.B[r.port].ports.find((p) => p.k === k)?.side, d = { n: [0, 0.5], s: [0, -0.5], w: [0.5, 0], e: [-0.5, 0] }[side]; if (d) { all.moveTo(kx(L, k), ky(L, k)); all.lineTo(kx(L, k) + d[0] * cs, ky(L, k) + d[1] * cs); } }
  }
  for (const [k, set] of sim.adj) for (const q of set) if (q > k && q < COLS * ROWS) link(all, k, q);
  G.strokeStyle = EDGE; G.lineWidth = cs * 0.78; G.stroke(all);
  G.strokeStyle = SURF; G.lineWidth = cs * 0.64; G.stroke(all);
  // dashed centre line on every link
  G.save(); G.strokeStyle = "rgba(255,255,255,0.75)"; G.lineWidth = Math.max(1, cs * 0.035); G.setLineDash([cs * 0.16, cs * 0.2]); G.stroke(all); G.restore();
  for (const [k, r] of sim.roads) {
    const x = kx(L, k), y = ky(L, k);
    if (r.ctl === "round") {
      G.fillStyle = EDGE; G.beginPath(); G.arc(x, y, cs * 0.66, 0, 6.28); G.fill();
      G.fillStyle = SURF; G.beginPath(); G.arc(x, y, cs * 0.6, 0, 6.28); G.fill();
      G.fillStyle = EDGE; G.beginPath(); G.arc(x, y, cs * 0.25, 0, 6.28); G.fill();
      G.fillStyle = "#8fcf9f"; G.beginPath(); G.arc(x, y, cs * 0.21, 0, 6.28); G.fill();
    } else if (r.ctl === "light") {
      const g = sim.lightGreen(k), bx = x + cs * 0.3, by = y - cs * 0.46;
      for (const n of sim.neighbors(k)) { // a stop line on every way in, in the colour its cars see
        const a = Math.atan2(ky(L, n) - y, kx(L, n) - x);
        G.save(); G.translate(x, y); G.rotate(a); G.fillStyle = sim.axisOf(n, k) === g ? GOOD : BAD;
        G.fillRect(cs * 0.42, -cs * 0.26, Math.max(3, cs * 0.1), cs * 0.52); G.restore();
      }
      G.fillStyle = INK; G.beginPath(); G.roundRect(bx - 4.5, by - 7, 9, 14, 3); G.fill();
      G.fillStyle = g === 0 ? GOOD : BAD; G.beginPath(); G.arc(bx, by - 3, 2.4, 0, 6.28); G.fill();
      G.fillStyle = g === 1 ? GOOD : BAD; G.beginPath(); G.arc(bx, by + 3, 2.4, 0, 6.28); G.fill();
    }
  }
  if (ui.tool === "light" || ui.tool === "round") for (const [k, r] of sim.roads) if (!r.ctl && sim.isJunction(k)) {
    G.strokeStyle = GOOD; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(now * 6); G.beginPath(); G.arc(kx(L, k), ky(L, k), cs * 0.62, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
  // ghost of the road being drawn
  const marks = [];
  if (ui.drag) {
    const okS = new Set(ui.drag.plan.ok), overS = new Set(ui.drag.plan.over), cells = ui.drag.cells;
    for (const [set, col] of [[okS, "rgba(47,158,107,0.62)"], [overS, "rgba(230,57,70,0.55)"]]) {
      G.strokeStyle = col; G.lineWidth = cs * 0.62; G.beginPath();
      cells.forEach((k, i) => { if (set.has(k)) { if (i > 0) { G.moveTo(kx(L, cells[i - 1]), ky(L, cells[i - 1])); G.lineTo(kx(L, k), ky(L, k)); } else { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, k) + 0.01, ky(L, k)); } } });
      G.stroke();
    }
    cells.forEach((k, i) => { for (const c of contactOf(sim, L, k)) marks.push({ ...c, head: i === cells.length - 1 }); });
  }
  // roads about to be erased
  if (ui.erase && ui.erase.size) {
    G.strokeStyle = "rgba(230,57,70,0.82)"; G.lineWidth = cs * 0.7; G.beginPath();
    for (const k of ui.erase) { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, k) + 0.01, ky(L, k)); for (const q of sim.neighbors(k)) if (ui.erase.has(q) && q > k) { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, q), ky(L, q)); } }
    G.stroke();
    G.strokeStyle = "#fff"; G.lineWidth = 3;
    for (const k of ui.erase) { const x = kx(L, k), y = ky(L, k); G.beginPath(); G.moveTo(x - 5, y - 5); G.lineTo(x + 5, y + 5); G.moveTo(x + 5, y - 5); G.lineTo(x - 5, y + 5); G.stroke(); }
  }
  // buildings (top to bottom), then their entrance hints
  const act = sim.B.map((_, i) => i).filter((i) => sim.active[i]).sort((a, b) => sim.B[a].y - sim.B[b].y);
  act.forEach((i) => drawBuilding(sim, L, i, now));
  for (const i of act) for (const p of sim.B[i].ports) if (sim.neighbors(p.k).size === 0) { // an entrance with no road yet pulses
    const col = sim.B[i].kind === "home" ? homeCol(sim.B[i]) : TCOL[sim.B[i].type], hd = sim.B[i].house ? sim.driveway(i) : undefined, f = hd === undefined ? 0 : 0.8, px = kx(L, p.k) + (f && (keyX(hd) - p.x) * f * cs), py = ky(L, p.k) + (f && (keyY(hd) - p.y) * f * cs), a = 0.55 + 0.45 * Math.sin(now * 5);
    G.save(); G.globalAlpha = a; G.strokeStyle = col; G.lineWidth = 3; G.setLineDash([5, 4]); G.beginPath(); G.arc(px, py, cs * (f ? 0.4 : 0.46), 0, 6.28); G.stroke(); G.restore();
  }
  // labels, badges
  const lab = labels(sim, L);
  for (const i of act) {
    const b = sim.B[i], l = lab.b[i];
    if (l) { R.rrect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h, l.h / 2, "rgba(251,250,244,0.93)", null); R.text(b.name, l.x, l.y + 0.5, l.fs, { color: INK }); }
    const bx = L.x0 + (b.x + b.w) * cs - cs * 0.06, by = L.y0 + b.y * cs + cs * 0.06;
    const ring = sim.ring[i], waiting = b.kind === "home" ? sim.pending[i].length : sim.queueLen[i], count = b.house && waiting < 2 ? 0 : waiting;
    if (count > 0 || ring > 0) {
      const r = b.house ? Math.max(9, cs * 0.26) : Math.max(12, cs * 0.3), danger = ring > 0;
      G.fillStyle = "#fff"; G.beginPath(); G.arc(bx, by, r + 1, 0, 6.28); G.fill();
      G.strokeStyle = SOFT; G.lineWidth = 3.5; G.beginPath(); G.arc(bx, by, r - 1, 0, 6.28); G.stroke();
      if (danger) { const blink = ring > 0.6 && Math.floor(now * 5) % 2 === 0; G.strokeStyle = blink ? "#9d0208" : ACCENT; G.lineWidth = 4.5; G.lineCap = "butt"; G.beginPath(); G.arc(bx, by, r - 1, -Math.PI / 2, -Math.PI / 2 + ring * 6.2832); G.stroke(); G.lineCap = "round"; }
      R.text(String(count), bx, by + 1, b.house ? 11 : r > 14 ? 15 : 13, { dir: "ltr", color: danger ? ACCENT : INK });
    }
    if (b.kind === "home" && !b.house && sim.pending[i].length) { // what the waiting people want: one chip each, down the right side
      const shown = sim.pending[i].slice(0, 6).map((it) => it.type), rr = Math.max(3.8, cs * 0.09), x = L.x0 + (b.x + b.w) * cs + rr + 3, y0 = L.y0 + b.y * cs + Math.max(12, cs * 0.3) + rr + 6;
      shown.forEach((t, j) => { G.fillStyle = "#fff"; G.beginPath(); G.arc(x, y0 + j * rr * 2.7, rr + 1.8, 0, 6.28); G.fill(); G.fillStyle = TCOL[t]; G.beginPath(); G.arc(x, y0 + j * rr * 2.7, rr, 0, 6.28); G.fill(); });
    }
  }
  // cars
  const names = [];
  const inAir = (c) => c.path && c.path[Math.min(c.path.length - 1, Math.round(c.pi + c.p))] >= COLS * ROWS;
  let decks = false;
  [...sim.cars].sort((a, b) => inAir(a) - inAir(b)).forEach((c) => {
    if (!c.path || c.pi >= c.path.length - 1) return;
    if (!decks && inAir(c)) { drawOvers(sim, L); decks = true; } // the overpasses lie above the cars on the ground
    const pz = carPose(L, c, (k) => sim.roads.get(k)?.ctl);
    drawCar(G, pz.x, pz.y, pz.ang, c.phase === "out" ? TCOL[c.type] : "#6d7682", cs);
    const ph = (sim.time + c.id * 5.3) % 15; // now and then a car shows its name
    if (c.name && ph < 4) names.push({ n: c.name, x: pz.x, y: pz.y - cs * 0.5, a: Math.min(1, ph * 3, (4 - ph) * 3) });
  });
  if (!decks) drawOvers(sim, L);
  if (ui.over) { // the overpass being dragged
    const { a, x, y, ok } = ui.over; G.strokeStyle = ok ? "rgba(47,158,107,0.7)" : "rgba(230,57,70,0.6)"; G.lineWidth = cs * 0.5; G.setLineDash([cs * 0.5, cs * 0.6]); G.beginPath(); G.moveTo(kx(L, a), ky(L, a)); G.lineTo(x, y); G.stroke(); G.setLineDash([]);
  }
  const put = [];
  for (const q of names) {
    const w = mw(q.n, 12, "700") / 2 + 6;
    if (put.some((o) => Math.abs(o.x - q.x) < o.w + w && Math.abs(o.y - q.y) < 19) || Object.values(lab.b).some((l) => l && Math.abs(l.x - q.x) < l.w / 2 + w && Math.abs(l.y - q.y) < l.h / 2 + 9)) continue;
    put.push({ ...q, w });
    G.globalAlpha = q.a; R.rrect(q.x - w, q.y - 9, w * 2, 18, 9, "rgba(34,38,46,0.88)", null); G.globalAlpha = 1;
    R.text(q.n, q.x, q.y + 0.5, 12, { color: "#fff", alpha: q.a });
  }
  // contacts that do not connect: a road beside a building without its entrance
  for (const m of marks) {
    const r = Math.max(8, cs * 0.2), pulse = 1 + 0.08 * Math.sin(now * 9);
    G.fillStyle = BAD; G.beginPath(); G.arc(m.px, m.py, r * pulse, 0, 6.28); G.fill();
    G.strokeStyle = "#fff"; G.lineWidth = 2.6; const q = r * 0.42; G.beginPath(); G.moveTo(m.px - q, m.py - q); G.lineTo(m.px + q, m.py + q); G.moveTo(m.px + q, m.py - q); G.lineTo(m.px - q, m.py + q); G.stroke();
  }
  if (ui.drag) ui.drag.contactHead = marks.some((m) => m.head);
  const nl = nightLevel(sim.hour);
  if (nl > 0.02) { G.fillStyle = `rgba(20,30,70,${(nl * 0.22).toFixed(3)})`; G.fillRect(0, TOP, L.W, L.H - TOP - BOTTOM); }
  if (!sim.over) for (const [i, full] of sim.alarm) { // about to overflow: a red wave around it
    const b = sim.B[i], w = (now * (1 + full)) % 1; G.globalAlpha = (1 - w) * 0.9; G.strokeStyle = BAD; G.lineWidth = 4;
    G.beginPath(); G.arc(L.x0 + (b.x + b.w / 2) * cs, L.y0 + (b.y + b.h / 2) * cs, (Math.max(b.w, b.h) * 0.6 + w * 0.9) * cs, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
  if (sim.over) { const b = sim.B[sim.over.i], rr = (Math.max(b.w, b.h) * 0.75 + 0.12 * Math.sin(now * 5)) * cs; G.strokeStyle = BAD; G.lineWidth = 5; G.beginPath(); G.arc(L.x0 + (b.x + b.w / 2) * cs, L.y0 + (b.y + b.h / 2) * cs, rr, 0, 6.28); G.stroke(); } // where it broke
  for (const f of fx) {
    const a = f.age, x = cellX(L, f.x), y = cellY(L, 0, f.y);
    if (f.type === "deliver" && a < 0.7) {
      const tx = x, ty = y - a * 10, tw = R.measure("+" + f.n, 15) / 2 + 4, al = 1 - a / 0.7;
      R.rrect(tx - tw, ty - 11, tw * 2, 22, 11, "rgba(255,255,255," + (0.9 * al).toFixed(2) + ")", null);
      R.text("+" + f.n, tx, ty + 0.5, 15, { alpha: al, dir: "ltr", color: GOOD });
    } else if (f.type === "ring" && a < 1.2) {
      G.globalAlpha = 1 - a / 1.2; G.strokeStyle = INK; G.lineWidth = 3; G.beginPath(); G.arc(x, y, a * 70, 0, 6.28); G.stroke(); G.globalAlpha = 1;
    } else if ((f.type === "pop" || f.type === "poof") && a < 0.45) {
      G.globalAlpha = 1 - a / 0.45; G.strokeStyle = f.type === "pop" ? GOOD : BAD; G.lineWidth = 3; G.beginPath(); G.arc(x, y, cs * 0.3 + a * cs * 1.2, 0, 6.28); G.stroke(); G.globalAlpha = 1;
    } else if (f.type === "float" && a < 0.9) {
      R.text(f.text, x, y - cs * 0.4 - a * 26, 15, { color: f.good ? GOOD : BAD, alpha: 1 - a / 0.9, dir: "ltr", halo: true });
    }
  }
  G.restore();
  // finger: budget pill (draw) / cross (erase)
  if (ui.ptr) {
    const { x, y } = ui.ptr;
    if (ui.drag) {
      const over = ui.drag.plan.over.length > 0;
      const txt = over ? "נגמר התקציב" : "נשארו " + ui.drag.plan.left;
      const w = R.measure(txt, 15) + 20;
      R.rrect(Math.min(L.W - w - 4, Math.max(4, x - w / 2)), y - 62, w, 28, 14, over ? BAD : "#fff", over ? BAD : INK, 1.5);
      R.text(txt, Math.min(L.W - w / 2 - 4, Math.max(w / 2 + 4, x)), y - 48, 15, { color: over ? "#fff" : INK });
      if (ui.drag.contactHead) {
        const t2 = "לא מתחבר — רק דרך הכניסה", w2 = R.measure(t2, 15) + 22;
        R.rrect(Math.min(L.W - w2 - 4, Math.max(4, x - w2 / 2)), y - 96, w2, 28, 14, BAD, null);
        R.text(t2, Math.min(L.W - w2 / 2 - 4, Math.max(w2 / 2 + 4, x)), y - 82, 15, { color: "#fff" });
      }
    } else if (ui.tool === "erase") {
      G.strokeStyle = BAD; G.lineWidth = 3; G.beginPath(); G.arc(x, y - 4, 22, 0, 6.28); G.stroke(); G.beginPath(); G.moveTo(x - 9, y - 13); G.lineTo(x + 9, y + 5); G.moveTo(x + 9, y - 13); G.lineTo(x - 9, y + 5); G.stroke();
      if (ui.erase && ui.erase.size) { const txt = "+" + ui.erase.size + " כבישים חוזרים"; const w = R.measure(txt, 14) + 18; R.rrect(Math.min(L.W - w - 4, Math.max(4, x - w / 2)), y - 78, w, 26, 13, GOOD, null); R.text(txt, Math.min(L.W - w / 2 - 4, Math.max(w / 2 + 4, x)), y - 65, 14, { color: "#fff" }); }
    }
  }
}

// ---- HUD ------------------------------------------------------------------------------------------------------------------------
export function drawHud(sim, L, ui) {
  const G = R.G, { W, H } = L;
  G.fillStyle = BG; G.fillRect(0, 0, W, TOP); G.fillRect(0, H - BOTTOM, W, BOTTOM);
  G.fillStyle = SOFT; G.fillRect(0, TOP - 1, W, 1); G.fillRect(0, H - BOTTOM, W, 1);
  G.fillStyle = INK; G.fillRect(0, 43, W * ((sim.hours % 168) / 168), 3);
  R.text(String(sim.delivered), W - 14, 22, 24, { align: "right" });
  R.text("נוסעים", W - 14 - R.measure(String(sim.delivered), 24) - 8, 24, 16, { align: "right", weight: "500" });
  const dayName = sim.dow === 6 ? "שבת" : DAYS[sim.dow];
  const hh = String(Math.floor(sim.hour)).padStart(2, "0") + ":" + String(Math.floor(((sim.hour % 1) * 60) / 15) * 15).padStart(2, "0");
  const left = 138, right = W - 14 - R.measure(String(sim.delivered), 24) - 8 - R.measure("נוסעים", 16, "500") - 10, room = right - left;
  const line = "שבוע " + sim.week + " · " + dayName + " " + hh;
  let size = 16; while (size > 13 && R.measure(line, size) > room) size--;
  if (R.measure(line, size) <= room) R.text(line, (left + right) / 2, 22, size);
  else { R.text("שבוע " + sim.week, (left + right) / 2, 14, 14); R.text(dayName + " " + hh, (left + right) / 2, 31, 13, { weight: "600" }); }
  // coming soon: the next buildings, as outlines (a house or a place of some kind)
  R.text("בקרוב", W - 12, 58, 13, { align: "right", weight: "600" });
  const rest = sim.fullAt < Infinity ? [] : sim.world.order.slice(sim.revIdx);
  rest.slice(0, 8).forEach((id, j) => {
    const b = sim.B[id], x = W - 70 - j * 28, y = 58;
    G.save(); G.globalAlpha = j === 0 ? 1 : 0.6;
    if (b.kind === "home") houseGlyph(x, y, 15, homeCol(b), false);
    else { G.strokeStyle = TCOL[b.type]; G.lineWidth = 2.2; G.beginPath(); G.roundRect(x - 9, y - 9, 18, 18, 5); G.stroke(); glyph(b.type, x, y, 11, TCOL[b.type]); }
    G.restore();
    if (j === 0 && sim.armed) { const f = Math.min(1, Math.max(0, 1 - (sim.nextReveal - sim.time) / 30)); G.strokeStyle = INK; G.lineWidth = 2; G.beginPath(); G.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + f * 6.2832); G.stroke(); }
  });
  if (rest.length > 8) R.text("+" + (rest.length - 8), W - 70 - 8 * 28, 58, 12, { dir: "ltr", weight: "600" });
  if (!rest.length) R.text("כל המקומות נפתחו", 14, 58, 13, { align: "left", weight: "600" });
  const inv = sim.inv, pulse = ui.pulse ?? 0;
  const bt = "כבישים " + inv.roads, bs = 17 + pulse * 5;
  R.text(bt, W - 14, H - BOTTOM + 15, bs, { align: "right", color: pulse > 0.05 ? (ui.pulseGood ? GOOD : BAD) : INK });
  R.text("גשרים " + inv.bridges, 14, H - BOTTOM + 15, 14, { align: "left", weight: "500" });
  for (const b of ui.buttons) drawButton(b, ui);
  const box = (text, y) => {
    const w = Math.min(W - 24, 340, R.measure(text, 15) + 32), lines = wrap(text, w - 24, 15), h = 12 + lines.length * 20;
    R.rrect(W / 2 - w / 2, y, w, h, 8, "#fff", INK, 1.5);
    lines.forEach((s, i) => R.text(s, W / 2, y + 6 + 10 + i * 20, 15));
    return h;
  };
  let yy = TOP + 8;
  if (ui.hint) yy += box(ui.hint, yy) + 8;
  if (ui.toast && !ui.noToast) box(ui.toast, ui.toastLow ? H - BOTTOM - 42 : yy);
}

export function drawButton(b, ui = {}) {
  const G = R.G, on = b.active, off = b.off || (b.flat && b.count === 0);
  G.save();
  if (off) G.globalAlpha = 0.45;
  const fg = on ? "#fff" : INK;
  const iconOnly = ["pause", "play", "sound", "mute", "fast"].includes(b.icon);
  if (!iconOnly) R.rrect(b.x, b.y, b.w, b.h, 8, on ? (b.id === "erase" ? BAD : INK) : "#fff", on ? (b.id === "erase" ? BAD : INK) : SOFT, 1.5);
  if (b.pulse) { G.strokeStyle = ACCENT; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(performance.now() / 160); G.beginPath(); G.roundRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 10); G.stroke(); G.globalAlpha = off ? 0.45 : 1; }
  const cx = b.x + b.w / 2, cy = b.y + (b.label && b.icon ? b.h * 0.38 : b.h / 2);
  G.strokeStyle = fg; G.fillStyle = fg; G.lineWidth = 2.4;
  if (["road", "erase", "light", "round", "hwy", "undo"].includes(b.icon)) icon(b.icon, cx, cy, 24, fg);
  else if (b.icon === "fast") {
    if (on) { G.fillStyle = INK; G.beginPath(); G.roundRect(b.x + 2, b.y + 4, b.w - 4, b.h - 8, 8); G.fill(); G.fillStyle = "#fff"; }
    for (const ox of [-8, 1]) { G.beginPath(); G.moveTo(cx + ox, cy - 7); G.lineTo(cx + ox + 8, cy); G.lineTo(cx + ox, cy + 7); G.closePath(); G.fill(); }
  }
  else if (b.icon === "pause") { G.fillRect(cx - 7, cy - 8, 5, 16); G.fillRect(cx + 2, cy - 8, 5, 16); }
  else if (b.icon === "sound" || b.icon === "mute") {
    G.beginPath(); G.moveTo(cx - 9, cy - 4); G.lineTo(cx - 4, cy - 4); G.lineTo(cx + 2, cy - 9); G.lineTo(cx + 2, cy + 9); G.lineTo(cx - 4, cy + 4); G.lineTo(cx - 9, cy + 4); G.closePath(); G.fill();
    if (b.icon === "sound") { G.beginPath(); G.arc(cx + 3, cy, 6, -0.9, 0.9); G.stroke(); } else { G.strokeStyle = ACCENT; G.beginPath(); G.moveTo(cx + 4, cy - 7); G.lineTo(cx + 11, cy + 7); G.stroke(); }
  }
  G.restore();
  if (b.label && b.icon && !iconOnly) R.text(b.label, cx, b.y + b.h - 11, 12, { color: fg, weight: "600", alpha: off ? 0.45 : 1 });
  else if (b.label) R.text(b.label, cx, b.y + b.h / 2, 18, { color: fg });
  if (b.count !== undefined) { const bx = b.x + b.w - 5, by = b.y + 5; G.fillStyle = b.count > 0 ? ACCENT : SOFT; G.beginPath(); G.arc(bx, by, 9, 0, 6.28); G.fill(); R.text(String(b.count), bx, by + 0.5, 12, { color: "#fff" }); }
}

export function drawUpgrade(sim, L, cards) {
  const { W } = L;
  R.text("סוף שבוע " + (sim.week - 1), W / 2, 100, 26);
  R.text("בחרו שדרוג אחד", W / 2, 134, 17, { weight: "500" });
  cards.forEach((c) => {
    R.rrect(c.x, c.y, c.w, c.h, 12, "#fff", INK, 2);
    icon(c.opt.icon, c.x + c.w / 2, c.y + 42, 48);
    R.text(c.opt.title, c.x + c.w / 2, c.y + 98, 24);
    R.text(c.opt.sub, c.x + c.w / 2, c.y + 126, 17, { color: ACCENT });
    R.text(c.opt.desc, c.x + c.w / 2, c.y + 152, 14, { weight: "500" });
  });
}

// ---- screens ------------------------------------------------------------------------------------------------------------------------
export function drawStart(L, ui, now) {
  const { W, H } = L, G = R.G;
  const short = H < 700, cx = W / 2, cy = short ? 138 : 188;
  G.fillStyle = GRASS; G.beginPath(); G.roundRect(cx - 150, cy - 70, 300, 150, 18); G.fill();
  const cl = [[-90, -34, 0], [88, -44, 2], [34, 50, 3], [-62, 44, 1]];
  G.lineCap = "round"; G.strokeStyle = EDGE; G.lineWidth = 17; G.beginPath(); cl.forEach(([x, y]) => { G.moveTo(cx, cy); G.lineTo(cx + x * 0.74, cy + y * 0.74); }); G.stroke();
  G.strokeStyle = SURF; G.lineWidth = 12; G.stroke();
  cl.forEach(([x, y, t]) => {
    const bx = cx + x, by = cy + y;
    G.save(); G.shadowColor = "rgba(0,0,0,0.25)"; G.shadowBlur = 8; G.shadowOffsetY = 3; G.fillStyle = "#fffdf8"; G.beginPath(); G.roundRect(bx - 20, by - 17, 40, 34, 6); G.fill(); G.restore();
    G.fillStyle = TCOL[t]; G.beginPath(); G.roundRect(bx - 20, by - 17, 40, 10, 4); G.fill();
    glyph(t, bx, by + 6, 17, TCOL[t]);
  });
  G.save(); G.shadowColor = "rgba(0,0,0,0.25)"; G.shadowBlur = 8; G.shadowOffsetY = 3; G.fillStyle = HOMEBODY; G.beginPath(); G.roundRect(cx - 26, cy - 14, 52, 30, 6); G.fill(); G.restore();
  G.fillStyle = ROOF; G.beginPath(); G.roundRect(cx - 28, cy - 18, 56, 18, 6); G.fill();
  G.fillStyle = "#6b5a49"; G.fillRect(cx - 5, cy + 2, 10, 14);
  const t = (now * 0.4) % 1, a = Math.atan2(cl[1][1], cl[1][0]);
  drawCar(G, cx + cl[1][0] * 0.74 * t, cy + cl[1][1] * 0.74 * t, a, TCOL[2], 50);
  R.text("סידור כבישים", W / 2, short ? 40 : 80, short ? 32 : 40);
  R.text(ui.subtitle, W / 2, short ? 236 : 290, 15, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
  let y = ui.linesY;
  ui.lines.forEach((s) => { wrap(s, W - 44, 16, "500").forEach((ln) => { R.text(ln, W / 2, y, 16, { weight: "500" }); y += 22; }); y += 4; });
  // the four kinds
  const lw = (W - 24) / TYPES.length;
  TYPES.forEach((tp, i) => { const x = W - 12 - lw * (i + 0.5); glyph(i, x, y + 14, 22, tp.color); R.text(tp.name, x, y + 40, 14, { color: INK }); });
  if (ui.best) R.text(ui.best, W / 2, H - 18, 14, { weight: "500" });
}

export function drawOver(sim, L, ui) {
  const { W } = L;
  const w = Math.min(W - 30, 340), x = W / 2 - w / 2, y = 110, b = sim.B[sim.over.i];
  R.rrect(x, y, w, 474, 12, "#fff", INK, 2);
  R.text("הכביש נסתם", W / 2, y + 48, 32);
  const msg = b.kind === "home" ? "הנוסעים ב" + b.name + " חיכו יותר מדי" : "התור אל " + b.name + " עלה על גדותיו";
  wrap(msg, w - 30, 16, "500").forEach((s, i) => R.text(s, W / 2, y + 88 + i * 22, 16, { weight: "500" }));
  let why = "";
  if (b.kind === "home") { const miss = [...new Set(sim.pending[sim.over.i].map((it) => it.type))].filter((t) => !sim.chooseDest(sim.over.i, t)); if (miss.length) why = "אין כביש אל: " + miss.map((t) => TYPES[t].name).join(", "); else why = "הרכבים נתקעו בפקק"; }
  else why = "אי אפשר להכניס רכבים מהר מספיק — חפשו מקום נוסף מאותו סוג";
  wrap(why, w - 30, 14, "600").forEach((s, i) => R.text(s, W / 2, y + 140 + i * 20, 14, { weight: "600", color: ACCENT }));
  R.text(String(sim.delivered), W / 2, y + 212, 64, { color: ACCENT });
  R.text("נוסעים הגיעו", W / 2, y + 258, 18);
  R.text(ui.bestLine, W / 2, y + 288, 16, { weight: "500" });
  R.text(ui.factLine, W / 2, y + 314, 14, { weight: "500" });
  for (const bt of ui.buttons) drawButton(bt);
}

export function drawPause(L) {
  R.G.fillStyle = "rgba(246,243,234,0.88)"; R.G.fillRect(0, TOP, L.W, L.H - TOP - BOTTOM);
  R.text("הפסקה", L.W / 2, L.H / 2 - 20, 40);
  R.text("הקישו להמשך", L.W / 2, L.H / 2 + 24, 18, { weight: "500" });
}

// ---- first-play tutorial ----------------------------------------------------------------------------------------------------
export function drawTutorial(sim, L, tut, now) {
  const G = R.G, { W } = L, hb = sim.B[sim.world.homes[0]], db = sim.B[sim.world.start[1]];
  const hp = hb.ports[0], dp = db.ports[0];
  const hx = cellX(L, hp.x), hy = cellY(L, 0, hp.y), dx = cellX(L, dp.x), dy = cellY(L, 0, dp.y);
  const texts = ["גררו אצבע מהכניסה הקטנה של הבית אל הכניסה של " + db.name + ". בית קטן מסובבים בגרירה ממנו לכל כיוון", "רכב יוצא! כל בית שולח רק למקומות בצבע שלו, ורק מ" + hb.name + " נוסעים לכל הצבעים", "אל תתנו לטבעת האדומה להתמלא. היא מתמלאת כשנוסעים מחכים יותר מדי", "טעות? בחרו במחק וגעו בכביש כדי למחוק"];
  const w = Math.min(W - 24, 350), lines = wrap(texts[tut.step], w - 24, 15), h = 14 + lines.length * 20, y0 = TOP + 8;
  R.rrect(W / 2 - w / 2, y0, w, h, 8, "#fff", INK, 1.5);
  lines.forEach((s, i) => R.text(s, W / 2, y0 + 17 + i * 20, 15));
  R.text((tut.step + 1) + "/4", W / 2 + w / 2 - 20, y0 + h - 10, 11, { weight: "500" });
  if (tut.step === 0) {
    const t = Math.min(1, ((now * 0.45) % 1.3));
    G.save(); G.strokeStyle = ACCENT; G.lineWidth = 4; G.setLineDash([9, 8]); G.beginPath(); G.moveTo(hx, hy); G.lineTo(dx, dy); G.stroke(); G.restore();
    const fx = hx + (dx - hx) * t, fy = hy + (dy - hy) * t;
    G.fillStyle = ACCENT; G.beginPath(); G.arc(fx, fy, 11, 0, 6.28); G.fill(); G.strokeStyle = "#fff"; G.lineWidth = 2.5; G.stroke();
  } else if (tut.step === 2) {
    const r = Math.max(14, L.cs * 0.3), bx = L.x0 + (hb.x + hb.w) * L.cs - L.cs * 0.06, by = L.y0 + hb.y * L.cs + L.cs * 0.06;
    G.strokeStyle = ACCENT; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(now * 6); G.beginPath(); G.arc(bx, by, r + 8, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
}
