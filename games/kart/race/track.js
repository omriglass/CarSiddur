// A track is a curve with a width: closed (laps), or open (a road from here to there: def.open, with the metres of its start and goal).
// The car moves freely in 2D; the curve gives progress, edges and "which way is on".
// T.run = metres of one lap, or from start to goal; T.part = a third of a short race: what fuel, urea and crates are measured by.
// World: x/z on the ground, y up. Heading th: forward = (sin th, cos th). Steering right makes th smaller.
import {
  openCountry,
  findRings,
  onRing,
  ringSpot,
  speedProfile,
  findBends,
  closures,
  makeSolids,
  fillSolids,
  smoothSides,
  wallOf,
} from "./ground.js";
import { findSites } from "./scenes.js";
import { withPlace } from "./place.js";
import { withAvenues } from "./avenue.js";
import { along, findPumps, wallPumps } from "./pumps.js";
import { findHumps } from "./lanes.js";
import { TOYTRACKS, makeToy } from "./toy.js";

export const TRACKS = {
  mat1: {
    name: "מסלול נסיון",
    laps: 3,
    half: 8,
    verge: 9,
    // control points (x, z, half width?) in driving order
    pts: [
      [-70, -100],
      [0, -104],
      [80, -102],
      [138, -84],
      [156, -38],
      [128, -2],
      [78, 6],
      [52, 34],
      [76, 66],
      [122, 78],
      [132, 116],
      [88, 138],
      [24, 128],
      [-14, 92],
      [-20, 36],
      [-52, 8],
      [-92, 24],
      [-104, 72],
      [-146, 98],
      [-186, 66],
      [-180, 4],
      [-164, -56],
      [-128, -92],
    ],
  },
  ...TOYTRACKS,
};

const wrap = (v, n) => ((v % n) + n) % n;
export const angDiff = (a, b) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Between two villages the map has a few metres of field track in the middle of the asphalt: they are paved, and belong to the village, or one meets a brown hole in the road. */
function paved(land, least = 60) {
  if (!land?.dirt || !land.length) return land;
  const [dirt, town] = [[...land.dirt], [...(land.town || "")]];
  const step = land.length / (dirt.length - 1);
  for (let a = 0; a < dirt.length; a++) {
    if (dirt[a] !== "1") continue;
    let b = a;
    while (dirt[b + 1] === "1") b++;
    if (a > 0 && b < dirt.length - 1 && (b - a + 1) * step < least) {
      dirt.fill("0", a, b + 1);
      const at = (i) => Math.round((i / (dirt.length - 1)) * (town.length - 1));
      let [c, d] = [at(a), at(b)];
      while (c > 0 && town[c] === "0") c--;
      while (d < town.length - 1 && town[d] === "0") d++;
      if ((d - c) * (land.length / (town.length - 1)) < least * 1.5) town.fill(town[c], c, d + 1);
    }
    a = b;
  }
  return { ...land, dirt: dirt.join(""), town: town.join("") };
}
/** The compiled map of a real place (maps/<id>.js, made by games/tools/map) as a track. */
export const roadOf = (map) => {
  const all = withPlace(map);
  const long = map.line.reduce((s, v, i) => (i > 1 && i % 2 ? s + Math.hypot(v - map.line[i - 2], map.line[i - 1] - map.line[i - 3]) : s), 0); // prettier-ignore
  return withAvenues({
    ...all,
    land: all.land && paved({ ...all.land, length: long }),
    pts: Array.from({ length: map.line.length / 2 }, (_, i) => [map.line[i * 2], map.line[i * 2 + 1]]),
  });
};
const nthOf = (open) => (open ? (i, m) => Math.max(0, Math.min(m - 1, i)) : wrap);
/** Resample control points to even steps of about `step` metres, with place, direction and curvature. */
function curve(P, open, step, half) {
  const n = P.length,
    raw = [],
    nth = nthOf(open);
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const a = P[nth(i - 1, n)],
      b = P[i],
      c = P[nth(i + 1, n)],
      d = P[nth(i + 2, n)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24,
        t2 = t * t,
        t3 = t2 * t;
      const f = (u) =>
        0.5 *
        (2 * b[u] +
          (c[u] - a[u]) * t +
          (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t2 +
          (3 * b[u] - a[u] - 3 * c[u] + d[u]) * t3);
      raw.push([f(0), f(1)]);
    }
  }
  const cum = [0];
  if (open) raw.push(P[n - 1]);
  for (let i = 1; i <= raw.length - (open ? 1 : 0); i++) {
    const a = raw[i - 1],
      b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const len = cum[cum.length - 1],
    N = Math.round(len / step) + (open ? 1 : 0),
    ds = len / (open ? N - 1 : N),
    pts = [];
  for (let i = 0, j = 0; i < N; i++) {
    const s = i * ds;
    while (cum[j + 1] < s && j < cum.length - 2) j++;
    const u = (s - cum[j]) / (cum[j + 1] - cum[j]),
      a = raw[j],
      b = raw[(j + 1) % raw.length];
    pts.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, s, half });
  }
  for (let i = 0; i < N; i++) {
    const a = pts[nth(i - 1, N)],
      b = pts[nth(i + 1, N)],
      p = pts[i];
    p.th = Math.atan2(b.x - a.x, b.z - a.z);
    p.tx = Math.sin(p.th);
    p.tz = Math.cos(p.th);
    p.rx = -p.tz;
    p.rz = p.tx; // right-hand side
  }
  for (let i = 0; i < N; i++) {
    const a = pts[nth(i - 3, N)],
      b = pts[nth(i + 3, N)];
    pts[i].k = angDiff(b.th, a.th) / (6 * ds);
  } // + = bends left
  return { pts, N, ds, len, cum };
}
/** The road as the race uses it: progress, width, edges, and its short cuts. */
export function buildTrack(def, step = 2) {
  const steps = trackSteps(def, step);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** The same, a piece at a time: at every yield it can wait (app/worlds.js). */
export function* trackSteps(def, step = 2) {
  const P = def.pts,
    n = P.length,
    open = !!def.open,
    nth = nthOf(open),
    { pts, N, ds, len, cum } = curve(P, open, step, def.half);
  // where the paving is wider than the road, and what stops a car: ex = metres more [left, right], wall = how far one may go [left, right] (def.edge: [control point, ex left, ex right, wall left, wall right])
  const V = def.half + (def.verge || 0) - 1,
    E = new Map((def.edge || []).map(([k, ...e]) => [k, e])),
    none = [0, 0, V, V];
  for (const p of pts) {
    p.ex = [0, 0];
    p.wall = [V, V];
  }
  if (E.size)
    for (let i = 0, k = 0; i < N; i++) {
      const p = pts[i];
      while (k < n - 2 && cum[(k + 1) * 24] < p.s) k++;
      const a = E.get(k) || none,
        b = E.get(k + 1) || none,
        u = Math.min(1, (p.s - cum[k * 24]) / (cum[(k + 1) * 24] - cum[k * 24])),
        m = (c) => a[c] + (b[c] - a[c]) * u;
      p.ex = [m(0), m(1)];
      p.wall = [m(2), a[3] === undefined && b[3] === undefined ? V : (a[3] ?? V) + ((b[3] ?? V) - (a[3] ?? V)) * u];
    }
  if (def.land?.dirt) {
    const L = def.land.dirt;
    for (const p of pts) p.dirt = L[Math.round((p.s / len) * (L.length - 1))] === "1";
  } // a field track: gravel and dust
  // on a bridge: p.deck = height of its deck (land.decks, see tools/map/crossings.mjs)
  for (const D of def.land?.decks || [])
    for (const p of pts) if (p.s >= D.from && p.s <= D.to) p.deck = D.h[Math.min(D.h.length - 1, Math.round((p.s - D.from) / 2))]; // prettier-ignore
  const start = def.start || 0,
    run = open ? def.goal - start : len,
    T = {
      def,
      name: def.name,
      laps: def.laps,
      verge: def.verge,
      pts,
      N,
      ds,
      len,
      open,
      start,
      run,
      goal: start + run,
      part: open ? run / 3 : len,
    };
  yield;
  findPumps(T);
  // Short cuts: def.cuts = [{ half, verge, from, to, line }]. A car in one has a progress s beyond the end of the road (from s0 on) and a point index from i0 on, so
  // whatever is thrown, laid or aimed in there stays in there; T.flat turns such an s into the same amount of progress on the road itself.
  const FAR = 8000, // a way of its own may be up to half as long
    cuts = (T.cuts = (def.cuts || []).map((c, k) => {
      const q = curve(
          Array.from({ length: c.line.length / 2 }, (_, i) => [c.line[i * 2], c.line[i * 2 + 1]]),
          true,
          step,
          c.half,
        ),
        s0 = len + FAR * (k + 1),
        V2 = c.half + c.verge,
        C = { ...c, ...q, s0, i0: 0, way: [0, 0], k };
      if (c.avenue) {
        // it has no paving in common with the road: the roundabouts at both ends are where one changes over
        // in a town it stops where the race road does: 2.3 m beyond the kerb, 2 m on the strip between them
        for (const p of q.pts) Object.assign(p, { s: p.s + s0, ex: [0, 0], wall: [V2, c.half + 2], cut: k + 1 });
        return Object.assign(C, { gate1: s0, gate2: s0 + q.len, way: [c.from, c.to], hand: -1, late: c.from + 8 }); // late: until there one can still turn off
      }
      const dist = (i, p) => Math.hypot(pts[i].x - p.x, pts[i].z - p.z);
      let a = Math.round(c.from / ds),
        b = Math.round(c.to / ds),
        e = 1;
      const snap = (i, p) => {
        for (const w of [1, -1]) while (pts[i + w] && dist(i + w, p) < dist(i, p)) i += w;
        return i;
      };
      a = snap(a, q.pts[0]);
      b = snap(b, q.pts[q.N - 1]);
      C.from = a * ds;
      C.to = b * ds;
      for (const p of q.pts) {
        p.s += s0;
        p.ex = [0, 0];
        p.wall = [V2, V2];
        p.cut = k + 1;
      }
      // beside which point of the road is each end? apart = how far the two middles are from each other; until they are two roads the paving between them is one
      const open2 = def.half + c.half + 2,
        side = (p, m) => (p.x - m.x) * m.rx + (p.z - m.z) * m.rz;
      for (const way of [1, -1]) {
        let i = way > 0 ? a : b;
        for (let j = way > 0 ? 0 : q.N - 1; j >= 0 && j < q.N; j += way) {
          const p = q.pts[j];
          while (i + way >= 0 && i + way < N && dist(i + way, p) < dist(i, p)) i += way;
          const m = pts[i],
            d = side(p, m),
            D = Math.abs(d);
          if (D > 60) break;
          if (d) e = Math.sign(d);
          const r = e > 0 ? 1 : 0,
            l = 1 - r;
          if (D < open2 && !(way > 0 ? C.gate1 : C.gate2)) {
            p.ex[l] = 99;
            p.wall[l] = def.toy ? D + def.half + 0.4 : 99; // on a toy track there is an edge everywhere
            p.within = D + c.half < def.half; // still all of it on the road itself
            for (const u of [i - 1, i, i + 1])
              if (pts[u]) {
                pts[u].wall[r] = def.toy ? Math.max(pts[u].wall[r], D + c.half + 0.4) : 99;
                pts[u].ex[r] = Math.max(pts[u].ex[r], D + c.half - def.half);
              }
            p.gate = true;
            C.way[way > 0 ? 0 : 1] = i * ds;
          } else {
            if (way > 0) C.gate1 ||= p.s;
            else C.gate2 ||= p.s;
            p.wall[l] = Math.min(p.wall[l], Math.max(c.half + 1, D - def.half - 0.5));
            for (const u of [i - 1, i, i + 1])
              if (pts[u] && pts[u].wall[r] < 90)
                pts[u].wall[r] = Math.min(pts[u].wall[r], Math.max(def.half + 1, D - c.half - 0.5));
          }
        }
      }
      C.hand = e;
      return C;
    }));
  yield;
  {
    let i = N;
    for (const C of cuts) {
      C.i0 = i;
      i += C.N;
    }
  }
  yield;
  marry(T, def);
  yield;
  crossOver(T);
  yield;
  findHumps(T);
  const cutAt = (s) =>
      s > len + FAR / 2 ? cuts[Math.min(cuts.length - 1, Math.floor((s - len - FAR / 2) / FAR))] : null,
    SAME = 40; // SAME: so many metres at both ends count one for one
  T.flat = (s) => {
    const C = cutAt(s);
    if (!C) return s;
    if (C.flats) {
      // the other half of a road in open country: as far as the place beside it, so that crossing over changes nothing
      const u = Math.max(0, Math.min(C.N - 1.001, (s - C.s0) / C.ds)),
        i = Math.floor(u);
      return C.flats[i] + (C.flats[i + 1] - C.flats[i]) * (u - i);
    }
    const u = s - C.s0,
      M = C.len,
      L = C.to - C.from;
    return C.from + (u < SAME ? u : u > M - SAME ? L - (M - u) : SAME + ((u - SAME) * (L - 2 * SAME)) / (M - 2 * SAME));
  };
  yield;
  for (const C of cuts) {
    if (!C.mate || !C.pts.some((p) => p.soft)) continue;
    const base = C.base < 0 ? pts : cuts[C.base].pts;
    const as = C.pts.map((p, i) => {
      const m = base[C.mate[i]];
      return Math.max(C.from, Math.min(C.to, T.flat(m.s + (p.x - m.x) * m.tx + (p.z - m.z) * m.tz)));
    });
    for (let i = 1; i < C.N; i++) as[i] = Math.max(as[i], as[i - 1]); // never backwards
    C.flats = as;
  }
  T.wrap = (s) => {
    const C = cutAt(s);
    if (C) {
      const u = s - C.s0;
      if (u >= 0 && u < C.len) return s;
      s = u < 0 ? C.from + u : C.to + u - C.len;
    }
    return open ? Math.max(0, Math.min(len - 0.01, s)) : wrap(s, len);
  };
  const EARLY = 12; // so many metres before the mouth of the other roadway one looks at it already
  /** s and m metres on, turning off into short cut k where it leaves the road (k undefined: along the road). */
  T.via = (s, m, k) => {
    const C = cuts[k];
    if (C?.late) return s < C.late && s + m > C.from - EARLY ? C.s0 + Math.max(0, s + m - C.from) : s + m;
    return C && s < C.way[0] && s + m > C.from ? C.s0 + s + m - C.from : s + m;
  };
  T.idx = (s) => {
    const C = cutAt(s);
    return C ? C.i0 + Math.min(C.N - 1, Math.max(0, Math.floor((s - C.s0) / C.ds))) : nth(Math.floor(s / ds), N);
  };
  /** How far b is ahead of a. On two roads that part, things are never near each other. */
  T.gap = (a, b) => {
    const A = cutAt(a),
      B = cutAt(b);
    const round = (m) => (open ? m : m - len * Math.round(m / len));
    if (A === B) return A ? b - a : round(b - a);
    const q = round(T.flat(b) - T.flat(a)),
      C = A || B,
      s = A ? a : b;
    const apart = C.avenue ? 250 : 60; // further than any power reaches
    return s < (C.gate1 || 0) || s > (C.gate2 || 0) ? q : q < 0 ? Math.min(q, -apart) : Math.max(q, apart);
  };
  /** Do two cars drive on two different roads right now? Then neither can do anything to the other. */
  T.apart = (a, b) => {
    const [A, B] = [cutAt(a), cutAt(b)];
    const C = A || B;
    const s = A ? a : b;
    return A !== B && !!C.avenue && s > (C.gate1 || 0) && s < (C.gate2 || 0);
  };
  T.nth = (i) => pts[nth(i, N)];
  T.at = (s) => {
    if (s > len) {
      s = T.wrap(s);
      const C = cutAt(s);
      if (C) return C.pts[Math.min(C.N - 1, Math.floor((s - C.s0) / C.ds))];
    }
    return pts[nth(Math.floor(s / ds), N)];
  };
  /** Exact place at progress s, d metres to the right: no 2-metre steps, for things that move. */
  T.on = (s, d = 0) => {
    const q = T.wrap(s),
      C = cutAt(q),
      L = C ? C.pts : pts,
      u = C ? (q - C.s0) / C.ds : q / ds,
      i = Math.floor(u) % L.length,
      f = u - Math.floor(u),
      a = L[i],
      b = C ? L[Math.min(i + 1, L.length - 1)] : pts[nth(i + 1, N)],
      th = a.th + angDiff(b.th, a.th) * f;
    return { s: q, d, th, x: a.x + (b.x - a.x) * f - Math.cos(th) * d, z: a.z + (b.z - a.z) * f + Math.sin(th) * d };
  };
  const find = (L, x, z, i0, i1, at) => {
    let bi = 0,
      bd = Infinity;
    for (let k = i0; k <= i1; k++) {
      const i = at(k),
        p = L[i],
        q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < bd) {
        bd = q;
        bi = i;
      }
    }
    const p = L[bi],
      dx = x - p.x,
      dz = z - p.z;
    return { i: bi, s: p.s + dx * p.tx + dz * p.tz, d: dx * p.rx + dz * p.rz, p };
  };
  // the nearest point of the whole road: first every eighth, then what lies round those that can still win
  const STEP = 8;
  const some = pts.filter((_, i) => i % STEP === 0);
  const far = new Float64Array(some.length);
  const anywhere = (x, z) => {
    let least = Infinity;
    some.forEach((p, k) => {
      far[k] = Math.hypot(p.x - x, p.z - z);
      if (far[k] < least) least = far[k];
    });
    let best = null;
    let bd = Infinity;
    for (let k = 0; k < some.length; k++) {
      if (far[k] > least + STEP * ds * 0.52) continue;
      const q = find(pts, x, z, Math.max(0, k * STEP - STEP / 2), Math.min(N - 1, k * STEP + STEP), (i) => i);
      const d = (q.p.x - x) ** 2 + (q.p.z - z) ** 2;
      if (d < bd) [best, bd] = [q, d];
    }
    return best;
  };
  const road = (x, z, hint) => {
    const q = hint >= 0 ? find(pts, x, z, hint - 12, hint + 12, (i) => nth(i, N)) : anywhere(x, z);
    q.s = open ? Math.max(0, Math.min(len - 0.01, q.s)) : wrap(q.s, len);
    return q;
  };
  const inCut = (C, x, z, j) => {
      const q = find(C.pts, x, z, j - 12, j + 12, (i) => Math.max(0, Math.min(C.N - 1, i)));
      q.i += C.i0;
      return q;
    },
    deep = (q) => Math.abs(q.d) - q.p.half; // deep = how far outside its own road something is
  /** nearest curve point, searched around a known index (or everywhere on the road itself) → index, progress s, sideways offset d (+ = right) */
  T.locate = (x, z, hint = -1) => {
    const C = hint >= N ? cuts.find((c) => hint < c.i0 + c.N) : null;
    if (C) {
      const q = inCut(C, x, z, hint - C.i0),
        u = q.s - C.s0;
      if (C.avenue) {
        const near = u < C.len / 2;
        const g = C.rings[near ? 0 : 1];
        const over = u > 0.5 && u < C.len - 0.5 && (!g || Math.hypot(x - g.x, z - g.z) > g.r - 0.5);
        if (!over) return round(x, z, road(x, z, Math.round((near ? C.from : C.to) / ds)));
        // over the strip to the other half, wherever there is no town
        if (q.p.soft) {
          const o = C.base < 0 ? road(x, z, C.mate[q.i - C.i0]) : inCut(cuts[C.base], x, z, C.mate[q.i - C.i0]);
          if (deep(o) < deep(q) - 0.3) return o;
        }
        const lane = C.lanes?.[q.i - C.i0];
        if (lane) {
          const o = inCut(cuts[lane[0]], x, z, lane[1]);
          const u = o.s - cuts[lane[0]].s0;
          if (u > 1 && u < cuts[lane[0]].len - 1 && deep(o) < deep(q) - 0.3) return o;
        }
        for (const D of cuts) {
          if (D.base !== C.k || D.mates[q.i - C.i0] < 0) continue;
          const o = inCut(D, x, z, D.mates[q.i - C.i0]);
          if (o.p.soft && deep(o) < deep(q) - 0.3) return o;
        }
        return q;
      }
      if (u <= 0.5 || u >= C.len - 0.5) return road(x, z, Math.round((u <= 0.5 ? C.from : C.to) / ds));
      if (q.p.gate) {
        const m = road(x, z, Math.round(T.flat(q.s) / ds));
        if (deep(m) < deep(q) - 0.3) return m;
      }
      // where it crosses the other half of a divided road one may turn off into that
      if (q.p.over) {
        const o = inCut(cuts[q.p.over[0]], x, z, q.p.over[1]);
        if (deep(o) < deep(q) - 0.3) return o;
      }
      return q;
    }
    const q = road(x, z, hint);
    if (hint >= 0)
      for (const C of cuts) {
        if (C.closed) continue;
        if (C.avenue) {
          // out of a roundabout through the mouth of the other roadway
          const end = C.rings.findIndex((g) => g && q.s > g.a - 30 && q.s < g.b + 30);
          if (end < 0) {
            // or over the strip
            const j = C.base === -1 ? C.mates[q.i] : -1;
            if (j < 0) continue;
            const o = inCut(C, x, z, j);
            if (o.p.soft && deep(o) < deep(q) - 0.3) return o;
            continue;
          }
          const g = C.rings[end];
          if (Math.hypot(x - g.x, z - g.z) < g.r - 0.5) continue;
          const o = inCut(C, x, z, end ? C.N - 1 : 0);
          const u = o.s - C.s0;
          if (u > 0.5 && u < C.len - 0.5 && deep(o) < 2 && deep(o) < deep(q) - 0.3) return o;
          continue;
        }
        const first = q.s > C.from + 1 && q.s < C.way[0] + 1;
        if (!first && !(q.s > C.way[1] - 1 && q.s < C.to - 1)) continue;
        const o = inCut(C, x, z, Math.round((first ? q.s - C.from : C.len - (C.to - q.s)) / C.ds)),
          u = o.s - C.s0;
        if (u > 1 && u < C.len - 1 && deep(o) < deep(q) - 0.3) return o;
      }
    if (hint >= 0) return round(x, z, q);
    return q;
  };
  /** On a roundabout both sides of the island are road: the far side counts as progress too. */
  const round = (x, z, q) => {
    for (const g of T.rings) {
      if (q.s < g.a - 30 || q.s > g.b + 30) continue;
      const spot = onRing(g, x, z);
      if (spot.dist > g.r1 + (g.town ? 10 : 1)) continue;
      const onRoad = Math.abs(q.d) < q.p.half + 1.5 && (spot.dist > g.r1 - 1.5 || !spot.left);
      // in front of the strip that divides a street the paving of the roundabout goes over into both roadways
      if (spot.dist > g.r1 - 1 && Math.abs(q.d) < q.p.half + 6 && cuts.some((c) => c.avenue && c.base === -1 && Math.min(Math.abs(q.s - c.from), Math.abs(q.s - c.to)) < 26)) return q; // prettier-ignore
      const other = spot.left && !onRoad;
      const o = other ? ringSpot(T, g, spot) : q;
      if (other) o.street = { d: q.d, p: q.p, edge: q.p.half + 3 };
      o.ring = g;
      o.dist = spot.dist;
      return o;
    }
    return q;
  };
  T.rings = [];
  yield;
  Object.assign(T, { high: null, names: null, pads: [], stars: [], gates: [], lift: null }); // one object holds every track in turn
  if (def.toy) makeToy(T, cum);
  yield;
  yield* openCountry(T);
  T.rings = findRings(T);
  yield;
  speedProfile(T);
  T.bends = findBends(T);
  yield;
  for (const C of cuts) if (C.name && !C.avenue) C.bends = findBends(C);
  // nothing is closed off on the strip between the two halves of a road
  T.closed = closures(T).filter((b) => {
    // the map also closes stumps that point at the island of a roundabout: a barrier would stand in the way of whoever goes round the other side
    if (b.ring && T.rings.some((g) => Math.hypot(b.x - g.x, b.z - g.z) < g.r1)) return false;
    const end = pts[N - 1];
    const beside = road(b.x, b.z);
    if (
      beside.i < N &&
      pts[beside.i]?.bay &&
      T.pumps.some((k) => k.side * beside.d > 0 && Math.abs(along(T, k, beside.s)) < k.long + k.taper)
    )
      return false; // a station lies across it
    // the yard at the end is all paved
    if (def.land?.yard && (Math.hypot(b.x - end.x, b.z - end.z) < 50 || (def.land.lot && within(def.land.lot, b.x, b.z)))) return false; // prettier-ignore
    const q = road(b.x, b.z);
    return !cuts.some((C) => C.base === -1 && C.mates[q.i] >= 0 && q.d < 0 && -q.d < C.off[q.i]);
  });
  T.solids = makeSolids();
  yield;
  yield* fillSolids(T);
  yield;
  // where the strip of a divided road begins at a roundabout stands something that stops a car: { line: [x, z, x, z] across it, end, base point }
  for (const C of cuts) {
    if (!C.avenue || C.fork) continue;
    const D = cuts[C.base];
    C.noses = [0, 1]
      .filter((e) => C.rings[e])
      .map((end) => {
        const a = T.on(D ? (end ? D.s0 + D.len - 26 : D.s0 + 26) : end ? C.to - 16 : C.from + 16, -def.half - 1.3);
        const p = C.pts.reduce((m, q) => (Math.hypot(q.x - a.x, q.z - a.z) < Math.hypot(m.x - a.x, m.z - a.z) ? q : m));
        const line = [a.x, a.z, p.x + p.rx * (C.half + 0.7), p.z + p.rz * (C.half + 0.7)];
        // it comes to a point towards the roundabout, so that it parts the traffic and stops nobody
        const g = C.rings[end];
        const [mx, mz] = [(line[0] + line[2]) / 2, (line[1] + line[3]) / 2];
        const far = Math.hypot(g.x - mx, g.z - mz);
        const long = 2 * Math.max(1.5, Math.min(7, far - g.r - 3));
        const tip = [mx + ((g.x - mx) / far) * long, mz + ((g.z - mz) / far) * long];
        const bow = Array.from({ length: 11 }, (_, k) => {
          const u = k / 10;
          return [0, 1].map((c) => (1 - u) ** 2 * line[c] + 2 * u * (1 - u) * tip[c] + u * u * line[2 + c]);
        });
        wallOf(T, bow);
        return { line, bow, end, s: a.s };
      });
  }
  yield;
  smoothSides(T);
  yield;
  wallPumps(T);
  T.sites = findSites(T);
  T.extra = null; // set by a race: what its scenes put beside the road
  return T;
}

/** A lane that leaves a divided road on its left crosses the other half there: p.over = [cut, its nearest point] on the lane, C.lanes = the same the other way round (by point of that half). */
function crossOver(T) {
  for (const D of T.cuts) {
    if (D.avenue || T.def.toy) continue;
    for (const C of T.cuts) {
      if (!C.avenue || C.base !== -1 || C.closed) continue;
      D.pts.forEach((p, j) => {
        let [best, far] = [-1, 30];
        C.pts.forEach((q, i) => {
          const d = Math.hypot(q.x - p.x, q.z - p.z);
          if (d < far) [best, far] = [i, d];
        });
        if (best < 0) return;
        if (far < C.half + 10) p.over = [C.k, best];
        C.lanes ||= [];
        for (let i = Math.max(0, best - 3); i <= Math.min(C.N - 1, best + 3); i++) {
          const was = C.lanes[i];
          if (!was || far < was[2]) C.lanes[i] = [D.k, j, far];
        }
      });
    }
  }
}

const within = (L, x, z) => {
  let on = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++) {
    const [a, b] = [L[i], L[j]];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on;
  }
  return on;
};
/** The other halves of divided roads and the roads they run beside know each other: mate[i] = the point of the base beside point i of the cut, mates[i] = the other way round (−1 = none),
 *  off[i] = how far away the middle of the other half is beside point i of the base. p.soft = open country: one may cross over here. */
function marry(T, def) {
  const list = def.land?.town;
  const town = (s) => !!list && +list[Math.max(0, Math.min(list.length - 1, Math.round((s / T.len) * (list.length - 1))))] > 0; // prettier-ignore
  for (const C of T.cuts) {
    if (!C.avenue) continue;
    if (C.fork) {
      for (const p of C.pts) p.town = false;
      continue;
    }
    const D = T.cuts[C.base];
    const base = D ? D.pts : T.pts;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    // the nearest point of a line, never backwards; it looks a little ahead, because round an island the nearest is not always the next
    const onwards = (line, from, p) => {
      let best = from;
      for (let k = from + 1; k < line.length && k < best + 16; k++)
        if (dist(line[k], p) <= dist(line[best], p)) best = k;
      return best;
    };
    let j = D ? 0 : Math.max(0, Math.round((C.from - 40) / T.ds));
    C.mate = [];
    C.mates = new Int32Array(base.length).fill(-1);
    C.off = new Float32Array(base.length);
    C.pts.forEach((p, i) => {
      j = onwards(base, j, p);
      C.mate.push(j);
    });
    for (let i = 0, k = C.mate[0]; k <= C.mate.at(-1); k++) {
      i = onwards(C.pts, i, base[k]);
      C.mates[k] = i;
      const [p, q] = [base[k], C.pts[i]];
      // where the line straight to the left of the base meets the other middle
      const side = -((q.x - p.x) * p.rx + (q.z - p.z) * p.rz);
      const on = (q.x - p.x) * p.tx + (q.z - p.z) * p.tz;
      C.off[k] = side + (on * Math.sin(p.th - q.th)) / Math.max(0.3, Math.cos(p.th - q.th));
    }
    // where they part, or come together again, without a roundabout both are still one strip of asphalt
    const apart = C.mate.map((k) => C.off[k] > 2 * C.half - 1);
    if (!C.rings[0]) C.gate1 = C.pts[Math.max(0, apart.indexOf(true))].s;
    if (!C.rings[1]) C.gate2 = C.pts[apart.lastIndexOf(true)].s;
    C.pts.forEach((p, i) => {
      p.town = D ? false : town(base[C.mate[i]].s);
      const ring = C.rings.some((g) => g && Math.hypot(p.x - g.x, p.z - g.z) < g.r + 3);
      const island = (def.land?.rounds || []).some(([x, z, , r]) => Math.hypot(p.x - x, p.z - z) < r + 3);
      p.soft = !p.town && !ring && !island && !def.fast;
      // the kerb of the strip runs straight on past the corners of a junction
      const m = base[C.mate[i]];
      const free = !C.rings.some((g) => g && Math.hypot(p.x - g.x, p.z - g.z) < g.r + 26);
      if (free && C.off[C.mate[i]] > 2 * C.half + 1) m.ex[0] = 0;
      if (def.fast) {
        // a motorway has a barrier in the middle
        p.wall = [C.half + 1.4, C.half + 1];
        base[C.mate[i]].wall = [C.half + 1, base[C.mate[i]].wall[1]];
      }
      if (!p.town) return;
      // one railing stands on the strip, or one on each side of a wide one
      const room = Math.max(0.8, Math.min(2, (C.off[C.mate[i]] - 2 * C.half) / 2 - 1));
      p.wall[1] = C.half + room;
      if (m.wall[0] < 90) m.wall[0] = Math.min(m.wall[0], C.half + room);
    });
  }
}
