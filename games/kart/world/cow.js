// A dairy cow, black and white, made in code: body and head in one mesh, legs of their own so that she walks.
import { MB, MAT, rgb } from "../engine/gl.js";
import { loft } from "./tractor.js";

const WHITE = [0.9, 0.88, 0.83];
const BLACK = [0.07, 0.065, 0.06];
const PINK = rgb(0xc99a8c);
const HORN = rgb(0xcfc4a8);

/** Patches: whole triangles are black or white, by a slow wave over her body. */
function patches(m, from, seed) {
  for (let i = from; i < m.v.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => (m.v[i].p[k] + m.v[i + 1].p[k] + m.v[i + 2].p[k]) / 3);
    const w =
      Math.sin(z * 3.1 + seed) + Math.cos(y * 3.7 + x * 2.6 + seed * 2.3) + 0.6 * Math.sin(x * 5 + z * 1.7 + seed);
    for (let k = 0; k < 3; k++) m.v[i + k].c = w > 0.35 ? BLACK : WHITE;
  }
}

function bodyMesh(seed) {
  const m = new MB();
  // rump, belly, shoulder: [along, height of the middle, half width, half height]
  const body = [
    [-1.12, 1.12, 0.2, 0.22],
    [-1.05, 1.08, 0.33, 0.34],
    [-0.7, 1.05, 0.38, 0.4],
    [-0.1, 1, 0.42, 0.44],
    [0.5, 1.02, 0.38, 0.42],
    [0.85, 1.08, 0.28, 0.36],
    [1.0, 1.14, 0.18, 0.26],
  ];
  loft(m, body, WHITE, 2.6, 18);
  loft(
    m,
    [
      [0.8, 1.2, 0.17, 0.26],
      [1.1, 1.36, 0.14, 0.2],
      [1.34, 1.5, 0.12, 0.16],
    ],
    WHITE,
    2.2,
    12,
  );
  patches(m, 0, seed);
  const head = m.v.length;
  loft(
    m,
    [
      [1.24, 1.56, 0.13, 0.14],
      [1.42, 1.52, 0.14, 0.15],
      [1.66, 1.42, 0.1, 0.11],
      [1.8, 1.37, 0.1, 0.09],
    ],
    BLACK,
    2.6,
    12,
  );
  loft(
    m,
    [
      [1.78, 1.37, 0.1, 0.09],
      [1.86, 1.35, 0.085, 0.07],
    ],
    PINK,
    3,
    12,
  );
  for (let i = head; i < m.v.length; i++) if (m.v[i].p[1] > 1.53 && Math.abs(m.v[i].p[0]) < 0.06) m.v[i].c = WHITE;
  for (const e of [-1, 1]) {
    m.sphere(e * 0.24, 1.6, 1.28, 0.13, 0.045, 0.07, BLACK, 8, 5);
    m.cyl(e * 0.1, 1.74, 1.3, 0.025, 0.14, HORN, "y", 0.01, 6);
    m.sphere(e * 0.125, 1.55, 1.46, 0.022, 0.025, 0.03, [0.02, 0.02, 0.02], 6, 4);
  }
  m.sphere(0, 0.62, -0.45, 0.17, 0.14, 0.2, PINK, 10, 6);
  m.cyl(0, 0.82, -1.14, 0.022, 0.8, WHITE, "y", 0.03, 6);
  m.sphere(0, 0.4, -1.14, 0.05, 0.1, 0.05, BLACK, 6, 5);
  return m;
}
const legMesh = () => {
  const m = new MB();
  m.cyl(0, -0.2, 0, 0.065, 0.42, WHITE, "y", 0.1, 8);
  m.cyl(0, -0.58, 0, 0.05, 0.4, WHITE, "y", 0.06, 8);
  m.cyl(0, -0.8, 0.02, 0.07, 0.08, BLACK, "y", 0.055, 8);
  return m;
};

export function cowKit(R) {
  const bodies = [0.4, 2.1, 4.4].map((seed) => R.upload(bodyMesh(seed)));
  const leg = R.upload(legMesh());
  /** o: x, z, th, and i = which of them; shadow = pressed flat on the road. */
  return (o, t, shadow) => {
    const s = 1.12 + (o.i % 3) * 0.05;
    const step = t * 4.2 + o.i * 1.9;
    const look = shadow ? { mat: MAT.cast, alpha: 0.6, both: true } : { gloss: 0.12 };
    const c = Math.cos(o.th);
    const n = Math.sin(o.th);
    R.draw(bodies[o.i % 3], { x: o.x, z: o.z, y: Math.abs(Math.sin(step)) * 0.02, yaw: o.th, s, ...look });
    for (const [x, z, k] of [
      [0.23, 0.68, 0],
      [-0.23, 0.68, Math.PI],
      [0.23, -0.8, Math.PI],
      [-0.23, -0.8, 0],
    ])
      R.draw(leg, {
        x: o.x + (x * c + z * n) * s,
        y: 0.84 * s,
        z: o.z + (-x * n + z * c) * s,
        yaw: o.th,
        pitch: Math.sin(step + k) * 0.32,
        s,
        ...look,
      });
  };
}
