// A city street on the map of a real place: pavements, the planted strip between the two roadways of an avenue, arcades with shops, lamps,
// terraced blocks of flats in pale stone, and a school yard where a race can end. What stands where follows the map; how it looks is made by rule.
// c = the workshop of land.js (buildLand): its helpers, the points P of the road, town[i] (0 country, 1 street, 2 street with a planted strip,
// 3 main street) and gap[i] (metres to the middle of the roadway on the other side of the strip). Every mesh is made on flat ground, as in land.js.
import { face, block, level, ears } from "./land.js";
const UP = [0, 1, 0],
  hyp = Math.hypot,
  STONE = [
    [1, 1, 1],
    [1, 0.97, 0.9],
    [0.97, 0.95, 0.92],
    [1, 0.94, 0.84],
    [0.93, 0.92, 0.9],
  ],
  STEEL = [0.2, 0.22, 0.24],
  TILE = [0.8, 0.78, 0.75],
  LAWN = [0.95, 0.9, 0.62];
/** Raise what was added to a mesh since vertex i (triangles share their corners: each only once). */
const lift = (mb, i, y) => {
  for (const q of new Set(mb.v.slice(i))) q.p[1] += y;
};
/** Where the fronts of the shops stand, in metres from the middle of the race road: columns, glass, and the back of the roof. */
const COLUMN = 5,
  GLASS = 8.2,
  BACK = 12.6,
  HIGH = 4.2;

export function cityStreet(c, parked) {
  const { T, M, P, N, h, at, town, gap, taken, onPad, nearRing, piece, rnd, shade, plant, tree, KIND, polys, lit } = c,
    pave = { r: 0 };
  // on which metres does a big house stand close behind the right-hand pavement? there the main street has its arcade
  const built = new Uint8Array(N);
  M.houses.forEach((a, n) => {
    const L = polys[n];
    if (!/flats|public/.test(a[0])) return;
    for (const [x, z] of L) {
      const q = T.locate(x, z);
      if (q.d > 0 && q.d < 34 && town[q.i] === 3 && hyp(q.p.x - x, q.p.z - z) < 40)
        for (let k = -11; k <= 11; k++) if (P[q.i + k]) built[q.i + k] = 1;
    }
  });
  const bay = (p, e, r) => M.bays.some(([s, o]) => o === e && Math.abs(s - p.s) < r),
    free = (p, d, more = 1) => {
      const [x, , z] = at(p, d);
      return !taken(x, z, more) && !onPad({ x, z });
    };
  const shops = P.map(
      (p, i) =>
        !!(
          built[i] &&
          town[i] === 3 &&
          !nearRing(p) &&
          p.s < T.goal - 60 &&
          p.ex[1] < 0.2 &&
          !bay(p, 1, 23) &&
          [7, 11, 16].every((d) => free(p, h + d - 6, 1.5))
        ),
    ),
    seg = [];
  for (let i = 0; i < N; i++)
    if (shops[i]) {
      let j = i;
      while (j + 1 < N && shops[j + 1]) j++;
      if (P[j].s - P[i].s > 12) seg.push([i, j]);
      i = j + 1;
    }
  const arcade = new Uint8Array(N);
  for (const [a, b] of seg) arcade.fill(1, a, b + 1);
  const strip = (i, d0, d1, y, skin, col, y1 = y) => {
      const p = P[i],
        q = P[i + 1];
      face(piece(p).built, at(p, d0, y), at(q, d0, y), at(q, d1, y1), at(p, d1, y1), UP, skin, col);
    },
    up = (i, d0, d1, y0, y1, skin, n, col, mesh = "built") => {
      const p = P[i],
        q = P[i + 1];
      face(
        piece(p)[mesh],
        at(p, d0, y0),
        at(q, d1, y0),
        at(q, d1, y1),
        at(p, d0, y1),
        [p.rx * n, 0, p.rz * n],
        skin,
        col,
      );
    };
  const lamp = (p, d, e, two) => {
    const [x, , z] = at(p, d),
      r = [p.rx * e, p.rz * e],
      k = [0.36, 0.38, 0.38];
    level(piece(p).solid, x, z, (mb) => {
      mb.cyl(x, 4.2, z, 0.1, 8.4, k, "y", 0.07, 6).box(x, 0, z, 0.2, 0.9, 0.2, k);
      for (const f of two ? [1, -1] : [1]) {
        const Q = (t, w) => [
          x + r[0] * f * t + p.tx * w,
          8.3 + Math.sin(Math.min(1, t / 2.2) * 1.57) * 0.8,
          z + r[1] * f * t + p.tz * w,
        ];
        for (let j = 0; j < 4; j++) {
          const a = j * 0.65,
            b = a + 0.65;
          for (const n of [1, -1]) {
            const w = j === 3 ? 0.16 : 0.05;
            mb.quad(Q(a, -w), Q(b, -w), Q(b, w), Q(a, w), k, null, [0, n, 0]);
            const s = (q) => [q[0], q[1] - 0.1, q[2]];
            mb.quad(Q(a, 0), Q(b, 0), s(Q(b, 0)), s(Q(a, 0)), k, null, [p.tx * n, 0, p.tz * n]);
          }
        }
      }
    });
  };
  const bench = (p, d, e) => {
    const [x, , z] = at(p, d),
      m = piece(p),
      n = [p.rx * e, p.rz * e];
    level(m.close, x, z, (mb) => {
      const W = [0.5, 0.33, 0.19];
      for (const t of [-0.75, 0.75]) block(mb, x + p.tx * t, 0.18, z + p.tz * t, 0.24, 0.4, 0.05, p.th, "plain", STEEL);
      block(mb, x, 0.58, z, 0.26, 0.07, 0.95, p.th, "plain", W);
      block(mb, x - n[0] * 0.28, 0.72, z - n[1] * 0.28, 0.04, 0.4, 0.95, p.th, "plain", W);
    });
  };
  const bush = (p, d, s, red) => {
    const [x, , z] = at(p, d),
      m = piece(p),
      i = m.leaf.v.length;
    tree(m.leaf, "bush", x, z, KIND.bush * s, 1);
    for (let k = i; k < m.leaf.v.length; k++) m.leaf.v[k].c = red ? [0.95, 0.42, 0.36] : [0.72, 1.25, 0.6];
  };
  const grow = (p, d, kind, s, y = 0) => {
    const [x, , z] = at(p, d),
      m = piece(p),
      S = KIND[kind] * s,
      i = m.leaf.v.length;
    tree(m.leaf, kind, x, z, S, 0.9 + rnd(x, z) * 0.2);
    if (y) lift(m.leaf, i, y);
    else shade(m.dark, x, z, S * 0.16, S * 0.34, S * 0.14);
  };
  // where the other roadway is driven on it is wider, and the strip between them reaches up to the roundabout
  const avenue = P.map((p) => T.cuts.find((C) => C.avenue && p.s > C.from && p.s < C.to));
  const other = (i) => (avenue[i] ? avenue[i].half + 0.5 : 3.3);
  const close = (i) => avenue[i]?.rings.some((g) => hyp(P[i].x - g.x, P[i].z - g.z) < g.r + 12);
  const wide = (i) => (gap[i] ? gap[i] - other(i) - h - 0.3 : 0); // of the planted strip
  for (let i = 0; i < N - 1; i++) {
    const p = P[i],
      q = P[i + 1],
      k = town[i];
    if (!k || p.s > T.goal - 4) continue;
    const ring = nearRing(p),
      pad = onPad(p),
      n = Math.round(p.s / T.ds);
    // ---- the right-hand side: pavement, then shops, or a hedge and a lawn
    if (!ring && !pad && free(p, h + p.ex[1] + 3, 1) && free(q, h + q.ex[1] + 3, 1)) {
      const a = h + p.ex[1] + (bay(p, 1, 20.5) ? 3.6 : 0.5),
        end = arcade[i] ? h + GLASS : h + 6.4;
      if (a < end) strip(i, a, end, 0.18, "paving", TILE);
      if (!arcade[i]) {
        up(i, end, end, -0.6, 0.18, "concrete", 1);
        if (free(p, h + 7.5) && p.ex[1] < 0.2) {
          up(i, end, end, 0.18, 0.85, "hedge", -1);
          strip(i, end, end + 0.7, 0.85, "hedge");
          up(i, end + 0.7, end + 0.7, -0.3, 0.85, "hedge", 1);
        }
      }
      if (n % 3 === 0 && p.ex[1] < 0.2) {
        const [x, , z] = at(p, h + 2.75);
        level(piece(p).close, x, z, (mb) => {
          block(mb, x, 0.18, z, 0.07, 0.8, 0.07, p.th, "plain", STEEL);
          block(mb, x, 0.82, z, 0.075, 0.08, 0.075, p.th, "plain", [0.85, 0.85, 0.82]);
        });
      }
      if (n % 14 === 3) lamp(p, h + 3.5, -1);
      if (n % 7 === 0 && n % 14 !== 0 && !bay(p, 1, 24))
        grow(p, h + 3.7, k === 3 ? "oak" : "shady", 0.42 + rnd(i, 3) * 0.1);
      if (n % 28 === 10 && !bay(p, 1, 24)) bench(p, h + 4.4, -1);
    }
    // ---- the left-hand side: the planted strip of an avenue, or a pavement
    const w = wide(i),
      w2 = wide(i + 1);
    if (w > 3 && w2 > 3 && !(avenue[i] ? close(i) || close(i + 1) : ring) && !pad) {
      const mid = h + 0.3 + w / 2;
      if (!free(p, -mid, 0.6) || !free(q, -mid, 0.6)) continue;
      const D = (u, z = w) => -(h + 0.3 + u * z),
        S = (u0, u1, y, skin, col) => {
          const b = piece(p).built;
          face(b, at(p, D(u0), y), at(q, D(u0, w2), y), at(q, D(u1, w2), y), at(p, D(u1), y), UP, skin, col);
        },
        main = k === 3 && w > 8,
        walk = 1.8 / w;
      if (main) {
        S(0, 0.5 - walk, 0.2, "grass", LAWN);
        S(0.5 - walk, 0.5 + walk, 0.21, "paving", [0.9, 0.86, 0.79]);
        S(0.5 + walk, 1, 0.2, "grass", LAWN);
      } else S(0, 1, 0.2, "grass", LAWN);
      up(i, D(1), D(1, w2), -0.2, 0.2, "concrete", -1);
      // the low fence behind the kerb, and one at the other roadway
      if (main)
        for (const u of [2.1, w - 0.9]) {
          const a = -(h + 0.3 + u),
            b = u < 3 ? a : -(h + 0.3 + w2 - 0.9);
          const G = [0.2, 0.27, 0.22];
          for (const [y0, y1] of [
            [0.34, 0.39],
            [0.68, 0.72],
            [1.04, 1.12],
          ])
            up(i, a, b, y0, y1, "plain", 1, G, y0 > 1 ? "built" : "close");
          const [x, , z] = at(p, a);
          level(piece(p).close, x, z, (mb) => {
            const r = [p.rx * 0.03, p.rz * 0.03];
            for (const t of [0, 0.5, 1, 1.5])
              face(
                mb,
                [x + p.tx * t, 0.2, z + p.tz * t],
                [x + p.tx * (t + (t ? 0.04 : 0.09)), 0.2, z + p.tz * (t + (t ? 0.04 : 0.09))],
                [x + p.tx * (t + (t ? 0.04 : 0.09)), 1.08, z + p.tz * (t + (t ? 0.04 : 0.09))],
                [x + p.tx * t, 1.08, z + p.tz * t],
                [p.rx, 0, p.rz],
                "plain",
                G,
              );
          });
        }
      else if (n % 2 === 0) {
        const [x, , z] = at(p, -(h + 2.4));
        level(piece(p).close, x, z, (mb) => block(mb, x, 0.2, z, 0.06, 0.7, 0.06, p.th, "plain", [0.9, 0.9, 0.87]));
      }
      if (main) {
        for (const [u, s] of [
          [1.2, 0.2],
          [2.9, 0.27],
          [w - 1.9, 0.26],
        ])
          if (rnd(i, u) < 0.62) bush(p, -(h + 0.3 + u), s + rnd(i, u + 7) * 0.09, Math.floor(p.s / 14 + u) % 3 === 0);
        if (n % 14 === 5) bench(p, -(mid - 2.2), -1);
        if (n % 14 === 12) bench(p, -(mid + 2.2), 1);
      } else if (rnd(i, 8) < 0.3) bush(p, -(h + 1.4 + rnd(i, 9) * (w - 2)), 0.24 + rnd(i, 10) * 0.14, false);
      if (n % 5 === 2)
        grow(
          p,
          -(mid + (n % 10 === 2 ? 3 : -3) * Math.min(1, w / 11)),
          ["oak", "shady", "oak", "acacia"][Math.floor(rnd(i, 4) * 4)],
          0.42 + rnd(i, 5) * 0.16,
        );
      if (n % 16 === 8) lamp(p, -(h + 1.4), 1, false);
      if (n % 16 === 0) lamp(p, -(h + w - 0.5), -1, false);
      // cars parked along the far side, and the pavement there
      const o = -(gap[i] + other(i));
      if (free(p, o - 3, 0.2) && free(q, o - 3, 0.2)) {
        strip(i, o, o - 3.4, 0.14, "paving", TILE);
        up(i, o, o, -0.05, 0.14, "concrete", 1);
        if (k === 3 && !avenue[i] && n % 3 === 0 && rnd(i, 21) < 0.55) {
          const [x, , z] = at(p, o + 1.15);
          parked(piece(p), x, z, p.th + Math.PI, n);
        }
        if (n % 8 === 6) grow(p, o - 2.6, "oak", 0.44);
      }
    } else if (!gap[i] && !ring && !pad && free(p, -(h + p.ex[0] + 3), 1) && free(q, -(h + q.ex[0] + 3), 1)) {
      const a = h + p.ex[0] + (bay(p, -1, 20.5) ? 3.6 : 0.5),
        end = h + 6;
      if (a < end) strip(i, -a, -end, 0.18, "paving", TILE);
      up(i, -end, -end, -0.6, 0.18, "concrete", -1);
      if (n % 14 === 10) lamp(p, -(h + 3.4), 1);
      if (n % 7 === 3) grow(p, -(h + 3.8), "shady", 0.4);
    }
  }
  // zebra crossings: before and after every roundabout, where the pavements meet
  const spots = [];
  for (let i = 8; i < N - 8; i++)
    if (town[i] && nearRing(P[i]) !== nearRing(P[i + 1])) {
      const q = P[nearRing(P[i]) ? i + 4 : i - 3];
      if (town[q ? i : 0] && !spots.some((s) => Math.abs(s - q.s) < 30)) spots.push(q.s);
    }
  for (const [a, b] of seg) if (P[b].s - P[a].s > 120) spots.push((P[a].s + P[b].s) / 2);
  for (const s of spots) {
    if (s > T.goal - 40 || lit.some((o) => Math.abs(o - s) < 40)) continue;
    const p = T.on(s),
      cs = Math.cos(p.th),
      sn = Math.sin(p.th),
      mb = piece(T.at(p.s)).solid;
    for (let u = -h + 0.7; u < h - 0.8; u += 1.15)
      mb.quad(
        ...[
          [u, -1.8],
          [u + 0.6, -1.8],
          [u + 0.6, 1.8],
          [u, 1.8],
        ].map(([a, t]) => [p.x - a * cs + t * sn, 0.05, p.z + a * sn + t * cs]),
        [0.83, 0.82, 0.77],
        null,
        UP,
      );
  }
  // ---- arcades: stone columns, a band with the names of the shops, lit windows behind, and a planted terrace on the roof
  T.arcade = seg.reduce((s, [a, b]) => s + P[b].s - P[a].s, 0);
  let shop = 0;
  for (const [a, b] of seg)
    for (let i = a; i < b; i += 2) {
      const j = Math.min(b, i + 2),
        p = P[i],
        q = P[j],
        m = piece(p),
        mb = m.built,
        Q = (o, d, y) => at(o, h + d, y),
        n = [-p.rx, 0, -p.rz],
        tone = STONE[Math.floor(a / 9) % 5];
      if (i % 4 === a % 4) shop++;
      const k = Math.floor(rnd(shop, a) * 3),
        name = "name" + ((shop + a) % 8);
      face(mb, Q(p, GLASS, 0.18), Q(q, GLASS, 0.18), Q(q, GLASS, 3.5), Q(p, GLASS, 3.5), n, "shop" + "ABC"[k]);
      face(mb, Q(p, GLASS, 3.5), Q(q, GLASS, 3.5), Q(q, GLASS, HIGH), Q(p, GLASS, HIGH), n, "ashlar", tone);
      face(
        mb,
        Q(p, COLUMN, 3.2),
        Q(q, COLUMN, 3.2),
        Q(q, COLUMN, HIGH + 0.75),
        Q(p, COLUMN, HIGH + 0.75),
        n,
        "ashlar",
        tone,
      );
      face(
        mb,
        Q(p, COLUMN, 3.2),
        Q(q, COLUMN, 3.2),
        Q(q, GLASS, 3.5),
        Q(p, GLASS, 3.5),
        [0, -1, 0],
        "blank",
        [0.8, 0.78, 0.74],
      );
      face(
        mb,
        Q(p, COLUMN + 0.35, HIGH + 0.75),
        Q(q, COLUMN + 0.35, HIGH + 0.75),
        Q(q, COLUMN, HIGH + 0.75),
        Q(p, COLUMN, HIGH + 0.75),
        UP,
        "ashlar",
        tone,
      );
      face(mb, Q(p, COLUMN + 0.35, HIGH), Q(q, COLUMN + 0.35, HIGH), Q(q, BACK, HIGH), Q(p, BACK, HIGH), UP, "paving");
      face(
        mb,
        Q(p, COLUMN + 0.4, HIGH + 0.6),
        Q(q, COLUMN + 0.4, HIGH + 0.6),
        Q(q, COLUMN + 1.3, HIGH + 1.15),
        Q(p, COLUMN + 1.3, HIGH + 1.15),
        [n[0] * 0.6, 0.8, n[2] * 0.6],
        "hedge",
      );
      face(
        mb,
        Q(p, COLUMN + 1.3, HIGH + 1.15),
        Q(q, COLUMN + 1.3, HIGH + 1.15),
        Q(q, COLUMN + 1.35, HIGH),
        Q(p, COLUMN + 1.35, HIGH),
        [-n[0], 0, -n[2]],
        "hedge",
      );
      if (i % 4 === a % 4) {
        const f = (u, y) => {
          const x = at(p, h + COLUMN - 0.05, y);
          return [x[0] + p.tx * u, y, x[2] + p.tz * u];
        };
        face(mb, f(3.7, 3.35), f(0.5, 3.35), f(0.5, 4.15), f(3.7, 4.15), n, name);
        const [x, , z] = at(p, h + COLUMN + 0.25);
        block(mb, x, 0.18, z, 0.3, 3.1, 0.3, p.th, "ashlar", tone);
        if (rnd(i, 31) < 0.5)
          grow(p, h + COLUMN + 2.6, rnd(i, 32) < 0.5 ? "bush" : "cypress", rnd(i, 32) < 0.5 ? 0.45 : 0.16, HIGH);
        if (rnd(i, 33) < 0.3) {
          const [X, , Z] = at(p, h + COLUMN + 1.6);
          level(m.solid, X, Z, (s) => {
            s.cyl(X, 0.9, Z, 0.42, 0.05, [0.5, 0.36, 0.22], "y", 0.42, 10).cyl(
              X,
              0.55,
              Z,
              0.04,
              0.7,
              STEEL,
              "y",
              0.04,
              5,
            );
            for (const t of [-0.75, 0.75]) s.box(X + p.tx * t, 0.18, Z + p.tz * t, 0.2, 0.45, 0.2, [0.62, 0.2, 0.14]);
          });
        }
      }
      for (const [o, s] of [
        [i === a ? p : null, -1],
        [j === b ? q : null, 1],
      ])
        if (o) {
          const N2 = [o.tx * s, 0, o.tz * s];
          face(mb, Q(o, GLASS, 0), Q(o, BACK, 0), Q(o, BACK, HIGH), Q(o, GLASS, HIGH), N2, "ashlar", tone);
          face(
            mb,
            Q(o, COLUMN, 3.2),
            Q(o, BACK, 3.2),
            Q(o, BACK, HIGH + 0.75),
            Q(o, COLUMN, HIGH + 0.75),
            N2,
            "ashlar",
            tone,
          );
        }
      face(mb, Q(p, BACK, 0), Q(q, BACK, 0), Q(q, BACK, HIGH), Q(p, BACK, HIGH), [p.rx, 0, p.rz], "ashlar", tone);
    }
}

/** A block of flats (its upper floors step back from the street, one terrace above the other) or a part of the school. */
export function cityHouse(c, { L, E, tris, cx, cz, q, m, floors, kind, seed, area }) {
  if (area < 9) return;
  const { R, rnd, shade, plant, tree, KIND } = c,
    school = kind === "school",
    close = q.d < 130,
    fine = q.d < 75,
    main = c.town[Math.round(q.p.s / c.T.ds)] === 3 && q.d < 60;
  const n = floors || (school ? (area > 350 ? 3 : 2) : area < 260 ? 4 : (main ? 6 : 5) + Math.floor(rnd(seed, 3) * 3)),
    tint = school ? [1, 1, 1] : STONE[Math.floor(rnd(seed, 1) * 5)],
    low = Math.min(...L.map(([x, z]) => R.groundAt(x, z))),
    sink = Math.max(0, R.groundAt(cx, cz) - low) + 0.3;
  // towards the street: the floors shrink away from it
  const l = hyp(q.p.x - cx, q.p.z - cz) || 1,
    f = [(q.p.x - cx) / l, (q.p.z - cz) / l],
    U = L.map(([x, z]) => (x - cx) * f[0] + (z - cz) * f[1]),
    lo = Math.min(...U),
    deep = Math.max(...U) - lo,
    back = [cx + f[0] * lo, cz + f[1] * lo],
    first = school ? 99 : Math.max(2, n - 4 + Math.floor(rnd(seed, 6) * 2)),
    step = Math.min(2.3, deep * 0.12),
    size = (k) => Math.max(0.45, 1 - (Math.max(0, k - first + 1) * step) / deep),
    rough = [],
    ring = (k) => {
      const s = size(k);
      return L.map(([x, z]) => [back[0] + (x - back[0]) * s, back[1] + (z - back[1]) * s]);
    };
  L.forEach((p) => {
    if (!rough.length || hyp(p[0] - rough.at(-1)[0], p[1] - rough.at(-1)[1]) > 4.5) rough.push(p);
  });
  if (rough.length < 4) rough.splice(0, 9, ...L);
  const coarse = {
    E: rough.map((p, i) => {
      const b = rough[(i + 1) % rough.length];
      return [p, b, hyp(b[0] - p[0], b[1] - p[1])];
    }),
    tris: ears(rough),
  }; // from afar: fewer corners, and steps of two floors
  for (const [mb0, near] of close
    ? [
        [m.close, true],
        [m.afar, false],
      ]
    : [[m.built, false]])
    level(mb0, cx, cz, (mb) => {
      const O = near ? { L, E, tris } : { L: rough, ...coarse },
        even = (k) => size(near || k < first ? k : k + ((k - first) % 2 ? 0 : 1));
      const wall = (A, B, y0, y1, l, k, col) =>
        face(
          mb,
          [A[0], y0, A[1]],
          [B[0], y0, B[1]],
          [B[0], y1, B[1]],
          [A[0], y1, A[1]],
          [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l],
          k,
          col,
        );
      if (sink > 0.35) O.E.forEach(([A, B, l]) => l > 0.3 && wall(A, B, -sink, 0, l, "concrete", [0.85, 0.83, 0.8]));
      let k = 0;
      while (k < n) {
        const S = even(k),
          G = O.L.map(([x, z]) => [back[0] + (x - back[0]) * S, back[1] + (z - back[1]) * S]);
        let up = 1;
        if (!near) while (k + up < n && up < 3 && even(k + up) === S) up++;
        const y0 = k * 3,
          y1 = (k + up) * 3;
        O.E.forEach(([, , l0], i) => {
          const A = G[i],
            B = G[(i + 1) % G.length],
            l = l0 * S;
          if (l < 0.3) return;
          const front = ((B[1] - A[1]) * f[0] - (B[0] - A[0]) * f[1]) / l,
            bays = near ? Math.max(1, Math.round(l / 4.6)) : Math.max(1, Math.round(l / 13));
          for (let b = 0; b < bays; b++) {
            const P = (t) => [A[0] + ((B[0] - A[0]) * t) / bays, A[1] + ((B[1] - A[1]) * t) / bays],
              r = rnd(seed + i * 7 + b * 3, school ? k + 5 : 5),
              w = l / bays,
              skin =
                w < 2.2
                  ? school
                    ? "white"
                    : "ashlar"
                  : school
                    ? r < 0.45
                      ? "clad"
                      : "white"
                    : !near
                      ? "tower"
                      : front > 0.3
                        ? r < 0.6
                          ? "loggia"
                          : r < 0.82
                            ? "salon"
                            : "stone"
                        : r < 0.3
                          ? "loggia"
                          : r < 0.85
                            ? "stone"
                            : "ashlar";
            wall(P(b), P(b + 1), y0, y1, w, skin === "white" && w < 2.2 ? "blank" : skin, tint);
          }
          // a terrace is left where the next floor stands back: glass along its edge
          if (k + up < n && even(k + up) < S && fine && front > -0.2 && l > 1) wall(A, B, y1, y1 + 1, l, "rail");
          else if (k + up >= n && near && l > 1) wall(A, B, y1, y1 + 0.7, l, school ? "blank" : "ashlar", tint);
        });
        if (k + up >= n || even(k + up) < S)
          for (let i = 0; i < O.tris.length; i += 3) {
            const [A, B, C] = [0, 1, 2].map((j) => G[O.tris[i + j]]),
              y = y1;
            face(
              mb,
              [A[0], y, A[1]],
              [B[0], y, B[1]],
              [C[0], y, C[1]],
              [C[0], y, C[1]],
              UP,
              k + up >= n ? "roof" : "paving",
            );
          }
        k += up;
      }
      if (!school && near) {
        const G = [cx * 0.3 + back[0] * 0.7, cz * 0.3 + back[1] * 0.7],
          yaw = Math.atan2(f[0], f[1]);
        block(mb, G[0], n * 3, G[1], 2.6, 2.6, 2.2, yaw, "ashlar", tint, "roof");
        for (const e of [-1, 1])
          block(
            mb,
            G[0] + f[1] * e * 4.4,
            n * 3,
            G[1] - f[0] * e * 4.4,
            0.75,
            1.1,
            0.75,
            yaw,
            "plain",
            [0.93, 0.93, 0.91],
          );
      }
    });
  if (fine && !school)
    for (let k = first; k < n; k++) {
      const G = ring(k - 1);
      let best = 0,
        b = 0;
      G.forEach((A, i) => {
        const B = G[(i + 1) % G.length],
          l = hyp(B[0] - A[0], B[1] - A[1]),
          s = (B[1] - A[1]) * f[0] - (B[0] - A[0]) * f[1];
        if (s > best) {
          best = s;
          b = i;
        }
      });
      const A = G[b],
        B = G[(b + 1) % G.length];
      for (const t of [0.15, 0.5, 0.85])
        if (rnd(seed + k, t * 20) < 0.7) {
          const x = A[0] + (B[0] - A[0]) * t - f[0] * 0.8,
            z = A[1] + (B[1] - A[1]) * t - f[1] * 0.8,
            i = m.leaf.v.length,
            g = R.groundAt(cx, cz) - R.groundAt(x, z);
          tree(m.leaf, "bush", x, z, KIND.bush * (0.28 + rnd(seed + k, t) * 0.22), 1);
          lift(m.leaf, i, k * 3 + g);
        }
    }
  if (close) {
    const r = Math.sqrt(area);
    shade(m.dark, cx, cz, Math.min(34, n * 3 * 1.1) + r * 0.45, r * 1.25, r * 0.62);
  }
  if (q.d < 200)
    for (let k = 0; k < 4; k++) {
      const a = rnd(seed, 20 + k) * 6.28,
        d = Math.sqrt(area) * 0.72 + 2 + rnd(seed, 30 + k) * 6;
      plant(
        ["oak", "shady", "cypress", "bush"][k],
        cx + Math.cos(a) * d,
        cz + Math.sin(a) * d,
        k === 3 ? 1 : 0.45 + rnd(seed, 40 + k) * 0.2,
        2.5,
      );
    }
}

/** The shopping centre that a short cut drives through: stone and glass outside; inside two rows of shops, a gallery with a rail, hanging signs and a strip of sky. */
export function mallHouse(c, { L, E, tris, cx, cz, m, area }) {
  const { T, at, rnd, inside, shade, R } = c,
    C = T.cuts.find((o) => o.hall),
    [a, b] = C.hall,
    W = C.half + C.verge + 1,
    TOP = 10,
    DOOR = 6.4,
    CEIL = 8.2,
    poly = [0, ...L.flat()],
    isIn = (q) => inside(q[0], q[2], poly),
    way = C.pts.filter((p) => p.s - C.s0 > a - 26 && p.s - C.s0 < b + 26),
    off = (x, z) => Math.min(...way.map((p) => hyp(p.x - x, p.z - z))),
    sink = Math.max(0, R.groundAt(cx, cz) - Math.min(...L.map(([x, z]) => R.groundAt(x, z)))) + 0.3,
    name = c.sign("קניון מור", "w"),
    WARM = [1, 0.95, 0.86];
  level(m.built, cx, cz, (mb) => {
    const wall = (A, B, y0, y1, n, k, col) =>
      face(mb, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], n, k, col);
    E.forEach(([A, B, l], i) => {
      if (l < 0.3) return;
      const n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l],
        P = (t) => [A[0] + ((B[0] - A[0]) * t) / l, A[1] + ((B[1] - A[1]) * t) / l],
        steps = Math.max(1, Math.round(l)),
        open = Array.from({ length: steps }, (_, k) => off(...P(((k + 0.5) * l) / steps)) < W);
      wall(A, B, -sink, 0, n, "concrete", [0.8, 0.78, 0.74]);
      for (let k = 0; k < steps;) {
        let j = k;
        while (j < steps && open[j] === open[k]) j++;
        const t0 = (k * l) / steps,
          t1 = (j * l) / steps,
          w = t1 - t0;
        if (open[k]) {
          wall(P(t0), P(t1), DOOR, TOP, n, "plain", [0.2, 0.25, 0.28]);
          wall(
            P(t0),
            P(t1),
            DOOR,
            TOP,
            n.map((v) => -v),
            "blank",
            [0.7, 0.67, 0.6],
          );
          for (const t of [t0, t1]) {
            const q = P(t);
            block(
              mb,
              q[0] + n[0] * 0.2,
              0,
              q[1] + n[2] * 0.2,
              0.45,
              TOP + 0.4,
              0.45,
              Math.atan2(n[0], n[2]),
              "ashlar",
              WARM,
            );
          }
          if (name && w > 6) {
            const q = P((t0 + t1) / 2),
              X = (u, y) => [q[0] + n[0] * 0.3 - n[2] * u, y, q[1] + n[2] * 0.3 + n[0] * u];
            for (const e of [1, -1])
              if (e > 0) face(mb, X(4, DOOR + 0.3), X(-4, DOOR + 0.3), X(-4, TOP - 0.3), X(4, TOP - 0.3), n, name);
          }
        } else {
          const bays = Math.max(1, Math.round(w / 5));
          for (let q = 0; q < bays; q++) {
            const A2 = P(t0 + (w * q) / bays),
              B2 = P(t0 + (w * (q + 1)) / bays),
              r = rnd(i * 7 + q, 3),
              fit = w / bays > 2.6;
            wall(A2, B2, 0, 3.9, n, fit ? (r < 0.6 ? "shop" + "ABC"[Math.floor(r * 5)] : "ashlar") : "ashlar", WARM);
            wall(A2, B2, 3.9, 5, n, "plain", [0.45, 0.28, 0.17]);
            wall(A2, B2, 5, TOP, n, fit && (q + i) % 3 === 0 ? "glass" : "ashlar", WARM);
          }
        }
        k = j;
      }
      wall(A, B, TOP, TOP + 0.7, n, "ashlar", WARM);
    });
    for (let i = 0; i < tris.length; i += 3) {
      const [A, B, D] = [0, 1, 2].map((j) => L[tris[i + j]]);
      face(mb, [A[0], TOP, A[1]], [B[0], TOP, B[1]], [D[0], TOP, D[1]], [D[0], TOP, D[1]], UP, "roof");
      face(
        mb,
        [A[0], CEIL + 1.1, A[1]],
        [B[0], CEIL + 1.1, B[1]],
        [D[0], CEIL + 1.1, D[1]],
        [D[0], CEIL + 1.1, D[1]],
        [0, -1, 0],
        "plain",
        [0.5, 0.47, 0.42],
      );
    }
    // inside
    for (let i = 0; i < C.N - 2; i += 2) {
      const p = C.pts[i],
        q = C.pts[i + 2],
        n = i >> 1,
        s = p.s - C.s0;
      if (s < a - 14 || s > b + 14) continue;
      const Q = (o, d, y) => at(o, d, y),
        some = [-W, 0, W].some((d) => isIn(at(p, d)) && isIn(at(q, d))),
        under = [-W, 0, W].every((d) => isIn(at(p, d)) && isIn(at(q, d)));
      if (some) {
        for (const [d0, d1, col] of [
          [-W, -C.half + 0.4, [0.62, 0.58, 0.52]],
          [-C.half + 0.4, C.half - 0.4, [0.86, 0.82, 0.75]],
          [C.half - 0.4, W, [0.62, 0.58, 0.52]],
        ])
          face(mb, Q(p, d0, 0.07), Q(q, d0, 0.07), Q(q, d1, 0.07), Q(p, d1, 0.07), UP, "paving", col);
        if (under)
          for (const e of [-1, 1])
            face(
              mb,
              Q(p, e * 1.5, CEIL),
              Q(q, e * 1.5, CEIL),
              Q(q, e * W, CEIL),
              Q(p, e * W, CEIL),
              [0, -1, 0],
              "blank",
              [0.74, 0.71, 0.66],
            );
        if (under)
          for (const e of [-1, 1])
            face(
              mb,
              Q(p, e * 1.5, CEIL),
              Q(q, e * 1.5, CEIL),
              Q(q, 0, CEIL + 1),
              Q(p, 0, CEIL + 1),
              [-p.rx * e * 0.5, -0.8, -p.rz * e * 0.5],
              "plain",
              n % 2 ? [1, 1, 1] : [0.93, 0.97, 1],
            );
      }
      for (const e of [-1, 1]) {
        if (!isIn(at(p, e * W)) || !isIn(at(q, e * W))) continue;
        const N2 = [-p.rx * e, 0, -p.rz * e],
          F = (d, y0, y1, k, col, d1 = d) =>
            face(mb, Q(p, e * d, y0), Q(q, e * d, y0), Q(q, e * d1, y1), Q(p, e * d1, y1), N2, k, col),
          G = W - 1.3;
        F(W, 0, 3.4, "shop" + "ABC"[Math.floor(rnd(n + e * 9, 41) * 3)], [1.1, 1.08, 1]);
        F(W, 3.4, 4.2, "plain", [0.3, 0.2, 0.14]);
        F(G, 4.1, 4.4, "plain", [0.86, 0.83, 0.77]);
        face(
          mb,
          Q(p, e * G, 4.1),
          Q(q, e * G, 4.1),
          Q(q, e * W, 4.1),
          Q(p, e * W, 4.1),
          [0, -1, 0],
          "plain",
          [0.95, 0.9, 0.78],
        );
        face(
          mb,
          Q(p, e * G, 4.4),
          Q(q, e * G, 4.4),
          Q(q, e * W, 4.4),
          Q(p, e * W, 4.4),
          UP,
          "paving",
          [0.7, 0.67, 0.6],
        );
        F(G, 4.4, 5.4, "rail");
        F(W, 4.4, 7.4, "shop" + "ABC"[Math.floor(rnd(n + e * 5, 42) * 3)], [0.95, 0.92, 0.85]);
        F(W, 7.4, CEIL, "blank", [0.8, 0.77, 0.7]);
        if (n % 2 === 0) {
          const o = (u, y) => {
            const x = at(p, e * (G - 0.02), y);
            return [x[0] + p.tx * u, y, x[2] + p.tz * u];
          };
          const l2 = e > 0 ? [3.4, 0.6] : [0.6, 3.4];
          face(
            mb,
            o(l2[0], 3.45),
            o(l2[1], 3.45),
            o(l2[1], 4.15),
            o(l2[0], 4.15),
            N2,
            "name" + ((n + (e > 0 ? 3 : 0)) % 8),
          );
        }
      }
      if (some && n % 4 === 1 && s > a + 8 && s < b - 8)
        for (const e of [1, -1]) {
          const X = (u, y) => at({ ...p, x: p.x - p.tx * 0.03 * e, z: p.z - p.tz * 0.03 * e }, u, y);
          face(
            mb,
            X(-2.2 * e, 5.7),
            X(2.2 * e, 5.7),
            X(2.2 * e, 6.8),
            X(-2.2 * e, 6.8),
            [-p.tx * e, 0, -p.tz * e],
            "name" + ((n >> 2) % 8),
          );
        }
    }
  });
  level(m.solid, cx, cz, (mb) => {
    for (const p of C.pts)
      if ((p.s - C.s0) % 8 < 2 && p.s - C.s0 > a + 4 && p.s - C.s0 < b - 4)
        for (const e of [-1, 1]) {
          const [x, , z] = at(p, e * 3);
          mb.cyl(x, 7.5, z, 0.03, 1.4, STEEL, "y", 0.03, 4).cyl(x, 6.7, z, 0.16, 0.36, [1, 0.86, 0.55], "y", 0.42, 10);
        }
  });
  const r = Math.sqrt(area);
  shade(m.dark, cx, cz, 11 + r * 0.45, r * 1.25, r * 0.62);
}

/** Where a big road passes below the race road: the mouth it runs into on each side, with the ground going on over it. */
export function portals(c) {
  const { R, M, home } = c,
    TONE = [0.95, 0.93, 0.9],
    DARK = [0.4, 0.39, 0.38],
    IN = 7;
  for (const [x, z, dx, dz, H, b0, b1] of M.under) {
    const backAt = (t) => b0 + ((b1 - b0) * (t + H)) / (2 * H),
      P = (t, d) => [x + dz * t - dx * d, z - dx * t - dz * d],
      low = R.groundAt(x, z),
      far = Math.max(...[-H, 0, H].map((t) => R.groundAt(...P(t, backAt(t))))) - low,
      top = Math.max(6.4, Math.min(8.5, far)),
      gate = Math.min(5.4, top - 1.2),
      m = home(x, z),
      n = [dx, 0, dz],
      Q = (t, y, d) => {
        const [a, b] = P(t, d);
        return [a, y, b];
      },
      r = [dz, 0, -dx],
      l = [-dz, 0, dx],
      piers =
        H > 9
          ? [
              [-H, -H + 1.2],
              [-0.5, 0.5],
              [H - 1.2, H],
            ]
          : [
              [-H, -H + 1.2],
              [H - 1.2, H],
            ];
    level(m.built, x, z, (mb) => {
      const wall = (t0, t1, y0, y1, d, col = TONE, skin = "concrete") =>
        face(mb, Q(t0, y0, d), Q(t1, y0, d), Q(t1, y1, d), Q(t0, y1, d), n, skin, col);
      for (let t = -H; t < H - 0.1; t += H / 2) wall(t, t + H / 2, gate, top + 0.9, 0);
      face(
        mb,
        Q(-H, top + 0.9, 0),
        Q(H, top + 0.9, 0),
        Q(H, top + 0.9, 0.5),
        Q(-H, top + 0.9, 0.5),
        UP,
        "concrete",
        TONE,
      );
      face(
        mb,
        Q(-H, top, 0.5),
        Q(H, top, 0.5),
        Q(H, top + 0.9, 0.5),
        Q(-H, top + 0.9, 0.5),
        [-dx, 0, -dz],
        "concrete",
        TONE,
      );
      for (const [a, b] of piers) {
        wall(a, b, 0, gate, 0);
        for (const [t, q] of [
          [a, l],
          [b, r],
        ])
          if (Math.abs(t) < H) face(mb, Q(t, 0, 0), Q(t, 0, IN), Q(t, gate, IN), Q(t, gate, 0), q, "concrete", DARK);
      }
      wall(-H, H, 0, gate, IN, [0.03, 0.03, 0.035], "plain");
      face(mb, Q(-H, gate, 0), Q(H, gate, 0), Q(H, gate, IN), Q(-H, gate, IN), [0, -1, 0], "concrete", DARK);
      for (const [t, q, back] of [
        [-H, l, b0],
        [H, r, b1],
      ])
        for (let d = 0; d < back - 0.1; d += back / 3) {
          const y = (d) => top + (far - top) * (d / back);
          face(
            mb,
            Q(t, 0, d),
            Q(t, 0, d + back / 3),
            Q(t, y(d + back / 3), d + back / 3),
            Q(t, y(d), d),
            q,
            "concrete",
            TONE,
          );
        }
    });
    // the top is the same ground as all around
    const V = [
        [-H, 0.3, top],
        [H, 0.3, top],
        [H, b1, far],
        [-H, b0, far],
      ].map(([t, d, y]) => {
        const [a, b] = P(t, d);
        return { p: [a, low + y - R.groundAt(a, b) + 0.02, b], n: UP, c: [1, 1, 1] };
      }),
      side = (a, b, q) => (b.p[0] - a.p[0]) * (q.p[2] - a.p[2]) - (b.p[2] - a.p[2]) * (q.p[0] - a.p[0]);
    for (const I of [
      [0, 1, 2],
      [0, 2, 3],
    ]) {
      const [a, b, q] = I.map((i) => V[i]);
      m.land.v.push(...(side(a, b, q) < 0 ? [a, b, q] : [a, q, b]));
    }
  }
}

/** The end of the race: the paved yard of a school, its classrooms ahead, benches, trees in boxes, a court with two hoops. */
export function schoolYard(c) {
  const { T, M, yard, E, home, pave, rnd, tree, KIND, shade, board, sign, parked } = c,
    [cx, , cz] = yard(0, 0),
    m = home(cx, cz),
    th = E.th,
    flat = (a) => [a[0], a[2]],
    put = (f, r, g) => {
      const [x, , z] = yard(f, r);
      level(m.built, x, z, (mb) => g(mb, x, z));
    },
    WOOD = [0.52, 0.35, 0.2];
  pave(
    [
      [-42, -8],
      [-32, -17],
      [20, -17],
      [20, 17],
      [-32, 17],
      [-42, 8],
    ]
      .map(([f, r]) => flat(yard(f, r)))
      .reverse(),
    0.07,
  );
  // light paving over the far half, with a picture of rings where the winner stops
  const tile = (f0, f1, r0, r1, y, skin, col) => {
    for (let f = f0; f < f1 - 0.1; f += 4)
      for (let r = r0; r < r1 - 0.1; r += 4) {
        const a = Math.min(f1, f + 4),
          b = Math.min(r1, r + 4);
        face(m.built, yard(f, r, y), yard(f, b, y), yard(a, b, y), yard(a, r, y), UP, skin, col);
      }
  };
  tile(2, 20, -17, 17, 0.1, "paving");
  tile(-30, 2, -17, -11, 0.1, "paving");
  tile(-30, 2, 11, 17, 0.1, "paving");
  // the main building across the end of the yard: two floors of white and boards, an entrance of glass, a roof that stands out
  put(26, 0, (mb) => {
    const X = (r, y, f = 0) => yard(22 + f, r, y),
      n = [-E.tx, 0, -E.tz];
    for (let k = -5; k < 5; k++)
      for (let s = 0; s < 3; s++) {
        const mid = k === -1 || k === 0,
          skin = mid ? (s < 2 ? "glass" : "clad") : (k + s + 20) % 3 === 0 ? "clad" : "white";
        face(
          mb,
          X(k * 4.4, s * 3.2),
          X((k + 1) * 4.4, s * 3.2),
          X((k + 1) * 4.4, (s + 1) * 3.2),
          X(k * 4.4, (s + 1) * 3.2),
          n,
          skin,
        );
      }
    for (const e of [-1, 1])
      for (let s = 0; s < 3; s++)
        for (let k = 0; k < 2; k++)
          face(
            mb,
            X(22 * e, s * 3.2, k * 5),
            X(22 * e, s * 3.2, k * 5 + 5),
            X(22 * e, (s + 1) * 3.2, k * 5 + 5),
            X(22 * e, (s + 1) * 3.2, k * 5),
            [E.rx * e, 0, E.rz * e],
            k ? "white" : "clad",
          );
    for (let k = -5; k < 5; k++)
      face(
        mb,
        X(k * 4.4, 0, 10),
        X((k + 1) * 4.4, 0, 10),
        X((k + 1) * 4.4, 9.6, 10),
        X(k * 4.4, 9.6, 10),
        [-n[0], 0, -n[2]],
        "blank",
      );
    face(mb, X(-23, 9.6, -1), X(23, 9.6, -1), X(23, 9.6, 11), X(-23, 9.6, 11), UP, "roof");
    face(mb, X(-23, 9.2, -1), X(23, 9.2, -1), X(23, 9.9, -1), X(-23, 9.9, -1), n, "plain", [0.36, 0.22, 0.14]);
    face(mb, X(-5, 3.1, -3), X(5, 3.1, -3), X(5, 3.1, 0), X(-5, 3.1, 0), UP, "roof");
    face(mb, X(-5, 2.9, -3), X(5, 2.9, -3), X(5, 3.2, -3), X(-5, 3.2, -3), n, "plain", [0.36, 0.22, 0.14]);
    for (const r of [-4.6, 4.6]) block(mb, ...X(r, 0, -2.7), 0.12, 2.9, 0.12, th, "plain", STEEL);
    const k = sign("בית ספר|אתגרי העתיד", "w");
    if (k) face(mb, X(-4.2, 3.5, -0.1), X(4.2, 3.5, -0.1), X(4.2, 6.5, -0.1), X(-4.2, 6.5, -0.1), n, k);
  });
  shade(m.dark, ...flat(yard(26, 0)), 14, 46, 8);
  for (const e of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const f = -28 + i * 8.6,
        r = e * 14.2;
      put(f, r, (mb, x, z) => {
        block(mb, x, 0.1, z, 1, 0.55, 1, th, "plain", [0.72, 0.7, 0.66]);
        for (const t of [-2.6, 2.6]) {
          const a = yard(f + t, r);
          block(mb, a[0], 0.45, a[2], 0.28, 0.09, 1, th, "plain", WOOD);
          for (const u of [-0.8, 0.8]) {
            const q = yard(f + t + u, r);
            block(mb, q[0], 0.1, q[2], 0.22, 0.36, 0.05, th, "plain", STEEL);
          }
        }
      });
      const [x, , z] = yard(f, r),
        S = KIND.shady * (0.32 + rnd(i, 5) * 0.08);
      tree(m.leaf, i % 2 ? "oak" : "shady", x, z, S, 1);
      shade(m.dark, x, z, S * 0.2, S * 0.4, S * 0.18);
    }
  // two hoops at the sides of the yard
  for (const e of [-1, 1])
    put(11, e * 11.5, (mb, x, z) => {
      const Q = (t, y, r) => yard(11 + t, e * (11.5 - r), y),
        n = [-E.rx * e, 0, -E.rz * e];
      block(mb, x, 0, z, 0.09, 3.2, 0.09, th, "plain", STEEL);
      face(
        mb,
        Q(-0.9, 2.8, 0.7),
        Q(0.9, 2.8, 0.7),
        Q(0.9, 3.9, 0.7),
        Q(-0.9, 3.9, 0.7),
        n,
        "plain",
        [0.93, 0.93, 0.92],
      );
      face(mb, Q(-0.3, 3, 0.72), Q(0.3, 3, 0.72), Q(0.3, 3.4, 0.72), Q(-0.3, 3.4, 0.72), n, "plain", [0.8, 0.2, 0.12]);
      const b = Q(0, 2.98, 1.05);
      block(mb, b[0], 2.98, b[2], 0.24, 0.05, 0.24, th, "plain", [0.88, 0.36, 0.08]);
    });
  board(T.goal - 40, 1, c.h + 3.4, "בית ספר|אתגרי העתיד", "w", 2.2);
}
