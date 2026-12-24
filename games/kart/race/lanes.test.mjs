// node games/kart/race/lanes.test.mjs: the short cut through the regional council of Menashe, over real lanes
import assert from "node:assert/strict";
import { buildTrack, roadOf } from "./track.js";
import { newRace, stepRace } from "./race.js";

const T = buildTrack(roadOf((await import("../maps/shmuel.js")).default));
const C = T.cuts.find((c) => c.name && !c.avenue);
assert(C.len < 0.65 * (C.to - C.from), "it is a short cut");
assert.equal(T.humps.length, C.humps.length);

/** One car alone, set down m metres into the lane. */
const alone = (s, v) => {
  const R = newRace(T, { seed: 3, grid: [0], slot: 0, people: [0], bots: 0 });
  for (let i = 0; i < 300; i++) stepRace(R, {}); // the lights
  const o = T.on(s);
  Object.assign(R.cars[0], { x: o.x, z: o.z, th: o.th, mv: o.th, s: o.s, d: 0, i: T.idx(o.s), v, fuel: 1, lane: undefined }); // prettier-ignore
  return R;
};
const over = (jump) => {
  const h = T.humps[0];
  const R = alone(h.s - 8, 26);
  const heard = [];
  for (let i = 0; i < 40; i++) {
    const near = h.s - R.cars[0].s;
    heard.push(...stepRace(R, { drift: jump && near < 5 && near > 0 }).map((e) => e.e));
  }
  return { v: R.cars[0].v, heard };
};
const rolled = over(false);
const jumped = over(true);
assert(rolled.heard.includes("hump") && !rolled.heard.includes("hurdle"), "a speed bump is felt");
assert(jumped.heard.includes("hurdle") && !jumped.heard.includes("hump"), "unless one jumps over it");
assert(jumped.v > rolled.v + 5);

// from the race road into the lane at the beginning, and from the lane back on to the road at the end, over the other half of road 65
const through = (s, steps, aim) => {
  const R = alone(s, 16);
  const c = R.cars[0];
  for (let i = 0; i < steps; i++) {
    const p = aim(c);
    const err = Math.atan2(p.x - c.x, p.z - c.z) - c.mv;
    stepRace(R, { steer: Math.max(-1, Math.min(1, -3 * Math.atan2(Math.sin(err), Math.cos(err)))) });
  }
  return c;
};
const ahead = (s) => (s < C.s0 + C.len - 1 ? T.at(s) : T.at(C.to + s - C.s0 - C.len));
const into = through(C.from - 5, 200, (c) => T.at(T.via(c.s, 9, C.k)));
assert(into.s > C.s0 + 20 && into.s < C.s0 + 120, "one turns off into it");
const out = through(C.s0 + C.len - 70, 330, (c) => (c.s > T.len ? ahead(c.s + 9) : T.at(c.s + 9)));
assert(out.s > C.to && out.s < C.to + 200, "and comes back on to the road");
assert(Math.abs(out.d) < T.def.half + 1);
// progress never jumps in there
let was = -1;
for (let s = C.s0; s < C.s0 + C.len; s += 5) {
  assert(T.flat(s) >= was);
  was = T.flat(s);
}
console.log("ok");

// the stairs of Hadar: whoever jumps at the top edge gets a push, whoever rolls down is shaken
{
  const H = buildTrack(roadOf((await import("../maps/hadar.js")).default));
  const L = H.cuts.find((c) => c.flights);
  assert.equal(H.humps.length, L.flights.length);
  const down = (jump) => {
    const R = newRace(H, { seed: 3, grid: [0], slot: 0, people: [0], bots: 0 });
    for (let i = 0; i < 300; i++) stepRace(R, {});
    const o = H.on(H.humps[0].s - 8);
    Object.assign(R.cars[0], { x: o.x, z: o.z, th: o.th, mv: o.th, s: o.s, d: 0, i: H.idx(o.s), v: 24, fuel: 1, lane: undefined }); // prettier-ignore
    const heard = [];
    // until just past the edge: nobody steers here, and the lane bends further down
    for (let i = 0; i < 40 && !heard.includes("stairs") && !heard.includes("hurdle"); i++) {
      const near = H.humps[0].s - R.cars[0].s;
      heard.push(...stepRace(R, { drift: jump && near < 5 && near > 0 }).map((e) => e.e));
    }
    return { v: R.cars[0].v, heard };
  };
  const [rolled, flown] = [down(false), down(true)];
  assert(rolled.heard.includes("stairs") && flown.heard.includes("hurdle") && !flown.heard.includes("stairs"));
  assert(flown.v > rolled.v + 5);
  assert(H.ledge(H.humps[0].s) > 0.5 && H.ledge(L.from) === 0 && H.steps(H.humps[0].s + 2));
  assert(L.len < 0.8 * (L.to - L.from));
}
console.log("stairs ok");
