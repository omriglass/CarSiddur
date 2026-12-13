// A track is a curve with a width: closed (laps), or open (a road from here to there: def.open, with the metres of its start and goal).
// The car moves freely in 2D; the curve gives progress, edges and "which way is on".
// T.run = metres of one lap, or from start to goal; T.part = a third of a short race: what fuel, urea and crates are measured by.
// World: x/z on the ground, y up. Heading th: forward = (sin th, cos th). Steering right makes th smaller.
export const TRACKS = {
  mat1: {
    name: "מסלול נסיון", laps: 3, half: 8, verge: 9,
    // control points (x, z, half width?) in driving order
    pts: [[-70, -100], [0, -104], [80, -102], [138, -84], [156, -38], [128, -2], [78, 6], [52, 34], [76, 66], [122, 78], [132, 116], [88, 138], [24, 128],
      [-14, 92], [-20, 36], [-52, 8], [-92, 24], [-104, 72], [-146, 98], [-186, 66], [-180, 4], [-164, -56], [-128, -92]],
  },
};

const wrap = (v, n) => ((v % n) + n) % n;
export const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

/** The compiled map of a real place (maps/<id>.js, made by games/tools/map) as a track. */
export const roadOf = (map) => ({ ...map, pts: Array.from({ length: map.line.length / 2 }, (_, i) => [map.line[i * 2], map.line[i * 2 + 1]]) });
/** Resample the control points to even steps and precompute direction, curvature and edges. */
export function buildTrack(def, step = 2) {
  const P = def.pts, n = P.length, raw = [], open = !!def.open, nth = open ? (i, m) => Math.max(0, Math.min(m - 1, i)) : wrap;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const a = P[nth(i - 1, n)], b = P[i], c = P[nth(i + 1, n)], d = P[nth(i + 2, n)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      const f = (u) => 0.5 * (2 * b[u] + (c[u] - a[u]) * t + (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t2 + (3 * b[u] - a[u] - 3 * c[u] + d[u]) * t3);
      raw.push([f(0), f(1)]);
    }
  }
  const cum = [0];
  if (open) raw.push(P[n - 1]);
  for (let i = 1; i <= raw.length - (open ? 1 : 0); i++) { const a = raw[i - 1], b = raw[i % raw.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = cum[cum.length - 1], N = Math.round(len / step) + (open ? 1 : 0), ds = len / (open ? N - 1 : N), pts = [];
  for (let i = 0, j = 0; i < N; i++) {
    const s = i * ds; while (cum[j + 1] < s && j < cum.length - 2) j++;
    const u = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length];
    pts.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, s, half: def.half });
  }
  for (let i = 0; i < N; i++) {
    const a = pts[nth(i - 1, N)], b = pts[nth(i + 1, N)], p = pts[i];
    p.th = Math.atan2(b.x - a.x, b.z - a.z); p.tx = Math.sin(p.th); p.tz = Math.cos(p.th);
    p.rx = -p.tz; p.rz = p.tx; // right-hand side
  }
  for (let i = 0; i < N; i++) { const a = pts[nth(i - 3, N)], b = pts[nth(i + 3, N)]; pts[i].k = angDiff(b.th, a.th) / (6 * ds); } // + = bends left
  // where the paving is wider than the road, and what stops a car: ex = metres more [left, right], wall = how far one may go [left, right] (def.edge: [control point, ex left, ex right, wall left, wall right])
  const V = def.half + (def.verge || 0) - 1, E = new Map((def.edge || []).map(([k, ...e]) => [k, e])), none = [0, 0, V, V]; for (const p of pts) { p.ex = [0, 0]; p.wall = [V, V]; }
  if (E.size) for (let i = 0, k = 0; i < N; i++) { const p = pts[i]; while (k < n - 2 && cum[(k + 1) * 24] < p.s) k++; const a = E.get(k) || none, b = E.get(k + 1) || none, u = Math.min(1, (p.s - cum[k * 24]) / (cum[(k + 1) * 24] - cum[k * 24])), m = (c) => a[c] + (b[c] - a[c]) * u; p.ex = [m(0), m(1)]; p.wall = [m(2), a[3] === undefined && b[3] === undefined ? V : (a[3] ?? V) + ((b[3] ?? V) - (a[3] ?? V)) * u]; }
  const start = def.start || 0, run = open ? def.goal - start : len, T = { def, name: def.name, laps: def.laps, verge: def.verge, pts, N, ds, len, open, start, run, goal: start + run, part: open ? run / 3 : len };
  T.wrap = (s) => (open ? Math.max(0, Math.min(len - 0.01, s)) : wrap(s, len));
  T.nth = (i) => pts[nth(i, N)];
  T.at = (s) => pts[nth(Math.floor(s / ds), N)];
  /** Exact place at progress s, d metres to the right: no 2-metre steps, for things that move. */
  T.on = (s, d = 0) => { const q = T.wrap(s), u = q / ds, i = Math.floor(u) % N, f = u - Math.floor(u), a = pts[i], b = pts[nth(i + 1, N)], th = a.th + angDiff(b.th, a.th) * f; return { s: q, d, th, x: a.x + (b.x - a.x) * f - Math.cos(th) * d, z: a.z + (b.z - a.z) * f + Math.sin(th) * d }; };
  /** nearest curve point, searched around a known index (or everywhere) → index, progress s, sideways offset d (+ = right) */
  T.locate = (x, z, hint = -1) => {
    let bi = 0, bd = Infinity;
    const test = (i) => { const p = pts[i], q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < bd) { bd = q; bi = i; } };
    if (hint >= 0) for (let k = -12; k <= 12; k++) test(nth(hint + k, N)); else for (let i = 0; i < N; i++) test(i);
    const p = pts[bi], dx = x - p.x, dz = z - p.z, along = dx * p.tx + dz * p.tz;
    return { i: bi, s: T.wrap(p.s + along), d: dx * p.rx + dz * p.rz, p };
  };
  return T;
}
