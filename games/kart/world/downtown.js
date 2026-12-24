// The lower end of the Hadar ring, built by hand after free photographs on Wikimedia Commons (none is shipped): Shivat Zion street and what is left of Wadi Salib, HaMeginim boulevard, the squares with their palms,
// HaTsiyonut, Khoury street in Wadi Nisnas with its church and its painted walls, the tower of blue glass over it. Same workshop as haifa.js.
import { MB } from "../engine/gl.js";
import { ears, face, level } from "./land.js";
import { arch, front, gate } from "./hadarsights.js";
import { easel, flood } from "./haifa.js";
import { person, stick } from "./people.js";
const UP = [0, 1, 0];
const LIT = [2.5, 1.9, 1.05];
const DARK = [0.055, 0.06, 0.075];
const LIME = [0.86, 0.79, 0.66];
const SHUTTER = [[0.1, 0.42, 0.44], [0.13, 0.33, 0.5], [0.36, 0.2, 0.11], [0.2, 0.36, 0.22], [0.42, 0.5, 0.5]]; // prettier-ignore
const CLOTH = [[0.92, 0.92, 0.9], [0.8, 0.1, 0.1], [0.12, 0.3, 0.62], [0.95, 0.72, 0.15], [0.2, 0.5, 0.35], [0.85, 0.45, 0.55], [0.3, 0.32, 0.36], [0.95, 0.5, 0.12]]; // prettier-ignore
const FLOWER = [
  [0.85, 0.1, 0.2],
  [0.95, 0.4, 0.6],
  [0.95, 0.75, 0.15],
  [0.7, 0.25, 0.7],
  [0.95, 0.94, 0.9],
];

/** A window or door with a round top: dark (or lit) behind a pale frame; shut = colour of its open shutters. */
export function archWindow(mb, F, u, t, y, half, high, { frame = LIME, shut, lit, iron } = {}) {
  const n = F.n(0, 1);
  const draw = (h, spring, rise, o, col) => {
    const L = arch(h, spring, rise, false, 6);
    for (let i = 1; i + 1 < L.length; i++) mb.tri(F.Q(u + L[0][0], t + o, y + L[0][1]), F.Q(u + L[i + 1][0], t + o, y + L[i + 1][1]), F.Q(u + L[i][0], t + o, y + L[i][1]), col, null, n); // prettier-ignore
  };
  const spring = high - half;
  draw(half + 0.16, spring, half + 0.16, 0.03, frame);
  draw(half, spring, half, 0.06, lit ? LIT : DARK);
  const E = easel(mb, F);
  E.rect(u, t + 0.08, y, 0.035, high - 0.1, frame);
  E.rect(u, t + 0.08, y + spring - 0.04, half, 0.07, frame);
  E.slab(u, t, y - 0.16, half + 0.24, 0.14, 0.16, frame);
  if (iron) for (let k = -2; k <= 2; k++) E.rect(u + (k * half) / 2.6, t + 0.1, y, 0.02, spring, [0.1, 0.1, 0.11]);
  if (shut)
    for (const e of [-1, 1]) E.rect(u + e * (half * 1.5 + 0.16), t + 0.07, y, half * 0.48, spring + half * 0.3, shut);
}

/** A sheet of washing between two places in the air. */
function washing(mb, a, b, seed, rnd, n = 7) {
  stick(mb, a, b, 0.012, [0.85, 0.85, 0.82], 3);
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const [x, z] = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
  for (let k = 0; k < n; k++) {
    const u = (l * (k + 0.6)) / (n + 0.4);
    const w = 0.24 + rnd(seed + k, 301) * 0.3;
    const h = 0.55 + rnd(seed + k, 302) * 0.75;
    const y = a[1] + ((b[1] - a[1]) * u) / l;
    const P = (d, v) => [a[0] + x * (u + d), y - v, a[2] + z * (u + d)];
    const col = CLOTH[Math.floor(rnd(seed + k, 303) * CLOTH.length)];
    for (const e of [-1, 1]) mb.quad(P(-w, 0), P(w, 0), P(w * 0.9, h), P(-w * 0.9, h), col, null, [z * e, 0.1, -x * e]);
  }
}
/** A cross on a roof. */
const cross = (mb, F, u, t, y, s, col) => {
  const E = easel(mb, F);
  for (const back of [0, 1]) {
    const G = back ? { ...F, n: (a, b, c) => F.n(a, -b, c) } : F;
    const e = back ? easel(mb, G) : E;
    e.rect(u, t, y, s * 0.07, s, col);
    e.rect(u, t, y + s * 0.6, s * 0.3, s * 0.14, col);
  }
};
/** A square turret: four walls of stone, an open arch in each of its upper half, a cap. */
function turret(
  m,
  c,
  x,
  z,
  a,
  half,
  foot,
  high,
  { skin = "ashlar", tint = [1, 0.95, 0.85], cap = "stone", spire = 0, pointed = false, bell = true, open = 2.6 } = {},
) {
  // prettier-ignore
  const solid = tint.map((v, i) => v * [0.72, 0.64, 0.5][i]);
  for (let k = 0; k < 4; k++) {
    const g = a + (k * Math.PI) / 2;
    const F = front([x + Math.sin(g) * half, z + Math.cos(g) * half], [x + Math.sin(g) * 40, z + Math.cos(g) * 40]);
    level(m.built, x, z, (mb) => face(mb, F.Q(-half, 0, foot), F.Q(half, 0, foot), F.Q(half, 0, high), F.Q(-half, 0, high), F.n(0, 1), skin, tint)); // prettier-ignore
    level(m.solid, x, z, (mb) => {
      gate(mb, F, 0, 0.05, high - open - half * 0.9, half * 0.5, open * 0.7, half * 0.6, c.T.def.night ? LIT : DARK, solid.map((v) => v * 1.15), pointed, 0.18); // prettier-ignore
      const E = easel(mb, F);
      E.slab(0, 0, high - open - half * 0.9 - 0.5, half + 0.12, 0.28, 0.14, solid);
      E.slab(
        0,
        0,
        high - 0.1,
        half + 0.2,
        0.35,
        0.22,
        solid.map((v) => v * 1.1),
      );
      if (bell && !k) mb.sphere(...F.Q(0, 0.1, high - open), 0.24, 0.3, 0.24, [0.5, 0.36, 0.12], 8, 6);
      const T = [x, high + 0.25 + (spire || half * 1.1), z];
      const roof = cap === "tile" ? [0.6, 0.24, 0.13] : solid;
      mb.tri(F.Q(-half - 0.1, 0.1, high + 0.25), F.Q(half + 0.1, 0.1, high + 0.25), T, roof, null, F.n(0, 1, 0.4));
    });
  }
}
/** A roof of red tiles with two slopes over a house that is 2w wide (along its front) and 2d deep. */
function tiles(mb, F, w, d, y, rise, across = false, col = [0.62, 0.25, 0.13]) {
  const o = 0.35;
  if (across) {
    // the gable looks to the front
    for (const e of [-1, 1]) mb.quad(F.Q(e * (w + o), d + o, y - 0.15), F.Q(e * (w + o), -d - o, y - 0.15), F.Q(0, -d - o, y + rise), F.Q(0, d + o, y + rise), col, null, F.n(e * rise, 0, w)); // prettier-ignore
    return;
  }
  for (const e of [-1, 1]) mb.quad(F.Q(-w - o, e * (d + o), y - 0.15), F.Q(w + o, e * (d + o), y - 0.15), F.Q(w + o, 0, y + rise), F.Q(-w - o, 0, y + rise), col, null, F.n(0, e * rise, d)); // prettier-ignore
}

/** What is painted on the fronts of old houses (land.old): arched windows with coloured shutters, now and then three together over a balcony with washing. */
export function oldFront(c, mb, w, { first, floors, FLOOR, seed, ruin, base, shop }) {
  const { rnd, T } = c;
  const F = front([(w.A[0] + w.B[0]) / 2, (w.A[1] + w.B[1]) / 2], [(w.A[0] + w.B[0]) / 2 + w.n[0] * 30, (w.A[1] + w.B[1]) / 2 + w.n[2] * 30]); // prettier-ignore
  const n = Math.max(1, Math.round(w.l / 3.5));
  const step = w.l / n;
  const shut = SHUTTER[Math.floor(rnd(seed, 311) * SHUTTER.length)];
  const mid = n > 2 ? Math.floor(rnd(seed, 312) * (n - 2)) + 1 : -1;
  for (let k = shop ? 1 : 0; k < floors; k++)
    for (let i = 0; i < n; i++) {
      const u = -w.l / 2 + step * (i + 0.5);
      const y = k ? first + (k - 1) * FLOOR + 0.85 : base + 0.2;
      const lit = T.def.night && rnd(seed + i * 3 + k, 313) < 0.45;
      if (!k) {
        // on the ground: a door of iron, an arch that leads into a shop, or a window with bars
        const r = rnd(seed + i, 314);
        if (r < 0.34 && step > 2.6) archWindow(mb, F, u, 0, y - 0.1, 0.95, 2.7, { lit });
        else if (r < 0.6) {
          const E = easel(mb, F);
          E.rect(u, 0.05, y - 0.1, 0.62, 2.35, LIME);
          E.rect(u, 0.08, y - 0.1, 0.52, 2.25, SHUTTER[Math.floor(rnd(seed + i, 315) * SHUTTER.length)]);
          for (const e of [-0.25, 0.25]) E.rect(u + e, 0.1, y + 0.2, 0.16, 1.7, [0.08, 0.09, 0.1]);
        } else if (r < 0.9) archWindow(mb, F, u, 0, y + 0.95, 0.45, 1.5, { lit, iron: true });
        continue;
      }
      if (ruin) archWindow(mb, F, u, 0, y, 0.5, 1.9);
      else if (i === mid && w.street) {
        for (const e of [-1, 0, 1]) archWindow(mb, F, u + e * 1.02, 0, e ? y : y - 0.7, 0.42, e ? 1.75 : 2.45, { lit });
        // the balcony: a slab on brackets, a rail that swings out, washing, pots
        const E = easel(mb, F);
        E.slab(u, 0, y - 0.95, 1.75, 0.18, 1.1, LIME);
        for (let j = 0; j <= 14; j++) E.rect(u - 1.7 + (j * 3.4) / 14, 1.12, y - 0.77, 0.018, 0.95, [0.09, 0.09, 0.1]);
        E.rect(u, 1.12, y + 0.16, 1.72, 0.05, [0.09, 0.09, 0.1]);
        if (rnd(seed + k, 316) < 0.7) washing(mb, F.Q(u - 1.6, 1.3, y + 0.35), F.Q(u + 1.6, 1.3, y + 0.35), seed + k, rnd, 5);
        else for (const e of [-1.2, 0, 1.2]) { mb.box(...F.Q(u + e, 1.2, y - 0.1), 0.4, 0.22, 0.2, [0.62, 0.3, 0.18]); mb.sphere(...F.Q(u + e, 1.22, y + 0.12), 0.3, 0.2, 0.18, FLOWER[Math.floor(rnd(seed + e * 5, 317) * 5)], 6, 4); } // prettier-ignore
      } else archWindow(mb, F, u, 0, y, 0.46, 1.75, { lit, shut: step > 2.7 && rnd(seed, 318) < 0.75 ? shut : null });
    }
}
/** A roof of red tiles over an old house: it rises from every side to a ridge in the middle. */
export function oldRoof(mb, L, y, cx, cz) {
  const far = Math.max(...L.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  const a = L.reduce((p, q) => (Math.hypot(q[0] - cx, q[1] - cz) > Math.hypot(p[0] - cx, p[1] - cz) ? q : p));
  const [dx, dz] = [(a[0] - cx) / far, (a[1] - cz) / far];
  const rise = Math.min(2.4, far * 0.24);
  L.forEach((p, i) => {
    const q = L[(i + 1) % L.length];
    const top = (o) => { const t = ((o[0] - cx) * dx + (o[1] - cz) * dz) * 0.32; return [cx + dx * t, y + rise, cz + dz * t]; }; // prettier-ignore
    const n = [q[1] - p[1], Math.hypot(q[0] - p[0], q[1] - p[1]) * 1.1, p[0] - q[0]];
    const l = Math.hypot(...n) || 1;
    const out = (o) => [cx + (o[0] - cx) * 1.05, y - 0.1, cz + (o[1] - cz) * 1.05];
    mb.quad(
      out(p),
      out(q),
      top(q),
      top(p),
      [0.6, 0.25, 0.14],
      null,
      n.map((v) => v / l),
    );
  });
}

export const DOWNTOWN = {
  /** The tower of the prophets: mirrors from the pavement to the top, in steps, as its architect drew it; what lies opposite looks back out of it. base = the outline of its lower floors. */
  mirrors(c, { at, face: f, base }) {
    const { R, rnd } = c;
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const zero = R.groundAt(...at);
    const mesh = new MB();
    const lamps = [];
    const PANE = 3;
    /** One wall of panes from A to B: each hangs a hair askew, so that each shows another piece of the sky. */
    const wall = (A, B, y0, y1) => {
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (l < 0.3) return;
      const [k, rows] = [Math.max(1, Math.round(l / PANE)), Math.max(1, Math.round((y1 - y0) / PANE))];
      const N = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
      const T = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < k; i++) {
          const Q = (a, b) => [
            A[0] + (T[0] * l * (i + a)) / k,
            y0 + ((y1 - y0) * (j + b)) / rows,
            A[1] + (T[1] * l * (i + a)) / k,
          ];
          const r = i * 7.3 + j * 3.1 + A[0] + y0;
          const [p, q] = [(rnd(r, 361) - 0.5) * 0.075, (rnd(r, 362) - 0.5) * 0.06];
          const y = y0 + ((y1 - y0) * j) / rows;
          // the lower floors show the houses across the street, the higher ones only sky
          const town = y < 26 && Math.sin(i * 0.55 + A[0] * 0.2) > -0.35 + y / 40;
          const dark = town && (i + j) % 2 === 0 && rnd(r, 363) < 0.7;
          const col = dark ? [0.1, 0.1, 0.1] : town ? [0.5, 0.43, 0.32] : [0.1, 0.24, 0.4];
          const w = Math.max(1, Math.round((l / k) * 0.7));
          const O = (a, b) => {
            const v = Q(a, b);
            return [v[0] - at[0], v[1], v[2] - at[1]];
          };
          const V = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => ({ p: O(a, b), n: [N[0] + T[0] * p, q, N[2] + T[1] * p], c: col, u: [a * w, b * 2] })); // prettier-ignore
          mesh.v.push(V[0], V[1], V[2], V[0], V[2], V[3]); // prettier-ignore
          if (night && rnd(r, 364) < 0.2) lamps.push([Q(0.08, 0.1), Q(0.92, 0.1), Q(0.92, 0.9), Q(0.08, 0.9), N]);
        }
    };
    const roof = (L, y, col = [0.5, 0.5, 0.49]) => {
      const mid = [0, 1].map((i) => L.reduce((s, p) => s + p[i], 0) / L.length);
      level(m.solid, ...at, (mb) => L.forEach((p, i) => { const q = L[(i + 1) % L.length]; mb.tri([p[0], y, p[1]], [q[0], y, q[1]], [mid[0], y, mid[1]], col, null, UP); })); // prettier-ignore
    };
    const mass = (u0, u1, t0, t1, y1, y0 = 0) => {
      const L = [[u0, t0], [u1, t0], [u1, t1], [u0, t1]].map(([u, t]) => F.P(u, t)); // prettier-ignore
      L.forEach((p, i) => wall(p, L[(i + 1) % 4], y0, y1));
      roof(L, y1);
    };
    // the tower: it climbs in steps from its low end to the top, and steps are cut out of its corners
    mass(-29, -23, -14, 14, 24);
    mass(-23, -16, -14, 14, 33);
    mass(-16, -8, -14, 14, 42);
    mass(-8, 3, -14, 9, 51);
    mass(-8, 1, 9, 14, 36);
    mass(3, 24, -14, 7, 60);
    mass(3, 13, 7, 14, 45);
    mass(13, 29, 7, 14, 54);
    mass(24, 29, -14, 7, 48);
    mass(8, 17, -12, 1, 66, 60);
    // the lower floors, of the same glass, with teeth towards the street
    const turn = base.reduce((s, p, i) => { const q = base[(i + 1) % base.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); // prettier-ignore
    const L = turn > 0 ? base : [...base].reverse();
    const low = Math.min(...L.map((p) => R.groundAt(...p))) - zero - 0.5;
    L.forEach((p, i) => wall(p, L[(i + 1) % L.length], low, 11.5));
    const T3 = ears(L);
    for (let i = 0; i < T3.length; i += 3) level(m.solid, ...at, (mb) => { const [a, b, d] = [L[T3[i]], L[T3[i + 1]], L[T3[i + 2]]]; mb.tri([a[0], 11.5, a[1]], [b[0], 11.5, b[1]], [d[0], 11.5, d[1]], [0.45, 0.45, 0.44], null, UP); }); // prettier-ignore
    mass(-20, 22, 14, 21, 17.5, 11.5);
    if (lamps.length) level(m.solid, ...at, (mb) => lamps.forEach(([a, b, d, e, n]) => { const o = (p) => [p[0] + n[0] * 0.05, p[1], p[2] + n[2] * 0.05]; mb.quad(o(a), o(b), o(d), o(e), [1.7, 1.35, 0.8], null, n); })); // prettier-ignore
    // bars between the panes
    const S = document.createElement("canvas");
    S.width = S.height = 64;
    const g = S.getContext("2d");
    g.fillStyle = "#0b1016";
    g.fillRect(0, 0, 64, 5);
    g.fillRect(0, 0, 5, 64);
    const [up, tex] = [R.upload(mesh), R.texture(S, true, true)];
    c.movers.push({ draw: () => R.draw(up, { x: at[0], z: at[1], y: zero, paint: tex, gloss: 1, dirt: -1, loose: true, both: true }), free: () => { R.free(up); } }); // prettier-ignore
    // before the entrance: a stack of tilted cubes of blue steel; on the glass: a red board, the name
    const [X, Z] = base.at(-1).map((v, i) => v + (base.at(-1)[i] - at[i]) * 0.12);
    level(m.solid, X, Z, (mb) => {
      for (let k = 0; k < 4; k++) {
        const [a, b, s, y] = [k * 0.7 + 0.3, 0.35 + (k % 2) * 0.4, 1, 1.1 + k * 1.75];
        const C = [];
        for (const x of [-1, 1]) for (const v of [-1, 1]) for (const z of [-1, 1]) {
          const [x1, y1] = [x * Math.cos(b) - v * Math.sin(b), x * Math.sin(b) + v * Math.cos(b)];
          C.push([X + (x1 * Math.cos(a) + z * Math.sin(a)) * s * 0.85 + (k % 2) * 0.5, y + y1 * s * 0.85, Z + (-x1 * Math.sin(a) + z * Math.cos(a)) * s * 0.85]);
        } // prettier-ignore
        for (let i = 0; i < 8; i++)
          for (const bit of [1, 2, 4]) if (!(i & bit)) stick(mb, C[i], C[i | bit], 0.09, [0.12, 0.5, 0.62], 5);
      }
    });
    c.shade(m.dark, ...at, 34, 30, 24);
    for (let u = -29; u <= 29; u += 4) for (let t = -14; t <= 40; t += 4) if (c.inside(...F.P(u, t), [0, ...L.flat()]) || t < 15) c.mark(...F.P(u, t), 2.6); // prettier-ignore
  },

  /** St. Elijah, the cathedral of the Melkites: a gable of white stone with a high cross between two small bell towers, and its gate in a wall by the street. */
  elias(c, { at, face: f, half = 8.2, wall = 11 }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const WHITE = [1.16, 1.08, 0.94];
    level(m.built, ...at, (mb) => {
      const [y0, y1, y2] = [-1.5, 8.6, 12.2];
      face(
        mb,
        F.Q(-half, 0.3, y0),
        F.Q(half, 0.3, y0),
        F.Q(half, 0.3, y1),
        F.Q(-half, 0.3, y1),
        F.n(0, 1),
        "ashlar",
        WHITE,
      );
      face(
        mb,
        F.Q(-half, 0.3, y1),
        F.Q(half, 0.3, y1),
        F.Q(0.01, 0.3, y2),
        F.Q(-0.01, 0.3, y2),
        F.n(0, 1),
        "ashlar",
        WHITE,
      );
      // the wall by the street, open in the middle
      for (const [a, b, h] of [
        [-half - 7, -2.1, 2],
        [2.1, half + 7, 2],
        [-3.3, -2.1, 4.3],
        [2.1, 3.3, 4.3],
      ]) {
        const t = wall + (h > 3 ? 0.3 : 0);
        face(mb, F.Q(a, t, -1), F.Q(b, t, -1), F.Q(b, t, h), F.Q(a, t, h), F.n(0, 1), "ashlar", WHITE);
        face(mb, F.Q(a, t, h), F.Q(b, t, h), F.Q(b, t - 0.5, h), F.Q(a, t - 0.5, h), UP, "concrete", [0.9, 0.86, 0.78]);
      }
    });
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      for (const u of [-1.5, 0, 1.5]) archWindow(mb, F, u, 0.35, 7.6, 0.5, 1.9, { lit: night });
      for (const u of [-5, 5]) archWindow(mb, F, u, 0.35, 2.4, 0.7, 3, { lit: night });
      archWindow(mb, F, 0, 0.35, 0.1, 1.2, 3.6, { lit: night });
      for (const e of [-1, 1]) mb.quad(F.Q(e * (half + 0.3), 0.55, 8.45), F.Q(0, 0.55, 12.15), F.Q(0, 0.55, 12.5), F.Q(e * (half + 0.3), 0.55, 8.8), [0.92, 0.88, 0.8], null, F.n(0, 1)); // prettier-ignore
      E.slab(0, wall + 0.3, 4.1, 3.6, 0.75, 0.25, [0.93, 0.9, 0.83]);
      for (let k = 0; k < 13; k++) E.rect(-1.9 + k * 0.32, wall - 0.1, 0, 0.025, 2.9, [0.08, 0.08, 0.09]);
      E.rect(0, wall - 0.1, 2.85, 2.05, 0.07, [0.08, 0.08, 0.09]);
      cross(mb, F, 0, 0.3, 12.3, 4.4, [0.28, 0.12, 0.1]);
    });
    for (const e of [-1, 1]) turret(m, c, ...F.P(e * (half - 0.6), -0.9), F.a, 1.25, 7, 14.2, { tint: WHITE, open: 2 });
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(-half - 4.6, wall + 0.1, 0.45), F.Q(-3.9, wall + 0.1, 0.45), F.Q(-3.9, wall + 0.1, 1.75), F.Q(-half - 4.6, wall + 0.1, 1.75), F.n(0, 1), "קתדרלת אליהו הנביא", { bg: "#e9dfc6", fg: "#3a2c18", weight: 900 })); // prettier-ignore
    for (const e of [-1, 1]) flood(c, F, e * 5, 6, 1, 20, [2.6, 2.2, 1.5]);
    for (let u = -half - 7; u <= half + 7; u += 3) for (let t = 0; t <= wall + 2; t += 3) c.mark(...F.P(u, t), 2.2);
  },

  /** St. John's in Khoury street: a tower with a pointed spire beside a flat one, windows with pointed tops, and along the street a wall that children have covered with mosaic. */
  john(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const GREY = [1.02, 0.92, 0.76];
    turret(m, c, ...F.P(0, 0), F.a, 2.6, -1, 21, {
      skin: "coop",
      tint: GREY,
      spire: 8.5,
      pointed: true,
      open: 4.2,
      bell: false,
    });
    // the flat tower before it
    for (let k = 0; k < 4; k++) {
      const [x, z] = F.P(-6.6, 1.5);
      const g = F.a + (k * Math.PI) / 2;
      const O = front([x + Math.sin(g) * 3.4, z + Math.cos(g) * 3.4], [x + Math.sin(g) * 40, z + Math.cos(g) * 40]);
      level(m.built, x, z, (mb) => face(mb, O.Q(-3.4, 0, -1), O.Q(3.4, 0, -1), O.Q(3.4, 0, 15), O.Q(-3.4, 0, 15), O.n(0, 1), "coop", GREY)); // prettier-ignore
      level(m.solid, x, z, (mb) => {
        const E = easel(mb, O, night);
        for (const u of [-1.4, 1.4]) for (const y of [1.6, 6, 10.4]) gate(mb, O, u, 0.05, y, 0.55, 1.9, 0.9, night ? LIT : DARK, [0.8, 0.72, 0.58], true, 0.16); // prettier-ignore
        E.slab(0, 0, 14.9, 3.55, 0.4, 0.25, [0.78, 0.7, 0.56]);
        if (!k) mb.quad(O.Q(-3.4, 0, 15), O.Q(3.4, 0, 15), O.Q(3.4, -6.8, 15), O.Q(-3.4, -6.8, 15), [0.6, 0.56, 0.5], null, UP); // prettier-ignore
      });
    }
    level(m.solid, ...at, (mb) => cross(mb, F, 0, 0, 29.6, 2, [0.12, 0.12, 0.13]));
    flood(c, F, 3, 7, 1, 26, [2.6, 2, 1.2]);
    c.mark(...at, 6);
    c.mark(...F.P(-6.6, 1.5), 6);
  },

  /** A wall along the pavement with mosaic in all colours. */
  mosaic(c, { from, to, side, off = 0.2, high = 2.1 }) {
    const { T } = c;
    for (let s = from; s < to; s += 3) {
      const [p, q] = [T.at(s), T.at(Math.min(to, s + 3))];
      const lim = (o) => o.wall[side > 0 ? 1 : 0] + off;
      const at = (o, d, y) => [o.x + o.rx * side * (lim(o) + d), y, o.z + o.rz * side * (lim(o) + d)];
      const n = [-p.rx * side, 0, -p.rz * side];
      const m = c.piece(p);
      face(m.built, at(p, 0, -0.6), at(q, 0, -0.6), at(q, 0, high), at(p, 0, high), n, "ashlar", [1, 0.93, 0.8]);
      face(
        m.built,
        at(p, 0, high),
        at(q, 0, high),
        at(q, 0.4, high),
        at(p, 0.4, high),
        UP,
        "concrete",
        [0.85, 0.8, 0.7],
      );
      const [x, , z] = at(p, 0, 0);
      level(m.solid, x, z, (mb) => {
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++) {
            const r = c.rnd(Math.round(s) * 3 + i, 320 + j);
            const wave = Math.sin((s + i * 0.5) * 0.9) * 0.35 + 1.1 + j * 0.28;
            const col = [[0.08, 0.45, 0.5], [0.9, 0.9, 0.86], [0.75, 0.15, 0.2], [0.95, 0.7, 0.12], [0.12, 0.25, 0.55], [0.3, 0.55, 0.25], [0.55, 0.2, 0.45]][Math.floor(r * 7)]; // prettier-ignore
            const X = (u, y) => { const g = Math.min(1, u / len); return [x + p.tx * u - p.rx * side * 0.05, y + (c.R.groundAt(x + p.tx * u, z + p.tz * u) - c.R.groundAt(x, z)) * (g >= 0 ? 1 : 0), z + p.tz * u - p.rz * side * 0.05]; }; // prettier-ignore
            const [a, b] = [i * 0.5 + 0.03, i * 0.5 + 0.47];
            mb.quad(X(a, wave - 0.75), X(b, wave - 0.7), X(b, wave - 0.46), X(a, wave - 0.5), col, null, n);
          }
      });
    }
  },

  /** St. Louis, the cathedral of the Maronites: a block of brown stone with one great arch, a white dome on a drum, a bell tower. */
  louis(c, { at, face: f, w = 7, d = 9.6, high = 15 }) {
    const F = front(at, f);
    const m = c.home(...at);
    const BROWN = [0.86, 0.72, 0.53];
    for (const [k, half, deep] of [
      [0, w, d],
      [1, d, w],
      [2, w, d],
      [3, d, w],
    ]) {
      const g = F.a + (k * Math.PI) / 2;
      const O = front([at[0] + Math.sin(g) * deep, at[1] + Math.cos(g) * deep], [at[0] + Math.sin(g) * 60, at[1] + Math.cos(g) * 60]); // prettier-ignore
      level(m.built, ...at, (mb) => face(mb, O.Q(-half, 0, -2), O.Q(half, 0, -2), O.Q(half, 0, high), O.Q(-half, 0, high), O.n(0, 1), "coop", BROWN)); // prettier-ignore
      level(m.solid, ...at, (mb) => {
        const E = easel(mb, O);
        gate(mb, O, 0, 0.04, 0, half * 0.55, high * 0.5, half * 0.5, [0.4, 0.31, 0.21], [0.62, 0.5, 0.35], false, 0.3);
        archWindow(mb, O, 0, 0.1, 7.4, 1.5, 3, { lit: c.T.def.night });
        archWindow(mb, O, 0, 0.1, 0.2, 0.9, 3.4);
        for (const u of [-half * 0.8, half * 0.8]) archWindow(mb, O, u, 0.02, 8.4, 0.5, 1.6);
        E.slab(0, 0, high - 0.1, half + 0.15, 0.45, 0.25, [0.66, 0.54, 0.38]);
      });
    }
    level(m.solid, ...at, (mb) => {
      const [x, z] = at;
      mb.quad(F.Q(-w, -d, high), F.Q(w, -d, high), F.Q(w, d, high), F.Q(-w, d, high), [0.6, 0.52, 0.42], null, UP);
      mb.cyl(x, high + 1.3, z, 4.6, 2.6, [0.86, 0.84, 0.8], "y", 4.6, 18);
      mb.sphere(x, high + 2.6, z, 4.6, 3.9, 4.6, [0.93, 0.93, 0.92], 18, 10);
      mb.cyl(x, high + 6.9, z, 0.6, 1.1, [0.9, 0.9, 0.88], "y", 0.6, 8);
      cross(mb, F, 0, 0, high + 7.4, 1.8, [0.15, 0.13, 0.1]);
    });
    turret(m, c, ...F.P(-w + 0.6, d - 0.4), F.a, 1.9, -1, 22, { tint: BROWN, open: 3 });
    c.shade(m.dark, ...at, 14, 11, 8);
    c.mark(...at, 12);
  },

  /** St. Luke's: a small church of grey stone under red tiles, its gable to the street. */
  luke(c, { at, face: f, w = 4.6, d = 13 }) {
    const F = front(at, f);
    const m = c.home(...at);
    const S = [0.9, 0.84, 0.72];
    level(m.built, ...at, (mb) => {
      for (const e of [-1, 1]) face(mb, F.Q(e * w, e * d, -1.5), F.Q(e * w, -e * d, -1.5), F.Q(e * w, -e * d, 5.4), F.Q(e * w, e * d, 5.4), F.n(e, 0), "ashlar", S); // prettier-ignore
      for (const e of [-1, 1]) {
        face(
          mb,
          F.Q(-e * w, e * d, -1.5),
          F.Q(e * w, e * d, -1.5),
          F.Q(e * w, e * d, 5.4),
          F.Q(-e * w, e * d, 5.4),
          F.n(0, e),
          "ashlar",
          S,
        );
        face(
          mb,
          F.Q(-e * w, e * d, 5.4),
          F.Q(e * w, e * d, 5.4),
          F.Q(e * 0.01, e * d, 10.4),
          F.Q(-e * 0.01, e * d, 10.4),
          F.n(0, e),
          "ashlar",
          S,
        );
      }
    });
    level(m.solid, ...at, (mb) => {
      tiles(mb, F, w, d, 5.4, 5.1, true, [0.78, 0.36, 0.17]);
      const O = front(F.P(0, d), f);
      for (const u of [-1.3, 0, 1.3])
        gate(mb, O, u, 0.05, 3.2, 0.42, u ? 2 : 2.9, 0.6, DARK, [0.82, 0.76, 0.64], true, 0.18);
      cross(mb, O, 0, 0, 10.6, 1.7, [0.75, 0.7, 0.6]);
      for (const e of [-1, 1]) for (let i = 0; i < 5; i++) {
        const G = front(F.P(e * w, -d + 3 + i * 5), F.P(e * 40, -d + 3 + i * 5));
        gate(mb, G, 0, 0.05, 1.6, 0.4, 1.6, 0.6, DARK, [0.82, 0.76, 0.64], true, 0.18);
        easel(mb, G).slab(2.5, 0, -1, 0.35, 5.6, 0.7, [0.62, 0.55, 0.43]);
      } // prettier-ignore
    });
    c.shade(m.dark, ...at, 6, 14, 5);
    for (let t = -d; t <= d; t += 5) c.mark(...F.P(0, t), 5);
  },

  /** The round house of the thirties (Salim Bey Salam): bands of plaster and of windows that run round its corner without a break, a high fin over the stair. poly = its outline. */
  ribbon(c, { at, poly, floors = 6, round = 5, fin }) {
    const m = c.home(...at);
    const { T, R, rnd } = c;
    const zero = R.groundAt(...at);
    // the corners are cut round
    const n = poly.length;
    let turn = 0;
    poly.forEach((p, i) => { const q = poly[(i + 1) % n]; turn += p[0] * q[1] - q[0] * p[1]; }); // prettier-ignore
    const L = [];
    poly.forEach((b, i) => {
      const [a, d] = [poly[(i + n - 1) % n], poly[(i + 1) % n]];
      const cut = (o) => { const l = Math.hypot(o[0] - b[0], o[1] - b[1]); const k = Math.min(round, l * 0.45) / l; return [b[0] + (o[0] - b[0]) * k, b[1] + (o[1] - b[1]) * k]; }; // prettier-ignore
      const [p, q] = [cut(a), cut(d)];
      for (let k = 0; k <= 6; k++) { const u = k / 6; L.push([0, 1].map((j) => p[j] * (1 - u) ** 2 + 2 * b[j] * u * (1 - u) + q[j] * u * u)); } // prettier-ignore
    });
    const e = turn > 0 ? 1 : -1;
    level(m.solid, ...at, (mb) => {
      const low = Math.min(...L.map((p) => R.groundAt(...p) - zero));
      const FLOOR = 3.3;
      const first = 4.2;
      const top = first + (floors - 1) * FLOOR;
      const CREAM = [0.88, 0.84, 0.74];
      L.forEach((p, i) => {
        const q = L[(i + 1) % L.length];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l < 0.05) return;
        const N = [((q[1] - p[1]) / l) * e, 0, (-(q[0] - p[0]) / l) * e];
        const Q = (o, y, d) => [o[0] + N[0] * d, y, o[1] + N[2] * d];
        const strip = (y0, y1, d, col, a = 0, b = 1) => { const [A, B] = [a, b].map((u) => [0, 1].map((j) => p[j] + (q[j] - p[j]) * u)); mb.quad(Q(A, y0, d), Q(B, y0, d), Q(B, y1, d), Q(A, y1, d), col, null, N); }; // prettier-ignore
        const lit = (k) => T.def.night && rnd(i + k * 11, 331) < 0.4;
        strip(low - 0.4, first - 0.6, 0, [0.6, 0.55, 0.46]);
        // shops: a window between pillars, shutters here and there
        for (let j = 0; j * 3.1 < l - 0.6; j++) strip(0.35, 3.1, 0.04, [[0.1, 0.13, 0.16], [0.42, 0.44, 0.46], [0.09, 0.12, 0.14], [0.13, 0.3, 0.24]][Math.floor(rnd(i + j * 5, 332) * 4)], (j * 3.1 + 0.3) / l, Math.min(1, (j * 3.1 + 2.7) / l)); // prettier-ignore
        strip(first - 0.9, first, 0.7, CREAM);
        mb.quad(Q(p, first - 0.9, 0), Q(q, first - 0.9, 0), Q(q, first - 0.9, 0.7), Q(p, first - 0.9, 0.7), [0.4, 0.37, 0.32], null, [0, -1, 0]); // prettier-ignore
        for (let k = 1; k < floors; k++) {
          const y = first + (k - 1) * FLOOR;
          strip(y, y + 1.15, 0.45, CREAM);
          mb.quad(Q(p, y + 1.15, 0), Q(q, y + 1.15, 0), Q(q, y + 1.15, 0.45), Q(p, y + 1.15, 0.45), CREAM, null, UP);
          strip(y + 1.15, y + 2.75, 0, lit(k) ? LIT : [0.1, 0.13, 0.16]);
          for (let j = 0; j * 1.4 < l; j++) strip(y + 1.15, y + 2.75, 0.05, [0.72, 0.7, 0.64], (j * 1.4) / l, Math.min(1, (j * 1.4 + 0.1) / l)); // prettier-ignore
          strip(y + 2.75, y + FLOOR, 0.45, CREAM);
          mb.quad(Q(p, y + 2.75, 0), Q(q, y + 2.75, 0), Q(q, y + 2.75, 0.45), Q(p, y + 2.75, 0.45), [0.5, 0.47, 0.4], null, [0, -1, 0]); // prettier-ignore
        }
        strip(top, top + 1, 0.45, CREAM);
      });
      const [cx, cz] = [0, 1].map((j) => L.reduce((s, p) => s + p[j], 0) / L.length);
      L.forEach((p, i) => { const q = L[(i + 1) % L.length]; mb.tri([p[0], top + 0.2, p[1]], [q[0], top + 0.2, q[1]], [cx, top + 0.2, cz], [0.6, 0.58, 0.53], null, UP); }); // prettier-ignore
      const [fx, fz] = fin || [cx, cz];
      mb.box(fx, top + 2.6, fz, 3.2, 5.2, 3.2, CREAM, 3.2, 3.2);
    });
    c.shade(m.dark, ...at, 16, 13, 8);
    for (const p of L) c.mark(...p, 3);
    c.mark(...at, 8);
  },

  /** Beit Magdalani (Yavne 1): at the corner of its house a round turret of pale stone with portholes, and on it a white cap like a chess piece. */
  turret(c, { at, r = 2.3, high = 17 }) {
    const [x, z] = at;
    const m = c.home(x, z);
    const N = 14;
    const night = !!c.T.def.night;
    level(m.built, x, z, (mb) => {
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
        const P = (g, y) => [x + Math.sin(g) * r, y, z + Math.cos(g) * r];
        face(mb, P(a, -1), P(b, -1), P(b, high), P(a, high), [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)], "ashlar", [1.12, 1.04, 0.9]); // prettier-ignore
      }
    });
    level(m.solid, x, z, (mb) => {
      const WHITE = [0.94, 0.94, 0.92];
      const PALE = [0.82, 0.76, 0.64];
      for (const y of [4.2, 8, 11.8]) mb.cyl(x, y, z, r + 0.16, 0.3, PALE, "y", r + 0.16, N);
      for (let k = 0; k < 8; k++) {
        const g = (k / 8) * 6.2832;
        const F = front([x + Math.sin(g) * r, z + Math.cos(g) * r], [x + Math.sin(g) * 30, z + Math.cos(g) * 30]);
        archWindow(mb, F, 0, 0.02, 5.2, 0.42, 1.9, { lit: night && k % 2, frame: PALE });
        archWindow(mb, F, 0, 0.02, 9, 0.42, 1.9, { lit: night && k % 3, frame: PALE });
        for (const [q, col, o] of [[0.62, PALE, 0.05], [0.44, night ? LIT : DARK, 0.09]]) for (let i = 0; i < 10; i++) { const [a, b] = [(i / 10) * 6.2832, ((i + 1) / 10) * 6.2832]; mb.tri(F.Q(0, o, 14), F.Q(Math.cos(a) * q, o, 14 + Math.sin(a) * q), F.Q(Math.cos(b) * q, o, 14 + Math.sin(b) * q), col, null, F.n(0, 1)); } // prettier-ignore
      }
      mb.cyl(x, high + 0.2, z, r + 0.4, 0.45, PALE, "y", r + 0.4, N);
      mb.sphere(x, high + 0.5, z, r * 0.95, 1.9, r * 0.95, WHITE, 14, 8);
      mb.cyl(x, high + 2.7, z, 0.75, 1.1, WHITE, "y", 0.6, 10);
      mb.cyl(x, high + 3.4, z, 0.95, 0.25, WHITE, "y", 0.95, 10);
      mb.sphere(x, high + 3.9, z, 0.5, 0.5, 0.5, WHITE, 8, 6);
    });
    c.mark(x, z, 4);
  },

  /** Palms on the island of a roundabout, on a mound with a rim of stone. */
  palms(c, { at, r = 5, n = 5 }) {
    const [x, z] = at;
    const m = c.home(x, z);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.2832 + 0.4;
      const [X, Z] = [x + Math.sin(a) * r * 0.72, z + Math.cos(a) * r * 0.72];
      const S = c.KIND.palm * (1.15 + c.rnd(k, 340) * 0.35);
      c.tree(c.home(X, Z).leaf, "palm", X, Z, S, 1);
      c.shade(m.dark, X, Z, S * 0.2, S * 0.3, S * 0.16);
    }
    level(m.solid, x, z, (mb) => {
      for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.2832; mb.sphere(x + Math.sin(a) * r * 0.5, 0.55, z + Math.cos(a) * r * 0.5, 0.7, 0.45, 0.7, k % 3 ? [0.2, 0.4, 0.13] : FLOWER[k % 5], 6, 4); } // prettier-ignore
    });
  },

  /** A painting that covers the end of a house: she wears a mask, and behind her stands the moon on red. wall = the two ends of the wall, seen from the street from left to right. */
  mural(c, { wall: [[ax, az], [bx, bz]], y = 1.2, high = 8.5 }) {
    const l = Math.hypot(bx - ax, bz - az);
    const mid = [(ax + bx) / 2, (az + bz) / 2];
    const F = front(mid, [mid[0] - (bz - az), mid[1] + (bx - ax)]);
    const m = c.home(...mid);
    const w = Math.min(l / 2 - 0.4, high * 0.42);
    level(m.solid, ...mid, (mb) => {
      const n = F.n(0, 1);
      const Q = (u, v, o = 0.08) => F.Q(u * w, o, y + v * high);
      const poly = (P, col, o) => { for (let i = 1; i + 1 < P.length; i++) mb.tri(Q(...P[0], o), Q(...P[i], o), Q(...P[i + 1], o), col, null, n); }; // prettier-ignore
      const disc = (u, v, r, col, o, k = 1, N = 18) => poly(Array.from({ length: N }, (_, i) => [u + (Math.cos((i / N) * 6.2832) * r * high) / w * k, v + Math.sin((i / N) * 6.2832) * r]), col, o); // prettier-ignore
      poly(
        [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 1],
        ],
        [0.74, 0.2, 0.1],
        0.08,
      );
      disc(0.05, 0.66, 0.29, [0.93, 0.92, 0.88], 0.1);
      const SUIT = [0.36, 0.42, 0.46];
      poly(
        [
          [-0.5, 0],
          [-0.1, 0],
          [0.02, 0.36],
          [-0.36, 0.36],
        ],
        SUIT,
        0.12,
      ); // legs
      poly(
        [
          [0.12, 0],
          [0.5, 0],
          [0.42, 0.36],
          [0.0, 0.36],
        ],
        SUIT.map((v) => v * 0.9),
        0.13,
      );
      poly(
        [
          [-0.4, 0.34],
          [0.4, 0.34],
          [0.5, 0.62],
          [0.2, 0.7],
          [-0.2, 0.7],
          [-0.52, 0.62],
        ],
        SUIT.map((v) => v * 1.12),
        0.14,
      );
      poly(
        [
          [-0.52, 0.62],
          [-0.36, 0.6],
          [-0.62, 0.36],
          [-0.8, 0.4],
        ],
        SUIT,
        0.15,
      ); // arms on her hips
      poly(
        [
          [0.5, 0.62],
          [0.36, 0.6],
          [0.66, 0.34],
          [0.8, 0.4],
        ],
        SUIT,
        0.15,
      );
      poly(
        [
          [-0.42, 0.33],
          [0.42, 0.33],
          [0.42, 0.37],
          [-0.42, 0.37],
        ],
        [0.3, 0.12, 0.1],
        0.16,
      );
      disc(0, 0.52, 0.035, [0.75, 0.2, 0.12], 0.17);
      // her head, the mask, red hair blown to one side
      for (let k = 0; k < 9; k++) { const g = 0.15 + k * 0.35; poly([[Math.cos(g) * 0.24, 0.78 + Math.sin(g) * 0.08], [Math.cos(g + 0.4) * 0.24, 0.78 + Math.sin(g + 0.4) * 0.08], [Math.cos(g + 0.2) * 0.42 + 0.1, 0.79 + Math.sin(g + 0.2) * (0.13 + (k % 2) * 0.03)]], [0.62, 0.11, 0.05], 0.155); } // prettier-ignore
      disc(0, 0.77, 0.095, [0.86, 0.66, 0.53], 0.16);
      poly(
        [
          [-0.24, 0.79],
          [0.24, 0.79],
          [0.2, 0.875],
          [-0.2, 0.875],
        ],
        [0.66, 0.12, 0.05],
        0.17,
      );
      poly(
        [
          [-0.25, 0.745],
          [0.25, 0.745],
          [0.24, 0.8],
          [-0.24, 0.8],
        ],
        [0.1, 0.11, 0.13],
        0.18,
      );
      for (const e of [-1, 1]) poly([[e * 0.05, 0.762], [e * 0.16, 0.766], [e * 0.15, 0.786], [e * 0.06, 0.78]], [0.95, 0.95, 0.92], 0.19); // prettier-ignore
      poly(
        [
          [-0.07, 0.705],
          [0.07, 0.705],
          [0.05, 0.716],
          [-0.05, 0.716],
        ],
        [0.7, 0.2, 0.18],
        0.19,
      );
    });
  },

  /** Life in a lane: washing and cables from house to house, pots along the walls, chairs, a stall with fruit, cats. from, to = metres along the road. */
  lane(c, { from, to }) {
    const { T, R, rnd } = c;
    const FRUIT = [
      [0.93, 0.45, 0.04],
      [0.8, 0.08, 0.06],
      [0.28, 0.56, 0.1],
      [0.96, 0.8, 0.12],
      [0.45, 0.1, 0.32],
    ];
    const at = (p, d) => [p.x + p.rx * d, p.z + p.rz * d];
    for (let s = from + 14, i = 0; s < to - 10; s += 6.5, i++) {
      const p = T.at(s);
      const [x, z] = at(p, 0);
      const m = c.home(x, z);
      const Y = (d) => R.groundAt(...at(p, d)) - R.groundAt(x, z);
      const Q = (d, y, t = 0) => [x + p.rx * d + p.tx * t, y, z + p.rz * d + p.tz * t];
      const D = p.wall.map((v) => v + 1.3);
      const free = [-1, 1].every((e) => !c.taken(...at(p, e * D[0]), 1));
      level(m.fine, x, z, (mb) => {
        if (free) {
          const hang = i % 3 === 1;
          const [y0, y1] = [6.2 + rnd(i, 350) * 1.6, 6.2 + rnd(i, 351) * 1.6];
          if (hang) washing(mb, Q(-D[0], y0), Q(D[1], y1, 1.5), i * 9, rnd, 9);
          else for (let k = 0; k < 3; k++) stick(mb, Q(-D[0], y0 + k * 0.35 - 0.3, k), Q(D[1], y1 - k * 0.3, -k * 1.6), 0.022, [0.05, 0.05, 0.06], 3); // prettier-ignore
        }
        for (const e of [-1, 1]) {
          const d = e * (p.wall[e > 0 ? 1 : 0] + 0.45);
          if (c.taken(...at(p, d), 1.2)) continue;
          const y = Y(d) + 0.17;
          const r = rnd(i * 2 + (e > 0 ? 1 : 0), 352);
          if (r < 0.5)
            for (let k = 0; k < 4; k++) {
              const t = -1.4 + k * 0.8 + rnd(i * 4 + k, 354) * 0.35;
              const s2 = 0.42 + rnd(i * 4 + k, 353) * 0.42;
              mb.cyl(
                ...Q(d, y + 0.2 * s2, t),
                0.2 * s2,
                0.4 * s2,
                k % 2 ? [0.6, 0.28, 0.16] : [0.12, 0.35, 0.5],
                "y",
                0.25 * s2,
                8,
              );
              mb.sphere(
                ...Q(d, y + 0.6 * s2, t),
                0.34 * s2,
                (0.24 + (k % 3) * 0.12) * s2,
                0.34 * s2,
                [
                  [0.16, 0.32, 0.1],
                  [0.24, 0.36, 0.14],
                  [0.13, 0.26, 0.12],
                ][k % 3],
                6,
                4,
              );
              for (let j = 0; j < 3; j++) mb.sphere(...Q(d + Math.sin(j * 2.1) * 0.2, y + 0.82 * s2, t + Math.cos(j * 2.1) * 0.2), 0.1, 0.09, 0.1, FLOWER[(i + k) % 5], 5, 3); // prettier-ignore
            }
          else if (r < 0.64) {
            for (const t of [-0.5, 0.5]) { mb.box(...Q(d, y, t), 0.42, 0.45, 0.42, t > 0 ? [0.75, 0.1, 0.1] : [0.9, 0.9, 0.88], 0.42, 0.42); mb.box(...Q(d + e * 0.2, y + 0.45, t), 0.06, 0.5, 0.42, t > 0 ? [0.75, 0.1, 0.1] : [0.9, 0.9, 0.88], 0.06, 0.42); } // prettier-ignore
            const [X, , Z] = Q(d, 0, 0.5);
            person(mb, {
              x: X,
              z: Z,
              y,
              yaw: Math.atan2(-p.rx * e, -p.rz * e),
              pose: "sit",
              shirt: CLOTH[(i * 3) % 8],
              skin: i,
              hair: i + 2,
            });
          } else if (r < 0.8) {
            for (let k = 0; k < 9; k++) {
              const [u, t] = [(k / 3) | 0, (k % 3) - 1];
              mb.box(
                ...Q(d + e * u * 0.32 - e * 0.25, y + 0.25 + u * 0.28, t * 0.75),
                0.34,
                0.22,
                0.34,
                [0.55, 0.42, 0.25],
                0.34,
                0.34,
              );
              for (let j = 0; j < 3; j++) mb.sphere(...Q(d + e * u * 0.32 - e * 0.25, y + 0.5 + u * 0.28, t * 0.75 - 0.2 + j * 0.2), 0.13, 0.11, 0.13, FRUIT[(i + k) % 5], 6, 4); // prettier-ignore
            }
          } else {
            // a cat, asleep in the sun
            mb.sphere(...Q(d, y + 0.14, 0), 0.2, 0.15, 0.27, i % 2 ? [0.85, 0.5, 0.2] : [0.9, 0.9, 0.88], 8, 5);
            mb.sphere(...Q(d, y + 0.2, 0.3), 0.11, 0.1, 0.1, i % 2 ? [0.85, 0.5, 0.2] : [0.15, 0.15, 0.16], 7, 5);
          }
        }
      });
    }
  },

  /** A board where a street begins, in three scripts. */
  street(c, { from: s, side, text }) {
    const p = c.T.on(s, side * (c.T.at(s).wall[side > 0 ? 1 : 0] + 0.3));
    const back = c.T.on(s - 30, 0);
    const F = front([p.x, p.z], [back.x, back.z]);
    const m = c.home(p.x, p.z);
    level(m.solid, p.x, p.z, (mb) => stick(mb, F.Q(0, 0, -0.3), F.Q(0, 0, 3.6), 0.05, [0.3, 0.32, 0.34], 6));
    level(m.board, p.x, p.z, (mb) => c.boards.panel(mb, F.Q(-1.15, 0.06, 2.55), F.Q(1.15, 0.06, 2.55), F.Q(1.15, 0.06, 3.6), F.Q(-1.15, 0.06, 3.6), F.n(0, 1), text, { bg: "#1f4f9c", fg: "#ffffff", edge: "#ffffff", weight: 900 })); // prettier-ignore
  },

  /** The Shrine of the Báb and its gardens, as one sees them from the lower town: nineteen terraces up the slope in one line with Ben Gurion avenue, woods on both sides, the white arcade, the drum, the golden dome.
   *  pos = the shrine, y = its height, axis = which way is down, slope = real heights above the sea of the ground there: rows from the top to the bottom every step[0] metres (from = the first), every step[1] across. */
  shrine(c, { pos: [X, Z], y, asl, axis: [dx, dz], slope, from, step: [st, su] }) {
    const { R, rnd } = c;
    const mesh = new MB();
    const night = !!c.T.def.night;
    const k = night ? 1.7 : 1;
    const GOLD = [1.1 * k, 0.72 * k, 0.24 * k];
    const PALE = [0.92 * k, 0.88 * k, 0.79 * k];
    const [rows, cols] = [slope.length, slope[0].length];
    /** t downhill, u across, h over the shrine's ground */
    const Q = (u, t, h) => [dx * t - dz * u, h, dz * t + dx * u];
    const N = (u, t, h = 0) => [dx * t - dz * u, h, dz * t + dx * u];
    const mid = (cols - 1) / 2;
    const high = (u, t) => {
      const [a, b] = [
        Math.max(0, Math.min(rows - 1.001, (t - from) / st)),
        Math.max(0, Math.min(cols - 1.001, u / su + mid)),
      ];
      const [i, j] = [a | 0, b | 0];
      const row = (q) => slope[q][j] + (slope[q][j + 1] - slope[q][j]) * (b - j);
      return row(i) + (row(i + 1) - row(i)) * (a - i) - asl;
    };
    /** The line of the terraces: an even slope above and below the shrine, whatever the ground beside it does. */
    const [top, end] = [from, from + (rows - 1) * st];
    const path = (t) =>
      Math.abs(t) < 26 ? 0 : t < 0 ? (high(0, top) * (-t - 26)) / (-top - 26) : (high(0, end) * (t - 26)) / (end - 26);
    // the slope: woods, and near the middle it comes to meet the terraces
    const land = (u, t) => { const w = Math.max(0, 1 - Math.max(0, Math.abs(u) - 30) / 34); return high(u, t) * (1 - w) + (path(t) - 1.5) * w; }; // prettier-ignore
    const half = mid * su;
    const [bx, , bz] = [c.M.box[1] - 30, 0, c.M.box[3]];
    const there = (u, t) => {
      const [x, , z] = Q(u, t, 0);
      return X + x < bx && Z + z < bz;
    }; // here the ground of the map itself begins
    const WOOD = [0.215, 0.255, 0.165];
    const cut = 40;
    for (let t = top; t < end; t += cut)
      for (let u = -half; u < half; u += cut) {
        if (there(u + cut / 2, t + cut / 2) && Math.abs(u + cut / 2) > 30) continue;
        const g = 0.92 + rnd(t + 999, u + 7) * 0.14;
        const flank = Math.min(1, Math.max(0, Math.abs(u) - 160) / 200); // further off dry slopes with houses
        const col = WOOD.map((v, k2) => (v + ([0.4, 0.385, 0.29][k2] - v) * flank * 0.55) * g);
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          const [q, d] = [u + (a * cut) / 2, t + (b * cut) / 2];
          const w = cut / 2;
          const n = N((land(q - 9, d) - land(q + 9, d)) / 18, 0.0);
          mesh.quad(Q(q, d, land(q, d)), Q(q + w, d, land(q + w, d)), Q(q + w, d + w, land(q + w, d + w)), Q(q, d + w, land(q, d + w)), col, null, [n[0] + dx * 0.45, 1, n[2] + dz * 0.45]); // prettier-ignore
        }
      }
    for (let i = 0; i < 260; i++) {
      const t = top + 14 + rnd(i, 381) * (end - top - 40);
      const e = i % 2 ? 1 : -1;
      const u = e * (37 + rnd(i, 382) ** 1.6 * (half - 60));
      if (there(u, t)) continue;
      const s = 5 + rnd(i, 383) * 4.5;
      const g = 0.8 + rnd(i, 384) * 0.4;
      const [x, h, z] = Q(u, t, land(u, t));
      mesh.sphere(x, h + s * 0.35, z, s * 1.15, s * 0.75, s, [0.19 * g, 0.24 * g, 0.145 * g], 7, 5);
    }
    for (let i = 0; i < 170; i++) {
      const [t, e] = [top + 20 + rnd(i, 385) * (end - top - 40), i % 2 ? 1 : -1];
      const u = e * (135 + rnd(i, 386) * (half - 150));
      if (there(u, t)) continue;
      const [w, h] = [6 + rnd(i, 387) * 7, 8 + rnd(i, 388) * 12];
      const g = 0.62 + rnd(i, 389) * 0.2;
      mesh.box(
        ...Q(u, t, land(u, t) - 4),
        w,
        h + 4,
        w * 0.8,
        night && i % 3 === 0 ? [1.2, 0.95, 0.6] : [g, g * 0.96, g * 0.86],
        w,
        w * 0.8,
      );
    }
    // the terraces: lawn, a wall with a balustrade, the stair with its water in the middle, a row of cypresses on both sides, palms
    const LAWN = [0.33, 0.42, 0.2];
    const count = 9;
    for (const way of [-1, 1])
      for (let i = 0; i < count; i++) {
        const span = (way < 0 ? -top - 26 : end - 26) / count;
        const [a, b] = [26 + i * span, 26 + (i + 1) * span];
        const [t0, t1] = way < 0 ? [-b, -a] : [a, b]; // t0 lies higher
        const [h0, h1] = [path(t0), path(t1)];
        const flat = t0 + (t1 - t0) * 0.42;
        const w = 25 - (way > 0 ? 0 : i * 0.7);
        const strip = (u0, u1, ta, ha, tb, hb, col) => mesh.quad(Q(u0, ta, ha), Q(u1, ta, ha), Q(u1, tb, hb), Q(u0, tb, hb), col, null, N(0, 0.5, 1)); // prettier-ignore
        for (const e of [-1, 1]) {
          strip(
            e * 3,
            e * w,
            t0,
            h0,
            flat,
            h0 - 0.4,
            [0.5 * k, 0.4 * k, 0.28 * k].map((v, j) => (i % 2 ? LAWN[j] : v * 0.9)),
          );
          strip(e * 3, e * w, flat, h0 - 0.4, t1, h1, LAWN);
          mesh.quad(Q(e * 3.4, flat, h0 - 3.4), Q(e * w, flat - 5, h0 - 3.4), Q(e * w, flat - 5, h0 + 1.1), Q(e * 3.4, flat, h0 + 1.1), PALE, null, N(0, 1)); // prettier-ignore
          for (let j = 0; j < 4; j++) {
            const t = t0 + ((t1 - t0) * (j + 0.5)) / 4;
            const h = h0 + ((h1 - h0) * (j + 0.5)) / 4;
            mesh.cyl(...Q(e * 5.2, t, h + 2.4), 0.8, 5.4, [0.1, 0.15, 0.09], "y", 0.25, 6);
            if (j % 2) mesh.cyl(...Q(e * w * 0.94, t, h + 3.4), 1.3, 8, [0.09, 0.14, 0.08], "y", 0.3, 6);
          }
          const [px, ph, pz] = Q(e * w * 0.55, flat - 4, h0 + 5);
          mesh.cyl(px, ph - 2.6, pz, 0.35, 5, [0.35, 0.28, 0.2], "y", 0.3, 5);
          mesh.sphere(px, ph, pz, 2.7, 1.3, 2.7, [0.2, 0.34, 0.12], 8, 4);
          for (let j = 0; j < 3; j++) mesh.sphere(...Q(e * (w * 0.3 + j * 4.4), flat + 3, h0 - 1), 1.3, 0.7, 1.1, j % 2 ? [0.75, 0.12, 0.1] : [0.85, 0.35, 0.1], 6, 4); // prettier-ignore
        }
        strip(-3, 3, t0, h0 + 0.25, t1, h1 + 0.25, [0.78 * k, 0.6 * k, 0.46 * k]);
        strip(-0.6, 0.6, t0, h0 + 0.4, t1, h1 + 0.4, [0.75, 0.86, 0.92]);
      }
    // the ground of the shrine, and the shrine: an arcade of seven arches on each side, over it an octagon, the drum, the dome
    mesh.quad(
      Q(-34, -27, 0.1),
      Q(34, -27, 0.1),
      Q(34, 27, 0.1),
      Q(-34, 27, 0.1),
      [0.8 * k, 0.52 * k, 0.36 * k],
      null,
      UP,
    );
    mesh.quad(Q(-34, 27, 0.1), Q(34, 27, 0.1), Q(34, 27, -5), Q(-34, 27, -5), PALE, null, N(0, 1));
    const A = 16;
    for (let s = 0; s < 4; s++) {
      const [nu, nt] = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ][s];
      const at = N(nu * A, nt * A);
      const F = front([at[0], at[2]], [at[0] * 4, at[2] * 4]);
      mesh.quad(F.Q(-A, 0, 0), F.Q(A, 0, 0), F.Q(A, 0, 9), F.Q(-A, 0, 9), PALE, null, F.n(0, 1));
      for (let j = -3; j <= 3; j++) gate(mesh, F, j * 4.4, 0.06, 0.2, 1.7, 3.6, 2.1, night ? [1.5, 1.1, 0.6] : [0.26, 0.2, 0.15], PALE, true, 0.25); // prettier-ignore
      mesh.quad(F.Q(-A - 0.5, 0.5, 7.8), F.Q(A + 0.5, 0.5, 7.8), F.Q(A + 0.5, 0.5, 9.6), F.Q(-A - 0.5, 0.5, 9.6), PALE.map((v) => v * 1.05), null, F.n(0, 1)); // prettier-ignore
      for (let j = -2; j <= 2; j++) mesh.quad(F.Q(j * 6 - 2, 0.54, 8.2), F.Q(j * 6 + 2, 0.54, 8.2), F.Q(j * 6 + 2, 0.54, 9.2), F.Q(j * 6 - 2, 0.54, 9.2), [0.3, 0.48, 0.42], null, F.n(0, 1)); // prettier-ignore
    }
    mesh.quad(Q(-A, -A, 9), Q(A, -A, 9), Q(A, A, 9), Q(-A, A, 9), PALE, null, UP);
    mesh.cyl(0, 12, 0, 12, 6, PALE, "y", 12, 8);
    mesh.cyl(0, 15.2, 0, 12.6, 0.7, PALE.map((v) => v * 0.9), "y", 12.6, 8); // prettier-ignore
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; mesh.cyl(Math.sin(a) * 11.8, 18, Math.cos(a) * 11.8, 0.55, 6, PALE, "y", 0.15, 5); } // prettier-ignore
    mesh.cyl(0, 21, 0, 8.8, 12, PALE, "y", 8.8, 18);
    for (let i = 0; i < 18; i++) {
      const a = ((i + 0.5) / 18) * 6.2832;
      const F = front([Math.sin(a) * 8.72, Math.cos(a) * 8.72], [Math.sin(a) * 40, Math.cos(a) * 40]);
      gate(mesh, F, 0, 0.1, 17.6, 0.62, 5.6, 0.7, night ? [1.5, 1.1, 0.6] : [0.12, 0.13, 0.16], PALE, false, 0.14);
    }
    mesh.cyl(0, 27.4, 0, 9.4, 1, PALE, "y", 10.8, 20);
    mesh.cyl(0, 28.2, 0, 10.8, 0.6, GOLD, "y", 9.6, 20);
    mesh.sphere(0, 28.4, 0, 8.4, 9.6, 8.4, GOLD, 20, 12);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const [a, g0, g1] = [(i / 9) * 6.2832, (j / 5) * 1.45, ((j + 1) / 5) * 1.45]; const P = (g) => [Math.sin(a) * Math.cos(g) * 8.5, 28.4 + Math.sin(g) * 9.7, Math.cos(a) * Math.cos(g) * 8.5]; stick(mesh, P(g0), P(g1), 0.22, PALE, 4); } // prettier-ignore
    mesh.cyl(0, 39.4, 0, 0.9, 3, GOLD, "y", 0.6, 8);
    mesh.cyl(0, 42.4, 0, 0.3, 3.4, GOLD, "y", 0.05, 6);
    const up = R.upload(mesh);
    c.movers.push({ draw: () => !R.frugal && R.sees(X, Z, 640) && Math.hypot(X - R.camPos[0], Z - R.camPos[2]) < 1300 && R.draw(up, { x: X, y, z: Z, yaw: 0, gloss: 0.25, both: true, haze: 1500, loose: true }), free: () => R.free(up) }); // prettier-ignore
  },
};
