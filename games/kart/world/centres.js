// The two shopping centres that everybody here knows, built by hand after photographs (none is shipped):
//   arcade = Gan Shmuel: halls of grey sheet metal, before them a covered walk with a curved cream roof on white ribs, a band of crimson slats with oval signs over it,
//            and here and there a leaning wall of salmon-red metal over a yellow beam;
//   cream  = Alon Ein Shemer at Karkur junction: houses "of a village of the thirties", cream plaster between dark pillars, arches below, tall windows with iron balconies above.
import { block, face, level } from "./land.js";
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const CRIMSON = [0.74, 0.05, 0.08];
const SALMON = [1.12, 0.42, 0.27];
const YELLOW = [0.98, 0.74, 0.04];
const CREAM = [1.02, 0.95, 0.76];
const RIB = [0.96, 0.96, 0.94];
const STONE = [0.86, 0.79, 0.64];
const GREY = [0.66, 0.68, 0.72];
const DARK = [0.13, 0.14, 0.16];
const LEAF = [0.12, 0.29, 0.09];
/** Shops that are there but not on the map, for signs that would be empty. */
const MORE = { arcade: ["ארומה", "H&O", "וניליה", "דקטלון", "קפה לנדוור", "אנגוס", "פסטה בסטה"], cream: ["קסטרו", "FOX", "מנגו", "ארומה", "ADIDAS", "GOOD"] }; // prettier-ignore
const OVAL = [["#c4161c", 900], ["#16283f", 800], ["#1b6fb8", 800], ["#1d1d1f", 800], ["#0b7f45", 800]]; // prettier-ignore

/** One colour for every name, so that it needs one picture only. */
const tone = (text) => [...text].reduce((s, q) => s * 3 + q.charCodeAt(0), 0) % 997;

/** What a wall is measured by: P(t, out, y) = t metres along it, out metres before it, y over the ground there. */
function along(c, A, B, l, n, [cx, cz]) {
  const zero = c.R.groundAt(cx, cz);
  const lie = [A, B].map(([x, z]) => c.R.groundAt(x + n[0] * 3, z + n[2] * 3) - zero);
  return (t, out, y) => {
    const u = t / l;
    return [A[0] + (B[0] - A[0]) * u + n[0] * out, y + lie[0] + (lie[1] - lie[0]) * u, A[1] + (B[1] - A[1]) * u + n[2] * out]; // prettier-ignore
  };
}

/** A fan of stiff leaves on the ground, as they grow in the beds before the shops. */
function cycad(mb, [x, y, z], s, turn) {
  for (let i = 0; i < 7; i++) {
    const a = turn + i * 0.8976;
    const [u, w] = [Math.sin(a), Math.cos(a)];
    const M = [x + u * s * 0.55, y + s * 0.62, z + w * s * 0.55];
    const T = [x + u * s, y + s * 0.42, z + w * s];
    const k = [-w * s * 0.13, 0, u * s * 0.13];
    const [p, q] = [M.map((v, j) => v + k[j]), M.map((v, j) => v - k[j])];
    const col = LEAF.map((v) => v * (0.8 + (i % 3) * 0.22));
    mb.tri([x, y, z], p, q, col, null, UP);
    mb.tri(T, q, p, col, null, UP);
  }
}

const [REACH, RISE, TOP, FROM] = [4.9, 4.8, 48, 0.35];
/** The curve of the covered walk: g = degrees from the wall (0 = up at the wall, 90 = down on the ground). */
const bow = (g) => [FROM + REACH * Math.sin((g * Math.PI) / 180), RISE * Math.cos((g * Math.PI) / 180)];

/** The covered walk before a wall. m = the meshes, P = the wall, from … to along it; n = where it looks. */
export function walk(m, P, from, to, n, at, seed, rnd) {
  const bays = Math.max(2, Math.round((to - from) / 3.7));
  const w = (to - from) / bays;
  const side = [-n[2], 0, n[0]];
  level(m.built, ...at, (mb) => {
    const long = (o0, y0, o1, y1, nn, skin, col, a = from, b = to) => face(mb, P(a, o0, y0), P(b, o0, y0), P(b, o1, y1), P(a, o1, y1), nn, skin, col); // prettier-ignore
    for (let k = 0; k < bays; k++)
      for (let g = 0; g < TOP; g += 12) {
        const [p, q] = [bow(g + 12), bow(g)];
        const nn = [n[0] * Math.sin((g + 6) / 57.3), Math.cos((g + 6) / 57.3), n[2] * Math.sin((g + 6) / 57.3)];
        long(...p, ...q, nn, "tin", [1.1, 1.02, 0.8], from + k * w, from + (k + 1) * w);
      }
    for (let g = 0; g < TOP; g += 24) long(bow(g + 24)[0], bow(g + 24)[1] - 0.06, bow(g)[0], bow(g)[1] - 0.06, DOWN, "plain", [0.42, 0.42, 0.42]); // prettier-ignore
    const [o, y] = bow(TOP);
    long(o + 0.02, y - 0.16, o + 0.02, y + 0.04, n, "plain", YELLOW);
    // the band of crimson slats
    long(0.5, 4.95, 0.5, 6.3, n, "plain", [0.32, 0.02, 0.03]);
    long(0, 6.3, 0.5, 6.3, UP, "plain", CRIMSON);
    for (let k = 0; k < 4; k++) long(0.56, 4.98 + k * 0.33, 0.62, 5.2 + k * 0.33, n, "plain", CRIMSON);
    // the pavement, the bed for the plants
    long(0, 0.09, 7.2, 0.09, UP, "plain", [0.55, 0.31, 0.24]);
    long(6.1, 0, 6.1, 0.75, n, "concrete", STONE);
    long(5.4, 0.75, 6.1, 0.75, UP, "concrete", STONE);
    // ribs: the curve of the roof goes on down to the ground
    for (let k = 0; k <= bays; k++) {
      const end = k === 0 || k === bays;
      const [e, thick, col] = end ? [0.24, 0.34, CRIMSON] : [0.07, 0.2, RIB];
      const t = Math.min(to - e, Math.max(from + e, from + k * w));
      const G = end ? [2, 18, 34, 50, 64, 78, 90] : [TOP, 62, 76, 90];
      for (let i = 0; i + 1 < G.length; i++) {
        const [p, q] = [bow(G[i]), bow(G[i + 1])];
        const out = (v) => [v[0] + thick * 0.8, v[1] + thick * 0.6];
        const [p2, q2] = [out(p), out(q)];
        long(...q2, ...p2, [n[0], 0.5, n[2]], "plain", col, t - e, t + e);
        for (const d of [-1, 1]) face(mb, P(t + d * e, ...q), P(t + d * e, ...q2), P(t + d * e, ...p2), P(t + d * e, ...p), side.map((v) => v * -d), "plain", col.map((v) => v * 0.8)); // prettier-ignore
      }
      if (!end) {
        const [a, b] = [P(t - 0.06, 3.5, 0), P(t + 0.06, 3.5, 3.5)];
        face(mb, a, [b[0], a[1], b[2]], b, [a[0], b[1], a[2]], n, "plain", [0.55, 0.5, 0.46]);
      }
    }
  });
  level(m.solid, ...at, (mb) => {
    for (let k = 0; k < bays; k++) if (rnd(seed + k, 21) < 0.85) cycad(mb, P(from + (k + 0.5) * w, 5.2, 0.35), 1.15 + rnd(k, seed) * 0.5, k); // prettier-ignore
  });
}

/** A leaning wall of corrugated metal over a yellow beam, with doors under it. */
export function lean(mb, P, from, to, high, n, near = true) {
  const side = [-n[2], 0, n[0]];
  const put = (o0, y0, o1, y1, nn, skin, col, a = from, b = to) => face(mb, P(a, o0, y0), P(b, o0, y0), P(b, o1, y1), P(a, o1, y1), nn, skin, col); // prettier-ignore
  const parts = Math.max(1, Math.round((to - from) / 5));
  const at = (y) => 2.2 * (1 - (y - 4.6) / (high - 4.6));
  for (let k = 0; k < parts; k++) {
    const [a, b] = [from + ((to - from) * k) / parts, from + ((to - from) * (k + 1)) / parts];
    put(2.2, 4.6, 0, high, [n[0], 0.3, n[2]], "tin", SALMON, a, b);
    if (near) put(0.05, 0, 0.05, 3.4, n, "shop" + "BAC"[k % 3], [1.05, 1.04, 1], a, b);
    if (near) put(at(5) + 0.06, 5, 0.06, high, [n[0], 0.3, n[2]], "plain", [0.95, 0.85, 0.72], a, a + 0.12);
  }
  const [y0, y1] = [high - 2.2, high - 1.4];
  put(at(y0) + 0.08, y0, at(y1) + 0.08, y1, [n[0], 0.3, n[2]], "plain", DARK, from + 1, to - 1);
  put(2.3, 3.4, 2.3, 4.7, n, "plain", YELLOW);
  put(0, 3.4, 2.3, 3.4, DOWN, "plain", [0.7, 0.68, 0.62]);
  put(2.3, 4.7, 2.1, 4.7, UP, "plain", YELLOW);
  for (const [t, d] of [[from, -1], [to, 1]]) { // prettier-ignore
    face(mb, P(t, 0, 4.6), P(t, 2.2, 4.6), P(t, 0, high), P(t, 0, high), side.map((v) => v * -d), "tin", SALMON.map((v) => v * 0.85)); // prettier-ignore
    face(mb, P(t, 0, 3.4), P(t, 2.3, 3.4), P(t, 2.3, 4.7), P(t, 0, 4.7), side.map((v) => v * -d), "plain", YELLOW.map((v) => v * 0.85)); // prettier-ignore
  }
}

/** The walls that carry the names nearest to them: [[edge, metres along it, text] …]. */
function hang(E, names, least) {
  return names.flatMap(([x, z, text]) => {
    let best = null;
    E.forEach(([A, B, l], i) => {
      if (l < least) return;
      const u = Math.max(3.2, Math.min(l - 3.2, ((x - A[0]) * (B[0] - A[0]) + (z - A[1]) * (B[1] - A[1])) / l));
      const d = Math.hypot(A[0] + ((B[0] - A[0]) * u) / l - x, A[1] + ((B[1] - A[1]) * u) / l - z);
      if (!best || d < best.d) best = { d, i, u };
    });
    return best ? [[best.i, best.u, text]] : [];
  });
}
/** Places for signs along l metres, every `step`: the known names where they belong, the others in between. */
function rowOf(l, step, mine, more, seed) {
  const n = Math.max(1, Math.floor((l - 3) / step));
  const at = (k) => (l * (k + 0.5)) / n;
  const out = Array.from({ length: n }, (_, k) => [at(k), null]);
  for (const [, u, text] of mine) {
    const free = out.filter((q) => !q[1]).sort((a, b) => Math.abs(a[0] - u) - Math.abs(b[0] - u))[0];
    if (free) free[1] = text;
  }
  out.forEach((q, k) => (q[1] ??= (seed + k) % 4 ? more[(seed + k * 3) % more.length] : ""));
  return out;
}
const roofOf = (mb, L, tris, y, col = [0.9, 0.9, 0.88]) => {
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, d] = [0, 1, 2].map((j) => [L[tris[i + j]][0], y, L[tris[i + j]][1]]);
    face(mb, a, b, d, d, UP, "roof", col);
  }
};

export const LOOK = {
  arcade(c, { L, E, tris, cx, cz, m, seed, near }, names) {
    const { R, rnd, boards } = c;
    const HIGH = 10.4;
    const sink = Math.max(0, R.groundAt(cx, cz) - Math.min(...L.map(([x, z]) => R.groundAt(x, z)))) + 0.6;
    const mine = hang(E, names, 16);
    E.forEach(([A, B, l], i) => {
      if (l < 0.3) return;
      const n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
      const P = along(c, A, B, l, n, [cx, cz]);
      const S = (t, y) => [A[0] + ((B[0] - A[0]) * t) / l, y, A[1] + ((B[1] - A[1]) * t) / l]; // the hall itself stands straight
      const front = l > 16;
      // no walk where the race passes close by
      const clear = (t) => {
        const [x, , z] = P(t, 7.5, 0);
        return Math.abs(c.T.locate(x, z).d) > c.h + 4;
      };
      let [t0, t1] = [0, l];
      if (front && near) {
        while (t0 < l && !clear(t0)) t0 += 1;
        while (t1 > t0 && !clear(t1)) t1 -= 1;
      }
      const red = front ? Math.min(9, l * 0.2) : l > 6 && rnd(seed + i, 2) < 0.6 ? l : 0;
      level(m.built, cx, cz, (mb) => {
        const wall = (a, b, y0, y1, skin, col) => face(mb, S(a, y0), S(b, y0), S(b, y1), S(a, y1), n, skin, col);
        const bays = near ? Math.max(1, Math.round(l / 5)) : 1;
        for (let k = 0; k < bays; k++) {
          const [a, b] = [(l * k) / bays, (l * (k + 1)) / bays];
          wall(a, b, -sink, 0, "concrete", [0.8, 0.77, 0.7]);
          wall(a, b, 0, 3.6, front && k % 4 !== 3 ? "shop" + "ABC"[(seed + k) % 3 | 0] : "ashlar", front ? [0.95, 0.93, 0.9] : [1, 0.98, 0.93]); // prettier-ignore
          wall(a, b, 3.6, 5, "tin", front ? [0.4, 0.41, 0.43] : [0.8, 0.8, 0.8]);
          wall(a, b, 5, HIGH, "blank", GREY);
        }
        // the joints between the sheets
        if (near) for (const y of [6.6, 7.9, 9.2]) face(mb, S(0, y).map((v, j) => v + n[j] * 0.04), S(l, y).map((v, j) => v + n[j] * 0.04), S(l, y + 0.09).map((v, j) => v + n[j] * 0.04), S(0, y + 0.09).map((v, j) => v + n[j] * 0.04), n, "plain", [0.33, 0.35, 0.38]); // prettier-ignore
        wall(0, l, HIGH - 0.02, HIGH + 0.25, "plain", [0.86, 0.87, 0.88]);
        if (red && near) lean(mb, P, front ? l - red : 0, l, HIGH - 0.3, n);
      });
      if (!front || !near) return;
      if (Math.min(t1, l - red - 0.4) - t0 > 8) walk(m, P, t0 + 0.2, Math.min(t1, l - red - 0.4), n, [cx, cz], seed + i * 7, rnd);
      level(m.board, cx, cz, (mb) =>
        rowOf(l - red, 7.4, mine.filter((q) => q[0] === i), MORE.arcade, seed + i).forEach(([t, text]) => {
          const [fg, weight] = OVAL[tone(text) % OVAL.length];
          boards.panel(mb, P(t + 2, 0.8, 4.4), P(t - 2, 0.8, 4.4), P(t - 2, 0.8, 6.9), P(t + 2, 0.8, 6.9), n, text, { bg: "#f3ead0", fg, weight, round: true }); // prettier-ignore
        }),
      ); // prettier-ignore
    });
    level(m.built, cx, cz, (mb) => {
      roofOf(mb, L, tris, HIGH - 0.1);
      for (let k = 0; k < 6; k++) {
        const p = L[tris[(k * 5) % tris.length]];
        block(mb, cx * 0.5 + p[0] * 0.5, HIGH - 0.2, cz * 0.5 + p[1] * 0.5, 1.6, 1.3, 1, k, "tin", GREY);
      }
    });
  },

  cream(c, { L, E, tris, cx, cz, m, seed, near }, names) {
    const { R, rnd, boards } = c;
    const HIGH = 9;
    const sink = Math.max(0, R.groundAt(cx, cz) - Math.min(...L.map(([x, z]) => R.groundAt(x, z)))) + 0.6;
    const mine = hang(E, names, 6);
    const PLASTER = [[1.08, 0.98, 0.78], [0.98, 0.85, 0.63], [1.1, 1.02, 0.86]]; // prettier-ignore
    E.forEach(([A, B, l], i) => {
      if (l < 0.3) return;
      const n = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
      const S = (t, o, y) => [A[0] + ((B[0] - A[0]) * t) / l + n[0] * o, y, A[1] + ((B[1] - A[1]) * t) / l + n[2] * o];
      const parts = l > 5 ? Math.max(1, Math.round(l / 6.6)) : 1;
      const w = l / parts;
      const signs = rowOf(l, l / parts + 0.01, mine.filter((q) => q[0] === i), MORE.cream, seed + i * 3); // prettier-ignore
      level(m.built, cx, cz, (mb) => {
        const put = (a, b, y0, y1, o, skin, col) => face(mb, S(a, o, y0), S(b, o, y0), S(b, o, y1), S(a, o, y1), n, skin, col); // prettier-ignore
        for (let k = 0; k < parts; k++) {
          const [a, b, mid] = [k * w, (k + 1) * w, (k + 0.5) * w];
          const col = PLASTER[Math.floor(rnd(seed + i * 5 + (k >> 1), 3) * 3)];
          put(a, b, -sink, 0, 0, "concrete", [0.6, 0.58, 0.55]);
          put(a, b, 0, HIGH, 0, "blank", col);
          if (l < 5) continue;
          // below: an arch or a wide window
          const arch = rnd(seed + i * 7 + k, 5) < 0.62;
          const skin = "shop" + "ABC"[Math.floor(rnd(seed + k, i + 9) * 3)];
          if (arch && near) {
            const [r, y] = [1.75, 2.3];
            for (const [d, q, s, tone] of [[0.05, r + 0.3, "plain", [1.02, 0.97, 0.86]], [0.1, r, "plain", [1.25, 0.98, 0.6]]]) { // prettier-ignore
              if (q > r) put(mid - q, mid + q, 0, y, d, s, tone);
              for (let j = 0; j < 8; j++) {
                const [g, h] = [(j / 8) * Math.PI, ((j + 1) / 8) * Math.PI];
                const tip = S(mid, d, y);
                face(mb, tip, S(mid - Math.cos(g) * q, d, y + Math.sin(g) * q), S(mid - Math.cos(h) * q, d, y + Math.sin(h) * q), tip, n, s, tone); // prettier-ignore
              }
            }
            put(mid - r, mid + r, 0.1, y + 0.02, 0.1, skin, [1.15, 1.08, 0.95]);
            put(mid - r, mid + r, y - 0.06, y + 0.06, 0.13, "plain", DARK);
            put(mid - 0.05, mid + 0.05, y, y + r, 0.13, "plain", DARK);
          } else put(mid - 2.3, mid + 2.3, 0.1, 3.3, 0.06, skin, [1.12, 1.06, 0.95]);
          if (!near) {
            put(mid - 1.6, mid + 1.6, 5.7, 7.6, 0.05, "plain", [0.2, 0.23, 0.26]);
            continue;
          }
          // above: tall windows with cream bars, some with a balcony of iron
          const twin = rnd(seed + k, i + 31) < 0.75;
          for (const u of twin ? [-1.35, 1.35] : [0]) {
            const x = mid + u;
            put(x - 0.72, x + 0.72, 5.38, 7.72, 0.04, "plain", [1.02, 0.97, 0.86]);
            put(x - 0.58, x + 0.58, 5.5, 7.6, 0.07, "plain", rnd(x + seed, k) < 0.3 ? [1.35, 1.1, 0.68] : [0.16, 0.2, 0.24]); // prettier-ignore
            put(x - 0.03, x + 0.03, 5.5, 7.6, 0.09, "plain", DARK);
            for (const y of [6.2, 6.9]) put(x - 0.58, x + 0.58, y - 0.025, y + 0.025, 0.09, "plain", DARK);
            if (rnd(x, seed + k) < 0.55) {
              const [y, o] = [5.3, 0.7];
              face(mb, S(x - 0.95, 0, y), S(x + 0.95, 0, y), S(x + 0.95, o, y), S(x - 0.95, o, y), UP, "plain", STONE);
              face(mb, S(x - 0.95, 0, y - 0.3), S(x + 0.95, 0, y - 0.3), S(x + 0.95, o, y - 0.16), S(x - 0.95, o, y - 0.16), DOWN, "plain", STONE.map((v) => v * 0.7)); // prettier-ignore
              put(x - 0.95, x + 0.95, y - 0.16, y, o, "plain", STONE);
              put(x - 0.95, x + 0.95, y + 0.86, y + 0.93, o, "plain", DARK);
              for (let j = 0; j <= 8; j++) put(x - 0.95 + j * 0.234, x - 0.92 + j * 0.234, y, y + 0.9, o, "plain", DARK); // prettier-ignore
            }
          }
          // a lean-to of tiles over the shop
          if (rnd(seed + i + k, 14) < 0.3) face(mb, S(a + 0.3, 1.5, 4), S(b - 0.3, 1.5, 4), S(b - 0.3, 0, 4.8), S(a + 0.3, 0, 4.8), [n[0], 1.6, n[2]], "tiles", [1, 0.86, 0.78]); // prettier-ignore
          // a lantern
          block(mb, ...S(a + 0.75, 0.42, 3.5), 0.15, 0.42, 0.15, 0, "plain", [1.7, 1.35, 0.75]);
          block(mb, ...S(a + 0.75, 0.42, 3.92), 0.2, 0.08, 0.2, 0, "plain", DARK);
          put(a + 0.6, a + 0.66, 3.4, 4.2, 0.1, "plain", DARK);
        }
        if (l > 5) for (let k = 0; k <= parts; k++) block(mb, ...S(Math.min(l - 0.3, Math.max(0.3, k * w)), 0.08, -sink), 0.3, HIGH + sink - 0.4, 0.14, Math.atan2(n[0], n[2]), "plain", [0.42, 0.42, 0.42]); // prettier-ignore
        put(0, l, HIGH - 0.25, HIGH + 0.05, 0.16, "plain", [1, 0.95, 0.84]);
      });
      if (!near || l < 5) return;
      level(m.board, cx, cz, (mb) =>
        signs.forEach(([t, text]) => {
          if (!text) return;
          const bg = ["#fbf6e8", "#15181c", "#c4161c"][tone(text) % 3];
          boards.panel(mb, S(t + 1.7, 0.14, 4.2), S(t - 1.7, 0.14, 4.2), S(t - 1.7, 0.14, 5.1), S(t + 1.7, 0.14, 5.1), n, text, { bg, fg: bg === "#fbf6e8" ? "#15181c" : "#fff" }); // prettier-ignore
        }),
      ); // prettier-ignore
    });
    level(m.built, cx, cz, (mb) => {
      roofOf(mb, L, tris, HIGH - 1);
      // the inner side of the parapet and dark sheets that make electricity
      for (const [A, B, l] of E) if (l > 5) face(mb, [A[0], HIGH - 1, A[1]], [B[0], HIGH - 1, B[1]], [B[0], HIGH, B[1]], [A[0], HIGH, A[1]], [-(B[1] - A[1]) / l, 0, (B[0] - A[0]) / l], "blank", [1.05, 0.97, 0.8]); // prettier-ignore
      for (let k = 0; k < 4; k++) {
        const p = L[tris[(k * 4) % tris.length]];
        const [x, z] = [cx * 0.55 + p[0] * 0.45, cz * 0.55 + p[1] * 0.45];
        face(mb, [x - 2.6, HIGH - 0.8, z - 1.5], [x + 2.6, HIGH - 0.8, z - 1.5], [x + 2.6, HIGH - 0.1, z + 1.5], [x - 2.6, HIGH - 0.1, z + 1.5], UP, "solar"); // prettier-ignore
      }
    });
  },
};
export const lookOf = (M, x, z) => (M.looks || []).find(([, a, b, r]) => Math.hypot(a - x, b - z) < r)?.[0];
