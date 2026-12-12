// The cut-away car as parts, plus hit-testing back from screen to seats / trunk cells / hitch.
import { Parts, S, makeView, tfOf, ident, addFigure, addLuggage, addTrailer, ngon, INK, ACCENT, BAD, PAPER } from "./render.js";
import { cellsOf, seatsOf, cellOpen, HALF_H, TY, CELL } from "./rules.js";

const FZ = 0.15; // floor top
const LZ = FZ + 0.05; // where luggage rests
export const FLOOR_Z = FZ;
export function carOutline(car) {
  const r = car.rearY;
  return [[-1.5, r], [1.5, r], [1.65, r + 0.15], [1.65, 3.3], [1.45, 4.1], [-1.45, 4.1], [-1.65, 3.3], [-1.65, r + 0.15]];
}

function staticParts(car) {
  const P = new Parts();
  const out = carOutline(car);
  P.prism(ident, out.map(([x, y]) => [x, y, 0]), [0, 0, FZ], S.paper, { layer: 0, lw: 2.2 });
  const r = car.rearY;
  for (const sx of [-1, 1]) {
    P.box(ident, sx * 1.72, (r + 3.1) / 2, 0, 0.14, 3.1 - r, 0.62, S.grey, { lw: 2 });
    P.box(ident, sx * 1.72, 3.75, 0, 0.14, 0.7, 0.4, S.grey, { lw: 2 });
  }
  P.prism(ident, [[-1.55, 3.4, 0], [1.55, 3.4, 0], [1.4, 4.1, 0], [-1.4, 4.1, 0]], [0, 0, 0.3], S.paper, { lw: 2.2 });
  P.box(ident, 0, 3.25, 0, 3.3, 0.36, 0.5, S.paper, { lw: 2 });
  for (const wy of [3.6, r + 0.9]) for (const sx of [-1, 1]) P.prism(ident, ngon(wy, 0.1, 0.52, 14, sx > 0 ? 1.76 : -2.0), [0.24, 0, 0], S.grey, { lw: 2 });
  const ring = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.2832; ring.push([-0.85 + Math.cos(a) * 0.32, 2.95 + Math.sin(a) * 0.1 - 0.02, 0.85 + Math.sin(a) * 0.26]); }
  P.line(ident, ring, { lw: 3.2, layer: 2, bias: 0.5 });
  P.line(ident, [[-0.85, 2.93, 0.85], [-0.85, 3.2, 0.6]], { lw: 3 });
  // trunk floor with its cell grid; a small trunk is closed beyond the rear strip
  const t = car.trunk, w = t.cols * t.cell, h = t.rows * t.cell;
  P.poly(ident, [[t.x0, t.y0, FZ], [t.x0 + w, t.y0, FZ], [t.x0 + w, t.y0 + h, FZ], [t.x0, t.y0 + h, FZ]], { layer: 1, fill: "#efece0", stroke: INK, lw: 2 });
  for (let i = 1; i < t.cols; i++) P.poly(ident, [[t.x0 + i * t.cell, t.y0, FZ], [t.x0 + i * t.cell, t.y0 + (car.largeTrunk ? h : t.cell), FZ]], { layer: 1, stroke: "#bdb8a8", lw: 1, dash: [3, 4] });
  for (let j = 1; j < (car.largeTrunk ? t.rows : 1) + (car.largeTrunk ? 0 : 0); j++) P.poly(ident, [[t.x0, t.y0 + j * t.cell, FZ], [t.x0 + w, t.y0 + j * t.cell, FZ]], { layer: 1, stroke: "#bdb8a8", lw: 1, dash: [3, 4] });
  if (!car.largeTrunk) {
    P.poly(ident, [[t.x0, t.y0 + t.cell, FZ], [t.x0 + w, t.y0 + t.cell, FZ]], { layer: 1, stroke: "#bdb8a8", lw: 1, dash: [3, 4] });
    P.box(ident, t.x0 + w / 2, t.y0 + t.cell + (h - t.cell) / 2, FZ, w - 0.1, h - t.cell - 0.1, 0.12, S.grey, { lw: 2 });
  }
  P.box(ident, 0, r - 0.08, 0, 3.0, 0.16, 0.26, S.paper, { lw: 2, bias: 0.6 });
  if (car.towHitch) { P.box(ident, 0, r - 0.3, 0.02, 0.14, 0.3, 0.12, S.grey, { lw: 2 }); P.sphere(ident, [0, car.hitch.y, 0.12], 0.1, { top: PAPER }, { lw: 2 }); }
  return P;
}
const cache = new WeakMap();
export function carParts(car) { let c = cache.get(car); if (!c) { c = staticParts(car); cache.set(car, c); } return c.list; }

const seatPad = (s, e, z) => [[s.x - e, s.y - e, z], [s.x + e, s.y - e, z], [s.x + e, s.y + e - 0.02, z], [s.x - e, s.y + e - 0.02, z]];
// world origin of a trunk/shelf/trailer cell (trailer cells sit behind the car, TY.. rows)
export const trailerY0 = (car) => car.rearY - 0.55 - 2 * CELL;
export const cellOrigin = (car, x, y) => { const t = car.trunk; return y >= TY ? [t.x0 + x * t.cell, trailerY0(car) + (y - TY) * t.cell] : [t.x0 + x * t.cell, t.y0 + y * t.cell]; };
const cellPoly = (car, x, y, z) => { const [wx, wy] = cellOrigin(car, x, y), c = car.trunk.cell; return [[wx, wy, z], [wx + c, wy, z], [wx + c, wy + c, z], [wx, wy + c, z]]; };
export const foldCenter = (car, g) => { const ss = g.seats.map((i) => car.seats.find((s) => s.id === i)); return { x: ss.reduce((a, s) => a + s.x, 0) / ss.length, y: ss.reduce((a, s) => a + s.y, 0) / ss.length }; };
export const trailerCenter = (car) => ({ x: 0, y: trailerY0(car) + CELL });
export const doorSpots = (car) => ({ front: { y: 2.4 }, back: { y: 0.55 }, trunk: { x: 1.3, y: car.rearY - 0.5 } });
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

// a seat whose back folds forward (k 0 = upright, 1 = flat platform at the trunk's floor level)
function seatParts(P, s, k) {
  const e = ease(k);
  if (e >= 1) {
    P.box(ident, s.x, s.y - 0.1, FZ, 0.84, 0.94, 0.05, S.grey, { bias: -0.05 });
    return;
  }
  const hc = 0.16 - 0.11 * e;
  P.box(ident, s.x, s.y, FZ, 0.84, 0.74, hc, S.paper, { bias: -0.05 });
  const th = 0.14 - 0.09 * e, len = 0.42 + 0.52 * e, th0 = e * Math.PI / 2;
  const hy = s.y - 0.4 - 0.17 * e, hz = FZ + 0.04 * e;
  const d = [0, Math.sin(th0), Math.cos(th0)], n = [0, -Math.cos(th0), Math.sin(th0)];
  const x0 = s.x - 0.42, x1 = s.x + 0.42;
  const b = (x, o) => [x, hy + n[1] * o, hz + n[2] * o];
  P.prism(ident, [b(x0, 0), b(x1, 0), b(x1, th), b(x0, th)], [0, d[1] * len, d[2] * len], S.grey, { bias: -0.05 });
}

export function buildScene(car, st) {
  const P = new Parts();
  P.list.push(...carParts(car).map((q) => ({ ...q })));
  const t = car.trunk;
  const sd = (id) => car.seats.find((x) => x.id === id);
  const gk = (gid) => st.fk(gid);
  const seatK = (id) => { const g = car.fold.find((q) => q.seats.includes(id)); return g ? gk(g.id) : 0; };
  for (const s of car.seats) seatParts(P, s, seatK(s.id));
  // shelf cells over folded seats: the same grid as the trunk
  for (const g of car.fold) if (gk(g.id) >= 1) for (const c of g.cols) P.poly(ident, cellPoly(car, c, t.rows, FZ + 0.056), { layer: 1, stroke: "#8d887a", lw: 1.4, dash: [3, 4], fill: "#e9e5d8", bias: 2 });
  // trailer behind the car
  const tk = car.trailer ? gk("tr") : 0;
  if (car.trailer) {
    const y0 = trailerY0(car), x0 = t.x0 + t.cell, w = 2 * t.cell;
    if (tk > 0) {
      const slide = (1 - ease(tk)) * 0.9;
      P.box(ident, 0, car.rearY - 0.55 - 0.25 + 0.0, 0.02 - slide * 0, 0.1, 0.5, 0.06, S.grey);
      P.prism(ident, [[x0, y0 - slide, 0.1], [x0 + w, y0 - slide, 0.1], [x0 + w, y0 + w - slide, 0.1], [x0, y0 + w - slide, 0.1]], [0, 0, 0.06], st.badTrailer ? S.bad : S.grey, { lw: 2 });
      if (tk >= 1) { for (let j = 0; j < 2; j++) for (const c of [1, 2]) P.poly(ident, cellPoly(car, c, TY + j, FZ + 0.02), { layer: 1, stroke: "#8d887a", lw: 1.4, dash: [3, 4], bias: 2 }); }
    }
  }
  for (const id of st.validSeats) P.poly(ident, seatPad(sd(id), 0.46, FZ + 0.17), { layer: 3, stroke: ACCENT, lw: 3.2, dash: [7, 6], fill: "#cfdcff", alpha: 0.55 });
  for (const [x, y] of st.trunkCells) P.poly(ident, cellPoly(car, x, y, LZ + 0.005), { layer: 1, stroke: ACCENT, lw: 2.6, dash: [6, 5], fill: "#cfdcff", alpha: 0.5, bias: 1 });
  if (st.flash && st.flash.t === "seat") for (const id of st.flash.seats) P.poly(ident, seatPad(sd(id), 0.46, FZ + 0.17), { layer: 3, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7 });
  if (st.flash && st.flash.cells) for (const [x, y] of st.flash.cells) P.poly(ident, cellPoly(car, x, y, LZ + 0.005), { layer: 1, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7, bias: 1 });
  if (st.flash && st.flash.fold) { const g = car.fold.find((q) => q.id === st.flash.fold); if (g) for (const id of g.seats) P.poly(ident, seatPad(sd(id), 0.46, FZ + 0.17), { layer: 3, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7 }); }
  if (st.menuGroup) { const g = car.fold.find((q) => q.id === st.menuGroup); if (g) for (const id of g.seats) P.poly(ident, seatPad(sd(id), 0.5, FZ + 0.18), { layer: 3, stroke: ACCENT, lw: 3.4, dash: [4, 4] }); }
  if (st.hint) {
    const h = st.hint;
    if (h.t === "seat") for (const id of seatsOf(h)) P.poly(ident, seatPad(sd(id), 0.5, FZ + 0.18), { layer: 3, stroke: INK, lw: 3.4, dash: [4, 4] });
    else if (h.t === "trunk") for (const [x, y] of cellsOf(st.hintItem, h)) P.poly(ident, cellPoly(car, x, y, LZ + 0.02), { layer: 1, stroke: INK, lw: 3, dash: [4, 4], fill: "#cfdcff", alpha: 0.7, bias: 2 });
  }
  if (st.preview) for (const [x, y] of st.preview.cells) P.poly(ident, cellPoly(car, x, y, LZ + 0.02), { layer: 1, stroke: st.preview.ok ? ACCENT : BAD, lw: 3, fill: st.preview.ok ? "#9bb3ff" : "#f2a3a6", alpha: 0.85, bias: 3 });
  for (const [id, p] of Object.entries(st.pl)) {
    const item = st.items[id];
    const an = st.anim(id);
    const mode = st.bad.has(id) ? "bad" : id === st.sel ? "sel" : "paper";
    if (p.t === "seat") {
      const ss = seatsOf(p).map(sd);
      const cx = ss.reduce((a, s) => a + s.x, 0) / ss.length, cy = ss.reduce((a, s) => a + s.y, 0) / ss.length;
      addFigure(P, tfOf(cx + an.dx, cy + 0.02, FZ + 0.16 + an.dz, an.sxy, an.sz), item.type, mode, { build: item.build, fussy: item.fussy });
    } else if (p.t === "trunk") {
      const alt = item.alt && mode === "paper" ? S.grey : S[mode];
      const [wx, wy] = cellOrigin(car, p.ax, p.ay);
      const base = p.ay >= TY ? 0.16 : p.ay >= t.rows ? FZ + 0.056 : LZ;
      addLuggage(P, tfOf(wx + an.dx, wy, base + (p.z || 0) * HALF_H + an.dz, an.sxy, an.sz), item, p.rot || 0, alt);
    }
  }
  return P;
}

export function fitView(car, x, y, w, h, pad = 6) {
  const v = makeView(0, 0, 1);
  const pts = [];
  for (const [px, py] of carOutline(car)) { pts.push(v.p(px, py, 0), v.p(px, py, 1.5)); }
  if (car.towHitch) for (const dx of [-0.8, 0.8]) pts.push(v.p(dx, trailerY0(car) - 0.1, 0), v.p(dx, trailerY0(car) - 0.1, 0.5));
  for (const dx of [-2.55, 2.55]) pts.push(v.p(dx, 3.6, -0.4), v.p(dx, car.rearY + 0.9, -0.4));
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
  const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const s = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
  return makeView(x + w / 2 - ((x0 + x1) / 2) * s, y + h / 2 - ((y0 + y1) / 2) * s, s);
}

export function seatNear(car, v, sx, sy, maxD = 0.62) {
  const w = v.un(sx, sy, FZ + 0.35);
  let best = null, bd = maxD;
  for (const s of car.seats) { const d = Math.hypot(w.x - s.x, (w.y - s.y) * 0.9); if (d < bd) { bd = d; best = s; } }
  return best;
}
export function trunkCellAt(car, v, sx, sy) {
  const t = car.trunk, w = v.un(sx, sy, LZ);
  const cx = Math.floor((w.x - t.x0) / t.cell);
  if (car.trailer && w.y < car.rearY - 0.3) {
    const j = Math.floor((w.y - trailerY0(car)) / t.cell);
    const inside = cx >= 1 && cx <= 2 && j >= 0 && j < 2;
    return { cx, cy: TY + j, inside, near: w.x > -1.1 && w.x < 1.1 && w.y > trailerY0(car) - 0.3 && w.y < car.rearY - 0.3, trailer: true };
  }
  const cy = Math.floor((w.y - t.y0) / t.cell);
  const inside = cx >= 0 && cy >= 0 && cx < t.cols && cy < t.gridRows;
  return { cx, cy, inside, near: w.x > t.x0 - 0.4 && w.x < t.x0 + t.cols * t.cell + 0.4 && w.y > t.y0 - 0.4 && w.y < t.y0 + t.gridRows * t.cell + 0.2, trailer: false };
}
export const LUGGAGE_Z = LZ;
