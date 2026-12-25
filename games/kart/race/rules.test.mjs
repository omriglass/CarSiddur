// node games/kart/race/rules.test.mjs — what the new driving promises: roundabouts either way round, open country, closed roads that
// are closed, a slide that never spins the car out, no gain from tricks, and every power doing what it says.
import assert from "node:assert/strict";
import { angDiff, buildTrack, roadOf, TRACKS } from "./track.js";
import { CARS, FEEL, newCar, stepCar } from "./sim.js";
import { newRace, RULES, stepRace } from "./race.js";
import { onRing, otherWay } from "./ground.js";
import { cowsOf, ODDS } from "./rules.js";
import { INFO, ITEMS, SPECIALS, powerOf } from "./powers.js";
import { letGo } from "./duels.js";
import { dealScenes, inScene } from "./scenes.js";

const load = async (id) => buildTrack(roadOf((await import(`../maps/${id}.js`)).default));
const roads = Object.fromEntries(
  await Promise.all(["karkur", "harish", "maanit", "metzer"].map(async (id) => [id, await load(id)])),
);
const circuit = buildTrack(TRACKS.mat1);
const test = (name, f) => {
  f();
  console.log("  ok", name);
};
/** A car put on the road at s, d metres to the right, already driving. */
function carAt(T, s, d = 0, v = 20, spec = CARS[3]) {
  const c = newCar(T, spec);
  const q = T.on(s, d);
  return Object.assign(c, {
    x: q.x,
    z: q.z,
    th: q.th,
    mv: q.th,
    s: q.s,
    d,
    i: T.idx(q.s),
    v,
    prog: s - T.start,
    t: 5,
    lap: 1,
  });
}
const towards = (c, x, z) => Math.max(-1, Math.min(1, -angDiff(Math.atan2(x - c.x, z - c.z), c.mv) * 2.5));

test("every roundabout can be driven on the forbidden side, and that counts as progress", () => {
  let n = 0;
  for (const [id, T] of Object.entries(roads))
    for (const g of T.rings) {
      const c = carAt(T, g.a - 26, -2, 15);
      const from = c.prog;
      let left = 0;
      let bumps = 0;
      for (let i = 0; i < 60 * 25 && c.prog < from + (g.b - g.a) + 45; i++) {
        const spot = onRing(g, c.x, c.z);
        const inside = spot.dist < g.r1 + 2;
        if (inside && spot.left) left++;
        const f = c.s < g.a ? 0.06 : Math.min(1, spot.left ? spot.f + 5 / ((6.28 - g.sweep) * 13) : 1);
        const goal = c.s >= g.b - 0.5 || f >= 0.97 ? T.on(Math.max(c.s, g.b) + 9, -2) : otherWay(g, f);
        const brake = c.v > 13;
        for (const e of stepCar(c, { steer: towards(c, goal.x, goal.z), brake }, T))
          if (e === "bump" || e === "back") bumps++;
      }
      assert(
        c.prog >= from + (g.b - g.a) + 40,
        `${id}: stuck at the roundabout at ${g.a.toFixed(0)} (${(c.prog - from).toFixed(0)} m)`,
      );
      assert(left > 40, `${id}: the roundabout at ${g.a.toFixed(0)} was not driven on the other side (${left})`);
      assert(bumps < 3, `${id}: something stands in the way on the other side at ${g.a.toFixed(0)}`);
      n++;
    }
  assert(n >= 14);
});

test("open country has no wall: one drives into the field slowly, and is put back after going too far", () => {
  const T = roads.karkur;
  const c = carAt(T, 2300, 0, 30);
  c.th += -1.2;
  c.mv = c.th;
  let far = 0;
  let back = false;
  let slowest = 99;
  for (let i = 0; i < 60 * 12 && !back; i++) {
    back = stepCar(c, { steer: 0.001, drift: false }, T).includes("back");
    if (!back) far = Math.max(far, Math.abs(c.d));
    if (far > 20) slowest = Math.min(slowest, c.v);
  }
  assert(far > 30, `stopped after ${far.toFixed(0)} m`);
  assert(slowest < FEEL.top * 0.65, "a field must be slow");
  assert(back && Math.abs(c.d) < T.def.half, "back on the road");
});

test("a closed side road stops a car, and its barrier never stands on the race road", () => {
  for (const [id, T] of Object.entries(roads)) {
    assert(T.closed.length, id);
    for (const b of T.closed) {
      const [ax, az, bx, bz] = b.ends;
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        const q = T.locate(ax + (bx - ax) * u, az + (bz - az) * u);
        const away = Math.hypot(q.p.x - ax - (bx - ax) * u, q.p.z - az - (bz - az) * u);
        assert(away > T.def.half + 0.5, `${id}: a barrier on the road at ${b.s.toFixed(0)}`);
      }
      let hit = false;
      T.solids.touch(b.x + 0.2, b.z + 0.2, 1, () => (hit = true));
      assert(hit);
    }
  }
});

test("wherever a town or a bridge stops a car, the limit is close enough to show", () => {
  for (const T of Object.values(roads))
    for (const p of T.pts)
      for (const l of p.lim) assert(l > T.def.half - 0.1 && (l >= 90 || l <= 47), `limit ${l} at ${p.s}`);
});

test("the handbrake never spins a car out, and pays when it is let go", () => {
  for (const spec of CARS)
    for (const steer of [-1, -0.5, 0.5, 1]) {
      const c = carAt(circuit, 20, 0, 30, spec);
      const wide = {
        ...circuit,
        locate: () => ({ i: 0, s: 0, d: 0, p: circuit.pts[0], off: 0 }),
        solids: { touch() {} },
      }; // a plain without edges
      const ev = [];
      let most = 0;
      for (let i = 0; i < 110; i++) {
        ev.push(...stepCar(c, { steer, drift: true }, wide));
        most = Math.max(most, Math.abs(angDiff(c.mv, c.th)));
      }
      assert(most < 0.75, `${spec.id} slides at ${most.toFixed(2)}`);
      assert(c.v > 11, `${spec.id} lost its speed: ${c.v.toFixed(1)}`);
      for (let i = 0; i < 20; i++) ev.push(...stepCar(c, { steer: 0 }, wide));
      if (Math.abs(steer) === 1) assert(ev.includes("boost1") || ev.includes("boost2"), `${spec.id}: no push`);
    }
});

test("a press jumps, also in a bend; kept down in a bend it becomes a drift", () => {
  const c = carAt(circuit, 20, 0, 28);
  const run = (steer, n) => {
    const ev = [];
    for (let i = 0; i < n; i++) ev.push(...stepCar(c, { steer, drift: true }, circuit));
    ev.push(...stepCar(c, { steer }, circuit));
    return ev;
  };
  for (let i = 0; i < 30; i++) stepCar(c, { steer: 0.9 }, circuit);
  assert(run(0.9, 5).includes("hop"));
  const b = carAt(circuit, 20, 0, 28);
  for (let i = 0; i < 12; i++) stepCar(b, { steer: -0.9, drift: i > 3 }, circuit);
  assert(b.drift === -1);
});

test("cutting corners or circling a roundabout gives no progress", () => {
  const T = roads.harish;
  const g = T.rings.find((r) => r.sweep > 2);
  const c = carAt(T, g.a + 2, 0, 12);
  const from = c.prog;
  let most = 0;
  for (let i = 0; i < 60 * 40; i++) {
    const a = Math.atan2(c.z - g.z, c.x - g.x) + g.turn * 0.45;
    const r = (g.r0 + g.r1) / 2 + 1;
    stepCar(c, { steer: towards(c, g.x + Math.cos(a) * r, g.z + Math.sin(a) * r), brake: c.v > 12 }, T);
    most = Math.max(most, c.prog - from);
  }
  assert(most < g.b - g.a + 25, `gained ${most.toFixed(0)} m by going round and round`);
});

test("there is always a gap in the herd", () => {
  const T = roads.karkur;
  for (const side of [-1, 1])
    for (let age = 0; age < RULES.herd.life; age += 0.25) {
      const cows = cowsOf(T, { s: 2300, side, age });
      let room = 0;
      for (let d = -T.def.half + 1; d <= T.def.half - 1; d += 0.25)
        room = Math.max(room, Math.min(...cows.map((w) => Math.abs(w.d - d))));
      assert(room > RULES.herd.wide + 0.9, `no way through after ${age} s: ${room.toFixed(1)} m`);
    }
});

/** A calm race on the longest straight in which car a uses something. */
function duel(item, setup = () => {}, seconds = 9, input = {}) {
  const R = newRace(circuit, { grid: [3, 2, 5], seed: 4 });
  R.calm = true;
  R.boxes = [];
  R.cans = [];
  R.cars.forEach((c, i) => {
    R.act.seat(c, 40 + [0, 22, 40][i], [0, 0.5, -3][i], 40 + [0, 22, 40][i]);
    Object.assign(c, { v: 28, lap: 1, item: null, off: true, fuel: 0 });
  });
  R.cars[0].item = item;
  setup(R);
  R.force = 0;
  const ev = [];
  for (let i = 0; i < seconds * 60; i++) ev.push(...stepRace(R, input));
  return { R, ev, has: (e, c) => ev.some((x) => x.e === e && (c === undefined || x.c === c)) };
}
test("every item and power can be used and does something", () => {
  const EFFECT = {
    shield: "over",
    hole: "use",
    mud: "mud",
    tractor: "use",
    swap: "swap",
    tank: "use",
    water: "use",
    police: "ticket",
    herd: "use",
    swarm: "swarm",
    quake: "hit",
    slowmo: "slowed",
    vortex: "eaten",
    skyway: "toll",
    portal: "warp",
    train: "loose",
    matkot: "hit",
    fish: "froze",
    drums: "drum",
    tremp: "pickup",
    rope: "hooked",
    pool: "pooled",
    barrage: "boom",
    pearls: "pearl",
  };
  assert.deepEqual(Object.keys(EFFECT).sort(), Object.keys(INFO).sort(), "every item is tried here");
  for (const [item, effect] of Object.entries(EFFECT))
    assert(duel(item, undefined, 10).has(effect), `${item}: no "${effect}"`);
  for (const odds of ODDS) for (const k of Object.keys(odds)) assert(k in ITEMS, k);
  for (const c of CARS) assert(c.prize || SPECIALS[c.id] in INFO);
  const seen = new Set(Array.from({ length: 400 }, (_, i) => powerOf("susita", () => ((i * 37) % 400) / 400)));
  assert.equal(seen.size, Object.keys(SPECIALS).length, "the borrowed power can be every one of them");
});
test("the patrol gives up in a field and is stopped by trailers; wet road makes a car slide", () => {
  assert(duel("police", (R) => (R.cars[1].cars = [{ x: 0, z: 0, th: 0 }]) && (R.cars[1].train = 9)).has("escaped", 1));
  const { R } = duel("water", (R) => R.act.seat(R.cars[1], 40 - 30, 0, 10), 0.4);
  assert(R.cars[1].wet > 0, "the car behind is on the wet stretch");
});
test("good driving fills the tank", () => {
  const { R } = duel("shield");
  R.cars[0].batt = 0.9;
  R.act.style(0, RULES.style.close);
  assert.equal(R.cars[0].fuel, 1);
});
test("matkot: a jump at the right moment sends the ball back, faster, and a miss spins", () => {
  const R = newRace(circuit, { grid: [3, 2], seed: 4, bots: 1 });
  R.calm = true;
  R.cars.forEach((c, i) => {
    R.act.seat(c, 40 + i * 20, 0, 40 + i * 20);
    Object.assign(c, { v: 28, lap: 1, off: true });
  });
  R.cars[0].item = "matkot";
  R.force = 0;
  stepRace(R, {});
  const m = R.rallies[0];
  m.t = 0.1;
  R.cars[1].hop = FEEL.hop * 0.8;
  const ev = [];
  for (let i = 0; i < 12; i++) ev.push(...stepRace(R, {}));
  assert(ev.some((e) => e.e === "volley" && e.c === 1) && m.to === 0 && m.T < RULES.matkot.fly);
  for (let i = 0; i < 90; i++) ev.push(...stepRace(R, {}));
  assert(ev.some((e) => e.e === "hit" && e.c === 0 && e.why === "matkot"));
});
test("nothing that others do stops a car, and after one attack it is left alone for a while", () => {
  for (const why of ["fish", "matkot", "drums"]) {
    const { R } = duel("shield", undefined, 0.1);
    const was = R.cars[1].v;
    assert(R.act.bonk(1, why, 0, R.cars[0]));
    let low = 99;
    for (let i = 0; i < 90; i++) {
      stepRace(R, {});
      low = Math.min(low, R.cars[1].v);
    }
    assert(low > was * 0.75, `${why}: ${was.toFixed(0)} to ${low.toFixed(0)}`);
    assert(R.act.guarded(1, "mud", 0), "left alone");
  }
  const { R } = duel("shield", undefined, 0.1);
  R.act.strike(1, "rocket", 0);
  let low = 99;
  for (let i = 0; i < 120; i++) {
    stepRace(R, {});
    low = Math.min(low, R.cars[1].v);
  }
  assert(low > 17, `a rocket leaves ${low.toFixed(0)}`);
});
test("the salted fish slaps whoever steers and spares whoever holds still", () => {
  const { R } = duel("fish", undefined, RULES.fish.chant + RULES.fish.grace + 0.1);
  const ev = [];
  R.cars[1].st += 0.95;
  for (let i = 0; i < 70; i++) ev.push(...stepRace(R, {}));
  assert(ev.some((e) => e.e === "hit" && e.c === 1 && e.why === "fish"));
  assert(ev.some((e) => e.e === "froze" && e.c === 2));
});
test("the rope lets go into a sling, best close behind the other car", () => {
  const speed = (gap) => {
    const { R } = duel("shield", undefined, 0.1);
    const c = R.cars[0];
    c.rope = { k: 1, t: 2, gap };
    letGo(R, 0);
    return c.bk;
  };
  assert(speed(8) > speed(30) + 0.2);
});
test("scenes stand on free ground, differ from race to race, and every road has its camp", () => {
  for (const [id, T] of Object.entries(roads)) {
    const hands = [1, 2, 3].map((seed) => dealScenes(T, seed).scenes);
    assert(hands[0].length >= 4, `${id}: only ${hands[0].length} scenes`);
    assert.deepEqual(hands[0], dealScenes(T, 1).scenes);
    assert(new Set(hands.map((h) => h.map((q) => q.kind).join())).size > 1);
    for (const h of hands)
      assert(
        h.some((q) => q.kind === "camp"),
        id,
      );
    for (const q of T.sites) {
      const p = T.locate(q.x, q.z);
      assert(Math.hypot(p.p.x - q.x, p.p.z - q.z) > T.def.half + 3, `${id}: a scene on the road at ${q.s}`);
    }
  }
});
/** A calm race with one scene of a kind in it, and a car driving there. */
function visit(kind, d, seconds, setup = () => {}) {
  const T = roads.metzer;
  let seed = 0;
  while (!dealScenes(T, seed).scenes.some((q) => q.kind === kind)) seed++;
  const R = newRace(T, { me: 3, grid: [3], seed });
  R.calm = true;
  R.boxes = [];
  R.traffic = [];
  R.works = null;
  const q = R.scenes.find((o) => o.kind === kind);
  const c = R.cars[0];
  R.act.seat(c, q.s - 45, typeof d === "function" ? d(q, T) : d, q.s - 45 - T.start);
  Object.assign(c, { v: 27, lap: 1, off: true, item: null, fuel: 0 });
  setup(q, c, R);
  const ev = [];
  for (let i = 0; i < seconds * 60; i++) ev.push(...stepRace(R, { steer: 0 }));
  return { q, c, R, ev };
}
test("straw skittles, the water cannon, the flowers of the bride and the lost car do what they should", () => {
  const bowl = visit(
    "bales",
    (q, T) => q.side * (T.def.half + RULES.bales.d),
    4,
    (q, c, R) => {
      const p = q.pins[0];
      R.act.seat(c, p.s - 6, p.d, p.s - 6 - R.T.start);
    },
  );
  assert(
    bowl.ev.some((e) => e.e === "bowled" && e.n === 10),
    "a strike",
  );
  const wash = visit("gun", 0, 8, (q, c) => {
    c.mud = 9;
    q.phase = 0.6;
  });
  assert(wash.ev.some((e) => e.e === "washed" || e.e === "wet"));
  const bride = visit("wedding", 0, 4, (q) => (q.bouquet.d = 0));
  assert(bride.ev.some((e) => e.e === "bouquet") && bride.c.item);
  const lost = visit("lost", 0, 1, (q, c) => Object.assign(c, inScene(q, 0, RULES.lost.w)));
  assert(lost.ev.some((e) => e.e === "found"));
});
console.log("ok");
