// Where people from here do their shopping: the centre at Karkur junction and the one in Gan Shmuel, open rows of shops round a car park. Outlines and names are from the map,
// what a front looks like is by rule.
import { block, face, level } from "./land.js";
const UP = [0, 1, 0];
const WHITE = [0.94, 0.93, 0.9];
const STEEL = [0.62, 0.65, 0.67];
/** The colours of the bands over the windows, and for the boards on them. */
const BANDS = [
  { bg: "#c4161c", fg: "#fff" },
  { bg: "#14181d", fg: "#fff" },
  { bg: "#f4f2ea", fg: "#1b6fb8" },
  { bg: "#0b7f45", fg: "#fff" },
  { bg: "#ffd21f", fg: "#15181c" },
  { bg: "#1f4f9c", fg: "#fff" },
];
const rgbOf = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) * 0.9);

/** One building of a shopping centre. names = [[x, z, text]]: each hangs on the wall that is nearest to it. */
export function store(c, { L, E, tris, cx, cz, m, seed, near }, names) {
  const { R, rnd, boards } = c;
  const HIGH = 6.8;
  const low = Math.min(...L.map(([x, z]) => R.groundAt(x, z)));
  const sink = Math.max(0, R.groundAt(cx, cz) - low) + 0.3;
  const wall = (mb, A, B, y0, y1, n, skin, col) =>
    face(mb, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], n, skin, col);
  level(m.built, cx, cz, (mb) => {
    E.forEach(([A, B, l], i) => {
      if (l < 0.3) return;
      const n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
      const P = (t, o = 0) => [A[0] + ((B[0] - A[0]) * t) / l + n[0] * o, A[1] + ((B[1] - A[1]) * t) / l + n[2] * o];
      wall(mb, A, B, -sink, 0, n, "concrete", [0.8, 0.79, 0.76]);
      const front = l > 9;
      const bays = near ? Math.max(1, Math.round(l / 6)) : 1;
      for (let k = 0; k < bays; k++) {
        const [p, q] = [P((l * k) / bays), P((l * (k + 1)) / bays)];
        const r = rnd(seed + i * 5 + k, 3);
        const band = BANDS[Math.floor(rnd(seed + i * 5 + (k >> 1), 7) * BANDS.length)];
        wall(mb, p, q, 0, 3.5, n, front && r < 0.86 ? "shop" + "ABC"[Math.floor(r * 3.4)] : "blank", front ? [1.08, 1.06, 1] : WHITE); // prettier-ignore
        wall(mb, p, q, 3.5, 4.5, n, "plain", front ? rgbOf(band.bg) : WHITE);
        wall(mb, p, q, 4.5, HIGH, n, "tin", WHITE);
      }
      if (!front || !near) return;
      // a roof over the pavement, on thin posts
      const [a, b, a2, b2] = [P(0), P(l), P(0, 2.6), P(l, 2.6)];
      face(mb, [a[0], 3.6, a[1]], [b[0], 3.6, b[1]], [b2[0], 3.4, b2[1]], [a2[0], 3.4, a2[1]], UP, "tin", STEEL);
      face(mb, [a[0], 3.58, a[1]], [b[0], 3.58, b[1]], [b2[0], 3.38, b2[1]], [a2[0], 3.38, a2[1]], [0, -1, 0], "plain", [0.6, 0.6, 0.58]); // prettier-ignore
      for (let t = 1; t < l; t += 6) {
        const [x, z] = P(t, 2.4);
        block(mb, x, 0, z, 0.06, 3.4, 0.06, 0, "plain", STEEL);
      }
    });
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, d] = [0, 1, 2].map((j) => [L[tris[i + j]][0], HIGH - 0.25, L[tris[i + j]][1]]);
      face(mb, a, b, d, d, UP, "roof");
    }
    // cooling machines on the roof
    for (let k = 0; k < 4; k++) {
      const p = L[tris[(k * 3) % tris.length]];
      block(mb, cx * 0.6 + p[0] * 0.4, HIGH - 0.3, cz * 0.6 + p[1] * 0.4, 1.1, 1.2, 0.8, k, "tin", STEEL);
    }
  });
  if (!near) return;
  names.forEach(([x, z, text], i) => {
    let best = null;
    for (const [A, B, l] of E) {
      if (l < 6) continue;
      const u = Math.max(3.2, Math.min(l - 3.2, ((x - A[0]) * (B[0] - A[0]) + (z - A[1]) * (B[1] - A[1])) / l));
      const p = [A[0] + ((B[0] - A[0]) * u) / l, A[1] + ((B[1] - A[1]) * u) / l];
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (!best || d < best.d) best = { d, p, n: [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l] };
    }
    if (!best) return;
    const { p, n } = best;
    const Q = (u, y) => [p[0] + n[0] * 0.25 + n[2] * u, y, p[1] + n[2] * 0.25 - n[0] * u];
    const up = R.groundAt(cx, cz) - R.groundAt(p[0], p[1]);
    level(
      m.board,
      p[0],
      p[1],
      (mb) =>
      boards.panel(mb, Q(-2.9, 4.4 + up), Q(2.9, 4.4 + up), Q(2.9, 6.6 + up), Q(-2.9, 6.6 + up), n, text, BANDS[(seed + i * 5 + text.length) % BANDS.length] || BANDS[i % 6]), // prettier-ignore
    );
  });
}

/** The end of the road to Gan Shmuel: the car park of the shopping centre, with the shops of the map round it and the juice factory behind. */
export function mallYard(c) {
  const { yard, E, rnd, tree, KIND, shade, parked, pave, home, boards, M } = c;
  const lot = M.lot;
  pave(lot, 0.05);
  const [cx, , cz] = yard(0, 0);
  const inside = (x, z) => {
    let on = false;
    for (let i = 0, j = lot.length - 1; i < lot.length; j = i++) {
      const [a, b] = [lot[i], lot[j]];
      if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on;
    }
    return on;
  };
  const free = (f, r) => Math.abs(r) > 15 || f > 26;
  // rows of cars on both sides of the way in, with white lines between them
  let n = 0;
  for (let r = -76; r <= 76; r += 1) {
    if (![-52, -46.5, -30, -24.5, 18, 23.5, 40, 45.5].includes(r) && ![-52, -47, -30, -25, 18, 23, 40, 45].includes(r)) continue; // prettier-ignore
    for (let f = -70; f <= 84; f += 2.9) {
      const [x, , z] = yard(f, r);
      if (!free(f, r) || ![-3, 3].every((o) => inside(x + o, z + o))) continue;
      const m = home(x, z);
      const line = [yard(f - 1.5, r - 2.4, 0.09), yard(f - 1.38, r - 2.4, 0.09), yard(f - 1.38, r + 2.4, 0.09), yard(f - 1.5, r + 2.4, 0.09)]; // prettier-ignore
      level(m.solid, x, z, (mb) => mb.quad(...line, [0.82, 0.82, 0.78], null, UP));
      if (rnd(f, r) < 0.66) parked(m, x, z, E.th + Math.PI / 2 + (rnd(r, f) < 0.5 ? Math.PI : 0), n++);
    }
  }
  // lamps and palms between the rows
  for (let f = -48; f < 80; f += 18)
    for (const r of [-38, 32]) {
      const [x, , z] = yard(f, r);
      if (!inside(x, z)) continue;
      const m = home(x, z);
      const S = KIND.palm * (0.85 + rnd(f, r) * 0.25);
      tree(m.leaf, "palm", x, z, S, 1);
      shade(m.dark, x, z, S * 0.2, S * 0.4, S * 0.18);
      const [a, , b] = yard(f + 8, r);
      level(m.built, a, b, (mb) => {
        block(mb, a, 0, b, 0.09, 8, 0.09, 0, "plain", STEEL);
        block(mb, a, 7.9, b, 1.5, 0.14, 0.16, E.th, "plain", STEEL);
      });
    }
  // the board one looks at when the race is over
  const f = 25;
  const m = home(cx, cz);
  const Q = (r, y) => yard(f, r, y);
  const [x, , z] = yard(f, 0);
  level(m.built, x, z, (mb) => {
    for (const r of [-6.5, 6.5]) block(mb, ...Q(r, 0), 0.16, 7.6, 0.16, E.th, "plain", STEEL);
    face(mb, Q(-7, 3.7).map((v, i) => v + [E.tx, 0, E.tz][i] * 0.1), Q(7, 3.7).map((v, i) => v + [E.tx, 0, E.tz][i] * 0.1), Q(7, 7.9).map((v, i) => v + [E.tx, 0, E.tz][i] * 0.1), Q(-7, 7.9).map((v, i) => v + [E.tx, 0, E.tz][i] * 0.1), [E.tx, 0, E.tz], "tin", STEEL); // prettier-ignore
  });
  level(
    m.board,
    x,
    z,
    (mb) =>
    boards.panel(mb, Q(-7, 3.7), Q(7, 3.7), Q(7, 7.9), Q(-7, 7.9), [-E.tx, 0, -E.tz], "מתחם גן שמואל|ברוכים הבאים", "juice"), // prettier-ignore
  );
}
