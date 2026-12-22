// The other side of a divided main street, as a way of its own: from one roundabout to the next one may drive on it too, against the
// traffic. It runs into both roundabouts on its own side of the island, as the real one does; there one changes over, or stays. Worked out from the compiled map (land.gap = how far away the middle of that roadway is), so every such street has it.
// It is a "cut" (track.js): whatever is thrown, laid or aimed stays on its own side of the planted strip.
const hyp = Math.hypot;

export const AVENUE = {
  half: 5, // half its width, metres; the race road has 6
  verge: 0.9,
  bend: 18, // so many metres from a roundabout it turns straight towards the middle of the island
  least: 230, // a shorter stretch is not worth it
};

export function withAvenues(def) {
  const L = def.land;
  if (!L?.gap?.length || !L.rounds?.length) return def;
  const P = def.pts;
  const s = [0];
  for (let i = 1; i < P.length; i++) s.push(s[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = s.at(-1);
  const at = (list, m) =>
    +(list[Math.max(0, Math.min(list.length - 1, Math.round((m / len) * (list.length - 1))))] || 0);
  const gap = (m) => at(L.gap, m) / 10;
  /** The place m metres along the road, d metres to its left. */
  const place = (m, d) => {
    let i = 1;
    while (i < s.length - 1 && s[i] < m) i++;
    const u = (m - s[i - 1]) / (s[i] - s[i - 1] || 1);
    const [a, b] = [P[Math.max(0, i - 2)], P[Math.min(P.length - 1, i + 1)]];
    const l = hyp(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, tz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * u + tz * d, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u - tx * d];
  };
  /** The roundabout at m metres along the road, and where the road comes into it and leaves it. */
  const ringAt = (m) => {
    const [x, z] = place(m, 0);
    const g = L.rounds.find(([cx, cz, , r]) => hyp(x - cx, z - cz) < r + 8);
    if (!g) return null;
    const inside = (q) => hyp(place(q, 0)[0] - g[0], place(q, 0)[1] - g[1]) < g[3];
    let [a, b] = [m, m];
    while (!inside(a) && a > m - 20) a--;
    while (!inside(b) && b < m + 20) b++;
    const at = inside(a) ? a : b;
    [a, b] = [at, at];
    while (inside(a - 1)) a--;
    while (inside(b + 1)) b++;
    return { x: g[0], z: g[1], r: g[3], a, b };
  };
  const cuts = [];
  let from = null;
  for (let m = 0; m <= len; m += 2) {
    if (gap(m) && from === null) from = m;
    if (gap(m) || from === null) continue;
    const [A, B] = [ringAt(from - 10), ringAt(m + 8)];
    const [first, last] = [from, m];
    from = null;
    if (!A || !B || B.a - A.b < AVENUE.least) continue;
    // the width between the roads changes from metre to metre on the map: evened out
    const wide = (q) => {
      let sum = 0;
      let n = 0;
      for (let k = -24; k <= 24; k += 4) {
        const g = gap(Math.max(first + 4, Math.min(last - 6, q + k)));
        if (g) [sum, n] = [sum + g, n + 1];
      }
      return sum / Math.max(1, n);
    };
    const [a, b] = [A.b + AVENUE.bend, B.a - AVENUE.bend];
    const n = Math.round((b - a) / 6);
    const P2 = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).map((q) => place(q, wide(q)));
    /** From a place straight to the edge of the island's roadway. */
    const mouth = (g, [x, z]) => {
      const l = hyp(x - g.x, z - g.z);
      const k = (g.r - 1) / l;
      const e = [g.x + (x - g.x) * k, g.z + (z - g.z) * k];
      return [e, [(e[0] + x) / 2, (e[1] + z) / 2]];
    };
    const [e0, h0] = mouth(A, P2[0]);
    const [e1, h1] = mouth(B, P2.at(-1));
    const line = [e0, h0, ...P2, h1, e1].flat();
    cuts.push({ avenue: true, half: AVENUE.half, verge: AVENUE.verge, from: A.b, to: B.a, rings: [A, B], line });
  }
  if (!cuts.length) return def;
  const spots = cuts.flatMap((c) => c.line.flatMap((v, i) => (i % 2 ? [] : [[v, c.line[i + 1]]])));
  const off = (x, z) => {
    let far = 1e9;
    for (let i = 1; i < spots.length; i++) {
      const [ax, az] = spots[i - 1];
      const [dx, dz] = [spots[i][0] - ax, spots[i][1] - az];
      const l2 = dx * dx + dz * dz;
      if (l2 > 400) continue; // from one stretch to the next
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l2 || 1)));
      far = Math.min(far, hyp(ax + dx * u - x, az + dz * u - z));
    }
    return far;
  };
  // the roadway as the map drew it gives way to the one that is driven on, and nothing closes it off
  const roads = [];
  const bits = [];
  L.roads.forEach((w, n) => {
    const bit = L.bits[n];
    if (w[0] <= 2.8 || bit & 2) return void (roads.push(w), bits.push(bit));
    const Q = [];
    for (let i = 1; i + 3 < w.length; i += 2) {
      const [ax, az, bx, bz] = [w[i], w[i + 1], w[i + 2], w[i + 3]].map((v) => v / 10);
      const k = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / 5));
      for (let j = 0; j < k; j++) Q.push([ax + ((bx - ax) * j) / k, az + ((bz - az) * j) / k]);
    }
    Q.push([w.at(-2) / 10, w.at(-1) / 10]);
    const keep = Q.map(([x, z]) => off(x, z) > 4.6);
    if (keep.every(Boolean)) return void (roads.push(w), bits.push(bit));
    for (let i = 0; i < Q.length; i++) {
      if (!keep[i]) continue;
      let j = i;
      while (keep[j + 1]) j++;
      const long = Q.slice(i, j).reduce((sum, p, n) => sum + hyp(Q[i + n + 1][0] - p[0], Q[i + n + 1][1] - p[1]), 0);
      if (long > 16) {
        // a shorter rest would only be a stub beside the new mouth
        roads.push([w[0], ...Q.slice(i, j + 1).flatMap((p) => p.map((v) => Math.round(v * 10)))]);
        bits.push((bit & 3) | (i === 0 ? bit & 4 : 4) | (j === Q.length - 1 ? bit & 8 : 8));
      }
      i = j;
    }
  });
  for (const c of cuts) {
    roads.push([c.half, ...c.line.map((v) => Math.round(v * 10))]);
    bits.push(1 + 4 + 8 + 16); // 16: it lies over what the map has there
  }
  const blocks = L.blocks.filter(([x, z]) => off(x / 10, z / 10) > AVENUE.half + 3);
  // no bus stops on the side that is driven on now
  const bays = L.bays.filter(([m, side]) => side > 0 || !cuts.some((c) => m > c.from - 10 && m < c.to + 10));
  return { ...def, cuts: [...(def.cuts || []), ...cuts], land: { ...L, roads, bits, blocks, bays } };
}
