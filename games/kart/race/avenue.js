// The other side of a divided main street, as a way of its own: from one roundabout to the next one may drive on it too, against the
// traffic. Worked out from the compiled map (land.gap = how far away the middle of that roadway is), so every such street has it.
// It is a "cut" (track.js): whatever is thrown, laid or aimed stays on its own side of the planted strip.
const hyp = Math.hypot;

export const AVENUE = {
  half: 5, // half its width, metres; the race road has 6
  verge: 0.9,
  over: 62, // so many metres from leaving the race road to being on it, and back
  least: 230, // a shorter stretch is not worth it
};

const ease = (u) => u * u * (3 - 2 * u);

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
  const atRing = (m) => L.rounds.some(([x, z, , r]) => hyp(place(m, 0)[0] - x, place(m, 0)[1] - z) < r + 5);
  const cuts = [];
  let from = null;
  for (let m = 0; m <= len; m += 2) {
    if (gap(m) && from === null) from = m;
    if (gap(m) || from === null) continue;
    const [a, b] = [from - 10, m + 8];
    from = null;
    if (b - a < AVENUE.least || !atRing(a) || !atRing(b)) continue;
    // the width between the roads changes from metre to metre on the map: evened out
    const wide = (q) => {
      let sum = 0;
      let n = 0;
      for (let k = -24; k <= 24; k += 4) {
        const g = gap(Math.max(a + 14, Math.min(b - 14, q + k)));
        if (g) [sum, n] = [sum + g, n + 1];
      }
      return sum / Math.max(1, n);
    };
    const line = [];
    const n = Math.round((b - a) / 6);
    for (let i = 0; i <= n; i++) {
      const q = a + ((b - a) * i) / n;
      line.push(...place(q, wide(q) * ease(Math.min(1, (q - a) / AVENUE.over, (b - q) / AVENUE.over))));
    }
    cuts.push({ avenue: true, half: AVENUE.half, verge: AVENUE.verge, from: a, to: b, line });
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
    const keep = Q.map(([x, z]) => off(x, z) > 3.4);
    if (keep.every(Boolean)) return void (roads.push(w), bits.push(bit));
    for (let i = 0; i < Q.length; i++) {
      if (!keep[i]) continue;
      let j = i;
      while (keep[j + 1]) j++;
      if (j - i > 1) {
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
