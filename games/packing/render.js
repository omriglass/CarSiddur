// Tiny 3D line-art renderer on canvas 2D: orthographic camera, convex prisms, back-face culling,
// painter's sort per prism. Style = paper top, one grey for the sides, black crease lines.
export const INK = "#16140f", PAPER = "#fffdf6", GREY = "#d9d5c9", ACCENT = "#1f56ff", ACCENT_SIDE = "#9bb3ff", BAD = "#e0262c", BAD_SIDE = "#f2a3a6";
export const CAM = { yaw: 0.1, elev: 1.0 };

export function makeView(ox, oy, s) {
  const cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw), se = Math.sin(CAM.elev), ce = Math.cos(CAM.elev);
  const cam = [-ce * sy, -ce * cy, se];
  return {
    ox, oy, s, cam,
    p(x, y, z) { const xr = x * cy - y * sy, yr = x * sy + y * cy; return { x: ox + s * xr, y: oy - s * (yr * se + z * ce), d: -yr * ce + z * se }; },
    un(sx, sy2, z) { const xr = (sx - ox) / s, yr = (-(sy2 - oy) / s - z * ce) / se; return { x: xr * cy + yr * sy, y: -xr * sy + yr * cy }; },
  };
}
export const ident = (p) => p;
export const tfOf = (x, y, z, sxy = 1, sz = 1) => (p) => [x + p[0] * sxy, y + p[1] * sxy, z + p[2] * sz];

export const S = {
  paper: { top: PAPER, side: GREY },
  grey: { top: GREY, side: GREY },
  sel: { top: ACCENT, side: ACCENT_SIDE },
  bad: { top: BAD, side: BAD_SIDE },
  ghost: { top: "#e9eaff", side: ACCENT_SIDE },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Parts {
  constructor() { this.list = []; }
  // convex prism: base polygon (3D points) extruded by vector ext
  prism(tf, base, ext, style, o = {}) {
    const B = base.map((p) => tf(p)), Tp = base.map((p) => tf([p[0] + ext[0], p[1] + ext[1], p[2] + ext[2]]));
    this.list.push({ k: "prism", B, T: Tp, style, layer: o.layer ?? 2, bias: o.bias ?? 0, skip: o.skip || [], lw: o.lw ?? 1.6, dash: o.dash });
  }
  box(tf, cx, cy, cz, w, d, h, style, o = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
    this.prism(tf, [[x0, y0, cz], [x1, y0, cz], [x1, y1, cz], [x0, y1, cz]], [0, 0, h], style, o);
  }
  sphere(tf, c, r, style, o = {}) { this.list.push({ k: "sphere", c: tf(c), r, style, layer: o.layer ?? 2, bias: o.bias ?? 0, lw: o.lw ?? 1.6 }); }
  poly(tf, pts, o = {}) { this.list.push({ k: "poly", P: pts.map((p) => tf(p)), layer: o.layer ?? 1, bias: o.bias ?? 0, fill: o.fill, stroke: o.stroke, lw: o.lw ?? 2, dash: o.dash, alpha: o.alpha }); }
  line(tf, pts, o = {}) { this.list.push({ k: "line", P: pts.map((p) => tf(p)), layer: o.layer ?? 2, bias: o.bias ?? 0, stroke: o.stroke || INK, lw: o.lw ?? 3 }); }
  draw(ctx, v) {
    const L = this.list;
    for (const q of L) {
      if (q.k === "prism") { const ps = [...q.B, ...q.T].map((p) => v.p(p[0], p[1], p[2])); q.d = ps.reduce((a, p) => a + p.d, 0) / ps.length + q.bias; }
      else if (q.k === "sphere") q.d = v.p(...q.c).d + q.bias;
      else { const ps = q.P.map((p) => v.p(p[0], p[1], p[2])); q.d = ps.reduce((a, p) => a + p.d, 0) / ps.length + q.bias; }
    }
    L.sort((a, b) => a.layer - b.layer || a.d - b.d);
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (const q of L) {
      if (q.k === "prism") this._prism(ctx, v, q);
      else if (q.k === "sphere") {
        const c = v.p(...q.c);
        ctx.beginPath(); ctx.ellipse(c.x, c.y, q.r * v.s, q.r * v.s, 0, 0, 7); ctx.fillStyle = q.style.top; ctx.fill();
        ctx.lineWidth = q.lw; ctx.strokeStyle = INK; ctx.stroke();
      } else if (q.k === "poly") {
        const ps = q.P.map((p) => v.p(p[0], p[1], p[2]));
        ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        if (q.fill) { ctx.globalAlpha = q.alpha ?? 1; ctx.fillStyle = q.fill; ctx.fill(); ctx.globalAlpha = 1; }
        if (q.stroke) { ctx.setLineDash(q.dash || []); ctx.lineWidth = q.lw; ctx.strokeStyle = q.stroke; ctx.stroke(); ctx.setLineDash([]); }
      } else {
        const ps = q.P.map((p) => v.p(p[0], p[1], p[2]));
        ctx.beginPath(); ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.lineWidth = q.lw; ctx.strokeStyle = q.stroke; ctx.stroke();
      }
    }
  }
  _prism(ctx, v, q) {
    const n = q.B.length;
    const all = [...q.B, ...q.T];
    const cen = [0, 1, 2].map((i) => all.reduce((a, p) => a + p[i], 0) / all.length);
    const faces = [];
    const add = (pts, top) => {
      let nrm = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
      const fc = [0, 1, 2].map((i) => pts.reduce((a, p) => a + p[i], 0) / pts.length);
      if (dot(nrm, sub(fc, cen)) < 0) nrm = nrm.map((x) => -x);
      const len = Math.hypot(...nrm) || 1; nrm = nrm.map((x) => x / len);
      if (dot(nrm, v.cam) <= 1e-4) return;
      for (const s of q.skip) if (dot(nrm, s) > 0.95) return;
      const ps = pts.map((p) => v.p(p[0], p[1], p[2]));
      faces.push({ ps, top: nrm[2] > 0.7, d: ps.reduce((a, p) => a + p.d, 0) / ps.length });
    };
    add(q.B); add(q.T);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; add([q.B[i], q.B[j], q.T[j], q.T[i]]); }
    faces.sort((a, b) => (a.top - b.top) || a.d - b.d);
    for (const f of faces) {
      ctx.beginPath(); f.ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fillStyle = f.top ? q.style.top : q.style.side; ctx.fill();
      ctx.setLineDash(q.dash || []); ctx.lineWidth = q.lw; ctx.strokeStyle = INK; ctx.stroke(); ctx.setLineDash([]);
    }
  }
}

// ---- people and objects (local units; one unit is about a seat width)
export function addFigure(P, tf, type, st, opt = {}) {
  const style = S[st] || S.paper;
  const child = type === "childSeat" || type === "booster";
  let z0 = 0, k = 1;
  if (type === "childSeat") {
    P.box(tf, 0, 0, 0, 0.78, 0.74, 0.1, S.paper === style ? S.grey : style);
    P.box(tf, 0, -0.33, 0.1, 0.78, 0.12, 0.62, style);
    P.box(tf, -0.35, -0.05, 0.1, 0.08, 0.5, 0.3, style); P.box(tf, 0.35, -0.05, 0.1, 0.08, 0.5, 0.3, style);
    z0 = 0.1; k = 0.74;
  } else if (type === "booster") { P.box(tf, 0, 0, 0, 0.7, 0.66, 0.2, S.paper === style ? S.grey : style); z0 = 0.2; k = 0.8; }
  const f = (p) => tf([p[0] * k, p[1] * k, z0 + p[2] * k]);
  const w = opt.build === "wide" ? 1.5 : opt.build === "slim" ? 0.66 : 1;
  P.box(f, 0, 0.26, 0, 0.5 * w, 0.46, 0.16, style);
  P.box(f, 0, -0.06, 0.1, 0.64 * w, 0.36, 0.52, style);
  P.sphere(f, [0, -0.04, 0.8], child ? 0.2 : opt.build === "wide" ? 0.21 : opt.build === "slim" ? 0.17 : 0.19, style);
  if (opt.build === "slim") P.line(f, [[-0.1, -0.2, 0.66], [0.1, -0.2, 0.66]], { lw: 2, bias: 0.3 }); // narrow shoulders
  if (opt.build === "wide") P.line(f, [[-0.3, -0.24, 0.5], [0.3, -0.24, 0.5]], { lw: 2, bias: 0.3 }); // belt
  if (opt.fussy) { // a few tear drops
    P.line(f, [[-0.26, -0.1, 0.9], [-0.32, -0.1, 0.7]], { lw: 3, bias: 0.4, stroke: ACCENT });
    P.line(f, [[0.26, -0.1, 0.9], [0.32, -0.1, 0.7]], { lw: 3, bias: 0.4, stroke: ACCENT });
  }
}
export function addLuggage(P, tf, item, rot, style, o = {}) {
  const cells = rotCellsLocal(item.cells, rot);
  const set = new Set(cells.map((c) => c.join(",")));
  const c = 0.68, h = o.h ?? (item.half ? 0.22 : 0.44);
  const first = cells[0];
  for (const [x, y] of cells) {
    const skip = [];
    if (set.has(x + 1 + "," + y)) skip.push([1, 0, 0]);
    if (set.has(x - 1 + "," + y)) skip.push([-1, 0, 0]);
    if (set.has(x + "," + (y + 1))) skip.push([0, 1, 0]);
    if (set.has(x + "," + (y - 1))) skip.push([0, -1, 0]);
    P.box(tf, (x + 0.5) * c, (y + 0.5) * c, 0, c - 0.03, c - 0.03, h, style, { skip, bias: 0.001 * (x + y) });
  }
  if (item.half) { // flat box: a diagonal tape line instead of a handle
    P.line(tf, [[(first[0] + 0.2) * c, (first[1] + 0.25) * c, h + 0.005], [(first[0] + 0.8) * c, (first[1] + 0.75) * c, h + 0.005]], { lw: 2, bias: 0.3 });
  } else P.box(tf, (first[0] + 0.5) * c, (first[1] + 0.5) * c, h, 0.3, 0.08, 0.1, style, { lw: 1.4, bias: 0.2 });
}
function rotCellsLocal(cells, rot) {
  let c = cells.map((p) => [...p]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) c = c.map(([x, y]) => [-y, x]);
  const mx = Math.min(...c.map((p) => p[0])), my = Math.min(...c.map((p) => p[1]));
  return c.map(([x, y]) => [x - mx, y - my]);
}
export function addTrailer(P, tf, style) {
  P.box(tf, 0, 0, 0.12, 0.82, 1.0, 0.1, style);
  P.box(tf, -0.37, 0, 0.22, 0.07, 1.0, 0.26, style); P.box(tf, 0.37, 0, 0.22, 0.07, 1.0, 0.26, style);
  P.box(tf, 0, -0.46, 0.22, 0.8, 0.07, 0.26, style);
  P.prism(tf, [[-0.18, 0.5, 0.12], [0.18, 0.5, 0.12], [0, 0.98, 0.12]], [0, 0, 0.08], style);
  P.box(tf, -0.5, -0.1, 0, 0.12, 0.34, 0.34, S.grey); P.box(tf, 0.5, -0.1, 0, 0.12, 0.34, 0.34, S.grey);
}
export function ngon(cy, cz, r, n, x) { const a = []; for (let i = 0; i < n; i++) a.push([x, cy + Math.cos((i / n) * 6.2832) * r, cz + Math.sin((i / n) * 6.2832) * r]); return a; }
