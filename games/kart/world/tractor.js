// A farm tractor and its hay wagon, made in code in the proportions of the real thing: used in ordinary traffic and for the power "פקק".
// The painted panels are white in the mesh and take their colour when drawn; wheels are meshes of their own, so that they turn.
import { MB, MAT, rgb } from "../engine/gl.js";
import { SURF } from "../engine/pictures.js";
const BLACK = rgb(0x17181a),
  RUBBER = rgb(0x1d1e1f),
  IRON = rgb(0x33373a),
  RIM = rgb(0xbcb7a8),
  GLASS = rgb(0x1b2830),
  SILVER = rgb(0xb9bdbd),
  CREAM = rgb(0xe6e2d6),
  WHITE = [1, 1, 1],
  REAR = 0.84,
  FRONT = 0.58,
  AXLE = [-0.95, 1.42];
/** Paint of the body; picked by a number, so that everyone sees the same one. */
export const PAINTS = [rgb(0x9c2a20), rgb(0x2b527d), rgb(0xb8601c), rgb(0x3a6b40)];

/** A body drawn through cross-sections [z, middle height, half width, half height]: rounded boxes with smooth light. power: 2 = oval, 8 = almost square. */
export function loft(m, S, col, power = 5, n = 24) {
  const at = ([z, y, w, h], i) => {
      const a = (i / n) * 6.28318,
        c = Math.cos(a),
        s = Math.sin(a),
        k = (v) => Math.sign(v) * Math.abs(v) ** (2 / power);
      return [k(c) * w, y + k(s) * h, z];
    },
    unit = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((q) => q / l);
    };
  const normal = (j, i) => {
    const a = at(S[j], i + 0.5),
      b = at(S[j], i - 0.5),
      u = at(S[Math.min(S.length - 1, j + 1)], i),
      d = at(S[Math.max(0, j - 1)], i),
      e = a.map((v, k) => v - b[k]),
      f = u.map((v, k) => v - d[k]);
    const q = unit([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]),
      p = at(S[j], i);
    return q[0] * p[0] + q[1] * (p[1] - S[j][1]) < 0 ? q.map((v) => -v) : q;
  };
  for (let j = 0; j + 1 < S.length; j++)
    for (let i = 0; i < n; i++) {
      const A = at(S[j], i),
        B = at(S[j], i + 1),
        C = at(S[j + 1], i + 1),
        D = at(S[j + 1], i),
        c = [0, (S[j][1] + S[j + 1][1]) / 2, (S[j][0] + S[j + 1][0]) / 2],
        N = [normal(j, i), normal(j, i + 1), normal(j + 1, i + 1), normal(j + 1, i)];
      m.tri(A, B, C, col, c, null, [N[0], N[1], N[2]]);
      m.tri(A, C, D, col, c, null, [N[0], N[2], N[3]]);
    }
  for (const [s, e] of [
    [S[0], -1],
    [S.at(-1), 1],
  ])
    for (let i = 0; i < n; i++) m.tri([0, s[1], s[0]], at(s, i), at(s, i + 1), col, null, [0, 0, e]);
}
/** A wheel round the x axis: tyre with lugs in a V, dished rim, hub and bolts. out = the side that is seen. */
function wheel(m, r, w, lugs, out, rim) {
  const turn = (P, col, n = 28) => {
    for (let k = 0; k + 1 < P.length; k++) {
      const [[x0, r0], [x1, r1]] = [P[k], P[k + 1]],
        l = Math.hypot(x1 - x0, r1 - r0) || 1,
        nx = -(r1 - r0) / l,
        nr = (x1 - x0) / l;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28318,
          b = ((i + 1) / n) * 6.28318,
          Q = (x, q, t) => [x * out, Math.cos(t) * q, Math.sin(t) * q],
          N = (t) => [nx * out, nr * Math.cos(t), nr * Math.sin(t)],
          T = (p, q, s, u, v, o) => {
            const g = [(u[0] + v[0] + o[0]) / 3, (u[1] + v[1] + o[1]) / 3, (u[2] + v[2] + o[2]) / 3];
            m.tri(p, q, s, col, [p[0] - g[0], p[1] - g[1], p[2] - g[2]], null, [u, v, o]);
          };
        T(Q(x0, r0, a), Q(x0, r0, b), Q(x1, r1, b), N(a), N(b), N(b));
        if (r1 > 0.001) T(Q(x0, r0, a), Q(x1, r1, b), Q(x1, r1, a), N(a), N(b), N(a));
      }
    }
  };
  const R = r - 0.035,
    s = r * 0.6;
  turn(
    [
      [-w, s],
      [-w, R * 0.9],
      [-w * 0.8, R],
      [w * 0.8, R],
      [w, R * 0.9],
      [w * 0.96, s + 0.02],
    ],
    RUBBER,
  );
  turn(
    [
      [w * 0.96, s + 0.03],
      [w * 0.9, s],
      [w * 0.5, s * 0.92],
      [w * 0.28, s * 0.5],
      [w * 0.5, s * 0.3],
      [w * 0.55, 0],
    ],
    rim,
  );
  turn(
    [
      [-w * 0.4, s],
      [-w * 0.4, 0],
    ],
    IRON,
    12,
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.28318;
    m.cyl(w * 0.44 * out, Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4, 0.022, 0.07, IRON, "x", 0.022, 6);
  }
  for (let i = 0; i < lugs; i++)
    for (const e of [-1, 1]) {
      const a = ((i + (e > 0 ? 0.5 : 0)) / lugs) * 6.28318,
        d = 0.32 * (0.84 / r) ** 0.5,
        b = 0.055 / r,
        P = (x, t, q) => [x, Math.cos(t) * q, Math.sin(t) * q],
        x0 = e * w * 0.06,
        x1 = e * w * 0.99,
        t0 = a,
        t1 = a + d,
        hi = r,
        lo = R * 0.93;
      const A = [P(x0, t0 - b, hi), P(x1, t1 - b, hi - 0.03), P(x1, t1 + b, hi - 0.03), P(x0, t0 + b, hi)],
        B = [P(x0, t0 - b, lo), P(x1, t1 - b, lo), P(x1, t1 + b, lo), P(x0, t0 + b, lo)],
        c = P((x0 + x1) / 2, (t0 + t1) / 2, lo);
      m.quad(...A, RUBBER, c);
      for (let k = 0; k < 4; k++) m.quad(A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k], RUBBER, c);
    }
}

/** upload(mesh) → the pieces of one tractor and one wagon. */
export function tractorKit(upload) {
  const mk = (f) => {
    const m = new MB();
    f(m);
    return upload(m);
  };
  const paint = mk((m) => {
    loft(
      m,
      [
        [-0.02, 1.36, 0.42, 0.3],
        [0.5, 1.36, 0.42, 0.3],
        [1.2, 1.33, 0.4, 0.28],
        [1.75, 1.28, 0.38, 0.27],
        [2.02, 1.24, 0.35, 0.25],
        [2.12, 1.22, 0.3, 0.21],
      ],
      WHITE,
      5,
    ); // the bonnet falls towards the nose
    for (const e of [-1, 1]) {
      // mudguards bent round the rear wheels, with a lip
      const r = 0.97,
        a0 = -0.25,
        a1 = 2.35,
        n = 14,
        Q = (t, q, x) => [e * x, REAR + Math.sin(t) * q, AXLE[0] + Math.cos(t) * q];
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n,
          b = a0 + ((a1 - a0) * (i + 1)) / n,
          u = [0, Math.sin(a), Math.cos(a)],
          v = [0, Math.sin(b), Math.cos(b)],
          c = [e * 0.8, REAR, AXLE[0]];
        m.tri(Q(a, r, 0.56), Q(b, r, 0.56), Q(b, r, 1.02), WHITE, c, null, [u, v, v]);
        m.tri(Q(a, r, 0.56), Q(b, r, 1.02), Q(a, r, 1.02), WHITE, c, null, [u, v, u]);
        m.quad(Q(a, r, 1.02), Q(b, r, 1.02), Q(b, r - 0.09, 1.04), Q(a, r - 0.09, 1.04), WHITE, null, [e, 0, 0]);
        m.quad(Q(a, r, 0.56), Q(b, r, 0.56), Q(b, 0.5, 0.56), Q(a, 0.5, 0.56), WHITE, null, [e, 0, 0]);
      }
      m.box(e * 0.8, FRONT + 0.63, AXLE[1], 0.2, 0.035, 0.4, WHITE, 0.19, 0.36);
    } // small guards over the front wheels
  });
  const rest = mk((m) => {
    // engine, gearbox, axles, the weight in front, the grille and the lamps
    m.box(0, 0.62, 0.95, 0.26, 0.5, 1.05, IRON);
    m.box(0, 0.6, -0.85, 0.34, 0.62, 0.95, IRON);
    m.cyl(0, REAR, AXLE[0], 0.15, 1.3, IRON, "x", 0.15, 10);
    m.cyl(0, FRONT, AXLE[1], 0.09, 1.3, IRON, "x", 0.09, 8);
    m.box(0, 0.52, 2.16, 0.42, 0.36, 0.17, BLACK, 0.4, 0.15);
    for (let i = -3; i <= 3; i++) m.box(i * 0.115, 0.5, 2.33, 0.045, 0.4, 0.05, IRON);
    m.box(0, 1.03, 2.1, 0.27, 0.36, 0.045, BLACK, 0.25, 0.03);
    for (let i = 0; i < 5; i++) m.box(0, 1.08 + i * 0.06, 2.15, 0.24, 0.016, 0.012, IRON);
    for (const e of [-1, 1]) {
      m.box(e * 0.2, 1.3, 2.14, 0.075, 0.075, 0.02, CREAM);
      m.box(e * 0.425, 1.12, 1.15, 0.012, 0.3, 0.55, BLACK, 0.012, 0.5);
      for (let i = 0; i < 5; i++) m.box(e * 0.436, 1.16 + i * 0.05, 1.15, 0.008, 0.014, 0.48, IRON);
    }
    // the cab: glass all round, thin pillars, a light roof with lamps
    const F = [0.2, -1.42],
      low = 1.22,
      top = 2.5,
      wl = 0.66,
      wt = 0.6,
      in0 = -0.09,
      at = (x, z, t) => [
        x * (wl + (wt - wl) * t),
        low + (top - low) * t,
        (z > 0 ? F[0] : F[1]) + (z > 0 ? in0 * 1.6 * t : 0.06 * t),
      ];
    m.quad(at(-1, 1, 0), at(1, 1, 0), at(1, 1, 1), at(-1, 1, 1), GLASS, null, [0, 0.12, 1]);
    m.quad(at(-1, -1, 0), at(1, -1, 0), at(1, -1, 1), at(-1, -1, 1), GLASS, null, [0, 0.05, -1]);
    for (const e of [-1, 1]) m.quad(at(e, 1, 0), at(e, -1, 0), at(e, -1, 1), at(e, 1, 1), GLASS, null, [e, 0.05, 0]);
    const bar = (a, b, t, col = BLACK) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        l = Math.hypot(...d),
        u = Math.abs(d[1]) / l > 0.7 ? [1, 0, 0] : [0, 1, 0],
        s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]],
        sl = Math.hypot(...s),
        S = s.map((v) => (v / sl) * t),
        V = [(d[1] * S[2] - d[2] * S[1]) / l, (d[2] * S[0] - d[0] * S[2]) / l, (d[0] * S[1] - d[1] * S[0]) / l],
        c = a.map((v, i) => (v + b[i]) / 2),
        P = (p, i, j) => p.map((v, k) => v + S[k] * i + V[k] * j),
        R = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
      for (let i = 0; i < 4; i++) {
        const [p, q] = [R[i], R[(i + 1) % 4]];
        m.quad(P(a, ...p), P(a, ...q), P(b, ...q), P(b, ...p), col, c);
      }
    };
    for (const e of [-1, 1]) {
      for (const z of [1, -1]) bar(at(e, z, 0), at(e, z, 1), 0.035);
      const mid = (t) => {
        const a = at(e, 1, t),
          b = at(e, -1, t);
        return a.map((v, i) => v * 0.45 + b[i] * 0.55);
      };
      bar(mid(0), mid(1), 0.026);
      bar(at(e, 1, 0), at(e, -1, 0), 0.035);
      bar(at(e, 1, 0.82), [e * 0.9, 2.32, 0.2], 0.015);
      m.box(e * 0.95, 2.02, 0.2, 0.075, 0.34, 0.025, BLACK);
    }
    loft(
      m,
      [
        [-1.56, 2.6, 0.6, 0.08],
        [-1.48, 2.6, 0.68, 0.11],
        [-0.6, 2.62, 0.7, 0.12],
        [0.14, 2.61, 0.69, 0.11],
        [0.24, 2.59, 0.62, 0.08],
      ],
      CREAM,
      6,
    );
    for (const e of [-1, 1]) {
      m.box(e * 0.46, 2.52, 0.24, 0.09, 0.07, 0.03, WHITE);
      m.box(e * 0.46, 2.52, -1.57, 0.09, 0.07, 0.02, WHITE);
      m.box(e * 0.84, 1.48, -1.75, 0.09, 0.07, 0.02, rgb(0xb01810));
    }
    m.cyl(0, 2.78, -0.75, 0.075, 0.12, rgb(0xe8861a), "y", 0.065, 10);
    // a driver's seat and back behind the glass are too dark to see; steps, tank, exhaust, link arms
    for (const e of [-1, 1]) {
      m.box(e * 0.62, 0.62, -0.02, 0.17, 0.42, 0.3, BLACK, 0.16, 0.26);
      for (const y of [0.42, 0.7]) m.box(e * 0.78, y, 0.02, 0.13, 0.03, 0.15, IRON);
      m.box(e * 0.3, 0.55, -2, 0.035, 0.06, 0.4, IRON);
    }
    m.cyl(0.5, 1.75, 0.42, 0.055, 0.75, IRON, "y", 0.055, 10);
    m.cyl(0.5, 2.2, 0.42, 0.035, 0.35, SILVER, "y", 0.035, 8);
    m.cyl(0.46, 1.45, 0.42, 0.035, 0.2, IRON, "x", 0.035, 6);
    m.box(0, 0.5, -2.05, 0.06, 0.06, 0.35, IRON);
  });
  // a flat wagon with two layers of square bales, strapped down
  const wagon = mk((m) => {
    const cor = (k) => {
        const [x, y, w, h] = SURF[k];
        return [(x + 2) / 1024, (y + 2) / 1024, (x + w - 2) / 1024, (y + h - 2) / 1024];
      },
      box = (x, y, z, w, h, d, k, col = WHITE) => {
        const [u0, v0, u1, v1] = cor(k),
          C = [
            [
              [-1, 0, 1],
              [1, 0, 1],
              [1, 1, 1],
              [-1, 1, 1],
              [0, 0, 1],
            ],
            [
              [1, 0, -1],
              [-1, 0, -1],
              [-1, 1, -1],
              [1, 1, -1],
              [0, 0, -1],
            ],
            [
              [1, 0, 1],
              [1, 0, -1],
              [1, 1, -1],
              [1, 1, 1],
              [1, 0, 0],
            ],
            [
              [-1, 0, -1],
              [-1, 0, 1],
              [-1, 1, 1],
              [-1, 1, -1],
              [-1, 0, 0],
            ],
            [
              [-1, 1, 1],
              [1, 1, 1],
              [1, 1, -1],
              [-1, 1, -1],
              [0, 1, 0],
            ],
          ];
        for (const [a, b, c, e, n] of C) {
          const V = [
            [a, u0, v1],
            [b, u1, v1],
            [c, u1, v0],
            [e, u0, v0],
          ].map(([p, u, v]) => ({ p: [x + p[0] * w, y + p[1] * h, z + p[2] * d], n, c: col, u: [u, v] }));
          for (const i of [0, 1, 2, 0, 2, 3]) m.v.push(V[i]);
        }
      },
      n0 = m.v.length;
    const frame = rgb(0x8a2a1c);
    box(0, 0.86, 0, 1.06, 0.09, 1.95, "crate", [0.75, 0.7, 0.62]);
    for (const e of [-1, 1]) box(e * 1.07, 0.8, 0, 0.03, 0.17, 1.97, "plain", frame);
    for (const z of [-1.97, 1.97]) box(0, 0.8, z, 1.1, 0.17, 0.03, "plain", frame);
    box(0, 0.6, 0, 0.1, 0.24, 1.8, "plain", frame);
    for (const e of [-1, 0, 1]) box(e * 0.95, 0.95, 1.9, 0.035, 1.15, 0.035, "plain", frame);
    for (const y of [1.3, 1.72, 2.04]) box(0, y, 1.9, 0.98, 0.05, 0.025, "plain", frame);
    box(0, 0.5, 2.4, 0.045, 0.07, 0.5, "plain", frame);
    for (let layer = 0; layer < 2; layer++)
      for (let i = 0; i < 4; i++)
        for (const e of [-1, 1]) {
          const j = Math.sin(i * 7.3 + layer * 3.1 + e) * 0.025,
            t = 0.86 + ((i * 5 + layer * 3 + (e > 0 ? 2 : 0)) % 4) * 0.07;
          box(e * (0.505 - layer * 0.02) + j, 0.95 + layer * 0.48, -1.43 + i * 0.93 + j, 0.5, 0.47, 0.455, "straw", [
            t,
            t,
            t * 0.96,
          ]);
        }
    for (const z of [-1, 0.9]) box(0, 1.905, z, 1.03, 0.012, 0.035, "plain", rgb(0xd0671a));
    for (const e of [-1, 1]) {
      box(e * 0.85, 0.82, -2.01, 0.1, 0.09, 0.015, "plain", rgb(0xc01c14));
      for (const z of [-1.15, 1.15]) {
        m.cyl(e * 0.93, 0.42, z, 0.42, 0.24, RUBBER, "x", 0.42, 18);
        m.cyl(e * 0.96, 0.42, z, 0.24, 0.22, CREAM, "x", 0.2, 12);
        m.cyl(e * 1.0, 0.42, z, 0.07, 0.18, IRON, "x", 0.06, 8);
      }
    }
    for (const z of [-1.15, 1.15]) m.cyl(0, 0.42, z, 0.05, 1.8, IRON, "x", 0.05, 6);
    const [u, v] = cor("plain");
    for (let i = n0; i < m.v.length; i++) if (!m.v[i].u) m.v[i].u = [u + 0.05, v + 0.05];
  });
  const W = (r, w, n) => [-1, 1].map((e) => mk((m) => wheel(m, r, w, n, e, RIM)));
  return {
    paint,
    rest,
    wagon,
    back: W(REAR, 0.23, 20),
    front: W(FRONT, 0.16, 16),
    far: mk((m) => {
      m.box(0, 0.55, 0.95, 0.4, 1.1, 1.15, WHITE);
      m.box(0, 1.2, -0.6, 0.66, 1.5, 0.8, WHITE, 0.62, 0.74);
      for (const e of [-1, 1]) {
        m.cyl(e * 0.8, REAR, AXLE[0], REAR, 0.44, WHITE, "x", REAR, 14);
        m.cyl(e * 0.75, FRONT, AXLE[1], FRONT, 0.3, WHITE, "x", FRONT, 12);
      }
    }),
  };
}
/** o: where it stands (x, y, z, yaw) and how it is drawn (mat, alpha …: for shadows). look = number of its paint, rolled = metres driven. */
export function drawTractor(R, K, o, look = 0, rolled = 0) {
  if (o.mat === MAT.cast) return R.draw(K.far, o);
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw),
    y = o.y || 0;
  R.draw(K.paint, { ...o, gloss: 0.75, tint: PAINTS[look % PAINTS.length] });
  R.draw(K.rest, { ...o, gloss: 0.6 });
  for (const [pair, r, x, z] of [
    [K.back, REAR, 0.8, AXLE[0]],
    [K.front, FRONT, 0.75, AXLE[1]],
  ])
    [-1, 1].forEach((e, i) =>
      R.draw(pair[i], {
        ...o,
        x: o.x + e * x * c + z * s,
        y: y + r,
        z: o.z - e * x * s + z * c,
        pitch: rolled / r,
        gloss: 0.18,
      }),
    );
}
