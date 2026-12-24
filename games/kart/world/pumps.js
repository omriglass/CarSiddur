// The filling stations one can drive through (race/pumps.js has the lanes and islands): a green strip with a hedge, a canopy with lights over both lanes, pumps between them, the shop behind,
// and the words on the asphalt in the colours of the cans: green = petrol, yellow = diesel.
import { block, face, level } from "./land.js";
import { BAY, island, ISLANDS, LANE, spot, WIDE } from "../race/pumps.js";
const UP = [0, 1, 0];
const WHITE = [1, 1, 0.98];
const DARK = [0.13, 0.15, 0.17];
const STEEL = [0.66, 0.69, 0.71];
const KERB = [0.86, 0.85, 0.8];
const PETROL = { bg: "#12913f", fg: "#fff", weight: 900 };
const DIESEL = { bg: "#f0a91c", fg: "#15181c", weight: 900 };
/** ink = the letters on white, main = the end of the band, sweep = the stripe between. */
const LOOKS = {
  alon: { ink: "#009a55", main: [0, 0.5, 0.27], sweep: [1, 0.78, 0.02], shop: "אלונית", awning: "#0a5a57" },
  delek: { ink: "#1d4fa0", main: [0.08, 0.25, 0.6], sweep: [0.92, 0.2, 0.14], shop: "מנטה", awning: "#1f7a4c" },
  plain: { ink: "#c4161c", main: [0.74, 0.08, 0.1], sweep: [0.95, 0.72, 0.1], shop: "חנות נוחות", awning: "#7a1418" },
};
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) * 0.9);

export function buildPumps(c) {
  for (const q of c.T.pumps) station(c, q);
}

function station(c, q) {
  const { T, R, home, shade, boards, rnd, mark } = c;
  const L = LOOKS[q.look] || LOOKS.plain;
  const mid = spot(T, q, 0, WIDE / 2);
  const m = home(mid.x, mid.z);
  const p0 = T.at(q.s);
  const [fx, fz] = [p0.tx, p0.tz]; // the way the race goes
  const [sx, sz] = [p0.rx * q.side, p0.rz * q.side]; // away from the road
  const edge = spot(T, q, 0, 0);
  /** A place in the straight frame of the station, for whatever is one stiff thing. */
  const Q = (u, o, y) => [edge.x + fx * u + sx * o, y, edge.z + fz * u + sz * o];
  const at = [mid.x, mid.z];
  const fwd = [fx, 0, fz];
  const out = [sx, 0, sz];
  const neg = (v) => v.map((w) => -w);
  const th = Math.atan2(fx, fz);
  /** A board; from = -1: read by whoever comes. The left of the reader is the left of the road for them. */
  const left = (o0, o1) => (q.side > 0 ? [o0, o1] : [o1, o0]);

  /** How much higher the ground is at b than at a. */
  const rise = (a, b) => R.groundAt(...b) - R.groundAt(...a);
  // the islands follow the road and the ground
  for (const k of ISLANDS(q)) {
    const line = island(T, q, k.o0, k.o1, k.long).map(([u, o]) => {
      const { x, z } = spot(T, q, u, o);
      return [x, z];
    });
    const half = (line.length + 1) / 2;
    const high = k.kind === "green" ? 0.2 : 0.22;
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n = [((b[1] - a[1]) / l) * -1, 0, (b[0] - a[0]) / l];
      const c0 = spot(T, q, 0, (k.o0 + k.o1) / 2);
      if ((a[0] - c0.x) * n[0] + (a[1] - c0.z) * n[2] < 0) for (let j = 0; j < 3; j++) n[j] = -n[j];
      const col = k.kind === "green" ? KERB : i % 2 ? [0.95, 0.75, 0.05] : DARK;
      const mm = home(...a);
      level(mm.built, ...a, (mb) => face(mb, [a[0], -0.1, a[1]], [b[0], rise(a, b) - 0.1, b[1]], [b[0], high + rise(a, b), b[1]], [a[0], high, a[1]], n, "plain", col)); // prettier-ignore
    }
    for (let i = 0; i + 1 < half; i++) {
      const [a, b, d, e] = [line[i], line[i + 1], line[line.length - 2 - i] || line[half - 1], line[(line.length - 1 - i) % line.length]]; // prettier-ignore
      const mm = home(...a);
      level(mm.built, ...a, (mb) => face(mb, [a[0], high, a[1]], [b[0], high + rise(a, b), b[1]], [d[0], high + rise(a, d), d[1]], [e[0], high + rise(a, e), e[1]], UP, k.kind === "green" ? "plain" : "concrete", k.kind === "green" ? [0.2, 0.33, 0.1] : KERB)); // prettier-ignore
    }
    if (k.kind !== "green") continue;
    // a clipped hedge, with a gap now and then and flowers in it
    for (let u = -k.long + 2, i = 0; u <= k.long - 2; u += 2.6, i++) {
      const { x, z } = spot(T, q, u, (k.o0 + k.o1) / 2 + 0.4);
      const mm = home(x, z);
      const g = 0.85 + rnd(u, 3) * 0.35;
      const col = i % 5 === 4 ? [0.75, 0.2, 0.42] : [0.13 * g, 0.33 * g, 0.1 * g];
      level(mm.built, x, z, (mb) => block(mb, x, 0.2, z, 0.62, i % 5 === 4 ? 0.45 : 0.85 + rnd(u, 5) * 0.12, 1.22, T.at(q.s + u).th, "plain", col)); // prettier-ignore
    }
  }

  // asphalt from the edge of the road to the walk before the shop
  const rim = [];
  const reach = q.long + q.taper;
  for (let u = -reach; u <= reach; u += 4) rim.push(spot(T, q, u, 0.1));
  for (let u = reach; u >= -reach; u -= 4) rim.push(spot(T, q, u, Math.max(0.4, T.at(q.s + u).ex[q.side > 0 ? 1 : 0] + 0.9))); // prettier-ignore
  c.pave(rim.map((p) => [p.x, p.z]), 0.05); // prettier-ignore
  // the canopy
  const [w, o0, o1, y] = [13, BAY.green - 2.6, WIDE + 0.9, 7.3]; // so high that the camera passes below it and its boards
  level(m.built, ...at, (mb) => {
    const flat = (u0, u1, a, b, h, n, skin, col) => face(mb, Q(u0, a, h), Q(u1, a, h), Q(u1, b, h), Q(u0, b, h), n, skin, col); // prettier-ignore
    for (let u = -w; u < w; u += 6.5) {
      flat(u, u + 6.5, o0, o1, y, [0, -1, 0], "blank", WHITE);
      for (const o of [LANE.petrol, LANE.diesel]) flat(u + 2, u + 4.5, o - 0.6, o + 0.6, y - 0.03, [0, -1, 0], "plain", [2.4, 2.3, 2]); // prettier-ignore
    }
    flat(-w, w, o0, o1, y + 1.35, UP, "plain", [0.78, 0.79, 0.8]);
    const pump = BAY.green + BAY.lane + BAY.pumps / 2;
    const box = (u, o, h0, a, h, b, skin, col) => block(mb, ...Q(u, o, h0), b, h, a, th, skin, col);
    for (const u of [-10.4, 10.4]) box(u, pump, 0, 0.3, y, 0.3, "plain", WHITE);
    for (const u of [-9, 0, 9]) box(u, BAY.green - 1.6, 0, 0.2, y, 0.2, "plain", WHITE);
    // pumps: two faces each, the hoses in the colours of the fuel
    for (const u of [-7.2, -2.4, 2.4, 7.2]) {
      box(u, pump, 0.22, 0.62, 1.2, 0.36, "plain", WHITE);
      box(u, pump, 1.42, 0.66, 0.68, 0.4, "plain", L.main);
      for (const [e, col] of [[-1, [0.05, 0.6, 0.22]], [1, [0.95, 0.65, 0.06]]]) { // prettier-ignore
        const o = pump + e * 0.38;
        const n = e > 0 ? out : neg(out);
        face(mb, Q(u - 0.4, o, 1.0), Q(u + 0.4, o, 1.0), Q(u + 0.4, o, 1.36), Q(u - 0.4, o, 1.36), n, "plain", DARK);
        for (const h of [-0.25, 0.12]) box(u + h, pump + e * 0.42, 0.5, 0.05, 0.62, 0.05, "plain", col);
      }
    }
    // the shop
    const [s0, s1, deep, tall] = [WIDE + 2.4, WIDE + 11, 13.5, 4.3];
    const cut = (s0 + s1) / 2;
    box(0, cut, -1.4, deep, tall + 1.4, (s1 - s0) / 2, "blank", [0.8, 0.81, 0.82]);
    box(0, cut, tall, deep + 0.2, 0.18, (s1 - s0) / 2 + 0.2, "plain", [0.5, 0.52, 0.55]);
    box(5, cut, tall, 1.5, 1.2, 1, "tin", STEEL);
    box(0, WIDE + 1.6, -1, deep + 1, 1.16, 0.9, "concrete", KERB);
    for (let k = -3; k < 3; k++) face(mb, Q(k * 4.2, s0 - 0.06, 0.15), Q(k * 4.2 + 4.1, s0 - 0.06, 0.15), Q(k * 4.2 + 4.1, s0 - 0.06, 3), Q(k * 4.2, s0 - 0.06, 3), neg(out), "shop" + "ABC"[(k + 3) % 3], [1.25, 1.2, 1.1]); // prettier-ignore
    const awn = rgb(L.awning);
    face(mb, Q(-12.6, s0 - 1.5, 3), Q(12.6, s0 - 1.5, 3), Q(12.6, s0, 3.9), Q(-12.6, s0, 3.9), [-sx, 1, -sz], "plain", awn); // prettier-ignore
    face(mb, Q(-12.6, s0 - 1.5, 2.2), Q(12.6, s0 - 1.5, 2.2), Q(12.6, s0 - 1.5, 3.02), Q(-12.6, s0 - 1.5, 3.02), neg(out), "plain", awn); // prettier-ignore
    // two posts that carry the boards over the lanes
    for (const o of [BAY.green - 0.6, pump]) box(-w + 0.3, o, y - 1.4, 0.1, 1.5, 0.1, "plain", STEEL);
  });
  // its band: white with the name, a sweep, the colour of the company to the end. X(t, y): t 0 … 1 from the left of the reader
  const band = (X, n, name) => {
    const [h0, h1] = [y - 0.06, y + 1.42];
    level(m.built, ...at, (mb) => {
      face(mb, X(0, h0), X(0.62, h0), X(0.56, h1), X(0, h1), n, "plain", WHITE);
      face(mb, X(0.62, h0), X(0.72, h0), X(0.8, h1), X(0.56, h1), n, "plain", L.sweep);
      face(mb, X(0.72, h0), X(1, h0), X(1, h1), X(0.8, h1), n, "plain", L.main);
    });
    const O = (t, h) => X(t, h).map((v, i) => v + n[i] * 0.06);
    level(m.board, ...at, (mb) => boards.panel(mb, O(0.04, h0 + 0.07), O(0.52, h0 + 0.07), O(0.52, h1 - 0.07), O(0.04, h1 - 0.07), n, name, { bg: "#ffffff", fg: L.ink, weight: 900 })); // prettier-ignore
  };
  const [a, b] = left(o0, o1);
  band((t, h) => Q(-w, a + (b - a) * t, h), neg(fwd), q.name);
  band((t, h) => Q(w, b + (a - b) * t, h), fwd, q.name);
  const e = q.side > 0 ? 1 : -1; // read from the road: the left end is the one ahead on the right side of it
  band((t, h) => Q(w * e - 2 * w * e * t, o0, h), neg(out), q.name);
  band((t, h) => Q(-w * e + 2 * w * e * t, o1, h), out, q.name);
  level(m.board, ...at, (mb) => {
    const over = (o, text, style) => {
      const [l, r] = left(o - 2.5, o + 2.5);
      boards.panel(mb, Q(-w - 0.12, l, y - 1.3), Q(-w - 0.12, r, y - 1.3), Q(-w - 0.12, r, y - 0.12), Q(-w - 0.12, l, y - 0.12), neg(fwd), text, style); // prettier-ignore
    };
    over(LANE.petrol, "בנזין", PETROL);
    over(LANE.diesel, "סולר", DIESEL);
    const s = WIDE + 0.86;
    boards.panel(mb, Q(3.4 * e, s, 2.24), Q(-3.4 * e, s, 2.24), Q(-3.4 * e, s, 2.98), Q(3.4 * e, s, 2.98), neg(out), L.shop, { bg: L.awning, fg: "#fff", weight: 900 }); // prettier-ignore
  });
  // on the asphalt before the lanes, long, because it is read from low down
  for (const [o, text, style] of [
    [LANE.petrol, "בנזין", PETROL],
    [LANE.diesel, "סולר", DIESEL],
  ])
    for (const u of [-q.long + 3]) {
      const [l, r] = left(o - 2.1, o + 2.1);
      const mid0 = spot(T, q, u, o);
      const S = (d, k) => {
        const g = spot(T, q, u + d, k);
        return [g.x, 0.1 + rise([mid0.x, mid0.z], [g.x, g.z]), g.z];
      };
      level(home(mid0.x, mid0.z).board, mid0.x, mid0.z, (mb) => boards.panel(mb, S(0, l), S(0, r), S(7, r), S(7, l), UP, text, style)); // prettier-ignore
    }
  // the tall board with the prices, where one still has time to think
  const far = spot(T, q, -q.long - q.taper - 6, 4);
  const G = (o, y, d = 0) => [far.x + sx * o + fx * d, y, far.z + sz * o + fz * d];
  const mm = home(far.x, far.z);
  level(mm.built, far.x, far.z, (mb) => {
    block(mb, ...G(0, 0), 1.9, 9.6, 0.35, th, "plain", L.main);
    block(mb, ...G(0, 0), 2.3, 0.4, 0.8, th, "concrete", KERB);
  });
  level(mm.board, far.x, far.z, (mb) => {
    const [l, r] = left(-1.75, 1.75);
    const on = (h0, h1, text, style) => boards.panel(mb, G(l, h0, -0.4), G(r, h0, -0.4), G(r, h1, -0.4), G(l, h1, -0.4), neg(fwd), text, style); // prettier-ignore
    on(7.4, 9.4, q.name, { bg: "#ffffff", fg: L.ink, weight: 900 });
    on(5.6, 7.2, "בנזין 7.42", PETROL);
    on(3.8, 5.4, "סולר 7.98", DIESEL);
    on(1.9, 3.6, q.side > 0 ? "למלא ⬈" : "⬉ למלא", { bg: "#0b2b1c", fg: "#fff", weight: 900 });
  });
  T.solids.circle(far.x, far.z, 1.6);
  shade(mm.dark, far.x, far.z, 9, 3, 1);
  shade(m.dark, ...at, 9, 26, 9);
  for (let u = -q.long - q.taper; u <= q.long + q.taper; u += 4) for (let o = -1; o <= WIDE + (Math.abs(u) < 20 ? 14 : 3); o += 3) { const g = spot(T, q, u, o); mark(g.x, g.z, 3); } // prettier-ignore
}
