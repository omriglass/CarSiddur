// What tells people from here where they are on the way to Gan Shmuel. Made by hand after free photographs of the real ones (Wikimedia Commons; no picture is shipped).
// SIGHT[kind](c, k): c = the workshop of land.js, k = { at: [x, z], face: [x, z] a point it looks at, … }.
import { block, face, level } from "./land.js";
import { lean, walk } from "./centres.js";
const UP = [0, 1, 0];
const CONCRETE = [0.72, 0.69, 0.62];
const WHITE = [0.95, 0.95, 0.93];
const STEEL = [0.72, 0.75, 0.77];
const DARK = [0.13, 0.15, 0.17];
const tint = (c, k) => c.map((v) => v * k);

/** Places from the middle of a thing: u to its right as one looks out of it, t forwards. */
function frame([x, z], f) {
  const a = Math.atan2(f[0] - x, f[1] - z);
  const [s, k] = [Math.sin(a), Math.cos(a)];
  const P = (u, t) => [x + k * u + s * t, z - s * u + k * t];
  return { a, P, Q: (u, t, y) => [P(u, t)[0], y, P(u, t)[1]], n: (u, t, y = 0) => [k * u + s * t, y, -s * u + k * t] };
}
const area = (c, F, w, d, more = 3) => {
  for (let u = -w; u <= w; u += 4) for (let t = -d; t <= d; t += 4) c.mark(...F.P(u, t), more);
};

export const SIGHT = {
  /** The silos of the feed mill of Granot: ten tubes of concrete under a gallery with the name on it, and the mill beside them. */
  ambar(c, { at, face: f }) {
    const { home, shade, boards, rnd } = c;
    const F = frame(at, f);
    const m = home(...at);
    const [R, TALL, N] = [4.3, 34, 5];
    const step = R * 1.93;
    level(m.solid, ...at, (mb) => {
      for (let i = 0; i < N; i++)
        for (const e of [-1, 1]) {
          const [x, z] = F.P((i - (N - 1) / 2) * step, (e * step) / 2);
          for (let k = 0; k < 4; k++) mb.cyl(x, (TALL / 4) * (k + 0.5), z, R, TALL / 4, tint(CONCRETE, 0.95 + rnd(i * 3 + e, k) * 0.09), "y", R, 18); // prettier-ignore
        }
    });
    const long = (N * step) / 2;
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "concrete", col = [1, 0.97, 0.9]) => block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col); // prettier-ignore
      box(0, 0, TALL, long + 0.6, 3.4, step + 0.4, "blank", [0.86, 0.85, 0.8]);
      box(0, 0, TALL + 3.4, long + 0.2, 0.5, step - 1, "tin", STEEL);
      box(-long + 5, 0, TALL + 3.8, 4, 4.2, 4.6, "blank", [0.8, 0.79, 0.74]);
      box(long - 4, 0, TALL + 3.8, 3, 2.6, 3.6, "blank", [0.8, 0.79, 0.74]);
      // the mill: a high house with bands of windows, a lower one, pipes and a stair outside
      const u0 = long + 12;
      box(u0, 0, 0, 9, 29, 8.5, "blank", [0.8, 0.77, 0.7]);
      box(u0 + 2, -1, 29, 6, 4, 6, "blank", [0.76, 0.74, 0.68]);
      for (let y = 5; y < 28; y += 4.4)
        for (const e of [-1, 1]) {
          const p = F.Q(u0, e * 8.56, y);
          block(mb, ...p, 7.6, 1.5, 0.05, F.a, "plain", DARK);
        }
      box(u0 + 17, 1, 0, 8, 17, 7, "tin", [0.86, 0.87, 0.86]);
      box(u0 + 4, 14, 0, 14, 7, 6, "tin", WHITE);
      box(-long - 13, 4, 0, 9, 6.5, 10, "tin", WHITE);
      for (let y = 1; y < 30; y += 2.1) box(-long - 0.6, 3 + (Math.round(y / 2.1) % 2) * 2.4, y, 0.5, 0.12, 1.5, "plain", [0.4, 0.42, 0.44]); // prettier-ignore
      for (const t of [2, 6.6]) box(-long - 0.9, t, 0, 0.06, 31, 0.06, "plain", [0.4, 0.42, 0.44]);
    });
    level(m.solid, ...at, (mb) => {
      // the belt that carries the grain up, and tanks at the foot
      for (let k = 0; k < 9; k++) {
        const [x, z] = F.P(long + 4 + k * 3.4, 12 - k * 0.3);
        mb.box(x, 30 - k * 2.9, z, 2.1, 0.5, 0.9, STEEL);
      }
      for (let k = 0; k < 4; k++) {
        const [x, z] = F.P(-long - 26 + k * 6.5, 15);
        mb.cyl(x, 5, z, 2.7, 10, STEEL, "y", 2.7, 14).cyl(x, 10.8, z, 2.7, 1.6, tint(STEEL, 0.88), "y", 0.4, 14);
      }
    });
    level(m.board, ...at, (mb) => {
      const name = (u, t, w, nu, nt) => {
        const [a, b] = [F.P(u, t), F.n(nu, nt)];
        const X = (s, y) => [a[0] - b[2] * s, y, a[1] + b[0] * s];
        boards.panel(mb, X(-w, TALL + 0.35), X(w, TALL + 0.35), X(w, TALL + 3.05), X(-w, TALL + 3.05), b, "אמבר", { bg: "#dad7cc", fg: "#173e8f", weight: 900 }); // prettier-ignore
      };
      for (const e of [-1, 1]) name(0, e * (step + 0.5), 4.6, 0, e);
      for (const e of [-1, 1]) name(e * (long + 0.7), 0, 4.2, e, 0);
    });
    shade(m.dark, ...at, 60, 34, 14);
    area(c, F, long + 34, 20);
  },

  /** The juice factory: a long hall, below rough concrete with reliefs, above white sheet metal with a band of trees, squares and people in green, yellow and turquoise; cypresses and
   *  a hedge before it, tanks of steel behind. k.to = the other end of its front. */
  juice(c, { at, to, deep = 42 }) {
    const { home, rnd, boards, tree, KIND, shade, M } = c;
    const mid = [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2];
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]) / 2;
    const n0 = [-(to[1] - at[1]) / (2 * l), (to[0] - at[0]) / (2 * l)];
    const look = c.T.locate(...mid).p; // it looks at the road
    const e0 = (look.x - mid[0]) * n0[0] + (look.z - mid[1]) * n0[1] > 0 ? 1 : -1;
    const F = frame(mid, [mid[0] + n0[0] * e0, mid[1] + n0[1] * e0]);
    const HUE = [[0.13, 0.5, 0.28], [0.93, 0.74, 0.12], [0.1, 0.45, 0.5], [0.33, 0.62, 0.24], [0.5, 0.37, 0.2]]; // prettier-ignore
    const [LOW, TOP] = [3.6, 10.4];
    const parts = Math.max(3, Math.round((2 * l) / 14));
    for (let k = 0; k < parts; k++) {
      const [u0, u1] = [-l + (2 * l * k) / parts, -l + (2 * l * (k + 1)) / parts];
      const p = F.P((u0 + u1) / 2, 0);
      const m = home(...p);
      const n = F.n(0, 1);
      level(m.built, ...p, (mb) => {
        const wall = (a, b, y0, y1, o, skin, col) => face(mb, F.Q(a, o, y0), F.Q(b, o, y0), F.Q(b, o, y1), F.Q(a, o, y1), n, skin, col); // prettier-ignore
        wall(u0, u1, -1, LOW, 0, "concrete", [0.92, 0.9, 0.84]);
        wall(u0, u1, LOW, TOP, 0.25, "tin", WHITE);
        face(mb, F.Q(u0, 0, LOW), F.Q(u1, 0, LOW), F.Q(u1, 0.25, LOW), F.Q(u0, 0.25, LOW), [0, -1, 0], "plain", DARK);
        block(mb, ...F.Q(u0, 0.06, 0), 0.25, LOW, 0.12, F.a, "concrete", [0.7, 0.68, 0.62]);
        // reliefs in the concrete: round and square shapes in faded colours
        for (let i = 0; i < 9; i++) {
          const [u, y, s] = [u0 + 1 + ((u1 - u0 - 2) * (i + rnd(k, i) * 0.6)) / 9, 0.9 + rnd(i, k + 3) * 1.9, 0.3 + rnd(k + 5, i) * 0.45]; // prettier-ignore
          const col = HUE[Math.floor(rnd(i, k + 9) * 5)].map((v) => v * 0.55 + 0.32);
          face(mb, F.Q(u - s, 0.05, y), F.Q(u, 0.05, y - s), F.Q(u + s, 0.05, y), F.Q(u, 0.05, y + s), n, "plain", col);
        }
        // the band on the sheet metal
        const X = (a, b, y0, y1, col) => wall(a, b, y0, y1, 0.3, "plain", col);
        for (let u = u0 + 0.3, i = 0; u < u1 - 1.2; u += 1.5, i++) {
          const kind = Math.floor(rnd(k * 13 + i, 5) * 4);
          const [a, b] = [HUE[Math.floor(rnd(i, k) * 5)], HUE[Math.floor(rnd(i + 4, k) * 5)]];
          if (kind === 0) for (let r = 0; r < 4; r++) X(u + (r % 2) * 0.5, u + 0.6 + (r % 2) * 0.5, 6.9 + r * 0.62, 7.4 + r * 0.62, r % 2 ? a : b); // prettier-ignore
          else if (kind === 1) {
            // a tree: a trunk and a round crown in stripes
            X(u + 0.5, u + 0.66, 6.8, 7.7, HUE[4]);
            for (let r = 0; r < 5; r++) {
              const w = [0.32, 0.55, 0.62, 0.55, 0.32][r];
              X(u + 0.58 - w, u + 0.58 + w, 7.6 + r * 0.36, 7.86 + r * 0.36, r % 2 ? a : b);
            }
          } else if (kind === 2) {
            for (let r = 0; r < 3; r++) X(u + r * 0.4, u + 0.28 + r * 0.4, 6.9 + r * 0.5, 9.3 - r * 0.3, r % 2 ? a : b);
          } else face(mb, F.Q(u, 0.3, 8.1), F.Q(u + 0.6, 0.3, 6.9), F.Q(u + 1.2, 0.3, 8.1), F.Q(u + 0.6, 0.3, 9.3), n, "plain", a); // prettier-ignore
        }
        // the hall behind it
        face(mb, F.Q(u0, 0.4, TOP), F.Q(u1, 0.4, TOP), F.Q(u1, -deep / 2, TOP + 2.4), F.Q(u0, -deep / 2, TOP + 2.4), F.n(0, 0.2, 1), "tin", [0.86, 0.87, 0.88]); // prettier-ignore
        face(mb, F.Q(u0, -deep, TOP), F.Q(u1, -deep, TOP), F.Q(u1, -deep / 2, TOP + 2.4), F.Q(u0, -deep / 2, TOP + 2.4), F.n(0, -0.2, 1), "tin", [0.86, 0.87, 0.88]); // prettier-ignore
        for (const [e, u] of [[-1, k === 0 ? u0 : null], [1, k === parts - 1 ? u1 : null]]) if (u !== null) face(mb, F.Q(u, 0.25, -1), F.Q(u, -deep, -1), F.Q(u, -deep, TOP), F.Q(u, 0.25, TOP), F.n(e, 0), "tin", WHITE); // prettier-ignore
        face(mb, F.Q(u0, -deep, -1), F.Q(u1, -deep, -1), F.Q(u1, -deep, TOP), F.Q(u0, -deep, TOP), F.n(0, -1), "tin", WHITE); // prettier-ignore
      });
      // the hedge and what grows before the wall
      for (let u = u0 + 1; u < u1; u += 2.3) {
        const [x, z] = F.P(u, 1.7);
        tree(m.leaf, "bush", x, z, KIND.bush * (0.55 + rnd(u, 1) * 0.15), 0.8);
      }
      const [x, z] = F.P(u0 + 5, 2.6);
      tree(m.leaf, "cypress", x, z, 11 + rnd(k, 8) * 2.5, 0.95);
      shade(m.dark, x, z, 8, 2.4, 1.2);
      const [o, q] = F.P(u0 + 10.5, 3.2);
      tree(m.leaf, "oak", o, q, 4.6, 0.9);
      shade(m.dark, ...p, 14, 16, 3);
      if (k === parts - 1 || k === 0)
        level(m.board, ...p, (mb) => boards.panel(mb, F.Q((u0 + u1) / 2 - 6, 0.42, 4.2), F.Q((u0 + u1) / 2 + 6, 0.42, 4.2), F.Q((u0 + u1) / 2 + 6, 0.42, 6.6), F.Q((u0 + u1) / 2 - 6, 0.42, 6.6), n, "גן שמואל|מיצים", "juice")); // prettier-ignore
    }
    const m = home(...mid);
    level(m.solid, ...mid, (mb) => {
      for (let i = 0; i < 7; i++) {
        const [x, z] = F.P(-l + 8 + i * 8.5, -deep - 8);
        mb.cyl(x, 7.5, z, 3.3, 15, STEEL, "y", 3.3, 18).cyl(x, 15.8, z, 3.3, 1.8, tint(STEEL, 0.9), "y", 0.4, 18);
      }
      const [x, z] = F.P(l - 12, -deep - 6);
      mb.cyl(x, 13, z, 1.1, 26, [0.8, 0.8, 0.78], "y", 0.8, 12).cyl(x, 23.5, z, 1, 1.6, [0.78, 0.2, 0.14], "y", 0.95, 12); // prettier-ignore
    });
    for (let u = -l - 2; u <= l + 2; u += 4) for (let t = -deep - 12; t <= 4; t += 4) c.mark(...F.P(u, t), 3);
    void M;
  },

  /** The tall board of a shopping centre with the names of its shops one over the other. */
  pylon(c, { at, face: f, names, tall = 16 }) {
    const { home, shade, boards } = c;
    const F = frame(at, f);
    const m = home(...at);
    const LOOK = [{ bg: "#0a62b4", fg: "#fff" }, { bg: "#d8232a", fg: "#fff" }, { bg: "#2a1512", fg: "#ffb23e" }, { bg: "#f6f4ee", fg: "#15181c" }, { bg: "#ffd400", fg: "#15407e" }, { bg: "#15181c", fg: "#fff" }]; // prettier-ignore
    const [W, H] = [2.4, 1.8];
    // four sides, so that it can be read from both roads
    level(m.built, ...at, (mb) => {
      block(mb, ...F.Q(0, 0, 0), W + 0.12, tall, W + 0.12, F.a, "plain", [0.32, 0.34, 0.37]);
      block(mb, ...F.Q(0, 0, tall), W + 0.4, 0.3, W + 0.4, F.a, "plain", [0.85, 0.86, 0.86]);
    });
    level(m.board, ...at, (mb) =>
      names.forEach((t, i) => {
        const y = tall - 0.2 - H * (i + 1);
        const O = W + 0.18;
        for (const [nu, nt] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ]) {
          const X = (k, h) => F.Q(nu * O + nt * W * k, nt * O - nu * W * k, h);
          const [text, bg, fg] = [t].flat();
          boards.panel(mb, X(-1, y), X(1, y), X(1, y + H - 0.08), X(-1, y + H - 0.08), F.n(nu, nt), text, bg ? { bg, fg, weight: 900 } : LOOK[i % 6]); // prettier-ignore
        }
      }),
    );
    shade(m.dark, ...at, 14, 4, 1.5);
    c.mark(...at, 3);
    c.T.solids.circle(...at, 2);
  },

  /** The station of Alon at Karkur junction: a white canopy with green letters and a yellow sweep; before it the long grey house of the Alonit, whose back one sees from the junction,
   *  with the name on its roof and the black box of the pizza place at its end; beside that a hall of blue glass. at = the middle of the canopy, which looks away from the house;
   *  tall = where the board with the prices stands. */
  alonit(c, { at, face: f, tall }) {
    const { home, shade, boards, pave } = c;
    const F = frame(at, f);
    const m = home(...at);
    const GREEN = [0.0, 0.5, 0.27];
    const GOLD = [1.0, 0.78, 0.02];
    const GREYS = [0.63, 0.65, 0.69];
    pave([F.P(-13, -32), F.P(32, -32), F.P(32, 11), F.P(-13, 11)], 0.05);
    const [w, d, y] = [11.5, 6.5, 5.3];
    // a board of the company, a = its left end as one reads it: white with green letters, a yellow sweep, green to its end
    const band = (Q, a, b, y0, y1, n) => {
      const X = (t) => a + (b - a) * t;
      level(m.built, ...at, (mb) => {
        face(mb, Q(X(0), y0), Q(X(0.62), y0), Q(X(0.56), y1), Q(X(0), y1), n, "plain", [1.02, 1.02, 1]);
        face(mb, Q(X(0.62), y0), Q(X(0.72), y0), Q(X(0.8), y1), Q(X(0.56), y1), n, "plain", GOLD);
        face(mb, Q(X(0.72), y0), Q(X(1), y0), Q(X(1), y1), Q(X(0.8), y1), n, "plain", GREEN);
      });
      const O = (t, h) => Q(X(t), h).map((v, i) => v + n[i] * 0.06);
      level(m.board, ...at, (mb) => boards.panel(mb, O(0.06, y0 + 0.08), O(0.5, y0 + 0.08), O(0.5, y1 - 0.08), O(0.06, y1 - 0.08), n, "דור אלון", { bg: "#ffffff", fg: "#009a55", weight: 900 })); // prettier-ignore
    };
    // the house: from u0 to u1, its front under the canopy (t = -10), its back (t = -23.5) to the junction
    const [u0, u1, back, front, high] = [-9.5, 16.5, -23.5, -10.5, 4.3];
    level(m.built, ...at, (mb) => {
      const box = (u, t, h, a, b, e, skin, col) => block(mb, ...F.Q(u, t, h), a, b, e, F.a, skin, col);
      box(0, 0, y, w, 0.12, d, "plain", [1, 1, 0.98]);
      box(0, 0, y + 1.5, w, 0.05, d, "plain", [0.8, 0.8, 0.8]);
      for (const e of [-1, 1]) {
        for (const u of [-5.5, 5.5]) {
          box(u, e * 3, 0, 0.24, y, 0.24, "plain", WHITE);
          for (const q of [-2.2, 2.2]) box(u + q, e * 4.6, y - 0.06, 0.6, 0.05, 0.35, "plain", [2.3, 2.2, 1.9]);
        }
        // islands with pumps: white below, green above, a dark face with numbers
        box(0, e * 3, 0, 7.6, 0.17, 0.75, "concrete", WHITE);
        for (const u of [-3, 0, 3]) {
          box(u, e * 3, 0.17, 0.52, 1.25, 0.36, "plain", WHITE);
          box(u, e * 3, 1.42, 0.55, 0.62, 0.4, "plain", GREEN);
          box(u, e * 3, 1.0, 0.38, 0.32, 0.38, "plain", DARK);
        }
      }
      const mid = (u0 + u1) / 2;
      const [cut, half] = [(back + front) / 2, (front - back) / 2];
      box(mid, cut, -0.6, (u1 - u0) / 2, high + 0.6, half, "blank", GREYS);
      box(mid, cut, high, (u1 - u0) / 2 + 0.15, 0.16, half + 0.15, "plain", [0.5, 0.52, 0.55]);
      const put = (e, a, b, h0, h1, o, skin, col) => face(mb, F.Q(a, e > 0 ? front + o : back - o, h0), F.Q(b, e > 0 ? front + o : back - o, h0), F.Q(b, e > 0 ? front + o : back - o, h1), F.Q(a, e > 0 ? front + o : back - o, h1), F.n(0, e), skin, col); // prettier-ignore
      for (const e of [-1, 1]) for (const h of [1.5, 2.9]) put(e, u0, u1, h, h + 0.05, 0.03, "plain", [0.42, 0.44, 0.47]); // prettier-ignore
      // under the canopy: the shop
      put(1, -8.5, -3, 0.2, 2.9, 0.07, "shopA", [1.2, 1.15, 1.05]);
      put(1, -2.6, 2.6, 0.05, 2.8, 0.07, "shopB", [1.2, 1.18, 1.1]);
      put(1, 3, 8.5, 0.2, 2.9, 0.07, "shopC", [1.2, 1.15, 1.05]);
      // at the back: doors, posters, a ladder, machines, a shutter at the end
      for (const u of [-1, 3.2]) put(-1, u, u + 1.6, 0, 2.3, 0.05, "plain", [0.3, 0.38, 0.38]);
      put(-1, 5.6, 9, 0.1, 2.6, 0.06, "shopA", [1.05, 0.9, 0.75]);
      put(-1, 4.9, 5.5, 0.9, 2, 0.07, "plain", [0.75, 0.08, 0.1]);
      box(u0 - 0.05, cut + 2, 0, 0.06, 3, 2.6, "tin", [0.75, 0.76, 0.78]);
      box(-3.5, cut, high, 1.9, 1.5, 1.2, "tin", [0.3, 0.42, 0.36]);
      box(-6.5, cut + 2, high, 1.2, 1, 1, "tin", STEEL);
      for (const e of [-0.35, 0.35]) box(-6 + e, back - 0.25, 0.2, 0.04, high + 1.2, 0.04, "plain", STEEL);
      for (let h = 0.5; h < high + 1; h += 0.42) box(-6, back - 0.25, h, 0.35, 0.03, 0.03, "plain", STEEL);
      // the awning of the shop
      const A = (u, t, h) => F.Q(u, front + t, h);
      const TEAL = [0.03, 0.32, 0.31];
      face(mb, A(-9, 1.9, 2.75), A(9, 1.9, 2.75), A(9, 0, 3.9), A(-9, 0, 3.9), F.n(0, 0.5, 0.86), "plain", TEAL);
      face(mb, A(-9, 1.9, 2.05), A(9, 1.9, 2.05), A(9, 1.9, 2.78), A(-9, 1.9, 2.78), F.n(0, 1), "plain", TEAL);
      for (const e of [-1, 1]) face(mb, A(e * 9, 0, 2.05), A(e * 9, 1.9, 2.05), A(e * 9, 1.9, 2.78), A(e * 9, 0, 3.9), F.n(e, 0), "plain", TEAL); // prettier-ignore
      // the black box of the pizza place, on posts, round the end of the house
      box(14, back - 1.9, 2.9, 4.4, 1.35, 2.3, "plain", [0.09, 0.09, 0.1]);
      for (const e of [-4, 4]) box(14 + e, back - 3.9, 0, 0.1, 2.9, 0.1, "plain", [0.25, 0.26, 0.27]);
      put(-1, 10.2, 16, 0.1, 2.8, 0.08, "shopC", [1.05, 0.92, 0.8]);
      // the hall of blue glass with a white roof that is bent
      const H = 24.5;
      box(H, cut, -0.4, 6, 4.3, 6, "glass", [0.75, 0.95, 1.15]);
      for (const e of [-1, 1]) for (let k = -3; k <= 3; k++) box(H + k * 1.95, cut + e * 6.05, 0, k % 3 ? 0.06 : 0.2, 3.9, 0.12, "plain", k % 3 ? WHITE : [0.05, 0.2, 0.62]); // prettier-ignore
      for (let k = -4; k < 4; k++) {
        const [a, b] = [k, k + 1].map((q) => [H + q * 1.9, 4 + 0.9 * (1 - (q / 4) ** 2)]);
        const [t0, t1] = [cut - 8.5, cut + 8.5];
        face(mb, F.Q(a[0], t1, a[1]), F.Q(b[0], t1, b[1]), F.Q(b[0], t0, b[1]), F.Q(a[0], t0, a[1]), F.n((k + 0.5) * 0.1, 0, 1), "tin", [1, 1, 1]); // prettier-ignore
        for (const [t, e] of [[t0, -1], [t1, 1]]) face(mb, F.Q(a[0], t, 3.8), F.Q(b[0], t, 3.8), F.Q(b[0], t, b[1]), F.Q(a[0], t, a[1]), F.n(0, e), "plain", WHITE); // prettier-ignore
      }
    });
    for (const e of [-1, 1]) band((u, h) => F.Q(u, d * e, h), -w * e, w * e, y - 0.05, y + 1.55, F.n(0, e));
    for (const e of [-1, 1]) band((t, h) => F.Q(w * e, t, h), d * e, -d * e, y - 0.05, y + 1.55, F.n(e, 0));
    band((u, h) => F.Q(u, back + 0.6, h), 11, -9, 4.45, 6.1, F.n(0, -1)); // on the roof, to those who come from the junction
    level(m.board, ...at, (mb) => {
      const on = (e, a, b, h0, h1, t, text, style) => boards.panel(mb, F.Q(a, t, h0), F.Q(b, t, h0), F.Q(b, t, h1), F.Q(a, t, h1), F.n(0, e), text, style); // prettier-ignore
      const AWN = { bg: "#0a5a57", fg: "#fff", weight: 900 };
      on(1, -2.6, 2.6, 2.08, 2.76, front + 1.95, "אלונית", AWN);
      on(1, -8.6, -4.4, 2.08, 2.76, front + 1.95, "קפה ומאפה", AWN);
      on(1, 4.4, 8.6, 2.08, 2.76, front + 1.95, "24 שעות", AWN);
      on(-1, 4.4, -1.6, 2.75, 3.95, back - 0.12, "אלונית", AWN);
      on(-1, 18.2, 9.8, 2.98, 4.2, back - 4.26, "PIZZA", { bg: "#171718", fg: "#fff", weight: 900 });
    });
    // the tall board: the sign of the company, the shop, the prices; it looks along the road
    if (tall) {
      const G = frame(tall, [1330, 570]);
      const M2 = home(...tall);
      level(M2.built, ...tall, (mb) => {
        block(mb, ...G.Q(0, 0, 0), 1.75, 11.2, 0.4, G.a, "plain", [0.0, 0.5, 0.27]);
        block(mb, ...G.Q(0, 0, 11.2), 1.85, 0.16, 0.5, G.a, "plain", WHITE);
        block(mb, ...G.Q(0, 0, 0), 2.2, 0.5, 0.9, G.a, "concrete", WHITE);
      });
      level(M2.board, ...tall, (mb) => {
        const W2 = { bg: "#ffffff", fg: "#009a55", weight: 900 };
        const P2 = { bg: "#0b2b1c", fg: "#ffd21f", weight: 800 };
        for (const e of [-1, 1]) {
          const on = (h0, h1, text, style) => boards.panel(mb, G.Q(-1.6 * e, 0.46 * e, h0), G.Q(1.6 * e, 0.46 * e, h0), G.Q(1.6 * e, 0.46 * e, h1), G.Q(-1.6 * e, 0.46 * e, h1), G.n(0, e), text, style); // prettier-ignore
          on(8.9, 11, "דור אלון", W2);
          on(7.1, 8.7, "אלונית", { bg: "#0a5a57", fg: "#fff", weight: 900 });
          on(5.2, 6.9, "בנזין 7.42", P2);
          on(3.4, 5.1, "סולר 7.98", P2);
        }
      });
      shade(M2.dark, ...tall, 11, 3, 1);
      c.mark(...tall, 4);
      c.T.solids.circle(...tall, 2);
    }
    shade(m.dark, ...at, 9, 22, 7);
    shade(m.dark, ...F.P(8, -17), 7, 30, 10);
    for (let u = -13; u <= 32; u += 4) for (let t = -32; t <= 12; t += 4) c.mark(...F.P(u, t), 3);
  },

  /** The stall of Gan Shmuel, once a table with oranges by the road, today a big shop: grey metal, a leaning wall in salmon red over a yellow beam, a tower of white stone,
   *  the covered walk on both sides, and crates of fruit before the door. */
  duchan(c, { at, face: f }) {
    const { home, shade, boards, rnd, pave } = c;
    const F = frame(at, f);
    const m = home(...at);
    const HIGH = 11;
    const n = F.n(0, 1);
    const P = (t, o, y) => F.Q(-t, o, y); // walls run from right to left as one looks out of them
    pave([F.P(-19, 0), F.P(19, 0), F.P(19, 14), F.P(-19, 14)], 0.05);
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, a, b, e, skin, col) => block(mb, ...F.Q(u, t, y), a, b, e, F.a, skin, col);
      box(0, -11.5, -1, 17, HIGH + 1, 11.5, "blank", [0.66, 0.68, 0.72]);
      box(0, -11.5, HIGH, 17.2, 0.25, 11.7, "plain", [0.86, 0.87, 0.88]);
      for (const y of [6.8, 8.2, 9.6]) face(mb, P(-17, 0.04, y), P(17, 0.04, y), P(17, 0.04, y + 0.1), P(-17, 0.04, y + 0.1), n, "plain", [0.35, 0.37, 0.4]); // prettier-ignore
      lean(mb, P, -5, 11.4, HIGH - 0.4, n);
      for (const [a, b] of [[-17, -5]]) for (let t = a; t < b - 1; t += 3.6) face(mb, P(t, 0.06, 0), P(Math.min(b, t + 3.6), 0.06, 0), P(Math.min(b, t + 3.6), 0.06, 3.4), P(t, 0.06, 3.4), n, "shop" + "ABC"[Math.abs(Math.round(t)) % 3], [1, 0.97, 0.92]); // prettier-ignore
      box(-14.2, -2, -1, 2.7, HIGH + 3.4, 3.2, "ashlar", [1.12, 1.1, 1.05]);
      for (let k = 0; k < 6; k++) box(-13 + k * 5, -13 + (k % 2) * 6, HIGH, 1.7, 1.4, 1.1, "tin", STEEL);
    });
    walk(m, P, -16.8, -5.4, n, at, 5, rnd);
    level(m.board, ...at, (mb) => {
      const on = (a, b, y0, y1, o, text, style) => boards.panel(mb, P(b, o, y0), P(a, o, y0), P(a, o, y1), P(b, o, y1), n, text, style); // prettier-ignore
      // the letters stand free before the leaning wall
      on(-3.8, 10.2, 4.9, 8.5, 2.6, "דוכן|גן שמואל", { bg: "#f7bd0a", fg: "#c4121a", weight: 900 });
      on(-4.6, 2.6, 3.5, 4.6, 2.36, "ירקות ופירות", { bg: "#fbbd0a", fg: "#b3121a", weight: 900 });
      on(3.8, 11, 3.5, 4.6, 2.36, "מאפייה ומעדנייה", { bg: "#fbbd0a", fg: "#b3121a", weight: 900 });
      on(11.8, 16.6, 10.2, 12, 1.3, "דוכן", { bg: "#efece4", fg: "#c4121a", weight: 900 });
      ["ארומה", "וניליה"].forEach((t, k) => on(-15.6 + k * 5, -11.6 + k * 5, 4.4, 6.9, 0.8, t, { bg: "#f3ead0", fg: ["#c4161c", "#1b6fb8"][k], weight: 900, round: true })); // prettier-ignore
    });
    // where it began: a stall with a striped roof and crates of fruit, two of them beside the door
    level(m.solid, ...at, (mb) => {
      const FRUIT = [[0.98, 0.5, 0.04], [0.97, 0.78, 0.08], [0.78, 0.09, 0.08], [0.3, 0.55, 0.12], [0.98, 0.5, 0.04]]; // prettier-ignore
      for (const e of [-1, 1]) {
        const u0 = -3.2 + e * 5.4;
        for (const k of [-2.6, 2.6]) for (const t of [4.4, 6.4]) { const [x, z] = F.P(u0 + k, t); mb.box(x, 1.25, z, 0.05, 1.25, 0.05, [0.45, 0.3, 0.17]); } // prettier-ignore
        for (let k = 0; k < 8; k++) {
          const [a, b] = [u0 - 2.8 + k * 0.7, u0 - 2.1 + k * 0.7];
          mb.quad(F.Q(a, 4.1, 2.9), F.Q(b, 4.1, 2.9), F.Q(b, 7, 2.35), F.Q(a, 7, 2.35), k % 2 ? [0.95, 0.94, 0.9] : [0.12, 0.45, 0.2], null, UP); // prettier-ignore
        }
        for (let k = 0; k < 5; k++)
          for (const [t, y] of [[5, 1.05], [5.9, 0.7]]) { // prettier-ignore
            const [x, z] = F.P(u0 - 2.2 + k * 1.1, t);
            mb.box(x, y / 2, z, 0.46, y / 2, 0.4, [0.56, 0.4, 0.24]);
            for (let q = 0; q < 6; q++) mb.box(x - 0.28 + (q % 3) * 0.28, y + 0.07, z - 0.16 + (q > 2 ? 0.32 : 0), 0.12, 0.1, 0.13, FRUIT[(k + (t > 5 ? 2 : 0)) % 5]); // prettier-ignore
          }
      }
    });
    shade(m.dark, ...F.P(0, -11), 14, 34, 14);
    area(c, F, 18, 16);
    for (let t = -24; t < 0; t += 4) for (let u = -18; u <= 18; u += 4) c.mark(...F.P(u, t), 3);
  },

  /** Where road 6 takes its toll: a bridge of steel over the lanes with a row of cameras that flash. */
  toll(c, { at }) {
    const { T, boards, home, h } = c;
    const p = T.locate(...at).p;
    const [x, z] = [p.x, p.z];
    const m = home(x, z);
    const Q = (d, y, t = 0) => [x + p.rx * d + p.tx * t, y, z + p.rz * d + p.tz * t];
    const [l, r] = [-h - 1.4, h + 2.2];
    const back = [-p.tx, 0, -p.tz];
    level(m.built, x, z, (mb) => {
      for (const d of [l, r]) for (const t of [-0.9, 0.9]) block(mb, ...Q(d, 0, t), 0.2, 8.4, 0.2, p.th, "plain", STEEL);
      for (const y of [7, 8.2]) for (const t of [-0.9, 0.9]) block(mb, ...Q((l + r) / 2, y, t), (r - l) / 2, 0.18, 0.09, p.th, "plain", STEEL); // prettier-ignore
      for (let d = l; d < r - 1; d += 1.2) for (const t of [-0.9, 0.9]) face(mb, Q(d, 7, t), Q(d + 0.12, 7, t), Q(d + 1.2, 8.3, t), Q(d + 1.08, 8.3, t), back, "plain", STEEL); // prettier-ignore
      for (let d = l + 1.4, i = 0; d < r - 0.6; d += 1.75, i++) {
        block(mb, ...Q(d, 6.35, -0.9), 0.24, 0.5, 0.42, p.th, "plain", [0.2, 0.22, 0.25]);
        const lamp = (y0, y1, col) => face(mb, Q(d - 0.17, y0, -1.36), Q(d + 0.17, y0, -1.36), Q(d + 0.17, y1, -1.36), Q(d - 0.17, y1, -1.36), back, "plain", col); // prettier-ignore
        lamp(6.42, 6.78, i % 2 ? [2.6, 2.7, 3] : [0.4, 0.7, 1.6]);
      }
    });
    level(m.board, x, z, (mb) => {
      const on = (a, b, text, style) => boards.panel(mb, Q(a, 8.5, -0.95), Q(b, 8.5, -0.95), Q(b, 10.6, -0.95), Q(a, 10.6, -0.95), back, text, style); // prettier-ignore
      on(-6.4, -0.2, "שער אגרה|כביש 6", { bg: "#1f4f9c", fg: "#fff", edge: "#fff" });
      on(0.2, 6.4, "חייכו|מצלמים אתכם", { bg: "#1f4f9c", fg: "#ffd21f", edge: "#fff" });
    });
  },

  /** Cars in a row on a car park, side by side from one end to the other. */
  cars(c, { at, to, full = 0.7 }) {
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]);
    const F = frame(at, to);
    for (let t = 1.5, i = 0; t < l; t += 2.9, i++) {
      const [x, z] = F.P(0, t);
      const m = c.home(x, z);
      level(m.solid, x, z, (mb) => mb.quad(F.Q(-2.4, t - 1.5, 0.09), F.Q(2.4, t - 1.5, 0.09), F.Q(2.4, t - 1.38, 0.09), F.Q(-2.4, t - 1.38, 0.09), [0.82, 0.82, 0.78], null, UP)); // prettier-ignore
      if (c.rnd(x, z) < full) c.parked(m, x, z, F.a + Math.PI / 2 + (c.rnd(z, x) < 0.5 ? Math.PI : 0), i);
    }
  },

  /** Sails of brown cloth over a street between shops: from one end to the other, wide = from wall to wall. */
  sails(c, { at, to, wide = 9, high = 7.6 }) {
    const l = Math.hypot(to[0] - at[0], to[1] - at[1]);
    const F = frame(at, to);
    const m = c.home(...at);
    level(m.solid, ...at, (mb) => {
      for (let t = 0, k = 0; t + 9 < l; t += 10, k++) {
        const [a, b] = k % 2 ? [-1, 1] : [1, -1];
        for (const [p, q, r] of [[F.Q((a * wide) / 2, t, high), F.Q((b * wide) / 2, t + 3, high - 0.9), F.Q((a * wide) / 2, t + 9, high)], [F.Q((b * wide) / 2, t + 4, high - 0.7), F.Q((a * wide) / 2, t + 9, high), F.Q((b * wide) / 2, t + 12, high)]]) // prettier-ignore
          for (const e of [-1, 1]) mb.tri(p, q, r, e > 0 ? [0.72, 0.47, 0.27] : [0.5, 0.32, 0.18], null, [0, e, 0]);
      }
    });
  },

  /** A filling station: a roof with lamps under it, pumps, and a small shop. */
  station(c, { at, face: f, name, color = [0.86, 0.1, 0.1], bg = "#d8232a", note }) {
    const { home, shade, boards, pave } = c;
    const F = frame(at, f);
    const m = home(...at);
    pave([F.P(-15, -13), F.P(15, -13), F.P(15, 11), F.P(-15, 11)], 0.05);
    level(m.built, ...at, (mb) => {
      const [w, d, y] = [11, 6.5, 5.4];
      const Q = (u, t, h) => F.Q(u, t, h);
      face(mb, Q(-w, -d, y), Q(w, -d, y), Q(w, d, y), Q(-w, d, y), [0, -1, 0], "blank", WHITE);
      face(mb, Q(-w, -d, y + 1), Q(w, -d, y + 1), Q(w, d, y + 1), Q(-w, d, y + 1), UP, "plain", [0.75, 0.75, 0.75]);
      for (const e of [-1, 1]) {
        face(
          mb,
          Q(-w, d * e, y),
          Q(w, d * e, y),
          Q(w, d * e, y + 1.1),
          Q(-w, d * e, y + 1.1),
          F.n(0, e),
          "plain",
          color,
        );
        face(
          mb,
          Q(w * e, -d, y),
          Q(w * e, d, y),
          Q(w * e, d, y + 1.1),
          Q(w * e, -d, y + 1.1),
          F.n(e, 0),
          "plain",
          color,
        );
        for (const t of [-2.6, 2.6]) {
          block(mb, ...Q(e * 6, t, 0), 0.22, y, 0.22, F.a, "plain", WHITE);
          face(mb, Q(e * 6 - 1.4, t - 0.4, y - 0.03), Q(e * 6 + 1.4, t - 0.4, y - 0.03), Q(e * 6 + 1.4, t + 0.4, y - 0.03), Q(e * 6 - 1.4, t + 0.4, y - 0.03), [0, -1, 0], "plain", [2.2, 2.1, 1.8]); // prettier-ignore
        }
        block(mb, ...Q(e * 6, 0, 0), 1.6, 0.16, 0.7, F.a, "concrete", WHITE);
        block(mb, ...Q(e * 6, 0, 0.16), 0.5, 1.7, 0.34, F.a, "plain", WHITE);
        block(mb, ...Q(e * 6, 0, 1.2), 0.52, 0.4, 0.36, F.a, "plain", color);
      }
      block(mb, ...Q(0, -10.5, 0), 6, 3.3, 2.6, F.a, "blank", WHITE);
      face(mb, Q(-5.6, -7.85, 0.2), Q(5.6, -7.85, 0.2), Q(5.6, -7.85, 2.7), Q(-5.6, -7.85, 2.7), F.n(0, 1), "shopA", [1.2, 1.15, 1.05]); // prettier-ignore
    });
    level(m.board, ...at, (mb) => boards.panel(mb, F.Q(-3.4, 6.6, 5.35), F.Q(3.4, 6.6, 5.35), F.Q(3.4, 6.6, 7.6), F.Q(-3.4, 6.6, 7.6), F.n(0, 1), name, { bg, fg: "#fff" })); // prettier-ignore
    if (note) level(m.board, ...at, (mb) => boards.panel(mb, F.Q(-7.4, 0.95, 0.9), F.Q(-4.6, 0.95, 0.9), F.Q(-4.6, 0.95, 2.1), F.Q(-7.4, 0.95, 2.1), F.n(0, 1), note, { bg: "#fff6d8", fg: "#c4161c", weight: 900 })); // prettier-ignore
    shade(m.dark, ...at, 9, 22, 6);
    area(c, F, 15, 12);
  },

  /** A plant nursery: tunnels of plastic film, tables of green and flowers before them, and its name. */
  nursery(c, { at, face: f }) {
    const { home, rnd, boards, shade, tree, KIND } = c;
    const F = frame(at, f);
    const m = home(...at);
    const FILM = [0.84, 0.88, 0.86];
    level(m.solid, ...at, (mb) => {
      for (let k = -2; k < 3; k++)
        for (let i = 0; i < 8; i++) {
          const arch = (j) => [k * 7 - Math.cos((j / 8) * Math.PI) * 3.5, 2.8 + Math.sin((j / 8) * Math.PI) * 1.9];
          const [[u0, y0], [u1, y1]] = [arch(i), arch(i + 1)];
          const a = ((i + 0.5) / 8) * Math.PI;
          const n = F.n(-Math.cos(a), 0, Math.sin(a));
          for (let t = -30; t < 0; t += 6) mb.quad(F.Q(u0, t, y0), F.Q(u0, t + 5.8, y0), F.Q(u1, t + 5.8, y1), F.Q(u1, t, y1), FILM, null, n); // prettier-ignore
          mb.tri(F.Q(k * 7, 0, 2.8), F.Q(u0, 0, y0), F.Q(u1, 0, y1), [0.74, 0.8, 0.78], null, F.n(0, 1));
        }
      for (const e of [-1, 1]) mb.quad(F.Q(e * 17.5, -30, 0), F.Q(e * 17.5, 0, 0), F.Q(e * 17.5, 0, 2.8), F.Q(e * 17.5, -30, 2.8), FILM, null, F.n(e, 0)); // prettier-ignore
      mb.quad(F.Q(-17.5, -8, 0), F.Q(17.5, -8, 0), F.Q(17.5, -8, 2.8), F.Q(-17.5, -8, 2.8), [0.1, 0.15, 0.07], null, F.n(0, 1)); // prettier-ignore
      const BLOOM = [
        [0.8, 0.14, 0.2],
        [0.93, 0.62, 0.1],
        [0.62, 0.25, 0.62],
        [0.93, 0.9, 0.82],
      ];
      for (let i = 0; i < 10; i++)
        for (const t of [4, 7.5]) {
          const u = -15 + i * 3.3;
          const [x, z] = F.P(u, t);
          mb.box(x, 0.5, z, 1.3, 0.06, 0.7, [0.5, 0.36, 0.22]);
          for (let q = 0; q < 4; q++) {
            const [a, b] = F.P(u - 1 + q * 0.65, t);
            mb.box(a, 0.8 + rnd(i, q) * 0.15, b, 0.26, 0.28, 0.4, tint([0.17, 0.36, 0.11], 0.8 + rnd(q, i) * 0.5));
            if (rnd(i + t, q) < 0.6) mb.box(a, 1.12, b, 0.2, 0.06, 0.3, BLOOM[(i + q) % 4]);
          }
        }
    });
    level(m.board, ...at, (mb) => boards.panel(mb, F.Q(-6, 0.4, 3.4), F.Q(6, 0.4, 3.4), F.Q(6, 0.4, 6.6), F.Q(-6, 0.4, 6.6), F.n(0, 1), "משתלה", "green")); // prettier-ignore
    for (let i = 0; i < 7; i++) {
      const [x, z] = F.P(-18 + i * 6, 11);
      tree(m.leaf, i % 2 ? "palm" : "cypress", x, z, i % 2 ? KIND.palm * 0.5 : 4, 1);
    }
    shade(m.dark, ...at, 20, 40, 18);
    area(c, F, 19, 12);
    for (let t = -30; t < 0; t += 4) for (let u = -18; u <= 18; u += 4) c.mark(...F.P(u, t), 3);
  },

  /** The house of the regional council of Menashe (Weinstein Vaadia architects): long, narrow and white on blue columns, a ribbon of windows, a terrace under a thin roof, and a tower with a
   *  strip of green glass. After a free photograph on Wikimedia Commons; it looks at the roundabout. */
  council(c, { at, face: f }) {
    const { home, shade, boards, R, T } = c;
    const F0 = frame(at, f);
    // from here on u grows to the left of whoever looks at the house
    const F = { ...F0, P: (u, t) => F0.P(-u, t), Q: (u, t, y) => F0.Q(-u, t, y) };
    const m = home(...at);
    const Q = F.Q;
    const [L, D] = [30, 8];
    const PLASTER = [1.02, 1.01, 0.98];
    const GLASS = [0.07, 0.3, 0.29];
    const BLUE = [0.27, 0.36, 0.46];
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, col = PLASTER, skin = "plain") => block(mb, ...Q(u, t, y), w, h, d, F.a, skin, col);
      const pane = (u0, u1, t, y0, y1, col = GLASS, e = 1) => face(mb, Q(e > 0 ? u0 : u1, t, y0), Q(e > 0 ? u1 : u0, t, y0), Q(e > 0 ? u1 : u0, t, y1), Q(e > 0 ? u0 : u1, t, y1), F.n(0, e), "plain", col); // prettier-ignore
      // the ground floor stands back behind the columns, all of glass
      box(0, -1, -1.5, L - 0.6, 5.2, D - 3, GLASS);
      for (let u = -L + 2; u < L - 8; u += 2.6) box(u, D - 3.95, 0, 0.09, 3.7, 0.06, [0.62, 0.68, 0.7]);
      box(0, 0, -1.4, L, 1.45, D, [0.82, 0.8, 0.75], "concrete");
      // its left end is a closed wall with round windows
      box(L - 4, 0.6, 0, 4, 3.7, D - 1);
      for (const [u, y, r] of [[-1.9, 1.2, 0.42], [-0.6, 2.5, 0.34], [0.5, 1.5, 0.5], [1.7, 2.6, 0.3], [2.2, 1.1, 0.36], [-2.4, 2.9, 0.26]]) // prettier-ignore
        for (let k = 0; k < 12; k++) {
          const P = (i) => Q(L - 4 + u + Math.cos((i / 12) * 6.2832) * r, D - 0.36, y + Math.sin((i / 12) * 6.2832) * r);
          face(mb, Q(L - 4 + u, D - 0.36, y), P(k), P(k + 1), P(k + 1), F.n(0, 1), "plain", DARK);
        }
      // the closed white floor with its ribbon, higher than its own ceiling: the rail of the terrace
      box(0, 0, 3.6, L, 5.1, D);
      for (const e of [1, -1]) {
        pane(-L + 2, 5.6, e * (D + 0.04), 5.1, 6.25, GLASS, e);
        pane(16.5, L - 3, e * (D + 0.04), 5.1, 6.25, GLASS, e);
        for (let u = -L + 3.6; u < L - 3; u += 1.6) if (u < 5.6 || u > 17) pane(u - 0.05, u + 0.05, e * (D + 0.08), 5.1, 6.25, PLASTER, e); // prettier-ignore
      }
      // the upper floor behind the terrace, and the thin roof over both
      box(0, -2, 8.6, L - 1.4, 3, D - 3, GLASS);
      box(0, -3.2, 8.6, L - 1.4, 3.05, D - 4.4);
      box(0, 0, 11.6, L, 0.55, D);
      // the towers
      box(11, D - 1.6, 0, 3.4, 15.6, 2.6);
      box(-L + 3.4, -D + 3, 8, 3.4, 7.8, 4);
      box(2, -D + 4, 12.1, 5, 1.6, 3.2);
      pane(9.2, 11, D + 1.05, 0.4, 14.6);
      for (let y = 2.4; y < 14.5; y += 2.05) pane(9.2, 11, D + 1.1, y, y + 0.12, PLASTER);
    });
    level(m.solid, ...at, (mb) => {
      for (let u = -L + 0.8; u < L - 7; u += 4.1) {
        const [x, z] = F.P(u, D - 0.6);
        mb.cyl(x, 1.8, z, 0.24, 3.7, BLUE, "y", 0.24, 10);
        if (u < 6 || u > 15) mb.cyl(x, 10, z, 0.2, 3.3, BLUE, "y", 0.2, 10);
      }
    });
    level(m.board, ...at, (mb) => {
      const sign = (u, w, y0, y1, t, text, style) => boards.panel(mb, Q(u + w, t, y0), Q(u - w, t, y0), Q(u - w, t, y1), Q(u + w, t, y1), F.n(0, 1), text, style); // prettier-ignore
      sign(-14, 8, 6.55, 8.35, D + 0.1, "מועצה אזורית מנשה", { bg: "#faf8f2", fg: "#1f4390", weight: 900 });
      sign(12.9, 1.05, 6.6, 8.7, D + 1.06, "מנשה", { bg: "#2a4f9e", fg: "#ffffff", weight: 900, round: true });
    });
    // a light square before it with trees in beds of red flowers
    for (let u = -L; u < L; u += 5)
      for (let t = D; t < D + 15; t += 5) {
        const P = [[u, t], [u + 5, t], [u + 5, t + 5], [u, t + 5]].map(([a, b]) => F.P(a, b)); // prettier-ignore
        const y = R.groundAt(...P[0]);
        level(home(...P[0]).flat, ...P[0], (mb) => face(mb, ...P.map(([x, z]) => [x, R.groundAt(x, z) - y + 0.07, z]), UP, "paving", [1, 0.97, 0.92])); // prettier-ignore
      }
    for (const u of [-24, -12, 1, 20]) {
      const [x, z] = F.P(u, D + 10);
      level(home(x, z).built, x, z, (mb) => {
        block(mb, x, 0, z, 1.5, 0.3, 1.5, F.a, "concrete", [0.86, 0.84, 0.78]);
        block(mb, x, 0.3, z, 1.3, 0.28, 1.3, F.a, "plain", [0.72, 0.08, 0.16]);
      });
      c.tree(home(x, z).leaf, "oak", x, z, 5.2, 1);
    }
    for (const [a, b] of [[[-L, D], [L, D]], [[L, D], [L, -D]], [[L, -D], [-L, -D]], [[-L, -D], [-L, D]]]) T.solids.line(...F.P(...a), ...F.P(...b)); // prettier-ignore
    shade(m.dark, ...at, 16, 60, 20);
    area(c, F, L + 2, D + 17);
  },

  /** The lone oak on the way to Pardes Hanna, older than every road here. */
  oak(c, { at }) {
    c.grow("oak", ...at, 17, 4);
  },
};
