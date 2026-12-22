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
// every way through a roundabout: from either roadway to either roadway, on either side of the island
{
  const [P, Q] = [A[1], A[2]];
  const g = P.rings[1];
  const angle = (o) => Math.atan2(o.x - g.x, o.z - g.z);
  const mid = g.r - 4.5;
  const doors = { road: [T.on(g.a - 16), T.on(g.b + 16)], other: [T.on(P.s0 + P.len - 12), T.on(Q.s0 + 12)] };
  for (const [i, from] of Object.keys(doors).entries())
    for (const to of Object.keys(doors))
      for (const way of [1, -1]) {
        const [a, b] = [doors[from][0], doors[to][1]];
        let turn = angle(b) - angle(a);
        while (turn * way < 0) turn += way * Math.PI * 2;
        while (turn * way > Math.PI * 2) turn -= way * Math.PI * 2;
        const path = [a];
        for (let u = 0; u <= 1; u += 0.02)
          path.push({ x: g.x + Math.sin(angle(a) + turn * u) * mid, z: g.z + Math.cos(angle(a) + turn * u) * mid });
        path.push(b);
        let at = T.idx(a.s);
        let was = T.flat(a.s);
        for (let n = 1; n < path.length; n++)
          for (let u = 0.1; u <= 1.001; u += 0.1) {
            const [x, z] = [0, 1].map((k) => ((v) => v[0] + (v[1] - v[0]) * u)([path[n - 1], path[n]].map((p) => (k ? p.z : p.x)))); // prettier-ignore
            const q = T.locate(x, z, at);
            const off =
              q.off !== undefined ? Math.abs(q.off) - q.p.half - 2.2 : Math.abs(q.d) - q.p.lim[q.d > 0 ? 1 : 0];
            assert(
              off < 0.6,
              `${from} → ${to}, way ${way}: stopped by an edge (${off.toFixed(1)}) at ${n}/${path.length}`,
            );
            const now = T.flat(q.s);
            assert(
              Math.abs(now - was) < 16,
              `${from} → ${to}, way ${way}: progress jumps from ${was.toFixed(0)} to ${now.toFixed(0)}`,
            );
            [at, was] = [q.i, now];
          }
        assert.equal(at >= T.N, to === "other", `${from} → ${to}, way ${way}, arrives on the wrong road (${i})`);
      }
}
ok("eight ways through a roundabout, no hidden edge on any of them");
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
