// People, made in code: low, colourful and cheap. They look along +z and stand on y = 0.
import { MB, rgb } from "../engine/gl.js";

const SKIN = [rgb(0xd9a679), rgb(0xb97f55), rgb(0x8a5a3a), rgb(0xe8bd96)];
const HAIR = [rgb(0x2a1c14), rgb(0x5a3a20), rgb(0xa9773a), rgb(0xd8d4cc)];

/** Whatever f builds round the middle, put at x, y, z, turned by yaw and s times as large. */
export function put(m, x, z, yaw, f, s = 1, y = 0) {
  const t = new MB();
  f(t);
  const c = Math.cos(yaw);
  const n = Math.sin(yaw);
  const turn = ([a, b, d]) => [a * c + d * n, b, -a * n + d * c];
  for (const q of t.v) {
    const p = turn(q.p);
    m.v.push({ ...q, p: [p[0] * s + x, p[1] * s + y, p[2] * s + z], n: turn(q.n) });
  }
  return m;
}
/** A stick from a to b. */
export function stick(m, a, b, r, col, seg = 5) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d) || 1;
  const f = d.map((v) => v / l);
  const up = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const x = cross(f, up);
  const k = Math.hypot(...x);
  const X = x.map((v) => v / k);
  const Y = cross(X, f);
  const at = (o, i) => {
    const t = (i / seg) * 6.2832;
    return o.map((v, j) => v + (X[j] * Math.cos(t) + Y[j] * Math.sin(t)) * r);
  };
  const mid = a.map((v, j) => (v + b[j]) / 2);
  for (let i = 0; i < seg; i++) m.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), col, mid);
  return m;
}
/** One person. pose: stand, cheer (both arms up), wave, thumb (hitch-hiking), sit, ring (arms on the neighbours' shoulders). */
export function person(
  m,
  { x = 0, z = 0, y = 0, yaw = 0, s = 1, shirt, legs, long, pose = "stand", hat, skin = 0, hair = 0 },
) {
  return put(
    m,
    x,
    z,
    yaw,
    (t) => {
      const sit = pose === "sit";
      const hip = sit ? 0.5 : 0.86;
      const flesh = SKIN[skin % 4];
      const trousers = legs || rgb(0x4a4f3a);
      for (const e of [-1, 1]) {
        if (sit) {
          stick(t, [e * 0.11, hip, 0], [e * 0.13, hip, 0.42], 0.085, trousers);
          stick(t, [e * 0.13, hip, 0.42], [e * 0.13, 0.04, 0.46], 0.065, long ? trousers : flesh);
        } else {
          stick(t, [e * 0.1, hip, 0], [e * 0.13, 0.42, 0], 0.085, trousers);
          stick(t, [e * 0.13, 0.42, 0], [e * 0.13, 0, 0.02], long ? 0.078 : 0.06, long ? trousers : flesh);
        }
      }
      t.box(0, hip - 0.05, 0, 0.19, 0.6, 0.12, shirt, 0.24, 0.13);
      const top = hip + 0.5;
      t.sphere(0, top + 0.27, 0.01, 0.125, 0.155, 0.135, flesh, 7, 5);
      if (hat) {
        t.cyl(0, top + 0.36, 0, 0.21, 0.07, hat, "y", 0.14, 8);
        t.cyl(0, top + 0.44, 0, 0.14, 0.12, hat, "y", 0.07, 8);
      } else t.sphere(0, top + 0.34, -0.03, 0.14, 0.12, 0.14, HAIR[hair % 4], 7, 4);
      const arm = (e, elbow, hand) => {
        const from = [e * 0.24, top - 0.02, 0];
        stick(t, from, elbow, 0.055, shirt, 4);
        stick(t, elbow, hand, 0.045, flesh, 4);
      };
      const up = (e) => arm(e, [e * 0.42, top + 0.2, 0.05], [e * 0.36, top + 0.55, 0.08]);
      const down = (e) => arm(e, [e * 0.32, top - 0.28, 0.02], [e * 0.3, top - 0.52, 0.1]);
      if (pose === "cheer") [-1, 1].forEach(up);
      else if (pose === "wave") {
        up(1);
        down(-1);
      } else if (pose === "ring") for (const e of [-1, 1]) arm(e, [e * 0.5, top + 0.02, 0], [e * 0.85, top - 0.02, 0]);
      else if (pose === "thumb") {
        arm(1, [0.5, top - 0.05, 0.2], [0.85, top + 0.12, 0.3]);
        t.box(0.87, top + 0.14, 0.31, 0.03, 0.13, 0.03, flesh);
        down(-1);
      } else if (sit) for (const e of [-1, 1]) arm(e, [e * 0.3, top - 0.28, 0.1], [e * 0.2, hip + 0.1, 0.32]);
      else [-1, 1].forEach(down);
    },
    s,
    y,
  );
}
/** The white plastic chair of every lawn in the country. */
export const chair = (m, x, z, yaw, col = [0.9, 0.9, 0.88]) =>
  put(m, x, z, yaw, (t) => {
    t.box(0, 0.42, 0, 0.24, 0.05, 0.24, col);
    t.box(0, 0.45, -0.23, 0.24, 0.5, 0.025, col);
    for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) t.box(a, 0, b, 0.025, 0.43, 0.025, col);
    for (const e of [-1, 1]) t.box(e * 0.26, 0.64, -0.02, 0.025, 0.04, 0.22, col);
  });
