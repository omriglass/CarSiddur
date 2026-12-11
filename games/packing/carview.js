// The cut-away car as parts, plus hit-testing back from screen to seats / trunk cells / hitch.
import { Parts, S, makeView, tfOf, ident, addFigure, addLuggage, addTrailer, ngon, INK, ACCENT, BAD, GREY, PAPER } from "./render.js";
import { CELL, cellsOf } from "./rules.js";

const FZ = 0.15; // floor top
export function carOutline(car) {
  const r = car.rearY;
  return [[-1.5, r], [1.5, r], [1.65, r + 0.15], [1.65, 3.3], [1.45, 4.1], [-1.45, 4.1], [-1.65, 3.3], [-1.65, r + 0.15]];
}

export function seatCenter(s) { return [s.x, s.y]; }

function staticParts(car) {
  const P = new Parts();
  const out = carOutline(car);
  P.prism(ident, out.map(([x, y]) => [x, y, 0]), [0, 0, FZ], S.paper, { layer: 0, lw: 2.2 });
  // side walls (low, cut away), hood, dash
  const r = car.rearY;
  for (const sx of [-1, 1]) {
    P.box(ident, sx * 1.72, (r + 3.1) / 2, 0, 0.14, 3.1 - r, 0.62, S.grey, { lw: 2 });
    P.box(ident, sx * 1.72, 3.75, 0, 0.14, 0.7, 0.4, S.grey, { lw: 2 });
  }
  P.prism(ident, [[-1.55, 3.4, 0], [1.55, 3.4, 0], [1.4, 4.1, 0], [-1.4, 4.1, 0]], [0, 0, 0.3], S.paper, { lw: 2.2 });
  P.box(ident, 0, 3.25, 0, 3.3, 0.36, 0.5, S.paper, { lw: 2 });
  for (const wy of [3.6, r + 0.9]) for (const sx of [-1, 1]) {
    P.prism(ident, ngon(wy, 0.1, 0.52, 14, (sx > 0 ? 1.76 : -2.0)), [0.24, 0, 0], S.grey, { lw: 2 });
  }
  // steering wheel
  const ring = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.2832; ring.push([-0.85 + Math.cos(a) * 0.32, 2.95 + Math.sin(a) * 0.1 - 0.02, 0.85 + Math.sin(a) * 0.26]); }
  P.line(ident, ring, { lw: 3.2, layer: 2, bias: 0.5 });
  P.line(ident, [[-0.85, 2.93, 0.85], [-0.85, 3.2, 0.6]], { lw: 3 });
  // seats
  for (const s of car.seats) {
    P.box(ident, s.x, s.y, FZ, 0.84, 0.74, 0.16, S.paper, { bias: -0.05 });
    P.box(ident, s.x, s.y - 0.4, FZ, 0.84, 0.14, 0.42, S.grey, { bias: -0.05 });
  }
  // trunk floor, grid lines or lid
  const t = car.trunk, w = t.cols * t.cell, h = t.rows * t.cell;
  P.poly(ident, [[t.x0, t.y0, FZ], [t.x0 + w, t.y0, FZ], [t.x0 + w, t.y0 + h, FZ], [t.x0, t.y0 + h, FZ]], { layer: 1, fill: "#efece0", stroke: INK, lw: 2 });
  if (car.largeTrunk) {
    for (let i = 1; i < t.cols; i++) P.poly(ident, [[t.x0 + i * t.cell, t.y0, FZ], [t.x0 + i * t.cell, t.y0 + h, FZ]], { layer: 1, stroke: "#bdb8a8", lw: 1, dash: [3, 4] });
    for (let j = 1; j < t.rows; j++) P.poly(ident, [[t.x0, t.y0 + j * t.cell, FZ], [t.x0 + w, t.y0 + j * t.cell, FZ]], { layer: 1, stroke: "#bdb8a8", lw: 1, dash: [3, 4] });
  } else {
    P.box(ident, t.x0 + w / 2, t.y0 + h / 2, FZ, w - 0.1, h - 0.1, 0.12, S.grey, { lw: 2 });
  }
  // bumper and hitch ball
  P.box(ident, 0, r - 0.08, 0, 3.0, 0.16, 0.26, S.paper, { lw: 2, bias: 0.6 });
  if (car.towHitch) { P.box(ident, 0, r - 0.3, 0.02, 0.14, 0.3, 0.12, S.grey, { lw: 2 }); P.sphere(ident, [0, car.hitch.y, 0.12], 0.1, { top: PAPER }, { lw: 2 }); }
  return P;
}
const cache = new WeakMap();
export function carParts(car) { let c = cache.get(car); if (!c) { c = staticParts(car); cache.set(car, c); } return c.list; }

// everything drawn for one frame; st = view state from main.js
export function buildScene(car, st) {
  const P = new Parts();
  P.list.push(...carParts(car).map((q) => ({ ...q })));
  const t = car.trunk;
  // slot pads (valid targets) shown under a selection
  for (const key of st.validSeats) {
    const s = car.seats.find((x) => x.id === key);
    P.poly(ident, [[s.x - 0.46, s.y - 0.46, FZ + 0.17], [s.x + 0.46, s.y - 0.46, FZ + 0.17], [s.x + 0.46, s.y + 0.44, FZ + 0.17], [s.x - 0.46, s.y + 0.44, FZ + 0.17]], { layer: 3, stroke: ACCENT, lw: 3.2, dash: [7, 6], fill: "#cfdcff", alpha: 0.55 });
  }
  if (st.trunkHint) {
    const w = t.cols * t.cell, h = t.rows * t.cell;
    P.poly(ident, [[t.x0, t.y0, FZ + 0.01], [t.x0 + w, t.y0, FZ + 0.01], [t.x0 + w, t.y0 + h, FZ + 0.01], [t.x0, t.y0 + h, FZ + 0.01]], { layer: 1, stroke: ACCENT, lw: 3.4, dash: [8, 6], fill: "#cfdcff", alpha: 0.5, bias: 1 });
  }
  if (st.hitchHint) {
    const h = car.hitch;
    P.poly(ident, [[h.x - 0.55, h.y - 1.15, 0.01], [h.x + 0.55, h.y - 1.15, 0.01], [h.x + 0.55, h.y + 0.1, 0.01], [h.x - 0.55, h.y + 0.1, 0.01]], { layer: 1, stroke: ACCENT, lw: 3.2, dash: [7, 6], fill: "#cfdcff", alpha: 0.55 });
  }
  if (st.flash) {
    const f = st.flash;
    if (f.t === "seat") { const s = car.seats.find((x) => x.id === f.seat); P.poly(ident, [[s.x - 0.46, s.y - 0.46, FZ + 0.17], [s.x + 0.46, s.y - 0.46, FZ + 0.17], [s.x + 0.46, s.y + 0.44, FZ + 0.17], [s.x - 0.46, s.y + 0.44, FZ + 0.17]], { layer: 3, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7 }); }
    else if (f.t === "trunk" || f.t === "hitch") {
      const w = t.cols * t.cell, h = t.rows * t.cell;
      if (f.t === "trunk") P.poly(ident, [[t.x0, t.y0, FZ + 0.01], [t.x0 + w, t.y0, FZ + 0.01], [t.x0 + w, t.y0 + h, FZ + 0.01], [t.x0, t.y0 + h, FZ + 0.01]], { layer: 1, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7, bias: 1 });
      else { const hh = car.hitch; P.poly(ident, [[hh.x - 0.55, hh.y - 1.15, 0.01], [hh.x + 0.55, hh.y - 1.15, 0.01], [hh.x + 0.55, hh.y + 0.1, 0.01], [hh.x - 0.55, hh.y + 0.1, 0.01]], { layer: 1, stroke: BAD, lw: 3.6, fill: "#f8c9cb", alpha: 0.7 }); }
    }
  }
  if (st.hint) {
    const h = st.hint;
    if (h.t === "seat") { const s = car.seats.find((x) => x.id === h.seat); P.poly(ident, [[s.x - 0.5, s.y - 0.5, FZ + 0.18], [s.x + 0.5, s.y - 0.5, FZ + 0.18], [s.x + 0.5, s.y + 0.48, FZ + 0.18], [s.x - 0.5, s.y + 0.48, FZ + 0.18]], { layer: 3, stroke: INK, lw: 3.4, dash: [4, 4] }); }
    else if (h.t === "trunk") for (const [x, y] of cellsOf(st.hintItem, h)) P.poly(ident, [[t.x0 + x * t.cell, t.y0 + y * t.cell, FZ + 0.02], [t.x0 + (x + 1) * t.cell, t.y0 + y * t.cell, FZ + 0.02], [t.x0 + (x + 1) * t.cell, t.y0 + (y + 1) * t.cell, FZ + 0.02], [t.x0 + x * t.cell, t.y0 + (y + 1) * t.cell, FZ + 0.02]], { layer: 1, stroke: INK, lw: 3, dash: [4, 4], fill: "#cfdcff", alpha: 0.7, bias: 2 });
  }
  // luggage preview while dragging over the trunk
  if (st.preview) {
    const pv = st.preview;
    for (const [x, y] of pv.cells) P.poly(ident, [[t.x0 + x * t.cell, t.y0 + y * t.cell, FZ + 0.02], [t.x0 + (x + 1) * t.cell, t.y0 + y * t.cell, FZ + 0.02], [t.x0 + (x + 1) * t.cell, t.y0 + (y + 1) * t.cell, FZ + 0.02], [t.x0 + x * t.cell, t.y0 + (y + 1) * t.cell, FZ + 0.02]], { layer: 1, stroke: pv.ok ? ACCENT : BAD, lw: 3, fill: pv.ok ? "#9bb3ff" : "#f2a3a6", alpha: 0.85, bias: 3 });
  }
  // placed items
  for (const [id, p] of Object.entries(st.pl)) {
    if (id === st.hide) continue;
    const item = st.items[id];
    const an = st.anim(id);
    const mode = id === st.sel ? "sel" : st.badId === id ? "bad" : "paper";
    if (p.t === "seat") {
      const s = car.seats.find((x) => x.id === p.seat);
      addFigure(P, tfOf(s.x + an.dx, s.y + 0.02, FZ + 0.16 + an.dz, an.sxy, an.sz), item.type, mode);
    } else if (p.t === "trunk") {
      const alt = item.alt && mode === "paper" ? S.grey : S[mode];
      addLuggage(P, tfOf(t.x0 + p.ax * t.cell + an.dx, t.y0 + p.ay * t.cell, FZ + an.dz, an.sxy, an.sz), item, p.rot || 0, alt);
    } else if (p.t === "hitch") {
      addTrailer(P, tfOf(car.hitch.x + an.dx, car.hitch.y - 0.98, an.dz, an.sxy, an.sz), S[mode]);
    }
  }
  return P;
}

export function fitView(car, x, y, w, h, pad = 6) {
  const v = makeView(0, 0, 1);
  const out = carOutline(car);
  const pts = [];
  for (const [px, py] of out) { pts.push(v.p(px, py, 0), v.p(px, py, 1.5)); }
  if (car.towHitch) for (const dx of [-0.7, 0.7]) pts.push(v.p(dx, car.hitch.y - 1.3, 0), v.p(dx, car.hitch.y - 1.3, 0.5));
  for (const dx of [-2.1, 2.1]) pts.push(v.p(dx, 3.6, -0.4), v.p(dx, car.rearY + 0.9, -0.4));
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
  const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const s = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (y1 - y0));
  return makeView(x + w / 2 - ((x0 + x1) / 2) * s, y + h / 2 - ((y0 + y1) / 2) * s, s);
}

// screen → world (floor plane at z) and slot lookup
export function seatNear(car, v, sx, sy, maxD = 0.62) {
  const w = v.un(sx, sy, FZ + 0.35);
  let best = null, bd = maxD;
  for (const s of car.seats) { const d = Math.hypot(w.x - s.x, (w.y - s.y) * 0.9); if (d < bd) { bd = d; best = s; } }
  return best;
}
export function trunkCellAt(car, v, sx, sy) {
  const t = car.trunk, w = v.un(sx, sy, FZ + 0.1);
  const cx = Math.floor((w.x - t.x0) / t.cell), cy = Math.floor((w.y - t.y0) / t.cell);
  const inside = cx >= 0 && cy >= 0 && cx < t.cols && cy < t.rows;
  return { cx, cy, inside, near: w.x > t.x0 - 0.4 && w.x < t.x0 + t.cols * t.cell + 0.4 && w.y > t.y0 - 0.4 && w.y < t.y0 + t.rows * t.cell + 0.4 };
}
export function nearHitch(car, v, sx, sy) {
  const w = v.un(sx, sy, 0.1), h = car.hitch;
  return Math.abs(w.x - h.x) < 0.9 && w.y < car.rearY && w.y > h.y - 1.6;
}
export const FLOOR_Z = FZ;
