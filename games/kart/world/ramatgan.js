// Landmarks of Ramat Gan that one sees on the way round the exchange, built by hand after free photographs on Wikimedia Commons (none is shipped): the white building on the Elite junction with its
// round corner, the entrances to the light rail (the red line) round it, the central railway station down at the Ayalon, and the cars that go by on the motorway there.
import { MB } from "../engine/gl.js";
import { easel, flag } from "./haifa.js";
import { front } from "./hadarsights.js";
import { ears, face, level } from "./land.js";
import { parkedCar } from "./parkedcar.js";
import { person, put, stick } from "./people.js";
import { grown } from "./danstreets.js";
import { wagons } from "./train.js";
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const hyp = Math.hypot;
const WHITE = [0.95, 0.94, 0.9];
const PALE = [0.84, 0.83, 0.79];
const GLASS = [0.07, 0.11, 0.15];
const BLACK = [0.05, 0.055, 0.065];
const STEEL = [0.55, 0.57, 0.6];
const RED = [0.8, 0.05, 0.09];

/** The fronts of a house: for each side of an outline an easel whose u runs along it from −half to half. */
function sides(L, f) {
  const mid = [0, 1].map((i) => L.reduce((t, p) => t + p[i], 0) / L.length);
  L.forEach((A, i) => {
    const B = L[(i + 1) % L.length];
    const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    let n = [B[1] - A[1], A[0] - B[0]];
    if (n[0] * (M[0] - mid[0]) + n[1] * (M[1] - mid[1]) < 0) n = n.map((v) => -v);
    f(front(M, [M[0] + n[0], M[1] + n[1]]), hyp(B[0] - A[0], B[1] - A[1]) / 2, i);
  });
}
const lid = (mb, L, y, col, n = UP) => {
  const T = ears(L);
  for (let i = 0; i < T.length; i += 3)
    mb.tri(...[0, 1, 2].map((k) => [L[T[i + k]][0], y, L[T[i + k]][1]]), col, null, n);
};
/** A line in even steps of about d metres: [x, z, its way x, z, metres from its beginning]. */
function steps(line, d) {
  const at = [0];
  for (let i = 1; i < line.length; i++)
    at.push(at[i - 1] + hyp(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.max(1, Math.round(at.at(-1) / d));
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = (at.at(-1) * k) / n;
    let i = 0;
    while (i < line.length - 2 && at[i + 1] < s) i++;
    const u = (s - at[i]) / (at[i + 1] - at[i]);
    const [a, b] = [line[i], line[i + 1]];
    const l = at[i + 1] - at[i];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l, s];
  });
}

export const RAMATGAN = {
  /** The house on the junction: built for the chocolate factory that gave the place its name, today a college. at = the middle of its round corner, front and wing = its outlines, face = where the letters on the roof are read. */
  elite(c, { at: [x, z], face: f, front: MAIN, wing }) {
    const night = !!c.T.def.night;
    const m = c.home(x, z);
    const R = 6;
    const lit = night ? [2.3, 1.75, 0.95] : null;
    level(m.solid, x, z, (mb) => {
      const house = (L, top, bare) => {
        sides(L, (F, half, i) => {
          const E = easel(mb, F, night);
          E.rect(0, 0, -1.5, half, top + 1.5, WHITE);
          if (bare?.includes(i)) return;
          // the shops, a canopy over them, and two rows of windows under thin ledges
          for (let u = -half + 2.4; u < half - 1.6; u += 4)
            E.rect(u, 0.04, 0.3, 1.6, 3, lit && c.rnd(u, i) < 0.6 ? lit : GLASS);
          E.slab(0, 0, 3.75, half, 0.32, 1.9, WHITE);
          for (let y = 5.4; y + 2 < top; y += 3.6) {
            E.rect(0, 0.04, y, half - 0.9, 0.7, GLASS);
            E.rect(0, 0.04, y + 0.7, half - 0.9, 0.55, [0.17, 0.26, 0.34]);
            for (let u = -half + 0.9, k = 0; u < half - 0.9; u += 1.45, k++) {
              E.rect(u, 0.08, y, 0.09, 1.25, WHITE);
              if (lit && c.rnd(k + y * 7, i + 3) < 0.34) E.rect(u + 0.72, 0.06, y, 0.6, 1.2, lit);
            }
            E.slab(0, 0, y + 1.3, half, 0.2, 0.75, WHITE);
          }
        });
        lid(mb, L, top - 0.6, [0.62, 0.61, 0.58]);
      };
      house(wing, 7.8);
      house(MAIN, 11.8, [2, 4]);
      // the round corner: glass below, then a white drum with ribbons of windows, each under a ledge that stands out like the brim of a hat
      mb.cyl(x, 1.2, z, R - 0.8, 5.4, WHITE, "y", R - 0.8, 24);
      const [g0] = [Math.atan2(f[0] - x, f[1] - z)];
      const on = (g, r, y) => [x + Math.sin(g) * r, y, z + Math.cos(g) * r];
      const band = (r, y0, y1, col, from = -2.1, to = 2.1, n = 18) => {
        for (let k = 0; k < n; k++) {
          const [a, b] = [g0 + from + ((to - from) * k) / n, g0 + from + ((to - from) * (k + 1)) / n];
          mb.quad(on(a, r, y0), on(b, r, y0), on(b, r, y1), on(a, r, y1), col, null, [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)]); // prettier-ignore
        }
      };
      band(R - 0.72, 0.4, 3.1, lit || GLASS, -1.5, 0.9, 10);
      mb.cyl(x, 8.65, z, R, 9.7, WHITE, "y", R, 30);
      mb.cyl(x, 3.85, z, R + 1.9, 0.36, WHITE, "y", R + 1.9, 30);
      for (const y of [6, 9.7]) {
        band(R + 0.04, y, y + 0.65, GLASS);
        band(R + 0.04, y + 0.65, y + 1.15, [0.17, 0.26, 0.34]);
        for (let k = -8; k <= 8; k++) {
          const a = g0 + k * 0.25;
          stick(mb, on(a, R + 0.08, y), on(a, R + 0.08, y + 1.15), 0.07, WHITE, 4);
          if (lit && c.rnd(k, y) < 0.5) band(R + 0.06, y + 0.05, y + 1.1, lit, k * 0.25 + 0.03, k * 0.25 + 0.22, 1);
        }
        mb.cyl(x, y + 1.3, z, R + 1.15, 0.22, WHITE, "y", R + 1.15, 30);
      }
      // the rail on the roof, and the frame of the letters
      for (let k = 0; k < 10; k++) {
        const [a, b] = [g0 - 1.6 + k * 0.32, g0 - 1.6 + (k + 1) * 0.32];
        stick(mb, on(a, R - 0.4, 13.4), on(a, R - 0.4, 14.5), 0.06, STEEL, 4);
        if (k < 9) stick(mb, on(a, R - 0.4, 14.5), on(b, R - 0.4, 14.5), 0.06, STEEL, 4);
      }
      const F = front([x, z], f);
      for (const u of [-3.6, 0, 3.6]) stick(mb, F.Q(u, 1.2, 12), F.Q(u, 1.2, 19.4), 0.14, STEEL, 5);
      easel(mb, F).slab(0, 1.2, 15.9, 5.3, 3.3, 0.3, BLACK);
    });
    level(m.board, x, z, (mb) => {
      const F = front([x, z], f);
      const panel = (u0, u1, t, y0, y1, text, style) => c.boards.panel(mb, F.Q(u0, t, y0), F.Q(u1, t, y0), F.Q(u1, t, y1), F.Q(u0, t, y1), F.n(0, 1), text, style); // prettier-ignore
      panel(-5.1, 5.1, 1.54, 16, 19.1, "עלית", { bg: "#101216", fg: "#ffffff", weight: 900 });
      // red letters round the corner, one by one
      [..."שנקר"].forEach((s, k) => {
        const g = F.a + 0.51 - k * 0.34;
        const G = front([x + Math.sin(g) * (R + 0.05), z + Math.cos(g) * (R + 0.05)], [x + Math.sin(g) * 20, z + Math.cos(g) * 20]); // prettier-ignore
        c.boards.panel(mb, G.Q(-1.08, 0, 7.44), G.Q(1.08, 0, 7.44), G.Q(1.08, 0, 9.6), G.Q(-1.08, 0, 9.6), G.n(0, 1), s, { bg: "#f2f0e8", fg: "#c81e2b", weight: 900, square: true }); // prettier-ignore
      });
    });
    for (const [L, y] of [[MAIN, 14], [wing, 9]]) { const q = [0, 1].map((i) => L.reduce((t, p) => t + p[i], 0) / L.length); c.shade(m.dark, ...q, y + 8, 26, 14); } // prettier-ignore
    const F = front([(MAIN[0][0] + MAIN[1][0]) / 2, (MAIN[0][1] + MAIN[1][1]) / 2], [MAIN[0][0] + 10, 400]);
    grown(c, "tall", ...F.P(6, 6.5));
    for (let u = -26; u <= 26; u += 4) for (let t = -20; t <= 4; t += 4) c.mark(...F.P(u, t), 3);
    c.mark(x, z, R + 3);
  },

  /** A way down to the light rail: a deep hole for the stairs behind a low wall of pale stone, a white lift, a pillar with the name. face = the street it lies along. */
  dankal(c, { at, face: f, text = "אבא|הלל", turn = 1 }) {
    const night = !!c.T.def.night;
    const F0 = front(at, f);
    /** turn = −1: the stairs begin at the other end */
    const F = { ...F0, P: (u, t) => F0.P(u * turn, t), Q: (u, t, y) => F0.Q(u * turn, t, y), n: (u, t, y) => F0.n(u * turn, t, y) }; // prettier-ignore
    const m = c.home(...at);
    // light slabs
    for (let u = -12; u < 12; u += 3)
      for (const [t0, t1] of [[-4.4, -2.4], [-2.4, 0], [0, 2.4], [2.4, 4.4]]) // prettier-ignore
        if (Math.abs(t0 + t1) > 5 || u < -7 || u > 6) face(m.built, F.Q(u, t0, 0.27), F.Q(u + 3, t0, 0.27), F.Q(u + 3, t1, 0.27), F.Q(u, t1, 0.27), UP, "concrete", (u / 3 + (t0 > 0)) % 2 ? [1.05, 1.02, 0.95] : [0.96, 0.94, 0.89]); // prettier-ignore
    level(m.solid, ...at, (mb) => {
      const [U0, U1, W] = [-5.6, 7, 2.5]; // the hole: from its deep end to the first step, half its width
      const slab = (u0, u1, t0, t1, y0, y1, col) => {
        const P = (y) => [F.Q(u0, t0, y), F.Q(u1, t0, y), F.Q(u1, t1, y), F.Q(u0, t1, y)];
        const [a, b] = [P(y0), P(y1)];
        mb.quad(...b, col, null, UP);
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; const n = [[0, -1], [1, 0], [0, 1], [-1, 0]][i]; mb.quad(a[i], a[j], b[j], b[i], col.map((v) => v * (n[0] ? 0.9 : 0.97)), null, F.n(...n)); } // prettier-ignore
      };
      // it is not really deep: every step is darker than the one before
      const N = 16;
      for (let k = 0; k < N; k++) {
        const [a, b] = [U1 - ((U1 - U0) * k) / N, U1 - ((U1 - U0) * (k + 1)) / N];
        const v = (night ? 0.5 : 0.62) * (1 - k / N) ** 1.7 + 0.012;
        for (const [t0, t1, q] of [[-W, -0.95, [1, 1, 1.05]], [-0.95, 0.95, [1.25, 1.2, 1.1]], [0.95, W, [1, 1, 1.05]]]) // prettier-ignore
          mb.quad(F.Q(a, t0, 0.4), F.Q(b, t0, 0.4), F.Q(b, t1, 0.4), F.Q(a, t1, 0.4), q.map((w) => w * v * (k % 2 ? 1 : 0.8)), null, UP); // prettier-ignore
      }
      for (const t of [-0.95, 0.95]) slab(U0 + 3, U1 - 0.6, t - 0.09, t + 0.09, 0.2, 1, [0.13, 0.14, 0.15]);
      for (const e of [-1, 1]) {
        slab(U0, U1, e > 0 ? W : -W - 0.34, e > 0 ? W + 0.34 : -W, -1, 1.12, PALE);
        stick(mb, F.Q(U0, e * (W + 0.17), 1.36), F.Q(U1, e * (W + 0.17), 1.36), 0.05, STEEL, 5);
        for (let u = U0; u <= U1; u += 2.1) stick(mb, F.Q(u, e * (W + 0.17), 1.1), F.Q(u, e * (W + 0.17), 1.36), 0.04, STEEL, 4); // prettier-ignore
      }
      // the white house over its deep end, open towards the stairs, a red line of light inside; behind it the lift
      slab(U0 - 3.6, U0, -W - 0.34, W + 0.34, -1, 3.3, WHITE);
      slab(U0 - 3.9, U0 + 1.9, -W - 0.7, W + 0.7, 3.3, 3.62, WHITE);
      mb.quad(F.Q(U0 + 0.03, -W, 0.2), F.Q(U0 + 0.03, W, 0.2), F.Q(U0 + 0.03, W, 2.9), F.Q(U0 + 0.03, -W, 2.9), [0.03, 0.03, 0.035], null, F.n(1, 0)); // prettier-ignore
      mb.quad(F.Q(U0 + 0.06, -W, 2.42), F.Q(U0 + 0.06, W, 2.42), F.Q(U0 + 0.06, W, 2.62), F.Q(U0 + 0.06, -W, 2.62), [3.2, 0.3, 0.35], null, F.n(1, 0)); // prettier-ignore
      for (const e of [-1, 1]) {
        mb.quad(F.Q(U0 - 2.7, e * (W + 0.37), 0.15), F.Q(U0 - 0.9, e * (W + 0.37), 0.15), F.Q(U0 - 0.9, e * (W + 0.37), 2.5), F.Q(U0 - 2.7, e * (W + 0.37), 2.5), night ? [1.4, 1.5, 1.6] : [0.16, 0.24, 0.3], null, F.n(0, e)); // prettier-ignore
        mb.quad(F.Q(U0 - 3.6, e * (W + 0.36), 2.85), F.Q(U0, e * (W + 0.36), 2.85), F.Q(U0, e * (W + 0.36), 3.12), F.Q(U0 - 3.6, e * (W + 0.36), 3.12), RED, null, F.n(0, e)); // prettier-ignore
        stick(mb, F.Q(U0 + 1.6, e * (W + 0.17), 1.1), F.Q(U0 + 1.6, e * (W + 0.17), 3.3), 0.07, STEEL, 5);
      }
      // the pillar with the name
      put(mb, ...F.P(U1 + 2.4, W), F.a, (t) => t.box(0, -0.5, 0, 0.72, 5.2, 0.72, BLACK));
    });
    level(m.board, ...at, (mb) => {
      const P = F0.P((7 + 2.4) * turn, 2.5);
      for (let k = 0; k < 4; k++) {
        const G = front(P, [P[0] + Math.sin(F0.a + (k * Math.PI) / 2) * 9, P[1] + Math.cos(F0.a + (k * Math.PI) / 2) * 9]); // prettier-ignore
        const on = (y0, y1, t, style) => c.boards.panel(mb, G.Q(-0.7, 0.735, y0), G.Q(0.7, 0.735, y0), G.Q(0.7, 0.735, y1), G.Q(-0.7, 0.735, y1), G.n(0, 1), t, style); // prettier-ignore
        on(3.5, 4.65, "דנקל", { bg: "#c8102e", fg: "#ffffff", weight: 900 });
        on(2.35, 3.4, text, { bg: "#0d0e11", fg: "#ffffff", weight: 900 });
        on(1.7, 2.25, "הקו האדום", { bg: "#ffffff", fg: "#c8102e", weight: 900 });
      }
    });
    const C = [[0.75, 0.2, 0.2], [0.15, 0.3, 0.6], [0.9, 0.85, 0.75], [0.2, 0.45, 0.35]]; // prettier-ignore
    for (const [i, [u, t, y]] of [
      [5.6, -1.7, 0.4],
      [8.4, 0.8, 0.15],
      [9.4, -1.4, 0.15],
      [-10.4, 2, 0.15],
    ].entries()) {
      const [a, b] = F.P(u, t);
      level(c.home(a, b).fine, a, b, (mb) => person(mb, { x: a, z: b, y, yaw: F.a + i * 1.7, shirt: C[i], legs: [0.16, 0.18, 0.25], long: true, skin: i, hair: i + 1 })); // prettier-ignore
    }
    for (const [u, t] of [[-11, -3.4], [2, -3.9]]) grown(c, "young", ...F.P(u, t), 0.8); // prettier-ignore
    for (let u = -12; u <= 12; u += 3) for (const t of [-3, 0, 3]) c.mark(...F.P(u, t), 2.6);
    c.shade(m.dark, ...F.P(-7, 0), 6, 7, 5);
  },

  /** The central station, down beside the motorway: platforms = [[x, z] …] under long roofs, tracks, wires, a hall that stands on pillars over all of them (hall = its corners, the side at the race first), a bridge, the house
   *  behind (house = its outline), a train that stands (stand = the line it stands on). bed = how high the tracks lie. */
  savidor(c, { at, bed: BED, platforms, tracks, hall, bridge, house, stand, pillar, face: f }) {
    const { R } = c;
    const night = !!c.T.def.night;
    const G = (x, z) => R.groundAt(x, z);
    /** The same mesh, but heights are real ones: each corner is put where it belongs over the ground under it. */
    const real = (mb) => ({ quad: (a, b, p, q, col, u, n) => mb.quad(...[a, b, p, q].map(([x, y, z]) => [x, y - G(x, z), z]), col, u, n) }); // prettier-ignore
    const beside = ([x, z, dx, dz], u, y) => [x + dz * u, y, z - dx * u];
    /** A long thing with a constant section, from a to b of a line. */
    const run = (L, u0, u1, y0, y1, col, sides = true, under = null) => {
      for (let i = 0; i + 1 < L.length; i++) {
        const [p, q] = [L[i], L[i + 1]];
        const mb = real(c.home(p[0], p[1]).solid);
        const S = (u, y) => [beside(p, u, y), beside(q, u, y)];
        const [a, b] = [S(u0, y1), S(u1, y1)];
        mb.quad(a[0], a[1], b[1], b[0], col, null, UP);
        if (under) { const [e, g] = [S(u0, y0), S(u1, y0)]; mb.quad(e[0], e[1], g[1], g[0], under, null, DOWN); } // prettier-ignore
        if (sides)
          for (const u of [u0, u1]) {
            const k = u === u0 ? -1 : 1;
            const [e, g] = [S(u, y0), S(u, y1)];
            mb.quad(e[0], e[1], g[1], g[0], col.map((v) => v * 0.84), null, [p[3] * k, 0, -p[2] * k]); // prettier-ignore
          }
      }
    };
    // stones and rails
    for (const L of tracks.map((t) => steps(t, 14))) {
      run(L, -2, 2, BED - 4, BED, [0.2, 0.19, 0.18]);
      for (const u of [-0.75, 0.75]) run(L, u - 0.06, u + 0.06, BED, BED + 0.16, [0.36, 0.34, 0.33], false);
    }
    const SHIRT = [[0.8, 0.2, 0.18], [0.2, 0.35, 0.65], [0.92, 0.9, 0.84], [0.25, 0.5, 0.35], [0.9, 0.7, 0.2]]; // prettier-ignore
    for (const [n, line] of platforms.entries()) {
      const L = steps(line, 12);
      run(L, -2.7, 2.7, BED - 4, BED + 1.05, [0.5, 0.48, 0.45]);
      for (const e of [-1, 1]) run(L, e * 2.25 - 0.14, e * 2.25 + 0.14, BED, BED + 1.07, [0.95, 0.74, 0.1], false);
      const K = L.filter(([x, z]) => z > 236 && z < 372);
      run(K, -3.1, 3.1, BED + 5.5, BED + 5.85, [0.9, 0.9, 0.88], true, [0.5, 0.52, 0.54]);
      for (const [i, p] of K.entries()) {
        const [x, , z] = beside(p, 0, 0);
        const m = c.home(x, z);
        const y0 = BED - G(x, z);
        level(m.solid, x, z, (mb) => stick(mb, [x, y0 + 1, z], [x, y0 + 5.5, z], 0.24, [0.85, 0.85, 0.83], 6));
        if (i % 3 === 1)
          for (const e of [-1, 1]) {
            const F = front([x, z], [x + p[2] * e * 9, z + p[3] * e * 9]);
            level(m.board, x, z, (mb) => c.boards.panel(mb, F.Q(-2, 0.3, y0 + 3.9), F.Q(2, 0.3, y0 + 3.9), F.Q(2, 0.3, y0 + 5.1), F.Q(-2, 0.3, y0 + 5.1), F.n(0, 1), "סבידור מרכז", "town")); // prettier-ignore
          }
        const [a, , b] = beside(p, i % 2 ? 1.3 : -1.3, 0);
        level(m.fine, a, b, (mb) => person(mb, { x: a, z: b, y: BED + 1.06 - G(a, b), yaw: i * 2.1 + n, shirt: SHIRT[(i + n) % 5], legs: [0.15, 0.17, 0.24], long: true, skin: i, hair: i + n })); // prettier-ignore
      }
    }
    // the wires: gates of steel over all the tracks
    for (const z of [205, 262, 345, 470, 520]) {
      const X = [platforms[0], platforms.at(-1)].map((L) => steps(L, 5).reduce((a, b) => (Math.abs(b[1] - z) < Math.abs(a[1] - z) ? b : a))); // prettier-ignore
      const [a, b] = [X[0][0] - 7.5, X[1][0] + 7.5];
      const [m, x] = [c.home((a + b) / 2, z), (a + b) / 2];
      level(m.solid, x, z, (mb) => {
        const y0 = BED - G(x, z);
        for (const u of [a, b]) stick(mb, [u, y0 - 1, z], [u, y0 + 8.6, z], 0.17, STEEL, 5);
        for (const y of [7.7, 8.5]) stick(mb, [a, y0 + y, z], [b, y0 + y, z], 0.09, STEEL, 4);
        for (let u = a, k = 0; u < b - 1; u += 2.2, k++) stick(mb, [u, y0 + (k % 2 ? 7.7 : 8.5), z], [Math.min(b, u + 2.2), y0 + (k % 2 ? 8.5 : 7.7), z], 0.06, STEEL, 4); // prettier-ignore
      });
    }
    /** Glass between a white floor and a white roof, high over the tracks. */
    const box = (L, y0, y1, deep, signs) => {
      const [x, z] = [0, 1].map((i) => L.reduce((t, p) => t + p[i], 0) / L.length);
      const m = c.home(x, z);
      const g = BED - G(x, z);
      const big = L.map(([a, b]) => { const l = hyp(a - x, b - z); return [a + ((a - x) / l) * deep, b + ((b - z) / l) * deep]; }); // prettier-ignore
      level(m.solid, x, z, (mb) => {
        sides(L, (F, half) => {
          const E = easel(mb, F, night);
          E.rect(0, 0, g + y0, half, y1 - y0, night ? [1.1, 0.95, 0.65] : [0.16, 0.27, 0.36]);
          for (let u = -half; u <= half + 0.1; u += Math.max(2, half / 6)) E.rect(u, 0.06, g + y0, 0.1, y1 - y0, WHITE);
          E.rect(0, 0.07, g + (y0 + y1) / 2 - 0.05, half, 0.1, WHITE);
          E.slab(0, 0, g + y0 - 0.9, half, 0.9, 0.3, WHITE);
        });
        lid(mb, L, g + y0 - 0.9, [0.45, 0.46, 0.47], DOWN);
        sides(big, (F, half) => easel(mb, F).rect(0, 0, g + y1, half, 0.9, WHITE));
        lid(mb, big, g + y1, [0.5, 0.33, 0.18], DOWN);
        lid(mb, big, g + y1 + 0.9, [0.86, 0.86, 0.84]);
        for (const [a, b] of L) stick(mb, [a, g - 2, b], [a, g + y0 - 0.9, b], 0.4, PALE, 8);
      });
      level(m.board, x, z, (mb) => sides(big, (F, half, i) => { if (!signs?.includes(i)) return; const w = Math.min(half - 0.4, 19); c.boards.panel(mb, F.Q(-w, 0.25, g + y1 + 0.2), F.Q(w, 0.25, g + y1 + 0.2), F.Q(w, 0.25, g + y1 + 0.2 + w * 0.34), F.Q(-w, 0.25, g + y1 + 0.2 + w * 0.34), F.n(0, 1), "תל אביב|סבידור מרכז", "town"); })); // prettier-ignore
      return { x, z, g, m };
    };
    box(hall, 7.6, 13.4, 2.8, [0, 1]);
    box(bridge, 7.6, 10.8, 0.5);
    // the old house behind the tracks, white, with its name on the roof
    const [hx, hz] = [0, 1].map((i) => house.reduce((t, p) => t + p[i], 0) / house.length);
    const m = c.home(hx, hz);
    level(m.solid, hx, hz, (mb) => {
      sides(house, (F, half) => {
        const E = easel(mb, F, night);
        E.rect(0, 0, -2, half, 11, WHITE);
        for (const y of [1, 5]) E.rect(0, 0.05, y, half - 0.8, 2.3, night ? [1.3, 1.05, 0.65] : GLASS);
        for (let u = -half + 0.8; u < half; u += 2.6) E.rect(u, 0.09, 0, 0.18, 8, WHITE);
      });
      lid(mb, house, 9, [0.72, 0.72, 0.7]);
    });
    const F = front([hx, hz], f);
    level(m.board, hx, hz, (mb) => c.boards.panel(mb, F.Q(-19, 14, 11), F.Q(19, 14, 11), F.Q(19, 14, 21), F.Q(-19, 14, 21), F.n(0, 1), "תל אביב|סבידור מרכז", "town")); // prettier-ignore
    level(m.solid, hx, hz, (mb) => {
      for (const u of [-16, -6, 6, 16]) stick(mb, F.Q(u, 13.6, 6), F.Q(u, 13.6, 20), 0.25, STEEL, 5);
      for (const u of [-20, -23, -26]) flag(mb, F, u, 16, 0, 14, false, 1.3);
    });
    // a train that waits: its engine and five coaches
    const V = wagons(night);
    const S = steps(stand, 1);
    for (let k = 0; k < 6; k++) {
      const p = S[Math.min(S.length - 1, 12 + k * 25)];
      const mm = c.home(p[0], p[1]);
      level(mm.solid, p[0], p[1], (mb) => put(mb, p[0], p[1], Math.atan2(p[2], p[3]), (t) => t.v.push(...V[k ? 1 : 0].v), 1, BED + 0.1 - G(p[0], p[1]))); // prettier-ignore
    }
    // the way there from the street: a blue pillar that one sees from far away
    const [px, pz] = pillar;
    level(c.home(px, pz).solid, px, pz, (mb) => { for (const e of [-1.5, 1.5]) stick(mb, [px + e, -0.5, pz], [px + e, 8.4, pz], 0.13, STEEL, 6); }); // prettier-ignore
    for (const e of [-1, 1]) {
      const P = front(pillar, [px, pz + e * 9]);
      level(c.home(px, pz).board, px, pz, (mb) => {
        c.boards.panel(mb, P.Q(-2.6, 0.2, 5.9), P.Q(2.6, 0.2, 5.9), P.Q(2.6, 0.2, 7.9), P.Q(-2.6, 0.2, 7.9), P.n(0, 1), "רכבת|סבידור מרכז", "town"); // prettier-ignore
      });
    }
    c.mark(px, pz, 3);
    c.mark(...at, 4);
  },

  /** The diamond exchange: its name on the long house of stone (wall = the edge of the house at the race, roof = how high it is), and a cut diamond that turns slowly on the island in front of it. */
  exchange(c, { at: [x, z], wall: [A, B], roof }) {
    const { R } = c;
    const night = !!c.T.def.night;
    const m = c.home(x, z);
    const TOP = 6.6;
    level(m.solid, x, z, (mb) => {
      mb.cyl(x, 1.3, z, 1.5, 1.4, [0.2, 0.21, 0.23], "y", 1.3, 16);
      for (let k = 0; k < 3; k++) {
        const g = k * 2.0944;
        const on = (r, y) => [x + Math.sin(g) * r, y, z + Math.cos(g) * r];
        stick(mb, on(0.8, 1.9), on(2.1, TOP - 1.5), 0.13, STEEL, 6);
        stick(mb, on(2.1, TOP - 1.5), on(2.2, TOP - 0.75), 0.11, STEEL, 6);
      }
    });
    // eight sides: a table, the slopes round it, the girdle, and the long point below
    const cut = new MB();
    const on = (k, r, y) => [Math.sin(k * 0.7854) * r, y, Math.cos(k * 0.7854) * r];
    const shine = (k, v) => { const q = (0.2 + c.rnd(k, v) ** 1.6 * 0.95) * (night ? 2.4 : 1); return [q * 0.72, q * 1.05, q * 1.35]; }; // prettier-ignore
    for (let k = 0; k < 8; k++) {
      const [a, b, h] = [k, k + 1, k + 0.5];
      const tri = (p, q, r, v) => cut.tri(p, q, r, shine(k * 7, v), [0, 0, 0]);
      tri([0, 1.25, 0], on(a, 1.5, 1.25), on(b, 1.5, 1.25), 1);
      tri(on(a, 1.5, 1.25), on(b, 1.5, 1.25), on(h, 2.25, 0.62), 2);
      tri(on(a, 1.5, 1.25), on(h, 2.25, 0.62), on(a, 2.75, 0.12), 3);
      tri(on(b, 1.5, 1.25), on(h, 2.25, 0.62), on(b, 2.75, 0.12), 4);
      tri(on(h, 2.25, 0.62), on(a, 2.75, 0.12), on(b, 2.75, 0.12), 5);
      cut.quad(on(a, 2.75, 0.12), on(b, 2.75, 0.12), on(b, 2.75, -0.12), on(a, 2.75, -0.12), shine(k, 6), [0, 0, 0]);
      tri(on(a, 2.75, -0.12), on(b, 2.75, -0.12), on(h, 1.25, -1.65), 7);
      tri(on(a, 2.75, -0.12), on(h, 1.25, -1.65), [0, -3, 0], 8);
      tri(on(b, 2.75, -0.12), on(h, 1.25, -1.65), [0, -3, 0], 9);
    }
    const up = R.upload(cut);
    c.movers.push({ draw: () => R.sees(x, z, 6) && hyp(x - R.camPos[0], z - R.camPos[2]) < 420 && R.draw(up, { x, y: TOP, z, yaw: (R.time || 0) * 0.35, roll: 0.16, gloss: 1, both: true }), free: () => R.free(up) }); // prettier-ignore
    const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const n = [B[1] - A[1], A[0] - B[0]];
    const side = n[0] * (x - M[0]) + n[1] * (z - M[1]) > 0 ? 1 : -1;
    const F = front(M, [M[0] + n[0] * side, M[1] + n[1] * side]);
    level(c.home(...M).solid, ...M, (mb) => { for (const u of [-9, -3, 3, 9]) stick(mb, F.Q(u, -0.6, roof - 1), F.Q(u, -0.6, roof + 5), 0.16, STEEL, 5); }); // prettier-ignore
    level(c.home(...M).board, ...M, (mb) => c.boards.panel(mb, F.Q(-10.5, -0.3, roof + 0.4), F.Q(10.5, -0.3, roof + 0.4), F.Q(10.5, -0.3, roof + 5.6), F.Q(-10.5, -0.3, roof + 5.6), F.n(0, 1), "בורסת היהלומים", { bg: "#0f2f7a", fg: "#ffffff", weight: 900 })); // prettier-ignore
  },

  /** Cars that go by on a motorway, three at a time: ways = [[x, z] …] …, each in the direction in which it is driven. Where they are follows from the clock alone. */
  flow(c, { ways }) {
    const { R } = c;
    const COL = [[0.85, 0.86, 0.87], [0.09, 0.1, 0.12], [0.55, 0.57, 0.6], [0.6, 0.07, 0.07], [0.88, 0.88, 0.86], [0.1, 0.2, 0.42], [0.72, 0.73, 0.75], [0.2, 0.22, 0.24], [0.9, 0.9, 0.9]]; // prettier-ignore
    const M = [0, 1, 2].map((k) => {
      const mb = new MB();
      for (let i = 0; i < 3; i++) parkedCar(mb, [-3.4, 0.1, 3.5][(i + k) % 3], -13 + i * 12 + k * 2, 0, COL[k * 3 + i], i + k); // prettier-ignore
      return R.upload(mb);
    });
    const [STEP, GAP] = [6, 48];
    const W = ways.map((line) => steps(line, STEP));
    c.movers.push({
      draw() {
        const far = R.frugal ? 170 : 330;
        W.forEach((L, w) => {
          const long = L.at(-1)[4];
          const N = Math.floor(long / GAP);
          for (let k = 0; k < N; k++) {
            const s = (k * GAP + (R.time || 0) * (21 + w * 2)) % (N * GAP);
            const i = Math.min(L.length - 2, Math.floor((s / long) * (L.length - 1)));
            const [a, b] = [L[i], L[i + 1]];
            const u = (s - a[4]) / (b[4] - a[4]);
            const [x, z] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
            if (hyp(x - R.camPos[0], z - R.camPos[2]) > far || !R.sees(x, z, 18)) continue;
            R.draw(M[(k + w) % 3], { x, y: 0.06, z, yaw: Math.atan2(a[2], a[3]), gloss: 0.35, both: true });
          }
        });
      },
      free: () => M.forEach((m) => R.free(m)),
    });
  },
};
