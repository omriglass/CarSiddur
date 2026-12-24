// What everybody from Haifa knows on and round Herzl street, made by hand after free photographs on Wikimedia Commons (none is shipped). Same workshop as world/sights.js:
// HADAR[kind](c, { at: [x, z], face: [x, z] a point it looks at }). u grows to the right of whoever looks at the front, t towards that person.
import { block, face, level } from "./land.js";
const UP = [0, 1, 0];
const KURKAR = [0.86, 0.76, 0.58];
const PALE = [0.93, 0.88, 0.76];
const DARK = [0.1, 0.11, 0.13];

function front([x, z], f) {
  const a = Math.atan2(f[0] - x, f[1] - z);
  const [s, k] = [Math.sin(a), Math.cos(a)];
  const P = (u, t) => [x + k * u + s * t, z - s * u + k * t];
  return { a, P, Q: (u, t, y) => [P(u, t)[0], y, P(u, t)[1]], n: (u, t, y = 0) => [k * u + s * t, y, -s * u + k * t] };
}
/** Points of an arch from its left foot over the top to the right one: half its width, up to spring straight, then round, or pointed. */
function arch(half, spring, rise, pointed = false, n = 10) {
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
function gate(mb, F, u, t, y, half, spring, rise, col, rim, pointed, thick = 0.35) {
  const n = F.n(0, 1);
  const L = arch(half, spring, rise, pointed);
  const X = ([a, b], o = 0) => F.Q(u + a, t + o, y + b);
  for (let i = 0; i + 1 < L.length; i++) mb.tri(X([0, spring * 0.5]), X(L[i]), X(L[i + 1]), col, null, n);
  if (!rim) return;
  const B = arch(half + thick, spring, rise + thick, pointed);
  for (let i = 0; i + 1 < L.length; i++) mb.quad(X(L[i], 0.06), X(L[i + 1], 0.06), X(B[i + 1], 0.06), X(B[i], 0.06), rim, null, n); // prettier-ignore
}

export const HADAR = {
  /** The entrance of the Carmelit at HaNevi'im: an arch of orange steel over the stairs. */
  carmelit(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const ORANGE = [0.86, 0.36, 0.05];
    const [H, SP, L] = [1.75, 2.5, 5.2];
    level(m.solid, ...at, (mb) => {
      const A = arch(H, SP, 1.5);
      for (const t of [0, -L / 3, (-2 * L) / 3, -L])
        for (let i = 0; i + 1 < A.length; i++) {
          const [p, q] = [A[i], A[i + 1]];
          const k = [0.9, 0.93];
          for (const e of [0.09, -0.09]) mb.quad(F.Q(p[0], t + e, p[1]), F.Q(q[0], t + e, q[1]), F.Q(q[0] * k[0], t + e, q[1] * k[1]), F.Q(p[0] * k[0], t + e, p[1] * k[1]), ORANGE, null, F.n(0, Math.sign(e))); // prettier-ignore
          mb.quad(F.Q(p[0], t + 0.09, p[1]), F.Q(q[0], t + 0.09, q[1]), F.Q(q[0], t - 0.09, q[1]), F.Q(p[0], t - 0.09, p[1]), ORANGE, null, F.n(p[0] + q[0], 0, 2)); // prettier-ignore
        }
      // its roof of milky glass
      for (let i = 2; i + 2 < A.length; i++) {
        const [p, q] = [A[i], A[i + 1]];
        mb.quad(F.Q(p[0], 0, p[1]), F.Q(q[0], 0, q[1]), F.Q(q[0], -L, q[1]), F.Q(p[0], -L, p[1]), [0.78, 0.82, 0.8], null, F.n(p[0] + q[0], 0, 2)); // prettier-ignore
      }
      // the stairs go down into the dark; walls with orange tiles
      for (const e of [-1, 1]) {
        for (let k = 0; k < 6; k++) for (let j = 0; j < 2; j++) mb.box(...F.Q(e * (H + 0.05), -0.45 - k * 0.86, 0.3 + j * 0.45), 0.2, 0.42, 0.2, (k + j) % 2 ? ORANGE : [0.93, 0.75, 0.4]); // prettier-ignore
        mb.quad(F.Q(e * H, 0, 0), F.Q(e * H, -L, 0), F.Q(e * H, -L, 0.95), F.Q(e * H, 0, 0.95), [0.6, 0.3, 0.1], null, F.n(e, 0)); // prettier-ignore
      }
      mb.quad(F.Q(-H, 0.02, 0.24), F.Q(H, 0.02, 0.24), F.Q(H, -L, 0.24), F.Q(-H, -L, 0.24), [0.02, 0.02, 0.02], null, UP);
      gate(mb, F, 0, -L + 0.05, 0.2, H * 0.88, SP - 0.2, 1.3, DARK);
      for (const [a, b] of [[-0.8, 0.2], [0.8, -0.2]]) mb.quad(F.Q(a - 0.06, 0.1, SP + 0.1), F.Q(a + 0.06, 0.1, SP + 0.1), F.Q(b + 0.06, 0.1, SP + 1.1), F.Q(b - 0.06, 0.1, SP + 1.1), ORANGE, null, F.n(0, 1)); // prettier-ignore
    });
    level(m.board, ...at, (mb) => {
      const on = (w, y0, y1, t, text, style) => c.boards.panel(mb, F.Q(-w, t, y0), F.Q(w, t, y0), F.Q(w, t, y1), F.Q(-w, t, y1), F.n(0, 1), text, style); // prettier-ignore
      on(H + 0.05, SP - 0.32, SP + 0.22, 0.12, "תחנת הנביאים", { bg: "#d8590e", fg: "#1b1b1f", weight: 900 });
      on(1.2, SP + 0.4, SP + 1.1, 0.14, "כרמלית", { bg: "#1c3f94", fg: "#ffb52e", weight: 900, round: true });
    });
    c.T.solids.line(...F.P(-H, 0.2), ...F.P(H, 0.2));
    for (const e of [-1, 1]) c.T.solids.line(...F.P(e * H, 0.2), ...F.P(e * H, -L));
    c.shade(m.dark, ...at, 4, 7, 2);
    c.mark(...at, 6);
  },

  /** The front of the great synagogue: three white arches over a stair, three pairs of tall windows. */
  synagogue(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "ashlar", col = PALE) => block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col);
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
      for (const u of [-5.25, -1.75, 1.75, 5.25]) mb.cyl(...F.Q(u, 0.35, 3), 0.18, 2.4, [0.95, 0.94, 0.9], "y", 0.18, 10);
      for (const e of [-1, 1]) for (const d of [7.4, 8.6]) gate(mb, F, e * d, 0.06, 2.4, 0.4, 1, 0.4, [0.12, 0.13, 0.15], [0.93, 0.9, 0.82], false, 0.12); // prettier-ignore
    });
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(-4, 0.1, 6.5), F.Q(4, 0.1, 6.5), F.Q(4, 0.1, 7.8), F.Q(-4, 0.1, 7.8), F.n(0, 1), "בית הכנסת הגדול", { bg: "#d9cba8", fg: "#5a4526", weight: 900 })); // prettier-ignore
  },

  /** The first house of the Technion (Alexander Baerwald, 1912), today the museum of science: a high gate with a dome behind it, two wings with teeth on their walls, palms and a cypress. */
  technion(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "ashlar", col = KURKAR) => block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col);
      box(0, -9, -5, 46, 19.5, 8);
      box(0, -7, -5, 9, 25.5, 9);
      for (const e of [-1, 1]) for (let u = 10.5; u < 45.5; u += 1.75) box(e * u, -1.2, 14.4, 0.5, 1.15, 0.35);
      for (const e of [-1, 1]) for (const y of [4.6, 9.8]) for (let u = 13; u < 45; u += 3.1) face(mb, F.Q(e * u - 0.95, -0.94, y), F.Q(e * u + 0.95, -0.94, y), F.Q(e * u + 0.95, -0.94, y + 3), F.Q(e * u - 0.95, -0.94, y + 3), F.n(0, 1), "glass", [0.55, 0.6, 0.66]); // prettier-ignore
      for (let k = 0; k < 7; k++) box(0, 5.2 - k * 0.6, -4, 3.6, 4.3 + k * 0.42, 1, "concrete", [0.85, 0.8, 0.7]);
    });
    level(m.solid, ...at, (mb) => {
      gate(mb, F, 0, 2.06, 0, 6, 9, 7.4, [0.66, 0.56, 0.4], [0.9, 0.82, 0.64], true, 0.5);
      for (const u of [-3.6, 0, 3.6]) {
        gate(mb, F, u, 2.1, 2.4, 1.15, 2.6, 1.7, [0.09, 0.09, 0.1], [0.92, 0.84, 0.66], true, 0.22);
        gate(mb, F, u, 2.1, 9, 0.85, 2.6, 0.7, [0.1, 0.14, 0.2], [0.92, 0.84, 0.66], true, 0.18);
      }
      for (const e of [-1, 1]) for (let u = 14; u < 45; u += 6.2) gate(mb, F, e * u, -0.92, -0.6, 1.9, 1.2, 1.7, [0.08, 0.07, 0.06], [0.92, 0.84, 0.66], true, 0.25); // prettier-ignore
      // the dome
      const [R, y0] = [6.4, 20.4];
      const D = (g, v) => F.Q(Math.cos(g) * R * Math.cos(v), -7 + Math.sin(g) * R * Math.cos(v), y0 + Math.sin(v) * R * 0.62);
      for (let i = 0; i < 20; i++)
        for (let j = 0; j < 5; j++) {
          const [a, b, v, w] = [(i / 20) * 6.2832, ((i + 1) / 20) * 6.2832, (j / 5) * 1.5708, ((j + 1) / 5) * 1.5708];
          const g = (a + b) / 2;
          mb.quad(D(a, v), D(b, v), D(b, w), D(a, w), i % 2 ? [0.8, 0.83, 0.84] : [0.72, 0.76, 0.78], null, F.n(Math.cos(g) * Math.cos(v), Math.sin(g) * Math.cos(v), Math.sin(v) + 0.2)); // prettier-ignore
        }
      for (const e of [-1, 1]) {
        mb.cyl(...F.Q(e * 7, 0, 24), 0.06, 8, [0.8, 0.8, 0.8], "y", 0.04, 5);
        mb.quad(F.Q(e * 7, 0, 26.2), F.Q(e * 7 + 2.6, 0, 26.2), F.Q(e * 7 + 2.6, 0, 27.9), F.Q(e * 7, 0, 27.9), [0.92, 0.94, 0.97], null, F.n(0, 1)); // prettier-ignore
      }
    });
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(-5.4, 2.12, 17.4), F.Q(5.4, 2.12, 17.4), F.Q(5.4, 2.12, 19), F.Q(-5.4, 2.12, 19), F.n(0, 1), "הטכניון ההיסטורי", { bg: "#cbb488", fg: "#4a371c", weight: 900 })); // prettier-ignore
    for (const [u, t, k, s] of [[-13, 9, "palm", 1.35], [14, 9, "palm", 1.3], [-30, 11, "palm", 1.2], [31, 12, "palm", 1.25], [10.5, 3, "cypress", 1.15], [-10.5, 4, "cypress", 0.8]]) c.grow(k, ...F.P(u, t), c.KIND[k] * s, 2); // prettier-ignore
    c.shade(m.dark, ...at, 26, 92, 20);
    for (let u = -46; u <= 46; u += 5) for (let t = -18; t < 6; t += 5) c.mark(...F.P(u, t), 3);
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
    const CLOTH = [[0.1, 0.35, 0.62], [0.93, 0.92, 0.88], [0.75, 0.12, 0.1], [0.1, 0.45, 0.28]];
    for (let t = 2, i = 0; t < l - 1; t += 3.7, i++) {
      const [x, z] = F.P(0, t);
      level(c.home(x, z).solid, x, z, (mb) => {
        const col = CLOTH[(i * 3 + 1) % 4];
        const Q = (u, y, o) => F.Q(u, t + o, y);
        mb.quad(Q(-1.7, 2.9, -1.75), Q(1.7, 2.35, -1.75), Q(1.7, 2.35, 1.75), Q(-1.7, 2.9, 1.75), col, null, [0, 1, 0]);
        mb.quad(Q(-1.7, 2.88, -1.75), Q(1.7, 2.33, -1.75), Q(1.7, 2.33, 1.75), Q(-1.7, 2.88, 1.75), col.map((v) => v * 0.5), null, [0, -1, 0]); // prettier-ignore
        for (const u of [-1.6, 1.6]) for (const o of [-1.65, 1.65]) mb.box(...Q(u, 1.2, o), 0.06, 2.4, 0.06, [0.3, 0.31, 0.32]);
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
