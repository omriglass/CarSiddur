// The streets of Givatayim and of the diamond exchange, each with its own face (land.streets = [[from, to, name] …], metres along the race): gardens behind low walls of washed gravel and wires on
// wooden poles in Dov Fridman, a roof of ficus trees over Borochov, a hoarding along a building site, palms and green rails on Begin, dark and light slabs among the towers of the exchange.
// Built by hand after photographs (Wikimedia Commons, Panoramax, and the owner's own of the home for the elderly); none is shipped, and no name or address of the home stands anywhere.
import { MB } from "../engine/gl.js";
import { block, face, level } from "./land.js";
import { easel } from "./haifa.js";
import { front } from "./hadarsights.js";
import { parkedCar } from "./parkedcar.js";
import { person, put, stick } from "./people.js";
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const hyp = Math.hypot;

/** Trees: [picture, metres high, its green]. The pictures are dark; what stands in a watered garden is not. */
const TREE = {
  ficus: ["shady", 13.5, [0.86, 1.07, 0.71]],
  mango: ["shady", 8.6, [0.75, 1.05, 0.57]],
  umbrella: ["oak", 8.2, [0.99, 1.31, 0.71]],
  light: ["acacia", 8.8, [1.08, 1.43, 0.8]],
  lilac: ["acacia", 8, [1.05, 0.62, 4.2]],
  gold: ["shady", 6.6, [2.35, 1.39, 0.63]],
  young: ["oak", 5.4, [1.13, 1.39, 0.8]],
  tall: ["palm", 13.5, [0.75, 0.78, 0.75]],
  palm: ["palm", 9.5, [0.75, 0.8, 0.71]],
  cypress: ["cypress", 11, [0.85, 0.98, 0.86]],
  bush: ["bush", 2.5, [0.68, 0.84, 0.48]],
};
/** pave = [two shades of the slabs]; wide = metres of pavement before the wall; wall = [what it is made of, its shade, how high]; hedge = metres above the wall; row = the trees on the kerb, step = every so many
 *  points of the road (2 m); garden = what grows behind the wall; poles = wooden ones with wires, on this side. */
const STREET = {
  dov: { pave: [[0.66, 0.5, 0.45], [0.6, 0.53, 0.5]], wide: 3.2, wall: ["gravel", [0.72, 0.6, 0.52], 1.05], hedge: 0.45, garden: ["mango", "umbrella", "light", "mango", "cypress", "palm"], dense: 5, poles: 1, bins: 34, kerb: true }, // prettier-ignore
  rishonim: { pave: [[0.62, 0.55, 0.52], [0.66, 0.5, 0.45]], wide: 3.2, wall: ["gravel", [0.8, 0.71, 0.62], 0.9], hedge: 0.7, garden: ["ficus", "mango", "light", "umbrella"], dense: 6, poles: -1, bins: 46, row: ["light"], step: 13, kerb: true }, // prettier-ignore
  borochov: { pave: [[0.55, 0.58, 0.64], [0.63, 0.64, 0.67]], wide: 3.9, wall: ["ashlar", [0.98, 0.9, 0.76], 0.6], hedge: 0.62, clipped: true, garden: ["ficus", "palm", "ficus", "tall"], dense: 6, row: ["ficus"], step: 6, seats: 24, kerb: true }, // prettier-ignore
  nahal: { pave: [[0.66, 0.48, 0.42], [0.72, 0.68, 0.62]], wide: 4.2, wall: ["ashlar", [0.9, 0.84, 0.74], 0.5], hedge: 0.5, garden: ["light", "ficus", "tall", "cypress"], dense: 7, row: ["lilac", "light", "lilac"], step: 8, seats: 30 }, // prettier-ignore
  sharon: { pave: [[0.36, 0.39, 0.46], [0.46, 0.49, 0.56]], wide: 4.4, hoard: 1, row: ["young"], step: 7, box: true, seats: 22, garden: ["light", "umbrella"], dense: 9, wall: ["concrete", [0.86, 0.85, 0.82], 0.5], hedge: 0.4 }, // prettier-ignore
  begin: { pave: [[0.52, 0.38, 0.36], [0.56, 0.43, 0.41]], wide: 5.5, rail: [0.1, 0.36, 0.2], row: ["tall", "palm"], step: 7, bikes: 40 }, // prettier-ignore
  bursa: { pave: [[0.3, 0.32, 0.38], [0.56, 0.6, 0.7]], check: true, row: ["gold", "gold", "young"], step: 7, box: true, seats: 18, posts: true, bikes: 26 }, // prettier-ignore
  hillel: { pave: [[0.55, 0.57, 0.62], [0.52, 0.4, 0.39]], wide: 6, rail: [0.09, 0.1, 0.11], row: ["tall"], step: 6, bikes: 60 }, // prettier-ignore
  mayan: { pave: [[0.64, 0.5, 0.45], [0.7, 0.66, 0.6]], wide: 3.4, wall: ["ashlar", [0.95, 0.88, 0.76], 0.7], hedge: 0.6, garden: ["light", "ficus", "mango"], dense: 6, row: ["ficus", "light"], step: 9, bins: 40, kerb: true }, // prettier-ignore
};
/** What the street looks like at a point of the race; null = a place that is not cut into streets. */
export const styleAt = (c, p) => STREET[c.M.streets?.find(([a, b]) => p.s >= a && p.s < b)?.[2]] || null;

/** A tree of the list, with its own green. */
export function grown(c, name, x, z, size = 1) {
  const [kind, S0, tint] = TREE[name];
  const S = S0 * size;
  const m = c.home(x, z);
  const at = m.leaf.v.length;
  c.tree(m.leaf, kind, x, z, S, 1);
  const k = 0.88 + c.rnd(x, z) * 0.24;
  const trunk = kind === "palm" || kind === "bush" ? tint : tint.map((v) => 0.45 + v * 0.45);
  for (let i = at; i < m.leaf.v.length; i++) m.leaf.v[i].c = (m.leaf.v[i].o[1] > 0.1 ? tint : trunk).map((v) => v * k);
  c.shade(m.dark, x, z, S * 0.2, S * 0.42, S * 0.2);
}

const LID = [[0.1, 0.3, 0.16], [0.09, 0.27, 0.15], [0.85, 0.33, 0.1], [0.1, 0.3, 0.16], [0.13, 0.2, 0.45]]; // prettier-ignore
/** Bins on wheels in a row, the orange one for packaging among the green ones. */
export function bins(mb, x, z, th, n, rnd, y = 0.16) {
  const [c, s] = [Math.cos(th), Math.sin(th)];
  for (let i = 0; i < n; i++) {
    const [X, Z] = [x + s * (i - n / 2) * 0.78, z + c * (i - n / 2) * 0.78];
    const col = LID[Math.floor(rnd(x + i, 7) * LID.length)];
    const t = th + (rnd(z, i) - 0.5) * 0.25;
    block(mb, X, y + 0.08, Z, 0.34, 0.86, 0.3, t, "plain", col);
    block(mb, X, y + 0.94, Z, 0.38, 0.08, 0.35, t, "plain", col.map((v) => v * 1.25)); // prettier-ignore
  }
}
/** A motorcycle, or a scooter, leaning on its stand. */
export const bike = (mb, x, z, yaw, k, y = 0.17) =>
  put(mb, x, z, yaw, (t) => {
    const col = [[0.12, 0.12, 0.13], [0.65, 0.08, 0.08], [0.85, 0.85, 0.83], [0.12, 0.25, 0.55], [0.4, 0.42, 0.44]][k % 5]; // prettier-ignore
    const lean = 0.09;
    for (const e of [-0.62, 0.62]) t.cyl(0, 0.3, e, 0.3, 0.13, [0.07, 0.07, 0.075], "x", 0.3, 9);
    t.box(lean, 0.4, 0, 0.13, 0.36, 0.5, col, 0.1, 0.36);
    t.box(lean * 1.4, 0.74, -0.3, 0.13, 0.1, 0.36, [0.06, 0.06, 0.065], 0.11, 0.3);
    if (k % 2) t.box(lean * 1.6, 0.82, -0.68, 0.2, 0.32, 0.19, [0.1, 0.1, 0.11], 0.17, 0.16);
    stick(t, [lean, 0.6, 0.5], [lean * 1.7, 1.04, 0.36], 0.04, [0.5, 0.5, 0.52], 4);
    stick(t, [lean * 1.7 - 0.33, 1.06, 0.3], [lean * 1.7 + 0.33, 1.06, 0.3], 0.03, [0.07, 0.07, 0.07], 4);
    t.box(lean * 1.7, 0.86, 0.5, 0.09, 0.12, 0.05, [0.85, 0.85, 0.8]);
  }, 1, y); // prettier-ignore

/** Is this before a court with its own fence, or before the way in beside it (open)? No garden wall stands there. */
const onCourt = (c, x, z) =>
  (c.M.marks || []).some(({ kind, open: L }) => {
    if (kind !== "court" || hyp(x - L[0][0], z - L[0][1]) > 70) return false;
    let inn = false;
    for (let i = 0, j = L.length - 1; i < L.length; j = i++) if (L[i][1] > z !== L[j][1] > z && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) inn = !inn; // prettier-ignore
    return inn;
  });

/** Everything that stands beside point i of the race on one side (e): the pavement is laid already (hadar.js). d = metres to the first house, 0 = none. */
export function furnish(c, st, { i, p, e, k, d, fits, near }) {
  const { P, h, at, rnd, piece, T } = c;
  const n = P.length;
  const z2 = P[(i + 2) % n];
  const wide = st.wide || 9;
  const room = !d || d > h + wide + 1.5;
  const m = piece(p);
  const ahead = st.wall ? at(p, e * (h + wide + 3.4)) : null;
  const walled =
    !near &&
    st.wall &&
    room &&
    !onCourt(c, ahead[0], ahead[2]) &&
    rnd(Math.floor(i / 9) + k * 50, 97) < 0.86 &&
    !(st.hoard === e);
  const Wall = (d0, y0, y1, skin, col, mesh = m.close) => face(mesh, at(p, e * d0, y0), at(z2, e * d0, y0), at(z2, e * d0, y1), at(p, e * d0, y1), [-p.rx * e, 0, -p.rz * e], skin, col); // prettier-ignore
  const Lid = (d0, d1, y, skin, col, y2 = y) => face(m.close, at(p, e * d0, y), at(z2, e * d0, y), at(z2, e * d1, y2), at(p, e * d1, y2), UP, skin, col); // prettier-ignore
  if (i % 2 === 0 && fits(wide + 0.4, 0.3)) {
    if (walled) {
      const [skin, col, high] = st.wall;
      const a = h + wide;
      const stone = skin === "gravel" ? "blank" : skin;
      const f = 0.93 + rnd(Math.floor(i / 6), 3) * 0.12;
      const tone = col.map((v) => v * f);
      Wall(a, -0.2, high, stone, tone);
      Lid(a - 0.04, a + 0.3, high + 0.02, "concrete", [0.86, 0.8, 0.72]);
      const top = high + st.hedge * (st.clipped ? 1 : 0.6 + rnd(i, 98 + k) * 1.1);
      Wall(a + 0.32, high - 0.3, top, "hedge", st.clipped ? [0.5, 0.66, 0.42] : [0.5 + rnd(i, 5) * 0.2, 0.68, 0.4]);
      Lid(
        a + 0.32,
        a + 1.7,
        top,
        "hedge",
        st.clipped ? [0.6, 0.82, 0.48] : [0.62, 0.84, 0.46],
        top + (st.clipped ? 0 : 0.3),
      );
    } else if (st.hoard === e && room && !near) {
      // round a building site: white sheets, a green print on some of them
      const a = h + wide;
      Wall(a, 0, 2.5, "tin", [1.02, 1.03, 1.02]);
      if (Math.floor(i / 2) % 7 < 3) Wall(a - 0.03, 0.9, 1.9, "plain", [[0.18, 0.55, 0.3], [0.9, 0.9, 0.88], [0.12, 0.3, 0.5]][Math.floor(i / 2) % 7]); // prettier-ignore
    }
    if (st.rail && !near && Math.abs(p.k) < 0.05) {
      // a rail of thin bars between the kerb and who walks
      level(m.fine, p.x, p.z, (mb) => {
        const [q0, q1] = [at(p, e * (h + 0.8)), at(z2, e * (h + 0.8))];
        const on = (u, y) => [q0[0] + (q1[0] - q0[0]) * u, y, q0[2] + (q1[2] - q0[2]) * u];
        for (const y of [0.32, 1.12]) stick(mb, on(0, y), on(1, y), 0.03, st.rail, 4);
        for (let u = 0; u < 1; u += 0.111) stick(mb, on(u, u ? 0.32 : 0.15), on(u, u ? 1.12 : 1.2), u ? 0.014 : 0.035, st.rail, 3); // prettier-ignore
      });
    }
  }
  if (near) return;
  // red and white, or blue and white, along the kerb
  if (st.kerb && Math.abs(p.k) < 0.012 && i % 2 === 0 && Math.floor(i / 30 + k * 0.5) % 3 !== 2) Lid(h + 0.52, h + 0.8, 0.2, "plain", i % 4 ? [0.86, 0.85, 0.82] : Math.floor(i / 30) % 2 ? [0.62, 0.13, 0.1] : [0.6, 0.6, 0.58]); // prettier-ignore
  const spot = (o, t = 0) => {
    const [x, , z] = at(p, e * (h + o));
    return [x + p.tx * t, z + p.tz * t];
  };
  // the row on the kerb
  if (st.row && i % st.step === 2 + k && fits(3.4, 0.6) && (!d || d > h + 4.4)) {
    const j = Math.floor(i / st.step);
    const [x, z] = spot(3.05);
    grown(c, st.row[j % st.row.length], x, z, 0.86 + rnd(i, 94) * 0.3);
    T.solids.circle(x, z, 0.3);
    if (st.box) level(m.close, x, z, (mb) => { block(mb, x, 0.18, z, 0.72, 0.5, 1.3, p.th, "plain", [0.1, 0.1, 0.11]); block(mb, x, 0.68, z, 0.62, 0.3, 1.2, p.th, "hedge", [0.6, 0.85, 0.5]); }); // prettier-ignore
  } else if (st.seats && i % st.seats === 9 && fits(3.2, 0.6)) {
    const [x, z] = spot(3.1);
    level(m.close, x, z, (mb) => {
      block(mb, x, 0.56, z, 0.24, 0.07, 0.95, p.th, "plain", [0.42, 0.26, 0.15]);
      block(mb, x + p.rx * e * 0.26, 0.72, z + p.rz * e * 0.26, 0.04, 0.4, 0.95, p.th, "plain", [0.42, 0.26, 0.15]);
      for (const t of [-0.7, 0.7]) block(mb, x + p.tx * t, 0.17, z + p.tz * t, 0.22, 0.4, 0.04, p.th, "plain", [0.12, 0.12, 0.13]); // prettier-ignore
    });
  } else if (st.posts && i % 3 === 0) {
    const [x, z] = spot(1.1);
    level(m.close, x, z, (mb) => block(mb, x, 0.17, z, 0.09, 0.85, 0.09, p.th, "plain", [0.1, 0.1, 0.11]));
  }
  if (st.bikes && i % st.bikes < 6 && k === Math.floor(i / st.bikes) % 2 && fits(2.4, 0.4)) for (const t of [-0.5, 0.5]) { const [x, z] = spot(1.85, t); level(m.fine, x, z, (mb) => bike(mb, x, z, p.th + (e * Math.PI) / 2 + 0.25, Math.floor(rnd(i, t + 3) * 10))); } // prettier-ignore
  // behind the wall it grows wild
  if (walled && st.garden) {
    if (i % st.dense === k && fits(wide + 2.1, 1)) {
      const [x, z] = spot(wide + 1.5 + rnd(i, 11) * 0.8);
      grown(c, st.garden[Math.floor(rnd(i, 12 + k) * st.garden.length)], x, z, 0.72 + rnd(i, 13) * 0.45);
    }
    if (i % 3 === 1 && fits(wide + 1.6, 0.4)) grown(c, "bush", ...spot(wide + 1.25), 0.6 + rnd(i, 14) * 0.75);
  }
  if (st.bins && i % st.bins === 20 + k * 5 && fits(2.4, 0.5)) {
    const [x, z] = spot(wide - 0.55);
    const many = 3 + Math.floor(rnd(i, 15) * 3);
    level(m.close, x, z, (mb) => bins(mb, x, z, p.th, many, rnd));
  }
}

/** Poles of wood along the streets that have them, three wires from one to the next with a belly, and now and then one across to a house. */
export function* poles(c, fits) {
  const { P, h, at, home, R, rnd } = c;
  const n = P.length;
  let last = null;
  const DARK = [0.07, 0.07, 0.075];
  for (let i = 4; i < n; i++) {
    yield;
    const p = P[i];
    const e = styleAt(c, p)?.poles;
    if (!e) { last = null; continue; } // prettier-ignore
    if ((last && p.s - last.p.s < 29) || !fits(p, e * (h + 2.95), 0.5) || Math.abs(p.k) > 0.03) continue;
    const [x, , z] = at(p, e * (h + 2.95));
    const lean = (rnd(i, 1) - 0.5) * 0.35;
    level(home(x, z).solid, x, z, (mb) => {
      stick(mb, [x, 0, z], [x + lean, 8.8, z], 0.15, [0.4, 0.29, 0.19], 7);
      mb.box(x + lean, 8.1, z, 0.75 * Math.abs(p.rx) + 0.05, 0.1, 0.75 * Math.abs(p.rz) + 0.05, [0.34, 0.25, 0.17]);
    });
    c.T.solids.circle(x, z, 0.25);
    if (last && p.s - last.p.s < 60 && last.e === e) {
      const g = R.groundAt(x, z);
      const g0 = R.groundAt(last.x, last.z);
      const mid = [(x + last.x) / 2, (z + last.z) / 2];
      const zero = R.groundAt(...mid);
      level(home(...mid).solid, ...mid, (mb) => {
        for (const o of [-0.6, 0, 0.6]) {
          const A = [last.x + p.rx * o, g0 - zero + 8.25, last.z + p.rz * o];
          const B = [x + p.rx * o, g - zero + 8.25, z + p.rz * o];
          const L = [0, 0.25, 0.5, 0.75, 1].map((u) => A.map((v, j) => v + (B[j] - v) * u - (j === 1 ? 4 * u * (1 - u) * 0.75 : 0))); // prettier-ignore
          for (let j = 0; j < 4; j++) wire(mb, L[j], L[j + 1], DARK);
        }
      });
    }
    // over the road to the house on the other side
    if (rnd(i, 2) < 0.75) {
      const mid = at(p, 0);
      level(home(mid[0], mid[2]).solid, mid[0], mid[2], (mb) => {
        const A = at(p, e * (h + 2.95), 8);
        const B = at(P[(i + 5) % n], -e * (h + 8), 6.6);
        const C = A.map((v, j) => (v + B[j]) / 2 - (j === 1 ? 0.5 : 0));
        wire(mb, A, C, DARK);
        wire(mb, C, B, DARK);
      });
    }
    last = { p, x, z, e };
  }
}
const wire = (mb, a, b, col) => {
  const l = hyp(b[0] - a[0], b[2] - a[2]) || 1;
  const [x, z] = [(-(b[2] - a[2]) / l) * 0.028, ((b[0] - a[0]) / l) * 0.028];
  mb.quad([a[0] - x, a[1], a[2] - z], [b[0] - x, b[1], b[2] - z], [b[0] + x, b[1], b[2] + z], [a[0] + x, a[1], a[2] + z], col, null, UP); // prettier-ignore
  mb.quad([a[0], a[1] - 0.028, a[2]], [b[0], b[1] - 0.028, b[2]], [b[0], b[1] + 0.028, b[2]], [a[0], a[1] + 0.028, a[2]], col, null, [x * 35, 0, z * 35]); // prettier-ignore
};

/** The box of an air conditioner on a wall: P(t, y, out) = a place on the wall. */
export function cooler(mb, P, n, t, y) {
  const box = (a, b, y0, y1, o, col) => face(mb, P(a, y0, o), P(b, y0, o), P(b, y1, o), P(a, y1, o), n, "plain", col);
  box(t - 0.42, t + 0.42, y, y + 0.58, 0.36, [0.84, 0.84, 0.82]);
  box(t - 0.34, t + 0.12, y + 0.07, y + 0.51, 0.37, [0.3, 0.31, 0.32]);
  const s = P(1, 0).map((v, j) => v - P(0, 0)[j]);
  for (const e of [-1, 1]) face(mb, P(t + e * 0.42, y, 0), P(t + e * 0.42, y, 0.36), P(t + e * 0.42, y + 0.58, 0.36), P(t + e * 0.42, y + 0.58, 0), s.map((v) => v * e), "plain", [0.7, 0.7, 0.68]); // prettier-ignore
  face(mb, P(t - 0.42, y + 0.58, 0), P(t + 0.42, y + 0.58, 0), P(t + 0.42, y + 0.58, 0.36), P(t - 0.42, y + 0.58, 0.36), UP, "plain", [0.9, 0.9, 0.88]); // prettier-ignore
  face(mb, P(t - 0.42, y, 0), P(t + 0.42, y, 0), P(t + 0.42, y, 0.36), P(t - 0.42, y, 0.36), DOWN, "plain", [0.35, 0.35, 0.35]); // prettier-ignore
}

const TILES = [0.8, 0.79, 0.75]; // small white tiles
const PALE = [0.86, 0.85, 0.81];
const GRAVEL = [0.6, 0.47, 0.37];
const BLUE = [0.09, 0.17, 0.5];
/** A person on both sides of a moment: two meshes that take turns, so that an arm waves. */
function waving(c, x, z, y, yaw, look, beat, more) {
  const { R } = c;
  const meshes = ["wave", "stand"].map((pose, k) => {
    const mb = new MB();
    person(mb, { ...look, pose: "wave", yaw: 0 });
    // the raised hand goes to and fro: the points of the arm above the shoulder move sideways
    for (const q of mb.v) if (q.p[0] > 0.2 && q.p[1] > 1.36 * (look.s || 1)) q.p[0] += (k ? 0.2 : -0.12) * (q.p[1] - 1.36); // prettier-ignore
    more?.(mb);
    return R.upload(mb);
  });
  c.movers.push({
    draw() {
      if (hyp(x - R.camPos[0], z - R.camPos[2]) > 130) return;
      const k = Math.floor((R.time || 0) * beat) % 2;
      R.draw(meshes[k], { x, y, z, yaw, gloss: 0 });
    },
  });
}

export const GIVATAYIM = {
  /** The home for the elderly on the corner, as it stands: a white wing whose first floor hangs over the bins, a ramp with blue rails under the trees, six steps between two walls of washed gravel, and round
   *  the corner the older house with its eaves of wood and its banana plants. Two of those who live there wave from the top of the steps. at = the middle of the front, face = a point before it. */
  elders(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const zero = c.R.groundAt(...at);
    const lie = (u, t) => c.R.groundAt(...F.P(u, t)) - zero; // the street climbs towards the corner
    const E0 = (mb, u, t, g = 0) => easel(mb, front(F.P(u, t), F.P(u + Math.sin(g) * 9, t + Math.cos(g) * 9)), night);
    /** A box of a house: u0 … u1 along the front, t0 (front) … t1 (back), its height, colour. */
    const mass = (mb, u0, u1, t0, t1, y0, y1, col) => {
      const side = (a, b, n) => mb.quad(F.Q(...a, y0), F.Q(...b, y0), F.Q(...b, y1), F.Q(...a, y1), col, null, n);
      side([u0, t0], [u1, t0], F.n(0, 1));
      side([u1, t0], [u1, t1], F.n(1, 0));
      side([u1, t1], [u0, t1], F.n(0, -1));
      side([u0, t1], [u0, t0], F.n(-1, 0));
      mb.quad(F.Q(u0, t0, y1), F.Q(u1, t0, y1), F.Q(u1, t1, y1), F.Q(u0, t1, y1), [0.6, 0.59, 0.56], null, UP);
      if (y0 > 0.5) mb.quad(F.Q(u0, t0, y0), F.Q(u1, t0, y0), F.Q(u1, t1, y0), F.Q(u0, t1, y0), [0.4, 0.39, 0.37], null, DOWN); // prettier-ignore
    };
    /** A window with white bars before it, and the box that cools the room. */
    const barred = (E, u, y, w, h, seed, cool = 0) => {
      E.pane(u, 0.02, y, w, h, { frame: [0.88, 0.87, 0.84], seed });
      for (let q = -w; q <= w + 0.01; q += 0.24)
        E.slab(q + u, 0.16, y - 0.05, 0.022, h + 0.1, 0.03, [0.92, 0.91, 0.88]);
      for (const q of [0.05, h - 0.05]) E.slab(u, 0.16, y + q, w + 0.05, 0.05, 0.03, [0.92, 0.91, 0.88]);
      if (cool) { E.slab(u + cool, 0, y - 0.95, 0.44, 0.6, 0.36, [0.83, 0.83, 0.81]); E.rect(u + cool - 0.08, 0.37, y - 0.88, 0.24, 0.46, [0.28, 0.29, 0.3]); } // prettier-ignore
    };
    level(m.solid, ...at, (mb) => {
      // the block at the end, three floors and a covered roof; before it cars stand on red slabs
      mass(mb, 6, 12.6, -1.4, -13, -0.6, 9.8, [0.77, 0.76, 0.73]);
      mass(mb, 5.9, 12.7, -1.3, -13.1, 9.8, 10.9, PALE);
      const A = E0(mb, 9.3, -1.4);
      for (const y of [1.9, 4.9, 7.9]) { barred(A, -1.7, y, 0.62, 1.25, y, 0.2); barred(A, 1.6, y, 0.62, 1.25, y + 4); } // prettier-ignore
      A.slab(0, 0, 11.9, 3.7, 0.12, -11.5, [0.62, 0.45, 0.33]);
      for (const u of [-3.4, 0, 3.4]) A.slab(u, -0.1, 10.9, 0.06, 1, 0.06, [0.3, 0.3, 0.3]);
      const west = E0(mb, 12.6, -7, Math.PI / 2);
      for (const y of [1.9, 4.9, 7.9])
        for (const u of [-3.2, 1.8]) barred(west, u, y, 0.6, 1.2, y + u, u > 0 ? 1.15 : 0);
      const WOOD = [0.33, 0.16, 0.1];
      // the wing: its upper floor hangs out over the pavement
      mass(mb, 0.6, 6, -0.6, -12, -0.6, 3.5, TILES);
      mass(mb, 0.4, 6.1, 1.1, -12, 3.5, 8.1, PALE);
      const B = E0(mb, 3.2, 1.1);
      B.slab(0, 0, 7.3, 2.85, 0.1, 0.06, [0.7, 0.69, 0.66]);
      B.pane(0.4, 0.02, 4.9, 0.55, 1.3, { frame: [0.6, 0.54, 0.47], seed: 3 });
      for (const e of [-1, 1]) B.rect(0.4 + e * 0.86, 0.05, 4.9, 0.27, 1.3, [0.62, 0.55, 0.47]);
      barred(E0(mb, 3.2, -0.6), 0.6, 1.4, 0.75, 1.3, 5);
      mb.cyl(...F.Q(0.55, 1.2, 4), 0.07, 8, [0.32, 0.32, 0.33], "y", 0.07, 6);
      // the middle, behind the trees: tiles, windows, coolers one over the other
      mass(mb, -6.2, 0.6, -2.6, -12.5, -0.6, 9.6, TILES);
      const C = E0(mb, -2.8, -2.6);
      for (const y of [4.7, 7.6]) for (const u of [-1.9, 1.6]) barred(C, u, y, 0.85, 1.25, y * 3 + u, u > 0 ? 0.3 : 0);
      barred(C, 1.6, 2, 1.05, 1.35, 9);
      // the entrance: a brown frame, dark inside
      C.rect(-1.9, 0.03, 0.95, 1.25, 2.7, [0.34, 0.2, 0.14]);
      C.rect(-1.9, 0.06, 0.95, 1.02, 2.45, night ? [1.9, 1.3, 0.65] : [0.1, 0.075, 0.065]);
      // the awning over it, as deep as the terrace is before the door, on two posts
      C.slab(-1.9, 0, 3.78, 2.1, 0.2, 3, WOOD);
      C.slab(-1.9, 0, 3.98, 2.2, 0.07, 3.1, [0.36, 0.17, 0.11]);
      for (const u of [-3.8, 0]) C.slab(u, 2.75, 0.9, 0.08, 2.9, 0.16, WOOD);
      // the old house round the corner: two floors, eaves of wood, flat tiles
      mass(mb, -11.6, -6.2, -2, -12.6, -0.6, 6.6, TILES);
      /** Eaves of wood round a … b and t0 … t1, and four slopes of shingles up to a ridge that runs away from the street. */
      const shingled = (a, b, t0, t1, y, rise) => {
        mass(mb, a, b, t0, t1, y, y + 0.32, WOOD);
        const [mid, up, deep] = [(a + b) / 2, y + rise, (t0 + t1) / 2];
        const half = Math.max(0.6, (t0 - t1 - (b - a)) / 2);
        for (const [e, t] of [[1, t0], [-1, t1]]) mb.quad(F.Q(a, t, y + 0.3), F.Q(b, t, y + 0.3), F.Q(mid, deep + e * half, up), F.Q(mid, deep + e * half, up), [0.36, 0.17, 0.11], null, F.n(0, e, 2)); // prettier-ignore
        for (const [e, u] of [[-1, a], [1, b]]) mb.quad(F.Q(u, t0, y + 0.3), F.Q(u, t1, y + 0.3), F.Q(mid, deep - half, up), F.Q(mid, deep + half, up), [0.33, 0.155, 0.1], null, F.n(e, 0, 1.2)); // prettier-ignore
      };
      shingled(-12.5, -5.6, -1.1, -13.5, 6.6, 2);
      shingled(-7, 1.4, -1.7, -13.4, 9.6, 2.2); // the middle has the same roof, one floor higher
      const D = E0(mb, -11.6, -7.3, -Math.PI / 2);
      for (const [u, w, s] of [[-3.3, 1.05, 1], [1.9, 0.95, 2]]) { barred(D, u, 4.1, w, 1.3, s); D.pane(u, 0.02, 1.1, w, 1.4, { frame: [0.9, 0.9, 0.88], seed: s + 5 }); } // prettier-ignore
      const D2 = E0(mb, -8.9, -2);
      for (const y of [1.2, 4.1]) D2.pane(0, 0.02, y, 0.9, 1.35, { frame: [0.88, 0.87, 0.84], seed: y });
      // a terrace on the height of the door, six steps down to the street between two walls
      const top = 0.95;
      mb.quad(F.Q(-6.6, -2.6, top), F.Q(0.6, -2.6, top), F.Q(0.6, 2.4, top), F.Q(-6.6, 2.4, top), [0.42, 0.36, 0.32], null, UP); // prettier-ignore
      for (let s = 0; s < 6; s++) mb.box(...F.Q(-4.7, 2.4 + s * 0.4 + 0.2, 0), 1.35, top - s * 0.158, 0.21, [0.36, 0.27, 0.23].map((v) => v * (s % 2 ? 1 : 1.15)), 1.35, 0.21); // prettier-ignore
      const wall = (L, y, col = GRAVEL) => {
        for (let q = 0; q + 1 < L.length; q++) {
          const [a, b] = [L[q], L[q + 1]];
          const l = hyp(b[0] - a[0], b[1] - a[1]);
          const [ya, yb] = [y + Math.max(0, lie(...a)), y + Math.max(0, lie(...b))];
          const o = [((b[1] - a[1]) / l) * 0.13, (-(b[0] - a[0]) / l) * 0.13];
          for (const e of [-1, 1]) mb.quad(F.Q(a[0] + o[0] * e, a[1] + o[1] * e, ya - y - 0.5), F.Q(b[0] + o[0] * e, b[1] + o[1] * e, yb - y - 0.5), F.Q(b[0] + o[0] * e, b[1] + o[1] * e, yb), F.Q(a[0] + o[0] * e, a[1] + o[1] * e, ya), col, null, F.n(o[0] * e, o[1] * e)); // prettier-ignore
          mb.quad(F.Q(a[0] - o[0], a[1] - o[1], ya), F.Q(b[0] - o[0], b[1] - o[1], yb), F.Q(b[0] + o[0], b[1] + o[1], yb), F.Q(a[0] + o[0], a[1] + o[1], ya), col.map((v) => v * 1.12), null, UP); // prettier-ignore
        }
      };
      const bend = Array.from({ length: 7 }, (_, q) => { const g = (q / 6) * 1.5708; return [-12.6 - Math.sin(g) * 4, 0.9 + Math.cos(g) * 4]; }); // prettier-ignore
      wall(
        [
          [-3.3, 2.5],
          [-3.3, 4.9],
          [5.2, 4.9],
          [5.2, 2],
        ],
        1.15,
      );
      wall([[-6.1, 2.5], [-6.1, 4.9], ...bend, [-16.6, -8.4]], 1.2);
      wall(
        [
          [-16.6, -10.4],
          [-16.6, -15],
        ],
        1.2,
        [0.82, 0.66, 0.54],
      );
      // earth in the beds, and the ramp behind them, with its rails
      for (const [a, b, t0, t1] of [[-3.2, 5.1, 2.6, 4.8], [-12.6, -6.2, -1.9, 4.8], [-16.4, -12.6, -15, 0.9]]) mb.quad(F.Q(a, t0, 0.8 + Math.max(0, lie(a, t0))), F.Q(b, t0, 0.8 + Math.max(0, lie(b, t0))), F.Q(b, t1, 0.8 + Math.max(0, lie(b, t1))), F.Q(a, t1, 0.8 + Math.max(0, lie(a, t1))), [0.27, 0.2, 0.13], null, UP); // prettier-ignore
      mb.quad(
        F.Q(0.6, 0.9, top),
        F.Q(0.6, 2.4, top),
        F.Q(9, 2.4, 0.18),
        F.Q(9, 0.9, 0.18),
        [0.46, 0.41, 0.37],
        null,
        UP,
      );
      const rail = (a, b) => {
        for (const y of [0.42, 0.72, 1.02]) stick(mb, F.Q(...a.slice(0, 2), a[2] + y), F.Q(...b.slice(0, 2), b[2] + y), 0.035, BLUE, 5); // prettier-ignore
        const len = Math.max(1, Math.round(hyp(b[0] - a[0], b[1] - a[1]) / 1.5));
        for (let q = 0; q <= len; q++) { const g = a.map((v, j) => v + ((b[j] - v) * q) / len); stick(mb, F.Q(...g), F.Q(g[0], g[1], g[2] + 1.04), 0.035, BLUE, 5); } // prettier-ignore
      };
      rail([0.6, 2.4, top], [9, 2.4, 0.18]);
      rail([-3.3, 2.45, top], [0.6, 2.4, top]);
      rail([-3.35, 2.6, top], [-3.35, 4.7, 0.15]);
      rail([-12, 2.4, top - 0.1], [-6.2, 2.4, top]);
      // lamps like moons, a hydrant
      for (const [u, t] of [[-7.2, 3.2], [-0.4, 3.4]]) { stick(mb, F.Q(u, t, 0.7), F.Q(u, t, 2.7), 0.05, [0.1, 0.1, 0.1], 5); mb.sphere(...F.Q(u, t, 2.9), 0.24, 0.24, 0.24, night ? [3, 2.6, 1.8] : [0.86, 0.83, 0.74], 9, 6); } // prettier-ignore
      mb.cyl(...F.Q(-7.4, 5.35, 0.55 + lie(-7.4, 5.35)), 0.08, 0.85, [0.85, 0.65, 0.08], "y", 0.08, 8);
      mb.cyl(...F.Q(-7.4, 5.35, 1.08 + lie(-7.4, 5.35)), 0.13, 0.24, [0.7, 0.06, 0.05], "y", 0.1, 8);
      // a table in the shade of the terrace, and who sits there
      put(mb, ...F.P(-0.6, 0.2), F.a, (t) => { t.box(0, 0.7, 0, 0.45, 0.05, 0.45, [0.86, 0.86, 0.84]); t.box(0, 0, 0, 0.05, 0.7, 0.05, [0.7, 0.7, 0.68]); }, 1, top); // prettier-ignore
      for (const [u, t, g, shirt, k] of [[-1.5, 0.2, 1.45, [0.62, 0.68, 0.8], 0], [0.3, 0.1, -1.4, [0.72, 0.45, 0.5], 1]]) person(mb, { x: F.P(u, t)[0], z: F.P(u, t)[1], y: top, yaw: F.a + g, pose: "sit", shirt, skin: k * 3, hair: 3, long: true, legs: [0.25, 0.26, 0.3] }); // prettier-ignore
    });
    level(m.close, ...at, (mb) => {
      const [x, z] = F.P(3.1, 3.6);
      bins(mb, ...F.P(8.6, 4.4), F.a + Math.PI / 2, 5, c.rnd, 0.16);
      c.mark(x, z, 1);
    });
    level(m.solid, ...at, (mb) => {
      // red slabs where the cars of the house stand
      mb.quad(F.Q(5.3, -1.4, 0.19), F.Q(13.5, -1.4, 0.19), F.Q(13.5, 5.3, 0.19), F.Q(5.3, 5.3, 0.19), [0.42, 0.27, 0.22], null, UP); // prettier-ignore
      banana(mb, F.Q(-13.8, -4.6, 0.4 + lie(-13.8, -4.6)), 3.6, 1);
      banana(mb, F.Q(-14.3, -7, 0.4 + lie(-14.3, -7)), 4.5, 2);
      banana(mb, F.Q(-13.5, -2.2, 0.4 + lie(-13.5, -2.2)), 2.8, 3);
    });
    // the way to the back, between the house and the fence of the court
    for (let t = -1.4; t > -30; t -= 3.6) { const q = [[12.7, t], [22.4, t], [22, t - 3.6], [12.7, t - 3.6]].map(([u, v]) => { const [x, z] = F.P(u, v); return [x, 0.06, z]; }); face(c.home(q[0][0], q[0][2]).built, ...q, UP, "paving", [0.66, 0.5, 0.45]); } // prettier-ignore
    const [bx, bz] = F.P(16, -9);
    level(c.home(bx, bz).fine, bx, bz, (mb) => parkedCar(mb, bx, bz, F.a + 0.04, [0.1, 0.12, 0.2], 1));
    c.shade(c.home(bx, bz).dark, bx, bz, 0.9, 2.3, 1.1);
    for (let t = -1; t > -28; t -= 2.5) for (const u of [14, 17, 20]) c.mark(...F.P(u, t), 1.6);
    const [px, pz] = F.P(10.9, 1.9);
    level(c.home(px, pz).fine, px, pz, (mb) => parkedCar(mb, px, pz, F.a, [0.62, 0.64, 0.66], 3));
    c.shade(c.home(px, pz).dark, px, pz, 0.9, 2.3, 1.1);
    // the trees that hide half of it
    for (const [u, t, name, s] of [[-12.4, 0.6, "ficus", 0.72], [-8.4, 1.6, "mango", 0.8], [1.6, 3.7, "umbrella", 0.95], [21.6, 0.6, "umbrella", 0.9], [4.2, 3.6, "light", 0.8], [0.2, 3.9, "mango", 0.55], [-14.4, -11.5, "mango", 1.05], [-13.8, 2.6, "bush", 1.1], [-10.4, 3.9, "bush", 0.9], [2.9, 4, "bush", 0.8], [-2.2, 4.1, "bush", 0.5], [-14.6, -9, "bush", 1]]) grown(c, name, ...F.P(u, t), s); // prettier-ignore
    // the two at the top of the steps
    const [a, b] = [
      [-6.5, 5.45],
      [-2.7, 5.4],
    ];
    // nobody drives over them
    for (const q of [a, b]) c.T.solids.circle(...F.P(...q), 0.55);
    waving(
      c,
      ...F.P(...a),
      0.17,
      F.a + 0.95,
      { shirt: [0.75, 0.32, 0.38], legs: [0.35, 0.33, 0.42], long: true, skin: 0, hair: 3, s: 0.94 },
      2.6,
      (mb) => {
        // prettier-ignore
        // her walking frame
        for (const e of [-0.28, 0.28]) { stick(mb, [e, 0, 0.42], [e, 0.86, 0.36], 0.02, [0.75, 0.76, 0.78], 4); stick(mb, [e, 0.86, 0.36], [e, 0, 0.12], 0.02, [0.75, 0.76, 0.78], 4); } // prettier-ignore
        stick(mb, [-0.28, 0.62, 0.38], [0.28, 0.62, 0.38], 0.02, [0.75, 0.76, 0.78], 4);
      },
    );
    waving(
      c,
      ...F.P(...b),
      0.17,
      F.a + 0.85,
      {
        shirt: [0.3, 0.42, 0.62],
        legs: [0.3, 0.27, 0.22],
        long: true,
        skin: 3,
        hair: 3,
        hat: [0.55, 0.47, 0.36],
        s: 0.98,
      },
      2.1,
      (mb) =>
        // prettier-ignore
        stick(mb, [-0.3, 0.84, 0.16], [-0.34, 0, 0.26], 0.022, [0.35, 0.2, 0.1], 5),
    ); // his stick
    c.shade(m.dark, ...F.P(-2, -2), 12, 14, 8);
    for (let u = -16; u <= 13; u += 2.5) for (let t = -14; t <= 4.5; t += 2.5) c.mark(...F.P(u, t), 1.6);
  },

  /** The court next to it: tartan with lines for two games, goals with hoops over them, and a fence of bars three times as high as a man. field = its four corners, those at the street first; open = where no garden wall stands. */
  court(c, { field: [A, B, C, D] }) {
    /** s = 0 … 1 along the street, t = 0 … 1 away from it */
    const Q = (s, t) => [0, 1].map((q) => (A[q] * (1 - s) + B[q] * s) * (1 - t) + (D[q] * (1 - s) + C[q] * s) * t);
    const [wide, long] = [hyp(B[0] - A[0], B[1] - A[1]), hyp(D[0] - A[0], D[1] - A[1])];
    const lay = (s0, s1, t0, t1, y, col) => {
      const [n, m] = [Math.max(1, Math.round(((s1 - s0) * wide) / 4)), Math.max(1, Math.round(((t1 - t0) * long) / 4))];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const [a, b] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
          const [u, v] = [t0 + ((t1 - t0) * j) / m, t0 + ((t1 - t0) * (j + 1)) / m];
          const P = [[a, u], [b, u], [b, v], [a, v]].map(([g, k]) => { const [x, z] = Q(g, k); return [x, y, z]; }); // prettier-ignore
          face(c.home(P[0][0], P[0][2]).built, ...P, UP, "plain", col);
        }
    };
    const [ms, mt] = [1 / wide, 1 / long]; // one metre, across and along
    lay(0, 1, 0, 1, 0.07, [0.5, 0.2, 0.15]);
    const [s0, s1, t0, t1] = [2 * ms, 1 - 2 * ms, 2.4 * mt, 1 - 2.4 * mt];
    lay(s0, s1, t0, t1, 0.1, [0.17, 0.4, 0.24]);
    const LINE = [0.9, 0.9, 0.88];
    const w = 0.07;
    for (const s of [s0, s1]) lay(s - w * ms, s + w * ms, t0, t1, 0.13, LINE);
    for (const t of [t0, 0.5, t1]) lay(s0, s1, t - w * mt, t + w * mt, 0.13, LINE);
    for (let i = 0; i < 24; i++) {
      const on = (k, r) => { const g = (k / 24) * Math.PI * 2; const [x, z] = Q(0.5 + Math.sin(g) * r * ms, 0.5 + Math.cos(g) * r * mt); return [x, 0.13, z]; }; // prettier-ignore
      face(c.home(...Q(0.5, 0.5)).built, on(i, 2.6), on(i + 1, 2.6), on(i + 1, 2.75), on(i, 2.75), UP, "plain", LINE);
    }
    for (const [t, e] of [
      [t0, 1],
      [t1, -1],
    ]) {
      const box = 6 * mt * e;
      for (const s of [0.5 - 5 * ms, 0.5 + 5 * ms]) lay(s - w * ms, s + w * ms, Math.min(t, t + box), Math.max(t, t + box), 0.13, LINE); // prettier-ignore
      lay(0.5 - 5 * ms, 0.5 + 5 * ms, t + box - w * mt, t + box + w * mt, 0.13, LINE);
      // the goal, and over it a board with a hoop
      const [gx, gz] = Q(0.5, t);
      const [fx, fz] = Q(0.5, 0.5);
      level(c.home(gx, gz).solid, gx, gz, (mb) => {
        const G = front([gx, gz], [fx, fz]);
        const WHITE = [0.9, 0.9, 0.89];
        for (const u of [-1.5, 1.5]) { stick(mb, G.Q(u, 0, 0), G.Q(u, 0, 2.05), 0.05, WHITE, 5); stick(mb, G.Q(u, 0, 2.05), G.Q(u, -0.9, 0.1), 0.035, WHITE, 4); } // prettier-ignore
        stick(mb, G.Q(-1.5, 0, 2.05), G.Q(1.5, 0, 2.05), 0.05, WHITE, 5);
        stick(mb, G.Q(0, -1.1, 0), G.Q(0, -1.1, 3.5), 0.09, [0.2, 0.28, 0.5], 6);
        stick(mb, G.Q(0, -1.1, 3.3), G.Q(0, 0.3, 3.4), 0.06, [0.2, 0.28, 0.5], 5);
        const E = easel(mb, G);
        E.slab(0, 0.3, 2.95, 0.9, 1.05, 0.06, WHITE);
        E.rect(0, 0.38, 3.1, 0.3, 0.45, [0.75, 0.16, 0.1]);
        E.rect(0, 0.39, 3.15, 0.24, 0.35, WHITE);
        for (let q = 0; q < 10; q++) { const o = (k) => G.Q(Math.sin((k / 10) * 6.2832) * 0.23, 0.65 + Math.cos((k / 10) * 6.2832) * 0.23, 3.05); stick(mb, o(q), o(q + 1), 0.018, [0.9, 0.35, 0.08], 4); } // prettier-ignore
      });
    }
    // the fence: a post every three metres, bars between them
    const TALL = 6;
    const GREY = [0.66, 0.68, 0.7];
    [
      [A, B],
      [B, C],
      [C, D],
      [D, A],
    ].forEach(([a, b]) => {
      const l = hyp(b[0] - a[0], b[1] - a[1]);
      const n = Math.round(l / 3);
      for (let i = 0; i < n; i++) {
        const [x, z] = a.map((v, q) => v + ((b[q] - v) * i) / n);
        const [x1, z1] = a.map((v, q) => v + ((b[q] - v) * (i + 1)) / n);
        const m = c.home(x, z);
        const g = c.R.groundAt(x1, z1) - c.R.groundAt(x, z);
        const on = (u, y) => [x + (x1 - x) * u, y + g * u, z + (z1 - z) * u];
        level(m.solid, x, z, (mb) => {
          stick(mb, on(0, -0.2), on(0, TALL + 0.1), 0.05, GREY, 5);
          for (const y of [0.3, 2.2, 4.1, TALL]) stick(mb, on(0, y), on(1, y), 0.03, GREY, 4);
        });
        level(m.fine, x, z, (mb) => {
          for (let u = 1; u < 20; u++) stick(mb, on(u / 20, 0.3), on(u / 20, TALL), 0.011, GREY, 3);
          for (let y = 0.8; y < TALL; y += 0.5) stick(mb, on(0, y), on(1, y), 0.008, GREY, 3);
        });
        c.mark(x, z, 1.4);
      }
    });
    for (let s = 0; s <= 1; s += 0.12) for (let t = 0; t <= 1; t += 0.07) c.mark(...Q(s, t), 1.8);
    // a game
    const kids = [[0.34, 0.24, 0.6, [0.75, 0.15, 0.13], "stand"], [0.62, 0.33, -1.9, [0.15, 0.3, 0.65], "stand"], [0.5, 0.075, 0, [0.85, 0.7, 0.15], "stand"], [0.7, 0.56, 2.6, [0.75, 0.15, 0.13], "cheer"], [0.27, 0.5, 2, [0.15, 0.3, 0.65], "stand"]]; // prettier-ignore
    kids.forEach(([s, t, yaw, shirt, pose], k) => {
      const [x, z] = Q(s, t);
      level(c.home(x, z).close, x, z, (mb) => person(mb, { x, z, y: 0.1, yaw, pose, shirt, legs: [0.14, 0.15, 0.2], skin: k, hair: k, s: 0.86 })); // prettier-ignore
    });
    const [bx, bz] = Q(0.44, 0.27);
    level(c.home(bx, bz).close, bx, bz, (mb) => mb.sphere(bx, 0.22, bz, 0.12, 0.12, 0.12, [0.92, 0.92, 0.9], 8, 6));
  },

  /** The Mamluk pharmacy, empty for years: one room high, flat roof, the plaster yellow and coming off, a rolling shutter half down, high weeds before the steps. */
  mamluk(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      const [OLD, GREY] = [
        [0.78, 0.64, 0.4],
        [0.64, 0.64, 0.62],
      ];
      for (const [k, half, deep] of [[1, 4.5, 6.5], [2, 6.5, 4.5], [3, 4.5, 6.5]]) { const g = F.a + (k * Math.PI) / 2; easel(mb, front([at[0] + Math.sin(g) * deep, at[1] + Math.cos(g) * deep], [at[0] + Math.sin(g) * 40, at[1] + Math.cos(g) * 40]), false).rect(0, 0, -0.6, half, 4.5, OLD.map((v) => v * 0.9)); } // prettier-ignore
      E.rect(-3.4, 4.5, -0.6, 3.1, 4.3, OLD);
      E.rect(3.9, 4.5, -0.6, 2.6, 4.7, GREY); // this half was plastered later
      E.rect(
        0.5,
        4.2,
        -0.6,
        0.85,
        4.3,
        OLD.map((v) => v * 0.7),
      );
      for (const u of [-5.2, -3, 1.9, 4.6]) E.rect(u, 4.52, 0.4 + (u % 1), 0.5, 0.9, [0.6, 0.55, 0.46]); // where it has come off
      mb.quad(F.Q(-6.6, 4.6, 3.75), F.Q(6.6, 4.6, 3.75), F.Q(6.6, -4.6, 3.75), F.Q(-6.6, -4.6, 3.75), [0.5, 0.44, 0.37], null, UP); // prettier-ignore
      E.slab(
        -3.3,
        4.5,
        3.7,
        3.3,
        0.3,
        0.3,
        OLD.map((v) => v * 1.1),
      );
      E.rect(-1.6, 4.55, 0.55, 1.35, 2.7, [0.09, 0.08, 0.075]);
      for (let k = 0; k < 9; k++) E.slab(-1.6, 4.55, 1.9 + k * 0.16, 1.35, 0.13, 0.04, [0.66 - (k % 2) * 0.06, 0.63, 0.55]); // prettier-ignore
      E.pane(-4.8, 4.52, 1.3, 0.75, 1.25, { frame: [0.45, 0.36, 0.26], seed: 2 });
      for (let q = -0.7; q <= 0.71; q += 0.2) E.slab(-4.8 + q, 4.62, 1.25, 0.02, 1.35, 0.03, [0.3, 0.24, 0.2]);
      for (let k = 0; k < 3; k++) mb.box(...F.Q(-1.6, 5 + k * 0.35, 0), 1.6 + k * 0.1, 0.5 - k * 0.16, 0.2, [0.6, 0.57, 0.5], 1.6 + k * 0.1, 0.2); // prettier-ignore
      // dry grass
      for (let k = 0; k < 90; k++) {
        const [u, t] = [(c.rnd(k, 71) - 0.5) * 13, 5 + c.rnd(k, 72) * 2.2];
        if (Math.abs(u + 1.6) < 1.7 && t < 6.3) continue;
        const [y, w, g] = [0.5 + c.rnd(k, 73) * 0.7, 0.16, c.rnd(k, 74) * 3];
        const col = [0.4, 0.34, 0.2].map((v) => v * (0.8 + c.rnd(k, 75) * 0.4));
        mb.tri(F.Q(u - Math.cos(g) * w, t - Math.sin(g) * w, 0), F.Q(u + Math.cos(g) * w, t + Math.sin(g) * w, 0), F.Q(u + (c.rnd(k, 76) - 0.5) * 0.3, t, y), col, null, UP); // prettier-ignore
      }
    });
    grown(c, "light", ...F.P(6.6, 5.4), 0.7);
    grown(c, "ficus", ...F.P(-8, 1), 0.8);
    for (let u = -7; u <= 7; u += 2.4) for (let t = -5; t <= 6; t += 2.4) c.mark(...F.P(u, t), 1.6);
  },

  /** The signs of the old quarter: two posts of brown wood, a cream board between green bands, what stood here. text = one line or two. */
  memory(c, { at, face: f, text }) {
    const F = front(at, f);
    const m = c.home(...at);
    level(m.solid, ...at, (mb) => {
      for (const u of [-0.62]) mb.box(...F.Q(u, 0, -0.2), 0.11, 3.5, 0.11, [0.4, 0.19, 0.09]);
      for (const y of [1.55, 3.05]) mb.box(...F.Q(-0.62, 0, y), 0.14, 0.2, 0.14, [0.66, 0.64, 0.42]);
      mb.box(...F.Q(0.05, -0.02, 1.7), 0.62 * Math.abs(Math.cos(F.a)) + 0.03, 1.5, 0.62 * Math.abs(Math.sin(F.a)) + 0.03, [0.72, 0.7, 0.48]); // prettier-ignore
    });
    level(m.board, ...at, (mb) => {
      c.boards.panel(mb, F.Q(-0.5, 0.09, 1.75), F.Q(0.66, 0.09, 1.75), F.Q(0.66, 0.09, 2.55), F.Q(-0.5, 0.09, 2.55), F.n(0, 1), text, { bg: "#e6dfb6", fg: "#5a2a1a", weight: 900 }); // prettier-ignore
      c.boards.panel(mb, F.Q(-0.5, 0.09, 2.6), F.Q(0.66, 0.09, 2.6), F.Q(0.66, 0.09, 3.15), F.Q(-0.5, 0.09, 3.15), F.n(0, 1), "שכונת|בורוכוב", { bg: "#d9d2a4", fg: "#8c3b22", weight: 900 }); // prettier-ignore
    });
  },

  /** The covered bridge of the diamond exchange: pale concrete with a long row of windows, a round roof of ribbed metal, blue letters. from, to = its ends; y = metres over the road. */
  diamonds(c, { from, to, y = 7.4 }) {
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const m = c.home(...mid);
    const half = hyp(to[0] - from[0], to[1] - from[1]) / 2;
    const F = front(mid, [mid[0] - (to[1] - from[1]), mid[1] + (to[0] - from[0])]);
    const CREAM = [0.8, 0.75, 0.65];
    level(m.solid, ...mid, (mb) => {
      const wide = 2.6;
      mb.quad(F.Q(-half, -wide, y), F.Q(half, -wide, y), F.Q(half, wide, y), F.Q(-half, wide, y), CREAM.map((v) => v * 0.5), null, DOWN); // prettier-ignore
      for (const e of [-1, 1]) {
        const strip = (y0, y1, o, col) => mb.quad(F.Q(-half, e * o, y0), F.Q(half, e * o, y0), F.Q(half, e * o, y1), F.Q(-half, e * o, y1), col, null, F.n(0, e)); // prettier-ignore
        strip(y - 0.3, y + 1.5, wide, CREAM);
        strip(y + 1.5, y + 2.7, wide - 0.1, [0.07, 0.1, 0.13]);
        strip(y + 2.7, y + 3.1, wide, CREAM);
        for (let u = -half; u <= half; u += 1.9) mb.box(...F.Q(u, e * wide, y + 1.4), 0.09, 1.4, 0.09, CREAM.map((v) => v * 0.9)); // prettier-ignore
      }
      const arc = (g) => [Math.cos(g) * (wide + 0.3), y + 3 + Math.sin(g) * 1.5];
      const N = Math.round(half / 1.1);
      for (let i = 0; i < N; i++)
        for (let k = 0; k < 6; k++) {
          const [a, b] = [arc((k / 6) * Math.PI), arc(((k + 1) / 6) * Math.PI)];
          const [u0, u1] = [-half + (i * 2 * half) / N, -half + ((i + 1) * 2 * half) / N];
          mb.quad(F.Q(u0, ...a), F.Q(u1, ...a), F.Q(u1, ...b), F.Q(u0, ...b), i % 2 ? [0.74, 0.74, 0.72] : [0.58, 0.58, 0.57], null, F.n(0, Math.cos(((k + 0.5) / 6) * Math.PI), Math.sin(((k + 0.5) / 6) * Math.PI))); // prettier-ignore
        }
      for (const u of [-half + 1.2, half - 1.2]) mb.box(...F.Q(u, 0, -1), 0.9, y + 1, 0.9, CREAM.map((v) => v * 0.85), 0.9, 0.9); // prettier-ignore
    });
    level(m.board, ...mid, (mb) => { for (const e of [-1, 1]) c.boards.panel(mb, F.Q(-4.8 * e, e * 2.66, y - 0.25), F.Q(4.8 * e, e * 2.66, y - 0.25), F.Q(4.8 * e, e * 2.66, y + 1.45), F.Q(-4.8 * e, e * 2.66, y + 1.45), F.n(0, e), "בורסת היהלומים", { bg: "#d8cdb4", fg: "#1f3f9c", weight: 900 }); }); // prettier-ignore
    for (const u of [-half + 1.2, half - 1.2]) c.T.solids.circle(...F.P(u, 0), 1.1);
  },

  /** The white house of the car park at the foot of the Moshe Aviv tower: six floors like a grid of stone, cars behind it. */
  annex(c, { at, face: f, half = 13, deep = 9, floors = 6 }) {
    const F = front(at, f);
    const m = c.home(...at);
    level(m.solid, ...at, (mb) => {
      const H = 3.1;
      const y1 = floors * H + 1.2;
      for (const [g, w, o] of [
        [0, half, deep],
        [1, deep, half],
        [2, half, deep],
        [3, deep, half],
      ]) {
        const a = F.a + (g * Math.PI) / 2;
        const E = easel(mb, front([at[0] + Math.sin(a) * o, at[1] + Math.cos(a) * o], [at[0] + Math.sin(a) * 60, at[1] + Math.cos(a) * 60]), !!c.T.def.night); // prettier-ignore
        E.rect(0, -0.5, -0.5, w, y1, [0.07, 0.075, 0.08]);
        for (let y = 0; y <= floors; y++) E.slab(0, -0.45, y * H - 0.1, w, 1.05, 0.45, [0.88, 0.87, 0.84]);
        const n = Math.round(w / 2.2);
        for (let i = -n; i <= n; i++) E.slab((i * w) / n, -0.4, 0, 0.32, y1 - 0.4, 0.45, [0.92, 0.91, 0.88]);
      }
      mb.quad(F.Q(-half, deep, y1), F.Q(half, deep, y1), F.Q(half, -deep, y1), F.Q(-half, -deep, y1), [0.6, 0.59, 0.57], null, UP); // prettier-ignore
    });
    for (let u = -half; u <= half; u += 3) for (let t = -deep; t <= deep; t += 3) c.mark(...F.P(u, t), 2);
    c.T.solids.line(...F.P(-half, deep), ...F.P(half, deep));
  },
};
/** A banana plant: broad leaves that hang over. */
function banana(mb, [x, y, z], S, k) {
  stick(mb, [x, y, z], [x + 0.1, y + S * 0.55, z], 0.13, [0.42, 0.36, 0.2], 6);
  for (let i = 0; i < 9; i++) {
    const g = i * 2.4 + k;
    const [dx, dz] = [Math.sin(g), Math.cos(g)];
    const l = S * (0.5 + (i % 3) * 0.08);
    const base = [x + 0.1, y + S * 0.5, z];
    const p = (u, w) => { const up = Math.sin(u * 2.5) * S * 0.46 - u * u * S * 0.2; return [base[0] + dx * u * l + dz * w, base[1] + up, base[2] + dz * u * l - dx * w]; }; // prettier-ignore
    const col = [
      [0.13, 0.27, 0.07],
      [0.19, 0.33, 0.09],
      [0.1, 0.22, 0.06],
    ][i % 3];
    const W = [0.05, 0.3, 0.34, 0.24, 0.02].map((v) => (v * S) / 4);
    for (let q = 0; q < 4; q++) for (const e of [-1, 1]) mb.quad(p(q / 4, 0), p((q + 1) / 4, 0), p((q + 1) / 4, W[q + 1] * e), p(q / 4, W[q] * e), col.map((v) => v * (e > 0 ? 1.1 : 0.85)), null, UP); // prettier-ignore
  }
}
