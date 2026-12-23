// What the garage puts on a car: spoilers, bumpers, skirts, rims, things on the roof, decals painted under its own painting, and an engine bay to look into. Every part is
// worked out from the measured curves of the car, so that it sits right on all seven bodies. race/mods.js says what exists; here is what it looks like.
import { MB, rgb } from "./mesh.js";
import { LOOKS, hexOf } from "../race/mods.js";

const W = [1, 1, 1];
const CARBON = rgb(0x17181b);
const SOFT = rgb(0x26282c);
const STEEL = rgb(0xb9bfc4);
const TAU = Math.PI * 2;
/** Where a spoiler stands on each body, in centimetres behind the nose: at the end of the roof, or on the lid of the boot. */
const TAIL = {
  mazda2: [343, "roof"],
  p2008: [356, "roof"],
  megane: [440, "boot"],
  focus: [425, "roof"],
  arkana: [436, "boot"],
  combo: [404, "roof"],
  tiggo8: [420, "roof"], // prettier-ignore
};

function measures(spec, zOf, F) {
  const V = spec.views.side;
  const X = (cm) => V.x0 + (cm / 100) * V.k;
  const L = (V.w / V.k) * 100;
  return {
    L,
    z: (cm) => zOf(X(cm)),
    top: (cm) => F.top(X(Math.max(1, Math.min(L - 1, cm)))),
    low: (cm) => F.bottom(X(Math.max(1, Math.min(L - 1, cm)))),
    half: (cm) => F.half(X(Math.max(1, Math.min(L - 1, cm)))),
    axles: spec.axles.map((a) => ((a - V.x0) / V.k) * 100),
    wide: spec.halfW,
  };
}
/** A board with a wing's cut through it: thick in front, thin behind, tilted; y, z = the middle of its front edge. */
function foil(mb, y, z, half, long, thick, rise, col) {
  const P = [[0, 0], [0.12, 0.5], [0.4, 0.62], [1, 0.1], [1, -0.02], [0.4, -0.18], [0.12, -0.3]].map(([a, b]) => [y + b * thick + a * rise, z - a * long]); // prettier-ignore
  const c = [0, y + rise * 0.4, z - long * 0.45];
  for (let i = 0; i < P.length; i++) {
    const [p, q] = [P[i], P[(i + 1) % P.length]];
    mb.quad([-half, ...p], [half, ...p], [half, ...q], [-half, ...q], col, c);
  }
  for (const e of [-1, 1]) for (let i = 1; i < P.length - 1; i++) mb.tri([e * half, ...P[0]], [e * half, ...P[i]], [e * half, ...P[i + 1]], col, null, [e, 0, 0]); // prettier-ignore
}
const tube = (mb, a, b, r, col, seg = 8) => {
  const d = [0, 1, 2].map((k) => b[k] - a[k]);
  const l = Math.hypot(...d);
  const u = Math.abs(d[1]) < 0.9 * l ? [0, 1, 0] : [1, 0, 0];
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const nm = (v) => v.map((x) => x / Math.hypot(...v));
  const s = nm(cr(d, u));
  const t = nm(cr(s, d));
  for (let i = 0; i < seg; i++) {
    const at = (o, k) => {
      const w = (k / seg) * TAU;
      return [0, 1, 2].map((n) => o[n] + (s[n] * Math.cos(w) + t[n] * Math.sin(w)) * r);
    };
    const n = (k) => {
      const w = (k / seg) * TAU;
      return [0, 1, 2].map((j) => s[j] * Math.cos(w) + t[j] * Math.sin(w));
    };
    const c = a.map((v, k) => (v + b[k]) / 2);
    mb.tri(at(a, i), at(a, i + 1), at(b, i + 1), col, c, null, [n(i), n(i + 1), n(i + 1)]);
    mb.tri(at(a, i), at(b, i + 1), at(b, i), col, c, null, [n(i), n(i + 1), n(i)]);
  }
};
const lamp = (mb, x, y, z, r, col, dir = 1) => {
  for (let i = 0; i < 12; i++) {
    const at = (k, q) => [x + Math.cos((k / 12) * TAU) * q, y + Math.sin((k / 12) * TAU) * q, z];
    mb.tri([x, y, z], at(i, r), at(i + 1, r), col, null, [0, 0, dir]);
  }
};

/** Each maker writes into T (takes the colour of the car), D (dark or its own colour) and G (shines by itself). */
const MAKE = {
  s: {
    lip({ T, M, id }) {
      const [at, on] = TAIL[id];
      const w = M.half(at) * (on === "roof" ? 0.7 : 0.8);
      foil(T, M.top(at) - 0.01, M.z(at - 4), w, 0.2, 0.035, on === "roof" ? 0.02 : 0.1, W);
    },
    wing({ T, D, M, id }) {
      const [at, on] = TAIL[id];
      const w = M.half(at) * 0.82;
      const [y, z] = [M.top(at) + (on === "roof" ? 0.1 : 0.2), M.z(at - 6)];
      foil(T, y, z, w, 0.24, 0.05, 0.05, W);
      for (const e of [-1, 1]) {
        D.box(e * w * 0.62, M.top(at) - 0.05, z - 0.08, 0.02, y - M.top(at) + 0.06, 0.07, CARBON, 0.014, 0.05, -0.02);
        T.box(e * w, y - 0.04, z - 0.12, 0.012, 0.13, 0.13, W);
      }
    },
    gt({ T, D, M, id }) {
      const [at, on] = TAIL[id];
      const w = M.wide * 0.98;
      const [y, z] = [M.top(at) + (on === "roof" ? 0.24 : 0.36), M.z(at - 2)];
      foil(D, y, z, w, 0.3, 0.05, 0.09, CARBON);
      foil(T, y + 0.1, z - 0.24, w, 0.1, 0.03, 0.06, W);
      for (const e of [-1, 1]) {
        tube(D, [e * w * 0.5, M.top(at) - 0.05, z + 0.06], [e * w * 0.5, y + 0.03, z - 0.1], 0.02, STEEL);
        tube(D, [e * w * 0.5, M.top(at) - 0.05, z - 0.14], [e * w * 0.5, y + 0.03, z - 0.14], 0.02, STEEL);
        T.box(e * (w + 0.01), y - 0.12, z - 0.16, 0.012, 0.32, 0.19, W);
      }
    },
    twin({ T, D, M, id }) {
      const [at, on] = TAIL[id];
      const w = M.wide * 0.9;
      const [y, z] = [M.top(at) + (on === "roof" ? 0.12 : 0.22), M.z(at - 4)];
      foil(T, y, z, w, 0.26, 0.045, 0.05, W);
      foil(D, y + 0.2, z - 0.05, w, 0.22, 0.04, 0.06, CARBON);
      for (const e of [-1, 1]) {
        D.box(e * w * 0.55, M.top(at) - 0.05, z - 0.1, 0.018, y - M.top(at) + 0.08, 0.08, CARBON);
        T.box(e * w, y - 0.06, z - 0.12, 0.014, 0.36, 0.15, W);
      }
    },
  },
  b: {
    lip({ D, M }) {
      // one plate that follows the round of the bumper
      const y = M.low(12);
      const n = 16;
      const edge = (u, out) => [
        u * M.wide * (0.93 + out * 0.03),
        M.z(6) + 0.02 - u * u * u * u * 0.42 - Math.abs(u) * 0.05 + out * 0.11,
      ];
      for (let i = 0; i < n; i++) {
        const [u, v] = [-1 + (2 * i) / n, -1 + (2 * (i + 1)) / n];
        const [a, b, c, d] = [edge(u, 0), edge(v, 0), edge(v, 1), edge(u, 1)];
        const P = (q, h) => [q[0], y + h, q[1]];
        D.quad(P(a, 0), P(b, 0), P(c, -0.012), P(d, -0.012), CARBON, null, [0, 1, 0]);
        D.quad(P(a, -0.03), P(b, -0.03), P(c, -0.03), P(d, -0.03), CARBON, null, [0, -1, 0]);
        D.quad(P(d, -0.03), P(c, -0.03), P(c, -0.012), P(d, -0.012), rgb(0x3a3d42), null, [0, 0.2, 1]);
        D.quad(
          P(a, 0),
          P(b, 0),
          [b[0], y + 0.05, b[1] - 0.12],
          [a[0], y + 0.05, a[1] - 0.12],
          CARBON,
          null,
          [0, 0.6, 0.6],
        );
      }
    },
    race({ T, D, G, M }) {
      MAKE.b.lip({ D, M });
      const y = M.low(12);
      for (const e of [-1, 1]) {
        for (const k of [0, 1]) T.box(e * M.wide * (0.93 + k * 0.02), y + 0.16 + k * 0.13, M.z(24 + k * 5), 0.012, 0.02, 0.15, W, 0.012, 0.13, -0.04); // prettier-ignore
        lamp(G, e * M.wide * 0.5, y + 0.17, M.z(4) - 0.02, 0.055, [2.6, 2.4, 1.7]);
        D.cyl(e * M.wide * 0.5, y + 0.17, M.z(8), 0.07, 0.12, SOFT, "z", 0.07, 12);
      }
      D.box(0, y + 0.02, M.z(3), M.wide * 0.34, 0.12, 0.03, SOFT);
    },
    bull({ D, G, M }) {
      const y = M.low(10);
      const z = M.z(0) + 0.1;
      const [w, h] = [M.wide * 0.62, 0.56];
      const P = [[-w, y + 0.1, z - 0.1], [-w * 0.92, y + h, z], [w * 0.92, y + h, z], [w, y + 0.1, z - 0.1]]; // prettier-ignore
      for (let i = 0; i < 3; i++) tube(D, P[i], P[i + 1], 0.032, STEEL, 10);
      tube(D, [-w * 0.97, y + 0.3, z - 0.05], [w * 0.97, y + 0.3, z - 0.05], 0.026, STEEL, 10);
      for (const e of [-1, 1]) {
        tube(D, [e * w * 0.45, y + 0.1, z - 0.1], [e * w * 0.45, y + h, z], 0.026, STEEL, 10);
        D.cyl(e * w * 0.7, y + h + 0.08, z, 0.09, 0.09, SOFT, "z", 0.09, 14);
        lamp(G, e * w * 0.7, y + h + 0.08, z + 0.047, 0.075, [2.8, 2.5, 1.8]);
      }
    },
  },
  r: {
    fins({ D, M }) {
      const y = M.low(M.L - 10);
      D.box(0, y - 0.03, M.z(M.L - 10), M.wide * 0.7, 0.05, 0.14, CARBON, M.wide * 0.66, 0.1, -0.05);
      for (let i = -3; i <= 3; i++) D.box(i * M.wide * 0.17, y - 0.06, M.z(M.L - 4), 0.012, 0.13, 0.11, CARBON, 0.012, 0.07, -0.03); // prettier-ignore
    },
    twin({ D, M }) {
      MAKE.r.fins({ D, M });
      for (const e of [-1, 1]) pipe(D, e * M.wide * 0.52, M.low(M.L - 10) + 0.04, M.z(M.L) - 0.04, 0.055);
    },
    quad({ D, M }) {
      MAKE.r.fins({ D, M });
      for (const e of [-1, 1]) for (const k of [0, 1]) pipe(D, e * (M.wide * 0.4 + k * 0.14), M.low(M.L - 10) + 0.045, M.z(M.L) - 0.05, 0.06); // prettier-ignore
    },
  },
  k: {
    sport({ T, D, M }) {
      const [a, b] = [M.axles[0] + 42, M.axles[1] - 42];
      const y = M.low((a + b) / 2);
      for (const e of [-1, 1]) {
        T.box(
          e * M.wide * 0.965,
          y - 0.05,
          M.z((a + b) / 2),
          0.05,
          0.11,
          (M.z(a) - M.z(b)) / 2,
          W,
          0.02,
          (M.z(a) - M.z(b)) / 2,
        );
        D.box(e * M.wide * 0.99, y - 0.075, M.z((a + b) / 2), 0.07, 0.025, (M.z(a) - M.z(b)) / 2, CARBON);
      }
    },
    wide({ T, D, M, spec }) {
      MAKE.k.sport({ T, D, M });
      const { r, y } = spec.arch;
      for (const a of M.axles)
        for (const e of [-1, 1]) {
          const n = 16;
          const P = (k, q, x) => {
            const t = (k / n) * Math.PI;
            return [e * x, y + Math.sin(t) * q, M.z(a) + Math.cos(t) * q];
          };
          for (let k = 0; k < n; k++) {
            const [x0, x1] = [M.wide * 0.95, M.wide + 0.075];
            const c = [0, y, M.z(a)];
            T.quad(P(k, r + 0.11, x0), P(k + 1, r + 0.11, x0), P(k + 1, r + 0.06, x1), P(k, r + 0.06, x1), W, c);
            T.quad(P(k, r + 0.06, x1), P(k + 1, r + 0.06, x1), P(k + 1, r - 0.01, x1), P(k, r - 0.01, x1), W, null, [e, 0, 0]); // prettier-ignore
            D.quad(P(k, r - 0.01, x1), P(k + 1, r - 0.01, x1), P(k + 1, r - 0.01, x0), P(k, r - 0.01, x0), CARBON, null, [0, -1, 0]); // prettier-ignore
            if (k % 4 === 2) {
              const p = P(k + 0.5, r + 0.03, x1 + 0.004);
              D.sphere(p[0], p[1], p[2], 0.012, 0.012, 0.012, STEEL, 6, 4);
            }
          }
        }
    },
  },
  o: {
    melon({ D, M, id }) {
      const [at] = roofAt(M, id);
      const y = M.top(at) + 0.02;
      const w = M.half(at) * 0.46;
      for (const [x, z, a, b] of [[0, 0.42, w, 0.02], [0, -0.42, w, 0.02], [w, 0, 0.02, 0.42], [-w, 0, 0.02, 0.42]]) for (const h of [0.03, 0.13]) D.box(x, y + h, M.z(at) + z, a, 0.06, b, rgb(0xa9743f)); // prettier-ignore
      for (let i = 0; i < 7; i++) {
        const [x, z] = [((i % 3) - 1) * w * 0.6, M.z(at) + (Math.floor(i / 3) - 0.7) * 0.29];
        const h = y + 0.13 + (i > 5 ? 0.18 : 0);
        D.sphere(x, h, z, 0.14, 0.125, 0.165, rgb(0x1e6b2c), 12, 8);
        for (let k = 0; k < 6; k++) {
          const t = (k / 6) * TAU;
          D.sphere(x + Math.cos(t) * 0.05, h + Math.sin(t) * 0.045, z, 0.094, 0.084, 0.162, rgb(0x8ecf5a), 5, 6);
        }
      }
    },
    surf({ T, D, M, id }) {
      const [at] = roofAt(M, id);
      const y = M.top(at) + 0.08;
      const n = 14;
      const long = 1.15;
      const wide = (u) => 0.25 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.6);
      for (let k = 0; k < n; k++) {
        const [u, v] = [-1 + (2 * k) / n, -1 + (2 * (k + 1)) / n];
        const h = (q) => y + 0.02 + Math.pow(Math.abs(q), 3) * 0.13;
        const P = (q, e, up) => [e * wide(q), h(q) + up, M.z(at) + q * long];
        const c = [0, y + 0.02, M.z(at)];
        for (const [e0, e1, col] of [[-1, -0.25, rgb(0xfdf6e6)], [-0.25, 0.25, rgb(0xe8542c)], [0.25, 1, rgb(0xfdf6e6)]]) D.quad(P(u, e0, 0.03), P(v, e0, 0.03), P(v, e1, 0.03), P(u, e1, 0.03), col, null, [0, 1, 0]); // prettier-ignore
        D.quad(P(u, -1, 0), P(v, -1, 0), P(v, 1, 0), P(u, 1, 0), rgb(0xd8cfb9), null, [0, -1, 0]);
        for (const e of [-1, 1]) D.quad(P(u, e, 0), P(v, e, 0), P(v, e, 0.03), P(u, e, 0.03), rgb(0xe8542c), c);
      }
      for (const z of [-0.45, 0.45]) D.box(0, y - 0.07, M.z(at) + z, M.half(at) * 0.6, 0.07, 0.03, CARBON);
      D.box(0, y - 0.13, M.z(at) - long * 0.8, 0.008, 0.16, 0.08, CARBON, 0.008, 0.05, -0.04);
      T.box(0, y - 0.05, M.z(at), 0.01, 0.01, 0.01, W);
    },
    lights({ D, G, M, id }) {
      const [at, front] = roofAt(M, id);
      const y = M.top(front) + 0.03;
      D.box(0, y - 0.02, M.z(front), M.half(at) * 0.6, 0.11, 0.05, CARBON);
      for (let i = -2; i <= 2; i++) {
        D.cyl(i * M.half(at) * 0.235, y + 0.06, M.z(front) + 0.05, 0.085, 0.09, SOFT, "z", 0.085, 14);
        lamp(G, i * M.half(at) * 0.235, y + 0.06, M.z(front) + 0.098, 0.07, [2.9, 2.6, 1.9]);
      }
    },
    scoop({ T, D, M, id }) {
      const [, front] = roofAt(M, id);
      const [y, z] = [M.top(front) - 0.02, M.z(front)];
      T.box(0, y, z - 0.22, 0.17, 0.17, 0.26, W, 0.13, 0.17, -0.08);
      D.box(0, y + 0.03, z + 0.035, 0.145, 0.11, 0.008, rgb(0x060607), 0.12, 0.008, -0.01);
    },
    goat({ D, M, id }) {
      const [at] = roofAt(M, id);
      const [y, z] = [M.top(at) + 0.01, M.z(at)];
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
  },
};
const pipe = (mb, x, y, z, r) => {
  mb.cyl(x, y, z + 0.06, r, 0.18, rgb(0xd9dde0), "z", r, 14);
  lamp(mb, x, y, z - 0.032, r * 0.78, rgb(0x070708), -1);
};
/** The middle of the roof, and its front edge, in centimetres behind the nose. */
const ROOF = { mazda2: [255, 200], p2008: [270, 195], megane: [270, 215], focus: [300, 205], arkana: [275, 205], combo: [290, 175], tiggo8: [300, 200] }; // prettier-ignore
const roofAt = (M, id) => ROOF[id];

/** Rims, one for all cars: radius 1, half as wide as the car wants. T takes the colour of the rim. */
const RIMS = {
  five: { n: 5, w0: 0.1, w1: 0.16, deep: 0.1 },
  mesh: { n: 10, w0: 0.045, w1: 0.05, deep: 0.06, cross: true },
  blade: { n: 9, w0: 0.06, w1: 0.09, deep: 0.12, twist: 0.55 },
  dish: { n: 5, w0: 0.09, w1: 0.09, deep: 0.42 },
  star: { n: 6, w0: 0.1, w1: 0.05, deep: 0.08, star: true },
};
function buildRim(o) {
  const [T, D] = [new MB(), new MB()];
  const ring = (x, r, a) => [x, Math.sin(a) * r, Math.cos(a) * r];
  const N = 30;
  for (const s of [-1, 1])
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * TAU, ((i + 1) / N) * TAU];
      const c = [0, 0, 0];
      const band = (mb, x0, r0, x1, r1, col, inwards) => {
        const m = (a + b) / 2;
        const n = [(r0 - r1) * s, 0, 0].map((v, k) => (k ? [0, Math.sin(m), Math.cos(m)][k] * Math.abs(x1 - x0) * (inwards ? -1 : 1) : Math.abs(r0 - r1) * s)); // prettier-ignore
        mb.quad(ring(s * x0, r0, a), ring(s * x0, r0, b), ring(s * x1, r1, b), ring(s * x1, r1, a), col, null, n);
      };
      // tyre: tread, shoulder, side with a pale ring
      D.quad(ring(0, 1, a), ring(0, 1, b), ring(s * 0.76, 0.995, b), ring(s * 0.76, 0.995, a), rgb(0x141517), c);
      band(D, 0.76, 0.995, 0.96, 0.93, rgb(0x141517));
      band(D, 0.96, 0.93, 0.99, 0.84, i % 6 < 2 ? rgb(0xd8d8d2) : rgb(0x17181b));
      band(D, 0.99, 0.84, 0.9, 0.79, rgb(0x17181b));
      // the rim: outer lip, then a barrel that goes in as deep as the spokes lie
      band(T, 0.94, 0.8, 0.94, 0.745, W);
      band(T, 0.94, 0.745, 0.88 - o.deep, 0.72, W, true);
      band(D, 0.3, 0.72, 0.3, 0, rgb(0x101113));
      band(D, 0.36, 0.52, 0.36, 0.16, rgb(0x8d9297)); // the disc
    }
  const x = 0.86 - o.deep;
  for (const s of [-1, 1]) {
    for (let i = 0; i < o.n; i++) {
      const a = (i / o.n) * TAU;
      const spoke = (a0, a1, w0, w1, r0 = 0.1, r1 = 0.75) => {
        const at = (r, q, e, h) => {
          const [y, z] = [Math.sin(q) * r + Math.cos(q) * e, Math.cos(q) * r - Math.sin(q) * e];
          return [s * h, y, z];
        };
        const h0 = x + 0.02;
        const P = [at(r0, a0, -w0, h0), at(r0, a0, w0, h0), at(r1, a1, w1, x + o.deep * 0.35), at(r1, a1, -w1, x + o.deep * 0.35)]; // prettier-ignore
        const B = P.map((p) => [p[0] - s * 0.12, p[1], p[2]]);
        T.quad(...P, W, null, [s, 0, 0]);
        const c = [0, 1, 2].map((k) => P.concat(B).reduce((v, p) => v + p[k], 0) / 8);
        T.quad(P[0], P[3], B[3], B[0], W, c);
        T.quad(P[1], P[2], B[2], B[1], W, c);
      };
      if (o.cross) {
        spoke(a, a + 0.32, o.w0, o.w1);
        spoke(a, a - 0.32, o.w0, o.w1);
      } else if (o.star) {
        const r = 0.74;
        const at = (k, q) => [s * (x + 0.02), Math.sin(k) * q, Math.cos(k) * q];
        // two triangles over each other
        const [p, q] = [a, a + (TAU / 6) * 2];
        const line = (u, v) => {
          const [A, B] = [at(u, r), at(v, r)];
          const d = [B[1] - A[1], B[2] - A[2]];
          const l = Math.hypot(...d);
          const m = [(-d[1] / l) * 0.055, (d[0] / l) * 0.055];
          T.quad([A[0], A[1] - m[0], A[2] - m[1]], [A[0], A[1] + m[0], A[2] + m[1]], [B[0], B[1] + m[0], B[2] + m[1]], [B[0], B[1] - m[0], B[2] - m[1]], W, null, [s, 0, 0]); // prettier-ignore
        };
        line(p, q);
      } else spoke(a, a + (o.twist || 0), o.w0, o.w1);
    }
    T.cyl(s * (x - 0.02), 0, 0, 0.17, 0.14, W, "x", 0.17, 16);
    D.cyl(s * (x + 0.055), 0, 0, 0.09, 0.03, CARBON, "x", 0.09, 12);
  }
  return { T, D };
}

// ---------- decals ----------
const css = (hex, k = 1) => `rgb(${[16, 8, 0].map((s) => Math.min(255, Math.round(((hex >> s) & 255) * k))).join()})`;
const seeded = (s) => () => {
  s = (s * 1103515245 + 12345) & 0x7fffffff;
  return s / 0x7fffffff;
};
/** Paints under the painting of the car: g is in pixels of the view, x backwards along the car (front and rear: outwards from the middle), y down (top: outwards). */
const DECAL = {
  stripes(g, view, w, h, c) {
    g.fillStyle = c(1);
    if (view === "top") g.fillRect(0, h * 0.07, w, h * 0.2);
    else if (view !== "side") g.fillRect(w * 0.07, 0, w * 0.2, h);
    g.fillStyle = c(0.7);
    if (view === "top") g.fillRect(0, h * 0.3, w, h * 0.035);
    else if (view !== "side") g.fillRect(w * 0.3, 0, w * 0.035, h);
  },
  side(g, view, w, h, c) {
    if (view !== "side") return;
    g.fillStyle = c(1);
    g.beginPath();
    g.moveTo(0, h * 0.62);
    g.quadraticCurveTo(w * 0.5, h * 0.6, w, h * 0.46);
    g.lineTo(w, h * 0.58);
    g.quadraticCurveTo(w * 0.5, h * 0.68, 0, h * 0.67);
    g.fill();
    g.fillStyle = c(0.65);
    g.fillRect(0, h * 0.71, w, h * 0.022);
  },
  checks(g, view, w, h, c) {
    const s = view === "side" ? w / 26 : view === "top" ? w / 26 : w / 6;
    const from = view === "side" ? 13 : view === "top" ? 9 : 0;
    for (let i = from; i < 28; i++)
      for (let j = 0; j < 14; j++) {
        if ((i + j) % 2) continue;
        const k = view === "side" ? Math.min(1, (i - from) / 9) : 1;
        if (view === "top" && i > 17) continue;
        g.fillStyle = c(1);
        const q = s * (0.25 + 0.75 * k);
        g.fillRect(i * s + (s - q) / 2, j * s + (s - q) / 2, q, q);
      }
  },
  flames(g, view, w, h, c) {
    if (view === "rear") return;
    const tongue = (x0, y0, x1, y1, fat) => {
      g.beginPath();
      g.moveTo(x0, y0 - fat);
      g.bezierCurveTo(x0 + (x1 - x0) * 0.35, y0 - fat * 1.5, x0 + (x1 - x0) * 0.5, y1 + fat * 0.9, x1, y1);
      g.bezierCurveTo(x0 + (x1 - x0) * 0.55, y1 + fat * 1.6, x0 + (x1 - x0) * 0.3, y0 + fat * 0.4, x0, y0 + fat);
      g.fill();
    };
    for (const [k, col] of [
      [1, c(1)],
      [0.72, "#ffb01f"],
      [0.42, "#fff2a0"],
    ]) {
      // prettier-ignore
      g.fillStyle = col;
      if (view === "side") {
        for (const [y, x, up] of [[0.62, 0.62, -0.1], [0.72, 0.78, -0.06], [0.82, 0.55, -0.03], [0.55, 0.36, -0.07]]) tongue(-5, h * y, w * x * k, h * (y + up), h * 0.075 * k); // prettier-ignore
      } else if (view === "top") {
        for (const [y, x] of [[0.1, 0.24], [0.36, 0.3], [0.62, 0.25], [0.86, 0.32]]) tongue(-5, h * y, w * x * k, h * (y + 0.05), h * 0.13 * k); // prettier-ignore
      } else {
        g.fillRect(0, h * (0.5 + (1 - k) * 0.16), w, h * 0.5);
      }
    }
  },
  drops(g, view, w, h, c) {
    const r = seeded(view.length * 97 + 5);
    g.fillStyle = c(1);
    const s = view === "side" || view === "top" ? w / 11 : w / 4;
    for (let i = 0; i < (view === "side" ? 15 : 9); i++) {
      const [x, y] = [r() * w, (view === "side" ? 0.35 + r() * 0.5 : r()) * h];
      g.beginPath();
      for (let k = 0; k <= 9; k++) {
        const a = (k / 9) * TAU;
        const q = s * (0.45 + r() * 0.5);
        const p = [x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q * 0.8];
        if (k) g.quadraticCurveTo(x + Math.cos(a - 0.35) * q * 1.3, y + Math.sin(a - 0.35) * q, ...p);
        else g.moveTo(...p);
      }
      g.fill();
    }
  },
  camo(g, view, w, h, c) {
    const r = seeded(view.length * 31 + 11);
    for (const k of [0.75, 0.5, 1.2])
      for (let i = 0; i < 26; i++) {
        g.fillStyle = c(k);
        const [x, y] = [r() * w, r() * h];
        const s = (view === "side" || view === "top" ? w / 14 : w / 5) * (0.5 + r());
        g.beginPath();
        g.ellipse(x, y, s, s * 0.5, r() * 3, 0, 7);
        g.ellipse(x + s * 0.7, y + s * 0.3, s * 0.6, s * 0.4, r() * 3, 0, 7);
        g.fill();
      }
  },
  bolt(g, view, w, h, c) {
    if (view === "rear" || view === "front") return;
    const P = view === "side" ? [[0.02, 0.6], [0.42, 0.52], [0.38, 0.62], [0.72, 0.5], [0.66, 0.61], [0.99, 0.44], [0.6, 0.76], [0.65, 0.66], [0.3, 0.79], [0.35, 0.69]] : [[0, 0], [0.26, 0], [0.22, 0.3], [0.32, 0.32], [0.05, 0.75], [0.12, 0.42], [0, 0.45]]; // prettier-ignore
    for (const [o, col] of [
      [0.012, c(0.45)],
      [0, c(1)],
    ]) {
      // prettier-ignore
      g.fillStyle = col;
      g.beginPath();
      P.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"]((x + o) * w, (y + o * 2) * h));
      g.fill();
    }
  },
  wheat(g, view, w, h, c) {
    if (view === "front") return;
    g.strokeStyle = g.fillStyle = c(1);
    const n = view === "side" ? 11 : 5;
    for (let i = 0; i < n; i++) {
      const x = view === "side" ? w * (0.42 + i * 0.05) : view === "top" ? w * (0.72 + i * 0.05) : w * (0.1 + i * 0.2);
      const y = h * (view === "side" ? 0.95 : 1);
      const tall = h * (view === "side" ? 0.36 + ((i * 7) % 5) * 0.035 : 0.7);
      g.lineWidth = w / 260;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x, y - tall * 0.6, x + tall * 0.12, y - tall);
      g.stroke();
      for (let k = 0; k < 7; k++)
        for (const e of [-1, 1]) {
          const u = 0.62 + k * 0.055;
          g.beginPath();
          g.ellipse(x + tall * 0.12 * u * u + e * tall * 0.035, y - tall * u, tall * 0.022, tall * 0.05, e * 0.5, 0, 7);
          g.fill();
        }
    }
  },
  split(g, view, w, h, c) {
    g.fillStyle = c(1);
    if (view === "front") return g.fillRect(0, 0, w, h);
    if (view === "rear") return;
    const n = 7;
    g.beginPath();
    g.moveTo(0, 0);
    for (let i = 0; i <= n; i++) g.lineTo(w * (0.47 + (i % 2 ? 0.035 : -0.01)), (h * i) / n);
    g.lineTo(0, h);
    g.fill();
  },
  galaxy(g, view, w, h, c) {
    const r = seeded(77);
    const q = g.createLinearGradient(0, 0, w, h);
    q.addColorStop(0, "#1a0d3a");
    q.addColorStop(0.35, c(0.8));
    q.addColorStop(0.65, "#2b1a6b");
    q.addColorStop(1, "#06122e");
    g.fillStyle = q;
    g.fillRect(-5, -5, w + 10, h + 10);
    for (let i = 0; i < 190; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      g.beginPath();
      g.arc(r() * w, r() * h, (w / 900) * (0.6 + r() * 2.2), 0, 7);
      g.fill();
    }
  },
};
/** What goes under the painting of a car with this look, for paintCar(); null = nothing. */
export function under(mods) {
  const f = DECAL[mods?.d];
  if (!f) return null;
  const hex = hexOf("p", mods.c || "white") ?? 0xffffff;
  return (g, view, w, h) => f(g, view, w, h, (k) => css(hex, k));
}

// ---------- the engine ----------
/** Five groups that light up one by one. levels = mods.e: the better a part, the more there is of it, and the more it shines. */
export function buildBay(spec, zOf, F, levels) {
  const M = measures(spec, zOf, F);
  const { long, bonnet } = { long: M.axles[0], bonnet: 96 };
  const y = M.top(62) - 0.12; // how high things may stand
  const w = M.wide * 0.62;
  const z = (cm) => M.z(cm);
  const G = Object.fromEntries(["room", "motor", "turbo", "gears", "tank"].map((k) => [k, new MB()]));
  const [motor, turbo, gears, , tank] = levels;
  const [black, grey, alu] = [rgb(0x15171a), rgb(0x3a3e44), rgb(0xa9b0b6)];
  const cover = [rgb(0x2b2f35), rgb(0x9aa2a8), rgb(0xb3121d), rgb(0xe0a526)][motor];
  // the room itself: walls, wheel houses, a strut from side to side, radiator, battery
  const R = G.room;
  R.box(0, 0.24, z((30 + bonnet) / 2), w, 0.02, (z(30) - z(bonnet)) / 2, black);
  R.box(0, 0.24, z(bonnet), w, y - 0.2, 0.03, grey);
  for (const e of [-1, 1]) {
    R.box(e * (w + 0.02), 0.24, z((30 + bonnet) / 2), 0.02, y - 0.28, (z(30) - z(bonnet)) / 2, rgb(0x4a4f56));
    R.cyl(e * w * 0.86, y - 0.05, z(long - 4), 0.1, 0.1, grey, "y", 0.075, 14);
    R.cyl(e * w * 0.86, y + 0.01, z(long - 4), 0.035, 0.04, alu, "y", 0.035, 10);
  }
  tube(
    R,
    [-w * 0.86, y + 0.02, z(long - 4)],
    [w * 0.86, y + 0.02, z(long - 4)],
    0.022,
    motor > 1 ? rgb(0xb3121d) : alu,
    10,
  );
  R.box(0, 0.28, z(33), w * 0.82, y - 0.36, 0.03, rgb(0x22252a));
  for (const e of [-1, 1]) R.cyl(e * w * 0.38, 0.28 + (y - 0.36) / 2, z(37), 0.15, 0.03, black, "z", 0.15, 16);
  R.box(w * 0.74, y - 0.2, z(50), 0.12, 0.17, 0.085, rgb(0x20242a));
  R.box(w * 0.74, y - 0.03, z(50), 0.12, 0.02, 0.085, rgb(0x2d56a8));
  for (const [e, c] of [[-1, 0xc8202a], [1, 0x202226]]) R.cyl(w * 0.74 + e * 0.07, y + 0.005, z(50), 0.018, 0.035, rgb(c), "y", 0.018, 8); // prettier-ignore
  R.cyl(-w * 0.8, y - 0.08, z(42), 0.055, 0.14, rgb(0xdde3e6), "y", 0.055, 12);
  R.cyl(-w * 0.8, y + 0.005, z(42), 0.03, 0.03, rgb(0x2f7bd6), "y", 0.03, 10);

  // the motor: block, head, cover with ribs, plugs, belts
  const E = G.motor;
  const mz = z(61);
  E.box(0.02, 0.3, mz, 0.3, y - 0.46, 0.17, rgb(0x55595e));
  E.box(0.02, y - 0.17, mz, 0.29, 0.09, 0.14, alu);
  E.box(0.02, y - 0.08, mz, 0.27, 0.06, 0.12, cover, 0.25, 0.1);
  for (let i = 0; i < 6; i++) E.box(-0.19 + i * 0.084, y - 0.02, mz, 0.014, 0.012, 0.095, cover.map((v) => v * 0.75)); // prettier-ignore
  for (let i = 0; i < 4; i++) {
    E.cyl(-0.17 + i * 0.125, y + 0.005, mz + 0.03, 0.02, 0.05, motor ? rgb(0xc8202a) : black, "y", 0.016, 8);
    tube(E, [-0.17 + i * 0.125, y + 0.03, mz + 0.03], [-0.2 + i * 0.05, y - 0.02, mz - 0.14], 0.009, motor ? rgb(0xe8542c) : black, 6); // prettier-ignore
  }
  for (const [b, c, r] of [[0.33, y - 0.16, 0.05], [0.33, y - 0.3, 0.07], [0.33, y - 0.24, 0.035]]) E.cyl(b, c, mz + (r - 0.05) * 3, r, 0.035, grey, "x", r, 14); // prettier-ignore
  E.cyl(0.1, y + 0.0, mz - 0.05, 0.035, 0.025, rgb(0xe0a526), "y", 0.035, 10); // the oil cap
  if (motor === 3) for (let i = 0; i < 4; i++) for (const e of [0, 1]) E.cyl(-0.17 + i * 0.125, y + 0.07, mz - 0.09 + e * 0.02, 0.034, 0.09, alu, "y", 0.045, 12); // prettier-ignore

  // the turbo: a snail with a big mouth, pipes to the intercooler in front, and a filter
  const U = G.turbo;
  const snail = (x, s) => {
    const [cy, cz] = [y - 0.13, z(47)];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU * 0.85;
      const r = 0.045 * s * (1 - i * 0.05);
      const p = (k) => [x, cy + Math.sin(k) * 0.075 * s, cz + Math.cos(k) * 0.075 * s];
      tube(U, p(a), p(a + 0.68), r, turbo > 1 ? rgb(0xd5dadd) : rgb(0x868c91), 8);
    }
    U.cyl(x - 0.06 * s, cy, cz, 0.055 * s, 0.09 * s, alu, "x", 0.045 * s, 14);
    U.cyl(x + 0.05 * s, cy, cz, 0.07 * s, 0.06 * s, rgb(0x7a4a2c), "x", 0.06 * s, 14);
  };
  snail(-0.28, turbo ? 1.15 : 0.8);
  if (turbo > 0) snail(0.18, 1);
  const hose = turbo > 1 ? rgb(0x2a66e0) : turbo ? rgb(0xc8202a) : black;
  tube(U, [-0.36, y - 0.13, z(47)], [-w * 0.78, y - 0.1, z(56)], 0.045, hose, 10);
  U.cyl(-w * 0.82, y - 0.08, z(64), 0.085, 0.2, turbo ? rgb(0xd13a2a) : black, "z", 0.06, 16);
  tube(U, [-0.2, y - 0.2, z(45)], [-0.3, y - 0.3, z(34)], 0.04, hose, 10);
  if (turbo > 1) {
    U.box(0, 0.42, z(28), w * 0.62, 0.13, 0.035, alu);
    for (let i = 0; i < 9; i++) U.box(0, 0.43 + i * 0.013, z(28) + 0.036, w * 0.6, 0.004, 0.002, grey);
  }
  if (turbo === 3) U.sphere(-0.28, y - 0.02, z(47), 0.045, 0.045, 0.045, rgb(0x9b4bff), 10, 8);

  // the gearbox behind the motor, with its lever
  const B = G.gears;
  const col = [rgb(0x7d8388), rgb(0x9aa2a8), rgb(0x3b6fd8), rgb(0xe0a526)][gears];
  B.cyl(-0.42, y - 0.26, mz, 0.15, 0.2, col, "x", 0.11, 16);
  B.cyl(-0.54, y - 0.26, mz, 0.09, 0.1, col, "x", 0.07, 14);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    B.cyl(-0.33, y - 0.26 + Math.sin(a) * 0.145, mz + Math.cos(a) * 0.145, 0.014, 0.03, alu, "x", 0.014, 6);
  }
  tube(B, [-0.45, y - 0.12, mz], [-0.45, y - 0.02, mz - 0.03], 0.012, alu, 6);
  if (gears > 1) for (const e of [0, 1]) for (let i = 0; i < 12; i++) B.box(-0.45 - e * 0.05, y - 0.11 + Math.sin((i / 12) * TAU) * 0.055, mz + 0.2 + Math.cos((i / 12) * TAU) * 0.055, 0.012, 0.018, 0.009, col); // prettier-ignore

  // bottles of nitro
  const N = G.tank;
  const bottle = (x, cz, c) => {
    N.cyl(x, y - 0.12, cz, 0.062, 0.34, c, "z", 0.062, 16);
    N.sphere(x, y - 0.12, cz + 0.17, 0.062, 0.062, 0.045, c, 14, 8);
    N.cyl(x, y - 0.12, cz + 0.23, 0.02, 0.05, alu, "z", 0.02, 10);
    N.box(x, y - 0.075, cz, 0.05, 0.018, 0.1, rgb(0xf4f4f1));
    tube(N, [x, y - 0.12, cz + 0.25], [0.1, y + 0.03, mz + 0.05], 0.009, rgb(0x33e0ff), 6);
  };
  const blue = tank === 3 ? rgb(0x9b4bff) : rgb(0x2468e8);
  if (tank) bottle(w * 0.45, z(78), blue);
  else N.box(w * 0.5, y - 0.2, z(80), 0.12, 0.14, 0.09, rgb(0x2a2d31));
  if (tank > 1) bottle(w * 0.45 + 0.14, z(78), blue);
  if (tank > 2) bottle(w * 0.45 - 0.14, z(78), blue);
  const at = {
    motor: [0.02, y, mz],
    turbo: [-0.28, y - 0.08, z(47)],
    gears: [-0.45, y - 0.2, mz],
    tank: [w * 0.5, y - 0.1, z(78)], // prettier-ignore
    tyres: [M.wide * 0.98, spec.wheel.r, M.z(M.axles[0])],
  };
  return { groups: G, at };
}

/** Everything of one body that the garage can put on it; made when it is first wanted. */
export function makeAddons(R, spec, zOf, F) {
  const M = measures(spec, zOf, F);
  const made = new Map();
  return {
    get(k, id) {
      const key = k + id;
      if (!made.has(key)) {
        const p = { T: new MB(), D: new MB(), G: new MB() };
        MAKE[k]?.[id]?.({ ...p, M, id: spec.id, spec });
        made.set(key, Object.fromEntries(Object.entries(p).map(([n, mb]) => [n, mb.v.length ? R.upload(mb) : null])));
      }
      return made.get(key);
    },
    bay(levels) {
      const key = "bay" + levels.join("");
      if (!made.has(key)) {
        const { groups, at } = buildBay(spec, zOf, F, levels);
        made.set(key, { at, groups: Object.fromEntries(Object.entries(groups).map(([n, mb]) => [n, R.upload(mb)])) });
      }
      return made.get(key);
    },
    spots: { tail: [0, M.top(TAIL[spec.id][0]) + 0.1, M.z(TAIL[spec.id][0])], nose: [0, 0.4, M.z(0)], back: [0, 0.45, M.z(M.L)], roof: [0, M.top(ROOF[spec.id][0]), M.z(ROOF[spec.id][0])], side: [M.wide, 0.5, 0], wheel: [M.wide, spec.wheel.r, M.z(M.axles[0])], bonnet: [0, M.top(60), M.z(60)] }, // prettier-ignore
    low: M.low(200),
    long: M.L / 100,
    wide: M.wide,
  };
}
const rims = new Map();
export function rimOf(R, id) {
  if (!RIMS[id]) return null;
  if (!rims.has(id)) {
    const { T, D } = buildRim(RIMS[id]);
    rims.set(id, { T: R.upload(T), D: R.upload(D) });
  }
  return rims.get(id);
}
export const FINISH = Object.fromEntries(LOOKS.f.list.map((o, i) => [o.id, i]));
/** Windows: colour, and how much of it. */
export const PANES = {
  "": [0, 0, 0, 0],
  dark: [0.01, 0.01, 0.012, 0.9],
  blue: [0.1, 0.35, 0.9, 0.8],
  fire: [0.95, 0.5, 0.08, 0.8],
};
