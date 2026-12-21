// Buildings that everybody there knows, made by hand after free photographs of the real ones (Wikimedia Commons).
// LANDMARK[kind](c, k): c = the workshop of land.js, k = { at: [x, z], face: [x, z] a point it looks at }.
import { block, face, level } from "./land.js";
const CONCRETE = [0.74, 0.69, 0.6],
  DARK = [0.2, 0.2, 0.19],
  STEEL = [0.72, 0.74, 0.75];
export const LANDMARK = {
  /** The old silo of Ma'anit beside the dining hall: a half-round tower of raw concrete with a square stair shaft, aerials on top and a garden round its foot. */
  silo(c, { at: [x, z], face: f }) {
    const { home, rnd, shade, plant, mark } = c,
      m = home(x, z),
      a = Math.atan2(f[0] - x, f[1] - z),
      s = Math.sin(a),
      k = Math.cos(a),
      Q = (u, t) => [x + k * u + s * t, z - s * u + k * t];
    level(m.solid, x, z, (mb) => {
      for (let i = 0; i < 8; i++) {
        const g = 0.94 + rnd(i, 3) * 0.1;
        mb.cyl(
          x,
          1.5 + i * 3,
          z,
          5,
          3,
          CONCRETE.map((v) => v * g),
          "y",
          5,
          28,
        );
      }
      mb.cyl(
        x,
        24.2,
        z,
        5.1,
        0.5,
        CONCRETE.map((v) => v * 0.8),
        "y",
        5.1,
        28,
      );
      for (const y of [7, 14.5])
        mb.cyl(
          x,
          y,
          z,
          5.04,
          0.12,
          CONCRETE.map((v) => v * 0.78),
          "y",
          5.04,
          28,
        );
      for (const [u, t, h] of [
        [-3.6, -1.8, 6],
        [-2.6, -3, 4],
        [2, 1.2, 2.4],
        [0.5, -2, 3],
      ]) {
        const [X, Z] = Q(u, t);
        mb.cyl(X, 24.5 + h / 2 + (u < -2 ? 2.8 : 0), Z, 0.06, h, DARK, "y", 0.04, 5);
      }
      const [X, Z] = Q(-3.4, -2.6);
      mb.cyl(X, 29.3, Z, 0.5, 0.18, [0.85, 0.85, 0.83], "x", 0.5, 10);
    });
    level(m.built, x, z, (mb) => {
      const [X, Z] = Q(-4.2, -2.4);
      block(mb, X, 0, Z, 2, 27.4, 2.6, a, "concrete", [1, 0.95, 0.85]);
      for (const y of [4, 10, 16, 22]) {
        const [U, V] = Q(-4.2, 0.22);
        block(mb, U, y, V, 0.4, 1.1, 0.04, a, "plain", DARK);
      }
      const [B, D] = Q(-6.6, -2);
      block(mb, B, 13, D, 0.9, 3, 1, a, "concrete", [0.95, 0.9, 0.8]);
      for (let i = 0; i < 18; i++) {
        const g = (i / 18) * 6.2832,
          r = 8.4,
          [U, V] = Q(Math.sin(g) * r, Math.cos(g) * r);
        block(mb, U, -0.2, V, 1.5, 0.65, 0.25, a + g, "ashlar", [0.95, 0.88, 0.74]);
      }
    });
    shade(m.dark, x, z, 30, 13, 6);
    mark(x, z, 5.5);
    for (let i = 0; i < 12; i++) {
      const g = i * 0.524 + rnd(i, 1) * 0.2,
        r = 7;
      const [U, V] = Q(Math.sin(g) * r, Math.cos(g) * r);
      plant(i % 4 === 1 ? "cypress" : "bush", U, V, i % 4 === 1 ? 0.22 : 0.45 + rnd(i, 2) * 0.25, 0.5);
    }
  },
  /** The dining hall of Metzer: white concrete, an upper floor that stands out over the entrance, windows in deep frames, a roof that climbs to one side. */
  hall(c, { at: [x, z], face: f }) {
    const { home, rnd, shade, plant, mark } = c,
      m = home(x, z),
      a = Math.atan2(f[0] - x, f[1] - z),
      s = Math.sin(a),
      k = Math.cos(a),
      Q = (u, t, y) => [x + k * u + s * t, y, z - s * u + k * t],
      WHITE = [1, 0.98, 0.93],
      GREEN = [0.2, 0.3, 0.26],
      top = (u) => 7.4 + (u + 4) * 0.16;
    level(m.built, x, z, (mb) => {
      const at = (u, t, y, w, h, d, skin, col) => {
        const p = Q(u, t, y);
        block(mb, p[0], y, p[2], w, h, d, a, skin, col);
      };
      at(-11, -1, 0, 6.5, 5.6, 7, "blank", WHITE);
      at(-11, 6.05, 1.2, 5.4, 1.1, 0.06, "plain", DARK);
      at(-11, 6.05, 3.9, 5.4, 0.9, 0.06, "plain", DARK);
      at(5, -2, 0, 9, 3.2, 6, "concrete", [0.9, 0.87, 0.8]);
      at(5, 4.06, 0.1, 4, 2.6, 0.06, "glass");
      for (const u of [-3, 13]) at(u, 5.6, 0, 0.3, 3.2, 0.3, "concrete", WHITE);
      const U0 = -4.5,
        U1 = 14.5,
        T0 = -8,
        T1 = 6.2,
        F = (u0, t0, u1, t1, n) =>
          face(mb, Q(u0, t0, 3.2), Q(u1, t1, 3.2), Q(u1, t1, top(u1)), Q(u0, t0, top(u0)), n, "blank", WHITE);
      F(U0, T1, U1, T1, [s, 0, k]);
      F(U0, T0, U1, T0, [-s, 0, -k]);
      F(U1, T0, U1, T1, [k, 0, -s]);
      F(U0, T0, U0, T1, [-k, 0, s]);
      face(mb, Q(U0, T0, top(U0)), Q(U1, T0, top(U1)), Q(U1, T1, top(U1)), Q(U0, T1, top(U0)), [0, 1, 0], "roof");
      face(mb, Q(U0, T0, 3.2), Q(U1, T0, 3.2), Q(U1, T1, 3.2), Q(U0, T1, 3.2), [0, -1, 0], "plain", [0.5, 0.48, 0.44]);
      for (const u of [-1.6, 2.6, 6.8, 11]) {
        at(u, 6.6, 4, 1.15, 3.1, 0.5, "blank", WHITE);
        at(u - 0.3, 7.12, 4.3, 0.6, 2.5, 0.04, "plain", GREEN);
        for (const y of [4.5, 5.7]) at(u + 0.62, 7.2, y, 0.3, 0.5, 0.14, "plain", [0.75, 0.74, 0.7]);
      }
      for (const [u, w] of [
        [-12, 5],
        [12, 4],
      ]) {
        const p = Q(u, 10.5, 0);
        block(mb, p[0], -0.3, p[2], w, 1.4, 0.8, a, "hedge");
      }
    });
    shade(m.dark, x, z, 22, 30, 10);
    for (let u = -16; u < 16; u += 3)
      for (let t = -8; t < 8; t += 3) {
        const p = Q(u, t, 0);
        mark(p[0], p[2], 2);
      }
    for (const [u, t, w, q] of [
      [-7.5, 9, "oak", 0.5],
      [-17, 8, "cypress", 0.8],
      [18, 6, "cypress", 1],
      [17, 10, "shady", 0.6],
      [-2, 13, "bush", 0.7],
      [8, 13, "bush", 0.6],
    ]) {
      const p = Q(u, t, 0);
      plant(w, p[0], p[2], q, 1);
    }
  },
  /** The works behind the fence: tall steel vats with a walk between them, and pipes. */
  vats(c, { at: [x, z] }) {
    const { home, shade, mark } = c,
      m = home(x, z);
    level(m.solid, x, z, (mb) => {
      for (let i = 0; i < 6; i++) {
        const X = x + ((i % 3) - 1) * 8.4,
          Z = z + (i > 2 ? 4.4 : -4.4),
          h = 13 + ((i * 5) % 4) * 1.5;
        mb.cyl(X, h / 2, Z, 3.4, h, STEEL, "y", 3.4, 20).cyl(
          X,
          h + 0.8,
          Z,
          3.4,
          1.6,
          STEEL.map((v) => v * 0.9),
          "y",
          0.5,
          20,
        );
        for (const y of [0.3, 0.6, 0.9])
          mb.cyl(
            X,
            h * y,
            Z,
            3.46,
            0.14,
            STEEL.map((v) => v * 0.7),
            "y",
            3.46,
            20,
          );
      }
      mb.box(x, 13.2, z, 10, 0.25, 1.4, [0.35, 0.37, 0.38]);
      for (const e of [-0.7, 0.7]) mb.box(x, 14.2, z + e, 10, 0.08, 0.06, [0.8, 0.62, 0.1]);
      for (const u of [-8, 0, 8]) mb.box(x + u, 6.6, z, 0.3, 13.2, 0.3, [0.35, 0.37, 0.38]);
    });
    for (let i = 0; i < 6; i++) {
      const X = x + ((i % 3) - 1) * 8.4,
        Z = z + (i > 2 ? 4.4 : -4.4);
      shade(m.dark, X, Z, 18, 8, 4);
      mark(X, Z, 4);
    }
  },
};
