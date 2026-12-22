// The small things of the toy level: what children leave lying about, bicycles, dishes in the sink, a nest on the roof. Each is drawn in a frame F of its own
// (metres, y up from what it stands on), with the drawing kit K.
import { STEEL, W, dice } from "./kit.js";

export const BRIGHT = [
  [0.93, 0.26, 0.2],
  [0.98, 0.76, 0.16],
  [0.2, 0.55, 0.88],
  [0.3, 0.72, 0.36],
  [0.95, 0.95, 0.92],
  [0.75, 0.4, 0.8],
];
const DARK = [0.1, 0.1, 0.11];
const PINE = [0.86, 0.68, 0.46];
const { cos, sin, PI } = Math;

/** A ball, squeezed to rx, ry, rz. */
export function ball(K, F, x, y, z, rx, col, ry = rx, rz = rx, seg = 7) {
  const P = (i, j) => {
    const [t, a] = [(j / 4) * PI, (i / seg) * 2 * PI];
    return [sin(t) * cos(a), cos(t), sin(t) * sin(a)];
  };
  const at = (p) => F(x + p[0] * rx, y + p[1] * ry, z + p[2] * rz);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < seg; i++) {
      const V = [P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)];
      const n = P(i + 0.5, j + 0.5);
      K.face(...V.map(at), F.n(...n), "plain", col);
    }
}
/** A ring that stands upright, seen from the side (a wheel): in the plane of x and y. */
const hoop = (K, F, x, y, z, r, w, col, n = 12) => {
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * 2 * PI, ((i + 1) / n) * 2 * PI];
    K.bar(F(x + cos(a) * r, y + sin(a) * r, z), F(x + cos(b) * r, y + sin(b) * r, z), w, col);
  }
};
const box = (K, F, x, y, z, w, h, d, col, cell = "plain") => K.box(F, x - w / 2, y, z - d / 2, w, h, d, cell, col);

export const BITS = {
  bike(K, F, k) {
    const col = BRIGHT[k % 4];
    for (const x of [-0.5, 0.5]) {
      hoop(K, F, x, 0.33, 0, 0.32, 0.035, DARK, 16);
      for (let i = 0; i < 6; i++)
        K.bar(F(x, 0.33, 0), F(x + cos(i * 1.05) * 0.3, 0.33 + sin(i * 1.05) * 0.3, 0), 0.008, STEEL);
    }
    for (const [a, b] of [
      [
        [-0.5, 0.33],
        [-0.12, 0.3],
      ],
      [
        [-0.12, 0.3],
        [-0.22, 0.78],
      ],
      [
        [-0.5, 0.33],
        [-0.2, 0.72],
      ],
      [
        [-0.12, 0.3],
        [0.36, 0.72],
      ],
      [
        [-0.2, 0.72],
        [0.36, 0.76],
      ],
      [
        [0.5, 0.33],
        [0.34, 0.92],
      ],
    ])
      K.bar(F(...a, 0), F(...b, 0), 0.036, col);
    box(K, F, -0.24, 0.78, 0, 0.24, 0.05, 0.12, DARK);
    K.bar(F(0.34, 0.92, -0.27), F(0.34, 0.92, 0.27), 0.03, DARK);
    box(K, F, 0.5, 0.75, 0, 0.26, 0.2, 0.3, [0.75, 0.6, 0.4], "bamboo"); // a basket
    K.bar(F(-0.12, 0.3, 0.02), F(-0.2, 0.01, 0.2), 0.02, STEEL);
  },
  trike(K, F, k) {
    const col = BRIGHT[k % 4];
    hoop(K, F, 0.24, 0.16, 0, 0.14, 0.05, DARK);
    ball(K, F, 0.24, 0.16, 0, 0.05, BRIGHT[1]);
    for (const z of [-0.15, 0.15]) {
      hoop(K, F, -0.2, 0.1, z, 0.085, 0.045, DARK, 10);
      ball(K, F, -0.2, 0.1, z, 0.035, BRIGHT[1]);
    }
    K.bar(F(-0.2, 0.1, -0.15), F(-0.2, 0.1, 0.15), 0.025, STEEL);
    K.bar(F(-0.2, 0.12, 0), F(0.16, 0.34, 0), 0.045, col);
    K.bar(F(0.24, 0.16, 0), F(0.15, 0.48, 0), 0.04, col);
    K.bar(F(0.15, 0.48, -0.16), F(0.15, 0.48, 0.16), 0.028, DARK);
    for (const z of [-0.18, 0.18])
      for (let i = 0; i < 3; i++)
        K.bar(F(0.15, 0.48, z), F(0.12 - i * 0.02, 0.36, z + (i - 1) * 0.03), 0.01, BRIGHT[i]); // ribbons
    box(K, F, -0.1, 0.24, 0, 0.18, 0.04, 0.16, BRIGHT[(k + 2) % 4]);
    box(K, F, -0.19, 0.27, 0, 0.03, 0.12, 0.16, BRIGHT[(k + 2) % 4]);
  },
  teddy(K, F, k) {
    const c = [
      [0.72, 0.5, 0.3],
      [0.85, 0.72, 0.55],
      [0.5, 0.36, 0.26],
    ][k % 3];
    const light = c.map((v) => Math.min(1, v * 1.35));
    ball(K, F, 0, 0.1, 0, 0.085, c, 0.1, 0.075);
    ball(K, F, 0, 0.1, 0.04, 0.055, light, 0.07, 0.045);
    ball(K, F, 0, 0.245, 0, 0.07, c);
    ball(K, F, 0, 0.23, 0.06, 0.03, light);
    ball(K, F, 0, 0.24, 0.09, 0.011, DARK);
    for (const e of [-1, 1]) {
      ball(K, F, e * 0.055, 0.305, 0, 0.028, c);
      ball(K, F, e * 0.026, 0.262, 0.062, 0.009, DARK);
      ball(K, F, e * 0.095, 0.14, 0.03, 0.03, c, 0.055);
      ball(K, F, e * 0.06, 0.035, 0.085, 0.036, c, 0.036, 0.06);
    }
    box(K, F, 0, 0.175, 0.055, 0.08, 0.025, 0.02, BRIGHT[k % 4]);
  },
  duck(K, F) {
    ball(K, F, 0, 0.05, 0, 0.055, BRIGHT[1], 0.045, 0.075);
    ball(K, F, 0, 0.125, 0.045, 0.04, BRIGHT[1]);
    ball(K, F, 0, 0.115, 0.092, 0.016, [0.95, 0.45, 0.1], 0.009, 0.02);
    for (const e of [-1, 1]) ball(K, F, e * 0.02, 0.14, 0.078, 0.007, DARK);
  },
  train(K, F, k) {
    for (let i = 0; i < 4; i++) {
      const x = 0.2 - i * 0.15;
      const c = BRIGHT[(i + k) % 4];
      box(K, F, x, 0.025, 0, 0.13, 0.03, 0.07, PINE, "planks");
      for (const [a, b] of [
        [-0.04, 0.035],
        [0.04, 0.035],
        [-0.04, -0.035],
        [0.04, -0.035],
      ])
        hoop(K, F, x + a, 0.022, b, 0.017, 0.012, BRIGHT[0], 6);
      if (i) box(K, F, x, 0.055, 0, 0.1, 0.035 + (i % 2) * 0.02, 0.055, c);
      else {
        box(K, F, x - 0.035, 0.055, 0, 0.05, 0.075, 0.06, c);
        box(K, F, x + 0.025, 0.055, 0, 0.07, 0.04, 0.045, BRIGHT[2]);
        box(K, F, x + 0.04, 0.095, 0, 0.02, 0.04, 0.02, DARK);
        box(K, F, x - 0.035, 0.13, 0, 0.065, 0.012, 0.075, BRIGHT[1]);
      }
    }
  },
  rings(K, F) {
    const o = F(0, 0, 0);
    [0.075, 0.066, 0.057, 0.048, 0.038].forEach((r, i) =>
      K.arc(
        [o[0], o[2]],
        r,
        o[1] + i * 0.032,
        o[1] + 0.028 + i * 0.032,
        10,
        "plain",
        BRIGHT[[0, 1, 3, 2, 5][i]],
        0,
        6.28319,
        r * 0.93,
      ),
    );
    ball(K, F, 0, 0.18, 0, 0.022, BRIGHT[0]);
  },
  xylophone(K, F) {
    for (const z of [-0.05, 0.05]) K.bar(F(-0.17, 0.02, z * 1.2), F(0.17, 0.02, z * 0.7), 0.022, PINE);
    for (let i = 0; i < 8; i++)
      box(
        K,
        F,
        -0.155 + i * 0.044,
        0.034,
        0,
        0.034,
        0.01,
        0.2 - i * 0.013,
        [BRIGHT[0], [0.98, 0.5, 0.12], BRIGHT[1], BRIGHT[3], [0.2, 0.75, 0.75], BRIGHT[2], [0.35, 0.3, 0.8], BRIGHT[5]][
          i
        ],
      );
    K.bar(F(-0.1, 0.055, -0.03), F(0.1, 0.055, 0.06), 0.01, PINE);
    ball(K, F, 0.1, 0.055, 0.06, 0.016, BRIGHT[0]);
  },
  dino(K, F, k) {
    const c = [
      [0.36, 0.66, 0.3],
      [0.35, 0.6, 0.75],
      [0.85, 0.5, 0.25],
    ][k % 3];
    ball(K, F, 0, 0.1, 0, 0.09, c, 0.06, 0.05);
    for (const [x, y, r] of [
      [0.09, 0.15, 0.03],
      [0.12, 0.2, 0.026],
      [0.14, 0.25, 0.024],
    ])
      ball(K, F, x, y, 0, r, c, r * 1.4);
    ball(K, F, 0.17, 0.28, 0, 0.036, c, 0.024, 0.024);
    for (const [x, y, r] of [
      [-0.1, 0.09, 0.035],
      [-0.15, 0.07, 0.022],
      [-0.19, 0.06, 0.013],
    ])
      ball(K, F, x, y, 0, r, c, r, r, 6);
    for (const x of [-0.05, 0.05]) for (const z of [-0.03, 0.03]) K.bar(F(x, 0.08, z), F(x, 0, z), 0.026, c);
    for (let i = 0; i < 5; i++)
      ball(K, F, -0.07 + i * 0.035, 0.16 - Math.abs(i - 2) * 0.006, 0, 0.012, BRIGHT[1], 0.02, 0.006, 5);
  },
  bricks(K, F, k) {
    for (let i = 0; i < 1 + (k % 3); i++) {
      const c = BRIGHT[(k + i) % 6];
      box(K, F, 0, i * 0.1, 0, 0.16, 0.096, 0.1, c);
      for (const a of [-0.04, 0.04])
        for (const b of [-0.025, 0.025]) box(K, F, a, i * 0.1 + 0.096, b, 0.028, 0.016, 0.028, c);
    }
  },
  beachball(K, F) {
    const P = (i, j) => [
      sin((j / 6) * PI) * cos((i / 12) * 2 * PI),
      cos((j / 6) * PI),
      sin((j / 6) * PI) * sin((i / 12) * 2 * PI),
    ];
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 12; i++)
        K.face(
          ...[P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)].map((p) =>
            F(p[0] * 0.13, 0.13 + p[1] * 0.13, p[2] * 0.13),
          ),
          F.n(...P(i + 0.5, j + 0.5)),
          "plain",
          BRIGHT[[0, 4, 2, 4, 1, 4][i >> 1]],
        );
  },
  crayon(K, F, k) {
    const c = BRIGHT[k % 6];
    K.bar(F(-0.09, 0.012, -0.03), F(0.07, 0.012, 0.03), 0.022, c);
    K.bar(
      F(0.07, 0.012, 0.03),
      F(0.095, 0.012, 0.039),
      0.011,
      c.map((v) => v * 0.8),
    );
  },
  bucket(K, F, k) {
    const o = F(0, 0, 0);
    const c = BRIGHT[k % 4];
    K.arc([o[0], o[2]], 0.06, o[1], o[1] + 0.13, 10, "plain", c, 0, 6.28319, 0.085);
    K.disc([o[0], o[2]], 0.078, o[1] + 0.115, 10, "plain", [0.86, 0.74, 0.5]);
    for (let i = 0; i < 6; i++)
      K.bar(
        F(cos(i * 0.6) * 0.085, 0.13 + sin(i * 0.6) * 0.07, 0),
        F(cos(i * 0.6 + 0.6) * 0.085, 0.13 + sin(i * 0.6 + 0.6) * 0.07, 0),
        0.007,
        BRIGHT[4],
      );
    K.bar(F(0.14, 0.01, 0), F(0.26, 0.012, 0.05), 0.014, BRIGHT[(k + 1) % 4]);
    box(K, F, 0.29, 0, 0.065, 0.07, 0.015, 0.05, BRIGHT[(k + 1) % 4]);
  },
  car(K, F, k) {
    const c = BRIGHT[k % 4];
    box(K, F, 0, 0.03, 0, 0.2, 0.045, 0.1, c);
    box(K, F, -0.01, 0.075, 0, 0.11, 0.04, 0.085, [0.6, 0.8, 0.95]);
    for (const x of [-0.06, 0.06]) for (const z of [-0.05, 0.05]) hoop(K, F, x, 0.028, z, 0.022, 0.018, DARK, 7);
  },
  book(K, F, k) {
    box(K, F, 0, 0, 0, 0.2, 0.018, 0.15, BRIGHT[k % 6]);
    box(K, F, 0.004, 0.003, 0, 0.196, 0.012, 0.154, [0.97, 0.95, 0.88]);
    if (k % 2) box(K, F, 0.02, 0.018, 0.01, 0.17, 0.015, 0.13, BRIGHT[(k + 2) % 6]);
  },
  pot(K, F, k) {
    const o = F(0, 0, 0);
    K.arc([o[0], o[2]], 0.1, o[1], o[1] + 0.2, 9, "plain", [0.76, 0.42, 0.28], 0, 6.28319, 0.14);
    K.disc([o[0], o[2]], 0.13, o[1] + 0.18, 9, "plain", [0.3, 0.2, 0.13]);
    for (let i = 0; i < 9; i++) {
      const [a, r, h] = [i * 2.4, 0.03 + (i % 3) * 0.045, 0.3 + dice(i, k) * 0.12];
      K.bar(F(cos(a) * r, 0.18, sin(a) * r), F(cos(a) * r * 1.4, h, sin(a) * r * 1.4), 0.012, [0.3, 0.5, 0.2]);
      ball(K, F, cos(a) * r * 1.4, h, sin(a) * r * 1.4, 0.035, BRIGHT[[0, 5, 1][(i + k) % 3]], 0.022, 0.035, 6);
    }
  },
  can(K, F) {
    const o = F(0, 0, 0);
    K.arc([o[0], o[2]], 0.1, o[1], o[1] + 0.2, 10, "plain", [0.28, 0.6, 0.42]);
    K.disc([o[0], o[2]], 0.1, o[1] + 0.19, 10, "plain", [0.16, 0.34, 0.25]);
    K.bar(F(0.09, 0.05, 0), F(0.27, 0.24, 0), 0.026, [0.28, 0.6, 0.42]);
    ball(K, F, 0.28, 0.25, 0, 0.035, [0.28, 0.6, 0.42], 0.02);
    for (let i = 0; i < 5; i++)
      K.bar(
        F(-0.1 - sin(i * 0.63) * 0.08, 0.04 + i * 0.032, 0),
        F(-0.1 - sin(i * 0.63 + 0.63) * 0.08, 0.072 + i * 0.032, 0),
        0.016,
        [0.28, 0.6, 0.42],
      );
  },
  /** Three blue eggs in a nest of twigs, the mother beside them. */
  nest(K, F) {
    for (let i = 0; i < 90; i++) {
      const a = dice(i, 1) * 6.28;
      const r = 0.1 + dice(i, 2) * 0.05;
      const y = 0.01 + dice(i, 3) * 0.075;
      const t = a + 0.9 + dice(i, 4) * 0.8;
      const c = [
        [0.5, 0.37, 0.22],
        [0.62, 0.48, 0.3],
        [0.4, 0.29, 0.18],
      ][i % 3];
      K.bar(
        F(cos(a) * r, y, sin(a) * r),
        F(cos(t) * r * 1.1, y + (dice(i, 5) - 0.4) * 0.03, sin(t) * r * 1.1),
        0.007,
        c,
      );
    }
    const o = F(0, 0, 0);
    K.disc([o[0], o[2]], 0.11, o[1] + 0.015, 10, "vine", [0.95, 0.75, 0.5]);
    for (const [x, z] of [
      [-0.03, -0.02],
      [0.035, -0.015],
      [0.002, 0.038],
    ])
      ball(K, F, x, 0.045, z, 0.024, [0.5, 0.82, 0.86], 0.032, 0.024);
    const B = [0.52, 0.42, 0.34];
    ball(K, F, 0.2, 0.09, 0.02, 0.05, B, 0.045, 0.04);
    ball(K, F, 0.165, 0.145, 0.02, 0.03, B);
    ball(K, F, 0.13, 0.142, 0.02, 0.014, [0.95, 0.7, 0.2], 0.007, 0.007, 5);
    for (const e of [-1, 1]) {
      ball(K, F, 0.15, 0.152, 0.02 + e * 0.022, 0.006, DARK);
      K.bar(F(0.2, 0.05, 0.02 + e * 0.015), F(0.2, 0, 0.02 + e * 0.02), 0.006, [0.9, 0.6, 0.2]);
    }
    ball(K, F, 0.205, 0.075, 0.05, 0.03, [0.85, 0.45, 0.28], 0.03, 0.02);
    K.bar(F(0.24, 0.09, 0.02), F(0.32, 0.12, 0.02), 0.03, [0.4, 0.32, 0.26]);
  },
  cat(K, F) {
    const c = [0.88, 0.58, 0.28];
    ball(K, F, 0, 0.09, 0, 0.2, c, 0.09, 0.13, 10);
    ball(K, F, 0.16, 0.1, 0.09, 0.075, c, 0.065, 0.07);
    for (const e of [-1, 1])
      K.tri(
        F(0.16 + e * 0.05 - 0.022, 0.15, 0.09),
        F(0.16 + e * 0.05 + 0.022, 0.15, 0.09),
        F(0.16 + e * 0.055, 0.2, 0.09),
        F.n(0, 0.4, 1),
        "plain",
        c,
      );
    for (let i = 0; i < 9; i++) {
      const a = 2.4 + i * 0.3;
      ball(K, F, cos(a) * 0.2, 0.04, sin(a) * 0.17, 0.026, i % 3 === 2 ? [0.97, 0.9, 0.8] : c, 0.026, 0.03, 6);
    }
    for (let i = -1; i < 3; i++)
      box(K, F, i * 0.065 - 0.05, 0.165 - Math.abs(i) * 0.012, 0, 0.022, 0.012, 0.13, [0.7, 0.4, 0.18]);
  },
  /** A line with small clothes on it, 4 m long. */
  laundry(K, F) {
    for (const x of [-2, 2]) {
      K.bar(F(x, 0, 0), F(x, 1.75, 0), 0.05, STEEL);
      K.bar(F(x, 1.75, -0.25), F(x, 1.75, 0.25), 0.04, STEEL);
    }
    K.bar(F(-2, 1.74, 0), F(2, 1.74, 0), 0.012, [0.9, 0.9, 0.9]);
    let x = -1.75;
    for (let i = 0; x < 1.6; i++) {
      const w = [0.34, 0.5, 0.26, 0.7][i % 4];
      const h = [0.42, 0.34, 0.5, 0.62][i % 4];
      const c = BRIGHT[(i * 5 + 2) % 6];
      const S = (u, v) => F(x + u, 1.74 - v, sin(u * 5 + i) * 0.03 * v * 4);
      for (const s of [-1, 1]) {
        const n = F.n(0, 0, s);
        K.face(S(0, h), S(w, h), S(w, 0), S(0, 0), n, "cloth", c);
        if (i % 4 === 0)
          for (const [a, b] of [
            [-0.11, 0],
            [w, w + 0.11],
          ])
            K.face(S(a, 0.17), S(b, 0.17), S(b, 0.02), S(a, 0.02), n, "cloth", c); // sleeves
      }
      for (const u of [0.03, w - 0.03]) box(K, F, x + u, 1.71, 0, 0.014, 0.06, 0.02, PINE);
      x += w + 0.2;
    }
  },
  /** What waits to be washed. u = the middle of the sink on its counter, its top at 0.9. */
  dishes(K, F, k) {
    box(K, F, 0, 0.901, 0, 0.56, 0.006, 0.4, [0.75, 0.77, 0.78]);
    box(K, F, 0, 0.907, 0, 0.46, 0.004, 0.31, [0.42, 0.44, 0.46]);
    const o = F(0, 0, 0);
    const plate = (x, z, y, r, c, lean = 0) => {
      for (let i = 0; i < 10; i++) {
        const [a, b] = [(i / 10) * 6.2832, ((i + 1) / 10) * 6.2832];
        const P = (t, q) => F(x + cos(t) * q, y + sin(t) * q * lean + (q === r ? 0.014 : 0), z + sin(t) * q);
        K.face(P(a, r), P(b, r), P(b, r * 0.55), P(a, r * 0.55), F.n(0, 1, 0), "plain", c);
        K.tri(
          P(a, r * 0.55),
          P(b, r * 0.55),
          F(x, y, z),
          F.n(0, 1, 0),
          "plain",
          c.map((v) => v * 0.94),
        );
      }
    };
    for (let i = 0; i < 6; i++)
      plate(
        -0.1 + dice(i, k) * 0.03,
        0.02 - dice(k, i) * 0.03,
        0.915 + i * 0.022,
        0.115,
        i % 2 ? [0.97, 0.97, 0.95] : BRIGHT[(i + k) % 6],
      );
    plate(0.13, -0.06, 1, 0.1, [0.6, 0.8, 0.9], 0.8);
    for (const [x, z, c] of [
      [0.15, 0.09, BRIGHT[0]],
      [0.05, 0.13, BRIGHT[1]],
    ]) {
      const q = F(x, 0, z);
      K.arc([q[0], q[2]], 0.035, o[1] + 0.91, o[1] + 1.0, 8, "plain", c);
      K.disc([q[0], q[2]], 0.03, o[1] + 0.985, 8, "plain", [0.3, 0.2, 0.12]);
    }
    for (let i = 0; i < 7; i++)
      K.bar(
        F(0.17 + i * 0.008, 0.93, -0.02 + i * 0.01),
        F(0.12 + dice(i, 7) * 0.12, 1.07, -0.1 + dice(i, 8) * 0.12),
        0.008,
        STEEL,
      );
    const pan = F(-0.42, 0, 0.02);
    K.arc([pan[0], pan[2]], 0.13, o[1] + 0.905, o[1] + 0.96, 12, "plain", DARK, 0, 6.28319, 0.145);
    K.disc([pan[0], pan[2]], 0.13, o[1] + 0.92, 12, "plain", [0.22, 0.22, 0.23]);
    K.bar(F(-0.3, 0.95, 0.06), F(-0.12, 0.98, 0.2), 0.022, DARK);
    for (let i = 0; i < 26; i++)
      ball(
        K,
        F,
        -0.2 + dice(i, 11) * 0.4,
        0.925 + dice(i, 12) * 0.05,
        -0.13 + dice(i, 13) * 0.27,
        0.012 + dice(i, 14) * 0.02,
        W,
        undefined,
        undefined,
        5,
      ); // foam
    // the tap, and a yellow sponge
    K.bar(F(0, 0.9, -0.22), F(0, 1.18, -0.22), 0.028, STEEL);
    K.bar(F(0, 1.18, -0.22), F(0, 1.18, -0.06), 0.026, STEEL);
    box(K, F, 0.34, 0.9, 0.05, 0.1, 0.03, 0.07, BRIGHT[1]);
  },
};

/** A swing for a one-year-old, hung from y = 0 downwards; it moves, so it is a mesh of its own. */
export function babySwing(K, F) {
  const L = 1.55;
  for (const x of [-0.17, 0.17])
    for (const z of [-0.12, 0.12])
      K.bar(F(x, 0, z * 0.2), F(x * 0.9, -L + 0.2, z), 0.018, x > 0 ? BRIGHT[1] : BRIGHT[3]);
  box(K, F, 0, -L - 0.03, 0, 0.32, 0.04, 0.28, BRIGHT[0]);
  box(K, F, 0, -L, -0.13, 0.32, 0.26, 0.03, BRIGHT[2]);
  for (const x of [-0.15, 0.15]) box(K, F, x, -L, 0, 0.03, 0.17, 0.26, BRIGHT[1]);
  box(K, F, 0, -L + 0.13, 0.13, 0.32, 0.045, 0.035, BRIGHT[3]);
  K.bar(F(0, -L, 0.12), F(0, -L + 0.14, 0.13), 0.04, BRIGHT[5]);
  for (let i = 0; i < 5; i++) ball(K, F, -0.1 + i * 0.05, -L + 0.155, 0.155, 0.017, BRIGHT[(i + 1) % 6]); // beads to play with
  const T = Object.assign((x, y, z) => F(x, y - L + 0.01, z - 0.02), { n: F.n });
  BITS.teddy(K, T, 1); // somebody has to sit in it
}
