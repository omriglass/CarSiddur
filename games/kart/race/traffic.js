// Ordinary traffic and roadworks on real roads. Everything here follows from the seed and the clock of the race alone, so every phone and the
// TV see the same cars in the same places without a word between them. World rules: drive on the right; + = the right-hand side of the racers.
import { angDiff } from "./track.js";

export const TRAFFIC = {
  pace: 33, // how fast the field is expected, metres a second: traffic sets out to meet it
  gap: [4.6, 8.6], // seconds between two cars coming towards you on one stretch
  before: 3,
  after: 17, // they keep coming this long before the first and after him
  slow: 200, // a slow vehicle ahead of you every so many metres
  works: 0.6,
  long: 44,
  taper: 24, // the share of races with roadworks (never more than one), their length, and the cones before them
  close: 1.05,
  closeTime: 0.5,
  closeTop: 1.2, // passing an oncoming car with less air than this (metres) gives a short push
};
/** What drives there: [length, width, speed coming towards you, speed ahead of you, how often coming, how often ahead]. */
export const KINDS = {
  car: [4.1, 1.7, 15, 11.5, 7, 2],
  van: [4.1, 1.75, 14, 10.5, 2, 2],
  bus: [10.6, 2.35, 12.5, 10, 1.5, 1.5],
  tractor: [8.6, 2.1, 8, 7.5, 0.8, 3],
};
export const LOOKS = [
    ["mazda2", 0xb3261e],
    ["megane", 0x1f4e9c],
    ["focus", 0x1d6b4a],
    ["p2008", 0xd98a17],
    ["arkana", 0x7a1f3d],
    ["mazda2", 0x2a8fa8],
    ["megane", 0x5b3a86],
  ],
  VANS = [0xe0b21c, 0x2d6fb5, 0x3e8a3a];
const rng = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  ease = (u) => {
    const t = clamp(u, 0, 1);
    return t * t * (3 - 2 * t);
  };

/** Stretches without bends, roundabouts or junctions, [from, to] in metres along the track. */
export function straights(T, least = 230) {
  const out = [];
  let from = null;
  const end = (s) => {
    if (from !== null && s - from >= least) out.push([from + 8, s - 8]);
    from = null;
  };
  for (const p of T.pts) {
    const ok =
      Math.abs(p.k) < 0.006 &&
      p.ex[0] < 0.1 &&
      p.ex[1] < 0.1 &&
      p.ex[0] > -0.4 && // nothing else fits into a lane
      p.s > T.start + 40 &&
      p.s < T.goal - 15;
    if (ok) from ??= p.s;
    else end(p.s);
  }
  end(T.goal - 15);
  return out;
}
/** The traffic of one race. rows = where the crates stand, so that roadworks do not bury them. */
export function planTraffic(T, seed, rows = []) {
  const plan = { list: [], works: null, rounds: [] };
  if (!T.def.land || T.def.calm) return plan;
  const fast = T.def.fast || 1;
  const r = rng(seed ^ 0x51ed),
    S = straights(T),
    K = { ...TRAFFIC, pace: TRAFFIC.pace * fast * (T.def.pace || 1), slow: TRAFFIC.slow * (fast > 1 ? 0.45 : 1) },
    half = T.def.half,
    lane = half / 2;
  const some = T.def.traffic || 1,
    land = T.def.land,
    look = (L, s) => +(L?.[Math.round((s / T.len) * (L.length - 1))] || 0); // some = how much traffic this track has (1 = the usual)
  const draw = (col, city) => {
    const e = Object.entries(KINDS).filter(([n]) => !(city && n === "tractor")); // no farm work in town
    let x = r() * e.reduce((a, [, k]) => a + k[col], 0);
    for (const [n, k] of e) if ((x -= k[col]) < 0) return n;
    return "car";
  };
  const add = (dir, kind, a, b, t0, v, off) =>
    plan.list.push({
      id: plan.list.length,
      dir,
      kind,
      a,
      b,
      t0,
      v,
      len: KINDS[kind][0],
      wide: KINDS[kind][1],
      lane: dir * lane,
      off: dir * off,
      look: Math.floor(r() * 1e6),
    });
  if (r() < K.works && fast === 1) {
    // not near the start, and not where crates are
    const L = S.filter(([a, b]) => b - a > 300 && a > T.start + 400),
      q = L[Math.floor(r() * L.length)],
      side = r() < 0.5 ? -1 : 1;
    if (q)
      for (let n = 0; n < 12 && !plan.works; n++) {
        const a = q[0] + 70 + r() * (q[1] - q[0] - 150 - K.long);
        if (rows.every((s) => s < a - K.taper - 8 || s > a + K.long + 8))
          plan.works = { a, b: a + K.long, taper: a - K.taper, side, edge: 0.35 * side };
      }
  }
  for (const [a, b] of S) {
    const L = b - a,
      w = plan.works,
      busy = w && w.a > a && w.b < b,
      t = (s) => (s - T.start) / K.pace,
      mid = (a + b) / 2,
      city = look(land?.town, mid),
      split = look(land?.gap, mid) > 0,
      side = fast > 1 ? half - 0.6 : city ? half + 1.25 : half + 2.7;
    if (busy) continue; // one lane is enough to think about. split = the other direction has a roadway of its own
    if (!split)
      for (
        let at = t(a) - K.before - (L * 0.5) / 15;
        at < t(b) + K.after;
        at += (K.gap[0] + r() * (K.gap[1] - K.gap[0])) / some
      ) {
        const kind = draw(4, city),
          from = b - r() * L * 0.3,
          to = a + r() * L * 0.3;
        if (at > 0.5) add(-1, kind, from, to, at, KINDS[kind][2], side);
      }
    for (let s = a + 30 + r() * 60; s < b - 110; s += (K.slow * (0.75 + r() * 0.5)) / some) {
      const kind = draw(5, city || fast > 1),
        v = KINDS[kind][3] * (fast > 1 ? 2.3 : 1);
      for (let lap = 0; lap < T.laps; lap++) {
        const at = Math.max(0.5, t(s) + (lap * T.len) / K.pace - 5 + r() * 3);
        add(1, kind, s, Math.min(b, s + (130 + r() * 90) * fast), at, v, side);
        // three lanes: any of them
        if (T.def.lanes === 3) plan.list.at(-1).lane = [-1, 0, 1, 1][Math.floor(r() * 4)] * ((half - 2) * 0.667);
      }
    }
  }
  T.cuts.forEach((C) => {
    if (!C.avenue) return;
    const t = (s) => (T.flat(s) - T.start) / K.pace;
    const n = Math.max(1, Math.round(C.len / 520));
    for (let k = 0; k < n; k++) {
      const [a, b] = [C.s0 + (C.len * k) / n + 26, C.s0 + (C.len * (k + 1)) / n - 26];
      const city = T.at((a + b) / 2).town;
      const side = C.half + (city ? 1.1 : 2.7);
      if (C.fork) {
        // a road of its own: they go the same way as the race, some in the left lane
        for (let s = a + 20 + r() * 60; s < b - 90; s += (K.slow * (0.75 + r() * 0.5)) / some) {
          const kind = draw(5, true);
          const v = KINDS[kind][3];
          add(1, kind, s, Math.min(b, s + 130 + r() * 90), Math.max(0.5, t(s) - 5 + r() * 3), v, side);
        }
        continue;
      }
      // the other half of a divided road: here they all come towards you, in both lanes
      const until = t(b) + ((T.laps - 1) * T.len) / K.pace + K.after;
      for (let at = t(a) - K.before - (b - a) / 15 / fast; at < until; at += (2.6 + r() * 2.6) / some) {
        const kind = draw(4, city || fast > 1);
        const [from, to] = [b - r() * (b - a) * 0.25, a + r() * (b - a) * 0.25];
        if (at <= 0.5) continue;
        add(-1, kind, from, to, at, KINDS[kind][2] * (fast > 1 ? 2 : 1), fast > 1 ? C.half - 0.6 : side);
        plan.list.at(-1).lane = (r() < 0.55 ? -0.52 : 0.52) * C.half;
      }
    }
  });
  return plan;
}
/** On some roundabouts somebody just keeps going round, the way the law wants it: harmless for those who do the same. */
export function planRounds(T, seed) {
  const r = rng(seed ^ 0x2f1b);
  // but not where the race leaves to the left and the other way is no shorter: whoever takes it there has nothing to gain, and would only meet him head on
  const idle = (g) => g.sweep < 2.6 && angDiff(T.on(g.b + 8).th, T.on(Math.max(0, g.a - 12)).th) > 0.5;
  return T.rings
    .map((g, id) => ({ id, g, r: g.r0 + 2.7, v: 7.5, phase: r() * 6.283, look: Math.floor(r() * 1e6), on: r() < 0.6 }))
    .filter((v) => v.on && !idle(v.g));
}
/** Where it is at time t; way = the race road goes round the same way. */
export function roundAt(v, t) {
  const { g } = v;
  const a = v.phase + (g.turn * v.v * t) / v.r;
  const x = g.x + Math.cos(a) * v.r;
  const z = g.z + Math.sin(a) * v.r;
  return { x, z, th: Math.atan2(-Math.sin(a) * g.turn, Math.cos(a) * g.turn), v: v.v };
}
/** Where a vehicle is at time t: it waits beside the road, pulls out, drives, and pulls over again to let the race pass. */
export function vehicleAt(v, t) {
  const pull = 4,
    L = Math.abs(v.b - v.a),
    q = Math.max(0, t - v.t0),
    up = v.v / pull,
    rise = (v.v * up) / 2,
    cruise = Math.max(0, (L - 2 * rise) / v.v); // speeding up and slowing down as softly as each other
  let m, speed;
  if (q < up) {
    m = (pull * q * q) / 2;
    speed = pull * q;
  } else if (q < up + cruise) {
    m = rise + (q - up) * v.v;
    speed = v.v;
  } else {
    const z = Math.min(up, q - up - cruise);
    m = rise + cruise * v.v + v.v * z - (pull * z * z) / 2;
    speed = v.v - pull * z;
  }
  const near = Math.min(m, 2 * rise + cruise * v.v - m),
    D = 26,
    out = ease(near / D),
    u = clamp(near / D, 0, 1),
    slope = ((v.lane - v.off) * 6 * u * (1 - u)) / D,
    first = m < L / 2; // slope = metres sideways for each metre driven
  return {
    s: v.a + v.dir * m,
    d: v.off + (v.lane - v.off) * out,
    v: Math.max(0, speed),
    turn: Math.atan(slope) * (first ? 1 : -1) * v.dir,
    lamp: near < D && q > 0 && speed > 0.1 ? (first ? -1 : 1) : 0,
    gone: q > 2 * up + cruise,
  };
}
/** The vehicle in the world: place, heading, and how far it has rolled. */
export function placeVehicle(T, v, t) {
  const o = vehicleAt(v, t),
    q = T.on(o.s, o.d);
  return { ...o, x: q.x, z: q.z, th: q.th + (v.dir < 0 ? Math.PI : 0) - o.turn, vel: o.v * v.dir };
}
/** Half the length of two things along the road, and half their width across it. */
export const touching = (c, v, o, pad = 0) =>
  Math.abs(o.s - c.s) < v.len / 2 + c.spec.size[0] / 2 - 0.25 &&
  Math.abs(o.d - c.d) < v.wide / 2 + c.spec.size[1] / 2 - 0.12 + pad;
/** Is this spot behind the barriers? */
export const closed = (w, s, d, pad = 0) => !!w && s > w.a - pad && s < w.b + pad && (d - w.edge) * w.side > -pad;
