// node games/kart/race/avenue.test.mjs — the other side of the main street of Harish: it is there, it can be driven, and nobody there can be hurt from the race road.
import assert from "node:assert/strict";
import MAP from "../maps/harish.js";
import { reaches } from "./things.js";
import { newRace, stepRace } from "./race.js";
import { ahead, RULES } from "./rules.js";
import { buildTrack, roadOf } from "./track.js";

const ok = (what) => console.log("  ok", what);
const T = buildTrack(roadOf(MAP));
const ways = T.cuts.filter((C) => C.avenue);
const fork = ways.find((C) => C.fork);
const A = ways.filter((C) => C.base === -1 && !C.pts.some((p) => p.soft));
const [L] = ways.filter((C) => C.base === -1 && C.pts.some((p) => p.soft));
const twin = ways.find((C) => T.cuts[C.base] === fork);
assert.equal(A.length, 7);
assert.equal(ways.length, 10);
for (const C of ways) {
  assert(C.half === T.def.half, "both halves are equally wide");
  assert(!T.closed.some((b) => C.pts.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < C.half)), "a barrier stands on it");
  for (const s of [C.s0 + 1, C.s0 + C.len / 2, C.s0 + C.len - 1]) assert.equal(T.at(s).cut - 1, T.cuts.indexOf(C));
}
for (const C of A) assert(C.hand === -1 && C.len > 170 && C.len < 700, `a stretch of ${C.len}`);
ok("seven stretches in town from roundabout to roundabout, nothing stands on them");

// every divided road of every map: wherever it is divided there is room for two whole roads and a strip
for (const id of ["harish", "metzer", "karkur", "maanit"]) {
  const M = buildTrack(roadOf((await import(`../maps/${id}.js`)).default));
  for (const C of M.cuts) {
    if (!C.mate) continue;
    const ends = (k) => [C.mate[0], C.mate.at(-1)].some((e) => Math.abs(e - k) < 36);
    C.off.forEach((d, k) => C.mates[k] >= 0 && !ends(k) && assert(d > 2 * M.def.half + 2.6, `${id}: ${d.toFixed(1)} m at ${k * M.ds}`)); // prettier-ignore
  }
}
assert(L.len > 2400);
ok("both halves of every divided road are equally wide, with a strip between them");

// in open country one changes sides anywhere, and is as far as before
for (const C of [L, twin])
  for (const [u, back] of [0.12, 0.3, 0.5, 0.77].flatMap((u) => [
    [u, false],
    [u, true],
  ])) {
    const i = Math.round(C.N * u);
    if (!C.pts[i].soft) continue;
    const [a, b] = [C.pts[i], (C.base < 0 ? T.pts : T.cuts[C.base].pts)[C.mate[i]]];
    const [p, q] = back ? [b, a] : [a, b];
    let at = T.idx(p.s);
    let was = T.flat(p.s);
    for (let k = 0; k <= 1; k += 0.02) {
      const o = T.locate(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k, at);
      assert(Math.abs(T.flat(o.s) - was) < 4, `progress jumps by ${T.flat(o.s) - was}`);
      [at, was] = [o.i, T.flat(o.s)];
    }
    assert(Math.abs(T.at(T.locate(q.x, q.z, at).s).s - q.s) < 5, "arrives on the other half");
  }
ok("in open country one crosses the strip anywhere");

// straight on at the big roundabout: from the race road into the fork, and out of it at the other end
{
  const drive = (path, at) => {
    let q = null;
    for (let n = 1; n < path.length; n++)
      for (let u = 0.05; u <= 1.001; u += 0.05) {
        const [x, z] = [
          path[n - 1].x + (path[n].x - path[n - 1].x) * u,
          path[n - 1].z + (path[n].z - path[n - 1].z) * u,
        ];
        q = T.locate(x, z, at);
        const off = q.off !== undefined ? Math.abs(q.off) - q.p.half - 2.2 : Math.abs(q.d) - q.p.lim[q.d > 0 ? 1 : 0];
        assert(off < 0.6, `stopped by an edge (${off.toFixed(1)}) at ${n}/${path.length}`);
        at = q.i;
      }
    return q;
  };
  const round = (g, a, b, way) => {
    const angle = (o) => Math.atan2(o.x - g.x, o.z - g.z);
    let turn = angle(b) - angle(a);
    while (turn * way < 0) turn += way * Math.PI * 2;
    while (turn * way > Math.PI * 2) turn -= way * Math.PI * 2;
    const arc = Array.from({ length: 41 }, (_, i) => angle(a) + (turn * i) / 40);
    return [a, ...arc.map((t) => ({ x: g.x + Math.sin(t) * (g.r - 4.5), z: g.z + Math.cos(t) * (g.r - 4.5) })), b];
  };
  const [G, H] = fork.rings;
  for (const F of [fork, twin])
    for (const way of [1, -1]) {
      const from = [T.on(G.a - 14), T.on(L.s0 + L.len - 10)];
      for (const a of from)
        assert(drive(round(G, a, T.on(F.s0 + 14), way), T.idx(a.s)).s > T.len, "straight on into the fork");
      const a = T.on(F.s0 + F.len - 14);
      assert(Math.abs(drive(round(H, a, T.on(H.b + 14), way), T.idx(a.s)).s - H.b - 14) < 4, "back on the race road");
    }
  assert(Math.abs(fork.len / (fork.to - fork.from) - 1) < 0.12, "about as long as the main street");
}
ok("straight on at the big roundabout, and back on the race road at the other end");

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
let forked = 0;
let coming = 0;
for (let seed = 1; seed <= 10; seed++) {
  const R = newRace(T, { seed });
  const on = R.traffic.filter((v) => v.a > T.len);
  coming += on.length;
  assert(
    on.every((v) => v.dir > 0 === (T.at(v.a).cut - 1 === fork.k)),
    "on the other half they all come towards you, on the fork nobody does",
  );
  while (R.done.length < 8 && R.t < 400) {
    stepRace(R, { steer: 0 });
    if (R.cars.some((c) => c.s > fork.gate1 && c.s < fork.gate2)) forked++;
    if (R.cars.some((c) => A.some((o) => c.s > o.gate1 && c.s < o.gate2))) other++;
  }
  assert.equal(R.done.length, 8, `everyone finishes (seed ${seed})`);
}
assert(other > 600 && forked > 600 && coming > 50);
ok(`the computer drives there too; ${Math.round(coming / 10)} vehicles come towards it in a race`);
console.log("ok");
