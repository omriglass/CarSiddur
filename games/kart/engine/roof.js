// What a car carries on its roof (see spoilers.js for T, D, G).
import { rgb } from "./mesh.js";
import {
  CARBON,
  DARKSTEEL,
  LAMP,
  SOFT,
  STEEL,
  TAU,
  W,
  lamp,
  pipes,
  seeded,
  slab,
  spike,
  tube,
  tyre,
} from "./shapes.js";

/** The middle of the roof, and its front edge, in centimetres behind the nose. */
export const ROOF = { mazda2: [255, 200], p2008: [270, 195], megane: [270, 215], focus: [300, 205], arkana: [275, 205], combo: [290, 175], tiggo8: [300, 200], susita: [235, 160] }; // prettier-ignore
const top = (M, id) => {
  const [at, front] = ROOF[id];
  return { at, front, y: M.top(at) + 0.02, z: M.z(at), w: M.half(at) * 0.6 };
};
/** Two bars across, on which everything heavier lies. */
const rack = (D, S, long = 0.45) => {
  for (const e of [-1, 1]) {
    tube(D, [-S.w, S.y + 0.05, S.z + e * long], [S.w, S.y + 0.05, S.z + e * long], 0.018, SOFT, 8);
    for (const k of [-1, 1]) D.box(k * S.w * 0.95, S.y - 0.04, S.z + e * long, 0.025, 0.09, 0.035, CARBON);
  }
  return S.y + 0.07;
};
/** Straps over a load: from side to side, h high, half w wide. */
const straps = (D, S, y, h, w, at = [-0.35, 0.35], col = rgb(0xe8542c)) => {
  for (const z of at) for (const P of [[[-w, y - 0.02], [-w, y + h]], [[-w, y + h], [w, y + h]], [[w, y + h], [w, y - 0.02]]]) slab(D, [[...P[0], S.z + z - 0.02], [...P[0], S.z + z + 0.02], [...P[1], S.z + z + 0.02], [...P[1], S.z + z - 0.02]], 0.012, col); // prettier-ignore
};

export const ROOFS = {
  melon({ D, M, id }) {
    const S = top(M, id);
    const w = S.w * 0.77;
    for (const [x, z, a, b] of [[0, 0.42, w, 0.02], [0, -0.42, w, 0.02], [w, 0, 0.02, 0.42], [-w, 0, 0.02, 0.42]]) for (const h of [0.03, 0.13]) D.box(x, S.y + h, S.z + z, a, 0.06, b, rgb(0xa9743f)); // prettier-ignore
    for (let i = 0; i < 7; i++) {
      const [x, z] = [((i % 3) - 1) * w * 0.6, S.z + (Math.floor(i / 3) - 0.7) * 0.29];
      const h = S.y + 0.13 + (i > 5 ? 0.18 : 0);
      D.sphere(x, h, z, 0.14, 0.125, 0.165, rgb(0x1e6b2c), 12, 8);
      for (let k = 0; k < 6; k++) {
        const t = (k / 6) * TAU;
        D.sphere(x + Math.cos(t) * 0.05, h + Math.sin(t) * 0.045, z, 0.094, 0.084, 0.162, rgb(0x8ecf5a), 5, 6);
      }
    }
  },
  surf({ D, M, id }) {
    const S = top(M, id);
    const y = S.y + 0.08;
    const n = 14;
    const long = 1.15;
    const wide = (u) => 0.25 * Math.max(0, 1 - Math.abs(u) ** 2.4) ** 0.6;
    const [cream, red] = [rgb(0xfdf6e6), rgb(0xe8542c)];
    for (let k = 0; k < n; k++) {
      const [u, v] = [-1 + (2 * k) / n, -1 + (2 * (k + 1)) / n];
      const h = (q) => y + 0.02 + Math.abs(q) ** 3 * 0.13;
      const P = (q, e, up) => [e * wide(q), h(q) + up, S.z + q * long];
      for (const [a, b, col] of [[-1, -0.25, cream], [-0.25, 0.25, red], [0.25, 1, cream]]) D.quad(P(u, a, 0.03), P(v, a, 0.03), P(v, b, 0.03), P(u, b, 0.03), col, null, [0, 1, 0]); // prettier-ignore
      D.quad(P(u, -1, 0), P(v, -1, 0), P(v, 1, 0), P(u, 1, 0), rgb(0xd8cfb9), null, [0, -1, 0]);
      for (const e of [-1, 1]) D.quad(P(u, e, 0), P(v, e, 0), P(v, e, 0.03), P(u, e, 0.03), red, [0, y + 0.02, S.z]);
    }
    for (const z of [-0.45, 0.45]) D.box(0, y - 0.07, S.z + z, S.w, 0.07, 0.03, CARBON);
    D.box(0, y - 0.13, S.z - long * 0.8, 0.008, 0.16, 0.08, CARBON, 0.008, 0.05, -0.04);
  },
  lights({ D, G, M, id }) {
    const S = top(M, id);
    const [y, z] = [M.top(S.front) + 0.03, M.z(S.front)];
    D.box(0, y - 0.02, z, S.w, 0.11, 0.05, CARBON);
    for (let i = -2; i <= 2; i++) {
      D.cyl(i * S.w * 0.39, y + 0.06, z + 0.05, 0.085, 0.09, SOFT, "z", 0.085, 14);
      lamp(G, i * S.w * 0.39, y + 0.06, z + 0.098, 0.07, LAMP);
    }
  },
  scoop({ T, D, M, id }) {
    const S = top(M, id);
    const [y, z] = [M.top(S.front) - 0.02, M.z(S.front)];
    T.box(0, y, z - 0.22, 0.17, 0.17, 0.26, W, 0.13, 0.17, -0.08);
    D.box(0, y + 0.03, z + 0.035, 0.145, 0.11, 0.008, rgb(0x060607), 0.12, 0.008, -0.01);
  },
  goat({ D, M, id }) {
    const S = top(M, id);
    const [y, z] = [S.y - 0.01, S.z];
    const [fur, dark, horn] = [rgb(0xefe6d6), rgb(0x3a2f28), rgb(0x8a7a62)];
    for (const a of [-1, 1]) for (const b of [-1, 1]) D.cyl(a * 0.09, y + 0.14, z + b * 0.19, 0.026, 0.28, b > 0 ? fur : dark, "y", 0.034, 7); // prettier-ignore
    D.sphere(0, y + 0.38, z, 0.15, 0.15, 0.31, fur, 12, 8);
    D.sphere(0, y + 0.4, z - 0.12, 0.155, 0.13, 0.17, dark, 12, 8);
    tube(D, [0, y + 0.44, z + 0.22], [0, y + 0.68, z + 0.36], 0.065, fur, 8);
    D.sphere(0, y + 0.72, z + 0.42, 0.065, 0.075, 0.13, fur, 10, 7);
    D.sphere(0, y + 0.69, z + 0.53, 0.04, 0.04, 0.035, dark, 7, 5);
    D.cyl(0, y + 0.6, z + 0.5, 0.004, 0.12, dark, "y", 0.022, 6); // the beard
    for (const e of [-1, 1]) {
      tube(D, [e * 0.035, y + 0.78, z + 0.39], [e * 0.06, y + 0.92, z + 0.3], 0.016, horn, 6);
      D.sphere(e * 0.1, y + 0.73, z + 0.36, 0.055, 0.018, 0.028, fur, 6, 4);
      D.sphere(e * 0.055, y + 0.745, z + 0.47, 0.012, 0.012, 0.012, rgb(0x0a0a0a), 6, 4);
    }
    tube(D, [0, y + 0.45, z - 0.28], [0, y + 0.56, z - 0.34], 0.022, dark, 6);
  },
  /** One of the round cars that hang over the slope of the Carmel. */
  cable({ D, G, M, id }) {
    const S = top(M, id);
    const y = rack(D, S, 0.3);
    const [red, cream] = [rgb(0xd8481e), rgb(0xf3ead6)];
    const [R0, h] = [0.37, y + 0.36];
    const n = 18;
    const P = (i, v) => {
      const a = (i / n) * TAU;
      return [Math.cos(a) * Math.cos(v) * R0, h + Math.sin(v) * R0, S.z + Math.sin(a) * Math.cos(v) * R0];
    };
    const rows = [[-1.5708, -0.75, red], [-0.75, -0.28, red], [-0.28, -0.16, cream], [-0.16, 0.62, null], [0.62, 0.74, cream], [0.74, 1.15, red], [1.15, 1.5708, red]]; // prettier-ignore
    for (const [a, b, col] of rows) {
      const m = Math.ceil((b - a) / 0.2);
      for (let k = 0; k < m; k++) {
        const [u, v] = [a + ((b - a) * k) / m, a + ((b - a) * (k + 1)) / m];
        for (let i = 0; i < n; i++) D.quad(P(i, u), P(i + 1, u), P(i + 1, v), P(i, v), col || (i % 3 ? rgb(0x26394a) : cream), [0, h, S.z]); // prettier-ignore
      }
    }
    pipes(D, [[0, h + R0 - 0.02, S.z], [0, h + R0 + 0.1, S.z], [0.12, h + R0 + 0.16, S.z], [0.12, h + R0 + 0.24, S.z]], 0.025, STEEL, 8); // prettier-ignore
    for (const z of [-0.09, 0.09]) D.cyl(0.12, h + R0 + 0.24, S.z + z, 0.06, 0.03, SOFT, "x", 0.06, 12);
    tube(D, [0.12, h + R0 + 0.31, S.z - 0.6], [0.12, h + R0 + 0.31, S.z + 0.6], 0.012, DARKSTEEL, 6);
    lamp(G, 0, h - 0.3, S.z + R0 - 0.1, 0.045, LAMP);
  },
  /** He comes down from the wadi at night, and by now he knows the bins of Hadar by name. */
  boar({ D, M, id }) {
    const S = top(M, id);
    const [y, z] = [S.y - 0.01, S.z];
    const [fur, dark, snout, tusk] = [rgb(0x5a4636), rgb(0x2c211a), rgb(0x8d6a58), rgb(0xf4ead2)];
    for (const a of [-1, 1]) for (const b of [-1, 1]) D.cyl(a * 0.11, y + 0.1, z + b * 0.2, 0.03, 0.2, dark, "y", 0.045, 7); // prettier-ignore
    D.sphere(0, y + 0.34, z - 0.03, 0.19, 0.19, 0.34, fur, 14, 9);
    D.sphere(0, y + 0.4, z + 0.14, 0.17, 0.18, 0.2, fur, 12, 8);
    D.sphere(0, y + 0.37, z + 0.34, 0.12, 0.12, 0.17, fur, 12, 8);
    D.cyl(0, y + 0.32, z + 0.5, 0.055, 0.14, snout, "z", 0.075, 10);
    for (const e of [-1, 1]) {
      D.sphere(e * 0.022, y + 0.325, z + 0.572, 0.012, 0.015, 0.006, dark, 5, 4);
      spike(D, [e * 0.06, y + 0.29, z + 0.48], [e * 0.35, 0.9, 0.25], 0.09, 0.014, tusk);
      spike(D, [e * 0.09, y + 0.47, z + 0.28], [e * 0.4, 0.9, -0.15], 0.11, 0.035, dark);
      D.sphere(e * 0.075, y + 0.43, z + 0.44, 0.014, 0.014, 0.012, rgb(0x0a0a0a), 6, 4);
    }
    // the bristles on his back
    for (let k = 0; k < 11; k++) spike(D, [0, y + 0.55 - Math.abs(k - 7) * 0.012, z + 0.26 - k * 0.055], [((k % 3) - 1) * 0.25, 1, -0.45], 0.1, 0.022, dark); // prettier-ignore
    pipes(
      D,
      [
        [0, y + 0.4, z - 0.36],
        [0.03, y + 0.45, z - 0.41],
        [0, y + 0.5, z - 0.4],
      ],
      0.012,
      dark,
      5,
    );
  },
  bags({ D, M, id }) {
    // everything for a week, although one goes for two days
    const S = top(M, id);
    const y = rack(D, S);
    for (const [x, z, a, h, b, c] of [
      [-0.24, 0.3, 0.2, 0.18, 0.3, 0x2f5fa8],
      [0.22, 0.32, 0.19, 0.24, 0.26, 0xc4342c],
      [-0.2, -0.32, 0.22, 0.26, 0.24, 0x7a4a2c],
      [0.24, -0.26, 0.17, 0.16, 0.3, 0x3b7a3f],
      [-0.2, 0.28, 0.16, 0.14, 0.22, 0xe0a526, 0.19],
    ]) {
      // prettier-ignore
      const up = y + (c === 0xe0a526 ? 0.19 : 0);
      D.box(x, up, S.z + z, a, h, b, rgb(c), a * 0.96, b * 0.96);
      D.box(x, up + h, S.z + z, 0.06, 0.018, 0.012, SOFT);
      for (const e of [-1, 1]) D.box(x + e * a * 0.6, up, S.z + z, 0.012, h + 0.008, b * 1.01, rgb(0x2a2420));
    }
    D.cyl(0.25, y + 0.22, S.z - 0.28, 0.09, 0.5, rgb(0x8c9a5a), "z", 0.09, 12);
    straps(D, S, y, 0.36, 0.45, [0.06, 0.52], rgb(0x202225));
  },
  bike({ T, D, M, id }) {
    const S = top(M, id);
    const y = rack(D, S) + 0.32;
    const wheel = (z) => {
      const n = 26;
      const at = (k) => [0, y + Math.sin((k / n) * TAU) * 0.31, z + Math.cos((k / n) * TAU) * 0.31];
      for (let k = 0; k < n; k++) tube(D, at(k), at(k + 1), 0.017, SOFT, 6);
      for (let k = 0; k < 9; k++) tube(D, [0, y, z], at((k * n) / 9), 0.003, STEEL, 4);
      D.cyl(0, y, z, 0.03, 0.09, STEEL, "x", 0.03, 8);
    };
    const [a, b] = [S.z + 0.5, S.z - 0.5];
    wheel(a);
    wheel(b);
    const [head, seat, crank] = [[0, y + 0.42, a - 0.14], [0, y + 0.4, b + 0.3], [0, y - 0.02, S.z - 0.06]]; // prettier-ignore
    for (const [p, q] of [[head, [0, y, a]], [head, seat], [head, crank], [seat, crank], [seat, [0, y, b]], [crank, [0, y, b]]]) tube(D, p, q, 0.019, rgb(0xc4161c), 8); // prettier-ignore
    pipes(D, [[-0.24, y + 0.52, a - 0.2], [-0.06, y + 0.54, a - 0.12], [0.06, y + 0.54, a - 0.12], [0.24, y + 0.52, a - 0.2]], 0.013, SOFT, 6); // prettier-ignore
    tube(D, head, [0, y + 0.54, a - 0.16], 0.014, STEEL);
    D.box(0, y + 0.47, b + 0.27, 0.06, 0.045, 0.13, rgb(0x2a2420), 0.035, 0.12);
    tube(D, seat, [0, y + 0.48, b + 0.27], 0.012, STEEL);
    D.cyl(0.03, y - 0.02, S.z - 0.06, 0.09, 0.012, STEEL, "x", 0.09, 14);
    for (const e of [-1, 1]) tube(D, [e * 0.05, y - 0.02, S.z - 0.06], [e * 0.07, y - 0.02 - e * 0.13, S.z + 0.0], 0.01, STEEL, 5); // prettier-ignore
    T.box(0, S.y, S.z, 0.001, 0.001, 0.001, W);
  },
  mattress({ D, M, id }) {
    // held by a rope and by hope
    const S = top(M, id);
    const y = S.y + 0.03;
    const [n, w, l] = [12, S.w * 1.35, 1.02];
    const sag = (u, v) => y + Math.abs(v) ** 3 * -0.09 + Math.sin(v * 9) * 0.008 - Math.abs(u) ** 4 * 0.05;
    const at = (i, j, h) => {
      const [u, v] = [-1 + (2 * i) / 6, -1 + (2 * j) / n];
      return [u * w, sag(u, v) + h + (h ? Math.cos(i * 3.1) * Math.cos(j * 3.1) * 0.012 : 0), S.z + v * l];
    };
    const [a, b] = [rgb(0xf3efe6), rgb(0xa9c3dd)];
    for (let i = 0; i < 6; i++) for (let j = 0; j < n; j++) D.quad(at(i, j, 0.17), at(i + 1, j, 0.17), at(i + 1, j + 1, 0.17), at(i, j + 1, 0.17), i % 2 ? a : b, null, [0, 1, 0]); // prettier-ignore
    for (let j = 0; j < n; j++) for (const i of [0, 6]) D.quad(at(i, j, 0), at(i, j + 1, 0), at(i, j + 1, 0.17), at(i, j, 0.17), a, null, [i ? 1 : -1, 0, 0]); // prettier-ignore
    for (let i = 0; i < 6; i++) for (const j of [0, n]) D.quad(at(i, j, 0), at(i + 1, j, 0), at(i + 1, j, 0.17), at(i, j, 0.17), a, null, [0, 0, j ? 1 : -1]); // prettier-ignore
    const rope = rgb(0x3f8f4a);
    for (const z of [-0.45, 0.42]) pipes(D, [[-w * 0.92, y - 0.1, S.z + z], [-w * 1.01, y + 0.13, S.z + z], [0, y + 0.19, S.z + z + 0.04], [w * 1.01, y + 0.13, S.z + z], [w * 0.92, y - 0.1, S.z + z]], 0.012, rope, 6); // prettier-ignore
  },
  boiler({ D, M, id }) {
    // the sun heats it on the way
    const S = top(M, id);
    const y = rack(D, S);
    const [a, b] = [S.z + 0.5, S.z - 0.22];
    const w = S.w * 0.95;
    slab(
      D,
      [
        [-w, y + 0.02, a],
        [w, y + 0.02, a],
        [w, y + 0.36, b],
        [-w, y + 0.36, b],
      ],
      0.07,
      rgb(0xb9c0c4),
    );
    const p = (u, v) => [u * w * 0.93, y + 0.062 + 0.34 * v, a + 0.004 + (b - a) * v];
    slab(D, [p(-1, 0.04), p(1, 0.04), p(1, 0.96), p(-1, 0.96)], 0.012, rgb(0x15283f));
    for (let i = -3; i <= 3; i++) tube(D, p(i / 3.6, 0.06), p(i / 3.6, 0.94), 0.008, rgb(0x2f5a86), 5);
    D.cyl(0, y + 0.5, b - 0.12, 0.19, w * 1.8, rgb(0xf0efe9), "x", 0.19, 20);
    for (const e of [-1, 1]) {
      D.sphere(e * w * 0.9, y + 0.5, b - 0.12, 0.04, 0.188, 0.188, rgb(0xd9d8d2), 14, 8);
      for (const z of [0, -0.24]) tube(D, [e * w * 0.7, y, b + z], [e * w * 0.7, y + 0.36, b + z], 0.014, STEEL);
      pipes(D, [[e * w * 0.97, y + 0.5, b - 0.12], [e * w * 1.05, y + 0.4, b], [e * w * 1.0, y + (e > 0 ? 0.36 : 0.06), e > 0 ? b + 0.04 : a - 0.04]], 0.013, rgb(0xb5713c), 6); // prettier-ignore
    }
  },
  tyres({ D, M, id }) {
    const S = top(M, id);
    const y = rack(D, S);
    for (const [x, h, z] of [[-0.02, 0.1, 0.36], [0.03, 0.3, 0.34], [0, 0.1, -0.34]]) tyre(D, [x, y + h, S.z + z], 0.33, 0.2, "y"); // prettier-ignore
    for (const e of [-1, 1]) {
      D.box(e * 0.17, y + 0.2, S.z - 0.36, 0.11, 0.3, 0.07, rgb(e > 0 ? 0x4d5b32 : 0xb3271f));
      D.box(e * 0.17, y + 0.5, S.z - 0.36, 0.05, 0.03, 0.022, SOFT);
      slab(D, [[e * 0.17 - 0.09, y + 0.24, S.z - 0.44], [e * 0.17 - 0.07, y + 0.22, S.z - 0.44], [e * 0.17 + 0.09, y + 0.46, S.z - 0.44], [e * 0.17 + 0.07, y + 0.48, S.z - 0.44]], 0.01, SOFT); // prettier-ignore
    }
    tube(D, [-S.w * 0.8, y + 0.02, S.z + 0.02], [S.w * 0.6, y + 0.05, S.z + 0.0], 0.014, rgb(0x9a6a3c), 6); // a shovel
    slab(D, [[S.w * 0.6, y + 0.03, S.z - 0.09], [S.w * 0.95, y + 0.05, S.z - 0.08], [S.w * 0.95, y + 0.05, S.z + 0.09], [S.w * 0.6, y + 0.03, S.z + 0.1]], 0.012, DARKSTEEL); // prettier-ignore
  },
  tent({ D, M, id }) {
    const S = top(M, id);
    const y = rack(D, S, 0.5);
    const w = S.w * 1.15;
    D.box(0, y, S.z, w, 0.09, 0.72, rgb(0x2a2d31));
    const [a, b] = [y + 0.09, y + 0.78];
    const [c1, c2] = [rgb(0xcf7a2a), rgb(0xe9d9b4)];
    const P = [
      [-w, a, S.z + 0.72],
      [w, a, S.z + 0.72],
      [w, a, S.z - 0.72],
      [-w, a, S.z - 0.72],
    ];
    const [f, k] = [
      [0, b, S.z + 0.36],
      [0, b, S.z - 0.42],
    ];
    const c = [0, a + 0.2, S.z];
    D.quad(P[1], P[2], k, f, c1, c);
    D.quad(P[0], P[3], k, f, c1, c);
    D.tri(P[0], P[1], f, c2, c);
    D.tri(P[2], P[3], k, c2, c);
    const at = (x, h) => [x * w, a + h * (b - a), S.z + 0.725 - h * 0.36];
    D.quad(at(-0.35, 0.02), at(0.35, 0.02), at(0.06, 0.72), at(-0.06, 0.72), rgb(0x1a1512), null, [0, 0.3, 1]);
    for (const e of [-1, 1]) tube(D, [e * w, a, S.z + 0.72], f, 0.012, STEEL, 5);
    tube(D, f, k, 0.014, STEEL, 6);
    for (const e of [-1, 1]) tube(D, [w + 0.03, y - 0.5, S.z + e * 0.13 - 0.2], [w + 0.03, y + 0.05, S.z + e * 0.13 - 0.2], 0.012, STEEL, 5); // prettier-ignore
    for (let i = 0; i < 4; i++) tube(D, [w + 0.03, y - 0.42 + i * 0.13, S.z - 0.33], [w + 0.03, y - 0.42 + i * 0.13, S.z - 0.07], 0.01, STEEL, 5); // prettier-ignore
  },
  taxi({ D, G, M, id }) {
    const S = top(M, id);
    const z = M.z(S.at - 30);
    const y = M.top(S.at - 30);
    D.box(0, y - 0.01, z, 0.3, 0.03, 0.09, SOFT);
    D.box(0, y + 0.02, z, 0.28, 0.16, 0.075, rgb(0xf5c211), 0.25, 0.05);
    for (const e of [-1, 1]) {
      G.box(0, y + 0.05, z + e * 0.07, 0.17, 0.085, 0.004, [2.6, 2.5, 2.1], 0.165, 0.004, e * -0.012);
      for (let i = 0; i < 12; i++) for (const k of [0, 1]) if ((i + k) % 2) D.box(-0.253 + i * 0.046, y + 0.022 + k * 0.012, z + e * 0.077, 0.023, 0.012, 0.002, rgb(0x101113)); // prettier-ignore
    }
  },
  disco({ D, G, M, id }) {
    const S = top(M, id);
    const [y, R] = [S.y + 0.42, 0.27];
    tube(D, [0, S.y - 0.04, S.z], [0, y - R, S.z], 0.03, DARKSTEEL, 10);
    D.cyl(0, S.y + 0.01, S.z, 0.15, 0.05, SOFT, "y", 0.1, 16);
    const [n, m] = [18, 10];
    const r = seeded(3);
    const at = (i, j) => {
      const [a, b] = [(i / n) * TAU, (j / m) * Math.PI];
      return [Math.sin(b) * Math.cos(a) * R, y + Math.cos(b) * R, S.z + Math.sin(b) * Math.sin(a) * R];
    };
    const tones = [[2.4, 0.6, 1.8], [0.6, 1.9, 2.6], [2.6, 2.2, 0.7], [2.5, 2.5, 2.6]]; // prettier-ignore
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const lit = r() < 0.2;
      const g = 0.45 + r() * 0.5;
      (lit ? G : D).quad(at(i + 0.06, j + 0.06), at(i + 0.94, j + 0.06), at(i + 0.94, j + 0.94), at(i + 0.06, j + 0.94), lit ? tones[Math.floor(r() * 4)] : [g, g, g * 1.05], [0, y, S.z]);
    } // prettier-ignore
    D.sphere(0, y, S.z, R * 0.975, R * 0.975, R * 0.975, rgb(0x2a2d33), 16, 10);
  },
  falafel({ D, M, id }) {
    // half a pita, full
    const S = top(M, id);
    const y = S.y + 0.03;
    const [n, R] = [18, 0.5];
    const pita = rgb(0xe4bd7c);
    const at = (k, x, q = R) => [x, y + 0.03 + Math.sin((k / n) * Math.PI) * -q * 0.0 + (1 - Math.sin((k / n) * Math.PI)) * q * 0.72, S.z + Math.cos((k / n) * Math.PI) * q]; // prettier-ignore
    for (let k = 0; k < n; k++)
      for (const e of [-1, 1]) {
        const [a, b] = [at(k, e * 0.05), at(k + 1, e * 0.05)];
        const [c, d] = [[e * 0.2, y + 0.42, a[2]], [e * 0.2, y + 0.42, b[2]]]; // prettier-ignore
        const mid = [e * 0.21, y + 0.22, (a[2] + b[2]) / 2];
        D.quad(a, b, [mid[0], Math.max(mid[1], b[1]), b[2]], [mid[0], Math.max(mid[1], a[1]), a[2]], pita, [0, y + 0.3, S.z]); // prettier-ignore
        D.quad([mid[0], Math.max(mid[1], a[1]), a[2]], [mid[0], Math.max(mid[1], b[1]), b[2]], d, c, k % 5 === 2 ? rgb(0xc98f4c) : pita, [0, y + 0.3, S.z]); // prettier-ignore
        if (e > 0) D.quad(a, b, at(k + 1, -0.05), at(k, -0.05), pita, null, [0, -1, 0]);
      }
    const r = seeded(12);
    for (let i = 0; i < 7; i++) D.sphere((r() - 0.5) * 0.14, y + 0.44 + r() * 0.06, S.z - 0.38 + i * 0.125, 0.105, 0.1, 0.105, i % 2 ? rgb(0x8a5320) : rgb(0x9b6428), 9, 7); // prettier-ignore
    for (let i = 0; i < 9; i++) D.sphere((r() - 0.5) * 0.26, y + 0.41, S.z - 0.42 + i * 0.105, 0.05, 0.035, 0.06, i % 3 ? rgb(0x58a63a) : rgb(0xd6362a), 6, 4); // prettier-ignore
    for (let i = 0; i < 5; i++) D.sphere((r() - 0.5) * 0.12, y + 0.535, S.z - 0.3 + i * 0.15, 0.045, 0.018, 0.075, rgb(0xf1e6c6), 7, 4); // prettier-ignore
  },
  sukka({ D, M, id }) {
    const S = top(M, id);
    const y = rack(D, S, 0.5);
    const [w, l, h] = [S.w * 1.02, 0.56, 0.62];
    const wood = rgb(0xb98a4e);
    D.box(0, y, S.z, w, 0.03, l, wood);
    for (const a of [-1, 1]) for (const b of [-1, 1]) tube(D, [a * w * 0.96, y, S.z + b * l * 0.96], [a * w * 0.96, y + h, S.z + b * l * 0.96], 0.02, wood, 6); // prettier-ignore
    const cloth = [rgb(0xf4efe0), rgb(0x3f7fd0)];
    for (let i = 0; i < 8; i++) {
      const [a, b] = [-l + (2 * l * i) / 8, -l + (2 * l * (i + 1)) / 8];
      for (const e of [-1, 1]) slab(D, [[e * w * 0.97, y + 0.03, S.z + a], [e * w * 0.97, y + 0.03, S.z + b], [e * w * 0.97, y + h * 0.9, S.z + b], [e * w * 0.97, y + h * 0.9, S.z + a]], 0.008, cloth[i % 2]); // prettier-ignore
    }
    for (let i = 0; i < 6; i++) slab(D, [[-w + (w * i) / 3, y + 0.03, S.z - l * 0.97], [-w + (w * (i + 1)) / 3, y + 0.03, S.z - l * 0.97], [-w + (w * (i + 1)) / 3, y + h * 0.9, S.z - l * 0.97], [-w + (w * i) / 3, y + h * 0.9, S.z - l * 0.97]], 0.008, cloth[i % 2]); // prettier-ignore
    const r = seeded(9);
    // palm leaves on top, and a chain of paper rings
    for (let i = 0; i < 22; i++) {
      const [x, z, a] = [(r() - 0.5) * 2 * w, S.z + (r() - 0.5) * 2 * l, r() * TAU];
      const [c, s] = [Math.cos(a) * 0.36, Math.sin(a) * 0.36];
      const q = y + h + 0.01 + r() * 0.05;
      slab(D, [[x - c, q - 0.03, z - s], [x - s * 0.13, q, z + c * 0.13], [x + c, q - 0.04, z + s], [x + s * 0.13, q, z - c * 0.13]], 0.008, i % 3 ? rgb(0x3f7a35) : rgb(0x7f9a45)); // prettier-ignore
    }
    for (let i = 0; i < 10; i++) {
      const u = (i + 0.5) / 10;
      D.sphere(-w * 0.9 + u * w * 1.8, y + h * 0.88 - Math.sin(u * Math.PI) * 0.12, S.z + l * 0.95, 0.03, 0.03, 0.03, rgb([0xe8542c, 0xffc23a, 0x3fae5a, 0x3f7fd0, 0xf06aa8][i % 5]), 7, 5); // prettier-ignore
    }
  },
  hens({ D, M, id }) {
    const S = top(M, id);
    const y = rack(D, S);
    const [w, l] = [S.w * 0.9, 0.46];
    const wood = rgb(0xa9743f);
    D.box(0, y, S.z, w, 0.03, l, wood);
    for (const h of [0.03, 0.36]) for (const e of [-1, 1]) {
      D.box(e * w, y + h, S.z, 0.02, 0.03, l, wood);
      D.box(0, y + h, S.z + e * l, w, 0.03, 0.02, wood);
    } // prettier-ignore
    for (let i = 0; i <= 9; i++) for (const e of [-1, 1]) {
      tube(D, [e * w, y + 0.03, S.z - l + (2 * l * i) / 9], [e * w, y + 0.37, S.z - l + (2 * l * i) / 9], 0.006, STEEL, 4);
      if (i % 2) tube(D, [-w + (2 * w * i) / 9, y + 0.03, S.z + e * l], [-w + (2 * w * i) / 9, y + 0.37, S.z + e * l], 0.006, STEEL, 4); // prettier-ignore
    } // prettier-ignore
    const hen = (x, h, z, e, c) => {
      D.sphere(x, y + h + 0.12, z, 0.085, 0.09, 0.125, c, 10, 7);
      D.sphere(x, y + h + 0.17, z - e * 0.13, 0.03, 0.085, 0.05, c, 7, 5);
      tube(D, [x, y + h + 0.16, z + e * 0.07], [x, y + h + 0.27, z + e * 0.12], 0.036, c, 7);
      D.sphere(x, y + h + 0.29, z + e * 0.125, 0.038, 0.04, 0.043, c, 8, 6);
      D.sphere(x, y + h + 0.335, z + e * 0.12, 0.01, 0.028, 0.032, rgb(0xd6241f), 6, 4);
      spike(D, [x, y + h + 0.285, z + e * 0.16], [0, -0.1, e], 0.045, 0.014, rgb(0xe0a526));
      for (const k of [-1, 1])
        D.sphere(x + k * 0.034, y + h + 0.298, z + e * 0.14, 0.007, 0.007, 0.007, rgb(0x0a0a0a), 5, 3);
    };
    hen(-0.2, 0.01, S.z + 0.18, 1, rgb(0xf4efe4));
    hen(0.18, 0.01, S.z + 0.05, -1, rgb(0x9a5426));
    hen(-0.12, 0.01, S.z - 0.24, -1, rgb(0xb8743a));
    hen(0.1, 0.37, S.z + 0.2, 1, rgb(0xf4efe4)); // one has got out
    for (const e of [-1, 1]) D.cyl(0.1 + e * 0.03, y + 0.4, S.z + 0.2, 0.006, 0.07, rgb(0xe0a526), "y", 0.006, 5);
  },
  dish({ D, M, id }) {
    const S = top(M, id);
    const y = S.y + 0.34;
    tube(D, [0, S.y - 0.05, S.z - 0.1], [0, y - 0.08, S.z - 0.1], 0.028, DARKSTEEL, 10);
    const [n, m] = [20, 5];
    const at = (i, j, d) => {
      const [a, q] = [(i / n) * TAU, (j / m) * 0.34];
      const [u, v, k] = [Math.cos(a) * q, Math.sin(a) * q, q * q * 1.15 + d];
      return [u, y + v * 0.75 + k * 0.66, S.z - 0.1 - v * 0.66 + k * 0.75];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const [d, e] of [[0, 1], [-0.014, -1]]) D.quad(at(i, j, d), at(i + 1, j, d), at(i + 1, j + 1, d), at(i, j + 1, d), rgb(0xe9ebec), null, [0, 0.66 * e, 0.75 * e]); // prettier-ignore
    const focus = [0, y + 0.23, S.z + 0.16];
    for (const i of [0, 7, 13]) tube(D, at(i, m, 0), focus, 0.009, STEEL, 5);
    D.sphere(...focus, 0.04, 0.04, 0.04, rgb(0xc4161c), 8, 6);
  },
  crown({ D, G, M, id }) {
    const S = top(M, id);
    const [n, R, y] = [30, 0.42, S.y - 0.02];
    const gold = [rgb(0xf0b929), rgb(0xd8981a)];
    const at = (k, r, h) => [Math.cos((k / n) * TAU) * r, y + h, S.z + Math.sin((k / n) * TAU) * r];
    const peak = (k) => 0.24 + (1 - Math.abs(((k % 6) - 3) / 3)) * -0.02 + (Math.abs((k % 6) - 3) / 3) * 0.0 + (k % 6 === 0 ? 0.24 : k % 6 === 3 ? -0.03 : 0.07); // prettier-ignore
    for (let k = 0; k < n; k++) {
      const [a, b] = [peak(k), peak(k + 1)];
      for (const [r, e] of [
        [R, 1],
        [R - 0.025, -1],
      ]) {
        const m = ((k + 0.5) / n) * TAU;
        D.quad(at(k, r, 0), at(k + 1, r, 0), at(k + 1, r + 0.05, b), at(k, r + 0.05, a), gold[k % 2], null, [Math.cos(m) * e, 0.1, Math.sin(m) * e]); // prettier-ignore
      }
      D.quad(at(k, R + 0.012, 0.0), at(k + 1, R + 0.012, 0.0), at(k + 1, R + 0.018, 0.07), at(k, R + 0.018, 0.07), gold[0], [0, y, S.z]); // prettier-ignore
      if (k % 6 === 0) D.sphere(...at(k, R + 0.05, 0.5), 0.035, 0.035, 0.035, gold[0], 9, 6);
      if (k % 6 === 3) G.sphere(...at(k, R + 0.03, 0.11), 0.035, 0.035, 0.035, [[2.6, 0.2, 0.3], [0.3, 1.2, 2.8], [0.3, 2.4, 0.8]][(k / 3) % 3 | 0], 8, 6); // prettier-ignore
    }
  },
};
