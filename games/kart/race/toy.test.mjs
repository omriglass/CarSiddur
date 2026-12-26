// node games/kart/race/toy.test.mjs — the toy track: it fits through every door and window, the road has no steps, everyone finishes, the jump lands on the ramp.
import assert from "node:assert/strict";
import GIVA from "../places/giva.js";
import NEVO from "../places/nevo.js";
import { planOf, within } from "./place.js";
import { OPEN } from "./gates.js";
import { botInput, newRace, stepRace } from "./race.js";
import { newCar, stepCar } from "./sim.js";
import { TOY, TOYTRACKS, toyTrees } from "./toy.js";
import { buildTrack, TRACKS } from "./track.js";

const ok = (what) => console.log("  ok", what);
for (const id of Object.keys(TOYTRACKS)) {
  console.log(id);
  const T = buildTrack(TRACKS[id]);
  const { toToy, fromToy } = T.def.frame;
  const HOUSES = T.def.scene === "campus" ? [] : NEVO.houses;
  const WAYS = [...T.pts.map((p) => ({ ...p, half: T.def.half })), ...T.cuts.flatMap((C) => C.pts)];
  const near = (p, low, high) => {
    const [x, z] = toToy(p);
    return (
      Math.min(
        ...WAYS.filter((q) => T.high(q.s) / TOY > low && T.high(q.s) / TOY < high).map((q) =>
          Math.hypot(q.x - x, q.z - z),
        ),
      ) / TOY
    );
  };

  // walls: no solid part of one stands on the way at the height of the car
  const HALF = T.def.half / TOY;
  const bad = [];
  for (const h of HOUSES) {
    const P = planOf(h);
    for (const w of h.walls) {
      const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const d = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
      const across = Math.abs(d[0]) > Math.abs(d[1]) ? 0 : 1;
      for (let s = 0; s <= l; s += 0.05) {
        const p = P(w.a[0] + d[0] * s, w.a[1] + d[1] * s);
        const [x, z] = toToy(p);
        for (const q of WAYS) {
          if (Math.hypot(q.x - x, q.z - z) > q.half - 0.02 * TOY) continue;
          const y = T.high(q.s) / TOY - h.floor;
          if (y > (w.h || h.high) - 0.1 || y < -0.36) continue;
          const o = w.holes.find((o) => {
            const u = w.diag ? s : w.a[across] + d[across] * s;
            return u >= o[1] - 0.02 && u <= o[1] + o[2] + 0.02;
          });
          if (o && y >= o[3] - 0.03 && y + 0.12 < o[4]) continue;
          bad.push(
            `${h.id} wall ${w.a}-${w.b} at ${s.toFixed(2)}, road ${y.toFixed(2)} over the floor, s ${q.s.toFixed(0)}${o ? " hole " + o : ""}`,
          );
          break;
        }
      }
    }
  }
  assert.equal(
    new Set(bad.map((b) => b.split(" at ")[0])).size,
    0,
    "walls on the way:\n" + [...new Map(bad.map((b) => [b.split(" at ")[0], b])).values()].join("\n"),
  );
  ok("the way fits through every door, window and passage");

  // roofs: where the way leads over a house it lies on the roof, not in it
  const under = [];
  for (const h of HOUSES) {
    const P = planOf(h);
    for (const r of h.roofs) {
      const [x0, y0, x1, y1] = r.rect;
      const over = r.overhang ?? 0.45;
      for (let x = x0 - over; x <= x1 + over; x += 0.1)
        for (let y = y0 - over; y <= y1 + over; y += 0.1) {
          const up = r.down
            ? r.down[0]
              ? (r.down[0] > 0 ? x1 - x : x - x0) / (x1 - x0)
              : (r.down[1] > 0 ? y1 - y : y - y0) / (y1 - y0)
            : 0;
          const top = h.floor + (r.down ? r.low + r.rise * up + 0.12 : (r.h || h.high) + 0.22);
          const [X, Z] = toToy(P(x, y));
          for (const q of T.pts) {
            const road = T.high(q.s) / TOY;
            if (road > 2.4 && road < top + 0.03 && Math.hypot(q.x - X, q.z - Z) < HALF * TOY)
              under.push(`${h.id} ${r.rect}: road ${road.toFixed(2)}, roof ${top.toFixed(2)}, s ${q.s.toFixed(0)}`);
          }
        }
    }
  }
  assert.equal(
    under.length,
    0,
    `in a roof:\n${[...new Map(under.map((u) => [u.split(":")[0], u])).values()].join("\n")}`,
  );
  ok("over the roofs, never in them");

  const trees = toyTrees(T);
  assert(trees.every(Boolean), "a tree found no place");
  for (const t of trees)
    assert(near([t[0], t[1]], -1, 1.5) > HALF + 0.05 || near([t[0], t[1]], 1.5, 9) > HALF, `a tree on the way: ${t}`);
  let steep = 0;
  for (let s = 0; s < T.len; s += 1)
    if (!(s > T.edge - 2 && s < T.edge + 2)) steep = Math.max(steep, Math.abs(T.high(s + 1) - T.high(s)));
  assert(steep < 0.75, `the steepest place: ${steep.toFixed(2)}`);
  ok(`no steps in the road, the steepest place is ${Math.round(steep * 100)}%`);

  if (T.def.scene === "campus") {
    // the big buildings of the Giva have no doors: the way leads round them or over them
    for (const p of T.pts) {
      const at = fromToy(p.x, p.z);
      const y = T.high(p.s) / TOY;
      for (const b of GIVA.buildings)
        if (within(at, b.pts))
          assert(y > 4.1 || y < -0.8, `in building ${b.name || b.id} at ${p.s.toFixed(0)}, height ${y.toFixed(2)}`);
    }
    ok("round the big buildings or over them");
  }
  if (T.pipe) {
    assert(T.pipe.b - T.pipe.a > 500, "a pipe worth the name");
    for (let s = T.pipe.a; s <= T.pipe.b; s += 4)
      assert(T.high(s) < -21, `the pipe comes out of the ground at ${s.toFixed(0)}: ${T.high(s).toFixed(1)}`);
    assert.equal(T.under(T.pipe.a - 60), 0);
    assert.equal(T.under((T.pipe.a + T.pipe.b) / 2), 1);
    ok(`${Math.round((T.pipe.b - T.pipe.a) / TOY)} m of pipe, all of it under the ground`);
  }
  let seen = 0;
  let short = 0;
  let hops = 0; // times that a wheel was off the road where the road does not end
  const air = [];
  for (let seed = 1; seed <= 24; seed++) {
    const R = newRace(T, { seed });
    const flight = R.cars.map(() => null);
    assert(!R.traffic.length && !R.works && !R.rounds.length, "no traffic here");
    while (R.done.length < 8 && R.t < 420) {
      for (const e of stepRace(R, { steer: 0 })) if (e.e === "star") seen++;
      assert(!R.hazards.some((h) => h.kind === "tractor"), "and no tractor");
      R.cars.forEach((c, i) => {
        assert(Number.isFinite(c.x + c.z + c.v + (c.air || 0)));
        if (c.s > T.len) short++;
        if (c.air > 1 && !(c.s > T.edge && c.s < T.leap.b)) hops++;
        if (c.air > 0 && !flight[i] && Math.abs(c.s - T.edge) < 10) flight[i] = { s: c.s, v: c.v, top: 0, t: 0 };
        if (flight[i]) {
          flight[i].t += 1 / 60;
          if (!(c.air > 0)) {
            if (flight[i].t > 0.2) air.push({ v: flight[i].v, far: c.s - flight[i].s, t: flight[i].t });
            flight[i] = null;
          }
        }
      });
    }
    assert.equal(
      R.done.length,
      8,
      `everyone finishes (seed ${seed}): ${R.cars.filter((c) => !c.done).map((c) => `${c.spec.id} at ${c.s.toFixed(0)}, ${c.d.toFixed(1)}`)}`,
    );
    if (seed === 1)
      console.log(
        "  winner after",
        R.cars[R.done[0]].doneAt.toFixed(1),
        "s, last",
        R.cars[R.done[7]].doneAt.toFixed(1),
      );
  }
  const mean = (k) => air.reduce((a, o) => a + o[k], 0) / air.length;
  console.log(
    `  jump: ${mean("v").toFixed(0)} m/s, ${mean("t").toFixed(2)} s in the air, ${mean("far").toFixed(0)} far; stars ${(seen / 24).toFixed(0)} a race`,
  );
  assert(mean("t") > 0.6, "a jump worth the name");
  assert(hops < (T.def.scene === "campus" ? 90 : 20), `down a slope the cars stay on the road: ${hops}`);
  ok("down every slope the wheels stay on the road");
  if (T.cuts.length) assert(short > 1000, "nobody takes the short cut");
  ok("24 races, everyone finishes");
  if (T.def.ski) {
    // the ski run: gates in turn right and left, all of them on the road, and whoever slides from one to the next is much faster than whoever drives straight on
    const G = T.gates;
    assert(G.length > 80, `${G.length} gates`);
    assert(G.every((g) => Math.abs(g.d) + OPEN < T.def.half));
    G.slice(1).forEach((g, i) => assert(g.run !== G[i].run || g.d * G[i].d < 0, "right and left in turn"));
    const lap = (skill) => {
      const R = newRace(T, { seed: 2, me: 3, bots: 0 });
      const me = R.cars[R.me];
      let [row, bumps] = [0, 0];
      while (!me.done && R.t < 420)
        for (const e of stepRace(R, R.t > 3 ? botInput(R, R.me, skill) : {})) {
          if (e.e === "gate") row = Math.max(row, e.n);
          if (e.e === "bump") bumps++;
        }
      return { t: me.doneAt, row, bumps };
    };
    const [straight, slides] = [lap(0.3), lap(1)];
    assert(slides.t < straight.t * 0.92, `sliding pays: ${slides.t} against ${straight.t}`);
    assert(slides.row > 100 && slides.bumps < 3, `${slides.row} gates in a row, ${slides.bumps} bumps`);
    ok(`${G.length} gates; straight on ${straight.t.toFixed(0)} s, from gate to gate ${slides.t.toFixed(0)} s`);
  } else assert.equal(T.gates.length, 0);
  const c = newCar(T, { size: [4, 1.6], handling: 3, accel: 3, speed: 3, weight: 3 });

  // the button on the stripe before the great jump gives a push, too early it is only a hop
  for (const [from, want] of [
    [T.lip + 4, true],
    [T.lip - 12, false],
  ]) {
    const k = newCar(T, { size: [4, 1.6], handling: 3, accel: 3, speed: 3, weight: 3 });
    const p = T.on(from);
    Object.assign(k, { x: p.x, z: p.z, th: p.th, mv: p.th, s: p.s, i: T.idx(p.s), v: 40 });
    assert.equal(stepCar(k, { drift: true }, T).includes("vault"), want);
  }
  ok("the button at the right moment of the jump gives a push");
}
console.log("ok");
