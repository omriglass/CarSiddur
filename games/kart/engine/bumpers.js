// Front bumpers, rear bumpers and skirts of the garage, by style (see spoilers.js).
import { rgb } from "./mesh.js";
import { CARBON, DARKSTEEL, ICE, LAMP, RED, RUST, SOFT, STEEL, W, chain, lamp, pipe, pipes, scrap, seeded, slab, spike, sweep, tube, tyre } from "./shapes.js"; // prettier-ignore

/** A point on the bumper line. */
const on = (M, e, u, out, y) => {
  const [x, z] = M.round(e, u, out);
  return [x, y, z];
};
const splitter = (D, M, e = 1, out = 0.11, col = CARBON) => {
  const y = e > 0 ? M.low(12) : M.low(M.L - 12);
  sweep(D, M, e, [[-0.12, y + 0.05], [0, y], [out, y - 0.012], [out, y - 0.034], [-0.1, y - 0.03]], col); // prettier-ignore
  return y;
};
const spot = (D, G, x, y, z, r, col = LAMP) => {
  D.cyl(x, y, z - 0.05, r * 1.2, 0.1, SOFT, "z", r * 1.2, 14);
  lamp(G, x, y, z + 0.003, r, col);
};
const shackle = (D, x, y, z, e) =>
  pipes(D, [[x - 0.035, y, z], [x - 0.035, y, z + e * 0.09], [x + 0.035, y, z + e * 0.09], [x + 0.035, y, z]], 0.013, rgb(0xc8202a)); // prettier-ignore

export const FRONTS = {
  // ---- clean
  lip: ({ D, M }) => void splitter(D, M),
  chin({ T, D, M }) {
    // a second lower edge in the colour of the car, with one thin dark line under it
    const y = M.low(12);
    sweep(T, M, 1, [[-0.02, y + 0.09], [0.035, y + 0.065], [0.06, y], [0.03, y - 0.03], [-0.1, y - 0.03]], W); // prettier-ignore
    sweep(
      D,
      M,
      1,
      [
        [0.03, y - 0.03],
        [0.075, y - 0.04],
        [-0.05, y - 0.045],
      ],
      CARBON,
    );
  },
  // ---- sport
  race({ T, D, G, M }) {
    const y = splitter(D, M);
    for (const e of [-1, 1]) {
      for (const k of [0, 1]) slab(T, [on(M, 1, e * 0.72, 0.09, y + 0.13 + k * 0.12), on(M, 1, e * 1, 0.13, y + 0.19 + k * 0.12), on(M, 1, e * 1.02, 0.0, y + 0.21 + k * 0.12), on(M, 1, e * 0.82, -0.04, y + 0.17 + k * 0.12)], 0.016, W); // prettier-ignore
      const [x, z] = M.round(1, e * 0.56, 0.02);
      spot(D, G, x, y + 0.17, z, 0.052);
    }
  },
  vents({ T, D, M }) {
    const y = splitter(D, M, 1, 0.07);
    for (const e of [-1, 1]) {
      // two deep mouths with a frame, and ribs in them
      const [a, b] = [e * 0.5, e * 0.86];
      sweep(
        D,
        M,
        1,
        [
          [0.012, y + 0.24],
          [0.012, y + 0.06],
        ],
        rgb(0x0a0b0c),
        Math.min(a, b),
        Math.max(a, b),
        5,
      );
      sweep(T, M, 1, [[0, y + 0.27], [0.05, y + 0.255], [0.05, y + 0.235], [0, y + 0.23]], W, Math.min(a, b), Math.max(a, b), 5); // prettier-ignore
      for (const u of [0.5, 0.86]) slab(T, [on(M, 1, e * u, 0.05, y + 0.25), on(M, 1, e * u, 0.05, y + 0.03), on(M, 1, e * u, -0.03, y + 0.03), on(M, 1, e * u, -0.03, y + 0.25)], 0.022, W); // prettier-ignore
      for (const k of [0.1, 0.15, 0.2]) tube(D, on(M, 1, a, 0.03, y + k), on(M, 1, b, 0.03, y + k), 0.007, STEEL, 5);
    }
    sweep(
      D,
      M,
      1,
      [
        [0.015, y + 0.2],
        [0.03, y + 0.17],
        [0.015, y + 0.06],
      ],
      CARBON,
      -0.36,
      0.36,
      6,
    );
  },
  // ---- rally: a plate under the nose, and four big lamps
  rally({ T, D, G, M }) {
    const y = M.low(12);
    sweep(
      D,
      M,
      1,
      [
        [0.05, y + 0.13],
        [0.07, y + 0.06],
        [-0.06, y - 0.07],
        [-0.22, y - 0.09],
      ],
      STEEL,
      -0.62,
      0.62,
      10,
    );
    for (const u of [-0.45, -0.15, 0.15, 0.45]) D.sphere(...on(M, 1, u, 0.068, y + 0.09), 0.014, 0.014, 0.01, DARKSTEEL, 6, 4); // prettier-ignore
    const h = y + 0.4;
    T.box(0, h - 0.09, M.z(0) + 0.05, M.wide * 0.62, 0.19, 0.045, W, M.wide * 0.55, 0.035);
    for (const x of [-0.48, -0.17, 0.17, 0.48]) spot(D, G, x * M.wide, h, M.z(0) + 0.14, x * x > 0.1 ? 0.1 : 0.085, x * x > 0.1 ? LAMP : [2.8, 2.2, 0.6]); // prettier-ignore
    shackle(D, M.wide * 0.68, y + 0.15, M.round(1, 0.72)[1], 1);
  },
  // ---- track
  canard({ T, D, M }) {
    const y = splitter(D, M, 1, 0.2);
    for (const e of [-1, 1]) {
      tube(D, on(M, 1, e * 0.42, 0.16, y - 0.01), on(M, 1, e * 0.42, -0.02, y + 0.2), 0.009, STEEL, 6);
      slab(D, [on(M, 1, e * 1.02, 0.19, y - 0.03), on(M, 1, e * 1.04, -0.05, y - 0.03), on(M, 1, e * 1.04, -0.05, y + 0.12), on(M, 1, e * 1.02, 0.15, y + 0.06)], 0.014, CARBON); // prettier-ignore
      for (const k of [0, 1, 2]) {
        const h = y + 0.14 + k * 0.09;
        slab(k === 1 ? T : D, [on(M, 1, e * 0.84, 0.03, h), on(M, 1, e * 1.0, 0.12 - k * 0.02, h + 0.02), on(M, 1, e * 1.06, -0.06, h + 0.09), on(M, 1, e * 1.0, -0.08, h + 0.08)], 0.012, k === 1 ? W : CARBON); // prettier-ignore
      }
    }
  },
  // ---- heavy
  bull({ D, G, M }) {
    const y = M.low(10);
    const z = M.z(0) + 0.1;
    const [w, h] = [M.wide * 0.62, 0.56];
    pipes(D, [[-w, y + 0.1, z - 0.1], [-w * 0.92, y + h, z], [w * 0.92, y + h, z], [w, y + 0.1, z - 0.1]], 0.032, STEEL, 10); // prettier-ignore
    tube(D, [-w * 0.97, y + 0.3, z - 0.05], [w * 0.97, y + 0.3, z - 0.05], 0.026, STEEL, 10);
    for (const e of [-1, 1]) {
      tube(D, [e * w * 0.45, y + 0.1, z - 0.1], [e * w * 0.45, y + h, z], 0.026, STEEL, 10);
      spot(D, G, e * w * 0.7, y + h + 0.1, z + 0.04, 0.075);
    }
  },
  winch({ D, G, M }) {
    // a steel girder with a winch in it
    const y = M.low(12) + 0.06;
    sweep(D, M, 1, [[-0.04, y + 0.25], [0.1, y + 0.25], [0.15, y + 0.2], [0.15, y + 0.06], [0.06, y], [-0.08, y]], SOFT); // prettier-ignore
    const z = M.z(0) + 0.14;
    D.box(0, y + 0.05, z, 0.26, 0.15, 0.02, rgb(0x0b0c0d));
    D.cyl(0, y + 0.125, z + 0.03, 0.05, 0.36, rgb(0x8d6a34), "x", 0.05, 14);
    for (const e of [-1, 1]) {
      D.box(e * 0.22, y + 0.06, z + 0.02, 0.035, 0.13, 0.05, DARKSTEEL);
      shackle(D, e * M.wide * 0.5, y + 0.1, z - 0.02, 1);
      const [x, q] = M.round(1, e * 0.74, 0.17);
      spot(D, G, x, y + 0.13, q, 0.05);
    }
    pipes(D, [[-0.3, y + 0.24, z - 0.04], [-0.26, y + 0.5, z - 0.02], [0.26, y + 0.5, z - 0.02], [0.3, y + 0.24, z - 0.04]], 0.028, SOFT, 10); // prettier-ignore
    pipes(D, [[0, y + 0.11, z + 0.08], [0.02, y + 0.03, z + 0.09], [0, y - 0.01, z + 0.08], [-0.03, y + 0.02, z + 0.08]], 0.011, rgb(0xe0a526)); // prettier-ignore
  },
  // ---- future
  light({ T, D, G, M }) {
    const y = M.low(12);
    sweep(
      D,
      M,
      1,
      [
        [0.0, y + 0.3],
        [0.03, y + 0.24],
        [0.03, y + 0.1],
        [0.0, y + 0.03],
      ],
      rgb(0x08090a),
    );
    sweep(
      G,
      M,
      1,
      [
        [0.034, y + 0.245],
        [0.034, y + 0.225],
      ],
      ICE,
    );
    for (const e of [-1, 1]) sweep(G, M, 1, [[0.034, y + 0.2], [0.034, y + 0.1]], [0.35, 1.4, 1.9], ...(e > 0 ? [0.8, 0.86] : [-0.86, -0.8]), 1); // prettier-ignore
    sweep(
      T,
      M,
      1,
      [
        [0.03, y + 0.09],
        [0.12, y + 0.02],
        [0.1, y - 0.02],
        [-0.1, y - 0.03],
      ],
      W,
    );
  },
  shark({ T, D, G, M }) {
    // three sharp jaws, one over the other, that run out to a point in the middle
    const y = M.low(12);
    const jaw = (h, out, mb, col) =>
      sweep(
        mb,
        M,
        1,
        (u) => {
          const [v, w] = [Math.abs(u), h + Math.abs(u) * 0.05];
          const o = out * (1 - v * 0.62);
          return [[-0.06, w + 0.055], [o, w], [o - 0.008, w - 0.016], [-0.06, w - 0.012]]; // prettier-ignore
        },
        col,
      );
    jaw(y - 0.03, 0.27, D, CARBON);
    jaw(y + 0.055, 0.19, T, W);
    jaw(y + 0.14, 0.11, D, CARBON);
    for (const h of [0.03, 0.115]) sweep(G, M, 1, (u) => [[0.035, y + h + Math.abs(u) * 0.05], [0.035, y + h - 0.012 + Math.abs(u) * 0.05]], ICE, -0.96, 0.96); // prettier-ignore
  },
  // ---- the end of the world
  plow({ D, M }) {
    // the blade of a snow plough: two curved wings that meet in a keel, worn bright below, warning stripes above, held by arms
    const r = seeded(5);
    const y = Math.max(0.07, M.low(12) - 0.1);
    const [z, w] = [M.z(0) + 0.42, M.wide * 1.08];
    const PROFILE = [
      [0, 0.03],
      [0.05, -0.005],
      [0.14, -0.045],
      [0.25, -0.06],
      [0.35, -0.035],
      [0.42, 0.02],
      [0.45, 0.06],
    ]; // [height, forward]
    const n = 12;
    const at = (e, u, k, back = 0) => {
      const [h, f] = PROFILE[k];
      return [e * u * w, y + h * (0.88 + 0.22 * u), z - u * 0.42 + f - back];
    };
    const steel = [rgb(0x7d5a44), rgb(0x5c5a58), rgb(0x50555a), rgb(0x565b61)]; // rust creeps up from below
    for (const e of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const [u, v] = [i / n, (i + 1) / n];
        for (let k = 0; k < PROFILE.length - 1; k++) {
          const stripe = i % 2 ? rgb(0xd9a520) : rgb(0x1c1d1f);
          const worn = k === 0 ? STEEL : k === 5 ? stripe : steel[k - 1];
          const [p, q, s, t] = [at(e, u, k), at(e, v, k), at(e, v, k + 1), at(e, u, k + 1)];
          D.quad(p, q, s, t, worn, null, [e * 0.35, (k - 2.5) * -0.22, 1]);
          D.quad(at(e, u, k, 0.03), at(e, v, k, 0.03), at(e, v, k + 1, 0.03), at(e, u, k + 1, 0.03), RUST[2], null, [0, 0, -1]); // prettier-ignore
        }
        D.quad(at(e, u, 6), at(e, v, 6), at(e, v, 6, 0.03), at(e, u, 6, 0.03), DARKSTEEL, null, [0, 1, 0]);
      }
      for (let k = 0; k < PROFILE.length - 1; k++) D.quad(at(e, 1, k), at(e, 1, k + 1), at(e, 1, k + 1, 0.03), at(e, 1, k, 0.03), DARKSTEEL, null, [e, 0, 0]); // prettier-ignore
      // two patches where it was mended
      for (const [u, v] of e > 0 ? [[0.08, 0.26], [0.74, 0.9]] : [[0.42, 0.6]]) scrap(D, r, [at(e, u, 2, -0.012), at(e, v, 2, -0.012), at(e, v, 4, -0.012), at(e, u, 4, -0.012)], 0.012); // prettier-ignore
      // ribs welded on the front, bolts along the edge, arms to the car
      for (const u of [0.34, 0.67, 0.985]) for (let k = 1; k < 5; k++) tube(D, at(e, u, k, -0.006), at(e, u, k + 1, -0.006), 0.014, DARKSTEEL, 6); // prettier-ignore
      for (let i = 0; i < 6; i++) D.sphere(...at(e, (i + 0.5) / 6, 1, -0.008), 0.013, 0.013, 0.01, rgb(0x2a2c30), 6, 4);
      tube(D, at(e, 0.42, 2, 0.02), [e * 0.42, y + 0.2, M.z(24)], 0.032, SOFT, 9);
      tube(D, at(e, 0.8, 4, 0.02), [e * w * 0.7, y + 0.3, M.z(26)], 0.024, SOFT, 8);
    }
    for (let k = 0; k < PROFILE.length - 1; k++) tube(D, at(1, 0, k, -0.01), at(1, 0, k + 1, -0.01), 0.022, STEEL, 8);
  },
  spikes({ D, G, M }) {
    // tyres and rebar, tied on with a chain
    const y = M.low(12);
    const z = M.z(0) + 0.1;
    tyre(D, [-0.3, y + 0.2, z + 0.02], 0.25, 0.17, "z", RUST[1]);
    tyre(D, [0.34, y + 0.17, z], 0.21, 0.14, "z", RUST[0]);
    tube(D, [-M.wide * 0.95, y + 0.06, z - 0.2], [M.wide * 0.95, y + 0.02, z - 0.16], 0.034, RUST[2], 9);
    tube(D, [-M.wide * 0.86, y + 0.36, z - 0.16], [M.wide * 0.9, y + 0.39, z - 0.18], 0.026, RUST[3], 9);
    for (let i = 0; i < 8; i++) {
      const x = -M.wide * 0.9 + (M.wide * 1.8 * i) / 7;
      spike(D, [x, y + 0.045, z - 0.16], [x * 0.35, 0.05, 1], 0.24, 0.022, i % 3 ? STEEL : RUST[1]);
    }
    chain(D, [-M.wide * 0.8, y + 0.36, z - 0.1], [M.wide * 0.82, y + 0.38, z - 0.1], 0.16, 26);
    spot(D, G, M.wide * 0.72, y + 0.27, z + 0.0, 0.085, [2.6, 1.9, 0.5]);
  },
};

export const REARS = {
  // ---- clean
  tip({ T, D, M }) {
    const y = M.low(M.L - 12);
    sweep(
      T,
      M,
      -1,
      [
        [-0.02, y + 0.13],
        [0.03, y + 0.09],
        [0.045, y + 0.01],
        [0, y - 0.03],
      ],
      W,
    );
    pipe(D, M.wide * 0.46, y + 0.02, M.z(M.L) - 0.05, 0.042);
  },
  // ---- track and sport
  fins({ D, M }) {
    const y = M.low(M.L - 10);
    D.box(0, y - 0.03, M.z(M.L - 10), M.wide * 0.7, 0.05, 0.14, CARBON, M.wide * 0.66, 0.1, -0.05);
    for (let i = -3; i <= 3; i++) D.box(i * M.wide * 0.17, y - 0.06, M.z(M.L - 4), 0.012, 0.13, 0.11, CARBON, 0.012, 0.07, -0.03); // prettier-ignore
  },
  tunnel({ D, M }) {
    // a floor that climbs and reaches far out behind
    const y = M.low(M.L - 30);
    const [a, b] = [M.z(M.L - 45), M.z(M.L) - 0.2];
    const w = M.wide * 0.88;
    slab(
      D,
      [
        [-w, y - 0.05, a],
        [w, y - 0.05, a],
        [w, y + 0.16, b],
        [-w, y + 0.16, b],
      ],
      0.018,
      CARBON,
    );
    for (let i = 0; i < 8; i++) {
      const x = -w + (2 * w * i) / 7;
      slab(D, [[x, y - 0.1, a + 0.05], [x, y - 0.12, b + 0.1], [x, y + 0.02, b], [x, y + 0.16, b], [x, y - 0.04, a]].filter((_, k) => k !== 2), i % 7 ? 0.01 : 0.02, i % 7 ? CARBON : SOFT); // prettier-ignore
    }
    for (const e of [-1, 1])
      tube(D, [e * w * 0.6, y + 0.15, b + 0.03], [e * w * 0.5, y + 0.36, M.z(M.L - 2)], 0.009, STEEL, 6);
  },
  twin({ D, M }) {
    REARS.fins({ D, M });
    for (const e of [-1, 1]) pipe(D, e * M.wide * 0.52, M.low(M.L - 10) + 0.04, M.z(M.L) - 0.04, 0.055);
  },
  quad({ D, M }) {
    REARS.fins({ D, M });
    for (const e of [-1, 1]) for (const k of [0, 1]) pipe(D, e * (M.wide * 0.4 + k * 0.14), M.low(M.L - 10) + 0.045, M.z(M.L) - 0.05, 0.06); // prettier-ignore
  },
  triple({ T, D, M }) {
    // three big ones in a frame in the middle
    const y = M.low(M.L - 10);
    const z = M.z(M.L) - 0.05;
    T.box(0, y - 0.03, z + 0.06, 0.29, 0.17, 0.08, W, 0.25, 0.06);
    for (const x of [-0.15, 0, 0.15]) pipe(D, x, y + 0.05, z - 0.03, x ? 0.055 : 0.068, rgb(0x8fa2c8));
    sweep(
      D,
      M,
      -1,
      [
        [0.0, y + 0.02],
        [0.05, y - 0.01],
        [0.0, y - 0.035],
      ],
      CARBON,
    );
  },
  // ---- rally
  flaps({ T, D, M }) {
    const y = M.low(M.L - 10);
    const z = M.z(M.axles[1] + 47);
    for (const e of [-1, 1]) {
      slab(D, [[e * M.wide * 0.62, 0.36, z], [e * M.wide * 1.02, 0.36, z], [e * M.wide * 1.02, 0.07, z - 0.05], [e * M.wide * 0.62, 0.07, z - 0.05]], 0.012, rgb(0xc4161c)); // prettier-ignore
      D.box(e * M.wide * 0.82, 0.2, z - 0.035, 0.09, 0.05, 0.004, rgb(0xf4f3ee));
    }
    sweep(
      D,
      M,
      -1,
      [
        [0.02, y + 0.14],
        [0.05, y + 0.07],
        [-0.05, y - 0.05],
        [-0.2, y - 0.06],
      ],
      STEEL,
      -0.55,
      0.55,
      8,
    );
    shackle(D, -M.wide * 0.6, y + 0.13, M.round(-1, 0.64)[1], -1);
    pipe(D, M.wide * 0.6, y + 0.07, M.z(M.L) - 0.05, 0.05);
    T.box(0, 0, 0, 0.001, 0.001, 0.001, W);
  },
  // ---- heavy
  step({ D, G, M }) {
    const y = M.low(M.L - 12) + 0.05;
    sweep(
      D,
      M,
      -1,
      [
        [-0.06, y + 0.17],
        [0.13, y + 0.17],
        [0.16, y + 0.13],
        [0.16, y + 0.03],
        [0.0, y - 0.02],
      ],
      SOFT,
    );
    for (let i = -6; i <= 6; i++) D.box(i * M.wide * 0.11, y + 0.171, M.round(-1, i * 0.12, 0.05)[1], 0.03, 0.012, 0.05, DARKSTEEL); // prettier-ignore
    for (const e of [-1, 1]) {
      shackle(D, e * M.wide * 0.42, y + 0.08, M.round(-1, 0.45, 0.15)[1], -1);
      const [x, z] = M.round(-1, e * 0.75, 0.163);
      G.box(x, y + 0.055, z, 0.05, 0.05, 0.006, RED);
    }
    D.box(0, y - 0.02, M.z(M.L) - 0.2, 0.05, 0.07, 0.12, DARKSTEEL);
    D.sphere(0, y + 0.11, M.z(M.L) - 0.27, 0.035, 0.035, 0.035, STEEL, 10, 7);
  },
  spare({ D, M }) {
    // the spare wheel behind, on an arm, and a jerrycan
    const y = M.low(M.L - 12);
    const z = M.z(M.L) - 0.2;
    tube(D, [-M.wide * 0.8, y + 0.1, z + 0.12], [M.wide * 0.8, y + 0.1, z + 0.12], 0.035, SOFT, 10);
    tube(D, [0.12, y + 0.1, z + 0.1], [0.12, y + 0.45, z + 0.09], 0.028, SOFT, 8);
    tyre(D, [0.12, y + 0.46, z], 0.33, 0.21, "z", STEEL);
    D.box(-0.45, y + 0.14, z + 0.02, 0.13, 0.32, 0.07, rgb(0x4d5b32));
    D.box(-0.45, y + 0.46, z + 0.02, 0.06, 0.03, 0.025, SOFT);
    for (const k of [0.22, 0.34]) D.box(-0.45, y + k, z + 0.02, 0.134, 0.025, 0.074, SOFT);
  },
  // ---- future
  strip({ T, D, G, M }) {
    const y = M.low(M.L - 12);
    sweep(
      D,
      M,
      -1,
      [
        [0.0, y + 0.26],
        [0.025, y + 0.22],
        [0.025, y + 0.06],
        [0.0, y],
      ],
      rgb(0x08090a),
    );
    sweep(
      G,
      M,
      -1,
      [
        [0.03, y + 0.21],
        [0.03, y + 0.185],
      ],
      RED,
    );
    for (let i = -3; i <= 3; i++) sweep(G, M, -1, [[0.03, y + 0.16], [0.03, y + 0.09]], [1.9, 0.1, 0.1], i * 0.2 - 0.03, i * 0.2 + 0.03, 1); // prettier-ignore
    sweep(
      T,
      M,
      -1,
      [
        [0.025, y + 0.05],
        [0.12, y + 0.0],
        [0.09, y - 0.035],
        [-0.1, y - 0.03],
      ],
      W,
    );
  },
  jets({ T, D, G, M }) {
    const y = M.low(M.L - 10) + 0.06;
    for (const e of [-1, 1]) {
      const [x, z] = [e * M.wide * 0.54, M.z(M.L) - 0.12];
      T.cyl(x, y + 0.03, z + 0.13, 0.17, 0.3, W, "z", 0.14, 20);
      for (const [r, d, c] of [[0.135, 0.022, SOFT], [0.1, 0.027, rgb(0x0a0a0c)]]) lamp(D, x, y + 0.03, z - d, r, c, -1); // prettier-ignore
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * 6.283;
        tube(
          D,
          [x, y + 0.03, z - 0.035],
          [x + Math.cos(a) * 0.1, y + 0.03 + Math.sin(a) * 0.1, z - 0.025],
          0.008,
          STEEL,
          5,
        );
      }
      lamp(G, x, y + 0.03, z - 0.04, 0.045, ICE, -1);
      const N = 20;
      for (let k = 0; k < N; k++) {
        const p = (q, r) => [x + Math.cos((q / N) * 6.283) * r, y + 0.03 + Math.sin((q / N) * 6.283) * r, z - 0.026];
        G.quad(p(k, 0.118), p(k + 1, 0.118), p(k + 1, 0.13), p(k, 0.13), ICE, null, [0, 0, -1]);
      }
    }
    D.box(0, y - 0.02, M.z(M.L) - 0.0, M.wide * 0.34, 0.06, 0.05, CARBON);
  },
  // ---- the end of the world
  stacks({ D, G, M }) {
    // the exhausts of a truck, straight up behind
    const y = M.low(M.L - 12);
    const z = M.z(M.L) - 0.08;
    tube(D, [-M.wide * 0.8, y + 0.1, z], [M.wide * 0.8, y + 0.1, z], 0.04, RUST[0], 10);
    for (const e of [-1, 1])
      for (const k of [0, 1]) {
        const x = e * (M.wide * 0.88 - k * 0.15);
        const h = 1.32 - k * 0.16;
        pipes(D, [[x * 0.8, y + 0.1, z], [x, y + 0.24, z - 0.05], [x, h, z - 0.05], [x + e * 0.03, h + 0.12, z - 0.13]], 0.045, k ? STEEL : RUST[1], 10); // prettier-ignore
        for (let i = 0; i < 4; i++) D.cyl(x, y + 0.42 + i * 0.13, z - 0.05, 0.058, 0.05, DARKSTEEL, "y", 0.058, 10);
        G.sphere(x + e * 0.032, h + 0.125, z - 0.134, 0.036, 0.02, 0.036, [2.6, 0.9, 0.2], 8, 5);
      }
  },
  cage({ D, M }) {
    const r = seeded(41);
    const y = M.low(M.L - 12);
    const z = M.z(M.L) - 0.1;
    const w = M.wide * 0.96;
    for (let i = 0; i < 4; i++) {
      const [a, b] = [-w + (2 * w * i) / 4 - 0.02, -w + (2 * w * (i + 1)) / 4 + 0.02];
      scrap(D, r, [[a, y - 0.04, z + 0.02], [b, y - 0.04, z + 0.02], [b, y + 0.2 + r() * 0.08, z - 0.05], [a, y + 0.2 + r() * 0.08, z - 0.05]], 0.016); // prettier-ignore
    }
    for (let i = 0; i < 7; i++) spike(D, [-w * 0.9 + (1.8 * w * i) / 6, y + 0.08, z], [(i - 3) * 0.12, 0.05, -1], 0.2, 0.022, STEEL); // prettier-ignore
    for (const e of [-1, 1]) {
      pipe(D, e * 0.24, y + 0.02, z - 0.1, 0.06, RUST[3], 0.3);
      chain(D, [e * w * 0.5, y + 0.17, z - 0.08], [e * w * 0.95, y + 0.16, z - 0.06], 0.17, 13);
    }
  },
};

const sills = (M) => {
  const [a, b] = [M.axles[0] + 42, M.axles[1] - 42];
  return { a, b, za: M.z(a), zb: M.z(b), mid: (M.z(a) + M.z(b)) / 2, long: (M.z(a) - M.z(b)) / 2, y: M.low((a + b) / 2) }; // prettier-ignore
};
/** Something over each wheel: rows = [distance outside the arch, x beyond the car], joined by faces. */
const arches = (mb, M, spec, rows, col, n = 16, from = 0, to = 1) => {
  const { r, y } = spec.arch;
  for (const a of M.axles)
    for (const e of [-1, 1])
      for (let k = 0; k < n; k++) {
        const at = (q, [d, x]) => {
          const t = (from + ((to - from) * q) / n) * Math.PI;
          return [e * (M.wide + x), y + Math.sin(t) * (r + d), M.z(a) + Math.cos(t) * (r + d)];
        };
        const m = (from + ((to - from) * (k + 0.5)) / n) * Math.PI;
        const c = [e * (M.wide - 0.1), y + Math.sin(m) * (r + 0.03), M.z(a) + Math.cos(m) * (r + 0.03)];
        for (let i = 1; i < rows.length; i++) mb.quad(at(k, rows[i - 1]), at(k + 1, rows[i - 1]), at(k + 1, rows[i]), at(k, rows[i]), col, c); // prettier-ignore
      }
};
const bolts = (mb, M, spec, d, x, n, col = STEEL) => {
  const { r, y } = spec.arch;
  for (const a of M.axles) for (const e of [-1, 1]) for (let k = 0; k < n; k++) {
    const t = ((k + 0.5) / n) * Math.PI;
    mb.sphere(e * (M.wide + x), y + Math.sin(t) * (r + d), M.z(a) + Math.cos(t) * (r + d), 0.013, 0.013, 0.013, col, 6, 4);
  } // prettier-ignore
};

export const SKIRTS = {
  line({ D, M }) {
    const S = sills(M);
    for (const e of [-1, 1]) D.box(e * M.wide * 0.965, S.y - 0.03, S.mid, 0.035, 0.035, S.long, CARBON);
  },
  sport({ T, D, M }) {
    const S = sills(M);
    for (const e of [-1, 1]) {
      T.box(e * M.wide * 0.965, S.y - 0.05, S.mid, 0.05, 0.11, S.long, W, 0.02);
      D.box(e * M.wide * 0.99, S.y - 0.075, S.mid, 0.07, 0.025, S.long, CARBON);
      slab(T, [[e * M.wide * 0.985, S.y + 0.0, S.zb + 0.26], [e * M.wide * 1.03, S.y - 0.05, S.zb + 0.02], [e * M.wide * 1.0, S.y + 0.15, S.zb + 0.02], [e * M.wide * 0.98, S.y + 0.08, S.zb + 0.2]], 0.02, W); // prettier-ignore
    }
  },
  wide({ T, D, M, spec }) {
    SKIRTS.sport({ T, D, M });
    arches(
      T,
      M,
      spec,
      [
        [0.11, -0.04],
        [0.06, 0.075],
        [-0.01, 0.075],
      ],
      W,
    );
    arches(
      D,
      M,
      spec,
      [
        [-0.01, 0.075],
        [-0.012, -0.04],
      ],
      CARBON,
    );
    bolts(D, M, spec, 0.03, 0.078, 5);
  },
  guards({ D, M, spec }) {
    // black plastic round the wheels and along the doors, and flaps behind the front wheels
    const S = sills(M);
    arches(
      D,
      M,
      spec,
      [
        [0.075, -0.02],
        [0.065, 0.03],
        [-0.01, 0.034],
        [-0.012, -0.04],
      ],
      SOFT,
    );
    for (const e of [-1, 1]) {
      slab(D, [[e * M.wide * 0.99, S.y + 0.13, S.za], [e * M.wide * 0.99, S.y + 0.13, S.zb], [e * M.wide * 1.005, S.y - 0.04, S.zb], [e * M.wide * 1.005, S.y - 0.04, S.za]], 0.025, SOFT); // prettier-ignore
      const z = M.z(M.axles[0] + 45);
      slab(D, [[e * M.wide * 0.66, 0.34, z], [e * M.wide * 1.03, 0.34, z], [e * M.wide * 1.03, 0.08, z - 0.05], [e * M.wide * 0.66, 0.08, z - 0.05]], 0.012, rgb(0xc4161c)); // prettier-ignore
    }
  },
  board({ T, D, M }) {
    // a flat carbon board that stands far out, held by rods, with an upright blade at its end
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = (v) => e * (M.wide + v);
      slab(D, [[x(-0.08), S.y - 0.05, S.za - 0.02], [x(0.06), S.y - 0.06, S.za - 0.1], [x(0.14), S.y - 0.06, S.zb + 0.02], [x(-0.08), S.y - 0.05, S.zb + 0.02]], 0.014, CARBON); // prettier-ignore
      for (const k of [0.25, 0.55, 0.8]) {
        const z = S.za + (S.zb - S.za) * k;
        tube(D, [x(0.03 + k * 0.08), S.y - 0.05, z], [x(-0.02), S.y + 0.1, z], 0.007, STEEL, 5);
      }
      slab(T, [[x(0.135), S.y - 0.06, S.zb + 0.42], [x(0.14), S.y - 0.06, S.zb + 0.02], [x(0.11), S.y + 0.2, S.zb + 0.0], [x(0.12), S.y + 0.1, S.zb + 0.2]], 0.014, W); // prettier-ignore
    }
  },
  steps({ D, M }) {
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = e * (M.wide + 0.07);
      pipes(D, [[e * M.wide * 0.85, S.y - 0.02, S.za + 0.02], [x, S.y - 0.05, S.za - 0.12], [x, S.y - 0.05, S.zb + 0.12], [e * M.wide * 0.85, S.y - 0.02, S.zb - 0.02]], 0.036, STEEL, 12); // prettier-ignore
      for (const k of [0.3, 0.68]) D.box(x, S.y - 0.018, S.za + (S.zb - S.za) * k, 0.032, 0.012, 0.2, SOFT);
    }
  },
  boxy({ T, D, M, spec }) {
    // square arches, bolted on: five straight edges round every wheel
    arches(
      T,
      M,
      spec,
      [
        [0.16, -0.03],
        [0.14, 0.11],
        [0.0, 0.11],
      ],
      W,
      5,
      0.02,
      0.98,
    );
    arches(
      D,
      M,
      spec,
      [
        [0.0, 0.11],
        [0.0, -0.05],
      ],
      SOFT,
      5,
      0.02,
      0.98,
    );
    bolts(D, M, spec, 0.075, 0.113, 9, DARKSTEEL);
    const S = sills(M);
    for (const e of [-1, 1]) T.box(e * M.wide * 1.0, S.y - 0.06, S.mid, 0.08, 0.13, S.long, W, 0.04);
  },
  edge({ T, D, G, M }) {
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = (v) => e * (M.wide + v);
      slab(D, [[x(-0.01), S.y + 0.13, S.za - 0.05], [x(-0.01), S.y + 0.2, S.zb + 0.03], [x(0.05), S.y - 0.05, S.zb + 0.03], [x(0.03), S.y - 0.05, S.za - 0.02]], 0.02, rgb(0x08090a)); // prettier-ignore
      tube(G, [x(0.022), S.y + 0.11, S.za - 0.07], [x(0.022), S.y + 0.17, S.zb + 0.05], 0.009, ICE, 6);
      slab(T, [[x(0.02), S.y - 0.02, S.za], [x(0.09), S.y - 0.05, S.zb + 0.03], [x(0.06), S.y - 0.075, S.zb + 0.03], [x(-0.02), S.y - 0.06, S.za]], 0.02, W); // prettier-ignore
    }
  },
  gills({ T, D, G, M }) {
    // slanted ribs along the doors, with light between them
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = (v) => e * (M.wide + v);
      D.box(x(-0.02), S.y - 0.05, S.mid, 0.035, 0.05, S.long, CARBON);
      for (let i = 0; i < 9; i++) {
        const z = S.za - 0.12 - ((S.za - S.zb - 0.24) * i) / 8;
        const h = 0.1 + i * 0.012;
        slab(T, [[x(0.0), S.y, z + 0.05], [x(0.045), S.y, z - 0.01], [x(0.035), S.y + h, z - 0.1], [x(-0.012), S.y + h, z - 0.05]], 0.012, W); // prettier-ignore
        if (i) tube(G, [x(0.004), S.y + 0.02, z + 0.075], [x(0), S.y + h - 0.02, z + 0.0], 0.005, ICE, 5);
      }
    }
  },
  plates({ D, M, spec }) {
    const r = seeded(29);
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = e * (M.wide + 0.02);
      for (let i = 0; i < 4; i++) {
        const [a, b] = [S.za - ((S.za - S.zb) * i) / 4 + 0.02, S.za - ((S.za - S.zb) * (i + 1)) / 4 - 0.02];
        const h = S.y + 0.2 + r() * 0.12;
        scrap(
          D,
          r,
          [
            [x, S.y - 0.09, a],
            [x, S.y - 0.09, b],
            [x, h, b],
            [x, h - 0.03, a],
          ],
          0.014,
        );
      }
      for (let i = 0; i < 6; i++) spike(D, [x, S.y - 0.02, S.za - ((S.za - S.zb) * (i + 0.5)) / 6], [e, -0.05, 0], 0.15, 0.02, STEEL); // prettier-ignore
    }
    arches(
      D,
      M,
      spec,
      [
        [0.1, -0.03],
        [0.08, 0.07],
        [0.0, 0.07],
        [0, -0.04],
      ],
      RUST[1],
      7,
    );
    bolts(D, M, spec, 0.04, 0.074, 7);
  },
  sidepipes({ D, G, M }) {
    // the exhaust runs along the doors and spits at the end
    const S = sills(M);
    for (const e of [-1, 1]) {
      const x = e * (M.wide + 0.05);
      for (const k of [0, 1, 2]) pipes(D, [[e * M.wide * 0.9, S.y + 0.24 - k * 0.02, S.za + 0.16 - k * 0.13], [x, S.y + 0.18 - k * 0.05, S.za + 0.02 - k * 0.13], [x, S.y + 0.03, S.za - 0.3 - k * 0.1]], 0.03, RUST[k], 8); // prettier-ignore
      D.cyl(x, S.y + 0.03, S.mid - 0.05, 0.062, S.long * 1.2, STEEL, "z", 0.062, 14);
      for (let i = 0; i < 9; i++)
        D.box(x + e * 0.055, S.y + 0.02, S.mid + S.long * 0.45 - i * 0.12, 0.012, 0.022, 0.035, SOFT);
      D.cyl(x + e * 0.02, S.y + 0.03, S.zb + 0.1, 0.05, 0.22, RUST[3], "z", 0.05, 12);
      lamp(G, x + e * 0.02, S.y + 0.03, S.zb - 0.013, 0.036, [2.4, 0.8, 0.15], -1);
    }
  },
};
