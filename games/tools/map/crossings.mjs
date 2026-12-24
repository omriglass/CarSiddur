// Where a road and the race cross at different heights. Two cases, both made of real ground (build.mjs lowers and raises it) and a bridge between:
//  - the race goes over (lows): its road climbs on a bank, the road below runs through openly at its own height, and the race stands on a deck there (decks: for every 2 m of
//    the race the height of the deck, because the picture of the ground cannot hold two heights at one place);
//  - the race goes under (spans): that road climbs on banks to both sides, and a bridge as long as the race needs, bend and other half included, carries it over.
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const ease = (u) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); };
const CLEAR = 7.2; // from the road below to the road above
const big = (w) => /^(motorway|trunk|primary|secondary)$/.test(w.t.highway);

export function crossings({ levels, all, near, along, ways, C, gapAt }) {
  const h = C.half, alike = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1]) > 0.9;
  const left = (i) => { const a = all[Math.max(0, i - 2)], b = all[Math.min(all.length - 1, i + 2)], l = hyp(a, b) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  /** Every place on the paving of the race near a point: its middle, its edges, and the same of its other half. */
  const paving = (c, reach) => all.flatMap((p, i) => { if (hyp(p, c) > reach) return []; const n = left(i), g = gapAt(i); const over = Array.from({ length: 9 }, (_, k) => ((k - 4) * h) / 4); return [...over, ...(g ? over.map((d) => d + g) : [])].map((d) => [p[0] + n[0] * d, p[1] + n[1] * d, i, d]); });
  // the map cuts a road into short pieces: the line of the whole road for 340 m to both sides
  const whole = (w, at) => { let L = [...w.p]; const used = new Set([w]); for (const back of [0, 1]) for (let n = 0; n < 30; n++) { const e = back ? L[0] : L.at(-1); if (hyp(e, at) > 340) break; const o = ways.find((v) => !used.has(v) && v.t.highway === w.t.highway && v.p.length > 1 && (hyp(back ? v.p.at(-1) : v.p[0], e) < 0.5 || hyp(back ? v.p[0] : v.p.at(-1), e) < 0.5)); if (!o) break; used.add(o); const q = hyp(back ? o.p.at(-1) : o.p[0], e) < 0.5 ? o.p : [...o.p].reverse(); L = back ? [...q.slice(0, -1), ...L] : [...L, ...q.slice(1)]; } return along(L, 4).filter((p) => hyp(p, at) < 340); };
  const minor = (l) => /^(track|path|footway|service|unclassified)$/.test(l.w.t.highway); // a field track under the road is a pipe, nobody climbs for it
  const group = (up) => { const out = []; for (const l of levels) { if (l.up !== up || (!up && minor(l))) continue; const g = out.find((o) => o.some((q) => hyp(q.at, l.at) < 70 && alike(q.dir, l.dir))); if (g) { if (!g.some((q) => q.w === l.w && hyp(q.at, l.at) < 20)) g.push(l); } else out.push([l]); } return out; };

  const spans = group(true).map((g) => {
    const d = g[0].dir, r = [-d[1], d[0]], U = g.map((o) => [(o.at[0] - g[0].at[0]) * r[0] + (o.at[1] - g[0].at[1]) * r[1], big(o.w) ? 5.6 : 4.2]);
    const u0 = Math.min(...U.map(([u, w]) => u - w)), u1 = Math.max(...U.map(([u, w]) => u + w)), m = (u0 + u1) / 2, wide = (u1 - u0) / 2;
    const c = [g[0].at[0] + r[0] * m, g[0].at[1] + r[1] * m], on = paving(c, 170).map((p) => [(p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1], (p[0] - c[0]) * r[0] + (p[1] - c[1]) * r[1], p[2]]).filter(([, u]) => Math.abs(u) < wide + 2);
    const from = Math.min(...on.map(([t]) => t)) - 3.4, to = Math.max(...on.map(([t]) => t)) + 3.4, posts = [];
    for (const u of wide > 7 ? [-wide * 0.7, 0, wide * 0.7] : [-wide * 0.5, wide * 0.5]) { // pillars wherever there is room beside the paving, not too close to the walls or to each other
      let last = from; for (let t = from + 5; t < to - 4; t += 0.5) { if (t - last < 9 || on.some(([a, b]) => Math.abs(b - u) < 4 && Math.abs(a - t) < 2.1)) continue; if (on.some(([a, b]) => Math.abs(b - u) < 6 && Math.abs(a - t) < 5)) { posts.push([t, u]); last = t; } } }
    return { c, d, wide, from, to, posts, i: on[0]?.[2] ?? near(c).i, lines: g.map((o) => ({ L: whole(o.w, o.at), r: big(o.w) ? 5.6 : 4.2 })), all: g };
  });
  const lows = group(false).map((g) => ({ i: near(g[0].at).i, at: g[0].at, all: g, lines: g.map((o) => ({ L: whole(o.w, o.at).filter((p) => big(o.w) || hyp(p, o.at) < 46), r: big(o.w) ? 5.6 : 4 })) })); // a ramp is low only where it passes below
  const way = (l, p) => { let d = 1e9; for (const q of l.L) { const a = Math.abs(q[0] - p[0]), b = Math.abs(q[1] - p[1]); if (a < d && b < d) d = Math.min(d, Math.hypot(a, b)); } return d - l.r; };
  const beside = (lines, p) => Math.min(...lines.map((l) => way(l, p)));
  /** The heights: natural(p) and race(i) in metres as drawn; lift[i] is filled with how much higher the race lies. */
  const raise = (natural, race) => {
    const lift = new Float64Array(all.length), S = C.crossing || {}, [r0, r1] = S.ramp || [210, 210];
    // two roads that are crossed one after the other are one climb
    for (const g of lows) { g.dig = S.dig ?? 2.4; const L = Math.max(0, CLEAR - g.dig - (race(g.i) - natural(all[g.i]))); g.lift = L; for (let i = Math.max(0, g.i - 300); i < Math.min(all.length, g.i + 300); i++) { if (hyp(all[i], all[g.i]) > 700) continue; const d = (i - g.i) * 2; lift[i] = Math.max(lift[i], L * (1 - ease((Math.abs(d) - 34) / (d < 0 ? r0 : r1)))); } }
    for (const s of spans) s.top = race(s.i) + lift[s.i] + 6.9;
    return lift;
  };
  /** The ground at p: S = with the race's own bank; q = the nearest point of the race and how far it is. */
  const ground = (p, S, natural, q) => {
    for (const g of lows) { const far = hyp(p, g.at); if (far > 330) continue; const m = beside(g.lines, p); if (m > 20) continue; const low = natural(p) - g.dig * (1 - ease((far - 110) / 170)); S = low + (S - low) * ease((m - 3) / 14); }
    for (const s of spans) { const far = hyp(p, s.c); if (far > 330) continue; const m = beside(s.lines, p); if (m > 18) continue;
      const t = (p[0] - s.c[0]) * s.d[0] + (p[1] - s.c[1]) * s.d[1], over = t > 0 ? t - s.to : s.from - t, road = s.top + (natural(p) - s.top) * ease((over - 16) / 125), k = (1 - ease((m - 2.5) / 14)) * ease((over - 1) / 11); S += (road - S) * k; }
    return S;
  };
  /** Along which stretch of the race its deck lies: [first point, last point]. */
  const decks = () => { const out = []; for (const g of lows) { let [a, b] = [g.i, g.i]; const on = (i) => all[i] && Math.min(beside(g.lines, all[i]), gapAt(i) ? beside(g.lines, [0, 1].map((c) => all[i][c] + left(i)[c] * gapAt(i))) : 99) < 19; while (on(a - 1)) a--; while (on(b + 1)) b++; const o = out.find((q) => a <= q[1] + 12 && b >= q[0] - 12); if (o) { o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], b); } else out.push([a, b]); }
    return out.map(([a, b]) => { // piers stand between the roads below, wherever there is room
      const R = lows.flatMap((g) => g.lines), room = Array.from({ length: b - a + 1 }, (_, k) => beside(R, all[a + k])), piers = []; let last = a; for (let i = a + 5; i < b - 4; i++) { const k = i - a; if (room[k] > 1.1 && room[k] >= room[k - 1] && room[k] >= room[k + 1] && i - last > 4) { piers.push(i); last = i; } } return { a, b, piers }; }); };
  const lowWays = new Set(lows.flatMap((g) => g.all.map((o) => o.w)));
  /** Is this place of road w under the race (it is drawn right through), or on a bridge over it (it is not drawn: the bridge is)? */
  const below = (w, p) => lowWays.has(w) && lows.some((g) => g.all.some((o) => o.w === w) && hyp(g.at, p) < 75 + h);
  const pipes = levels.filter((l) => !l.up && minor(l));
  const above = (w, p) => pipes.some((l) => l.w === w && hyp(l.at, p) < 30) || spans.some((s) => { if (!s.all.some((o) => o.w === w) && !(beside(s.lines, p) < 0)) return false; const t = (p[0] - s.c[0]) * s.d[0] + (p[1] - s.c[1]) * s.d[1], u = (p[1] - s.c[1]) * s.d[0] - (p[0] - s.c[0]) * s.d[1]; return Math.abs(u) < s.wide + 6 && t > s.from - 13 && t < s.to + 13; });
  return { spans, lows, raise, ground, decks, below, above, lowWays };
}
