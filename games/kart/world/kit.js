// Drawing in code with one picture for everything (world/givasheet.js): faces, boxes, bars, round walls, in the metres of a place. `to` turns a place on the
// ground into the kart's coordinates, `scale` = kart units in a metre. K.mb = the mesh that is being written.
import { planOf } from "../race/place.js";
import { uvOf } from "./givasheet.js";

export const W = [1, 1, 1];
export const CREAM = [0.97, 0.9, 0.76];
export const COLOR = {
  plaster_cream: CREAM,
  plaster_yellow: [0.97, 0.87, 0.58],
  plaster_pink: [0.9, 0.61, 0.55],
  plaster_green: [0.63, 0.68, 0.35],
  plaster_tan: [0.92, 0.76, 0.56],
  plaster_ext: [0.95, 0.9, 0.8],
};
export const STEEL = [0.62, 0.65, 0.66];
export const WOOD = [0.5, 0.36, 0.23];
export const ZINC = [0.7, 0.73, 0.75];
const SUNLIT = 0.9; // the evening sun is strong: white paint is not to burn out
const hyp = Math.hypot;
export const dice = (i, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function makeKit(to, scale = 1) {
  const K = { mb: null, tone: 1 };
  const emit = (p, n, col, u, v) => {
    const [x, z] = to([p[0], p[2]]);
    K.mb.v.push({
      p: [x, p[1] * scale, z],
      n: [-n[0], n[1], -n[2]],
      c: col === W && K.tone === 1 ? W : col.map((q) => q * SUNLIT * K.tone),
      u: [u, v],
    });
  };
  /** A face with corners a (low left), b (low right), c (high right), d (high left) as one looks at it, wearing a cell of the sheet. */
  const face = (a, b, e, d, n, cell, col = W) => {
    const [u0, v0, u1, v1] = uvOf(cell);
    const V = [
      [a, u0, v1],
      [b, u1, v1],
      [e, u1, v0],
      [a, u0, v1],
      [e, u1, v0],
      [d, u0, v0],
    ];
    for (const [p, u, v] of V) emit(p, n, col, u, v);
  };
  /** The same, repeated so that one picture is about `size` metres wide and high (0 = never repeated that way). */
  const tiled = (a, b, e, d, n, cell, col, size, high = size) => {
    const l = hyp(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = hyp(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const [nu, nv] = [size ? Math.max(1, Math.round(l / size)) : 1, high ? Math.max(1, Math.round(h / high)) : 1];
    const at = (u, v) => a.map((_, k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + e[k] * u) * v);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++)
        face(
          at(i / nu, j / nv),
          at((i + 1) / nu, j / nv),
          at((i + 1) / nu, (j + 1) / nv),
          at(i / nu, (j + 1) / nv),
          n,
          cell,
          col,
        );
  };
  const tri = (a, b, e, n, cell, col = W) => {
    const [u0, v0, u1, v1] = uvOf(cell);
    emit(a, n, col, u0, v1);
    emit(b, n, col, u1, v1);
    emit(e, n, col, (u0 + u1) / 2, v0);
  };
  /** A frame of its own: x along a wall from its left end, y up, z out of it. */
  const frame = (p, q, y = 0) => {
    const l = hyp(q[0] - p[0], q[1] - p[1]) || 1;
    const d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const F = (x, h, z) => [p[0] + d[0] * x - d[1] * z, y + h, p[1] + d[1] * x + d[0] * z];
    F.l = l;
    F.n = (x, h, z) => [d[0] * x - d[1] * z, h, d[1] * x + d[0] * z];
    return F;
  };
  /** A frame at a middle, turned: x and z along its sides. */
  const spin = (at, rot = 0, y = 0) => {
    const P = planOf({ at, rot });
    const F = (x, h, z) => {
      const [a, b] = P(x, z);
      return [a, y + h, b];
    };
    const o = P(0, 0);
    F.n = (x, h, z) => {
      const [a, b] = P(x, z);
      return [a - o[0], h, b - o[1]];
    };
    return F;
  };
  /** A box from its least corner. Its underside only where one can see it. */
  const box = (F, x, y, z, w, h, d, cell = "plain", col = W, size = 0, top = cell) => {
    const [X, Y, Z] = [x + w, y + h, z + d];
    tiled(F(x, y, Z), F(X, y, Z), F(X, Y, Z), F(x, Y, Z), F.n(0, 0, 1), cell, col, size);
    tiled(F(X, y, z), F(x, y, z), F(x, Y, z), F(X, Y, z), F.n(0, 0, -1), cell, col, size);
    tiled(F(X, y, Z), F(X, y, z), F(X, Y, z), F(X, Y, Z), F.n(1, 0, 0), cell, col, size);
    tiled(F(x, y, z), F(x, y, Z), F(x, Y, Z), F(x, Y, z), F.n(-1, 0, 0), cell, col, size);
    tiled(F(x, Y, Z), F(X, Y, Z), F(X, Y, z), F(x, Y, z), [0, 1, 0], top, col, size);
    if (y > 1.4)
      face(
        F(x, y, z),
        F(X, y, z),
        F(X, y, Z),
        F(x, y, Z),
        [0, -1, 0],
        cell,
        col.map((v) => v * 0.8),
      );
  };
  /** A flat thing on a wall. */
  const on = (F, x, y, w, h, cell, col = W, z = 0.04) =>
    face(F(x, y, z), F(x + w, y, z), F(x + w, y + h, z), F(x, y + h, z), F.n(0, 0, 1), cell, col);
  const text = (F, name, x, y, high, z = 0.06, wide = high * 6) =>
    on(F, x - wide / 2, y - high * 0.7, wide, high * 1.4, "name:" + name, W, z);
  /** A thin bar between two points. */
  const bar = (a, b, w, col, cell = "plain") => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = hyp(...d) || 1;
    const flat = hyp(d[0], d[2]);
    const s = flat > 0.01 * l ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0];
    const u = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l];
    const P = (p, i, j) => p.map((v, k) => v + (s[k] * i + u[k] * j) * (w / 2));
    for (const [i, j, I, J, n] of [
      [-1, -1, 1, -1, u.map((v) => -v)],
      [1, 1, -1, 1, u],
      [1, -1, 1, 1, s],
      [-1, 1, -1, -1, s.map((v) => -v)],
    ])
      face(P(a, i, j), P(b, i, j), P(b, I, J), P(a, I, J), n, cell, col);
  };
  /** A round wall: from angle a0 to a1, r outside. */
  const arc = (at, r, y0, y1, n, cell, col = W, a0 = 0, a1 = 6.28319, r1 = r) => {
    for (let i = 0; i < n; i++) {
      const [A, B] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const P = (a, y, q) => [at[0] + Math.cos(a) * q, y, at[1] + Math.sin(a) * q];
      const m = (A + B) / 2;
      face(
        P(B, y0, r),
        P(A, y0, r),
        P(A, y1, r1),
        P(B, y1, r1),
        [Math.cos(m), (r - r1) / Math.max(0.1, y1 - y0) / 2, Math.sin(m)],
        cell,
        col,
      );
    }
  };
  const disc = (at, r, y, n, cell, col = W, up = 1, r0 = 0, a0 = 0, a1 = 6.28319) => {
    for (let i = 0; i < n; i++) {
      const [A, B] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const P = (a, q) => [at[0] + Math.cos(a) * q, y, at[1] + Math.sin(a) * q];
      face(P(A, r), P(B, r), P(B, r0), P(A, r0), [0, up, 0], cell, col);
    }
  };
  return Object.assign(K, { uvOf, emit, face, tiled, tri, frame, spin, box, on, text, bar, arc, disc });
}
