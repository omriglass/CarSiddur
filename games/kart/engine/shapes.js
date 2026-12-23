// Small shapes the garage builds its parts from (kits.js, roof.js, rims.js), and the measurements of a car they are fitted to.
import { rgb } from "./mesh.js";

export const TAU = Math.PI * 2;
export const W = [1, 1, 1]; // takes the colour of the car
export const CARBON = rgb(0x17181b);
export const SOFT = rgb(0x26282c);
export const STEEL = rgb(0xb9bfc4);
export const DARKSTEEL = rgb(0x5b6167);
export const RUST = [rgb(0x7a3f1f), rgb(0x8e4f27), rgb(0x5f3520), rgb(0x9a6a3c)];
export const LAMP = [2.7, 2.4, 1.7];
export const ICE = [0.5, 2.1, 2.9];
export const RED = [2.8, 0.25, 0.18];

export const seeded = (s) => () => {
  s = (s * 1103515245 + 12345) & 0x7fffffff;
  return s / 0x7fffffff;
};
const sub = (a, b) => a.map((v, k) => v - b[k]);
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];

/** cm = centimetres behind the nose. */
export function measures(spec, zOf, F) {
  const V = spec.views.side;
  const X = (cm) => V.x0 + (cm / 100) * V.k;
  const L = (V.w / V.k) * 100;
  const at = (f) => (cm) => f(X(Math.max(1, Math.min(L - 1, cm))));
  const M = {
    L,
    z: (cm) => zOf(X(cm)),
    top: at(F.top),
    low: at(F.bottom),
    half: at(F.half),
    axles: spec.axles.map((a) => ((a - V.x0) / V.k) * 100),
    wide: spec.halfW,
  };
  /** The line round the nose (e = 1) or the tail (-1), seen from above: u = -1 … 1 across, out = metres outside it → [x, z]. */
  M.round = (e, u, out = 0) => {
    const bend = (e > 0 ? spec.ends.front : spec.ends.rear) + 0.02;
    return [
      u * M.wide * (0.93 + out * 0.3),
      e * (Math.abs(M.z(e > 0 ? 5 : L - 5)) + 0.02 - Math.abs(u) ** 4 * bend - Math.abs(u) * 0.04 + out),
    ];
  };
  return M;
}

/** A board with a wing's cut through it: thick in front, thin behind, tilted; y, z = the middle of its front edge. bow = how far the middle stands higher than the ends. */
export function foil(mb, y, z, half, long, thick, rise, col, bow = 0) {
  const P = [[0, 0], [0.12, 0.5], [0.4, 0.62], [1, 0.1], [1, -0.02], [0.4, -0.18], [0.12, -0.3]]; // prettier-ignore
  const n = bow ? 10 : 1;
  const at = (u, [a, b]) => [u * half, y + b * thick + a * rise + bow * (1 - u * u), z - a * long];
  for (let k = 0; k < n; k++) {
    const [u, v] = [-1 + (2 * k) / n, -1 + (2 * (k + 1)) / n];
    const m = (u + v) / 2;
    const c = [m * half, y + rise * 0.4 + bow * (1 - m * m), z - long * 0.45];
    for (let i = 0; i < P.length; i++) {
      const [p, q] = [P[i], P[(i + 1) % P.length]];
      mb.quad(at(u, p), at(v, p), at(v, q), at(u, q), col, c);
    }
  }
  for (const e of [-1, 1]) for (let i = 1; i < P.length - 1; i++) mb.tri(at(e, P[0]), at(e, P[i]), at(e, P[i + 1]), col, null, [e, 0, 0]); // prettier-ignore
}
export function tube(mb, a, b, r, col, seg = 8, r1 = r) {
  const d = sub(b, a);
  const l = Math.hypot(...d);
  const s = unit(cross(d, Math.abs(d[1]) < 0.9 * l ? [0, 1, 0] : [1, 0, 0]));
  const t = unit(cross(s, d));
  const n = (k) => {
    const w = (k / seg) * TAU;
    return s.map((v, j) => v * Math.cos(w) + t[j] * Math.sin(w));
  };
  const at = (o, q, k) => n(k).map((v, j) => o[j] + v * q);
  const c = a.map((v, k) => (v + b[k]) / 2);
  for (let i = 0; i < seg; i++) {
    mb.tri(at(a, r, i), at(a, r, i + 1), at(b, r1, i + 1), col, c, null, [n(i), n(i + 1), n(i + 1)]);
    if (r1) mb.tri(at(a, r, i), at(b, r1, i + 1), at(b, r1, i), col, c, null, [n(i), n(i + 1), n(i)]);
  }
}
/** A line of tubes. */
export const pipes = (mb, P, r, col, seg = 8) => {
  for (let i = 1; i < P.length; i++) tube(mb, P[i - 1], P[i], r, col, seg);
  for (const p of P.slice(1, -1)) mb.sphere(...p, r, r, r, col, seg, 5);
};
export const spike = (mb, a, dir, long, r, col) => {
  const d = unit(dir);
  tube(mb, a, a.map((v, k) => v + d[k] * long), r, col, 7, 0); // prettier-ignore
};
export const lamp = (mb, x, y, z, r, col, dir = 1) => {
  for (let i = 0; i < 12; i++) {
    const at = (k, q) => [x + Math.cos((k / 12) * TAU) * q, y + Math.sin((k / 12) * TAU) * q, z];
    mb.tri([x, y, z], at(i, r), at(i + 1, r), col, null, [0, 0, dir]);
  }
};
/** The mouth of an exhaust, looking back. */
export const pipe = (mb, x, y, z, r, col = rgb(0xd9dde0), long = 0.18) => {
  mb.cyl(x, y, z + long / 2 - 0.03, r, long, col, "z", r, 14);
  lamp(mb, x, y, z - 0.032, r * 0.78, rgb(0x070708), -1);
};
/** A plate with four corners, t metres thick. */
export function slab(mb, P, t, col) {
  const n = unit(cross(sub(P[1], P[0]), sub(P[3], P[0]))).map((v) => (v * t) / 2);
  const A = P.map((p) => p.map((v, k) => v + n[k]));
  const B = P.map((p) => p.map((v, k) => v - n[k]));
  const c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
  mb.quad(...A, col, c);
  mb.quad(...B, col, c);
  P.forEach((_, i) => {
    const j = (i + 1) % P.length;
    mb.quad(A[i], A[j], B[j], B[i], col, c);
  });
}
/** A band round the nose or the tail: rows = [how far out, height] from top to bottom, all of them joined by faces; or a function of u that gives them. Smooth across, sharp from row to row. */
export function sweep(mb, M, e, rows, col, from = -1, to = 1, n = 22) {
  const at = typeof rows === "function" ? rows : () => rows;
  const point = (u, [out, y]) => {
    const [x, z] = M.round(e, u, out);
    return [x, y, z];
  };
  const count = at(from).length;
  const middle = at((from + to) / 2);
  const deep = [Math.min(...middle.map((r) => r[0])), middle.reduce((t, r) => t + r[1], 0) / count];
  for (let k = 1; k < count; k++) {
    const line = Array.from({ length: n + 1 }, (_, i) => {
      const u = from + ((to - from) * i) / n;
      const [p, q] = [point(u, at(u)[k - 1]), point(u, at(u)[k])];
      const [g, h] = [point(u - 0.02, at(u)[k]), point(u + 0.02, at(u)[k])];
      let normal = unit(cross(sub(h, g), sub(p, q)));
      // away from the inside of the band
      const [x, z] = M.round(e, u, deep[0] - 0.05);
      const c = [x, deep[1], z];
      if (normal.reduce((t, v, j) => t + v * ((p[j] + q[j]) / 2 - c[j]), 0) < 0) normal = normal.map((v) => -v);
      return { p, q, normal };
    });
    for (let i = 0; i < n; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const c = a.p.map((v, j) => (v + b.q[j]) / 2 - a.normal[j]);
      mb.tri(a.p, b.p, b.q, col, c, null, [a.normal, b.normal, b.normal]);
      mb.tri(a.p, b.q, a.q, col, c, null, [a.normal, b.normal, a.normal]);
    }
  }
}
/** Sheets of scrap: each a little crooked, of another rust, with rivets. */
export function scrap(mb, r, P, t = 0.012, bolts = true) {
  const Q = P.map((p) => p.map((v) => v + (r() - 0.5) * 0.035));
  slab(mb, Q, t, r() < 0.2 ? DARKSTEEL : RUST[Math.floor(r() * 4)]);
  if (!bolts) return;
  const n = unit(cross(sub(Q[1], Q[0]), sub(Q[3], Q[0])));
  const c = [0, 1, 2].map((k) => Q.reduce((s, p) => s + p[k], 0) / 4);
  for (const p of Q)
    for (const e of [-1, 1])
      mb.sphere(...p.map((v, k) => v + (c[k] - v) * 0.2 + n[k] * e * t * 0.8), 0.012, 0.012, 0.012, STEEL, 5, 3);
}
/** A chain hanging between two points. */
export function chain(mb, a, b, sag, n, col = DARKSTEEL) {
  for (let i = 0; i < n; i++) {
    const at = (k) => a.map((v, j) => v + (b[j] - v) * (k / n) - (j === 1 ? Math.sin((k / n) * Math.PI) * sag : 0));
    const [p, q] = [at(i), at(i + 1)];
    const m = p.map((v, j) => (v + q[j]) / 2);
    const l = Math.hypot(...sub(q, p)) * 0.62;
    const d = unit(sub(q, p));
    const s = i % 2 ? [0, 1, 0] : unit(cross(d, [0, 1, 0]));
    const o = 0.016;
    for (const e of [-1, 1])
      tube(mb, m.map((v, j) => v - d[j] * l + s[j] * o * e), m.map((v, j) => v + d[j] * l + s[j] * o * e), 0.008, col, 5); // prettier-ignore
  }
}
/** A tyre lying (axis y) or standing (axis x or z). */
export function tyre(mb, p, R, w, axis, rim = DARKSTEEL) {
  const [N, K] = [18, 8];
  const at = (i, k) => {
    const [a, b] = [(i / N) * TAU, (k / K) * TAU];
    const q = R - w * 0.62 + Math.cos(b) * w * 0.62;
    const [u, v, h] = [Math.cos(a) * q, Math.sin(a) * q, Math.sin(b) * w * 0.5];
    return (axis === "y" ? [u, h, v] : axis === "x" ? [h, u, v] : [u, v, h]).map((x, j) => x + p[j]);
  };
  for (let i = 0; i < N; i++) {
    const c = at(i + 0.5, 0).map((v, j) => p[j] + (v - p[j]) * (1 - (w * 0.62) / R));
    for (let k = 0; k < K; k++) mb.quad(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), i % 2 ? rgb(0x17181a) : rgb(0x202225), c); // prettier-ignore
  }
  mb.cyl(...p, R - w * 1.1, w * 0.4, rim, axis, R - w * 1.1, 14);
}
