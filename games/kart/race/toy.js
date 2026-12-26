// The level with toy cars: the way through the houses, over the roofs and across the lawn of Nevo. Everything is twenty times as large as it is, so that a car of
// four metres is a toy of twenty centimetres. The way is written in metres of the place, or in the plan of a house ("12": x, y), with the height of the road.
// What the ordinary tracks do not have, and this one tells the rules by T.high (height of the road), T.pads (strips that push), T.stars.
import NEVO from "../places/nevo.js";
import { planOf } from "./place.js";
import { WAYS } from "./toytracks.js";
import { makeGates } from "./gates.js";

export const TOY = 20; // kart units in a metre
/** The metres of a place ↔ the units of a toy track whose middle lies there. */
export const frameOf = ([a, b]) => ({
  toToy: ([x, z]) => [-(x - a) * TOY, -(z - b) * TOY],
  fromToy: (x, z) => [a - x / TOY, b - z / TOY],
});
const MIDDLE = [288, 55];
export const { toToy, fromToy } = frameOf(MIDDLE);

const plan = Object.fromEntries(NEVO.houses.map((h) => [h.id, planOf(h)]));
const FLOOR = 0.37; // of the houses here, over the ground
// [house or "", x, y, height, what the road is from here on, mark]: g = grass, e = earth and walks, f = a floor, d = a deck, o = the orange track
/** One turn and a half to the right, from heading north on the western side to heading south on the eastern one, inwards and up. */
function spiral([x, z], r0, r1, y0, y1) {
  const n = 12;
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const a = Math.PI + u * Math.PI * 3;
    const r = r0 + (r1 - r0) * u;
    return ["", x + Math.cos(a) * r, z + Math.sin(a) * r, y0 + (y1 - y0) * u, "v", ...(i ? [] : ["glass"])];
  });
}
const TOWER = [288.15, 33.2]; // the middle of the spiral
const WAY = [
  ["", 298.85, 66.2, 0.32, "g", "start"],
  ["", 298.2, 63.4, 0.32, "g"],
  ["", 297.6, 60.5, 0.32, "g"],
  ["", 296.9, 57, 0.32, "g"],
  ["", 296.1, 53.8, 0.36, "o"],
  ["", 295, 51.2, 0.24, "o"],
  ["", 293.5, 49.2, 0.34, "d"],
  ["", 292.1, 47.7, 0.34, "d"],
  ["13-15", 2.84, -5.86, FLOOR, "f"],
  ["13-15", 2.8, -7.3, FLOOR, "f"],
  ["13-15", 2.7, -8.7, FLOOR, "f"],
  ["13-15", 2.35, -10, FLOOR, "f"],
  ["13-15", 1.19, -10.58, FLOOR, "o"],
  ["13-15", 0, -10.6, 0.2, "o"],
  ["", 286.35, 42.7, 0.08, "e"],
  ["", 285.9, 44.2, 0.08, "o"],
  ["", 285.2, 46.3, 0.55, "o"],
  ["", 284.85, 48.2, 1.12, "o"],
  ["12", -0.1, 1.45, 1.33, "o"],
  ["12", 0.95, 1.55, 1.12, "o"],
  ["12", 1.9, 2.15, 0.7, "o"],
  ["12", 2.7, 2.62, FLOOR + 0.02, "f"],
  ["12", 3.45, 2.7, FLOOR, "f"],
  ["12", 4.1, 2.95, FLOOR, "f"],
  ["12", 4.42, 3.6, FLOOR, "f"],
  ["12", 4.75, 4.6, FLOOR, "f"],
  ["12", 5.35, 5.7, FLOOR, "f"],
  ["12", 5.62, 6.85, FLOOR, "f"],
  ["12", 5.64, 7.9, 0.24, "o"],
  ["", 279.2, 57.57, 0.23, "o"], // a wide bend through the courtyard
  ["", 277.67, 57.53, 0.22, "o", "bend"],
  ["", 276.41, 56.66, 0.22, "d"],
  ["", 275.87, 55.57, 0.22, "d"],
  ["9-10", 11.7, -9.96, FLOOR, "f"],
  ["9-10", 11.75, -11.2, FLOOR, "f"],
  ["9-10", 12.25, -12.35, FLOOR, "f"],
  ["9-10", 13.5, -13.05, FLOOR, "f"],
  ["9-10", 15, -13.2, FLOOR, "f"],
  ["9-10", 16.39, -13.2, FLOOR, "o"],
  ["9-10", 17.7, -13.05, 0.12, "o"],
  ["", 281.7, 46.9, 0.12, "o", "climb"],
  ["", 283, 45, 0.5, "o"],
  ["", 284.15, 42.7, 1.08, "o"],
  ["", 285.2, 40.4, 1.68, "o"],
  ["", 285.65, 38, 2.28, "o"],
  ["", 285.4, 35.6, 2.86, "o"],
  // a spiral of glass over the roofs: all the way round, with the whole of Givat Haviva below
  ...spiral(TOWER, 2.75, 1.6, 3.4, 8.5),
  ["", 290.2, 35, 8.25, "v"],
  ["", 291.2, 37.2, 7.3, "o", "slide"],
  ["", 293.2, 40, 5.85, "o"],
  ["", 296.3, 43.2, 4.45, "o"],
  ["", 297.65, 45.3, 3.8, "o"],
  ["", 298.8, 47.4, 3.68, "o", "launch"],
  ["", 299.2, 48.4, 3.88, "o"],
  ["", 299.6, 49.4, 4.42, "o", "edge"], // the ramp of the jump: it bends upwards
  ["", 300.45, 51.7, 2.1, "o"],
  ["", 301.1, 53.6, 1.9, "o"],
  ["", 301.9, 56.4, 1.05, "o"],
  ["", 302.4, 59.4, 0.36, "o"],
  ["", 302.5, 62, 0.32, "g"],
  ["", 302.7, 65, 0.32, "g"],
  ["", 302.9, 67.8, 0.32, "g"],
  ["", 302.4, 70, 0.32, "g"],
  ["", 301.1, 71, 0.32, "g"],
  ["", 299.8, 69.9, 0.32, "g"],
];
// The short cut: from the deck of 13 past the house instead of through it, narrow, up a ramp and through a cardboard box, onto the road to the window of 12.
const SHORT = [
  [293.97, 49.77],
  [293.7, 49.44],
  [293.3, 49.04],
  [292.8, 48.76],
  [292.1, 48.55],
  [291.2, 48.3],
  [290.2, 47.95],
  [289, 47.4],
  [287.6, 46.85],
  [286.4, 46.95],
  [285.55, 47.55],
  [285.1, 48.4],
  [284.9, 49.2],
];
const place = ([house, x, y]) => (house ? plan[house](x, y) : [x, y]);

const track = (o) => {
  const frame = frameOf(o.middle);
  return {
    toy: true,
    calm: true, // no traffic (owner, 2026-12-22)
    half: 6.3,
    verge: 1.4,
    cuts: [],
    names: [],
    ...o,
    frame,
    pts: o.way.map((w) => frame.toToy(place(w))),
  };
};
export const TOYTRACK = track({
  id: "toy",
  name: "נבו – מכוניות צעצוע",
  way: WAY,
  middle: MIDDLE,
  laps: 2,
  through: ["13-15", "12", "9-10"],
  names: [
    ...[["13-15", 2.84, -5.86], ["12", 1.9, 2.15], ["9-10", 11.7, -9.96]].map((h) => [...place(h), `בית ${h[0].replace("-", "–")}`]), // prettier-ignore
    [285.4, 35.6, "מעל הגגות"],
  ],
  trees: NEVO.trees,
  cuts: [{ half: 4.2, verge: 0.4, from: 346, to: 738, line: SHORT.flatMap(toToy) }],
  clearing: TOWER, // round here nothing tall stands before the view
});
export const TOYTRACKS = { toy: TOYTRACK, ...Object.fromEntries(Object.values(WAYS).map((o) => [o.id, track(o)])) };

const hyp = Math.hypot;
const CROWN = {
  pine: 0.36,
  oak: 0.5,
  olive: 0.55,
  eucalyptus: 0.36,
  cypress: 0.16,
  shrub: 0.5,
  jacaranda: 0.5,
  citrus: 0.5,
  palm: 0.35,
}; // half as wide, for each metre of height
/** The trees of the place. One whose crown would hang into the way, or before the camera over it, stands a little aside or is a little smaller. */
export function toyTrees(T) {
  const { fromToy } = T.def.frame;
  const open = T.def.clearing;
  const way = [...T.pts, ...T.cuts.flatMap((C) => C.pts)].map((p) => [...fromToy(p.x, p.z), p.y / TOY]);
  const half = T.def.half / TOY;
  const thick = T.def.ski ? 0.05 : 0; // who slides swings the camera out over the edge: there the thickness of a trunk counts
  const inHouse = (x, z) =>
    NEVO.houses.some((h) => {
      const r = (h.rot * Math.PI) / 180;
      const [dx, dz] = [x - h.at[0], z - h.at[1]];
      const [a, b] = [dx * Math.cos(r) - dz * Math.sin(r), dx * Math.sin(r) + dz * Math.cos(r)];
      return h.floors.some(({ rect: f }) => a > f[0] - 0.2 && a < f[2] + 0.2 && b > f[1] - 0.2 && b < f[3] + 0.2);
    });
  const clear = (x, z, kind, high) =>
    way.every(([a, b, y]) => {
      const d = hyp(a - x, b - z);
      if (d < half + 0.12 + thick * high && y < high * 1.05 + 0.1) return false; // the trunk
      return d > CROWN[kind] * high + half * 0.6 || y > high * 1.05 + 0.05 || y + 0.9 < high * 0.2;
    });
  return T.def.trees.map(([x, z, kind, tall]) => {
    const far = open ? hyp(x - open[0], z - open[1]) : 99;
    const high = far < 3.4 ? Math.min(tall, 2) : far < 9 ? Math.min(tall, 3.6) : tall; // inside the spiral and close to it nothing tall stands before the view
    if (clear(x, z, kind, high)) return [x, z, kind, high];
    const best = { cost: 1e9, tree: null };
    const reach = T.def.scene === "campus" ? 1 : 3;
    for (let size = 1; size > 0.3; size -= 0.05)
      for (let off = 0; off <= reach; off += 0.2)
        for (let a = 0; a < 16; a++) {
          const cost = off + (1 - size) * 6;
          const [u, v] = [x + Math.cos((a * Math.PI) / 8) * off, z + Math.sin((a * Math.PI) / 8) * off];
          if (cost < best.cost && clear(u, v, kind, high * size) && !inHouse(u, v))
            Object.assign(best, { cost, tree: [u, v, kind, high * size] });
        }
    return best.tree;
  });
}

/** Monotone curve through [s, y] knots: it never swings over them. */
function smooth(K) {
  const n = K.length;
  const d = K.slice(1).map((k, i) => (k[1] - K[i][1]) / Math.max(1e-6, k[0] - K[i][0]));
  const m = K.map((_, i) =>
    i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
  );
  return (s) => {
    let i = 0;
    while (i < n - 2 && s > K[i + 1][0]) i++;
    const h = K[i + 1][0] - K[i][0];
    const t = Math.max(0, Math.min(1, (s - K[i][0]) / h));
    const [t2, t3] = [t * t, t * t * t];
    return (
      K[i][1] * (2 * t3 - 3 * t2 + 1) +
      m[i] * h * (t3 - 2 * t2 + t) +
      K[i + 1][1] * (3 * t2 - 2 * t3) +
      m[i + 1] * h * (t3 - t2)
    );
  };
}

/** What makes a track of buildTrack a toy track. cum = metres of the way at every 24th part between two points. */
export function makeToy(T, cum) {
  const WAY = T.def.way;
  const { fromToy } = T.def.frame;
  const markAt = (name) => WAY.findIndex((w) => w[5] === name);
  const at = (k) => cum[k * 24];
  const S = (name) => at(markAt(name));
  const has = (name) => markAt(name) >= 0;
  // one smooth height all the way round, broken only where the road ends in the air
  const e = markAt("edge");
  const knots = WAY.map((w, k) => [at(k), w[3] * TOY]);
  const L = T.len;
  const before = smooth([...knots.slice(-3).map(([s, y]) => [s - L, y]), ...knots.slice(0, e + 1)]);
  const after = smooth([...knots.slice(e + 1), ...knots.slice(0, 3).map(([s, y]) => [s + L, y])]);
  const edge = at(e) + 0.5;
  const landing = at(e + 1);
  /** Height of the road at s. Between its end in the air and the landing there is the height of the landing: whoever is too slow falls onto it. */
  T.high = (s) => {
    const q = T.wrap(s);
    if (q > L) return T.cuts[0].high(q);
    return q <= edge ? before(q) : after(Math.max(q, landing));
  };
  T.edge = edge;
  T.lip = edge - 15; // from here on is the right moment to press for the great jump
  // the short cut: as high as the road where it leaves it and comes back, and an even slope between
  for (const C of T.cuts) {
    const main = (p) =>
      T.high(T.pts.reduce((a, q) => (hyp(q.x - p.x, q.z - p.z) < hyp(a.x - p.x, a.z - p.z) ? q : a)).s);
    const free = C.pts.filter((p) => !p.gate);
    const [u, v] = [free[0].s, free.at(-1).s];
    // level as long as it lies on the deck, where it looks like nothing but a gap in the edge of the road; the orange ramp begins behind it
    const rim = toToy([290.1, 47.9]);
    const deck = C.pts.reduce((a, q) => (hyp(q.x - rim[0], q.z - rim[1]) < hyp(a.x - rim[0], a.z - rim[1]) ? q : a)).s;
    C.deck = deck;
    const K = C.pts.filter((p) => p.gate || p.s === u || p.s === v).map((p) => [p.s, main(p)]);
    K.push([deck, main(free[0])]);
    C.high = smooth(K.sort((a, b) => a[0] - b[0]));
    C.box = { a: deck + 10, b: deck + 36 }; // the cardboard box
  }
  T.kind = (s) => {
    const q = T.wrap(s);
    if (q > L) return q < T.cuts[0].deck ? "d" : "o";
    let k = 0;
    while (k < WAY.length - 1 && at(k + 1) <= q) k++;
    return WAY[k][4];
  };
  T.slope = (s) => Math.atan((T.high(s + 1.5) - T.high(s - 1.5)) / 3);

  // which house one is in, over or below: [from s, name]
  T.names = T.def.names.map(([x, y, text]) => {
    const [a, b] = T.def.frame.toToy([x, y]);
    const p = T.pts.reduce((m, q) => (hyp(q.x - a, q.z - b) < hyp(m.x - a, m.z - b) ? q : m));
    return [Math.max(0, p.s - 14), text];
  });
  T.glass = has("glass") ? { a: S("glass"), b: S("slide") } : { a: 1e9, b: 1e9 };
  // under the ground: from the mouth of the pipe to its other end, and how far inside a place is (0 = in the open … 1)
  T.pipe = has("pipe") ? { a: S("pipe"), b: S("out"), dig: S("dig"), up: S("up") } : null;
  T.under = (s) => {
    if (!T.pipe) return 0;
    const q = T.flat(T.wrap(s));
    return Math.max(0, Math.min(1, Math.min(q - T.pipe.a, T.pipe.b - q) / 26 + 0.4));
  };
  T.leap = { a: edge - 4, b: landing + 32 }; // the jump that is filmed from the side

  // orange strips with arrows: whoever drives over one is thrown on
  const first = T.def.id === "toy";
  T.pads = first
    ? [
        // the long way through 13 is the fast one, so that the short cut does not win every race
        { s: at(markAt("start") + 14) + 4, long: 9 },
        { s: S("climb") + 6, long: 9 },
        { s: S("climb") + 120, long: 9 },
        { s: S("slide") + 8, long: 9 },
        { s: S("launch") - 6, long: 10 },
        { s: at(3) - 10, long: 9 },
      ]
    : [
        ...(has("climb")
          ? [
              { s: S("climb") + 10, long: 9 },
              { s: S("climb") + 170, long: 9 },
            ]
          : []),
        { s: S("launch") + 4, long: 9 },
        { s: S("dig") - 40, long: 9 },
        { s: S("pipe") + (S("out") - S("pipe")) * 0.5, long: 9 },
      ];
  // stars in the air: over the jump, in the courtyard, along the roofs. [s, d, over the road]
  T.stars = [];
  const landingY = (i) => T.high(edge + 6 + i * 9);
  const row = (s, n, step, d, h) => {
    for (let i = 0; i < n; i++)
      T.stars.push({ s: s + i * step, d: typeof d === "function" ? d(i) : d, h: typeof h === "function" ? h(i) : h });
  };
  if (first) {
    row(at(1), 5, 11, (i) => Math.sin(i * 1.2) * 3.2, 1.3);
    row(S("climb") + 40, 6, 14, (i) => (i % 2 ? 3 : -3), 1.3);
    row(edge + 6, 5, 8.5, 0, (i) => 38 - i * 2.4 - i * i * 1.5);
    row(at(e + 6), 5, 11, (i) => Math.cos(i * 1.1) * 3.4, 1.3);
    row(S("bend") + 6, 4, 11, 0, 1.3);
  } else {
    row(edge + 6, 5, 9, 0, (i) => (T.high(edge) - landingY(i)) * 0.8 + 5 - i * 0.4);
  }
  if (!first && !T.def.ski) {
    const [a, b] = [S("pipe"), S("out")];
    row(at(2), 5, 12, (i) => Math.sin(i * 1.2) * 3.2, 1.3);
    // in the pipe they lead up one wall and down the other
    row(
      a + 40,
      Math.floor((b - a - 80) / 26),
      26,
      (i) => Math.sin(i * 0.9) * 4,
      (i) => 1.4 + Math.abs(Math.sin(i * 0.9)) * 1.6,
    );
    row(at(e + 4), 4, 12, (i) => (i % 2 ? 3 : -3), 1.3);
  }
  T.stars = T.stars.map((o) => ({ ...T.on(o.s, o.d), h: o.h }));
  if (T.def.ski)
    T.gates = makeGates(T, [
      [S("slalom") - 45, S("slalomEnd") + 12], // it has bends of its own
      [T.lip - 34, T.leap.b + 30],
      ...["dig", "pipe", "out", "up"].map((k) => [S(k) - 9, S(k) + 9]),
    ]);

  // the height of the road under any place near it, for whatever is drawn with a place only
  const CELL = 12;
  const near = new Map();
  const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  const all = [...T.pts, ...T.cuts.flatMap((C) => C.pts)];
  for (const p of all)
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        const k = key(p.x + dx * CELL, p.z + dz * CELL);
        if (!near.has(k)) near.set(k, []);
        near.get(k).push(p);
      }
  for (const p of all) p.y = T.high(p.s);
  T.eye = { y: 0 }; // how high the camera is: the same thing for every copy of this track
  T.lift = (x, z) => {
    let best = null;
    let d = 30 * 30;
    for (const p of near.get(key(x, z)) || []) {
      // where the spiral passes over itself: the storey on which the camera is
      const q = (p.x - x) ** 2 + (p.z - z) ** 2 + (Math.abs(p.y - T.eye.y) > 14 ? 150 : 0);
      if (q < d) [d, best] = [q, p];
    }
    return best ? T.high(best.s + (x - best.x) * best.tx + (z - best.z) * best.tz) : 0;
  };
}
