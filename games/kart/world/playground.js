// Two places on both sides of one street in Ramat Gan, built by hand after the owner's photographs (none is shipped): a court under a great blue sail that hangs from two arches, behind a tall fence,
// and the garden opposite: a wall of field stones with a green rail, yellow sails over slides, a swing, flags, old trees.
import { easel, flag } from "./haifa.js";
import { front } from "./hadarsights.js";
import { block, face, level } from "./land.js";
import { person, put, stick } from "./people.js";
import { grown } from "./danstreets.js";
const UP = [0, 1, 0];
const hyp = Math.hypot;
const STEEL = [0.46, 0.48, 0.5];
const DARK = [0.24, 0.27, 0.3];
const PAD = [0.06, 0.13, 0.55]; // round the posts, so that nobody hurts himself
const GREEN = [0.08, 0.31, 0.2];
const LINE = [0.88, 0.9, 0.9];

/** A cloth between the points at(i, j), i = 0 … n, j = 0 … m, seen from both sides. */
function cloth(mb, at, n, m, top, under) {
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const P = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      mb.quad(...P, top(i, j), null, UP);
      mb.quad(...P.map(([x, y, z]) => [x, y - 0.04, z]), under(i, j), null, [0, -1, 0]);
    }
}
/** Bars and posts from a to b, each piece on its own ground: piece(on, i) draws one; on(u, y) = a place in it. */
function along(c, a, b, step, piece) {
  const n = Math.max(1, Math.round(hyp(b[0] - a[0], b[1] - a[1]) / step));
  for (let i = 0; i < n; i++) {
    const [x, z] = a.map((v, q) => v + ((b[q] - v) * i) / n);
    const [x1, z1] = a.map((v, q) => v + ((b[q] - v) * (i + 1)) / n);
    const g = c.R.groundAt(x1, z1) - c.R.groundAt(x, z);
    piece((u, y) => [x + (x1 - x) * u, y + g * u, z + (z1 - z) * u], c.home(x, z), x, z, i === n - 1);
  }
}

export const PLAYGROUND = {
  /** The court. field = its four corners, those at the street first; open = where no garden wall stands (danstreets.js). */
  court(c, { field: [A, B, C, D] }) {
    const night = !!c.T.def.night;
    /** s = 0 … 1 along the street, t = 0 … 1 away from it */
    const Q = (s, t) => [0, 1].map((q) => (A[q] * (1 - s) + B[q] * s) * (1 - t) + (D[q] * (1 - s) + C[q] * s) * t);
    const [wide, long] = [hyp(B[0] - A[0], B[1] - A[1]), hyp(D[0] - A[0], D[1] - A[1])];
    const [ms, mt] = [1 / wide, 1 / long]; // one metre, across and along
    const lay = (s0, s1, t0, t1, y, col, skin = "plain") => {
      const [n, m] = [Math.max(1, Math.round(((s1 - s0) * wide) / 4)), Math.max(1, Math.round(((t1 - t0) * long) / 4))];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const [a, b] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
          const [u, v] = [t0 + ((t1 - t0) * j) / m, t0 + ((t1 - t0) * (j + 1)) / m];
          const P = [[a, u], [b, u], [b, v], [a, v]].map(([g, k]) => { const [x, z] = Q(g, k); return [x, y, z]; }); // prettier-ignore
          face(c.home(P[0][0], P[0][2]).built, ...P, UP, skin, col);
        }
    };
    const disc = (s, t, r, y, col, n = 10) => {
      const on = (k) => { const g = (k / n) * Math.PI * 2; const [x, z] = Q(s + Math.sin(g) * r * ms, t + Math.cos(g) * r * mt); return [x, y, z]; }; // prettier-ignore
      const [x, z] = Q(s, t);
      for (let k = 0; k < n; k += 2) face(c.home(x, z).built, [x, y, z], on(k), on(k + 1), on(k + 2), UP, "plain", col);
    };
    // slabs round it, a floor of blue-green rubber, white lines
    lay(0, 1, 0, 1, 0.07, [0.7, 0.55, 0.47], "paving");
    const [s0, s1, t0, t1] = [2.6 * ms, 1 - 2.6 * ms, 4.4 * mt, 1 - 3 * mt];
    lay(s0, s1, t0, t1, 0.1, [0.1, 0.37, 0.4]);
    const w = 0.06;
    const [e0, e1, f0, f1] = [s0 + 1.2 * ms, s1 - 1.2 * ms, t0 + 1.2 * mt, t1 - 1.2 * mt];
    for (const s of [e0, e1]) lay(s - w * ms, s + w * ms, f0, f1, 0.13, LINE);
    const half = (f0 + f1) / 2;
    for (const t of [f0, half, f1]) lay(e0, e1, t - w * mt, t + w * mt, 0.13, LINE);
    for (let i = 0; i < 20; i++) {
      const on = (k, r) => { const g = (k / 20) * Math.PI * 2; const [x, z] = Q(0.5 + Math.sin(g) * r * ms, half + Math.cos(g) * r * mt); return [x, 0.13, z]; }; // prettier-ignore
      face(c.home(...Q(0.5, half)).built, on(i, 1.8), on(i + 1, 1.8), on(i + 1, 1.92), on(i, 1.92), UP, "plain", LINE);
    }
    for (const [t, e] of [
      [f0, 1],
      [f1, -1],
    ]) {
      const box = 5.8 * mt * e;
      for (const s of [0.5 - 2.45 * ms, 0.5 + 2.45 * ms]) lay(s - w * ms, s + w * ms, Math.min(t, t + box), Math.max(t, t + box), 0.13, LINE); // prettier-ignore
      lay(0.5 - 2.45 * ms, 0.5 + 2.45 * ms, t + box - w * mt, t + box + w * mt, 0.13, LINE);
      // a goal, and over it a board with a hoop
      const [gx, gz] = Q(0.5, t);
      level(c.home(gx, gz).solid, gx, gz, (mb) => {
        const G = front([gx, gz], Q(0.5, 0.5));
        const WHITE = [0.9, 0.9, 0.89];
        for (const u of [-1.5, 1.5]) { stick(mb, G.Q(u, 0, 0), G.Q(u, 0, 2.05), 0.05, WHITE, 5); stick(mb, G.Q(u, 0, 2.05), G.Q(u, -0.9, 0.1), 0.035, WHITE, 4); } // prettier-ignore
        stick(mb, G.Q(-1.5, 0, 2.05), G.Q(1.5, 0, 2.05), 0.05, WHITE, 5);
        stick(mb, G.Q(0, -1.1, 0), G.Q(0, -1.1, 3.5), 0.11, PAD, 6);
        stick(mb, G.Q(0, -1.1, 3.3), G.Q(0, 0.3, 3.4), 0.06, STEEL, 5);
        const E = easel(mb, G);
        E.slab(0, 0.3, 2.95, 0.9, 1.05, 0.06, WHITE);
        E.rect(0, 0.38, 3.1, 0.3, 0.45, [0.75, 0.16, 0.1]);
        E.rect(0, 0.39, 3.15, 0.24, 0.35, WHITE);
        for (let q = 0; q < 10; q++) { const o = (k) => G.Q(Math.sin((k / 10) * 6.2832) * 0.23, 0.65 + Math.cos((k / 10) * 6.2832) * 0.23, 3.05); stick(mb, o(q), o(q + 1), 0.018, [0.9, 0.35, 0.08], 4); } // prettier-ignore
      });
    }

    // ---- the sail: two arches across the court, cloth from the edge to the first, between them, and down again; round holes in it, and their light on the floor
    const ARCH = [0.3, 0.7];
    const EDGE = 5;
    const arch = (s) => EDGE + 5.4 * Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2));
    const [far, near] = [0.055, 0.965];
    const high = (s, t) => {
      const hem = EDGE + 0.55 * Math.abs(Math.sin(s * Math.PI * 4)); // it is tied at the posts, and hangs in bows between them
      if (t <= ARCH[0]) return hem + (arch(s) - hem) * Math.max(0, (t - far) / (ARCH[0] - far)) ** 0.72;
      if (t >= ARCH[1]) return hem + (arch(s) - hem) * Math.max(0, (near - t) / (near - ARCH[1])) ** 0.72;
      return EDGE + (arch(s) - EDGE) * (1 - 0.3 * Math.sin((Math.PI * (t - ARCH[0])) / (ARCH[1] - ARCH[0])));
    };
    const mid = Q(0.5, 0.5);
    const zero = c.R.groundAt(...mid);
    const m = c.home(...Q(0.5, 0.2));
    const up = (s, t, y = 0) => { const [x, z] = Q(s, t); return [x, high(s, t) + y, z]; }; // prettier-ignore
    const [n, k] = [16, 18];
    const ti = (j) => far + ((near - far) * j) / k;
    const [PALE, BLUE] = [[0.34, 0.66, 0.68], [0.03, 0.36, 0.74]]; // prettier-ignore
    const outer = (j) => ti(j + 0.5) < ARCH[0] || ti(j + 0.5) > ARCH[1];
    level(m.solid, ...mid, (mb) => {
      cloth(mb, (i, j) => up(i / n, ti(j)), n, k, (i, j) => (outer(j) ? PALE : BLUE).map((v) => v * (0.94 + ((i * 7 + j * 3) % 5) * 0.03)), (i, j) => (night ? [0.02, 0.14, 0.3] : outer(j) ? [0.16, 0.86, 2.04] : [0.06, 0.62, 2.04])); // prettier-ignore
      for (const t of ARCH) for (let i = 0; i < 20; i++) stick(mb, up(i / 20, t, 0.32), up((i + 1) / 20, t, 0.32), 0.17, DARK, 6); // prettier-ignore
      // the holes
      for (let q = 0; q < 34; q++) {
        const [s, t] = [
          0.09 + ((q * 0.5698 + 0.31) % 1) * 0.82,
          far + 0.035 + ((q * 0.7549 + 0.13) % 1) * (near - far - 0.07),
        ];
        if (ARCH.some((a) => Math.abs(t - a) < 0.03)) continue;
        const r = 0.34 + (q % 3) * 0.12;
        const ring = (e) => (g) => { const [a, b] = [s + Math.sin(g) * r * ms, t + Math.cos(g) * r * mt]; return up(a, b, e); }; // prettier-ignore
        for (const [e, col, N] of [[0.05, [0.03, 0.24, 0.5], UP], [-0.1, night ? [0.04, 0.05, 0.1] : [1.9, 2.1, 2.2], [0, -1, 0]]]) for (let g = 0; g < 8; g += 2) mb.quad(up(s, t, e), ring(e)((g / 8) * 6.2832), ring(e)(((g + 1) / 8) * 6.2832), ring(e)(((g + 2) / 8) * 6.2832), col, null, N); // prettier-ignore
      }
    });
    if (!night) for (let q = 0; q < 26; q++) disc(s0 + ((q * 0.5698 + 0.2) % 1) * (s1 - s0), t0 + ((q * 0.7549) % 1) * (t1 - t0), 0.3 + (q % 4) * 0.09, 0.12, [0.36, 0.62, 0.62], 6); // prettier-ignore
    // the posts it is tied to, wrapped in blue as high as one can run into them
    const post = (s, t, lean = 0) => {
      const [x, z] = Q(s, t);
      const [ox, oz] = Q(s + (s < 0.5 ? -1 : 1) * lean * ms, t);
      const y = high(s, t) + 0.1;
      const g = zero - c.R.groundAt(x, z); // its head is where the sail is, its foot on its own ground
      level(c.home(x, z).solid, x, z, (mb) => {
        stick(mb, [ox, -0.2, oz], [x, y + g, z], 0.12, STEEL, 7);
        stick(mb, [ox, 0, oz], [ox + ((x - ox) * 2.2) / y, 2.2, oz + ((z - oz) * 2.2) / y], 0.2, PAD, 8);
      });
      c.T.solids.circle(ox, oz, 0.25);
    };
    for (const s of [0.02, 0.25, 0.5, 0.75, 0.98]) for (const t of [far, near]) post(s, t);
    for (const t of [0.18, ...ARCH, 0.5, 0.83]) for (const s of [0.012, 0.988]) post(s, t, ARCH.includes(t) ? 0 : 0.5);
    c.shade(c.home(...mid).dark, ...mid, long * 0.42, wide * 0.5, wide * 0.3);

    // ---- the fence: bars as high as a man can reach, a mesh over them
    const [LOW, TALL] = [2.3, 5];
    [[A, B], [B, C], [C, D], [D, A]].forEach(([a, b]) => along(c, a, b, 3, (on, m, x, z) => { // prettier-ignore
      level(m.solid, x, z, (mb) => {
        stick(mb, on(0, -0.2), on(0, TALL + 0.15), 0.055, STEEL, 5);
        for (const y of [0.2, 1.25, LOW, TALL]) stick(mb, on(0, y), on(1, y), 0.03, STEEL, 4);
      });
      level(m.fine, x, z, (mb) => {
        for (let u = 1; u < 22; u++) stick(mb, on(u / 22, 0.1), on(u / 22, LOW), 0.016, STEEL, 3);
        for (let u = 1; u < 14; u++) stick(mb, on(u / 14, LOW), on(u / 14, TALL), 0.007, STEEL, 3);
        for (let y = LOW + 0.4; y < TALL; y += 0.4) stick(mb, on(0, y), on(1, y), 0.007, STEEL, 3);
      });
      c.mark(x, z, 1.4);
    })); // prettier-ignore
    for (let s = 0; s <= 1; s += 0.12) for (let t = 0; t <= 1; t += 0.07) c.mark(...Q(s, t), 1.8);
    // green bows along the kerb
    const out = [A, B].map((p, i) => { const q = Q(i, -2.7 * mt); return [q[0] * 0.995 + p[0] * 0.005, q[1]]; }); // prettier-ignore
    along(c, out[0], out[1], 2.1, (on, m, x, z) => level(m.close, x, z, (mb) => {
      for (const u of [0.02, 0.96]) stick(mb, on(u, 0.1), on(u, 0.95), 0.035, GREEN, 5);
      for (const h of [1, 0.55]) for (let i = 0; i < 8; i++) { const p = (q) => on(0.02 + 0.94 * q, h * 0.62 + 0.42 * h * Math.sin(q * Math.PI)); stick(mb, p(i / 8), p((i + 1) / 8), 0.028, GREEN, 4); } // prettier-ignore
    })); // prettier-ignore
    // the corner by the drive: a bush in flower that climbs the fence, the box of the electricity between two posts
    const corner = front(B, Q(1, -0.1));
    for (const [u, t, s] of [[1.2, 0.5, 1.7], [2.6, 0.3, 1.5], [0.4, -1.2, 1.6], [3.8, 0.4, 1.1]]) grown(c, "bush", ...corner.P(u, t), s); // prettier-ignore
    const [bx, bz] = corner.P(-0.2, 1.1);
    level(c.home(bx, bz).close, bx, bz, (mb) => {
      block(mb, bx, 0.1, bz, 0.42, 1.65, 0.24, corner.a, "plain", [0.74, 0.7, 0.6]);
      for (const e of [-0.72, 0.72]) block(mb, bx + Math.cos(corner.a) * e, 0.1, bz - Math.sin(corner.a) * e, 0.14, 1.5, 0.2, corner.a, "plain", [0.62, 0.59, 0.54]); // prettier-ignore
    });
    // a bench, and a game
    const seat = Q(0.3, 2.2 * mt);
    level(c.home(...seat).close, ...seat, (mb) => put(mb, ...seat, front(seat, Q(0.3, 0)).a, (t) => { t.box(0, 0.45, 0, 0.95, 0.06, 0.22, [0.42, 0.24, 0.13]); t.box(0, 0.62, -0.22, 0.95, 0.35, 0.04, [0.42, 0.24, 0.13]); for (const e of [-0.75, 0.75]) t.box(e, 0, -0.05, 0.04, 0.5, 0.2, DARK); }, 1, 0.08)); // prettier-ignore
    const kids = [[0.34, 0.24, 0.6, [0.75, 0.15, 0.13], "stand"], [0.62, 0.33, -1.9, [0.15, 0.3, 0.65], "stand"], [0.5, 0.15, 0, [0.85, 0.7, 0.15], "stand"], [0.7, 0.56, 2.6, [0.75, 0.15, 0.13], "cheer"], [0.27, 0.5, 2, [0.15, 0.3, 0.65], "stand"]]; // prettier-ignore
    kids.forEach(([s, t, yaw, shirt, pose], q) => {
      const [x, z] = Q(s, t);
      level(c.home(x, z).close, x, z, (mb) => person(mb, { x, z, y: 0.1, yaw, pose, shirt, legs: [0.14, 0.15, 0.2], skin: q, hair: q, s: 0.86 })); // prettier-ignore
    });
    const [px, pz] = Q(0.44, 0.27);
    level(c.home(px, pz).close, px, pz, (mb) => mb.sphere(px, 0.24, pz, 0.12, 0.12, 0.12, [0.85, 0.4, 0.12], 8, 6));
  },

  /** The garden opposite. from, to = its wall along the street, as one looks at it from there from left to right; way = where the path goes in, in metres from the left. */
  playpark(c, { from: A, to: B, way = 17 }) {
    const night = !!c.T.def.night;
    const long = hyp(B[0] - A[0], B[1] - A[1]);
    // u = metres along the wall, t = metres into the garden
    const [ux, uz] = [(B[0] - A[0]) / long, (B[1] - A[1]) / long];
    const P = (u, t) => [A[0] + ux * u + uz * t, A[1] + uz * u - ux * t];
    const near = (u, t, f, mesh = "solid") => { const [x, z] = P(u, t); level(c.home(x, z)[mesh], x, z, (mb) => f(mb, front([x, z], P(u, t - 10)), x, z)); }; // prettier-ignore
    const ground = (u0, u1, t0, t1, y, col, skin = "plain") => {
      const [n, m] = [Math.max(1, Math.round((u1 - u0) / 4)), Math.max(1, Math.round((t1 - t0) / 4))];
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
          const [a, b, u, v] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n, t0 + ((t1 - t0) * j) / m, t0 + ((t1 - t0) * (j + 1)) / m]; // prettier-ignore
          const q = [[a, u], [b, u], [b, v], [a, v]].map(([g, k]) => { const [x, z] = P(g, k); return [x, y, z]; }); // prettier-ignore
          face(c.home(q[0][0], q[0][2]).built, ...q, UP, skin, col);
        } // prettier-ignore
    };
    // the wall of field stones and the rail with its round tops
    const gap = [way - 1.7, way + 1.7];
    for (const [a, b] of [
      [0, gap[0]],
      [gap[1], long],
    ])
      along(c, P(a, 0), P(b, 0), 2.4, (on, m, x, z) => {
        const N = [-uz, 0, ux]; // towards the street
        for (const e of [1, -1]) {
          const o = (u, y) => on(u, y).map((v, q) => v + N[q] * 0.17 * e);
          level(m.built, x, z, (mb) => face(mb, o(0, -0.3), o(1, -0.3), o(1, 0.72), o(0, 0.72), N.map((v) => v * e), "ashlar", [1, 0.9, 0.74])); // prettier-ignore
        }
        level(m.built, x, z, (mb) => { const o = (u, e) => on(u, 0.73).map((v, q) => v + N[q] * 0.2 * e); face(mb, o(0, 1), o(1, 1), o(1, -1), o(0, -1), UP, "plain", [0.78, 0.72, 0.62]); }); // prettier-ignore
        level(m.solid, x, z, (mb) => { stick(mb, on(0, 0.7), on(0, 1.72), 0.035, GREEN, 5); for (const y of [0.86, 1.5]) stick(mb, on(0, y), on(1, y), 0.024, GREEN, 4); }); // prettier-ignore
        level(m.fine, x, z, (mb) => {
          for (let i = 0; i < 6; i++) {
            const [p, q] = [(i + 0.12) / 6, (i + 0.88) / 6];
            for (const u of [p, (p + q) / 2, q]) stick(mb, on(u, 0.86), on(u, 1.52), 0.012, GREEN, 3);
            for (let k = 0; k < 4; k++) { const h = (w) => on(p + ((q - p) * w) / 4, 1.5 + 0.17 * Math.sin((w / 4) * Math.PI)); stick(mb, h(k), h(k + 1), 0.014, GREEN, 3); } // prettier-ignore
          }
        });
      });
    // the path in, a board that tells about the place, a bench, a bin
    ground(gap[0] + 0.2, gap[1] - 0.2, -0.6, 26, 0.07, [0.72, 0.66, 0.58], "paving");
    near(gap[0] - 0.8, 1.5, (mb, F) => { block(mb, ...F.Q(0, 0, 0.1), 0.55, 2.15, 0.06, F.a, "plain", [0.2, 0.09, 0.06]); }, "close"); // prettier-ignore
    for (let i = 0; i < 7; i++) near(gap[0] - 0.8, 1.42, (mb, F) => easel(mb, F).rect(0, 0.02, 0.6 + i * 0.2, 0.4, 0.05, [0.72, 0.6, 0.4]), "fine"); // prettier-ignore
    for (const [u, t] of [[gap[1] + 1.6, 12], [gap[0] - 1.6, 9]]) near(u, t, (mb, F, x, z) => put(mb, x, z, F.a, (o) => { o.box(0, 0.45, 0, 0.95, 0.06, 0.22, [0.3, 0.18, 0.1]); o.box(0, 0.62, -0.22, 0.95, 0.35, 0.04, [0.3, 0.18, 0.1]); for (const e of [-0.75, 0.75]) o.box(e, 0, -0.05, 0.04, 0.5, 0.2, DARK); }), "close"); // prettier-ignore

    // ---- the playground
    const [p0, p1] = [gap[1] + 1.4, long - 5];
    ground(p0, p1, 1, 21, 0.15, [0.17, 0.24, 0.22]);
    for (const [u, t, w, d, col] of [[p0 + 4, 7, 5, 5, [0.12, 0.33, 0.55]], [p0 + 14, 12, 7, 5, [0.55, 0.4, 0.12]], [p0 + 20, 4, 5, 4, [0.14, 0.42, 0.3]]]) ground(u, Math.min(p1, u + w), t, t + d, 0.19, col); // prettier-ignore
    const SAIL = [0.93, 0.6, 0.1];
    const sail = (u0, u1, t0, t1, H) => {
      // four posts of different heights; the cloth hangs between them, its edges cut in bows
      const K = [[u0, t0, H[0]], [u1, t0, H[1]], [u1, t1, H[2]], [u0, t1, H[3]]]; // prettier-ignore
      const o = P((u0 + u1) / 2, (t0 + t1) / 2);
      const N = 8;
      const at = (i, j) => {
        let [a, b] = [i / N, j / N];
        const bow = 0.13;
        const [a1, b1] = [a + (0.5 - a) * 2 * bow * Math.sin(b * Math.PI) * Math.abs(2 * a - 1), b + (0.5 - b) * 2 * bow * Math.sin(a * Math.PI) * Math.abs(2 * b - 1)]; // prettier-ignore
        const y = (H[0] * (1 - a1) + H[1] * a1) * (1 - b1) + (H[3] * (1 - a1) + H[2] * a1) * b1;
        const [x, z] = P(u0 + (u1 - u0) * a1, t0 + (t1 - t0) * b1);
        return [x, y - 0.25 * Math.sin(a * Math.PI) * Math.sin(b * Math.PI), z];
      };
      level(c.home(...o).solid, ...o, (mb) => cloth(mb, at, N, N, (i, j) => SAIL.map((v) => v * (0.95 + ((i + j) % 2) * 0.06)), () => (night ? [0.3, 0.17, 0.04] : [2.04, 1.28, 0.24]))); // prettier-ignore
      for (const [u, t, h] of K) near(u, t, (mb, F) => { stick(mb, F.Q(0, 0, -0.2), F.Q(0, 0, h + 0.2), 0.1, GREEN, 7); stick(mb, F.Q(0, 0, 0.95), F.Q(0, 0, 1.2), 0.115, [0.9, 0.65, 0.1], 7); }); // prettier-ignore
    };
    sail(p0 + 0.4, p0 + 11, 2, 11, [5.4, 4.1, 5.2, 4.4]);
    sail(p0 + 12, p0 + 23, 4, 14, [4.4, 5.6, 4.3, 5.5]);
    sail(p0 + 3, p0 + 13, 13, 21, [4.6, 5.4, 4.2, 5]);
    // two towers with white hats, each with a tube that winds down, blue and cream
    const [TOY, CREAM] = [[0.05, 0.2, 0.62], [0.88, 0.78, 0.6]]; // prettier-ignore
    for (const [u, t, turn] of [
      [p0 + 7.5, 13.5, 1],
      [p0 + 14.5, 11, -1],
    ]) {
      near(u, t, (mb, F) => {
        for (const [a, b] of [[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]]) stick(mb, F.Q(a, b, 0), F.Q(a, b, 4.1), 0.07, TOY, 6); // prettier-ignore
        const [x, , z] = F.Q(0, 0, 0);
        mb.box(x, 2.2, z, 0.85, 0.1, 0.85, [0.75, 0.55, 0.12]);
        for (const y of [2.55, 2.95]) for (const e of [-0.75, 0.75]) { stick(mb, F.Q(-0.75, e, y), F.Q(0.75, e, y), 0.03, TOY, 4); stick(mb, F.Q(e, -0.75, y), F.Q(e, 0.75, y), 0.03, TOY, 4); } // prettier-ignore
        const tip = F.Q(0, 0, 5.4);
        const R4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => F.Q(a, b, 4)); // prettier-ignore
        R4.forEach((p, i) => { const q = R4[(i + 1) % 4]; mb.quad(p, q, tip, tip, i % 2 ? [0.86, 0.88, 0.92] : [0.93, 0.94, 0.96], null, [(p[0] + q[0]) / 2 - x, 0.8, (p[2] + q[2]) / 2 - z]); }); // prettier-ignore
        // a net to climb
        for (let i = 0; i < 6; i++) { stick(mb, F.Q(-0.75 + i * 0.3, -1.9, 0.05), F.Q(-0.75 + i * 0.3, -0.8, 2.2), 0.018, [0.85, 0.65, 0.12], 3); stick(mb, F.Q(-0.75, -1.9 + i * 0.2, 0.1 + i * 0.4), F.Q(0.75, -1.9 + i * 0.2, 0.1 + i * 0.4), 0.018, [0.85, 0.65, 0.12], 3); } // prettier-ignore
        const N = 22;
        const w = (i) => { const g = turn * (i / N) * Math.PI * 3.4; return F.Q(turn * 1.75 + -turn * Math.cos(g) * 0.95, Math.sin(g) * 0.95, 2.75 - (i / N) * 2.35); }; // prettier-ignore
        for (let i = 0; i < N; i++) stick(mb, w(i), w(i + 1.12), 0.42, Math.floor(i / 4) % 2 ? CREAM : TOY, 8);
      });
    }
    // the swing: two blue As and a nest between them
    near(p0 + 9.5, 4.2, (mb, F) => {
      for (const e of [-1.9, 1.9]) for (const d of [-1, 1]) stick(mb, F.Q(e * 1.12, d * 0.95, 0), F.Q(e, 0, 2.7), 0.065, TOY, 6); // prettier-ignore
      stick(mb, F.Q(-1.95, 0, 2.7), F.Q(1.95, 0, 2.7), 0.07, TOY, 6);
      for (let i = 0; i < 12; i++) { const o = (k, r) => F.Q(Math.cos((k / 12) * 6.2832) * r, Math.sin((k / 12) * 6.2832) * r, 0.6); stick(mb, o(i, 0.6), o(i + 1, 0.6), 0.06, TOY, 5); if (i % 3 === 0) { stick(mb, o(i, 0.6), F.Q(i % 6 ? 0.5 : -0.5, 0, 2.7), 0.015, DARK, 3); stick(mb, o(i, 0.6), o(i + 6, 0.6), 0.012, DARK, 3); } } // prettier-ignore
    });
    // who plays there
    for (const [u, t, yaw, shirt, pose, s] of [[p0 + 5, 7, 1.2, [0.85, 0.3, 0.2], "cheer", 0.62], [p0 + 12, 6, -1, [0.2, 0.5, 0.75], "stand", 0.6], [p0 + 17, 8.5, 2.6, [0.9, 0.75, 0.2], "stand", 0.58], [p0 + 2.4, 9, 2, [0.6, 0.62, 0.66], "stand", 0.98], [gap[1] + 1.6, 11.7, 3.1, [0.35, 0.45, 0.35], "sit", 0.96]]) near(u, t, (mb, F, x, z) => person(mb, { x, z, y: 0.06, yaw: F.a + yaw, pose, shirt, legs: [0.2, 0.22, 0.3], skin: Math.round(u), hair: Math.round(t), s }), "close"); // prettier-ignore

    // a lamp post with two flags, that of the country and that of the city
    near(gap[1] + 1.1, -1, (mb, F) => {
      stick(mb, F.Q(0, 0, 0), F.Q(0, 0, 7.6), 0.085, [0.6, 0.61, 0.6], 7);
      stick(mb, F.Q(0, 0, 7.55), F.Q(0, 1.3, 7.9), 0.06, [0.6, 0.61, 0.6], 6);
      mb.box(...F.Q(0, 1.5, 7.85), 0.32, 0.12, 0.32, night ? [3, 2.7, 2] : [0.75, 0.75, 0.72]);
      for (const e of [-1, 1]) {
        const tip = [e * 1.45, 0, 6.3];
        stick(mb, F.Q(0, 0, 5.2), F.Q(...tip), 0.03, [0.45, 0.26, 0.14], 4);
        flag(
          mb,
          front(F.P(e * 0.35, 0), F.P(e * 0.35, 9)),
          e < 0 ? -1.2 : 0,
          0.03,
          4.35,
          1.9,
          e > 0 ? "ramat" : false,
          0.44,
        );
      }
    });

    // ---- what grows there: old trees over everything, yuccas and bushes at the wall
    for (const [u, t, kind, s] of [[3, 3.2, "ficus", 0.95], [9.5, 5.2, "ficus", 1.05], [6, 12, "light", 1.2], [14, 15, "umbrella", 0.8], [p0 + 3.5, 11.8, "ficus", 0.9], [p0 + 11.6, 3, "ficus", 0.86], [p0 + 22, 2.6, "ficus", 0.95], [p0 + 24, 9, "ficus", 1.05], [p0 + 17, 17.5, "light", 1.25], [p0 + 8, 24, "ficus", 1.1], [p0 + 20, 25, "ficus", 1], [8, 22, "ficus", 1.1], [long - 2, 5, "mango", 1.1], [24, 27, "umbrella", 1.1]]) grown(c, kind, ...P(u, t), s); // prettier-ignore
    for (const [u, s] of [
      [gap[0] - 3.2, 0.36],
      [gap[0] - 2.2, 0.3],
      [gap[0] - 4.6, 0.33],
    ])
      grown(c, "palm", ...P(u, 1.6), s);
    for (const [u, t, s] of [[1.5, 1.2, 1], [4.4, 1.1, 0.9], [7, 1.3, 1.1], [9.4, 1.1, 0.8], [gap[0] - 1.2, 2.6, 0.7], [gap[1] + 0.9, 1, 0.5], [p1 + 1.5, 1.4, 1], [p1 + 3.4, 1.3, 1.1], [gap[0] - 1.6, 15, 0.8], [gap[1] + 1.8, 18, 0.9]]) grown(c, "bush", ...P(u, t), s); // prettier-ignore
    for (let u = 1; u < long; u += 2.5) for (let t = 1; t < 26; t += 2.5) c.mark(...P(u, t), 1.6);
  },
};
