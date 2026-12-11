// Everything that is drawn: flat, minimal. Map, roads, cars, waiting people, HUD, screens.
import * as R from "./render.js";
import { COLS, ROWS } from "./data.js";
import { REVEAL_EVERY, LIGHT_PERIOD } from "./sim.js";

const DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "שבת"];
export const TOP = 70;
export let BOTTOM = 84;
export const setInset = (px) => { BOTTOM = 84 + Math.round(px); };
export const MAX_Z = 52;
const { PAL, INK, SOFT, ACCENT, BG } = R;
const EDGE = "#a9b0b9", SURF = "#d7dbe0", HEDGE = "#cf8a1e", HSURF = "#f6bb4e", GOOD = "#2f9e6b", BAD = "#e63946";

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
// where the camera wants to be: framing the kibbutz, every place shown, and the next one shortly before it appears
export function cameraTarget(sim, L, curZ) {
  const w = sim.world, pts = [[w.home.x, w.home.y]];
  w.dests.forEach((d, i) => { if (sim.active[i]) pts.push([d.x, d.y]); });
  const nxt = sim.active.indexOf(false);
  if (nxt >= 0 && sim.armed && sim.time >= sim.nextReveal - 22) pts.push([w.dests[nxt].x, w.dests[nxt].y]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
  const vw = L.W, vh = L.H - TOP - BOTTOM, mx = 1.3, my = 2.2;
  const z = Math.min(MAX_Z, Math.max(L.fit, Math.min(vw / (x1 - x0 + 2 * mx), vh / (y1 - y0 + 2 * my))));
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const zc = curZ ?? z, hw = vw / (2 * zc), hh = vh / (2 * zc);
  cx = COLS <= 2 * hw ? COLS / 2 : Math.min(COLS - hw, Math.max(hw, cx));
  cy = ROWS <= 2 * hh ? ROWS / 2 : Math.min(ROWS - hh, Math.max(hh, cy));
  return { cx, cy, z };
}
export const cellX = (L, x) => L.x0 + (x + 0.5) * L.cs;
export const cellY = (L, x, y) => L.y0 + (y + 0.5) * L.cs;
const kx = (L, k) => cellX(L, k % COLS), ky = (L, k) => cellY(L, 0, (k / COLS) | 0);
export function buildStatic() { return {}; }
const wcache = new Map();
const mw = (str, fs) => { const k = str + fs; let w = wcache.get(k); if (w === undefined) { w = R.measure(str, fs); wcache.set(k, w); } return w; };

function nightLevel(h) {
  const s = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  return h >= 12 ? s(18, 21, h) : 1 - s(5, 7.5, h);
}

// ---- labels: greedy placement (below, above, right, left of the pin) ------------------------------------------------
function labels(sim, L, st) {
  const n = sim.active.filter(Boolean).length;
  const cs = L.cs, world = sim.world, out = { n, home: null, d: [], rects: [] };
  const items = [{ id: "home", x: cellX(L, world.home.x), y: cellY(L, 0, world.home.y), name: world.home.name, fs: 15, hw: cs * 1.2, up: cs * 0.6, down: cs * 0.75 + 40 }];
  world.dests.forEach((d, i) => { if (sim.active[i]) items.push({ id: i, x: cellX(L, d.x), y: cellY(L, 0, d.y), name: d.name, fs: d.requests >= 15 ? 14 : 12, hw: cs * 0.5 + 8, up: cs * 0.5 + 16, down: cs * 0.5 + 8 }); });
  const pins = items.map((it) => ({ x0: it.x - it.hw, x1: it.x + it.hw, y0: it.y - it.up, y1: it.y + it.down }));
  const placed = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  items.forEach((it, k) => {
    for (const fs of [it.fs, 12]) {
      const w = mw(it.name, fs) + 4, h = fs + 4;
      const cands = (it.id === "home" ? [[it.x, it.y - it.up - h / 2], [it.x, it.y + it.down + h / 2]] : [[it.x, it.y + it.down + h / 2], [it.x, it.y - it.up - h / 2]]).concat([[it.x + it.hw + w / 2 + 2, it.y], [it.x - it.hw - w / 2 - 2, it.y]]);
      for (const [cx, cy] of cands) {
        const r = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
        if (r.x0 < 2 || r.x1 > L.W - 2 || r.y0 < TOP + 2 || r.y1 > L.H - BOTTOM) continue;
        if (pins.some((p, j) => j !== k && hit(r, p)) || placed.some((p) => hit(r, p))) continue;
        placed.push(r); out.rects.push(r);
        const res = { x: cx, y: cy, fs }; if (it.id === "home") out.home = res; else out.d[it.id] = res; return;
      }
    }
    const fs = 12, h = fs + 4, hw = mw(it.name, fs) / 2 + 2;
    const res = { x: Math.min(L.W - hw - 2, Math.max(hw + 2, it.x)), y: it.y + it.down + h / 2, fs };
    const r = { x0: res.x - hw, x1: res.x + hw, y0: res.y - h / 2, y1: res.y + h / 2 }; placed.push(r); out.rects.push(r);
    if (it.id === "home") out.home = res; else out.d[it.id] = res;
  });
  return out;
}
const hitRect = (rects, x0, y0, x1, y1) => rects.some((q) => x0 < q.x1 && x1 > q.x0 && y0 < q.y1 && y1 > q.y0);

// ---- car pose: smooth curve through the cells, in the right-hand lane ---------------------------------------------------
export function carPose(L, c) {
  const path = c.path, n = path.length, s = c.pi + c.p, i = Math.max(0, Math.min(n - 1, Math.round(s))), u = s - (i - 0.5);
  const P = (j) => [kx(L, path[j]), ky(L, path[j])];
  const C = P(i);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const A = i > 0 ? mid(P(i - 1), C) : [2 * C[0] - (P(1)[0] + C[0]) / 2, 2 * C[1] - (P(1)[1] + C[1]) / 2];
  const B = i < n - 1 ? mid(C, P(i + 1)) : [2 * C[0] - A[0], 2 * C[1] - A[1]];
  const t = Math.min(1, Math.max(0, u)), q = 1 - t;
  let x = q * q * A[0] + 2 * q * t * C[0] + t * t * B[0], y = q * q * A[1] + 2 * q * t * C[1] + t * t * B[1];
  const dx = 2 * q * (C[0] - A[0]) + 2 * t * (B[0] - C[0]), dy = 2 * q * (C[1] - A[1]) + 2 * t * (B[1] - C[1]);
  const len = Math.hypot(dx, dy) || 1;
  x += (-dy / len) * L.cs * 0.15; y += (dx / len) * L.cs * 0.15;
  return { x, y, ang: Math.atan2(dy, dx) };
}
function drawCar(G, x, y, ang, color, cs, n = 0) {
  const len = cs * 0.52, wid = cs * 0.3;
  G.save(); G.translate(x, y); G.rotate(ang);
  G.fillStyle = "rgba(0,0,0,0.16)"; G.beginPath(); G.roundRect(-len / 2 + 1.5, -wid / 2 + 2, len, wid, wid * 0.4); G.fill();
  G.fillStyle = color; G.beginPath(); G.roundRect(-len / 2, -wid / 2, len, wid, wid * 0.4); G.fill();
  G.fillStyle = "rgba(255,255,255,0.72)"; G.beginPath(); G.roundRect(len * 0.04, -wid * 0.36, len * 0.26, wid * 0.72, 2); G.fill();
  G.fillStyle = "rgba(0,0,0,0.18)"; G.beginPath(); G.roundRect(-len * 0.4, -wid * 0.3, len * 0.2, wid * 0.6, 2); G.fill();
  for (let j = 0; j < n; j++) { G.fillStyle = "#fff"; G.beginPath(); G.arc(-len * 0.12, (j - (n - 1) / 2) * wid * 0.34, 1.6, 0, 6.28); G.fill(); }
  G.restore();
}

const around = (cx, cy, rad, n, a0, step) => Array.from({ length: n }, (_, i) => { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step; return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]; });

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
    default: break;
  }
  G.restore();
}

// ---- the map ------------------------------------------------------------------------------------------------------------------
export function drawMap(sim, L, st, fx, now, ui, bare = false) {
  const G = R.G, cs = L.cs, world = sim.world;
  if (bare) return;
  G.save(); G.beginPath(); G.rect(0, TOP, L.W, L.H - TOP - BOTTOM); G.clip();
  const vr = viewRect(L), vx0 = Math.max(0, Math.floor(vr.x0) - 1), vx1 = Math.min(COLS - 1, Math.ceil(vr.x1)), vy0 = Math.max(0, Math.floor(vr.y0) - 1), vy1 = Math.min(ROWS - 1, Math.ceil(vr.y1));
  G.fillStyle = "#fbf9f3"; G.fillRect(L.x0, L.y0, COLS * cs, ROWS * cs);
  G.strokeStyle = SOFT; G.lineWidth = 1.5; G.strokeRect(L.x0, L.y0, COLS * cs, ROWS * cs);
  G.fillStyle = "#d3e6f0";
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) if (world.river.has(y * COLS + x)) G.fillRect(L.x0 + x * cs - 0.5, L.y0 + y * cs - 0.5, cs + 1, cs + 1);
  G.fillStyle = "#e1ddd0";
  for (let y = vy0; y <= vy1; y++) for (let x = vx0; x <= vx1; x++) if (!world.river.has(y * COLS + x)) { G.beginPath(); G.arc(cellX(L, x), cellY(L, 0, y), 1.5, 0, 6.28); G.fill(); }
  if (ui.tool === "erase") { G.strokeStyle = "rgba(230,57,70,0.5)"; G.lineWidth = 4; G.strokeRect(L.x0 - 2, L.y0 - 2, COLS * cs + 4, ROWS * cs + 4); }
  // roads
  const all = new Path2D(), fast = new Path2D();
  const link = (path, a, b) => { path.moveTo(kx(L, a), ky(L, a)); path.lineTo(kx(L, b), ky(L, b)); };
  for (const [k, r] of sim.roads) {
    if (r.bridge) { G.fillStyle = "#b99a62"; G.fillRect(L.x0 + (k % COLS) * cs + cs * 0.06, L.y0 + ((k / COLS) | 0) * cs + cs * 0.06, cs * 0.88, cs * 0.88); }
    all.moveTo(kx(L, k), ky(L, k)); all.lineTo(kx(L, k) + 0.01, ky(L, k));
  }
  for (const [k, set] of sim.adj) for (const q of set) if (q > k) { link(all, k, q); if (sim.roads.get(k)?.fast && sim.roads.get(q)?.fast) link(fast, k, q); }
  G.strokeStyle = EDGE; G.lineWidth = cs * 0.78; G.stroke(all);
  G.strokeStyle = SURF; G.lineWidth = cs * 0.64; G.stroke(all);
  G.strokeStyle = HEDGE; G.lineWidth = cs * 0.78; G.stroke(fast);
  G.strokeStyle = HSURF; G.lineWidth = cs * 0.64; G.stroke(fast);
  for (const [k, r] of sim.roads) {
    const x = kx(L, k), y = ky(L, k);
    if (r.fast && [...sim.neighbors(k)].every((q) => !sim.roads.get(q)?.fast)) { G.fillStyle = HSURF; G.beginPath(); G.arc(x, y, cs * 0.32, 0, 6.28); G.fill(); }
    if (r.ctl === "round") {
      G.fillStyle = EDGE; G.beginPath(); G.arc(x, y, cs * 0.52, 0, 6.28); G.fill();
      G.fillStyle = SURF; G.beginPath(); G.arc(x, y, cs * 0.44, 0, 6.28); G.fill();
      G.fillStyle = "#8fcf9f"; G.beginPath(); G.arc(x, y, cs * 0.16, 0, 6.28); G.fill();
    } else if (r.ctl === "light") {
      const g = sim.lightGreen(), bx = x + cs * 0.3, by = y - cs * 0.46;
      G.fillStyle = INK; G.beginPath(); G.roundRect(bx - 4.5, by - 7, 9, 14, 3); G.fill();
      G.fillStyle = g === 0 ? GOOD : BAD; G.beginPath(); G.arc(bx, by - 3, 2.4, 0, 6.28); G.fill();
      G.fillStyle = g === 1 ? GOOD : BAD; G.beginPath(); G.arc(bx, by + 3, 2.4, 0, 6.28); G.fill();
    }
  }
  // valid spots for a light / roundabout pulse while that tool is active
  if (ui.tool === "light" || ui.tool === "round") for (const [k, r] of sim.roads) if (!r.ctl && sim.isJunction(k)) {
    G.strokeStyle = GOOD; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(now * 6); G.beginPath(); G.arc(kx(L, k), ky(L, k), cs * 0.62, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
  // ghost of the road being drawn
  if (ui.drag) {
    const okS = new Set(ui.drag.plan.ok), overS = new Set(ui.drag.plan.over), cells = ui.drag.cells;
    for (const [set, col] of [[okS, "rgba(47,158,107,0.62)"], [overS, "rgba(230,57,70,0.55)"]]) {
      G.strokeStyle = col; G.lineWidth = cs * 0.62; G.beginPath();
      cells.forEach((k, i) => { if (set.has(k)) { if (i > 0) { G.moveTo(kx(L, cells[i - 1]), ky(L, cells[i - 1])); G.lineTo(kx(L, k), ky(L, k)); } else { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, k) + 0.01, ky(L, k)); } } });
      G.stroke();
    }
  }
  // roads about to be erased
  if (ui.erase && ui.erase.size) {
    G.strokeStyle = "rgba(230,57,70,0.82)"; G.lineWidth = cs * 0.7; G.beginPath();
    for (const k of ui.erase) { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, k) + 0.01, ky(L, k)); for (const q of sim.neighbors(k)) if (ui.erase.has(q) && q > k) { G.moveTo(kx(L, k), ky(L, k)); G.lineTo(kx(L, q), ky(L, q)); } }
    G.stroke();
    G.strokeStyle = "#fff"; G.lineWidth = 3;
    for (const k of ui.erase) { const x = kx(L, k), y = ky(L, k); G.beginPath(); G.moveTo(x - 5, y - 5); G.lineTo(x + 5, y + 5); G.moveTo(x + 5, y - 5); G.lineTo(x - 5, y + 5); G.stroke(); }
  }
  // home
  const hx = cellX(L, world.home.x), hy = cellY(L, 0, world.home.y), hr = cs * 0.46;
  G.fillStyle = INK; G.beginPath(); G.moveTo(hx - hr, hy + hr * 0.8); G.lineTo(hx - hr, hy - hr * 0.1); G.lineTo(hx, hy - hr); G.lineTo(hx + hr, hy - hr * 0.1); G.lineTo(hx + hr, hy + hr * 0.8); G.closePath(); G.fill();
  G.fillStyle = BG; G.fillRect(hx - 3, hy + hr * 0.1, 6, hr * 0.7);
  const lab = labels(sim, L, st);
  R.text(world.home.name, lab.home.x, lab.home.y, lab.home.fs, { halo: true });
  const rowsQ = world.dests.map((d, i) => { const items = sim.q[sim.HOME].filter((it) => it.to === i); return { i, n: items.length, t: items[0]?.t ?? 1e9 }; }).filter((o) => o.n > 0 && sim.active[o.i]).sort((a, b) => a.t - b.t).slice(0, 5);
  rowsQ.forEach((o, j) => {
    const d = world.dests[o.i], y = hy + hr + 11 + j * 10;
    for (let m = 0; m < Math.min(o.n, 8); m++) R.mark(d.shape, d.ink, hx - hr + 4 + m * 10, y, 4.2);
    if (o.n > 8) R.text("+" + (o.n - 8), hx - hr + 4 + 8 * 10 + 4, y, 11, { align: "left", dir: "ltr", weight: "600" });
  });
  // places
  world.dests.forEach((d, i) => {
    if (!sim.active[i]) return;
    const x = cellX(L, d.x), y = cellY(L, 0, d.y);
    const age = sim.time - sim.appearAt[i], grow = sim.appearAt[i] < 0 ? 1 : Math.min(1, age / 0.6), sc = grow < 1 ? 1.2 * Math.sin(grow * 1.57) : 1;
    const r = cs * 0.42 * sc, rr = r + 6;
    G.strokeStyle = SOFT; G.lineWidth = 2.5; G.beginPath(); G.arc(x, y, rr, 0, 6.28); G.stroke();
    const fill = Math.max(sim.ring[i], sim.pile(i) > sim.capOf(i) ? 0.03 : 0);
    if (fill > 0) {
      const blink = sim.ring[i] > 0.6 && Math.floor(now * 5) % 2 === 0;
      G.strokeStyle = blink ? "#9d0208" : ACCENT; G.lineWidth = 4; G.lineCap = "butt"; G.beginPath(); G.arc(x, y, rr, -Math.PI / 2, -Math.PI / 2 + fill * 6.2832); G.stroke(); G.lineCap = "round";
    }
    R.mark(d.shape, d.ink, x, y, r + 1);
    // pins: waiting here; dark = wants to go home, coloured = wants that place
    around(x, y, rr + 9, Math.min(sim.q[i].length, 10), Math.PI * 0.9, 0.42).forEach((p, j) => {
      const it = sim.q[i][j];
      if (it.to === sim.HOME) { G.fillStyle = INK; G.beginPath(); G.arc(p[0], p[1], 3.6, 0, 6.28); G.fill(); }
      else { const t = world.dests[it.to]; R.mark(t.shape, t.ink, p[0], p[1], 4.2); }
    });
    R.text(d.name, lab.d[i].x, lab.d[i].y, lab.d[i].fs, { halo: true });
  });
  // cars
  const idle = new Map(), names = [];
  sim.cars.forEach((c) => {
    const col = c.cargo ? PAL[world.dests[c.cargo.to === sim.HOME ? c.cargo.from : c.cargo.to].ink] : c.target >= 0 && c.target < sim.N ? PAL[world.dests[c.target].ink] : "#59606a";
    if (c.path && c.pi < c.path.length - 1) {
      const pz = carPose(L, c);
      drawCar(G, pz.x, pz.y, pz.ang, col, cs, c.cargo ? c.cargo.items.length : 0);
      if (c.leftAt !== undefined && sim.time - c.leftAt < 1.5) {
        const tw = R.measure(c.name, 12) / 2 + 2, ty = pz.y + cs * 0.5;
        const nr = { x0: pz.x - tw, x1: pz.x + tw, y0: ty - 8, y1: ty + 8 };
        if (!hitRect(lab.rects, nr.x0, nr.y0, nr.x1, nr.y1) && !hitRect(names, nr.x0, nr.y0, nr.x1, nr.y1)) { names.push(nr); R.text(c.name, pz.x, ty, 12, { halo: true, weight: "600", alpha: Math.min(1, (1.5 - (sim.time - c.leftAt)) * 2) }); }
      }
    } else {
      const x = kx(L, c.cell), y = ky(L, c.cell);
      if (c.cell === sim.homeKey) { const n = idle.get(c.cell) ?? 0; idle.set(c.cell, n + 1); drawCar(G, x - cs * 0.95 - (n % 2) * cs * 0.5, y - cs * 0.2 + Math.floor(n / 2) * cs * 0.28, 0, col, cs); }
      else drawCar(G, x, y, c.ang, col, cs);
    }
  });
  const nl = nightLevel(sim.hour);
  if (nl > 0.02) { G.fillStyle = `rgba(20,30,70,${(nl * 0.22).toFixed(3)})`; G.fillRect(L.x0 - 6, L.y0 - 6, COLS * cs + 12, ROWS * cs + 12); }
  for (const f of fx) {
    const a = f.age, x = cellX(L, f.x), y = cellY(L, 0, f.y);
    if (f.type === "deliver" && a < 0.8) {
      const tx = x + cs * 0.5, ty = y - cs * 0.4 - a * 16, tw = R.measure("+" + f.n, 13) / 2 + 2;
      if (!hitRect(lab.rects, tx - tw, ty - 8, tx + tw, ty + 8)) R.text("+" + f.n, tx, ty, 13, { alpha: 1 - a / 0.8, dir: "ltr", halo: true });
    } else if (f.type === "ring" && a < 1.2) {
      G.globalAlpha = 1 - a / 1.2; G.strokeStyle = INK; G.lineWidth = 3; G.beginPath(); G.arc(x, y, a * 60, 0, 6.28); G.stroke(); G.globalAlpha = 1;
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
  // the week label sits between the three top-left buttons and the score; it shrinks, then splits, to fit
  const left = 138, right = W - 14 - R.measure(String(sim.delivered), 24) - 8 - R.measure("נוסעים", 16, "500") - 10, room = right - left;
  const line = "שבוע " + sim.week + " · " + dayName + " " + hh;
  let size = 16; while (size > 13 && R.measure(line, size) > room) size--;
  if (R.measure(line, size) <= room) R.text(line, (left + right) / 2, 22, size);
  else { R.text("שבוע " + sim.week, (left + right) / 2, 14, 14); R.text(dayName + " " + hh, (left + right) / 2, 31, 13, { weight: "600" }); }
  // coming soon: the places that have not appeared yet, as outlined colour + shape
  R.text("בקרוב", W - 12, 58, 13, { align: "right", weight: "600" });
  const rest = sim.world.dests.map((d, i) => ({ d, i })).filter((o) => !sim.active[o.i]);
  rest.slice(0, 9).forEach((o, j) => {
    const x = W - 66 - j * 26, y = 58;
    G.save(); G.globalAlpha = j === 0 ? 1 : 0.55; G.strokeStyle = PAL[o.d.ink]; G.lineWidth = 2.2; R.shapePath(o.d.shape, x, y, 8); G.stroke(); G.restore();
    if (j === 0 && sim.armed) { const f = Math.min(1, Math.max(0, 1 - (sim.nextReveal - sim.time) / REVEAL_EVERY)); G.strokeStyle = INK; G.lineWidth = 2; G.beginPath(); G.arc(x, y, 13, -Math.PI / 2, -Math.PI / 2 + f * 6.2832); G.stroke(); }
  });
  if (rest.length > 9) R.text("+" + (rest.length - 9), W - 66 - 9 * 26, 58, 12, { dir: "ltr", weight: "600" });
  if (!rest.length) R.text("כל המקומות נפתחו", 14, 58, 13, { align: "left", weight: "600" });
  // budget chip
  const inv = sim.inv, pulse = ui.pulse ?? 0;
  const bt = "כבישים " + inv.roads, bs = 17 + pulse * 5;
  R.text(bt, W - 14, H - BOTTOM + 15, bs, { align: "right", color: pulse > 0.05 ? (ui.pulseGood ? GOOD : BAD) : INK });
  R.text("גשרים " + inv.bridges, 14, H - BOTTOM + 15, 14, { align: "left", weight: "500" });
  for (const b of ui.buttons) drawButton(b, ui);
  const box = (text, y) => { const w = Math.min(W - 24, 330); R.rrect(W / 2 - w / 2, y, w, 40, 8, "#fff", INK, 1.5); R.text(text, W / 2, y + 20, 15); };
  if (ui.hint) box(ui.hint, TOP + 8);
  if (ui.toast && !ui.noToast) box(ui.toast, TOP + 8 + (ui.hint ? 48 : 0));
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

// ---- screens ------------------------------------------------------------------------------------------------------------------------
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

export function drawStart(L, ui, now) {
  const { W, H } = L, G = R.G;
  const cx = W / 2, cy = 196, cl = [[-90, -44], [84, -58], [26, 62]];
  G.lineCap = "round"; G.strokeStyle = EDGE; G.lineWidth = 22; G.beginPath(); cl.forEach(([x, y]) => { G.moveTo(cx, cy); G.lineTo(cx + x, cy + y); }); G.stroke();
  G.strokeStyle = SURF; G.lineWidth = 16; G.stroke();
  G.fillStyle = INK; G.beginPath(); G.moveTo(cx - 22, cy + 18); G.lineTo(cx - 22, cy - 4); G.lineTo(cx, cy - 24); G.lineTo(cx + 22, cy - 4); G.lineTo(cx + 22, cy + 18); G.closePath(); G.fill();
  cl.forEach(([x, y], i) => { R.mark(i * 2 + 1, i * 3 + 1, cx + x, cy + y, 17); });
  const t = (now * 0.4) % 1, a = Math.atan2(cl[1][1], cl[1][0]);
  drawCar(G, cx + cl[1][0] * t, cy + cl[1][1] * t, a, PAL[4], 50);
  R.text("סידור כבישים", W / 2, 96, 40);
  R.text(ui.subtitle, W / 2, 300, 16, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
  ui.lines.forEach((s, i) => R.text(s, W / 2, ui.linesY + i * 26, 16, { weight: "500" }));
  if (ui.best) R.text(ui.best, W / 2, H - 28, 14, { weight: "500" });
}

export function drawOver(sim, L, ui) {
  const { W } = L;
  const w = Math.min(W - 30, 340), x = W / 2 - w / 2, y = 130;
  R.rrect(x, y, w, 360, 12, "#fff", INK, 2);
  R.text("הכביש נסתם", W / 2, y + 52, 32);
  R.text("התור אל " + sim.world.dests[sim.over.i].name + " עלה על גדותיו", W / 2, y + 94, 16, { weight: "500" });
  R.text(String(sim.delivered), W / 2, y + 160, 64, { color: ACCENT });
  R.text("נוסעים הגיעו", W / 2, y + 210, 18);
  R.text(ui.bestLine, W / 2, y + 242, 16, { weight: "500" });
  R.text(ui.factLine, W / 2, y + 270, 14, { weight: "500" });
  for (const b of ui.buttons) drawButton(b);
}

export function drawPause(L) {
  R.G.fillStyle = "rgba(246,243,234,0.88)"; R.G.fillRect(0, TOP, L.W, L.H - TOP - BOTTOM);
  R.text("הפסקה", L.W / 2, L.H / 2 - 20, 40);
  R.text("הקישו להמשך", L.W / 2, L.H / 2 + 24, 18, { weight: "500" });
}

// ---- first-play tutorial ----------------------------------------------------------------------------------------------------
export function drawTutorial(sim, L, tut, now) {
  const G = R.G, { W } = L, world = sim.world, d0 = world.dests[0];
  const hx = cellX(L, world.home.x), hy = cellY(L, 0, world.home.y), dx = cellX(L, d0.x), dy = cellY(L, 0, d0.y);
  const texts = ["גררו אצבע מהבית אל " + d0.name + " כדי לסלול כביש", "רכב יוצא! הוא נוסע לבד ומסיע את הממתינים", "אל תתנו לטבעת האדומה להתמלא", "טעות? בחרו במחק וגעו בכביש כדי למחוק"];
  const w = Math.min(W - 24, 340), y0 = TOP + 8;
  R.rrect(W / 2 - w / 2, y0, w, 40, 8, "#fff", INK, 1.5);
  R.text(texts[tut.step], W / 2, y0 + 20, 14.5);
  R.text((tut.step + 1) + "/4", W / 2 + w / 2 - 20, y0 + 9, 11, { weight: "500" });
  if (tut.step === 0) {
    const pts = [[hx, hy], [dx, hy], [dx, dy]];
    const len = Math.abs(dx - hx) + Math.abs(dy - hy), t = Math.min(1, ((now * 0.45) % 1.3));
    G.save(); G.strokeStyle = ACCENT; G.lineWidth = 4; G.setLineDash([9, 8]); G.beginPath(); pts.forEach((p, i) => (i ? G.lineTo(p[0], p[1]) : G.moveTo(p[0], p[1]))); G.stroke(); G.restore();
    let rem = t * len, fx = hx, fy = hy;
    for (let i = 1; i < pts.length; i++) { const sl = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (rem <= sl || i === pts.length - 1) { const f = sl ? Math.min(1, rem / sl) : 0; fx = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f; fy = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f; break; } rem -= sl; }
    G.fillStyle = ACCENT; G.beginPath(); G.arc(fx, fy, 11, 0, 6.28); G.fill(); G.strokeStyle = "#fff"; G.lineWidth = 2.5; G.stroke();
  } else if (tut.step === 2) {
    G.strokeStyle = ACCENT; G.lineWidth = 3; G.globalAlpha = 0.5 + 0.5 * Math.sin(now * 6); G.beginPath(); G.arc(dx, dy, L.cs * 0.42 + 14, 0, 6.28); G.stroke(); G.globalAlpha = 1;
  }
}
