// node games/kart/race/avenue.test.mjs — the other side of the main street of Harish: it is there, it can be driven, and nobody there can be hurt from the race road.
import assert from "node:assert/strict";
import MAP from "../maps/harish.js";
import { reaches } from "./things.js";
import { newRace, stepRace } from "./race.js";
import { ahead, RULES } from "./rules.js";
import { buildTrack, roadOf } from "./track.js";

const ok = (what) => console.log("  ok", what);
const T = buildTrack(roadOf(MAP));
const A = T.cuts.filter((C) => C.avenue);
assert.equal(A.length, 6);
for (const C of A) {
  assert(C.hand === -1 && C.len > 230 && C.len < 700, `a stretch of ${C.len}`);
  assert(!T.closed.some((b) => C.pts.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < C.half)), "a barrier stands on it");
  for (const s of [C.s0 + 1, C.s0 + C.len / 2, C.s0 + C.len - 1]) assert.equal(T.at(s).cut - 1, T.cuts.indexOf(C));
}
ok("six stretches from roundabout to roundabout, nothing stands on them");

const C = A[1];
const [here, there] = [T.on(C.from + (C.to - C.from) / 2, 0), T.on(C.s0 + C.len / 2, 0)];
assert(Math.hypot(here.x - there.x, here.z - there.z) < 30, "side by side");
assert(T.apart(here.s, there.s) && !T.apart(here.s, here.s + 20) && !T.apart(there.s, there.s + 20));
assert(!T.apart(C.from + 5, C.s0 + 5), "where they part it is still one road");
for (const kind of ["quake", "slowmo", "drums"])
  assert(!reaches({ T }, { ...here, reach: RULES[kind].reach }, there), `${kind} reaches over the strip`);
assert(Math.abs(ahead(T, here.s, there.s)) >= 250);
ok("no wave and no aim goes across the strip");

let other = 0;
let coming = 0;
for (let seed = 1; seed <= 5; seed++) {
  const R = newRace(T, { seed });
  const on = R.traffic.filter((v) => v.a > T.len);
  coming += on.length;
  assert(
    on.every((v) => v.dir < 0),
    "there they all come towards you",
  );
  while (R.done.length < 8 && R.t < 400) {
    stepRace(R, { steer: 0 });
    if (R.cars.some((c) => A.some((o) => c.s > o.gate1 && c.s < o.gate2))) other++;
  }
  assert.equal(R.done.length, 8, `everyone finishes (seed ${seed})`);
}
assert(other > 600 && coming > 50);
ok(`the computer drives there too; ${Math.round(coming / 5)} vehicles come towards it in a race`);
console.log("ok");
