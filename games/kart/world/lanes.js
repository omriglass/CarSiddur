// What makes a short cut over real lanes (race/lanes.js) look like one: speed bumps with white teeth before them, islands in its roundabouts, and boards that say where one is.
import { face, level } from "./land.js";
import { buildStairs } from "./stairs.js";
const UP = [0, 1, 0];
const YELLOW = [0.96, 0.74, 0.06];
const BLACK = [0.1, 0.1, 0.11];
const WHITE = [0.88, 0.87, 0.82];

export function buildLanes(c) {
  const { T, piece, boards, shade } = c;
  for (const C of T.cuts) if (C.flights) buildStairs(c, C);
  for (const { s, C, stairs } of T.humps || []) {
    if (stairs) continue;
    const p = T.at(s);
    const m = piece(p);
    /** u metres to the right, t metres on */
    const Q = (u, t, y) => [p.x + p.rx * u + p.tx * t, y, p.z + p.rz * u + p.tz * t];
    level(m.solid, p.x, p.z, (mb) => {
      const wide = C.half + 0.5;
      const n = 9;
      const rows = [[-0.75, 0.02], [-0.35, 0.13], [0.35, 0.13], [0.75, 0.02]]; // prettier-ignore
      for (let i = 0; i < n; i++) {
        const [a, b] = [-wide + (2 * wide * i) / n, -wide + (2 * wide * (i + 1)) / n];
        for (let k = 0; k < 3; k++) {
          const [[t0, y0], [t1, y1]] = [rows[k], rows[k + 1]];
          mb.quad(Q(a, t0, y0), Q(b, t0, y0), Q(b, t1, y1), Q(a, t1, y1), i % 2 ? BLACK : YELLOW, null, UP);
        }
      }
      for (const e of [-1, 1])
        for (let u = -C.half + 0.9; u < C.half - 0.4; u += 1.5)
          mb.tri(Q(u - 0.45, e * 1.5, 0.05), Q(u + 0.45, e * 1.5, 0.05), Q(u, e * 3.4, 0.05), WHITE, null, UP);
    });
  }
  for (const C of T.cuts) for (const at of C.isles || []) isle(c, at);
  // a board on two posts beside the lane: [u, side, text, colours]
  for (const C of T.cuts)
    for (const [u, side, text, bg = "#0b5fa5", fg = "#ffffff"] of C.boards || []) {
      const p = T.at(C.s0 + u);
      const off = side * (C.half + 4.6);
      const [x, z] = [p.x + p.rx * off, p.z + p.rz * off];
      const m = piece(p);
      const Q = (a, y, t = 0) => [x + p.rx * a + p.tx * t, y, z + p.rz * a + p.tz * t];
      const back = [-p.tx, 0, -p.tz];
      const w = 2.5;
      level(m.built, x, z, (mb) => {
        for (const a of [-w + 0.3, w - 0.3]) face(mb, Q(a - 0.07, 0), Q(a + 0.07, 0), Q(a + 0.07, 3.6), Q(a - 0.07, 3.6), back, "plain", [0.5, 0.52, 0.54]); // prettier-ignore
        face(mb, Q(w, 1.7, 0.05), Q(-w, 1.7, 0.05), Q(-w, 3.6, 0.05), Q(w, 3.6, 0.05), [p.tx, 0, p.tz], "plain", [0.5, 0.52, 0.54]); // prettier-ignore
      });
      level(m.board, x, z, (mb) => boards.panel(mb, Q(-w, 1.7), Q(w, 1.7), Q(w, 3.6), Q(-w, 3.6), back, text, { bg, fg, weight: 900 })); // prettier-ignore
      T.solids.circle(x, z, 0.5);
      shade(m.dark, x, z, 3, 3, 1);
      c.mark(x, z, 4);
    }
}

/** The island of a small roundabout: a kerb in red and white, lawn, and a tree. */
function isle(c, at, r = 7) {
  const m = c.home(...at);
  level(m.solid, ...at, (mb) => {
    const turn = (k) => (k / 24) * Math.PI * 2;
    const P = (k, q, y) => [at[0] + Math.cos(turn(k)) * q, y, at[1] + Math.sin(turn(k)) * q];
    for (let k = 0; k < 24; k++) {
      const col = k % 2 ? [0.93, 0.92, 0.88] : [0.72, 0.12, 0.09];
      mb.quad(P(k, r, 0), P(k + 1, r, 0), P(k + 1, r, 0.2), P(k, r, 0.2), col, null, [Math.cos(turn(k + 0.5)), 0, Math.sin(turn(k + 0.5))]); // prettier-ignore
      mb.quad(P(k, r, 0.2), P(k + 1, r, 0.2), P(k + 1, r - 0.4, 0.22), P(k, r - 0.4, 0.22), col, null, UP);
      mb.quad(P(k, r - 0.4, 0.22), P(k + 1, r - 0.4, 0.22), P(k + 1, 2, 0.7), P(k, 2, 0.7), [0.27, 0.42, 0.14], null, UP); // prettier-ignore
      mb.tri(P(k, 2, 0.7), P(k + 1, 2, 0.7), [at[0], 0.8, at[1]], [0.31, 0.45, 0.16], null, UP);
    }
  });
  c.tree(m.leaf, "oak", ...at, 7, 1);
  c.T.solids.circle(...at, r - 0.6);
  c.mark(...at, r + 1);
}
