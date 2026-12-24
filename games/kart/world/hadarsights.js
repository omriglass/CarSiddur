// What everybody from Haifa knows on and round Herzl street, made by hand after free photographs on Wikimedia Commons (none is shipped). Same workshop as world/sights.js:
// HADAR[kind](c, { at: [x, z], face: [x, z] a point it looks at }). u grows to the right of whoever looks at the front, t towards that person.
import { block, face, level } from "./land.js";
const UP = [0, 1, 0];
const PALE = [0.93, 0.88, 0.76];
const DARK = [0.1, 0.11, 0.13];

export function front([x, z], f) {
  const a = Math.atan2(f[0] - x, f[1] - z);
  const [s, k] = [Math.sin(a), Math.cos(a)];
  const P = (u, t) => [x + k * u + s * t, z - s * u + k * t];
  return { a, P, Q: (u, t, y) => [P(u, t)[0], y, P(u, t)[1]], n: (u, t, y = 0) => [k * u + s * t, y, -s * u + k * t] };
}
/** Points of an arch from its left foot over the top to the right one: half its width, up to spring straight, then round, or pointed. */
export function arch(half, spring, rise, pointed = false, n = 10) {
  const L = [[-half, 0]];
  for (let i = 0; i <= n; i++) {
    const g = (i / n) * Math.PI;
    const u = -Math.cos(g) * half;
    const v = pointed ? Math.sqrt(Math.max(0, 1 - Math.abs(u / half) ** 1.7)) : Math.sin(g);
    L.push([u, spring + v * rise]);
  }
  L.push([half, 0]);
  return L;
}
/** An arch filled with one colour, and a rim round it. */
export function gate(mb, F, u, t, y, half, spring, rise, col, rim, pointed, thick = 0.35) {
  const n = F.n(0, 1);
  const L = arch(half, spring, rise, pointed);
  const X = ([a, b], o = 0) => F.Q(u + a, t + o, y + b);
  for (let i = 0; i + 1 < L.length; i++) mb.tri(X([0, spring * 0.5]), X(L[i]), X(L[i + 1]), col, null, n);
  if (!rim) return;
  const B = arch(half + thick, spring, rise + thick, pointed);
  for (let i = 0; i + 1 < L.length; i++) mb.quad(X(L[i], 0.06), X(L[i + 1], 0.06), X(B[i + 1], 0.06), X(B[i], 0.06), rim, null, n); // prettier-ignore
}

export const HADAR = {
  /** An entrance of the Carmelit, after the one at HaNevi'im: an arch of orange steel over the stairs, glass between its spokes, the name round its edge, a roof of milky glass, tiles in orange and cream. */
  carmelit(c, { at, face: f, name = "הנביאים" }) {
    const F0 = front(at, f);
    const Z = 1.5; // larger than life: one drives by
    const F = { ...F0, P: (u, t) => F0.P(u * Z, t * Z), Q: (u, t, y) => F0.Q(u * Z, t * Z, y * Z) };
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const [ORANGE, DEEP, CREAM] = [
      [0.9, 0.36, 0.04],
      [0.62, 0.22, 0.03],
      [0.95, 0.8, 0.5],
    ];
    const GLASS = night ? [2.3, 2.1, 1.7] : [0.72, 0.78, 0.78];
    const [H, SP, L] = [1.75, 2.5, 5.6];
    const n = F.n(0, 1);
    level(m.solid, ...at, (mb) => {
      const A = arch(H, SP, H, false, 18);
      const quad = (P, t, col, way = 1) => mb.quad(...P.map(([a, b]) => F.Q(a, t, b)), col, null, F.n(0, way));
      // the ribs, one behind the other
      for (const t of [0, -L / 3, (-2 * L) / 3, -L])
        for (let i = 0; i + 1 < A.length; i++) {
          const [p, q] = [A[i], A[i + 1]];
          const thin = t ? 0.93 : 0.8; // the first is a broad band, for the letters
          const inner = ([a, b]) => [a * thin, b > SP ? SP + (b - SP) * thin : b];
          for (const e of [0.1, -0.1]) quad([p, q, inner(q), inner(p)], t + e, ORANGE, Math.sign(e));
          mb.quad(F.Q(p[0], t + 0.1, p[1]), F.Q(q[0], t + 0.1, q[1]), F.Q(q[0], t - 0.1, q[1]), F.Q(p[0], t - 0.1, p[1]), DEEP, null, F.n(p[0] + q[0], 0, 2)); // prettier-ignore
        }
      // the fan: glass, spokes, a blue diamond in the middle
      for (let i = 1; i + 2 < A.length; i++) quad([[0, SP], A[i], A[i + 1], [0, SP]].map(([a, b]) => [a * 0.8, SP + (b - SP) * 0.8]), 0, GLASS); // prettier-ignore
      for (const g of [0.35, 0.95, 1.5708, 2.19, 2.79]) {
        const [a, b] = [Math.cos(g), Math.sin(g)];
        quad([[-b * 0.045, SP + a * 0.045], [b * 0.045, SP - a * 0.045], [a * 1.42 + b * 0.045, SP + b * 1.42 - a * 0.045], [a * 1.42 - b * 0.045, SP + b * 1.42 + a * 0.045]], 0.06, ORANGE); // prettier-ignore
      }
      const D = (r, t, col) => quad([[-r, SP + 0.72], [0, SP + 0.72 - r], [r, SP + 0.72], [0, SP + 0.72 + r]], t, col); // prettier-ignore
      D(0.42, 0.1, [0.95, 0.95, 0.93]);
      D(0.37, 0.12, [0.04, 0.16, 0.5]);
      quad(
        [
          [-0.2, SP + 0.8],
          [0.2, SP + 0.8],
          [0.2, SP + 0.9],
          [-0.2, SP + 0.9],
        ],
        0.14,
        ORANGE,
      );
      quad(
        [
          [-0.2, SP + 0.54],
          [0.2, SP + 0.54],
          [0.2, SP + 0.64],
          [-0.2, SP + 0.64],
        ],
        0.14,
        ORANGE,
      );
      quad(
        [
          [-0.2, SP + 0.62],
          [-0.06, SP + 0.62],
          [0.2, SP + 0.82],
          [0.06, SP + 0.82],
        ],
        0.14,
        ORANGE,
      );
      // posts, a beam over the way in
      for (const e of [-1, 1])
        for (const t of [0, -L]) mb.box(...F.Q(e * H * 0.92, t, 0), 0.13 * Z, SP * Z, 0.13 * Z, ORANGE);
      quad(
        [
          [-H, SP - 0.62],
          [H, SP - 0.62],
          [H, SP - 0.02],
          [-H, SP - 0.02],
        ],
        0.12,
        ORANGE,
      );
      // milky glass over it and at its sides, with a line of steel along it
      for (let i = 1; i + 2 < A.length; i++) {
        const [p, q] = [A[i], A[i + 1]];
        mb.quad(F.Q(p[0], 0, p[1]), F.Q(q[0], 0, q[1]), F.Q(q[0], -L, q[1]), F.Q(p[0], -L, p[1]), GLASS, null, F.n(p[0] + q[0], 0, 2)); // prettier-ignore
      }
      for (const e of [-1, 1]) {
        mb.quad(F.Q(e * H, 0, 1), F.Q(e * H, -L, 1), F.Q(e * H, -L, SP), F.Q(e * H, 0, SP), GLASS.map((v) => v * 0.85), null, F.n(e, 0)); // prettier-ignore
        for (let k = 0; k < 7; k++)
          for (let j = 0; j < 2; j++) {
            const [t0, t1, y0, y1] = [-k * 0.8 - 0.02, -(k + 1) * 0.8 + 0.02, j * 0.5, j * 0.5 + 0.47];
            for (const o of [0.12, -0.04]) mb.quad(F.Q(e * (H + o), t0, y0), F.Q(e * (H + o), t1, y0), F.Q(e * (H + o), t1, y1), F.Q(e * (H + o), t0, y1), (k + j) % 2 ? ORANGE : CREAM, null, F.n(o > 0 ? e : -e, 0)); // prettier-ignore
          }
        mb.quad(F.Q(e * (H + 0.14), 0, 1), F.Q(e * (H + 0.14), -L, 1), F.Q(e * (H - 0.06), -L, 1), F.Q(e * (H - 0.06), 0, 1), CREAM, null, UP); // prettier-ignore
        for (const t of [-1.2, -2.8, -4.4])
          mb.box(...F.Q(e * (H + 0.03), t, 1), 0.05 * Z, (SP - 1) * Z, 0.06 * Z, ORANGE);
      }
      // the stairs go down into the light of the station
      const deep = night ? [2.2, 1.8, 1.1] : [0.55, 0.45, 0.3];
      mb.quad(
        F.Q(-H, 0.02, 0.05),
        F.Q(H, 0.02, 0.05),
        F.Q(H, -L, 0.05),
        F.Q(-H, -L, 0.05),
        [0.03, 0.03, 0.03],
        null,
        UP,
      );
      for (let k = 0; k < 6; k++) quad([[-H * 0.85, 0.06], [H * 0.85, 0.06], [H * 0.85, 0.12 + 0.05 * k], [-H * 0.85, 0.12 + 0.05 * k]], -0.5 - k * 0.5, k % 2 ? [0.2, 0.18, 0.16] : [0.45, 0.41, 0.35]); // prettier-ignore
      gate(mb, F0, 0, (-L + 0.15) * Z, 0.2, H * 0.9 * Z, (SP - 0.1) * Z, 1.4 * Z, deep);
      // the map on its post, a red bin
      mb.box(...F.Q(H + 0.75, 0.1, 0), 0.05 * Z, 2.5 * Z, 0.05 * Z, [0.3, 0.32, 0.34]);
      mb.cyl(...F.Q(-H - 0.62, 0.35, 0.5), 0.26 * Z, 1 * Z, [0.75, 0.06, 0.05], "y", 0.26 * Z, 12);
    });
    level(m.board, ...at, (mb) => {
      const on = (u0, u1, y0, y1, t, text, style) => c.boards.panel(mb, F.Q(u0, t, y0), F.Q(u1, t, y0), F.Q(u1, t, y1), F.Q(u0, t, y1), n, text, style); // prettier-ignore
      on(-H * 0.95, H * 0.95, SP - 0.6, SP - 0.04, 0.14, `תחנת ${name}`, { bg: "#e06a10", fg: "#16181c", weight: 900 });
      on(H + 0.36, H + 1.14, 1.15, 2.45, 0.2, "כרמלית|פריז · עירייה|הנביאים · מסדה|בני ציון · כרמל", { bg: "#0f6fae", fg: "#ffffff", weight: 800 }); // prettier-ignore
      // the name round the arch: Hebrew down its right half, Latin up its left one
      const ink = { bg: "#e25c0a", fg: "#122a66", weight: 900, square: true };
      const letter = (l, g) => {
        const [a, b] = [Math.cos(g), Math.sin(g)];
        const R = H * 0.9;
        const s = 0.155;
        const P = (x, y) => F.Q(a * R + b * x + a * y, 0.13, SP + b * R - a * x + b * y);
        c.boards.panel(mb, P(-s, -s), P(s, -s), P(s, s), P(-s, s), n, l, ink);
      };
      [..."כרמלית"].forEach((l, i) => letter(l, 0.36 + i * 0.205));
      [..."carmelit"].forEach((l, i) => letter(l, Math.PI - 0.24 - i * 0.168));
    });
    c.T.solids.line(...F.P(-H, 0.2), ...F.P(H, 0.2));
    for (const e of [-1, 1]) c.T.solids.line(...F.P(e * H, 0.2), ...F.P(e * H, -L));
    if (night) {
      const [x, z] = F.P(0, 1.6);
      c.lamps.push({ x, y: c.R.groundAt(x, z) + 3.4, z, r: 14, c: [2.6, 1.5, 0.6], size: 0.5, pull: 25 });
    }
    c.shade(m.dark, ...at, 5, 9, 2.4);
    for (let t = -9; t < 14; t += 4) c.mark(...F0.P(0, t), 5);
  },

  /** The front of the great synagogue: three white arches over a stair, three pairs of tall windows. */
  synagogue(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "ashlar", col = PALE) =>
        block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col);
      box(0, -1.45, -1.5, 11, 15.5, 1.4);
      for (const e of [-1, 1]) box(e * 12.6, -0.65, -1.5, 2.6, 16.2, 2.4);
      // the stone in its true size over the fronts of these boxes
      const stones = (u0, u1, t, y1, w = 4.4, n = F.n(0, 1)) => { for (let u = u0; u < u1 - 0.1; u += w) for (let y = -0.5; y < y1 - 0.1; y += 2.9) face(mb, F.Q(u, t, y), F.Q(Math.min(u1, u + w), t, y), F.Q(Math.min(u1, u + w), t, Math.min(y1, y + 2.9)), F.Q(u, t, Math.min(y1, y + 2.9)), n, "ashlar", PALE); }; // prettier-ignore
      stones(-10, 10, 0, 13.98);
      for (const e of [-1, 1]) stones(e * 12.6 - 2.6, e * 12.6 + 2.6, 1.8, 14.7, 5.2);
      for (let k = 0; k < 5; k++) box(0, 1.9 - k * 0.38, -1, 6.4 - k * 0.12, 1.2 + k * 0.2, 2 - k * 0.38, "concrete", [0.88, 0.85, 0.78]); // prettier-ignore
    });
    level(m.solid, ...at, (mb) => {
      for (const u of [-3.5, 0, 3.5]) {
        gate(mb, F, u, 0.05, 1.8, 1.45, 2.3, 1.45, [0.2, 0.16, 0.11], [0.95, 0.94, 0.9]);
        for (const e of [-0.75, 0.75]) mb.quad(F.Q(u + e - 0.66, 0.09, 1.8), F.Q(u + e + 0.66, 0.09, 1.8), F.Q(u + e + 0.66, 0.09, 4), F.Q(u + e - 0.66, 0.09, 4), [0.42, 0.38, 0.26], null, F.n(0, 1)); // prettier-ignore
        for (const e of [-0.5, 0.5]) mb.quad(F.Q(u + e - 0.38, 0.05, 8.6), F.Q(u + e + 0.38, 0.05, 8.6), F.Q(u + e + 0.38, 0.05, 11.6), F.Q(u + e - 0.38, 0.05, 11.6), [0.16, 0.26, 0.4], null, F.n(0, 1)); // prettier-ignore
      }
      for (const u of [-5.25, -1.75, 1.75, 5.25])
        mb.cyl(...F.Q(u, 0.35, 3), 0.18, 2.4, [0.95, 0.94, 0.9], "y", 0.18, 10);
      for (const e of [-1, 1]) for (const d of [7.4, 8.6]) gate(mb, F, e * d, 0.06, 2.4, 0.4, 1, 0.4, [0.12, 0.13, 0.15], [0.93, 0.9, 0.82], false, 0.12); // prettier-ignore
    });
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(-4, 0.1, 6.5), F.Q(4, 0.1, 6.5), F.Q(4, 0.1, 7.8), F.Q(-4, 0.1, 7.8), F.n(0, 1), "בית הכנסת הגדול", { bg: "#d9cba8", fg: "#5a4526", weight: 900 })); // prettier-ignore
  },

  /** A paved square: poly = its corners, palms = where they stand. */
  plaza(c, { poly, palms = [] }) {
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    const flat = [0, ...poly.flat()];
    const S = 3;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += S)
      for (let z = Math.min(...zs); z < Math.max(...zs); z += S) {
        if (!c.inside(x + S / 2, z + S / 2, flat)) continue;
        const y = c.R.groundAt(x, z);
        const P = [[x, z], [x + S, z], [x + S, z + S], [x, z + S]].map(([a, b]) => [a, c.R.groundAt(a, b) - y + 0.16, b]); // prettier-ignore
        level(c.home(x, z).flat, x, z, (mb) => face(mb, ...P, UP, "paving", [0.82, 0.77, 0.7]));
      }
    for (const [x, z] of palms) {
      const m = c.home(x, z);
      const S2 = c.KIND.palm * 1.15;
      c.tree(m.leaf, "palm", x, z, S2, 1);
      c.shade(m.dark, x, z, S2 * 0.2, S2 * 0.4, S2 * 0.18);
      level(m.close, x, z, (mb) => block(mb, x, 0.1, z, 1.1, 0.45, 1.1, 0.4, "concrete", [0.8, 0.76, 0.68]));
      c.T.solids.circle(x, z, 1.1);
    }
  },

  /** Stalls of the Talpiot market: roofs of tin and cloth over tables of fruit, along a line. */
  stalls(c, { at, to }) {
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]);
    const F = front(at, to);
    const FRUIT = [[0.9, 0.42, 0.05], [0.78, 0.09, 0.07], [0.27, 0.52, 0.12], [0.93, 0.8, 0.16], [0.42, 0.12, 0.3], [0.62, 0.72, 0.22]]; // prettier-ignore
    const CLOTH = [
      [0.1, 0.35, 0.62],
      [0.93, 0.92, 0.88],
      [0.75, 0.12, 0.1],
      [0.1, 0.45, 0.28],
    ];
    for (let t = 2, i = 0; t < l - 1; t += 3.7, i++) {
      const [x, z] = F.P(0, t);
      level(c.home(x, z).solid, x, z, (mb) => {
        const col = CLOTH[(i * 3 + 1) % 4];
        const Q = (u, y, o) => F.Q(u, t + o, y);
        mb.quad(Q(-1.7, 2.9, -1.75), Q(1.7, 2.35, -1.75), Q(1.7, 2.35, 1.75), Q(-1.7, 2.9, 1.75), col, null, [0, 1, 0]);
        mb.quad(Q(-1.7, 2.88, -1.75), Q(1.7, 2.33, -1.75), Q(1.7, 2.33, 1.75), Q(-1.7, 2.88, 1.75), col.map((v) => v * 0.5), null, [0, -1, 0]); // prettier-ignore
        for (const u of [-1.6, 1.6])
          for (const o of [-1.65, 1.65]) mb.box(...Q(u, 1.2, o), 0.06, 2.4, 0.06, [0.3, 0.31, 0.32]);
        for (let k = 0; k < 8; k++) {
          const [u, o] = [-0.55 + (k >> 2) * 1.1, -1.25 + (k % 4) * 0.83];
          mb.box(...Q(u, 0.45, o), 0.8, 0.8, 0.74, [0.5, 0.38, 0.22]);
          mb.box(...Q(u, 1.02, o), 0.74, 0.42, 0.68, FRUIT[(i * 5 + k * 3) % 6]);
        }
      });
      c.mark(x, z, 3);
    }
  },
};
