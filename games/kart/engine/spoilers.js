// The spoilers of the garage, by style. Each writes into T (the colour of the car), D (its own colours) and G (shines by itself).
import { rgb } from "./mesh.js";
import { CARBON, DARKSTEEL, ICE, RED, RUST, SOFT, STEEL, TAU, W, chain, foil, lamp, pipes, scrap, seeded, slab, spike, tube } from "./shapes.js"; // prettier-ignore

/** Where a spoiler stands on each body, in centimetres behind the nose: at the end of the roof, or on the lid of the boot. */
export const TAIL = {
  mazda2: [343, "roof"],
  p2008: [356, "roof"],
  megane: [440, "boot"],
  focus: [425, "roof"],
  arkana: [436, "boot"],
  combo: [404, "roof"],
  tiggo8: [420, "roof"],
  susita: [322, "roof"],
};
/** y0 = the sheet it stands on, up() = how much higher it has to be on a boot than on a roof. */
const seat = (M, id) => {
  const [at, on] = TAIL[id];
  const roof = on === "roof";
  return { at, roof, y0: M.top(at), z: M.z(at), half: M.half(at), up: (r, b) => M.top(at) + (roof ? r : b) };
};
const legs = (mb, S, x, y, z, col, t = 0.02) => {
  for (const e of [-1, 1]) slab(mb, [[e * x, S.y0 - 0.05, S.z + 0.02], [e * x, S.y0 - 0.05, S.z - 0.16], [e * x, y, z - 0.16], [e * x, y, z - 0.02]], t, col); // prettier-ignore
};

export const SPOILERS = {
  // ---- clean
  lip({ T, M, id }) {
    const S = seat(M, id);
    foil(T, S.y0 - 0.01, M.z(S.at - 4), S.half * (S.roof ? 0.7 : 0.8), 0.2, 0.035, S.roof ? 0.02 : 0.1, W);
  },
  duck({ T, D, M, id }) {
    const S = seat(M, id);
    const w = S.half * (S.roof ? 0.74 : 0.84);
    const n = 12;
    const row = (u, a) => {
      // up out of the sheet in one curve, a little lower at both ends
      const k = 1 - Math.abs(u) ** 3 * 0.55;
      return [u * w, S.y0 - 0.02 + a * a * (S.roof ? 0.1 : 0.17) * k, S.z + 0.14 - a * 0.32 + u * u * 0.06];
    };
    for (let i = 0; i < n; i++) {
      const [u, v] = [-1 + (2 * i) / n, -1 + (2 * (i + 1)) / n];
      for (let k = 0; k < 5; k++) T.quad(row(u, k / 5), row(v, k / 5), row(v, (k + 1) / 5), row(u, (k + 1) / 5), W, null, [0, 1, 0.5 - k * 0.05]); // prettier-ignore
      const down = (q) => [q[0], S.y0 - 0.06, q[2] + 0.02];
      const [a, b] = [row(u, 1), row(v, 1)];
      T.quad(a, b, down(b), down(a), W, null, [0, 0, -1]);
      D.quad(a, b, [b[0], b[1] + 0.008, b[2] - 0.01], [a[0], a[1] + 0.008, a[2] - 0.01], CARBON, null, [0, 1, 0]);
    }
  },
  // ---- sport
  wing({ T, D, M, id }) {
    const S = seat(M, id);
    const w = S.half * 0.84;
    const [y, z] = [S.up(0.12, 0.2), M.z(S.at - 6)];
    foil(T, y, z, w, 0.25, 0.05, 0.05, W, 0.03);
    legs(D, S, w * 0.6, y + 0.03, z, CARBON);
    for (const e of [-1, 1]) slab(T, [[e * w, y - 0.05, z + 0.03], [e * w, y - 0.05, z - 0.27], [e * w, y + 0.13, z - 0.3], [e * w, y + 0.05, z + 0.01]], 0.02, W); // prettier-ignore
  },
  twin({ T, D, M, id }) {
    const S = seat(M, id);
    const w = M.wide * 0.9;
    const [y, z] = [S.up(0.12, 0.22), M.z(S.at - 4)];
    foil(T, y, z, w, 0.26, 0.045, 0.05, W);
    foil(D, y + 0.2, z - 0.05, w, 0.22, 0.04, 0.06, CARBON);
    legs(D, S, w * 0.55, y + 0.02, z, CARBON);
    for (const e of [-1, 1]) slab(T, [[e * w, y - 0.06, z + 0.04], [e * w, y - 0.06, z - 0.27], [e * w, y + 0.31, z - 0.33], [e * w, y + 0.25, z - 0.03]], 0.02, W); // prettier-ignore
  },
  // ---- rally: high, upright, with fins between
  rally({ T, D, M, id }) {
    const S = seat(M, id);
    const w = S.half * 0.88;
    const [y, z] = [S.up(0.24, 0.36), S.z + 0.02];
    foil(T, y, z, w, 0.34, 0.05, 0.11, W);
    foil(T, y - 0.13, z + 0.03, w * 0.96, 0.18, 0.035, 0.03, W);
    for (const e of [-1, 1]) slab(T, [[e * w, S.y0 - 0.02, z + 0.1], [e * w, S.y0 - 0.02, z - 0.2], [e * w, y + 0.17, z - 0.36], [e * w, y + 0.1, z + 0.02]], 0.024, W); // prettier-ignore
    for (const x of [-0.5, -0.17, 0.17, 0.5]) slab(D, [[x * w, y - 0.12, z + 0.02], [x * w, y - 0.12, z - 0.2], [x * w, y + 0.12, z - 0.33], [x * w, y + 0.02, z]], 0.012, CARBON); // prettier-ignore
  },
  bridge({ T, D, G, M, id }) {
    // a long shelf on six stays, with a lamp for the third brake light
    const S = seat(M, id);
    const w = S.half * 0.8;
    const y = S.up(0.17, 0.27);
    slab(T, [[-w, y, S.z + 0.12], [w, y, S.z + 0.12], [w * 1.04, y + 0.08, S.z - 0.3], [-w * 1.04, y + 0.08, S.z - 0.3]], 0.026, W); // prettier-ignore
    for (const x of [-0.85, -0.5, 0, 0.5, 0.85]) {
      tube(D, [x * w, S.y0 - 0.05, S.z + 0.1], [x * w, y, S.z + 0.04], 0.014, STEEL);
      tube(D, [x * w, S.y0 - 0.05, S.z + 0.02], [x * w, y + 0.04, S.z - 0.16], 0.014, STEEL);
    }
    G.box(0, y + 0.045, S.z - 0.31, w * 0.4, 0.028, 0.008, RED);
  },
  // ---- track: carbon, thin, on tall stays
  gt({ T, D, M, id }) {
    const S = seat(M, id);
    const w = M.wide * 0.98;
    const [y, z] = [S.up(0.24, 0.36), M.z(S.at - 2)];
    foil(D, y, z, w, 0.3, 0.05, 0.09, CARBON);
    foil(T, y + 0.1, z - 0.24, w, 0.1, 0.03, 0.06, W);
    for (const e of [-1, 1]) {
      tube(D, [e * w * 0.5, S.y0 - 0.05, z + 0.06], [e * w * 0.5, y + 0.03, z - 0.1], 0.02, STEEL);
      tube(D, [e * w * 0.5, S.y0 - 0.05, z - 0.14], [e * w * 0.5, y + 0.03, z - 0.14], 0.02, STEEL);
      slab(T, [[e * w, y - 0.12, z + 0.05], [e * w, y - 0.12, z - 0.34], [e * w, y + 0.2, z - 0.37], [e * w, y + 0.1, z + 0.02]], 0.02, W); // prettier-ignore
    }
  },
  swan({ T, D, M, id }) {
    // hangs from two necks that reach over it from above
    const S = seat(M, id);
    const w = M.wide * 1.04;
    const [y, z] = [S.up(0.3, 0.44), S.z - 0.08];
    foil(D, y, z, w, 0.36, 0.045, 0.1, CARBON, 0.04);
    for (const [k, r] of [[0.1, 0.02], [0.17, 0.05]]) foil(D, y + k, z - 0.26 - r, w, 0.1, 0.02, 0.05, SOFT, 0.04); // prettier-ignore
    for (const e of [-1, 1]) {
      const x = e * w * 0.42;
      pipes(D, [[x, S.y0 - 0.05, z + 0.26], [x, y + 0.12, z + 0.2], [x, y + 0.22, z + 0.06], [x, y + 0.16, z - 0.08], [x, y + 0.08, z - 0.12]], 0.024, CARBON); // prettier-ignore
      slab(T, [[e * w, y - 0.1, z + 0.02], [e * w, y - 0.06, z - 0.4], [e * w, y + 0.2, z - 0.42], [e * w, y + 0.06, z + 0.04]], 0.016, W); // prettier-ignore
      slab(D, [[e * w * 1.012, y - 0.09, z - 0.02], [e * w * 1.012, y - 0.05, z - 0.36], [e * w * 1.012, y - 0.02, z - 0.36], [e * w * 1.012, y - 0.06, z - 0.02]], 0.014, CARBON); // prettier-ignore
    }
  },
  // ---- heavy: beams and bolts
  beam({ T, D, M, id }) {
    const S = seat(M, id);
    const w = S.half * 0.92;
    const y = S.up(0.2, 0.3);
    for (const e of [-1, 1]) {
      D.box(e * w * 0.72, S.y0 - 0.04, S.z - 0.02, 0.06, y - S.y0 + 0.05, 0.1, DARKSTEEL, 0.045, 0.08, -0.04);
      slab(D, [[e * w * 0.72 - 0.07, S.y0 + 0.012, S.z + 0.12], [e * w * 0.72 + 0.07, S.y0 + 0.012, S.z + 0.12], [e * w * 0.72 + 0.07, S.y0 + 0.002, S.z - 0.12], [e * w * 0.72 - 0.07, S.y0 + 0.002, S.z - 0.12]], 0.02, DARKSTEEL); // prettier-ignore
    }
    T.box(0, y, S.z - 0.08, w, 0.1, 0.13, W, w * 0.98, 0.09, -0.02);
    for (let i = -4; i <= 4; i++) for (const k of [0.025, 0.075]) D.sphere((i / 4.4) * w, y + k, S.z - 0.212, 0.014, 0.014, 0.01, STEEL, 6, 4); // prettier-ignore
    for (const e of [-1, 1]) D.box(e * w * 0.9, y + 0.1, S.z - 0.1, w * 0.07, 0.02, 0.06, rgb(0xe0a526));
  },
  roll({ D, G, M, id }) {
    // the hoop of a truck, with lamps that look forward
    const S = seat(M, id);
    const w = S.half * 0.82;
    const y = S.up(0.26, 0.5);
    const z = S.z + 0.12;
    const hoop = (dz, dy) => [[-w, S.y0 - 0.06, z + dz], [-w * 0.95, y + dy - 0.1, z + dz * 0.6], [-w * 0.82, y + dy, z + dz * 0.5], [w * 0.82, y + dy, z + dz * 0.5], [w * 0.95, y + dy - 0.1, z + dz * 0.6], [w, S.y0 - 0.06, z + dz]]; // prettier-ignore
    pipes(D, hoop(0, 0), 0.036, SOFT, 10);
    pipes(D, hoop(-0.3, -0.08), 0.03, SOFT, 10);
    for (const e of [-1, 1]) tube(D, [e * w * 0.9, y - 0.03, z], [e * w * 0.9, y - 0.11, z - 0.16], 0.024, SOFT);
    for (const x of [-0.55, -0.19, 0.19, 0.55]) {
      D.cyl(x * w, y + 0.085, z, 0.075, 0.08, SOFT, "z", 0.075, 14);
      lamp(G, x * w, y + 0.085, z + 0.043, 0.062, [2.8, 2.5, 1.8]);
    }
  },
  // ---- future: light, and things that hover
  halo({ T, G, M, id }) {
    const S = seat(M, id);
    const w = S.half * 0.86;
    const [y, h] = [S.up(0.2, 0.27), 0.18];
    const n = 28;
    // one closed ring, flat above and below, round at both ends
    const at = (k, q, dz) => {
      const a = (k / n) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return [Math.sign(c) * Math.abs(c) ** 0.45 * (w - q), y + Math.sign(s) * Math.abs(s) ** 0.7 * (h - q), S.z - 0.06 + dz - Math.abs(c) ** 6 * -0.16]; // prettier-ignore
    };
    for (let k = 0; k < n; k++) {
      const m = at(k + 0.5, 0.014, -0.08);
      const f = (q, d) => [at(k, q, d), at(k + 1, q, d)];
      const [a, b] = [f(0, 0.02), f(0, -0.1)];
      const [c, d] = [f(0.035, 0.02), f(0.035, -0.1)];
      T.quad(a[0], a[1], b[1], b[0], W, m);
      T.quad(c[0], c[1], d[1], d[0], W, m);
      T.quad(a[0], a[1], c[1], c[0], W, null, [0, 0, 1]);
      G.quad(b[0], b[1], d[1], d[0], RED, null, [0, 0, -1]);
    }
  },
  blades({ T, D, G, M, id }) {
    // two fins that stand up and lean towards each other, joined by a line of light
    const S = seat(M, id);
    const w = S.half * 0.84;
    const y = S.up(0.36, 0.46);
    for (const e of [-1, 1]) {
      const P = [[e * w, S.y0 - 0.04, S.z + 0.26], [e * w, S.y0 - 0.06, S.z - 0.16], [e * w * 0.86, y, S.z - 0.36], [e * w * 0.89, y - 0.05, S.z - 0.18]]; // prettier-ignore
      slab(T, P, 0.03, W);
      tube(G, P[1].map((v, k) => v + [0, 0.02, -0.018][k]), P[2].map((v, k) => v + [0, 0, -0.014][k]), 0.011, ICE, 6); // prettier-ignore
      slab(D, [[e * w * 0.95, S.y0 + 0.04, S.z + 0.1], [e * w * 0.95, S.y0 + 0.04, S.z - 0.12], [e * w * 0.62, S.y0 + 0.13, S.z - 0.24], [e * w * 0.62, S.y0 + 0.13, S.z - 0.12]], 0.016, CARBON); // prettier-ignore
    }
    tube(G, [-w * 0.885, y - 0.07, S.z - 0.27], [w * 0.885, y - 0.07, S.z - 0.27], 0.012, ICE, 6);
  },
  // ---- the end of the world: whatever lay about
  scrap({ D, M, id }) {
    const r = seeded(17);
    const S = seat(M, id);
    const w = S.half * 0.95;
    const y = S.up(0.26, 0.38);
    for (const x of [-0.7, -0.62, 0.6, 0.72]) tube(D, [x * w, S.y0 - 0.06, S.z + 0.08 * Math.sign(x + 0.66)], [x * w * 1.05, y + 0.03, S.z - 0.12], 0.016, RUST[2]); // prettier-ignore
    const n = 5;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-w + (2 * w * i) / n - 0.03, -w + (2 * w * (i + 1)) / n + 0.03];
      const h = y + (i % 2) * 0.018;
      scrap(D, r, [
        [a, h, S.z + 0.08],
        [b, h, S.z + 0.08],
        [b, h + 0.12, S.z - 0.28],
        [a, h + 0.12, S.z - 0.28],
      ]);
    }
    for (let i = 0; i < 9; i++) spike(D, [-w + (2 * w * (i + 0.5)) / 9, y + 0.11, S.z - 0.27], [(r() - 0.5) * 0.3, 0.8, -0.6], 0.13 + r() * 0.07, 0.016, STEEL); // prettier-ignore
    chain(D, [-w * 0.64, y - 0.02, S.z - 0.08], [w * 0.62, y - 0.02, S.z - 0.08], 0.1, 22);
  },
  saws({ D, M, id }) {
    const S = seat(M, id);
    const w = S.half * 0.86;
    const y = S.up(0.24, 0.34);
    tube(D, [-w * 1.05, y, S.z - 0.08], [w * 1.05, y, S.z - 0.08], 0.022, DARKSTEEL, 10);
    for (const e of [-1, 1]) {
      pipes(D, [[e * w * 0.6, S.y0 - 0.06, S.z + 0.14], [e * w * 0.6, y, S.z - 0.08], [e * w * 0.6, S.y0 - 0.06, S.z - 0.16]], 0.018, RUST[1]); // prettier-ignore
      spike(D, [e * w * 1.05, y, S.z - 0.08], [e, 0, 0], 0.13, 0.03, STEEL);
    }
    for (const x of [-0.8, -0.27, 0.27, 0.8]) {
      const [N, R] = [16, x * x > 0.3 ? 0.17 : 0.21];
      const c = [x * w, y, S.z - 0.08];
      const p = (k, q, dx) => [c[0] + dx, c[1] + Math.sin((k / N) * TAU) * q, c[2] + Math.cos((k / N) * TAU) * q];
      for (let k = 0; k < N; k++)
        for (const e of [-1, 1]) {
          D.tri([c[0] + e * 0.006, c[1], c[2]], p(k, R * 0.82, e * 0.004), p(k + 1, R * 0.82, e * 0.004), k % 4 ? STEEL : RUST[1], null, [e, 0, 0]); // prettier-ignore
          D.tri(p(k, R * 0.82, e * 0.004), p(k + 1, R * 0.82, e * 0.004), p(k + 0.95, R, 0), STEEL, null, [e, 0.1, 0]);
        }
      D.cyl(...c, 0.045, 0.04, RUST[0], "x", 0.045, 10);
    }
  },
};
