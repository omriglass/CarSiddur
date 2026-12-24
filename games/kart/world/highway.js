// What only big roads have: guard rails and the concrete barrier in the middle, green boards over the lanes, and bridges on which other roads cross above the race.
import { face, block, level } from "./land.js";
import { rgb } from "../engine/mesh.js";
const UP = [0, 1, 0];
const STEEL = rgb(0x9aa3a8);
const POST = rgb(0x6d757a);
const CONCRETE = [0.86, 0.84, 0.8];
const SHADE = [0.5, 0.49, 0.47];
const hyp = Math.hypot;

/** Along a fast road: steel on the outside, concrete in the middle. Both stand exactly where the rules stop a car (p.lim). */
export function guardRails({ T, ways, at, piece, taken, GOAL }) {
  if (!T.def.fast) return;
  for (const w of ways) {
    const race = w === ways[0];
    for (let i = 0; i < w.L.length - 1; i++) {
      const [p, q] = [w.L[i], w.L[i + 1]];
      if (race && (p.s > GOAL - 6 || p.s < 6)) continue;
      const onBridge = p.deck !== undefined && q.deck !== undefined; // decks() draws the outer edge of those
      const mb = piece(p).built;
      const outer = -w.e;
      const k = outer > 0 ? 1 : 0;
      const [a, b] = [outer * (p.lim[k] + 0.9), outer * (q.lim[k] + 0.9)];
      if (!onBridge && !p.bay && Math.abs(a) < 40 && !taken(...pick(at(p, a)), 0.6, w.road)) {
        const n = [-p.rx * outer, 0, -p.rz * outer];
        const band = (y0, y1, o0, o1, col) =>
          face(mb, at(p, a + outer * o0, y0), at(q, b + outer * o0, y0), at(q, b + outer * o1, y1), at(p, a + outer * o1, y1), n, "plain", col); // prettier-ignore
        band(0.46, 0.56, 0, 0.07, STEEL); // the wave of the steel band
        band(0.56, 0.66, 0.07, 0, STEEL);
        band(0.66, 0.76, 0, 0.07, STEEL);
        band(0.76, 0.86, 0.07, 0, STEEL);
        if (i % 2 === 0) block(mb, ...at(p, a + outer * 0.14), 0.05, 0.84, 0.07, p.th, "plain", POST);
      }
      // the barrier in the middle: once for both halves
      if (!race || !w.inn[i] || !w.inn[i + 1]) continue;
      const [c, d] = [-w.inn[i] / 2, -w.inn[i + 1] / 2];
      const tone = i % 4 < 2 ? CONCRETE : [0.8, 0.78, 0.74];
      for (const e of [-1, 1]) {
        const n = [p.rx * e, 0.2, p.rz * e];
        for (const [y0, y1, o0, o1] of [
          [0.16, 0.36, 0.34, 0.3],
          [0.36, 0.56, 0.3, 0.14],
          [0.56, 1.05, 0.14, 0.09],
        ])
          face(mb, at(p, c + e * o0, y0), at(q, d + e * o0, y0), at(q, d + e * o1, y1), at(p, c + e * o1, y1), n, "concrete", tone); // prettier-ignore
      }
      face(mb, at(p, c - 0.09, 1.05), at(q, d - 0.09, 1.05), at(q, d + 0.09, 1.05), at(p, c + 0.09, 1.05), UP, "concrete", tone); // prettier-ignore
    }
  }
}
const pick = ([x, , z]) => [x, z];

/** A frame over the lanes of one half with a green board: texts = names of pictures (sign…). */
export function gantry({ T, at, piece, h }, s, pictures) {
  const p = T.at(s);
  const m = piece(p);
  const [x, , z] = at(p, 0);
  level(m.built, x, z, (mb) => {
    for (const e of [-1, 1]) block(mb, ...at(p, e * (h + 1.9)), 0.22, 7.6, 0.22, p.th, "tin");
    const beam = (y) => {
      const Q = (d, y, t) => {
        const a = at(p, d, y);
        return [a[0] + p.tx * t, y, a[2] + p.tz * t];
      };
      for (const t of [-0.25, 0.25])
        face(mb, Q(-h - 1.9, y, t), Q(h + 1.9, y, t), Q(h + 1.9, y + 0.22, t), Q(-h - 1.9, y + 0.22, t), [p.tx * Math.sign(t), 0, p.tz * Math.sign(t)], "plain", POST); // prettier-ignore
      return Q;
    };
    const Q = beam(6.2);
    beam(7.4);
    const wide = Math.min(3.4, (h - 0.6) / pictures.length);
    pictures.forEach((k, i) => {
      if (!k) return;
      const mid = (i - (pictures.length - 1) / 2) * -(wide * 2 + 0.4);
      // seen by whoever comes: its right side is on the driver's right
      face(mb, Q(mid - wide, 5.7, -0.36), Q(mid + wide, 5.7, -0.36), Q(mid + wide, 8.1, -0.36), Q(mid - wide, 8.1, -0.36), [-p.tx, 0, -p.tz], k); // prettier-ignore
      face(mb, Q(mid - wide, 5.7, -0.3), Q(mid + wide, 5.7, -0.3), Q(mid + wide, 8.1, -0.3), Q(mid - wide, 8.1, -0.3), [p.tx, 0, p.tz], "tin"); // prettier-ignore
    });
  });
}

/** Bridges above the race: a deck on pillars between two walls, a railing. Its road climbs to it on banks of real ground (tools/map/crossings.mjs).
 *  over = [x, z, the way of that road x, z, half its width, where its walls stand along it, from and to, height of the deck, its pillars [t, u …]]. */
export function bridges({ T, R, M, home, shade }) {
  for (const [x, z, dx, dz, wide, from, to, top, posts] of M.over || []) {
    const m = home(x, z);
    const base = R.groundAt(x, z);
    const HIGH = top - base;
    // t along the bridge, u across it, y above the ground in its middle
    const P = (t, u) => [x + dx * t - dz * u, z + dz * t + dx * u];
    const Q = (t, u, y) => {
      const [a, b] = P(t, u);
      return [a, y, b];
    };
    const ground = (t, u) => R.groundAt(...P(t, u)) - base;
    const BACK = 23; // so far behind its walls the deck goes on, until the bank is as high as it
    level(m.built, x, z, (mb) => {
      const side = (e) => [-dz * e, 0, dx * e];
      const [a, b] = [from - BACK, to + BACK];
      const n = Math.max(6, Math.round((b - a) / 9));
      for (let k = 0; k < n; k++) {
        const [t0, t1] = [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n];
        for (const [u0, u1] of wide > 9
          ? [
              [-wide, -wide / 3],
              [-wide / 3, wide / 3],
              [wide / 3, wide],
            ]
          : [[-wide, wide]]) {
          // prettier-ignore
          if (t0 > from - 6 && t1 < to + 6) face(mb, Q(t0, u0, HIGH - 0.9), Q(t1, u0, HIGH - 0.9), Q(t1, u1, HIGH - 0.9), Q(t0, u1, HIGH - 0.9), [0, -1, 0], "concrete", SHADE); // prettier-ignore
          face(
            mb,
            Q(t0, u0, HIGH),
            Q(t1, u0, HIGH),
            Q(t1, u1, HIGH),
            Q(t0, u1, HIGH),
            UP,
            "concrete",
            [0.72, 0.7, 0.66],
          );
        }
        // its roadways: asphalt, edge lines, dashes; two of them with a strip between on a wide one
        for (const mid of wide > 12 ? [-8.55, 8.55] : [0]) {
          const half = wide > 12 ? 4.3 : wide - 0.9;
          const lay = (u0, u1, y, col, s0 = t0, s1 = t1) => face(mb, Q(s0, u0, HIGH + y), Q(s1, u0, HIGH + y), Q(s1, u1, HIGH + y), Q(s0, u1, HIGH + y), UP, "plain", col); // prettier-ignore
          lay(mid - half, mid + half, 0.03, k % 2 ? [0.37, 0.36, 0.355] : [0.39, 0.38, 0.37]);
          for (const e of [-1, 1])
            lay(mid + e * (half - 0.35) - 0.07, mid + e * (half - 0.35) + 0.07, 0.05, [0.82, 0.81, 0.77]);
          lay(mid - 0.07, mid + 0.07, 0.05, [0.82, 0.81, 0.77], t0, t0 + (t1 - t0) * 0.42);
        }
        for (const e of [-1, 1]) {
          const w = wide * e;
          face(mb, Q(t0, w, HIGH - 0.95), Q(t1, w, HIGH - 0.95), Q(t1, w, HIGH + 0.45), Q(t0, w, HIGH + 0.45), side(e), "concrete", CONCRETE); // prettier-ignore
          for (const y of [0.75, 1.1]) face(mb, Q(t0, w, HIGH + y), Q(t1, w, HIGH + y), Q(t1, w, HIGH + y + 0.08), Q(t0, w, HIGH + y + 0.08), side(e), "plain", STEEL); // prettier-ignore
        }
      }
      const turn = Math.atan2(dx, dz);
      for (let i = 0; i < posts.length; i += 2) {
        const [px, pz] = P(posts[i], posts[i + 1]);
        const low = Math.min(0, ground(posts[i], posts[i + 1])) - 0.6;
        block(mb, px, low, pz, 0.45, HIGH - 0.9 - low, 0.45, turn, "concrete", CONCRETE);
        T.solids.circle(px, pz, 0.6);
      }
      for (const e of [-1, 1]) {
        const t0 = e < 0 ? from : to;
        const n2 = Math.max(2, Math.round(wide / 3));
        for (let k = 0; k < n2; k++) {
          const [u0, u1] = [-wide + (2 * wide * k) / n2, -wide + (2 * wide * (k + 1)) / n2];
          const low = Math.min(ground(t0, u0), ground(t0, u1)) - 1.2;
          face(mb, Q(t0, u0, low), Q(t0, u1, low), Q(t0, u1, HIGH), Q(t0, u0, HIGH), [-dx * e, 0, -dz * e], "concrete", CONCRETE); // prettier-ignore
        }
        T.solids.line(...P(t0, -wide), ...P(t0, wide));
        // the walls at its sides hold the bank
        for (const f of [-1, 1])
          for (let k = 0; k < 4; k++) {
            const [t1, t2] = [t0 + (e * BACK * k) / 4, t0 + (e * BACK * (k + 1)) / 4];
            const low = Math.min(ground(t1, wide * f), ground(t2, wide * f)) - 1.5;
            if (low < HIGH - 0.95) face(mb, Q(t1, wide * f, low), Q(t2, wide * f, low), Q(t2, wide * f, HIGH - 0.95), Q(t1, wide * f, HIGH - 0.95), side(f), "concrete", CONCRETE); // prettier-ignore
          }
      }
    });
    shade(m.dark, x, z, wide * 2.4, wide * 2.6, wide * 1.2);
  }
}
/** Bridges on which the race drives: rails with posts at the edges, the slab, and piers down to the ground between the roads below. */
export function decks({ T, R, M, ways, at, piece, h }) {
  const EDGE = h + 2.4; // the rail stands where a car is stopped (ground.js, railDecks)
  const THICK = 1.5;
  for (const w of ways)
    for (let i = 0; i < w.L.length - 1; i++) {
      const [p, q] = [w.L[i], w.L[i + 1]];
      if (!p.railed || !q.railed) continue;
      const mb = piece(p).built;
      const low = piece(p).flat; // what hangs below the road neither throws a shadow on it nor is mirrored in it
      const deck = p.deck !== undefined && q.deck !== undefined;
      const race = w === ways[0];
      for (const e of [-1, 1]) {
        if (!deck && T.def.fast) continue; // guardRails did it
        if (e === w.e && w.inn[i]) continue; // towards the other half there is only the strip
        const k = e > 0 ? 1 : 0;
        if (p.lim[k] > 16 || q.lim[k] > 16) continue;
        const [a, b] = [e * (p.lim[k] + 0.9), e * (q.lim[k] + 0.9)];
        const inw = [-p.rx * e, 0, -p.rz * e];
        const out = [p.rx * e, 0, p.rz * e];
        const band = (y0, y1, o0, o1, col, n = inw, skin = "plain", mesh = mb) =>
          face(
            mesh, at(p, a + e * o0, y0), at(q, b + e * o0, y0), at(q, b + e * o1, y1), at(p, a + e * o1, y1), n, skin, col); // prettier-ignore
        if (deck) {
          // a low wall of concrete with a steel tube on it, and the edge of the slab as one sees it from below
          band(0, 0.62, 0, 0.06, CONCRETE, inw, "concrete");
          band(0.62, 0.62, 0.06, 0.4, CONCRETE, UP, "concrete");
          band(-THICK, 0.62, 0.4, 0.4, CONCRETE, out, "concrete", low);
          band(1.0, 1.12, 0.2, 0.2, STEEL);
          band(1.0, 1.12, 0.24, 0.24, STEEL, out);
          if (i % 2 === 0) block(mb, ...at(p, a + e * 0.22, 0.6), 0.04, 0.5, 0.06, p.th, "plain", POST);
        } else {
          band(0.46, 0.56, 0, 0.07, STEEL);
          band(0.56, 0.66, 0.07, 0, STEEL);
          band(0.66, 0.76, 0, 0.07, STEEL);
          band(0.76, 0.86, 0.07, 0, STEEL);
          band(0.46, 0.86, 0.09, 0.09, POST, out);
          if (i % 2 === 0) block(mb, ...at(p, a + e * 0.16), 0.05, 0.84, 0.07, p.th, "plain", POST);
        }
      }
      if (!deck) continue;
      const [l, r] = race ? [w.inn[i] ? -w.inn[i] / 2 : -EDGE - 0.4, EDGE + 0.4] : [-EDGE - 0.4, w.inn[i] / 2];
      face(low, at(p, l, -THICK), at(q, l, -THICK), at(q, r, -THICK), at(p, r, -THICK), [0, -1, 0], "concrete", SHADE);
    }
  for (const D of M.decks || [])
    for (const s of D.piers) {
      const p = T.at(s);
      const m = piece(p);
      const inn = ways[0].inn[Math.round(s / T.ds)] || 0;
      const top = p.deck + 0.8;
      for (const mid of inn ? [0, -inn] : [0]) {
        const Q = (d, y) => at(p, mid + d, y);
        for (const d of [-h * 0.62, h * 0.62]) {
          const [x, , z] = Q(d, 0);
          const down = lowest(R, x, z, p, h) - top;
          block(m.flat, x, down, z, 0.55, -THICK - 0.7 - down, 0.55, p.th, "concrete", CONCRETE);
        }
        block(m.flat, ...Q(0, -THICK - 0.8), h + 1.6, 0.85, 0.7, p.th, "concrete", CONCRETE);
      }
    }
}
/** The ground beside a bridge, as low as it gets: that is where its piers stand. */
function lowest(R, x, z, p, h) {
  let low = 1e9;
  for (const e of [-1, 1]) for (let d = h + 8; d < h + 20; d += 4) low = Math.min(low, R.groundAt(x + p.rx * e * d, z + p.rz * e * d)); // prettier-ignore
  return low - 0.8;
}
/** Is a place under or beside one of the bridges (nothing is planted there)? */
export const nearBridge = (M, x, z, room = 0) =>
  (M.over || []).some(([a, b, dx, dz, wide]) => {
    const [ex, ez] = [x - a, z - b];
    return Math.abs(ex * dx + ez * dz) < 115 && Math.abs(-ex * dz + ez * dx) < wide + 11 + room && hyp(ex, ez) < 130;
  });

/** The wall that keeps the noise of the road from a town behind it: panels of ribbed concrete between posts, a band of colour, clear panes on top. from, to = places in metres of the map; it stands beyond the other roadway. */
export function acoustic(c, { from, to, high = 5.4, side = -1 }) {
  const { T, ways, piece, at, h, rnd, mark } = c;
  const L = ways[0].L;
  const inn = ways[0].inn;
  const [a, b] = [from, to].map((q) => T.locate(...q).i);
  const off = (i) => side * ((side < 0 ? inn[i] || 0 : 0) + h + 5.2);
  const STEP = 2; // points of the road for one panel
  for (let i = Math.min(a, b); i + STEP <= Math.max(a, b); i += STEP) {
    const [p, q] = [L[i], L[i + STEP]];
    if (!p || !q) break;
    const mb = piece(p).built;
    const ends = Math.min(1, 0.45 + (i - Math.min(a, b)) / 26, 0.45 + (Math.max(a, b) - i) / 26); // it rises in steps at its ends
    const y = Math.round(high * ends * 2) / 2;
    const n = [-p.rx * side, 0, -p.rz * side];
    const [d, e] = [off(i), off(i + STEP)];
    const wall = (y0, y1, o, col, skin = "concrete", N = n) => face(mb, at(p, d + side * o, y0), at(q, e + side * o, y0), at(q, e + side * o, y1), at(p, d + side * o, y1), N, skin, col); // prettier-ignore
    const back = n.map((v) => -v);
    const tone = 0.94 + rnd(i, 371) * 0.1;
    const SAND = [0.7 * tone, 0.64 * tone, 0.54 * tone];
    const top = y - (y > 3 ? 1.2 : 0);
    wall(-0.8, 0.7, 0, [0.62, 0.6, 0.56]);
    wall(0.7, top, 0, SAND);
    wall(top * 0.62, top * 0.62 + 0.55, -0.04, (i / STEP) % 8 < 6 ? [0.5, 0.42, 0.32] : [0.42, 0.45, 0.4], "plain");
    wall(-0.8, top, 0.35, SAND.map((v) => v * 0.8), "concrete", back); // prettier-ignore
    face(mb, at(p, d, top), at(q, e, top), at(q, e + side * 0.35, top), at(p, d + side * 0.35, top), UP, "concrete", [0.8, 0.76, 0.68]); // prettier-ignore
    // ribs that the low sun draws
    for (let k = 1; k < 4; k++) { const u = k / 4; const P = (o, Y) => { const [A, B] = [at(p, d - side * o, Y), at(q, e - side * o, Y)]; return A.map((v, j) => v + (B[j] - v) * u); }; const w = 0.09; const [t, r] = [p.tx * w, p.tz * w]; const [A, B, C, D] = [P(0.1, 0.72), P(0.1, 0.72), P(0.1, top * 0.6), P(0.1, top * 0.6)]; face(mb, [A[0] - t, A[1], A[2] - r], [B[0] + t, B[1], B[2] + r], [C[0] + t, C[1], C[2] + r], [D[0] - t, D[1], D[2] - r], n, "plain", SAND.map((v) => v * 1.12)); } // prettier-ignore
    if (y > 3) {
      wall(top, y, 0.12, [0.6, 0.74, 0.8], "plain");
      wall(y - 0.08, y, 0.1, STEEL, "plain");
      wall(top, y, 0.2, [0.5, 0.62, 0.68], "plain", back);
    }
    block(mb, ...at(p, d + side * 0.12, -0.5), 0.17, y + 0.6, 0.24, p.th, "concrete", CONCRETE);
    mark(...[0, 2].map((k) => at(p, d, 0)[k]), 3);
  }
}
