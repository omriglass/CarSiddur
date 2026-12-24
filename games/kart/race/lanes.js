// Short cuts over real lanes (def.cuts with a name): narrow streets through a yard or a school. They are shorter than the road, but nobody gets as fast there, there is no fuel and no crate, the
// corners want a slide, and speed bumps take the speed of whoever does not jump over them.
import { hopY } from "./sim.js";

// A lane may also go down stairs (C.flights): whoever jumps at the top edge flies over the flight and gets a push out of it, whoever rolls down is shaken.
export const LANE = {
  calm: 0.83, // the highest speed there, as a part of that on the road
  keep: 0.5, // of its speed a car keeps on a speed bump
  over: 0.22, // so many metres high it is over it
  stairs: 0.74, // the same on a flight of stairs
  leap: 0.8, // seconds of push for a flight that was jumped over
  hop: 0.19, // a computer driver jumps so many seconds before one
};

/** Every speed bump of a track: { id, s, C }. */
export function findHumps(T) {
  T.humps = T.cuts
    .flatMap((C) => [
      ...(C.humps || []).map((u) => ({ s: C.s0 + u, C })),
      ...(C.flights || []).map(([a]) => ({ s: C.s0 + a, C, stairs: true })),
    ])
    .map((h, id) => ({ ...h, id }));
  // how high the paving of the stairs lies over the ground (only to be seen: the race itself is flat)
  const high = T.cuts.filter((C) => C.ledge);
  T.ledge = (s) => {
    const C = s > T.len && high.find((o) => s > o.s0 && s < o.s0 + o.len);
    if (!C) return 0;
    const u = s - C.s0;
    const k = C.ledge.findIndex((q) => q[0] > u);
    if (k < 1) return 0;
    const [[a, h0], [b, h1]] = [C.ledge[k - 1], C.ledge[k]];
    return h0 + ((h1 - h0) * (u - a)) / (b - a);
  };
  /** Is this place on a flight of stairs? */
  T.steps = (s) => s > T.len && T.cuts.some((C) => C.flights?.some(([a, b]) => s > C.s0 + a && s < C.s0 + b));
  for (const C of T.cuts) if (C.name && !C.avenue) for (const p of C.pts) p.calm = C.calm || LANE.calm;
}

export function stepLanes(R) {
  const { T, act } = R;
  if (!T.humps?.length) return;
  R.cars.forEach((c, i) => {
    const was = c.lane;
    c.lane = c.s;
    if (!act.own(i) || c.done || was === undefined || c.s < T.len || Math.abs(c.s - was) > 4) return;
    const h = T.humps.find((o) => was < o.s !== c.s < o.s);
    if (!h) return;
    if (hopY(c, R.F) > LANE.over || (c.alt || 0) > LANE.over) {
      if (h.stairs) {
        c.boost = Math.max(c.boost, LANE.leap);
        c.bk = Math.max(c.bk, R.F.boostTop);
      }
      return void act.say("hurdle", i);
    }
    if (c.v < 11) return;
    c.v *= h.stairs ? LANE.stairs : LANE.keep;
    c.boost = Math.min(c.boost, 0.2);
    act.say(h.stairs ? "stairs" : "hump", i);
  });
}

/** Should a computer driver jump now? Decided once for each bump. */
export function overHump(R, i, skill) {
  const c = R.cars[i];
  const h = c.s > R.T.len && R.T.humps?.find((o) => o.s > c.s && o.s - c.s < c.v * LANE.hop);
  if (!h) return false;
  if (c.mem.hump !== h.id) {
    c.mem.hump = h.id;
    c.mem.overHump = R.r() < 0.25 + skill * 0.55;
  }
  return c.mem.overHump;
}
