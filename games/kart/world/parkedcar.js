// A car that stands somewhere all race long: one body from a few sections, a cabin of glass, round wheels, lamps. About as many triangles as a few boxes.
const UP = [0, 1, 0];
const GLASS = [0.09, 0.12, 0.15];
const TYRE = [0.05, 0.05, 0.055];
const RIM = [0.55, 0.57, 0.6];
/** Shapes: body = [metres along, height of its top, half its width] from the back to the front; cabin = where its glass begins and ends below, and the roof. */
const SHAPES = [
  { body: [[-2.02, 0.62, 0.72], [-1.92, 0.93, 0.8], [-1.2, 0.98, 0.86], [0.95, 0.94, 0.86], [1.75, 0.8, 0.82], [2.04, 0.58, 0.7]], cabin: [-1.75, 1.12, -1.35, 0.3], roof: 1.46, wheels: [-1.22, 1.28] }, // a small one with a steep back
  { body: [[-2.22, 0.62, 0.74], [-2.1, 0.92, 0.82], [-1.3, 0.96, 0.87], [0.9, 0.93, 0.87], [1.85, 0.8, 0.83], [2.2, 0.56, 0.72]], cabin: [-1.55, 1.05, -0.85, 0.2], roof: 1.41, wheels: [-1.33, 1.38] }, // with a boot
  { body: [[-2.2, 0.7, 0.78], [-2.1, 1.08, 0.86], [-1.2, 1.12, 0.9], [0.95, 1.08, 0.9], [1.8, 0.95, 0.86], [2.15, 0.66, 0.76]], cabin: [-1.95, 1.15, -1.7, 0.35], roof: 1.72, wheels: [-1.32, 1.36] }, // a high one
];

export function parkedCar(mb, x, z, yaw, col, i = 0) {
  const S = SHAPES[(i * 7 + 3) % 3];
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  /** u to its side, t towards its front */
  const Q = (u, y, t) => [x + c * u + s * t, y, z - s * u + c * t];
  const N = (u, y, t) => [c * u + s * t, y, -s * u + c * t];
  const LOW = 0.24;
  const B = S.body;
  for (let k = 0; k + 1 < B.length; k++) {
    const [[t0, y0, w0], [t1, y1, w1]] = [B[k], B[k + 1]];
    mb.quad(Q(-w0 * 0.9, y0, t0), Q(w0 * 0.9, y0, t0), Q(w1 * 0.9, y1, t1), Q(-w1 * 0.9, y1, t1), col, null, N(0, 1, (y0 - y1) / (t1 - t0) || 0)); // prettier-ignore
    for (const e of [-1, 1]) {
      const [a, b] = [y0 * 0.62 + LOW * 0.38, y1 * 0.62 + LOW * 0.38];
      mb.quad(Q(e * w0, a, t0), Q(e * w1, b, t1), Q(e * w1 * 0.9, y1, t1), Q(e * w0 * 0.9, y0, t0), col, null, N(e, 0.35, 0)); // prettier-ignore
      mb.quad(Q(e * w0 * 0.96, LOW, t0), Q(e * w1 * 0.96, LOW, t1), Q(e * w1, b, t1), Q(e * w0, a, t0), col.map((v) => v * 0.82), null, N(e, -0.2, 0)); // prettier-ignore
    }
  }
  for (const [[t, y, w], e] of [[B[0], -1], [B.at(-1), 1]]) {
    mb.quad(Q(-w, LOW, t), Q(w, LOW, t), Q(w * 0.9, y, t), Q(-w * 0.9, y, t), col.map((v) => v * 0.9), null, N(0, 0.1, e)); // prettier-ignore
    const lamp = e > 0 ? [1.1, 1.08, 0.95] : [0.6, 0.04, 0.04];
    for (const f of [-1, 1]) mb.quad(Q(f * w * 0.86, y - 0.2, t + e * 0.012), Q(f * w * 0.46, y - 0.2, t + e * 0.012), Q(f * w * 0.46, y - 0.04, t + e * 0.012), Q(f * w * 0.86, y - 0.04, t + e * 0.012), lamp, null, N(0, 0, e)); // prettier-ignore
    mb.quad(Q(-0.24, 0.36, t + e * 0.012), Q(0.24, 0.36, t + e * 0.012), Q(0.24, 0.47, t + e * 0.012), Q(-0.24, 0.47, t + e * 0.012), [0.95, 0.78, 0.12], null, N(0, 0, e)); // prettier-ignore
  }
  const [b0, b1, r0, r1] = S.cabin;
  const [y, top] = [B[2][1] - 0.02, S.roof];
  const [w, wt] = [B[2][2] * 0.89, B[2][2] * 0.72];
  mb.quad(Q(-w, y, b1), Q(w, y, b1), Q(wt, top, r1), Q(-wt, top, r1), GLASS, null, N(0, 0.6, 0.8));
  mb.quad(Q(-w, y, b0), Q(w, y, b0), Q(wt, top, r0), Q(-wt, top, r0), GLASS, null, N(0, 0.4, -0.9));
  for (const e of [-1, 1]) {
    mb.quad(Q(e * w, y, b0), Q(e * w, y, b1), Q(e * wt, top, r1), Q(e * wt, top, r0), GLASS, null, N(e, 0.3, 0));
    const m = (b0 + b1) / 2 - 0.1; // the post between the doors
    mb.quad(Q(e * w * 1.005, y, m), Q(e * w * 1.005, y, m + 0.09), Q(e * wt * 1.01, top, m + 0.09), Q(e * wt * 1.01, top, m), col, null, N(e, 0.3, 0)); // prettier-ignore
  }
  mb.quad(Q(-wt, top, r0), Q(wt, top, r0), Q(wt, top, r1), Q(-wt, top, r1), col, null, UP);
  for (const t of S.wheels)
    for (const e of [-1, 1])
      for (const [r, o, k] of [[0.32, 0.9, TYRE], [0.19, 0.91, RIM]]) // prettier-ignore
        for (let j = 0; j < 10; j++) {
          const P = (n) => Q(e * o * (B[2][2] / 0.86), 0.32 + Math.sin((n / 10) * 6.2832) * r, t + Math.cos((n / 10) * 6.2832) * r); // prettier-ignore
          mb.tri(Q(e * o * (B[2][2] / 0.86), 0.32, t), P(j), P(j + 1), k, null, N(e, 0, 0));
        }
}
