// node games/kart/race/pumps.test.mjs: the filling stations beside the road
import assert from "node:assert/strict";
import { buildTrack, roadOf } from "./track.js";
import { newRace, stepRace } from "./race.js";
import { RULES } from "./rules.js";
import { LANE } from "./pumps.js";

for (const id of ["loop", "metzer", "six"]) {
  const T = buildTrack(roadOf((await import(`../maps/${id}.js`)).default));
  assert.equal(T.pumps.length, 1, id);
  const q = T.pumps[0];
  const drive = (lane, car, fuel) => {
    const R = newRace(T, { seed: 3, grid: [car], slot: 0, people: [0], bots: 0 });
    const c = R.cars[0];
    for (let i = 0; i < 300; i++) stepRace(R, { steer: 0 }); // the lights
    const d = q.side * (T.def.half + LANE[lane]);
    const o = T.on(q.s - q.long, d);
    Object.assign(c, { x: o.x, z: o.z, th: o.th, mv: o.th, s: o.s, d, i: T.locate(o.x, o.z).i, v: 15, fuel, mud: 0 });
    const heard = [];
    for (let i = 0; i < 60 * 3 && c.s < q.s + q.long; i++) heard.push(...stepRace(R, { steer: 0 }).map((e) => e.e));
    return { c, heard, n: heard.filter((e) => e === "filled").length };
  };
  const kind = (f) => newRace(T, { grid: [0, 1, 2, 3, 4, 5, 6, 7] }).cars.findIndex((c) => c.spec.fuel === f);
  for (const f of ["petrol", "diesel"]) {
    const other = f === "petrol" ? "diesel" : "petrol";
    const own = drive(f, kind(f), 0);
    assert.equal(own.c.fuel, RULES.tank, `${id}: ${f} fills the tank`);
    assert.equal(own.n, 1, "once for each visit");
    const wrong = drive(other, kind(f), 2);
    assert.equal(wrong.c.fuel, 1, `${id}: the wrong lane costs a portion`);
    assert(wrong.heard.includes("wrong"));
  }
  // on the road beside it nothing happens
  const past = newRace(T, { seed: 3, grid: [0], slot: 0, people: [0], bots: 0 });
  const o = T.on(q.s, 0);
  Object.assign(past.cars[0], { x: o.x, z: o.z, s: o.s, d: 0, fuel: 0 });
  assert(!stepRace(past, {}).some((e) => e.e === "filled"));
}
console.log("ok");
