// The rims of the garage: one shape for all cars, radius 1, half as wide as the car wants; x points outwards. T takes the colour of the rim, D has its own colours, G shines.
import { MB, rgb } from "./mesh.js";
import { CARBON, DARKSTEEL, ICE, RUST, STEEL, TAU, W, seeded, spike, tube } from "./shapes.js";

/** n spokes, w0/w1 = half their width at the hub and at the edge, deep = how far they lie inside; anything else is a small painter of its own: draw(kit). */
const RIMS = {
  five: { n: 5, w0: 0.1, w1: 0.16, deep: 0.1 },
  pairs: { n: 5, w0: 0.045, w1: 0.05, deep: 0.08, pair: 0.13 },
  mesh: { n: 10, w0: 0.045, w1: 0.05, deep: 0.06, cross: true },
  blade: { n: 9, w0: 0.06, w1: 0.09, deep: 0.12, twist: 0.55 },
  dish: { n: 5, w0: 0.09, w1: 0.09, deep: 0.42 },
  gravel: { n: 15, w0: 0.03, w1: 0.045, deep: 0.05, mud: true },
  star: { n: 0, deep: 0.08, draw: star },
  steel: { n: 0, deep: 0.14, draw: steel },
  lock: { n: 8, w0: 0.08, w1: 0.1, deep: 0.2, draw: lock, mud: true },
  disc: { n: 0, deep: 0.06, draw: disc },
  tri: { n: 3, w0: 0.16, w1: 0.07, deep: 0.07, twist: 0.5, draw: glowRing },
  wire: { n: 0, deep: 0.16, draw: wire },
  spikes: { n: 6, w0: 0.07, w1: 0.05, deep: 0.1, draw: spikes, rust: true, mud: true },
  saw: { n: 0, deep: 0.05, draw: saw, rust: true, mud: true },
};

function star({ T, s, x, line }) {
  // the shield of David: two triangles that lie over each other
  const R = 0.735;
  for (let i = 0; i < 6; i++) line(T, x + (i % 2) * 0.012, (i / 6) * TAU, ((i + 2) / 6) * TAU, R, 0.05);
  T.cyl(s * (x - 0.05), 0, 0, 0.3, 0.05, W, "x", 0.3, 20);
}
function steel({ T, D, s, x, ring }) {
  // pressed steel: a bowl with round holes
  const n = 40;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    const face = (x0, r0, x1, r1) => T.quad(ring(s * x0, r0, a), ring(s * x0, r0, b), ring(s * x1, r1, b), ring(s * x1, r1, a), W, null, [s, 0, 0]); // prettier-ignore
    face(x - 0.02, 0.76, x + 0.05, 0.62);
    face(x + 0.05, 0.62, x + 0.05, 0.3);
    face(x + 0.05, 0.3, x - 0.04, 0.2);
  }
  for (let i = 0; i < 10; i++) {
    const [y, z] = ring(0, 0.5, (i / 10) * TAU).slice(1);
    D.cyl(s * (x + 0.052), y, z, 0.075, 0.012, rgb(0x0b0c0d), "x", 0.075, 14);
  }
  for (let i = 0; i < 5; i++) D.sphere(s * (x + 0.05), ...ring(0, 0.27, (i / 5) * TAU).slice(1), 0.03, 0.03, 0.03, STEEL, 6, 4); // prettier-ignore
}
function lock({ D, s, ring }) {
  for (let i = 0; i < 20; i++) D.cyl(s * 0.965, ...ring(0, 0.79, (i / 20) * TAU).slice(1), 0.026, 0.05, STEEL, "x", 0.026, 6); // prettier-ignore
}
function disc({ T, D, s, x, ring }) {
  // closed, for the wind: only five slots
  const n = 40;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    T.quad(ring(s * (x + 0.1), 0.12, a), ring(s * (x + 0.1), 0.12, b), ring(s * (x + 0.06), 0.76, b), ring(s * (x + 0.06), 0.76, a), W, null, [s, 0, 0]); // prettier-ignore
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const at = (q, r) => ring(s * (x + 0.092), r, a + q);
    D.quad(at(-0.05, 0.42), at(0.16, 0.42), at(0.3, 0.68), at(0.17, 0.68), rgb(0x0a0b0c), null, [s, 0, 0]);
  }
}
function glowRing({ G, s, ring }) {
  const n = 36;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    G.quad(ring(s * 0.955, 0.8, a), ring(s * 0.955, 0.8, b), ring(s * 0.955, 0.765, b), ring(s * 0.955, 0.765, a), ICE, null, [s, 0, 0]); // prettier-ignore
  }
}
function wire({ T, D, s, x, ring }) {
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const far = i % 2 ? 0.3 : -0.3;
    tube(T, ring(s * (x + (i % 4 < 2 ? 0.1 : -0.08)), 0.12, a), ring(s * (x + 0.05), 0.75, a + far), 0.011, W, 4);
  }
  // a spinner with two wings
  for (const e of [0, Math.PI]) spike(D, [s * (x + 0.15), 0, 0], ring(0, 1, e + 0.4), 0.22, 0.05, STEEL);
}
function spikes({ D, s, x, ring }) {
  const n = 7;
  for (let i = 0; i < n; i++) spike(D, ring(s * 0.9, 0.52, (i / n) * TAU), [s, ...ring(0, 0.25, (i / n) * TAU).slice(1)], 0.62, 0.06, STEEL); // prettier-ignore
  spike(D, [s * x, 0, 0], [s, 0, 0], 1.1, 0.12, STEEL);
}
function saw({ D, s, x, ring }) {
  const [n, r] = [18, seeded(8)];
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    D.tri([s * (x + 0.06), 0, 0], ring(s * (x + 0.05), 0.7, a), ring(s * (x + 0.05), 0.7, b), r() < 0.35 ? RUST[Math.floor(r() * 4)] : DARKSTEEL, null, [s, 0, 0]); // prettier-ignore
    D.tri(ring(s * (x + 0.05), 0.69, a), ring(s * (x + 0.05), 0.69, b), ring(s * (x + 0.07), 0.8, b), STEEL, null, [s, 0, 0]); // prettier-ignore
  }
  for (let i = 0; i < 4; i++) D.cyl(s * (x + 0.07), ...ring(0, 0.38, (i / 4) * TAU).slice(1), 0.07, 0.02, rgb(0x0b0c0d), "x", 0.07, 12); // prettier-ignore
}

export function buildRim(id) {
  const o = RIMS[id];
  if (!o) return null;
  const [T, D, G] = [new MB(), new MB(), new MB()];
  const ring = (x, r, a) => [x, Math.sin(a) * r, Math.cos(a) * r];
  const N = 30;
  const tread = o.mud ? 0.965 : 1;
  for (const s of [-1, 1])
    for (let i = 0; i < N; i++) {
      const [a, b] = [(i / N) * TAU, ((i + 1) / N) * TAU];
      const c = [0, 0, 0];
      const band = (mb, x0, r0, x1, r1, col, inwards) => {
        const m = (a + b) / 2;
        const k = Math.abs(x1 - x0) * (inwards ? -1 : 1);
        mb.quad(ring(s * x0, r0, a), ring(s * x0, r0, b), ring(s * x1, r1, b), ring(s * x1, r1, a), col, null, [Math.abs(r0 - r1) * s, Math.sin(m) * k, Math.cos(m) * k]); // prettier-ignore
      };
      // tyre: tread, shoulder, side with a pale ring; for rough ground with blocks on it
      D.quad(
        ring(0, tread, a),
        ring(0, tread, b),
        ring(s * 0.76, tread, b),
        ring(s * 0.76, tread, a),
        rgb(0x141517),
        c,
      );
      if (o.mud && (i + (s > 0 ? 1 : 0)) % 2) {
        const P = [0.02, 0.98].map((x) => [ring(s * x, 1.015, a), ring(s * x, 1.015, b), ring(s * x, 0.93, b), ring(s * x, 0.93, a)]); // prettier-ignore
        const mid = [0, 1, 2].map((k) => P.flat().reduce((v, p) => v + p[k], 0) / 8);
        for (const p of P) D.quad(...p, rgb(0x1d1f22), mid);
        for (let k = 0; k < 4; k++) D.quad(P[0][k], P[0][(k + 1) % 4], P[1][(k + 1) % 4], P[1][k], rgb(0x1d1f22), mid);
      }
      band(D, 0.76, tread, 0.96, 0.93, rgb(0x141517));
      band(D, 0.96, 0.93, 0.99, 0.84, !o.mud && i % 6 < 2 ? rgb(0xd8d8d2) : rgb(0x17181b));
      band(D, 0.99, 0.84, 0.9, 0.79, rgb(0x17181b));
      // the rim: outer lip, then a barrel that goes in as deep as the spokes lie
      const [mb, col] = o.rust ? [D, RUST[i % 3]] : [T, W];
      band(mb, 0.94, 0.8, 0.94, 0.745, col);
      band(mb, 0.94, 0.745, 0.88 - o.deep, 0.72, col, true);
      band(D, 0.3, 0.72, 0.3, 0, rgb(0x101113));
      band(D, 0.36, 0.52, 0.36, 0.16, rgb(0x8d9297)); // the disc
    }
  const x = 0.86 - o.deep;
  for (const s of [-1, 1]) {
    const [mb, col] = o.rust ? [D, RUST[2]] : [T, W];
    const spoke = (a0, a1, w0, w1, r0 = 0.1, r1 = 0.75) => {
      const at = (r, q, e, h) => [s * h, Math.sin(q) * r + Math.cos(q) * e, Math.cos(q) * r - Math.sin(q) * e];
      const h0 = x + 0.02;
      const P = [at(r0, a0, -w0, h0), at(r0, a0, w0, h0), at(r1, a1, w1, x + o.deep * 0.35), at(r1, a1, -w1, x + o.deep * 0.35)]; // prettier-ignore
      const B = P.map((p) => [p[0] - s * 0.12, p[1], p[2]]);
      mb.quad(...P, col, null, [s, 0, 0]);
      const c = [0, 1, 2].map((k) => P.concat(B).reduce((v, p) => v + p[k], 0) / 8);
      mb.quad(P[0], P[3], B[3], B[0], col, c);
      mb.quad(P[1], P[2], B[2], B[1], col, c);
    };
    for (let i = 0; i < o.n; i++) {
      const a = (i / o.n) * TAU;
      if (o.cross) for (const e of [-1, 1]) spoke(a, a + 0.32 * e, o.w0, o.w1);
      else if (o.pair) for (const e of [-1, 1]) spoke(a + e * 0.3, a + e * o.pair, o.w0, o.w1, 0.14);
      else spoke(a, a + (o.twist || 0) * s, o.w0, o.w1);
    }
    /** A bar from one point of a circle to another, with sides. */
    const line = (m, h, u, v, r, half) => {
      const [A, B] = [ring(0, r, u), ring(0, r, v)];
      const d = [B[1] - A[1], B[2] - A[2]];
      const l = Math.hypot(...d);
      const q = [(-d[1] / l) * half, (d[0] / l) * half];
      const P = [
        [A, -1],
        [A, 1],
        [B, 1],
        [B, -1],
      ].map(([p, e]) => [s * (h + 0.02), p[1] + q[0] * e, p[2] + q[1] * e]);
      const K = P.map((p) => [p[0] - s * 0.1, p[1], p[2]]);
      const c = [0, 1, 2].map((k) => P.concat(K).reduce((t, p) => t + p[k], 0) / 8);
      m.quad(...P, W, null, [s, 0, 0]);
      for (const [i, j] of [[0, 3], [1, 2]]) m.quad(P[i], P[j], K[j], K[i], W, c); // prettier-ignore
    };
    o.draw?.({ T, D, G, s, x, ring, line });
    mb.cyl(s * (x - 0.02), 0, 0, 0.17, 0.14, col, "x", 0.17, 16);
    D.cyl(s * (x + 0.055), 0, 0, 0.09, 0.03, CARBON, "x", 0.09, 12);
  }
  return { T, D, G };
}
