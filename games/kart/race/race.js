// A whole race as pure code: eight cars, the computer drivers, items, fuel and urea. No DOM, no clock; chance comes from a seed.
// rules.js has the numbers, actions.js what can happen to a car, things.js whatever else moves or lies on the road, bots.js the
// computer drivers. Here a race is made, and one step of it is taken.
import { angDiff } from "./track.js";
import { CARS, FLEET, FEEL, DT, newCar, stepCar } from "./sim.js";
import { TRAFFIC, planTraffic, planRounds, roundAt, vehicleAt, touching, closed } from "./traffic.js";
import { ahead, clamp, LEVELS, near, rng, RULES, TIMERS, tollGate } from "./rules.js";
import { highY, makeActions } from "./actions.js";
import { botInput, threat } from "./bots.js";
import {
  moveUrea,
  stepBoxes,
  stepCans,
  stepHazards,
  stepMarks,
  stepMinis,
  stepPatrols,
  stepPortals,
  stepShots,
  stepWaves,
} from "./things.js";
import { stepLanes } from "./lanes.js";
import { passGates } from "./gates.js";
import { stepPumps } from "./pumps.js";
import { clean, STOCK } from "./mods.js";
import { dealScenes, hearScene, stepScenes } from "./scenes.js";
import {
  board,
  paid,
  stepAim,
  stepDrums,
  stepFishes,
  stepHooks,
  stepPools,
  stepRallies,
  stepTremps,
  volley,
} from "./duels.js";
export { RULES, LEVELS, ahead, highY, threat, botInput };

/** Everything a car has in a race besides what it needs to drive (newCar). */
const inRace = (k, slot, skill, bot) => ({
  k,
  bot,
  skill,
  mem: {}, // what a computer driver remembers
  item: null,
  roll: 0,
  fuel: RULES.startFuel,
  poured: 0, // has been at the pumps of the station it is in
  urea: CARS[k].fuel === "diesel" ? 1 : null,
  smoke: 0,
  rest: 0, // seconds in which nobody can hurt it again
  cast: null,
  place: slot + 1,
  batt: 0, // part of a portion of fuel, from good driving
  usedItem: false,
  usedFuel: false,
  cars: null, // trailers
  inside: null, // swallowed by a black hole
  alt: 0,
  fall: 0,
  toss: 0,
  tempo: 1,
  cling: null,
  pearls: 0, // on the string of Pnina
  aim: null, // a ring that runs up the road, waiting for the second press
  rope: null, // hanging on another car …
  tow: null, // … or pulling one
  pool: null, // sharing a ride
  ...Object.fromEntries(TIMERS.map((t) => [t, 0])),
});

/** me = index in CARS of the person's car, or -1 when only computers race. grid = the order on the start line; solo = a bare track.
 *  Two people may drive the same car: then slot = which place on the grid is mine, and people = the places of all the people. mods = what was done to each car, by place;
 *  rivals = by place { skill, top, wait, rush } of computer drivers who are somebody (the story). */
export function newRace(
  T,
  {
    me = -1,
    seed = 1,
    level = "hard",
    grid,
    solo = false,
    people = null,
    bots = 7,
    slot = -1,
    mods = [],
    rivals = {},
  } = {},
) {
  const r = rng(seed);
  const L = LEVELS[level] || LEVELS.hard;
  const order = grid || FLEET.filter((i) => i !== me);
  if (!grid) {
    order.sort(() => r() - 0.5);
    order.length = me >= 0 ? Math.min(bots, order.length) : 8;
    if (me >= 0) order.splice(Math.ceil(order.length * 0.7), 0, me); // the person starts sixth of eight
  }
  const R = {
    T,
    r,
    L,
    F: FEEL,
    seed,
    t: 0,
    me: slot >= 0 ? slot : order.indexOf(me),
    hazards: [],
    shots: [],
    waves: [],
    marks: [],
    minis: [],
    portals: [],
    patrols: [],
    rallies: [],
    fishes: [],
    drums: [],
    tremps: [],
    hooks: [],
    calm: false,
    force: null, // the test ground, where nobody acts by himself
    mudT: 0,
    done: [],
    id: 0,
    own: null,
    host: true,
    inbox: [], // own: in a room, which cars this phone decides about (null = all); see sync.js
    out: [],
    road: [], // which ordinary vehicles are near the field right now, and where
  };
  R.cars = order.map((k, at) => {
    const who = rivals[at];
    const luck = clamp(L.skill + (r() - 0.5) * 0.3, 0.05, 1);
    const bot = at !== R.me && !people?.includes(at);
    const own = { mods: mods[at] ? clean(mods[at]) : STOCK, rival: who || null };
    return Object.assign(newCar(T, CARS[k], at), inRace(k, at, who?.skill ?? luck, bot), own);
  });
  R.leader = R.cars[0];
  R.act = makeActions(R);
  const rows = layCrates(R);
  layCans(R);
  const { list, works } = solo ? { list: [], works: null } : planTraffic(T, seed, rows);
  R.traffic = list;
  R.works = works;
  R.rounds = solo ? [] : planRounds(T, seed);
  Object.assign(R, solo ? { scenes: [], sky: [], solids: null } : dealScenes(T, seed));
  if (works) for (const b of R.cans) if (closed(works, b.s, b.d, 3)) Object.assign(b, T.on(b.s, -b.d));
  moveUrea(R);
  if (solo) {
    R.boxes = [];
    R.cans = [];
    R.urea = null;
    Object.assign(R.cars[0], { urea: null, fuel: 0 });
  }
  return R;
}

/** Rows of crates, one of each row golden. */
function layCrates(R) {
  const { T, r } = R;
  const every = 290;
  const rows = T.open
    ? Array.from({ length: Math.round(T.run / every) }, (_, i) => T.start + 130 + i * every).filter(
        (s) => s < T.goal - 120,
      )
    : T.def.land
      ? Array.from(
          { length: Math.round(T.len / (every * 1.2)) },
          (_, i, n = Math.round(T.len / (every * 1.2))) => ((i + 0.4) / n) * T.len,
        ) // a ring of real streets
      : [0.1, 0.34, 0.58, 0.83].map((f) => f * T.len);
  const across = T.def.half < 7 ? [-4, 0, 4] : [-5.4, -1.8, 1.8, 5.4];
  R.row = across.length;
  // on the other side of a divided street too: whoever goes there gives up nothing
  const all = [
    ...rows,
    ...T.cuts.flatMap((C) => {
      const n = C.avenue && !C.closed && C.len > 300 ? Math.max(1, Math.round(C.len / 420)) : 0;
      return Array.from({ length: n }, (_, i) => C.s0 + (C.len * (i + 0.52)) / n);
    }),
  ];
  const fit = (s) => (s > T.len ? T.at(s).half / T.def.half : 1);
  R.boxes = all.flatMap((s, row) => across.map((d, col) => ({ ...T.on(s, d * fit(s)), row, col, back: 0 })));
  R.gold = all.map(() => Math.floor(r() * across.length));
  if (T.glass)
    for (const b of R.boxes)
      if (b.s > T.glass.a - 20 && b.s < T.glass.b + 40) Object.assign(b, T.on(T.glass.a - 60, b.d)); // on the glass one looks at the view
  return rows;
}

/** Cans: petrol and diesel side by side (choose your line), and petrol alone in between, because more cars need it. */
function layCans(R) {
  const { T } = R;
  const wide = T.def.half / 8;
  const lots = T.open || T.def.land ? Math.round(T.run / 140) : 8;
  R.cans = [];
  for (let i = 0; i < lots; i++) {
    const s = T.start + ((i + 0.6) / lots) * T.run;
    const d = [4.6, -4.2, 2, -5, 5, -2][i % 6] * wide;
    R.cans.push({ ...T.on(s, d), kind: "petrol", back: 0 });
    if (i % 2 === 0) R.cans.push({ ...T.on(s + 3, -d), kind: "diesel", back: 0 });
  }
  // and on every long road of its own
  for (const C of T.cuts) {
    if (!C.avenue || C.closed || C.len < 700) continue;
    const n = Math.round(C.len / (C.fork ? 170 : 300));
    for (let i = 0; i < n; i++) {
      const s = C.s0 + ((i + 0.6) / n) * C.len;
      const d = [4.6, -4.2, 2, -5, 5, -2][i % 6] * wide;
      R.cans.push({ ...T.on(s, d), kind: "petrol", back: 0 });
      if (i % 2 === 0) R.cans.push({ ...T.on(s + 3, -d), kind: "diesel", back: 0 });
    }
  }
  if (T.glass)
    R.cans = R.cans.filter(
      (b) => !(b.s > T.edge - 10 && b.s < T.edge + 60) && !(b.s > T.glass.a && b.s < T.glass.b + 20),
    );
}

/** One step. input is the person's: { steer, drift, brake, fuel, item } (fuel and item count once per press). Returns [{ e, c, … }], c = index in R.cars. */
export function stepRace(R, input, F = FEEL) {
  const { cars, act } = R;
  R.F = F;
  R.T.extra = R.solids; // what this race put beside the road stops a car too
  R.out = [];
  R.t += DT;
  R.mudT = Math.max(0, R.mudT - DT);
  const byPlace = (a, b) => (cars[a].doneAt ?? 1e9) - (cars[b].doneAt ?? 1e9) || cars[b].prog - cars[a].prog || a - b;
  R.rank = cars.map((_, i) => i).sort(byPlace);
  R.rank.forEach((i, k) => {
    if (k + 1 < cars[i].place && act.own(i)) act.trick(i, "pass");
    cars[i].place = k + 1;
  });
  R.leader = cars[R.rank[0]];
  const people = cars.filter((c) => !c.bot && !c.done);
  const person = people.length ? people.reduce((a, c) => a + c.prog, 0) / people.length : null;

  hearOthers(R);
  nearbyTraffic(R);
  cars.forEach((c, i) => {
    if (!act.own(i)) puppet(R, c, i);
    else if (c.inside) comeOut(R, c, i);
    else stepOwn(R, c, i, input, person);
  });
  pushApart(R);
  stepShots(R);
  stepWaves(R);
  stepMarks(R);
  stepMinis(R);
  stepPatrols(R);
  stepPortals(R);
  stepBoxes(R);
  stepCans(R);
  stepPumps(R);
  stepLanes(R);
  stepHazards(R);
  stepRallies(R);
  stepFishes(R);
  stepDrums(R);
  stepTremps(R);
  stepHooks(R);
  stepPools(R);
  stepScenes(R);
  if (R.road.length) meetTraffic(R);
  if (R.rounds.length) meetRounds(R);
  if (R.works) meetWorks(R);
  if (R.T.high) playToys(R);
  return R.out;
}

/** The toy track: strips that throw a car on, and stars to collect, each a little fuel. */
function playToys(R) {
  const { T, cars, act, F } = R;
  R.stars ||= T.stars.map(() => 0);
  R.stars.forEach((t, k) => t > 0 && (R.stars[k] = Math.max(0, t - DT)));
  cars.forEach((c, i) => {
    if (!act.own(i) || c.done) return;
    for (const p of T.pads) {
      const u = c.s - p.s;
      if (u < -2 || u > p.long || c.air > 0.5) continue;
      if (c.boost < 0.6) act.say("pad", i);
      push(c, 1.42, 0.85);
    }
    T.stars.forEach((o, k) => {
      if (R.stars[k] || Math.abs(o.s - c.s) > 6 || !near(c, o, 2.6) || Math.abs(highY(c, F) + 0.7 - o.h) > 4) return;
      R.stars[k] = 9;
      act.style(i, 0.12);
      act.say("star", i, { k });
    });
    if (T.gates.length) passGates(R, c, i);
  });
}

/** What happened on the other phones. */
function hearOthers(R) {
  const { cars, act, F } = R;
  for (const e of R.inbox.splice(0)) {
    const c = cars[e.c];
    if (!c) continue;
    if (e.e === "swapask") {
      const f = act.own(e.k) && act.swapped(e.k, e.c, e.f);
      if (f) act.say("swapok", e.k, { to: e.c, f });
      continue;
    }
    if (e.e === "swapok") {
      if (act.own(e.to)) act.arrive(e.to, e.to, e.f);
      continue;
    }
    if (act.own(e.c)) continue;
    if (e.f) Object.assign(c, e.f, { err: null });
    R.out.push({ ...e, net: true });
    if (e.e === "perfect" && e.back) act.returnTo(e.by, e.why, e.c);
    if (e.e === "down") stomp(R, e, e.c);
    hearDuel(R, e);
    hearScene(R, e);
    if (e.e === "finish" && !R.done.includes(e.c)) {
      c.done = true;
      c.doneAt = e.t;
      R.done.push(e.c);
    }
  }
}
/** What became of a rally, a drum, a hitch-hiker, a rope or a shared ride on the phone that decided it. */
function hearDuel(R, e) {
  const find = (list) => list.find((o) => o.id === e.id);
  if (e.e === "volley") {
    const m = find(R.rallies);
    if (m && m.n < e.n) volley(m);
  }
  if (e.e === "drum") {
    const p = find(R.drums)?.pads[e.k];
    if (p) p.gone = true;
  }
  if (e.e === "pickup") {
    const h = find(R.tremps);
    if (h) board(R, h, e.c);
  }
  if (e.e === "dropoff" || e.e === "bail") {
    const h = find(R.tremps);
    if (h) h.life = 0;
  }
  if (e.e === "cut" && R.act.own(e.by)) R.cars[e.by].rope = null;
  if (e.e === "pooled") paid(R, e.k);
  if (e.e === "hit" && e.why === "matkot") R.rallies = R.rallies.filter((m) => m.to !== e.c);
}
/** Coming down from the road of light onto somebody. */
const stomp = (R, at, i) =>
  R.cars.forEach((o, k) => {
    if (k !== i && highY(o, R.F) < 1 && near(o, at, 3)) R.act.strike(k, "stomp", i);
  });

/** Swallowed by the black hole: on the way out of the boot of the car that opened it. */
function carry(R, c) {
  const V = RULES.vortex;
  const u = R.cars[c.inside.by];
  R.act.seat(c, u.s - V.back, c.inside.d, u.prog - V.back);
  c.v = u.v;
  c.t += DT;
  c.safe = 1.2;
  c.inside.t -= DT;
  return u;
}
function comeOut(R, c, i) {
  const u = carry(R, c);
  if (c.inside.t > 0) return;
  c.inside = null;
  c.v = Math.max(24, u.v * 0.95);
  R.act.say("out", i, { x: c.x, z: c.z });
}

/** How high a car is, for every reason but a jump. Returns "land" or "down" when it has just come down. */
function height(c) {
  const Q = RULES.quake;
  if (c.leap > 0) {
    const u = 1 - c.leap / Q.air;
    c.alt = Q.high * 4 * u * (1 - u);
    if (c.leap > DT) return "";
    c.leap = c.alt = 0;
    return "land";
  }
  if (c.toss > 0) {
    c.toss = Math.max(0, c.toss - DT * c.tempo);
    c.alt = 3 * Math.sin((c.toss / Q.lift) * Math.PI);
  } else if (c.skyway > 0) {
    c.alt += (RULES.skyway.high - c.alt) * Math.min(1, DT * 5);
    c.fall = 0;
  } else if (c.alt > 0) {
    c.fall += 24 * DT;
    c.alt = Math.max(0, c.alt - c.fall * DT);
    if (c.alt) return "";
    c.fall = 0;
    return "down";
  }
  return "";
}

/** A car of another phone: it goes on as it was last seen (sync.js puts it right whenever news arrive), and nothing is decided about it here. */
function puppet(R, c, i) {
  for (const t of TIMERS) if (c[t] > 0) c[t] = Math.max(0, c[t] - DT);
  if (c.cast) c.cast.t = Math.max(0, c.cast.t - DT);
  if (c.roll > 0) c.roll -= DT;
  if (c.inside) {
    if (c.inside.t > DT) carry(R, c);
    return;
  }
  height(c);
  stepCar(c, c.q || {}, R.T, R.F, DT * c.tempo);
  c.done = c.doneAt !== undefined;
  if (c.cars) R.act.tow(i);
}

/** Extra speed for a moment. */
const push = (c, k, time = DT * 2) => {
  c.boost = Math.max(c.boost, time);
  c.bk = Math.max(c.bk, k);
};

/** A car this phone decides about, driven by a person or by the computer. */
function stepOwn(R, c, i, input, person) {
  const { T, F, act, L } = R;
  const auto = c.bot || c.done || R.auto;
  let q = auto ? botInput(R, i) : input;
  if (c.skyway > 0) {
    // on the road of light the button means: come down now
    if (!auto && input.drift && !c.held && c.skyway < RULES.skyway.time - 0.5) c.skyway = 0.01;
    c.held = !!(!auto && input.drift);
    q = { ...q, drift: c.held, brake: false };
  }
  if (c.leap > 0 || c.alt > 0.3) q = { ...q, drift: c.held };
  if (R.calm && i === R.me && input.drift) q = { ...q, drift: true }; // on the test ground the computer steers and you only jump
  c.rest = Math.max(0, c.rest - DT);
  if (!c.off) startWell(R, c, i, q, auto);
  c.tempo = c.slowed > 0 ? RULES.slowmo.tempo : 1;

  // how fast it may be
  c.band = 1;
  if (c.bot && person !== null && !c.done) {
    const g = clamp((person - c.prog) / 140, -1, 1);
    const B = c.rival ? { ...L, ...c.rival } : L;
    c.band = B.top * (1 + (g < 0 ? g * B.wait : g * B.rush));
  }
  slipstream(R, c, i);
  if (c.mud > 0) c.band *= RULES.mudTop;
  if (c.cling) c.band *= RULES.swarm.slow;
  if (c.tow && (c.tow.t -= DT) <= 0) c.tow = null;
  if (c.tow) c.band *= RULES.rope.drag;
  if (c.bot) c.band *= together(R, c, i);

  // the buttons
  if ((q.item && !c.usedItem) || R.force === i) {
    if (R.force === i) R.force = null;
    if (!act.again(i)) act.use(i);
  }
  stepAim(R, c, i);
  if (q.fuel && !c.usedFuel) act.burn(i);
  c.usedItem = !!q.item;
  c.usedFuel = !!q.fuel;

  for (const t of TIMERS) {
    if (c[t] <= 0) continue;
    c[t] = Math.max(0, c[t] - DT);
    if (!c[t] && t !== "nitro" && t !== "mud") act.say("over", i, { item: t });
    if (t === "show" && !c.show) act.snap(i);
  }
  if (c.leap > 0) push(c, RULES.quake.top);
  if (c.train > 0) push(c, 1.1);
  if (c.slowmo > 0) push(c, 1.06);
  if (c.skyway > 0) skyway(R, c, i);
  if (c.bot && c.show > 0 && (c.mem.show = (c.mem.show || 0) + DT) > 2.4 - c.skill * 0.9) {
    c.mem.show = 0;
    act.trick(i, "own" + Math.floor(R.t)); // a computer driver has its ways
  }
  const down = height(c);
  if (down) act.say(down, i, { x: c.x, z: c.z });
  if (down === "land") act.wave("quake", c, i);
  if (down === "down") stomp(R, c, i);
  if (c.roll > 0) {
    c.roll -= DT;
    if (c.roll <= 0) act.say("item", i);
  }

  // drive
  if (R.own)
    c.in = { steer: q.steer || 0, drift: !!q.drift, brake: !!q.brake, ...(q.gas === undefined ? {} : { gas: q.gas }) };
  const was = c.prog;
  for (const e of stepCar(c, q, T, F, DT * c.tempo)) {
    act.say(e, i, e === "finish" ? { t: R.t } : undefined);
    if (e === "hop") act.trick(i, "jump");
    if (e === "charge1") act.trick(i, "slide");
    if (e === "boost2") act.style(i, RULES.style.slide);
    if (e === "hop" && c.cling && ++c.cling.shook >= 2) {
      act.say("shaken", i, { by: c.cling.by });
      c.cling = null;
    }
    if (e === "hop" && c.tow) c.tow.shook++;
    if (e === "finish") {
      c.doneAt = R.t;
      R.done.push(i);
      if (c.cars) act.loose(i);
    }
  }
  if (c.cling) clung(R, c, i);
  if (c.cast) castSwap(R, c, i);
  if (c.cars) {
    act.tow(i);
    if (c.train <= 0) act.loose(i);
  }
  if (c.spec.battery && c.drift) act.style(i, DT / RULES.battery);
  if (c.urea !== null && !c.done) {
    c.urea = Math.max(0, c.urea - Math.max(0, c.prog - was) / (RULES.urea * T.part));
    const level = c.urea <= 0 ? 2 : c.urea < RULES.ureaLow ? 1 : 0;
    if (level > c.smoke) act.say("smoke", i, { level });
    c.smoke = level;
  }
}

/** A computer driver who shares a ride waits for the other one, or hurries after him. */
function together(R, c, i) {
  const k = c.pool ? c.pool.k : R.cars.findIndex((o) => o.pool?.k === i);
  if (k < 0) return 1;
  const q = ahead(R.T, c.s, R.cars[k].s);
  return q < -5 ? 0.9 : q > 5 ? 1.05 : 1;
}

/** Pressing the button right after "go" is a perfect start; holding it down before that gives nothing. */
function startWell(R, c, i, q, auto) {
  if (R.t > RULES.start || c.prog > 12) {
    c.off = true;
    return;
  }
  if (auto) {
    c.mem.start ??= R.r() < 0.1 + c.skill * 0.6 ? 0.1 + R.r() * 0.25 : 9;
    if (R.t < c.mem.start) return;
  } else {
    const down = !!q.drift;
    const fresh = down && !c.held && R.t > DT * 1.5;
    c.held = down;
    if (!fresh) return;
  }
  c.off = true;
  push(c, 1.2, 1.1);
  R.act.say("start", i);
}

/** Right behind another car the air is thinner; whoever stays there long enough and then pulls out gets a push. */
function slipstream(R, c, i) {
  const { T, cars, act } = R;
  const G = RULES.sling;
  const some = (f) => cars.some((o) => o !== c && f(ahead(T, c.s, o.s), Math.abs(o.d - c.d)));
  c.draft = !c.done && c.v > 15 && some((q, aside) => q > 4 && q < 17 && aside < 2.2);
  if (c.draft) c.band += RULES.draft;
  const clean = c.hit <= 0 && !c.rug;
  if (c.draft && clean) {
    c.sling = Math.min(G.charge, (c.sling || 0) + DT);
    c.free = 0;
    return;
  }
  if (!c.sling) return;
  if (c.sling >= G.charge && clean && c.v > 15 && some((q, aside) => q > -2 && q < 19 && aside >= 1.9)) {
    push(c, G.top, G.time);
    c.sling = 0;
    act.say("sling", i);
    act.trick(i, "sling");
  } else if ((c.free = (c.free || 0) + DT) > G.keep) c.sling = 0;
}

/** On Highway 6: over everybody, with rails at the sides, and a push for every toll gate that is hit in the middle. */
function skyway(R, c, i) {
  const { T, act } = R;
  const S = RULES.skyway;
  push(c, S.top);
  const rail = T.def.half - 1.1;
  if (Math.abs(c.d) > rail) {
    const p = T.at(c.s);
    const over = Math.abs(c.d) - rail;
    c.x -= p.rx * Math.sign(c.d) * over;
    c.z -= p.rz * Math.sign(c.d) * over;
    c.mv += angDiff(p.th, c.mv) * 0.3;
    c.th += angDiff(p.th, c.th) * 0.3;
  }
  const gate = tollGate(T, c.toll ?? c.s + 12);
  if (ahead(T, c.s, gate.s) > 0) return;
  if (Math.abs(c.d - gate.d) < S.gate) {
    push(c, S.paidTop, S.paid);
    act.say("toll", i, { x: c.x, z: c.z });
  }
  c.toll = gate.s + 1;
}

/** A small Bruno hangs on: it drags to one side and drinks from the tank, for the one who sent it. */
function clung(R, c, i) {
  const { T, act, cars } = R;
  const p = T.at(c.s);
  const drag = c.cling.side * RULES.swarm.drag * 6 * DT;
  c.kx += p.rx * drag;
  c.kz += p.rz * drag;
  c.cling.sip = (c.cling.sip ?? RULES.swarm.steal) - DT;
  if (c.cling.sip <= 0) {
    c.cling.sip = RULES.swarm.steal;
    if (c.fuel >= 1) {
      c.fuel--;
      const u = cars[c.cling.by];
      if (act.own(c.cling.by)) u.fuel = Math.min(RULES.tank, u.fuel + 1);
      act.say("sip", i, { by: c.cling.by });
    }
  }
  if ((c.cling.t -= DT) <= 0 || c.done) c.cling = null;
}

function castSwap(R, c, i) {
  const { act, cars } = R;
  const { k } = c.cast;
  c.cast.t -= DT;
  if (cars[k].done || c.hit > 0) c.cast = null;
  else if (c.cast.t <= 0) {
    c.cast = null;
    if (!act.own(k)) return act.say("swapask", i, { k, f: act.spot(c) });
    const there = act.swapped(k, i, act.spot(c));
    if (there) act.arrive(i, i, there);
  }
}

/** Cars push each other apart; the lighter one gives way. Each car is three circles in a row. */
function pushApart(R) {
  const { cars, act, F } = R;
  for (let a = 0; a < cars.length; a++)
    for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a];
      const B = cars[b];
      if (A.inside || B.inside || Math.abs(A.x - B.x) > 5 || Math.abs(A.z - B.z) > 5) continue;
      if (Math.abs(highY(A, F) - highY(B, F)) > 0.8) continue;
      if (R.T.high && Math.abs(R.T.high(A.s) - R.T.high(B.s)) > 4) continue; // one drives above the other
      const [la, wa] = A.spec.size;
      const [lb, wb] = B.spec.size;
      const ra = wa / 2;
      const rb = wb / 2;
      let best = 0;
      let nx = 0;
      let nz = 0;
      for (const u of [-1, 0, 1])
        for (const w of [-1, 0, 1]) {
          const dx = A.x + Math.sin(A.th) * u * (la / 2 - ra) - B.x - Math.sin(B.th) * w * (lb / 2 - rb);
          const dz = A.z + Math.cos(A.th) * u * (la / 2 - ra) - B.z - Math.cos(B.th) * w * (lb / 2 - rb);
          const q = Math.hypot(dx, dz) || 0.01;
          const over = ra + rb - q;
          if (over > best) {
            best = over;
            nx = dx / q;
            nz = dz / q;
          }
        }
      if (!best) continue;
      const ma = 2 + A.spec.weight;
      const mb = 2 + B.spec.weight;
      const va = [Math.sin(A.mv) * A.v, Math.cos(A.mv) * A.v];
      const vb = [Math.sin(B.mv) * B.v, Math.cos(B.mv) * B.v];
      const close = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * nz;
      for (const [C, s, m, k] of [
        [A, 1, mb / (ma + mb), a],
        [B, -1, ma / (ma + mb), b],
      ]) {
        if (!act.own(k)) continue;
        C.x += nx * s * best * m;
        C.z += nz * s * best * m;
        if (close <= 0) continue;
        const p = (close * 0.7 + 1.5) * m * 2 * s;
        C.v = clamp(C.v + (nx * Math.sin(C.mv) + nz * Math.cos(C.mv)) * p * 0.6, 0, 60);
        C.kx += nx * p * 0.8;
        C.kz += nz * p * 0.8;
      }
      if (close > 3 && !(A.knock > 0)) {
        const at = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 };
        act.say("knock", a, { o: b, f: close, ...at });
        act.say("knock", b, { o: a, f: close, ...(act.own(a) ? {} : at) });
        A.knock = B.knock = 0.4;
      }
    }
}

// ---------- ordinary traffic ----------
function nearbyTraffic(R) {
  if (!R.traffic.length) return;
  let low = 1e9;
  let high = -1e9;
  for (const c of R.cars) {
    if (c.done) continue;
    const s = R.T.flat(c.s);
    low = Math.min(low, s);
    high = Math.max(high, s);
  }
  R.road = [];
  const { flat } = R.T;
  for (const v of R.traffic)
    if (Math.max(flat(v.a), flat(v.b)) > low - 30 && Math.min(flat(v.a), flat(v.b)) < high + 140)
      R.road.push([v, vehicleAt(v, R.t)]);
}

/** It does not give way. Past it with a hand's width of air = a short push. */
function meetTraffic(R) {
  const { T, cars, act, F } = R;
  cars.forEach((c, i) => {
    if (!act.own(i) || c.done || c.inside) return;
    const y = highY(c, F);
    for (const [v, o] of R.road) {
      if (Math.abs(o.s - c.s) > 16) continue;
      const p = T.at(c.s);
      if (y < (v.kind === "bus" ? 2.6 : 1.5) && touching(c, v, o)) {
        const push = (Math.sign(c.d - o.d) || 1) * 26 * DT * 6;
        c.kx += p.rx * push;
        c.kz += p.rz * push;
        if (act.strike(i, "traffic")) {
          c.v *= 0.75;
          c.met = v.id;
        }
        continue;
      }
      const past = v.dir < 0 && o.v > 5 ? c.s - o.s : -1;
      if (past <= 0 || past >= 3 || c.met === v.id) continue;
      c.met = v.id;
      const air = Math.abs(o.d - c.d) - v.wide / 2 - c.spec.size[1] / 2;
      if (y < 1 && c.v > 20 && c.hit <= 0 && c.safe <= 0 && air < TRAFFIC.close) {
        push(c, TRAFFIC.closeTop, TRAFFIC.closeTime);
        act.style(i, RULES.style.close);
        act.say("close", i, { v: v.id });
        act.trick(i, "close");
      }
    }
  });
}

/** Whoever keeps going round a roundabout. */
function meetRounds(R) {
  const { cars, act, F } = R;
  for (const v of R.rounds) {
    const o = roundAt(v, R.t);
    cars.forEach((c, i) => {
      if (!act.own(i) || c.done || c.inside || highY(c, F) > 1.5 || !near(c, o, 2.7)) return;
      const q = Math.hypot(c.x - o.x, c.z - o.z) || 1;
      c.kx += ((c.x - o.x) / q) * 2.6;
      c.kz += ((c.z - o.z) / q) * 2.6;
      if (act.strike(i, "traffic")) c.v *= 0.75;
    });
  }
}

/** Roadworks: the barriers are solid; whoever is behind them by some trick is pushed out. */
function meetWorks(R) {
  const { T, cars, act, F } = R;
  const w = R.works;
  cars.forEach((c, i) => {
    if (!act.own(i) || c.done || c.inside || c.skyway > 0 || highY(c, F) > 1.2 || c.s < w.a - 1.6 || c.s > w.b) return;
    if (Math.abs(c.d) > T.def.half + 1.5) return; // round it through the field
    const over = (c.d - w.edge) * w.side + c.spec.size[1] / 2;
    if (over <= 0) return;
    const p = T.at(c.s);
    const m = Math.min(over, 0.24);
    if (c.s < w.a + 2 && over > 0.5 && c.v > 9) {
      act.strike(i, "works");
      c.v = Math.min(c.v, 13);
    } else if (over < 0.6 && c.bump <= 0 && Math.abs(Math.sin(angDiff(c.mv, p.th))) * c.v > 4) {
      act.say("bump", i);
      c.bump = 0.35;
      c.v *= 0.85;
    }
    c.x -= p.rx * w.side * m;
    c.z -= p.rz * w.side * m;
    if (c.s < w.a + 1) {
      c.x -= p.tx * Math.max(0, c.v * DT);
      c.z -= p.tz * Math.max(0, c.v * DT);
    }
  });
}
