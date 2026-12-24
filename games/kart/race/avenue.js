// The roads beside the race road that may be driven on too, worked out from the compiled map:
//  - the other half of a divided road (land.gap = how far away its middle is): as wide as the race road and made the same way, so that the two are one road with a strip between
//    them. In open country one may cross the strip anywhere (soft); in a town there is a fence on it, and one changes sides at the roundabouts.
//  - forks (map.forks): another real road from one roundabout to a later one. It is divided itself, so it has another half of its own.
// Each is a "cut" (track.js): whatever is thrown, laid or aimed stays on its own side. base = the road it runs beside (-1 the race road, else the number of a cut).
const hyp = Math.hypot;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (u) => clamp(u, 0, 1) ** 2 * (3 - 2 * clamp(u, 0, 1));

export const AVENUE = {
  room: 15.6, // from middle to middle at least: two roads of 12 m and the strip between them
  bend: 18, // so many metres from a roundabout it turns straight towards the middle of the island
  least: 170, // a shorter stretch is not worth it
  hole: 100, // the map loses the other half at a junction: so many metres are filled in
  calm: 84, // metres to each side over which its distance is evened out in open country
  beside: 9.5, // a road that runs along closer to its edge than this is left out
  below: 150, // a road under a bridge of the race is drawn as it is for so many metres
  join: 21, // and what led into that road is led on as far as this
  part: 60, // where one road becomes two without a roundabout, over so many metres
};

/** A line of points as a road: length, place and direction at any metre. */
function measured(P) {
  const s = [0];
  for (let i = 1; i < P.length; i++) s.push(s[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = s.at(-1);
  /** The place m metres along the road, d metres to its left. */
  const place = (m, d = 0) => {
    let [lo, hi] = [1, s.length - 1];
    while (lo < hi) {
      const k = (lo + hi) >> 1;
      if (s[k] < m) lo = k + 1;
      else hi = k;
    }
    const i = lo;
    const u = clamp((m - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1);
    const way = (k) => {
      const [a, b] = [P[Math.max(0, k - 1)], P[Math.min(P.length - 1, k + 1)]];
      const l = hyp(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    const [a, b] = [way(i - 1), way(i)];
    const [tx, tz] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    const l = hyp(tx, tz) || 1;
    return [
      P[i - 1][0] + (P[i][0] - P[i - 1][0]) * u + (tz / l) * d,
      P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u - (tx / l) * d,
    ];
  };
  return { len, place };
}
/** The numbers of a list spread evenly over a road, as a function of metres. */
const spread = (list, len) => (m) =>
  +(list?.[clamp(Math.round((m / len) * (list.length - 1)), 0, list.length - 1)] || 0);

/** From a place straight to the edge of a roundabout. */
function mouth(g, [x, z]) {
  const l = hyp(x - g.x, z - g.z);
  const k = (g.r - 1) / l;
  const e = [g.x + (x - g.x) * k, g.z + (z - g.z) * k];
  return [e, [(e[0] + x) / 2, (e[1] + z) / 2]];
}

export function withAvenues(def) {
  const L = def.land;
  const forks = def.forks || [];
  if (!L || (!L.gap?.length && !forks.length)) return def;
  const road = measured(def.pts);
  const { len, place } = road;
  const town = spread(L.town, len);
  const rounds = L.rounds || [];

  /** The roundabout at m metres along the road, and where the road comes into it and leaves it. */
  const ringAt = (m) => {
    const [x, z] = place(m);
    const g = rounds.find(([cx, cz, , r]) => hyp(x - cx, z - cz) < r + 8);
    return g ? ringOn(g, m) : null;
  };
  const ringOn = (g, m) => {
    const inside = (q) => hyp(place(q)[0] - g[0], place(q)[1] - g[1]) < g[3];
    let [a, b] = [m, m];
    while (!inside(a) && a > m - 20) a--;
    while (!inside(b) && b < m + 20) b++;
    const at = inside(a) ? a : b;
    [a, b] = [at, at];
    while (inside(a - 1)) a--;
    while (inside(b + 1)) b++;
    return { x: g[0], z: g[1], r: g[3], a, b };
  };

  /** Where there is another half, in metres: [first, last, width(m)]. Small holes in country (a junction) are filled. */
  const halves = (list, long, inTown) => {
    const raw = spread(list, long);
    const V = Array.from({ length: Math.floor(long / 2) + 1 }, (_, i) => (raw(i * 2) ? Math.max(AVENUE.room, raw(i * 2) / 10) : 0)); // prettier-ignore
    for (let i = 1; i < V.length; i++) {
      if (V[i] || !V[i - 1]) continue;
      let j = i;
      while (j < V.length && !V[j]) j++;
      if (j < V.length && (j - i) * 2 <= AVENUE.hole && !inTown(i * 2) && !inTown(j * 2))
        for (let k = i; k < j; k++) V[k] = V[i - 1] + ((V[j] - V[i - 1]) * (k - i + 1)) / (j - i + 1);
      i = j;
    }
    const out = [];
    for (let i = 0; i < V.length; i++) {
      if (!V[i]) continue;
      let j = i;
      while (V[j + 1]) j++;
      const [a, b] = [i, j];
      // the width changes from metre to metre on the map: evened out, in open country over so long a way that nobody sees it change
      const calm = inTown(a * 2) || inTown(b * 2) || def.fast ? 2 : AVENUE.calm / 12;
      const wide = (m) => {
        let sum = 0;
        for (let k = -12; k <= 12; k += 2) sum += V[clamp(Math.round(m / 2 + (k * calm) / 2), a, b)];
        return sum / 13;
      };
      out.push([a * 2, b * 2, wide]);
      i = j;
    }
    return out;
  };

  const cuts = [];
  const first = (def.cuts || []).length;
  const half = def.half;
  /** The other half of a road between two roundabouts A and B, or where it parts from the road and comes back to it (null). */
  const beside = (o, a, b, wide, A, B, more) => {
    const closed = !!def.fast; // the other half of a motorway is there to be seen: a barrier stands between them all the way
    const from = A || closed ? a : a - AVENUE.part / 2;
    const to = B || closed ? b : b + AVENUE.part / 2;
    const n = Math.round((to - from) / 6);
    const line = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n).map((m) => {
      let d = wide(m);
      if (!A && !closed) d *= ease((m - from) / AVENUE.part);
      if (!B && !closed) d *= ease((to - m) / AVENUE.part);
      return o.place(m, d);
    });
    if (A) line.unshift(...mouth(A, line[0]));
    if (B) line.push(...mouth(B, line.at(-1)).reverse());
    cuts.push({
      avenue: true,
      closed,
      half,
      verge: 2.3,
      from: A ? A.b : from,
      to: B ? B.a : to,
      rings: [A, B],
      line: line.flat(),
      ...more,
    });
  };

  for (const [a, b, wide] of halves(L.gap, len, town)) {
    const [A, B] = [ringAt(a - 10), ringAt(b + 8)];
    if ((B ? B.a : b) - (A ? A.b : a) < AVENUE.least) continue;
    if ((!A || !B) && (town(a) || town(b)) && !(A || B)) continue;
    beside(road, A ? A.b + AVENUE.bend : a, B ? B.a - AVENUE.bend : b, wide, A, B, { base: -1 });
  }

  for (const f of forks) {
    const P = Array.from({ length: f.line.length / 2 }, (_, i) => [f.line[i * 2], f.line[i * 2 + 1]]);
    const [A, B] = f.ends.map(([x, z]) => {
      const g = rounds.reduce((m, o) => (hyp(o[0] - x, o[1] - z) < hyp(m[0] - x, m[1] - z) ? o : m));
      let at = 0;
      const far = (m) => hyp(place(m)[0] - g[0], place(m)[1] - g[1]);
      for (let m = 0; m < len; m += 2) if (far(m) < far(at)) at = m;
      return ringOn(g, at);
    });
    const line = [...mouth(A, P[0]), ...P, ...mouth(B, P.at(-1)).reverse()];
    const base = first + cuts.length;
    cuts.push({ avenue: true, fork: true, name: f.name, half, verge: 2.3, from: A.b, to: B.a, rings: [A, B], base: null, line: line.flat() }); // prettier-ignore
    // its other half; round an island in the middle of it the two halves pass on both sides
    const o = measured(P);
    const raw = spread(f.gap, o.len);
    const islands = rounds.filter(([x, z, , r]) => P.some((p) => hyp(p[0] - x, p[1] - z) < r + 2) && hyp(x - A.x, z - A.z) > 5 && hyp(x - B.x, z - B.z) > 5); // prettier-ignore
    const wide = (m) => {
      let d = 0;
      for (let k = -24; k <= 24; k += 4) d += Math.max(AVENUE.room, raw(m + k) / 10);
      d /= 13;
      const [p, q] = [o.place(m), o.place(m, 1)];
      for (const [x, z, r0] of islands) {
        const R = r0 + half + 0.5;
        const [ux, uz] = [q[0] - p[0], q[1] - p[1]];
        const t = (x - p[0]) * ux + (z - p[1]) * uz;
        const off2 = (x - p[0]) ** 2 + (z - p[1]) ** 2 - t * t;
        if (t > 0 && off2 < R * R) d = Math.max(d, t + Math.sqrt(R * R - off2));
      }
      return d;
    };
    const soft = (m) => [-9, -6, -3, 0, 3, 6, 9].reduce((sum, k) => sum + wide(clamp(m + k, 0, o.len)), 0) / 7;
    beside(o, 0, o.len, soft, A, B, { base });
  }
  if (!cuts.length) return def;

  const spots = cuts.flatMap((c) => c.line.flatMap((v, i) => (i % 2 ? [] : [[v, c.line[i + 1]]])));
  const CELL = 24;
  const grid = new Map();
  for (let i = 1; i < spots.length; i++) {
    const [[ax, az], [bx, bz]] = [spots[i - 1], spots[i]];
    if (hyp(bx - ax, bz - az) > 20) continue; // from one stretch to the next
    for (let u = Math.floor((Math.min(ax, bx) - 16) / CELL); u <= Math.floor((Math.max(ax, bx) + 16) / CELL); u++)
      for (let v = Math.floor((Math.min(az, bz) - 16) / CELL); v <= Math.floor((Math.max(az, bz) + 16) / CELL); v++) {
        const k = u * 65536 + v;
        if (grid.has(k)) grid.get(k).push(i);
        else grid.set(k, [i]);
      }
  }
  /** How far a place is from the middle of any of them (99 = not near). at: takes the direction there, and the nearest place on it. */
  const off = (x, z, at) => {
    let far = 99;
    for (const i of grid.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []) {
      const [ax, az] = spots[i - 1];
      const [dx, dz] = [spots[i][0] - ax, spots[i][1] - az];
      const u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = hyp(ax + dx * u - x, az + dz * u - z);
      if (d >= far) continue;
      far = d;
      if (at) Object.assign(at, { x: ax + dx * u, z: az + dz * u, dx, dz });
    }
    return far;
  };
  // the roadway as the map drew it gives way to the one that is driven on, and nothing closes it off
  const roads = [];
  const bits = [];
  const decks = (L.decks || []).map((D) => place((D.from + D.to) / 2));
  L.roads.forEach((w, n) => {
    const bit = L.bits[n];
    if (w[0] < 0 || bit & 2) return void (roads.push(w), bits.push(bit));
    const Q = [];
    for (let i = 1; i + 3 < w.length; i += 2) {
      const [ax, az, bx, bz] = [w[i], w[i + 1], w[i + 2], w[i + 3]].map((v) => v / 10);
      const k = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / 5));
      for (let j = 0; j < k; j++) Q.push([ax + ((bx - ax) * j) / k, az + ((bz - az) * j) / k]);
    }
    Q.push([w.at(-2) / 10, w.at(-1) / 10]);
    // what runs along beside it so close that both would share their shoulders goes too: a lane for turning, a road for the bus stop
    const along = Q.map(([x, z], i) => {
      const at = {};
      const far = off(x, z, at);
      const [p, q] = [Q[Math.max(0, i - 1)], Q[Math.min(Q.length - 1, i + 1)]];
      const [ux, uz] = [q[0] - p[0], q[1] - p[1]];
      const even = Math.abs(ux * (at.dx || 0) + uz * (at.dz || 0)) > 0.94 * hyp(ux, uz) * hyp(at.dx || 0, at.dz || 0);
      return far < half + w[0] + AVENUE.beside && even;
    });
    // a road that passes below the race is drawn right through, but only there
    const low = Q.map(([x, z]) => bit & 32 && decks.some(([a, b]) => hyp(a - x, b - z) < AVENUE.below));
    const keep = Q.map(([x, z], i) => low[i] || (off(x, z) > half - 0.4 && !along[i]));
    if (keep.every(Boolean)) return void (roads.push(w), bits.push(bit));
    for (let i = 0; i < Q.length; i++) {
      if (!keep[i]) continue;
      let j = i;
      while (keep[j + 1]) j++;
      const long = Q.slice(i, j).reduce((sum, p, n) => sum + hyp(Q[i + n + 1][0] - p[0], Q[i + n + 1][1] - p[1]), 0);
      if (long > 16) {
        // a shorter rest would only be a stub beside the new mouth
        const L = Q.slice(i, j + 1);
        // where the lane is gone that it led into, it leads into the roadway itself
        const join = (p, gone) => {
          const at = {};
          return gone && off(...p, at) < half + AVENUE.join ? [[at.x, at.z]] : [];
        };
        L.unshift(...join(L[0], i > 0));
        L.push(...join(L.at(-1), j < Q.length - 1));
        roads.push([w[0], ...L.flatMap((p) => p.map((v) => Math.round(v * 10)))]);
        bits.push((bit & 35) | (i === 0 ? bit & 4 : 4) | (j === Q.length - 1 ? bit & 8 : 8));
      }
      i = j;
    }
  });
  for (const c of cuts) {
    roads.push([c.half, ...c.line.map((v) => Math.round(v * 10))]);
    bits.push(1 + 4 + 8 + 16); // 16: a road of the race, drawn like the race road and not like a side road
  }
  const blocks = L.blocks.filter(([x, z]) => off(x / 10, z / 10) > half + 3);
  // no bus stops on the side where the other half begins
  const bays = L.bays.filter(([m, side]) => side > 0 || !cuts.some((c) => c.base === -1 && m > c.from - 10 && m < c.to + 10)); // prettier-ignore
  return { ...def, cuts: [...(def.cuts || []), ...cuts], land: { ...L, roads, bits, blocks, bays } };
}
