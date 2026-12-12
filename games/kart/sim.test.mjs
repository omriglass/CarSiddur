// node games/kart/sim.test.mjs — the track is drivable, bots finish, laps can't be cheated, steps are repeatable.
import assert from "node:assert/strict";
import { buildTrack, TRACKS } from "./track.js";
import { CARS, newCar, stepCar, botInput, DT } from "./sim.js";
const run = (T, spec, skill, max = 400) => { const c = newCar(T, spec), m = {}, n = {}; let rug = 0; while (!c.done && c.t < max) { for (const e of stepCar(c, botInput(c, T, skill, m), T)) n[e] = (n[e] || 0) + 1; if (c.rug) rug += DT; } return { c, n, rug }; };
for (const [id, def] of Object.entries(TRACKS)) {
  const T = buildTrack(def), room = def.half + def.verge;
  let minR = Infinity, minGap = Infinity;
  for (const p of T.pts) { minR = Math.min(minR, 1 / Math.abs(p.k)); for (const q of T.pts) { const a = Math.abs(p.s - q.s), along = Math.min(a, T.len - a); if (along > room * 4) minGap = Math.min(minGap, Math.hypot(p.x - q.x, p.z - q.z)); } }
  console.log(id, "length", T.len.toFixed(0), "tightest radius", minR.toFixed(1), "closest stretches", minGap.toFixed(1), "needs", room * 2);
  assert(minR > def.half + 2, "the inside edge folds over itself"); assert(minGap >= room * 2, "two stretches overlap");
  for (const spec of CARS) for (const skill of [1, 0.3]) {
    const { c, n, rug } = run(T, spec, skill); assert(c.done, spec.name + " did not finish"); assert(rug < 14, spec.name + " spends too long off the road");
    console.log(" ", spec.id.padEnd(8), "skill", skill, "total", c.t.toFixed(1), "laps", c.laps.map((x) => x.toFixed(1)).join(" "), "off road", rug.toFixed(1) + "s", JSON.stringify(n));
  }
  const a = run(T, CARS[0], 1).c, b = run(T, CARS[0], 1).c; assert.deepEqual([a.x, a.z, a.t], [b.x, b.z, b.t]);
  const c = newCar(T, CARS[3]); for (let i = 0; i < 60 * 90; i++) stepCar(c, { steer: 1 }, T); assert(c.lap <= 2 && !c.done, "circling must not finish a race"); assert(Number.isFinite(c.x));
}
console.log("ok");
