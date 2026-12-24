// Filling stations beside the road: the paving grows wider on one side, and there two lanes run between islands, petrol next to the road and diesel behind the pumps. Whoever drives past
// the pumps in the lane of the own fuel has a full tank; in the other lane it is the wrong fuel, as with the cans. No car has to stop, and nobody has to go in.
// def.land.pumps = [{ at: [x, z] the road beside its middle, side: 1 right / -1 left, long, taper, look, name }]. u = metres along the road from its middle, o = metres from the edge of the road.
import { RULES } from "./rules.js";

export const BAY = {
  green: 4.6, // the strip with a hedge between road and lanes
  lane: 5.6,
  pumps: 2.6, // the island with the pumps
  long: 30, // half the length of the strip
  taper: 46, // metres in which the paving grows wide
  pour: 11, // half the length along which fuel flows
  nose: 9, // the islands come to a point, so that they part the cars and stop nobody
};
export const WIDE = BAY.green + 2 * BAY.lane + BAY.pumps;
/** Middle of the lanes, in metres from the edge of the road. */
export const LANE = {
  petrol: BAY.green + BAY.lane / 2,
  diesel: BAY.green + BAY.lane * 1.5 + BAY.pumps,
};
const soft = (u) => u * u * (3 - 2 * u);
/** How wide the station is at u, 0 … 1. */
const share = (q, u) => {
  const a = Math.abs(u) - q.long;
  return a <= 0 ? 1 : a >= q.taper ? 0 : soft(1 - a / q.taper);
};
export const along = (T, q, s) => {
  const u = s - q.s;
  return T.open ? u : u - Math.round(u / T.len) * T.len;
};

/** Before anything else is known about a track: where its stations are, and the wider paving. */
export function findPumps(T) {
  T.pumps = (T.def.land?.pumps || []).map((k, id) => {
    const p = T.pts.reduce((a, b) => (Math.hypot(b.x - k.at[0], b.z - k.at[1]) < Math.hypot(a.x - k.at[0], a.z - k.at[1]) ? b : a)); // prettier-ignore
    return { long: BAY.long, taper: BAY.taper, ...k, id, s: p.s };
  });
  widen(T, (p, k, w) => {
    p.ex[k] = Math.max(p.ex[k], w);
    p.wall[k] = Math.max(p.wall[k], T.def.half + p.ex[k] + 1);
    p.bay = true;
  });
}
function widen(T, f) {
  for (const q of T.pumps)
    for (const p of T.pts) {
      const w = share(q, along(T, q, p.s)) * WIDE;
      if (w > 0) f(p, q.side > 0 ? 1 : 0, w);
    }
}
/** A place in a station. */
export const spot = (T, q, u, o) => T.on(q.s + u, q.side * (T.def.half + o));

/** The outline of an island between o0 and o1: a long lens with two points. */
export function island(T, q, o0, o1, long) {
  const mid = (o0 + o1) / 2;
  const up = [];
  const down = [];
  const n = Math.ceil((2 * (long + BAY.nose)) / 3);
  for (let i = 0; i <= n; i++) {
    const u = -long - BAY.nose + (2 * (long + BAY.nose) * i) / n;
    const w = ((o1 - o0) / 2) * Math.sqrt(Math.min(1, (long + BAY.nose - Math.abs(u)) / BAY.nose));
    up.push([u, mid - w]);
    down.push([u, mid + w]);
  }
  return [...up, ...down.reverse().slice(1)];
}
export const ISLANDS = (q) => [
  { kind: "green", o0: 0.7, o1: BAY.green, long: q.long - BAY.nose },
  { kind: "pumps", o0: BAY.green + BAY.lane, o1: BAY.green + BAY.lane + BAY.pumps, long: BAY.pour },
];

/** When everything else stands: the islands are solid, and behind the lanes there is a wall one does not see. */
export function wallPumps(T) {
  for (const q of T.pumps)
    for (const k of ISLANDS(q)) {
      const L = island(T, q, k.o0 + 0.25, k.o1 - 0.25, k.long).map(([u, o]) => spot(T, q, u, o));
      L.forEach((a, i) => i && T.solids.line(L[i - 1].x, L[i - 1].z, a.x, a.z));
    }
  widen(T, (p, k) => {
    p.lim = p.lim.map((v, i) => (i === k ? T.def.half + p.ex[k] + 0.7 : v));
    if (p.wide) p.wide[k] = p.lim[k];
  });
}

/** Is this car in the lane of a station? { q, fuel, u }, or null. */
export function laneOf(T, c) {
  if (!T.pumps.length || c.s >= T.len) return null;
  for (const q of T.pumps) {
    const u = along(T, q, c.s);
    const o = q.side * c.d - T.def.half;
    if (Math.abs(u) > q.long || o < BAY.green - 0.5) continue;
    return { q, u, fuel: o < BAY.green + BAY.lane + BAY.pumps / 2 ? "petrol" : "diesel" };
  }
  return null;
}

/** Fuel flows while a car passes the pumps, once for each visit. */
export function stepPumps(R) {
  const { T, act } = R;
  if (!T.pumps?.length) return;
  R.cars.forEach((c, i) => {
    const at = c.done ? null : laneOf(T, c);
    if (!at) return void (c.poured = 0);
    if (c.poured || Math.abs(at.u) > BAY.pour || (c.alt || 0) > 1 || !act.own(i)) return;
    c.poured = 1;
    if (at.fuel === c.spec.fuel) {
      c.fuel = RULES.tank;
      return void act.say("filled", i);
    }
    const had = c.fuel >= 1 || c.nitro > 0;
    if (c.nitro > 0) c.nitro = c.boost = 0;
    else c.fuel = Math.max(0, c.fuel - 1);
    if (had) act.say("wrong", i);
  });
}

/** Does a computer driver go in? Decided once for each time it comes to a station: the emptier the tank, the sooner. Gives the place across the road it should aim at, or null. */
export function pumpLane(R, i, skill) {
  const { T, r } = R;
  const c = R.cars[i];
  const m = c.mem;
  if (!T.pumps?.length || c.s >= T.len) return null;
  const q = T.pumps.find((k) => {
    const u = along(T, k, c.s);
    return u > -k.long - k.taper - 60 && u < k.long + 4;
  });
  if (!q) {
    m.pump = null;
    return null;
  }
  const u = along(T, q, c.s);
  m.pump ??= { go: r() < [0.5 + skill * 0.4, 0.2 + skill * 0.3][c.fuel] };
  const inside = laneOf(T, c);
  if (inside) return q.side * (T.def.half + LANE[inside.fuel]); // once in there it stays in its lane
  if (!m.pump.go || u > -q.long || u < -q.long - q.taper) return null;
  return q.side * (T.def.half + LANE[c.spec.fuel]);
}
