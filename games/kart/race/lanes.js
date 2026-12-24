// Short cuts over real lanes (def.cuts with a name): narrow streets through a yard or a school. They are shorter than the road, but nobody gets as fast there, there is no fuel and no crate, the
// corners want a slide, and speed bumps take the speed of whoever does not jump over them.
import { hopY } from "./sim.js";

export const LANE = {
  calm: 0.83, // the highest speed there, as a part of that on the road
  keep: 0.5, // of its speed a car keeps on a speed bump
  over: 0.22, // so many metres high it is over it
  hop: 0.19, // a computer driver jumps so many seconds before one
};

/** Every speed bump of a track: { id, s, C }. */
export function findHumps(T) {
  T.humps = T.cuts.flatMap((C) => (C.humps || []).map((u) => ({ s: C.s0 + u, C }))).map((h, id) => ({ ...h, id }));
  for (const C of T.cuts) if (C.name && !C.avenue) for (const p of C.pts) p.calm = LANE.calm;
}

export function stepLanes(R) {
  const { T, act } = R;
  if (!T.humps?.length) return;
  R.cars.forEach((c, i) => {
    const was = c.lane;
    c.lane = c.s;
    if (!act.own(i) || c.done || was === undefined || c.s < T.len || Math.abs(c.s - was) > 4) return;
    const h = T.humps.find((o) => (was < o.s) !== (c.s < o.s));
    if (!h) return;
    if (hopY(c, R.F) > LANE.over || (c.alt || 0) > LANE.over) return void act.say("hurdle", i);
    if (c.v < 11) return;
    c.v *= LANE.keep;
    c.boost = Math.min(c.boost, 0.2);
    act.say("hump", i);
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
