// node games/kart/race/sim.test.mjs [races] — the track is drivable, races finish, laps can't be cheated, steps are repeatable, the cars are even.
import assert from "node:assert/strict";
import { buildTrack, roadOf, TRACKS } from "./track.js";
import fs from "node:fs";
import { CARS, newCar, stepCar, DT } from "./sim.js";
import { newRace, stepRace, RULES } from "./race.js";
const RACES = +(process.argv[2] || 200);
const run = (T, o) => {
  const R = newRace(T, o),
    n = {};
  let rug = 0;
  while (R.done.length < 8 && R.t < 400) {
    for (const e of stepRace(R, { steer: 0 }))
      n[e.e + (e.why ? ":" + e.why : "")] = (n[e.e + (e.why ? ":" + e.why : "")] || 0) + 1;
    for (const c of R.cars) {
      if (c.rug) rug += DT;
      assert(Number.isFinite(c.x + c.z + c.v));
    }
  }
  return { R, n, rug };
};
const ALL = { ...TRACKS },
  only = process.argv[3];
for (const f of fs.readdirSync(new URL("../maps/", import.meta.url)).filter((f) => f !== "index.js"))
  ALL[f.replace(".js", "")] = roadOf((await import(`../maps/${f}`)).default);
for (const [id, def] of Object.entries(ALL)) {
  if (only && only !== id) continue;
  const T = buildTrack(def),
    room = def.half + def.verge;
  let minR = Infinity,
    minGap = Infinity;
  for (const p of T.pts) {
    minR = Math.min(minR, 1 / Math.abs(p.k));
    for (const q of T.pts) {
      const a = Math.abs(p.s - q.s),
        along = T.open ? a : Math.min(a, T.len - a);
      if (T.high && Math.abs(T.high(p.s) - T.high(q.s)) > 14) continue; // a bridge over itself
      if (along > room * 4) minGap = Math.min(minGap, Math.hypot(p.x - q.x, p.z - q.z));
    }
  }
  console.log(
    id,
    "length",
    T.len.toFixed(0),
    "tightest radius",
    minR.toFixed(1),
    "closest stretches",
    minGap.toFixed(1),
    "needs",
    room * 2,
  );
  assert(minR > def.half + 2, "the inside edge folds over itself");
  assert(minGap >= room * 2, "two stretches overlap");
  const a = run(T, { seed: 7 }),
    b = run(T, { seed: 7 });
  assert.deepEqual(a.R.done, b.R.done, "the same seed must give the same race");
  assert.equal(a.R.t, b.R.t);
  const c = newCar(T, CARS[3]);
  for (let i = 0; i < 60 * 90; i++) stepCar(c, { steer: 1 }, T);
  assert(c.lap <= 2 && !c.done, "circling must not finish a race");
  const j = newCar(T, CARS[3]);
  assert(stepCar(j, { drift: true }, T).includes("hop"), "the button jumps, also when standing");
  assert(!stepCar(j, { drift: true }, T).includes("hop"), "holding it does not jump again");
  const wins = {},
    sum = {},
    N = {};
  let rug = 0,
    spread = 0,
    first = 0,
    fromBack = 0;
  for (let i = 0; i < RACES; i++) {
    const q = run(T, { seed: 100 + i });
    assert.equal(q.R.done.length, 8, "everyone finishes");
    rug += q.rug / 8;
    q.R.done.forEach((k, p) => (sum[q.R.cars[k].spec.id] = (sum[q.R.cars[k].spec.id] || 0) + p + 1));
    const w = q.R.cars[q.R.done[0]];
    wins[w.spec.id] = (wins[w.spec.id] || 0) + 1;
    if (q.R.done[0] > 3) fromBack++;
    first += w.doneAt;
    spread += q.R.cars[q.R.done[7]].doneAt - w.doneAt;
    for (const k in q.n) N[k] = (N[k] || 0) + q.n[k];
  }
  for (const s of CARS)
    console.log(
      " ",
      s.id.padEnd(8),
      "wins",
      ((100 * (wins[s.id] || 0)) / RACES).toFixed(1) + "%",
      "average place",
      (sum[s.id] / RACES).toFixed(2),
    );
  console.log(
    "  winner",
    (first / RACES).toFixed(1) + "s",
    "last",
    "+" + (spread / RACES).toFixed(1) + "s",
    "won from the back half",
    ((100 * fromBack) / RACES).toFixed(0) + "%",
    "off road per car",
    (rug / RACES).toFixed(1) + "s",
  );
  console.log(
    "  per race",
    Object.entries(N)
      .map(([k, v]) => k + " " + (v / RACES).toFixed(1))
      .join(", "),
  );
  if (RACES >= 400)
    for (const s of CARS) {
      const w = (wins[s.id] || 0) / RACES;
      assert(w > 0.07 && w < 0.19, `${s.name} wins ${(w * 100).toFixed(1)}% of the races`);
    }
}
console.log("ok");
