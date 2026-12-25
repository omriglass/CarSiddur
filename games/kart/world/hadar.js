// Herzl street and Hadar HaCarmel in Haifa (land.style = "hadar"): houses of three to five floors that stand flat along the street, each with shops below and balconies above,
// jacarandas on the pavement, lamps hung on wires from house to house. The map gives every house its place and outline; how it looks is made by rule, after photographs (none is shipped).
import { block, face, level } from "./land.js";
import { person, put } from "./people.js";
import { parkedCar } from "./parkedcar.js";
import { oldFront, oldRoof } from "./downtown.js";
import { highrise } from "./towers.js";
import { cooler, furnish, poles, styleAt } from "./danstreets.js";
import { ROOFS } from "../engine/roof.js";
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const FLOOR = 3.15;
const SHOP = 3.7;
const TALL = 2.95; // a shop from the pavement to its awning
const DARK = [0.13, 0.14, 0.15];
const TINT = [[0.84, 0.82, 0.78], [0.8, 0.74, 0.65], [0.74, 0.72, 0.69], [0.79, 0.74, 0.65], [0.77, 0.67, 0.58], [0.71, 0.73, 0.74], [0.88, 0.86, 0.82]]; // prettier-ignore
const PLASTER = [[1.02, 1.06, 1.2], [0.95, 0.99, 1.12], [0.88, 0.93, 1.07], [1, 0.99, 1.02], [0.84, 0.86, 0.95], [0.97, 0.93, 0.92]]; // prettier-ignore
const AWNING = [[0.45, 0.07, 0.1], [0.1, 0.12, 0.14], [0.12, 0.3, 0.2], [0.78, 0.74, 0.66], [0.13, 0.22, 0.42], [0.72, 0.35, 0.1]]; // prettier-ignore
/** Shops of the street: made up, but it could be any of them. */
const NAMES = ["נעלי הדר", "הכול בעשר", "בורקס הרצל", "תיקון סלולר", "אופטיקה", "חמוצי הכרמל", "מאפיית הדר", "בגדי ילדים", "צורפות", "פאות ומגבעות", "כלי בית", "השעון המדויק", "פלאפל הנביאים", "חייט", "ספרים ישנים", "קפה טורקי", "סנדלרייה", "תבלינים", "עולם הכפתורים", "ג׳ינס 1+1", "מזוודות", "גלידת הרצל", "מתנות", "המכבסה", "דגים", "פיצוחים", "חשמל ותאורה", "שווארמה"]; // prettier-ignore
const NAMES_DAN = ["מאפיית בורוכוב", "הכול בעשר", "פלאפל הראשונים", "תיקון סלולר", "אופטיקה", "קפה הבורסה", "פיצה שניידרמן", "בגדי ילדים", "יהלומים", "מספרה", "כלי בית", "שעונים", "מכולת ברכה", "חייט", "ספרים ישנים", "בית מרקחת", "סנדלרייה", "גלידה בגינה", "סושי", "פרחים", "מזוודות", "קפה המעיין", "מתנות", "המכבסה", "ירקות", "פיצוחים", "מיצים", "שווארמה"]; // prettier-ignore
const STYLE = [
  { bg: "#c8202c", fg: "#ffffff", weight: 900 },
  { bg: "#17191c", fg: "#f3d27a", weight: 900 },
  { bg: "#f4f0e4", fg: "#1c4f9c", weight: 900 },
  { bg: "#1f6b46", fg: "#ffffff", weight: 900 },
  { bg: "#f0b51c", fg: "#17191c", weight: 900 },
  { bg: "#22408a", fg: "#ffffff", weight: 900 },
];
const hyp = Math.hypot;

/** Is this a street where people only live? land.quiet = [[from, to, "cut"?] …]: no shops there, but low garden walls, hedges and old trees. */
const quietAt = (c, p) => {
  const C = p.cut && c.T.cuts[p.cut - 1];
  const s = C ? p.s - C.s0 : p.s;
  return (c.M.quiet || []).some(([a, b, cut]) => !!cut === !!C && s >= a && s <= b);
};
/** The light behind a shop window: each shop has its own, or a street is one long shelf. */
const GOODS = [[1.25, 1.18, 1.05], [1.5, 1.12, 0.72], [0.95, 1.25, 1.4], [1.35, 1.38, 1.3], [1.45, 0.95, 0.95], [1, 1.3, 0.95]]; // prettier-ignore
const SPRAY = [[0.1, 0.42, 0.7], [0.8, 0.12, 0.3], [0.95, 0.6, 0.08], [0.15, 0.55, 0.3], [0.5, 0.2, 0.6], [0.08, 0.09, 0.1], [0.92, 0.92, 0.9]]; // prettier-ignore
/** What somebody has sprayed on a shutter: one line, never the same, in one colour with another round it. t0, y0 = its middle and its foot, half = half its width. */
function scribble(mb, w, t0, y0, half, seed, rnd) {
  const L = [];
  const n = 13;
  const waves = 1.5 + rnd(seed, 231) * 3;
  const slant = (rnd(seed, 232) - 0.5) * 0.9;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    L.push([(u * 2 - 1) * half + Math.sin(u * waves * 6.28 + seed) * half * 0.22, 0.75 + Math.sin(u * waves * 6.28 + 1.3) * (0.3 + rnd(seed + i, 233) * 0.35) + (u - 0.5) * slant]); // prettier-ignore
  }
  const s = [(w.B[0] - w.A[0]) / w.l, (w.B[1] - w.A[1]) / w.l];
  const P = (t, y, o) => [w.A[0] + s[0] * (t0 + t) + w.n[0] * o, y0 + y, w.A[1] + s[1] * (t0 + t) + w.n[2] * o];
  const c1 = SPRAY[Math.floor(rnd(seed, 234) * SPRAY.length)];
  const c2 = SPRAY[Math.floor(rnd(seed, 235) * SPRAY.length)];
  for (const [col, wide, out] of [
    [c1, 0.13, 0.05],
    [c2 === c1 ? [0.95, 0.95, 0.93] : c2, 0.045, 0.07],
  ])
    for (let i = 0; i < n; i++) {
      const [a, b] = [L[i], L[i + 1]];
      const l = hyp(b[0] - a[0], b[1] - a[1]) || 1;
      const [x, y] = [(-(b[1] - a[1]) / l) * wide, ((b[0] - a[0]) / l) * wide];
      mb.quad(P(a[0] - x, a[1] - y, out), P(b[0] - x, b[1] - y, out), P(b[0] + x, b[1] + y, out), P(a[0] + x, a[1] + y, out), col, null, w.n); // prettier-ignore
    }
}
/** A house. */
export function hadarHouse(c, { L, E, tris, cx, cz, q, m, floors, kind, seed, area }) {
  if (area < 9) return;
  const { R, T, rnd, shade, boards, h } = c;
  const close = q.d < 120;
  const beside = q.d < 48;
  // a house of note is dressed by hand: { at, floors, skin, tint, name }
  const D = c.M.dress?.find(({ at: [x, z] }) => c.inside(x, z, [0, ...L.flat()]));
  // old = [[polygon, floors, "ruin"?] …]: quarters of low stone houses with arched windows
  const old = !D && area < 600 && (c.M.old || []).find(([L2]) => c.inside(cx, cz, [0, ...L2.flat()]));
  const dan = c.M.look === "dan"; // the houses of Givatayim: white and grey plaster, no stone
  if (D?.high || (dan && !D && floors >= 12)) return highrise(c, { L, cx, cz, floors, seed, m, area }, D);
  if (dan && !D && area > 750 && kind !== "school") {
    // offices and halls: as wide as a street, a few floors high
    const front = ["bands", "grid", "white", "stripes", "bands"][Math.floor(rnd(seed, 24) * 5)];
    return highrise(c, { L, cx, cz, floors, seed, m, area }, { kind: front, high: (floors || 4 + Math.floor(rnd(seed, 25) * 3)) * 3.4, flat: true }); // prettier-ignore
  }
  const n =
    D?.floors ||
    (old && Math.min(old[1] - 1 + Math.floor(rnd(seed, 3) * 2), 4)) ||
    Math.min(
      kind === "home" ? 2 : 14,
      floors || (area < 130 ? 2 : 3) + Math.floor(rnd(seed, 3) * (area > 220 ? 3 : 2)),
    );
  const tones = c.M.look === "dan" ? PLASTER : TINT;
  const tint = D?.tint || tones[Math.floor(rnd(seed, 1) * tones.length)];
  const stone = D ? D.skin !== "blank" : !dan && rnd(seed, 2) < (old ? 0.72 : 0.45); // rough stone, or plaster
  const zero = R.groundAt(cx, cz);
  const lie = (x, z) => R.groundAt(x, z) - zero;
  const low = Math.min(...L.map((p) => lie(...p)));
  // which walls look at the race? there are the shops, and their floor follows the pavement
  const quiet = quietAt(c, q.p);
  const walls = E.map(([A, B, l], i) => {
    const nn = [(B[1] - A[1]) / (l || 1), 0, -(B[0] - A[0]) / (l || 1)];
    let street = false;
    let faces = false; // does it look towards the road at all?
    if (beside && l > (old ? 2.4 : 3) && D?.shops !== false) {
      const mid = [(A[0] + B[0]) / 2 + nn[0], (A[1] + B[1]) / 2 + nn[2]];
      let g = T.locate(...mid);
      let road = h;
      for (const C of T.cuts) {
        if (!C.name || C.avenue) continue;
        const near = C.pts.reduce((a, o) =>
          hyp(o.x - mid[0], o.z - mid[1]) < hyp(a.x - mid[0], a.z - mid[1]) ? o : a,
        );
        if (hyp(near.x - mid[0], near.z - mid[1]) < hyp(g.p.x - mid[0], g.p.z - mid[1]))
          [g, road] = [{ p: near }, C.half];
      }
      const far = hyp(g.p.x - mid[0], g.p.z - mid[1]) || 1;
      faces = far < 40 && ((g.p.x - mid[0]) * nn[0] + (g.p.z - mid[1]) * nn[2]) / far > -0.2;
      street = far < road + (D?.reach || 13) && ((g.p.x - mid[0]) * nn[0] + (g.p.z - mid[1]) * nn[2]) / far > 0.62;
    }
    return { A, B, l, n: nn, i, street, faces, shop: street && !quiet && !(old && rnd(seed + i, 217) > 0.16) };
  });
  const shops = walls.filter((w) => w.shop);
  const base = Math.max(0, ...walls.filter((w) => w.street).flatMap((w) => [w.A, w.B].map(([x, z]) => lie(x, z)))); // the first floor lies over the highest corner of the pavement
  const top = base + SHOP + (n - 1) * FLOOR;
  /** Where the awning of a shop hangs: over the middle of its piece of pavement. */
  const hangAt = (P, a, b, first) => {
    const [x, , z] = P((a + b) / 2, 0);
    return Math.min(first - 0.75, lie(x, z) + TALL);
  };
  const skinOf = (w, b, k) => {
    if (D?.skin) return D.skin;
    if (old && (w.faces || w.street)) return stone ? "ashlar" : "blank";
    const r = rnd(seed + b * 5 + w.i * 11, w.street ? 7 : k + 3); // on the street a column of balconies runs from floor to floor
    if (w.street) return r < 0.46 ? "loggia" : r < 0.66 ? "salon" : stone ? "stone" : "white";
    return r < 0.3 ? "white" : r < 0.62 ? (stone ? "stone" : "white") : r < 0.76 ? "salon" : stone ? "ashlar" : "blank";
  };
  const blank = (dan ? [0.98, 0.99, 1.03] : [0.98, 0.93, 0.83]).map((v, i) => v * tint[i]);
  const stilts = dan && !D && kind === "flats" && rnd(seed, 23) < 0.62; // it stands on pillars, with cars and bicycles under it

  for (const [mb0, near] of close
    ? [
        [m.close, true],
        [m.afar, false],
      ]
    : [[m.built, false]])
    // prettier-ignore
    level(mb0, cx, cz, (mb) => {
      for (const w of walls) {
        if (w.l < 0.3) continue;
        const P = (t, y, out = 0) => [w.A[0] + ((w.B[0] - w.A[0]) * t) / w.l + w.n[0] * out, y, w.A[1] + ((w.B[1] - w.A[1]) * t) / w.l + w.n[2] * out]; // prettier-ignore
        const wall = (a, b, y0, y1, skin, col = tint) => face(mb, P(a, y0), P(b, y0), P(b, y1), P(a, y1), w.n, skin, col);
        const bays = Math.max(1, Math.round(w.l / (near ? 4.3 : 13)));
        const wide = w.l / bays;
        const first = base + SHOP;
        if (!near) {
          wall(0, w.l, low - 0.3, first, stone ? "ashlar" : "blank", stone ? tint : blank);
          for (let y = first; y < top - 0.1; y += FLOOR * 3)
            for (let b = 0; b < bays; b++) wall(b * wide, (b + 1) * wide, y, Math.min(top, y + FLOOR * 3), "tower", dan ? tint : undefined);
          wall(0, w.l, top, top + 0.8, "blank", blank);
          continue;
        }
        for (let b = 0; b < bays; b++) {
          const [a0, a1] = [b * wide, (b + 1) * wide];
          const narrow = wide < 2.4;
          // the ground floor
          if (stilts && beside && w.faces && !w.shop && !narrow) {
            // open between the pillars: a dark ceiling, a wall far back
            wall(a0, a1, low - 0.3, first - 0.5, "plain", [0.3, 0.29, 0.27].map((v) => v * (0.75 + 0.2 * ((b * 7) % 3))));
            wall(a0, a1, first - 0.5, first, "blank", blank);
            for (const t of [a0 + 0.25, a1 - 0.25]) {
              const [x, , z] = P(t, 0, 0.14);
              block(mb, x, low - 0.3, z, 0.17, first - 0.4 - low, 0.17, 0, "blank", blank);
            }
          } else if (quiet && beside && !narrow && !old) {
            // somebody lives on the ground floor too
            wall(a0, a1, low - 0.3, first - FLOOR, stone ? "ashlar" : "blank", stone ? tint : blank);
            wall(a0, a1, first - FLOOR, first, stone ? "stone" : "white");
          } else if (w.shop && !narrow) {
            const [g0, g1] = [a0, a1].map((t) => lie(P(t, 0, 1.5)[0], P(t, 0, 1.5)[2]));
            const r = rnd(seed + b, 40 + w.i);
            const [t0, t1] = [g0, g1].map((g) => Math.min(first - 0.75, g + TALL)); // on a slope the shops go down with the pavement
            face(mb, P(a0, g0 + 0.1), P(a1, g1 + 0.1), P(a1, t1), P(a0, t0), w.n, "shop" + (r < 0.45 ? "A" : r < 0.8 ? "B" : "C"), GOODS[Math.floor(rnd(seed + b * 13, 46 + w.i) * GOODS.length)]);
            if (r >= 0.8 && rnd(seed + b * 3, 45) < 0.6) level(m.fine, cx, cz, (mb2) => scribble(mb2, w, (a0 + a1) / 2, (g0 + g1) / 2 + 0.55, Math.min(1.5, wide * 0.36), seed * 3 + b, rnd)); // prettier-ignore // prettier-ignore
            face(mb, P(a0, t0), P(a1, t1), P(a1, first), P(a0, first), w.n, stone ? "ashlar" : "blank", stone ? tint : blank); // prettier-ignore
          } else wall(a0, a1, low - 0.3, first, stone ? "ashlar" : "blank", stone ? tint : blank);
          for (let k = 1; k < n; k++) {
            const y = first + (k - 1) * FLOOR;
            const skin = narrow ? (stone ? "ashlar" : "blank") : skinOf(w, b, k);
            wall(a0, a1, y, y + FLOOR, skin, skin === "blank" ? blank : tint);
            if (skin !== "loggia" || !(w.street || (beside && rnd(seed + b, k) < 0.5))) continue;
            // a balcony: a slab, and an iron rail or a wall of plaster round it
            const [d, b0, b1] = [w.street ? 1.25 : 0.95, a0 + 0.22, a1 - 0.22];
            const iron = rnd(seed, 9) < 0.6;
            const [skin2, col] = iron ? ["rail", [1, 1, 1]] : ["blank", blank.map((v) => v * 1.04)];
            const up = y + 0.98;
            face(mb, P(b0, y - 0.04, d), P(b1, y - 0.04, d), P(b1, up, d), P(b0, up, d), w.n, skin2, col);
            const s = [(w.B[0] - w.A[0]) / w.l, 0, (w.B[1] - w.A[1]) / w.l];
            face(mb, P(b0, y - 0.04), P(b0, y - 0.04, d), P(b0, up, d), P(b0, up), s.map((v) => -v), skin2, col); // prettier-ignore
            face(mb, P(b1, y - 0.04, d), P(b1, y - 0.04), P(b1, up), P(b1, up, d), s, skin2, col);
            face(mb, P(b0, y - 0.05), P(b1, y - 0.05), P(b1, y - 0.05, d), P(b0, y - 0.05, d), DOWN, "plain", [0.52, 0.49, 0.43]); // prettier-ignore
            face(mb, P(b0, y + 0.06), P(b1, y + 0.06), P(b1, y + 0.06, d), P(b0, y + 0.06, d), UP, "plain", [0.62, 0.55, 0.47]); // prettier-ignore
            if (k === n - 1 && w.street) {
              // over the highest one there is a roof of its own
              face(mb, P(b0, y + 2.75), P(b1, y + 2.75), P(b1, y + 2.6, d), P(b0, y + 2.6, d), DOWN, "plain", [0.5, 0.47, 0.42]); // prettier-ignore
              face(mb, P(b0, y + 2.6, d), P(b1, y + 2.6, d), P(b1, y + 2.85, d), P(b0, y + 2.85, d), w.n, "blank", blank);
            }
          }
        }
        wall(0, w.l, top, top + 0.85, stone ? "ashlar" : "blank", stone ? tint : blank);
        if (stone && w.faces && w.l > 2.5) {
          // a cornice under the roof, a string course over the ground floor, sills and lintels: what the sun draws a line under
          const s = [(w.B[0] - w.A[0]) / w.l, 0, (w.B[1] - w.A[1]) / w.l];
          const ledge = (a, b, y, high, out, col) => {
            face(mb, P(a, y, out), P(b, y, out), P(b, y + high, out), P(a, y + high, out), w.n, "plain", col);
            face(mb, P(a, y, 0), P(b, y, 0), P(b, y, out), P(a, y, out), DOWN, "plain", col.map((v) => v * 0.45));
            face(mb, P(a, y + high, 0), P(b, y + high, 0), P(b, y + high, out), P(a, y + high, out), UP, "plain", col.map((v) => v * 1.1)); // prettier-ignore
            for (const [t, e] of [[a, -1], [b, 1]]) face(mb, P(t, y, 0), P(t, y, out), P(t, y + high, out), P(t, y + high, 0), s.map((v) => v * e), "plain", col.map((v) => v * 0.8)); // prettier-ignore
          };
          const pale = [0.74, 0.66, 0.51].map((v, i) => v * (0.4 + 0.6 * tint[i]));
          ledge(-0.16, w.l + 0.16, top + 0.62, 0.3, 0.24, pale);
          if (w.shop) ledge(-0.1, w.l + 0.1, first - 0.1, 0.24, 0.14, pale);
          if (!D)
            for (let b = 0; b < bays; b++)
              for (let k = 1; k < n; k++) {
                if (wide < 2.4 || skinOf(w, b, k) !== "stone") continue;
                const [a0, y] = [b * wide, first + (k - 1) * FLOOR];
                ledge(a0 + wide * 0.26, a0 + wide * 0.74, y + FLOOR * 0.215, 0.13, 0.17, pale);
                ledge(a0 + wide * 0.29, a0 + wide * 0.71, y + FLOOR * 0.82, 0.24, 0.1, pale);
              }
        }
        if (!w.shop || w.l < 4) continue;
        // awnings and the names over the shops
        const units = Math.max(1, Math.round(w.l / 6.4));
        for (let u = 0; u < units; u++) {
          const [a0, a1] = [(w.l * u) / units + 0.25, (w.l * (u + 1)) / units - 0.25];
          const r = rnd(seed + u * 3, 50 + w.i);
          const hang = hangAt(P, a0, a1, first);
          if (r < 0.7) {
            const col = AWNING[Math.floor(rnd(seed + u, 51 + w.i) * AWNING.length)];
            const out = 1.5 + rnd(seed, 52 + u) * 0.5;
            face(mb, P(a0, hang - 0.62, out), P(a1, hang - 0.62, out), P(a1, hang, 0.05), P(a0, hang, 0.05), [w.n[0] * 0.4, 0.9, w.n[2] * 0.4], "plain", col); // prettier-ignore
            face(mb, P(a0, hang - 0.64, out), P(a1, hang - 0.64, out), P(a1, hang - 0.02, 0.05), P(a0, hang - 0.02, 0.05), DOWN, "plain", col.map((v) => v * 0.5)); // prettier-ignore
            face(mb, P(a0, hang - 0.92, out), P(a1, hang - 0.92, out), P(a1, hang - 0.6, out), P(a0, hang - 0.6, out), w.n, "plain", col.map((v) => v * 1.25)); // prettier-ignore
          }
        }
      }
      for (let i = 0; i < tris.length; i += 3) {
        const [A, B, D] = [0, 1, 2].map((j) => L[tris[i + j]]);
        face(mb, [A[0], top, A[1]], [B[0], top, B[1]], [D[0], top, D[1]], [D[0], top, D[1]], UP, "roof");
      }
      if (!near) return;
      if (old) {
        level(m.fine, cx, cz, (mb2) => {
          const painted = (w) => (c.M.marks || []).some(({ wall: o }) => o && hyp((o[0][0] + o[1][0] - w.A[0] - w.B[0]) / 2, (o[0][1] + o[1][1] - w.A[1] - w.B[1]) / 2) < 1.5); // a mural covers it
          for (const w of walls) if (w.faces && w.l > 2.2 && !painted(w)) oldFront(c, mb2, w, { first: base + SHOP, floors: n, shop: w.shop, FLOOR, seed: seed * 7 + w.i, ruin: old[2], base }); // prettier-ignore
          if (area < 240 && L.length < 7 && rnd(seed, 218) < (old[2] ? 0.3 : 0.42)) level(m.solid, cx, cz, (mb3) => oldRoof(mb3, L, top + 0.86, cx, cz)); // prettier-ignore
        });
      }
      // on the roof: water boilers with their glass, tanks, the hut of the stair
      const turn = Math.atan2(walls[0].n[0], walls[0].n[2]);
      const place = (k) => {
        const [A, B, D] = [0, 1, 2].map((j) => L[tris[((k * 3) % tris.length) + j]]);
        const [a, b] = [0.25 + rnd(seed, 60 + k) * 0.3, 0.25 + rnd(seed, 70 + k) * 0.3];
        return [0, 1].map((j) => A[j] * a + B[j] * b + D[j] * (1 - a - b));
      };
      if (area > 90) {
        const [x, z] = place(0);
        block(mb, x, top, z, 1.7, 2.3, 1.5, turn, "blank", blank, "roof");
      }
      for (let k = 1; k < Math.min(6, 2 + area / 70); k++) {
        const [x, z] = place(k);
        block(mb, x, top + 0.9, z, 0.62, 0.55, 0.3, 0.4, "plain", [0.93, 0.93, 0.9]);
        face(mb, [x - 0.6, top, z - 1.2], [x + 0.6, top, z - 1.2], [x + 0.6, top + 0.95, z - 0.2], [x - 0.6, top + 0.95, z - 0.2], [0, 0.7, -0.7], "solar"); // prettier-ignore
        for (const e of [-0.5, 0.5]) block(mb, x + e, top, z, 0.04, 0.9, 0.04, 0, "plain", [0.5, 0.52, 0.53]);
      }
    });

  if (D?.name) {
    const w = walls.reduce((a, b) => (b.l * (b.street ? 3 : 1) > a.l * (a.street ? 3 : 1) ? b : a));
    const side = (w.B[0] - w.A[0]) * w.n[2] - (w.B[1] - w.A[1]) * w.n[0] > 0 ? 1 : -1;
    const half = Math.min(6.5, w.l * 0.4);
    const P = (t, y) => [(w.A[0] + w.B[0]) / 2 + ((w.B[0] - w.A[0]) / w.l) * t * side + w.n[0] * 0.16, y, (w.A[1] + w.B[1]) / 2 + ((w.B[1] - w.A[1]) / w.l) * t * side + w.n[2] * 0.16]; // prettier-ignore
    const y0 = top - 0.6;
    level(m.board, cx, cz, (mb) => boards.panel(mb, P(-half, y0), P(half, y0), P(half, y0 + half * 0.36), P(-half, y0 + half * 0.36), w.n, D.name, D.style || { bg: "#e9dfc6", fg: "#3a2c18", weight: 900 })); // prettier-ignore
  }
  // names over the shops, not one after the other the same
  for (const w of shops) {
    const units = Math.max(1, Math.round(w.l / 6.4));
    for (let u = 0; u < units; u++) {
      if (rnd(seed + u, 80) > 0.8 || w.l < 4) continue;
      const mid = (w.l * (u + 0.5)) / units;
      const half = Math.min(2.5, w.l / units / 2 - 0.4);
      let k = Math.floor(rnd(seed * 3 + u, 81) * NAMES.length);
      const [sx, sz] = [w.A[0] + ((w.B[0] - w.A[0]) * mid) / w.l, w.A[1] + ((w.B[1] - w.A[1]) * mid) / w.l];
      const taken = (c.shopsAt ||= []).filter((o) => hyp(o.x - sx, o.z - sz) < 85).map((o) => o.k); // no two of the same name in one street
      for (let t = 0; t < NAMES.length && taken.includes(k); t++) k = (k + 5) % NAMES.length;
      c.shopsAt.push({ k, x: sx, z: sz });
      const P = (t, y) => [w.A[0] + ((w.B[0] - w.A[0]) * t) / w.l + w.n[0] * 0.14, y, w.A[1] + ((w.B[1] - w.A[1]) * t) / w.l + w.n[2] * 0.14]; // prettier-ignore
      const y0 = hangAt(P, mid - half, mid + half, base + SHOP) + 0.03;
      // the wall runs from the right of the reader to the left, or the other way round: the board finds out by itself which side it shows
      const right = (w.B[0] - w.A[0]) * w.n[2] - (w.B[1] - w.A[1]) * w.n[0] > 0;
      const [a, b] = right ? [mid - half, mid + half] : [mid + half, mid - half];
      level(m.board, cx, cz, (mb) => boards.panel(mb, P(a, y0), P(b, y0), P(b, y0 + 0.95), P(a, y0 + 0.95), w.n, (dan ? NAMES_DAN : NAMES)[k], STYLE[k % STYLE.length])); // prettier-ignore
    }
  }
  if (close) {
    const r = Math.sqrt(area);
    shade(m.dark, cx, cz, Math.min(26, n * 3) + r * 0.45, r * 1.25, r * 0.62);
  }
}

/** Pavements and all that stands on them. */
export function* hadarStreet(c) {
  const { R, T, P, h, at, taken, onPad, piece, rnd, shade, tree, KIND, polys, town, home } = c;
  const free = (p, d, more = 0.8) => {
    const [x, , z] = at(p, d);
    return !taken(x, z, more, c.ways[0].road) && !onPad({ x, z });
  };
  const some = P.filter((_, i) => i % 6 === 0);
  const nearby = polys.filter((L) => some.some((p) => hyp(p.x - L[0][0], p.z - L[0][1]) < 75)); // only what can stand beside the road
  const boxes = nearby.map((L) =>
    [0, 1].map((k) => [Math.min(...L.map((p) => p[k])), Math.max(...L.map((p) => p[k]))]),
  );
  const cells = new Map(); // houses by squares of 24 m
  const cell = (x, z) => Math.floor(x / 24) * 65536 + Math.floor(z / 24);
  boxes.forEach(([[a, b], [d, e]], n) => {
    for (let x = Math.floor(a / 24); x <= Math.floor(b / 24); x++)
      for (let z = Math.floor(d / 24); z <= Math.floor(e / 24); z++) {
        const k = x * 65536 + z;
        cells.has(k) ? cells.get(k).push(n) : cells.set(k, [n]);
      }
  });
  const inHouse = (x, z) =>
    (cells.get(cell(x, z)) || []).some((n) => {
      const [[a, b], [d, e]] = boxes[n];
      if (x < a || x > b || z < d || z > e) return false;
      let hit = false;
      const L = nearby[n];
      for (let i = 0, j = L.length - 1; i < L.length; j = i++)
        if (L[i][1] > z !== L[j][1] > z && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) hit = !hit; // prettier-ignore
      return hit;
    });
  const onLandmark = ([x, , z], r) => (c.M.marks || []).find((o) => o.at && o.kind !== "stalls" && o.kind !== "trees" && o.kind !== "memory" && hyp(o.at[0] - x, o.at[1] - z) < (o.clear || r)); // prettier-ignore
  const strip = (p, q, a0, a1, b0, b1, y, skin, col) => face(piece(p).flat, at(p, a0, y), at(q, b0, y), at(q, b1, y), at(p, a1, y), UP, skin, col); // prettier-ignore
  const wallAt = (p, e) => {
    // how far is it to the houses on this side?
    for (let d = h + (p.ex[e > 0 ? 1 : 0] < -0.3 ? -0.4 : 4); d < h + 19; d += 0.5) {
      const [x, , z] = at(p, e * d);
      if (inHouse(x, z)) return d;
    }
    return 0;
  };
  const n = P.length;
  for (const e of [-1, 1]) {
    const k = e > 0 ? 1 : 0;
    const wall = P.map((p) => (town[Math.round(p.s / T.ds) % n] ? wallAt(p, e) : 0));
    const bay = (p) => c.M.bays.some(([s, o]) => o === e && Math.abs(s - p.s) < 20.5);
    for (let i = 0; i < n; i++) {
      yield;
      const [p, q] = [P[i], P[(i + 1) % n]];
      const kerb = [p, q].every((o) => free(o, e * (h + o.ex[k] + 2.2)));
      if (!kerb) continue;
      const deep = (j) => {
        const w = wall[(j + n) % n];
        if (w) return w + 0.3;
        // an open place is paved as far as no other street runs there
        const o = P[(j + n) % n];
        for (const d of [15, 12, 9]) if (free(o, e * (h + d), 0.5) && free(o, e * (h + d - 4), 0.5)) return h + d;
        return h + 6.6;
      };
      const [a, b] = [h + p.ex[k] + (bay(p) ? 3.6 : 0.5), h + q.ex[k] + (bay(q) ? 3.6 : 0.5)];
      const quiet = quietAt(c, p);
      const st = styleAt(c, p); // a street with a face of its own (danstreets.js)
      const open = (c.M.open || []).some(([a, b, o]) => o === e && p.s >= a && p.s <= b); // where one is to see what stands there
      const near = open || (st && onLandmark(at(p, e * (h + 5)), 11));
      const most = (d) => {
        if (!st) return quiet && !open ? Math.min(d, h + 4.1) : d;
        if (near?.pave) return Math.min(d, h + near.pave);
        return st.wall && !near ? Math.min(d, h + (st.wide || 9) + 0.1) : d;
      };
      const paint = (j) => (st.check ? st.pave[(Math.floor(i / 3) + j) % 2] : st.pave[(i >> 4) % 2]);
      if (st && deep(i) > a) {
        // two strips of slabs: along the kerb, and along the houses
        const [w0, w1] = [most(deep(i)), most(deep(i + 1))];
        const [m0, m1] = [Math.min(w0, h + 3.2), Math.min(w1, h + 3.2)];
        strip(p, q, e * a, e * m0, e * b, e * m1, 0.18, "paving", paint(0));
        if (w0 > m0 + 0.05) strip(p, q, e * m0, e * w0, e * m1, e * w1, 0.18, "paving", paint(1));
        if (!onPad(p) && !bay(p) && Math.abs(p.ex[k]) < 0.3 && Math.abs(q.ex[k]) < 0.3) furnish(c, st, { i, p, e, k, d: wall[i], near, fits: (o, r) => free(p, e * (h + o), r) && (o < 4 || !inHouse(...[0, 2].map((j) => at(p, e * (h + o))[j]))) }); // prettier-ignore
        continue;
      }
      if (deep(i) > a) strip(p, q, e * a, e * most(deep(i)), e * b, e * most(deep(i + 1)), 0.18, "paving", (i >> 4) % 3 ? [0.86, 0.82, 0.76] : [0.78, 0.72, 0.66]); // prettier-ignore
      if (
        quiet &&
        !open &&
        i % 2 === 0 &&
        !onPad(p) &&
        !bay(p) &&
        Math.abs(p.ex[k]) < 0.3 &&
        rnd(Math.floor(i / 8) + k * 50, 97) < 0.82 &&
        free(p, e * (h + 4.6), 0.3)
      ) {
        // a low wall of stone with a hedge on it, a gate now and then
        const z2 = P[(i + 2) % n];
        const m = piece(p);
        const W2 = (d0, y0, y1, skin, col) => face(m.close, at(p, e * d0, y0), at(z2, e * d0, y0), at(z2, e * d0, y1), at(p, e * d0, y1), [-p.rx * e, 0, -p.rz * e], skin, col); // prettier-ignore
        W2(h + 4.2, -0.2, 0.85, "ashlar", [0.92, 0.86, 0.75]);
        face(m.close, at(p, e * (h + 4.2), 0.85), at(z2, e * (h + 4.2), 0.85), at(z2, e * (h + 4.6), 0.85), at(p, e * (h + 4.6), 0.85), UP, "concrete", [0.85, 0.8, 0.7]); // prettier-ignore
        const tall = 1.5 + rnd(i, 98 + k) * 0.7;
        W2(h + 4.65, 0.6, tall, "hedge", [0.9, 1, 0.8]);
        face(m.close, at(p, e * (h + 4.65), tall), at(z2, e * (h + 4.65), tall), at(z2, e * (h + 5.7), tall), at(p, e * (h + 5.7), tall), UP, "hedge", [1, 1.1, 0.85]); // prettier-ignore
      }
      if (open) continue;
      if (quiet) {
        // old trees behind the walls
        if (i % 9 === 4 && !onPad(p) && free(p, e * (h + 6.6), 1.2) && !bay(p)) {
          const [x, , z] = at(p, e * (h + 6.6));
          const kind = ["shady", "pine", "shady", "cypress"][Math.floor(rnd(i, 99 + k) * 4)];
          const S = KIND[kind] * (0.7 + rnd(i, 101) * 0.35);
          tree(piece(p).leaf, kind, x, z, S, 1);
          shade(piece(p).dark, x, z, S * 0.2, S * 0.4, S * 0.18);
        }
        continue;
      }
      if (onPad(p) || Math.abs(p.ex[k]) > 0.3 || bay(p) || !free(p, e * (h + 4), 2.4)) continue;
      // trees, beds and bollards; no parked cars: on the pavement they looked wrong, and on the road they would be in the way (owner)
      const stretch = Math.floor(i / 22);
      const [mx, , mz] = at(p, e * (h + 6));
      if ((c.M.marks || []).some((o) => o.kind !== "stalls" && hyp(o.at[0] - mx, o.at[1] - mz) < 15)) continue; // the front of a landmark stays free
      if (T.rings.some((g) => hyp(g.x - mx, g.z - mz) < g.r1 + 16)) continue; // and so do the mouths of a roundabout, on both sides
      const calm = rnd(stretch * 2 + k, 90) < 0.6; // here one sees the shops: half as many trees
      if (calm && i % 14 === 9) continue;
      if (i % 7 === 2) {
        const [x, , z] = at(p, e * (h + 3.9));
        const m = piece(p);
        const violet = rnd(stretch, 93 + k) < 0.5; // jacarandas in bloom
        const S = KIND.shady * (violet ? 0.62 : 0.5) * (0.85 + rnd(i, 94) * 0.3);
        const v0 = m.leaf.v.length;
        tree(m.leaf, violet ? "acacia" : "shady", x, z, S, 1);
        if (violet) for (let j = v0; j < m.leaf.v.length; j++) m.leaf.v[j].c = m.leaf.v[j].o[1] > 0.1 ? [1.05, 0.62, 4.2] : [0.85, 0.8, 0.85]; // prettier-ignore
        shade(m.dark, x, z, S * 0.2, S * 0.4, S * 0.18);
        T.solids.circle(x, z, 0.3);
        level(m.close, x, z, (mb) => block(mb, x, 0.12, z, 0.75, 0.14, 0.75, p.th, "concrete", [0.7, 0.67, 0.6]));
      } else if (i % 7 === 5) {
        // a bed with a low bush, or a bench
        const [x, , z] = at(p, e * (h + 4));
        const m = piece(p);
        level(m.close, x, z, (mb) => {
          block(mb, x, 0.18, z, 0.55, 0.55, 1.5, p.th, "concrete", [0.8, 0.76, 0.68]);
          block(mb, x, 0.73, z, 0.46, 0.34, 1.4, p.th, "hedge");
        });
      } else if (i % 7 === 0) {
        const [x, , z] = at(p, e * (h + 3.5));
        level(piece(p).close, x, z, (mb) => {
          block(mb, x, 0.18, z, 0.07, 0.8, 0.07, p.th, "plain", DARK);
          block(mb, x, 0.98, z, 0.09, 0.09, 0.09, p.th, "plain", [0.75, 0.62, 0.2]);
        });
      }
    }
    // what stands before the shops: racks of clothes, boxes of fruit, and people
    for (let i = 6; i < n; i += 5) {
      yield;
      const p = P[i];
      const d = wall[i];
      if (!d || d < h + 5.2 || onPad(p) || Math.abs(p.ex[k]) > 0.3) continue;
      const r = rnd(i, 100 + k);
      const [x, , z] = at(p, e * (d - 1.1));
      if (taken(x, z, 0.8)) continue;
      const m = piece(p);
      const yaw = p.th;
      if (r < 0.26)
        level(m.fine, x, z, (mb) => {
          const Q = (t, y, o = 0) => [x + p.tx * t + p.rx * o, y, z + p.tz * t + p.rz * o];
          for (const t of [-1, 1]) mb.box(...Q(t, 0.95), 0.05, 1.7, 0.05, DARK);
          for (let j = 0; j < 9; j++) {
            const t = -0.9 + j * 0.225;
            const col = [0, 1, 2].map((s) => 0.15 + rnd(i * 9 + j, 110 + s) * 0.8);
            for (const f of [-1, 1]) mb.quad(Q(t - 0.1, 0.75, f * 0.12), Q(t + 0.1, 0.75, f * 0.12), Q(t + 0.1, 1.7, f * 0.05), Q(t - 0.1, 1.7, f * 0.05), col, null, [p.rx * f, 0, p.rz * f]); // prettier-ignore
          }
        });
      else if (r < 0.42)
        level(m.fine, x, z, (mb) => {
          for (let j = 0; j < 6; j++) {
            const t = -0.8 + (j % 3) * 0.8;
            const o = j < 3 ? 0.3 : -0.3;
            const [X, Z] = [x + p.tx * t + p.rx * o, z + p.tz * t + p.rz * o];
            mb.box(X, 0.55, Z, 0.55, 0.7, 0.5, [0.55, 0.42, 0.25]);
            mb.box(X, 0.95, Z, 0.48, 0.16, 0.44, [[0.9, 0.45, 0.05], [0.8, 0.1, 0.08], [0.25, 0.55, 0.12], [0.93, 0.8, 0.15]][(i + j) % 4]); // prettier-ignore
          }
        });
      else if (r < 0.8) {
        const two = r > 0.62;
        for (let j = 0; j < (two ? 2 : 1); j++) {
          const [X, , Z] = at(p, e * (d - 1.5 - j * 0.7));
          const y = R.groundAt(X, Z) - R.groundAt(x, z);
          level(m.fine, x, z, (mb) => person(mb, { x: X, z: Z, y: y + 0.18, yaw: yaw + rnd(i, 120 + j) * 6.28, s: 0.95 + rnd(i, 121 + j) * 0.12, shirt: [0, 1, 2].map((s) => 0.12 + rnd(i + j, 122 + s) * 0.75), skin: i + j, hair: i * 3 + j, pose: rnd(i, 126 + j) < 0.14 ? "wave" : "stand" })); // prettier-ignore
        }
      }
    }
  }
  yield* poles(c, (p, d, r) => free(p, d, r) && !onLandmark(at(p, d), 9));
  yield* sideStreets(c, inHouse);
  if (T.def.night) boars(c, 1186, 1);
  // the pavements of a short cut through real streets; where it goes down stairs these are its own
  for (const C of T.cuts) {
    if (!C.name || C.avenue) continue;
    const stairs = (u) => C.flights && u > C.ledge[0][0] - 4 && u < C.ledge.at(-1)[0] + 4;
    for (let i = 0; i + 1 < C.N; i++) {
      yield;
      const [p, q] = [C.pts[i], C.pts[i + 1]];
      if (stairs(p.s - C.s0) || p.gate || q.gate) continue;
      for (const e of [-1, 1]) {
        const w = [p, q].map((o) => { let d = C.half + 1; while (d < C.half + 7 && !inHouse(...[0, 2].map((k) => at(o, e * d)[k]))) d += 0.5; return d + 0.2; }); // prettier-ignore
        const a = C.half + 0.35;
        strip(p, q, e * a, e * w[0], e * a, e * w[1], 0.16, "paving", (i >> 4) % 2 ? [0.84, 0.8, 0.74] : [0.76, 0.7, 0.64]); // prettier-ignore
        face(piece(p).flat, at(p, e * a, 0), at(q, e * a, 0), at(q, e * a, 0.16), at(p, e * a, 0.16), [-p.rx * e, 0, -p.rz * e], "concrete", [0.8, 0.78, 0.72]); // prettier-ignore
        if (i % 9 === 4 && w[0] > C.half + 3) {
          const [x, , z] = at(p, e * (C.half + 2.4));
          const S = KIND.shady * (0.42 + rnd(i, 140) * 0.2);
          tree(piece(p).leaf, "shady", x, z, S, 1);
          shade(piece(p).dark, x, z, S * 0.2, S * 0.4, S * 0.18);
        }
      }
    }
  }
  // lamps over the middle of the road, on a wire from house to house
  for (let i = 10; i < n - 6; i += 17) {
    yield;
    const p = P[i];
    if (Math.abs(p.k) > 0.03) continue;
    const [a, , b] = at(p, 0);
    const m = home(a, b);
    if (T.def.night) c.lamps.push({ x: a, y: R.groundAt(a, b) + 7.2, z: b, r: 34, c: [2.1, 1.5, 0.8], size: 1.1 });
    level(m.solid, a, b, (mb) => {
      const Q = (d, y) => at(p, d, y);
      const wide = h + 7;
      const line = (u, v) => { for (const f of [-1, 1]) mb.quad([u[0] - p.tx * 0.03, u[1], u[2] - p.tz * 0.03], [u[0] + p.tx * 0.03, u[1], u[2] + p.tz * 0.03], [v[0] + p.tx * 0.03, v[1], v[2] + p.tz * 0.03], [v[0] - p.tx * 0.03, v[1], v[2] - p.tz * 0.03], DARK, null, [0, f, 0]); }; // prettier-ignore
      line(Q(-wide, 9.4), Q(0, 8.3));
      line(Q(0, 8.3), Q(wide, 9.4));
      const [x, , z] = Q(0, 0);
      mb.box(x, 8.1, z, 0.08, 0.4, 0.08, DARK);
      mb.box(x, 7.8, z, 0.5, 0.22, 0.5, [0.72, 0.74, 0.74]);
      mb.box(x, 7.67, z, 0.36, 0.06, 0.36, [2.2, 2, 1.5]);
    });
  }
}

const PAINT = [[0.86, 0.86, 0.84], [0.12, 0.13, 0.15], [0.45, 0.47, 0.5], [0.62, 0.64, 0.66], [0.5, 0.06, 0.07], [0.1, 0.18, 0.36], [0.78, 0.76, 0.7], [0.2, 0.3, 0.28]]; // prettier-ignore
/** The net of streets round the race: each has pavements from its kerb to the houses, a crossing where it meets the race, cars parked along it and trees. */
function* sideStreets(c, inHouse) {
  const { R, T, M, h, taken, onPad, rnd, shade, tree, KIND, home, nearest } = c;
  const REACH = R.frugal ? 55 : 125;
  /** Its slabs: those of the race road it runs into. */
  const slab = (j, p) => styleAt(c, nearest(p.x, p.z).p)?.pave[j] || (j ? [0.8, 0.77, 0.72] : [0.74, 0.7, 0.65]);
  for (const [n, w] of M.roads.entries()) {
    yield;
    const bit = M.bits[n];
    if (w[0] < 2.5 || bit & (2 | 16) || n >= M.roads.length - T.cuts.length) continue;
    // points every 3 m: place, direction, metres from its beginning
    const L = [];
    let s = 0;
    for (let i = 1; i + 3 < w.length; i += 2) {
      const [ax, az, bx, bz] = [w[i], w[i + 1], w[i + 2], w[i + 3]].map((v) => v / 10);
      const l = hyp(bx - ax, bz - az);
      if (l < 0.01) continue;
      const k = Math.max(1, Math.round(l / 3));
      for (let j = i === 1 ? 0 : 1; j <= k; j++) L.push({ x: ax + ((bx - ax) * j) / k, z: az + ((bz - az) * j) / k, tx: (bx - ax) / l, tz: (bz - az) / l, s: s + (l * j) / k }); // prettier-ignore
      s += l;
    }
    if (L.length < 2) continue;
    // at a bend both pieces share the direction in the middle
    for (let i = 1; i + 1 < L.length; i++) {
      const [x, z] = [L[i + 1].x - L[i - 1].x, L[i + 1].z - L[i - 1].z];
      const l = hyp(x, z) || 1;
      [L[i].tx, L[i].tz] = [x / l, z / l];
    }
    const total = s;
    const near = L.map((p) => nearest(p.x, p.z).d);
    if (Math.min(...near) > REACH) continue;
    const Q = (p, d, y = 0) => [p.x - p.tz * d, y, p.z + p.tx * d];
    /** Metres to the next mouth of this street. */
    const mouth = (p) => Math.min(bit & 4 ? p.s : 99, bit & 8 ? total - p.s : 99);
    const half = (p) => {
      const u = Math.max(0, 1 - mouth(p) / 9);
      return w[0] + u * u * 3.2;
    };
    const race = (x, z, more) => nearest(x, z).d < h + more;
    const clear = (p, d) => {
      const [x, , z] = Q(p, d);
      return !race(x, z, 0.6) && !taken(x, z, 0.5, n) && !onPad({ x, z });
    };
    for (const e of [-1, 1]) {
      yield;
      const deep = L.map((p, i) => {
        if (near[i] > REACH) return 0;
        const a = half(p) + 0.35;
        if (!clear(p, e * (a + 0.4))) return 0;
        let d = a + 1;
        while (d < a + 5.5 && !inHouse(...[0, 2].map((k) => Q(p, e * d)[k])) && clear(p, e * d)) d += 0.5;
        return d;
      });
      for (let i = 0; i + 1 < L.length; i++) {
        if (!deep[i] || !deep[i + 1]) continue;
        const [p, q] = [L[i], L[i + 1]];
        if (hyp(p.x - q.x, p.z - q.z) < 0.05) continue;
        const m = home(p.x, p.z);
        const [a, b] = [half(p) + 0.05, half(q) + 0.05];
        const up = [0, 1, 0];
        const flat = (o0, o1, u0, u1, y, skin, col) => face(m.flat, Q(p, e * o0, y), Q(q, e * u0, y), Q(q, e * u1, y), Q(p, e * o1, y), up, skin, col); // prettier-ignore
        flat(a + 0.28, deep[i], b + 0.28, deep[i + 1], 0.165, "paving", slab((i >> 4) % 2, p)); // prettier-ignore
        const tone = mouth(p) < 14 && i % 2 ? [0.72, 0.12, 0.09] : mouth(p) < 14 ? [0.93, 0.92, 0.88] : i % 2 ? [0.72, 0.71, 0.68] : [0.66, 0.65, 0.62]; // prettier-ignore
        flat(a, a + 0.3, b, b + 0.3, 0.17, "plain", tone);
        face(m.flat, Q(p, e * a, -0.05), Q(q, e * b, -0.05), Q(q, e * b, 0.17), Q(p, e * a, 0.17), [p.tz * e, 0.2, -p.tx * e], "plain", tone); // prettier-ignore
      }
      // cars along the kerb on one side, or on both where there is room; none close to a corner
      let last = -9;
      for (let i = 1; i + 1 < L.length; i++) {
        const p = L[i];
        const r = rnd(n * 31 + i, e > 0 ? 201 : 202);
        if (near[i] > REACH || !deep[i] || mouth(p) < 15 || p.s < 9 || total - p.s < 9 || p.s - last < 5.6) continue;
        if (e < 0 && w[0] < 3.7 ? true : r > 0.72) continue;
        const [x, , z] = Q(p, e * (half(p) - 1.05));
        if (race(x, z, 4)) continue;
        last = p.s;
        const m = home(x, z);
        level(m.fine, x, z, (mb) => parkedCar(mb, x, z, Math.atan2(p.tx, p.tz) + (e > 0 ? Math.PI : 0), PAINT[Math.floor(rnd(n + i * 7, 203) * PAINT.length)], n + i)); // prettier-ignore
        shade(m.dark, x, z, 0.9, 2.3, 1.1);
      }
      // a tree now and then
      for (let i = 3; i + 1 < L.length; i += 6) {
        const p = L[i];
        if (near[i] > REACH || !deep[i] || deep[i] < half(p) + 3 || mouth(p) < 12 || rnd(n * 7 + i, 204) > 0.5) continue; // prettier-ignore
        const [x, , z] = Q(p, e * (half(p) + 1.1));
        const S = KIND.shady * (0.4 + rnd(i + n, 205) * 0.2);
        tree(home(x, z).leaf, "shady", x, z, S, 1);
        shade(home(x, z).dark, x, z, S * 0.2, S * 0.4, S * 0.18);
      }
    }
    // a crossing at its mouth: where the pavement of the race road goes on
    for (const end of [bit & 4 ? 1 : 0, bit & 8 ? -1 : 0]) {
      if (!end) continue;
      const K = end > 0 ? L : [...L].reverse();
      const p = K.find((q) => nearest(q.x, q.z).d > h + 4.6);
      if (!p || mouth(p) > 16 || onPad(p) || taken(p.x, p.z, 1.5, n)) continue;
      const m = home(p.x, p.z);
      const wide = half(p) - 0.5;
      level(m.solid, p.x, p.z, (mb) => {
        for (let u = -wide; u + 0.55 < wide; u += 1.05) {
          const V = (d, t) => [p.x - p.tz * d + p.tx * t, R.groundAt(p.x - p.tz * d + p.tx * t, p.z + p.tx * d + p.tz * t) - R.groundAt(p.x, p.z) + 0.05, p.z + p.tx * d + p.tz * t]; // prettier-ignore
          mb.quad(V(u, -1.4), V(u + 0.55, -1.4), V(u + 0.55, 1.4), V(u, 1.4), [0.82, 0.81, 0.77], null, [0, 1, 0]);
        }
      });
    }
  }
}

/** After ten at night they come down from the wadi and look into the bins: Moshe has it open already, and the other six wait. */
function boars(c, s, e) {
  const { T, at, home, shade } = c;
  const p = T.at(s);
  const D = Math.min(p.wall[e > 0 ? 1 : 0], T.def.half + 3.4) + 0.5;
  const flat = { top: () => -0.01, z: () => 0, half: () => 1 };
  const spots = [[0, 0.5, 2.6, 1.5], [-2.3, 0.8, 1.7, 2.4], [2.2, 0.9, 1.6, 0.6], [3.6, 0.2, 1.1, 1.9], [-4, 0.1, 1, 1.2], [4.6, 0.7, 1, 1.4], [-5, 0.6, 1.1, 2]]; // prettier-ignore
  const Q = (t, d) => {
    const [x, , z] = at(p, e * (D + d));
    return [x + p.tx * t, z + p.tz * t];
  };
  const [X, Z] = Q(-0.6, 2);
  const m = home(X, Z);
  level(m.solid, X, Z, (mb) => {
    // the bin, on its side, and what was in it
    block(mb, X, 0.16, Z, 0.95, 1, 0.7, p.th + 0.3, "plain", [0.1, 0.34, 0.17]);
    for (let i = 0; i < 9; i++) {
      const [x, z] = Q(-1.6 + i * 0.5 + (i % 3) * 0.2, 0.9 + (i % 4) * 0.35);
      mb.box(
        x,
        0.17,
        z,
        0.12,
        0.08,
        0.1,
        [
          [0.8, 0.76, 0.65],
          [0.7, 0.15, 0.1],
          [0.15, 0.35, 0.6],
        ][i % 3],
      );
    }
    for (const [t, d, size, turn] of spots) {
      const [x, z] = Q(t, d);
      put(mb, x, z, p.th + turn * e, (D2) => ROOFS.boar({ D: D2, M: flat, id: "mazda2" }), size, 0.17);
    }
  });
  shade(m.dark, X, Z, 4.5, 2.2, 1.2);
}
