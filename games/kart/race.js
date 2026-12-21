// A whole race as pure code: eight cars, the computer drivers, items, fuel and urea. No DOM, no clock; chance comes from a seed.
// Every effect is applied by the car it happens to, so in multiplayer each phone can run this for its own cars (design doc D2, D3).
import { angDiff } from "./track.js";
import { CARS, FEEL, DT, newCar, stepCar, hopY } from "./sim.js";
import { ITEMS, POWERS, SPECIALS } from "./powers.js";
import { TRAFFIC, planTraffic, vehicleAt, touching, closed } from "./traffic.js";
export { ITEMS, POWERS, SPECIALS };

/** Every number of items and fuel in one place (owner: "wild", and most powers need timing or aim). */
export const RULES = {
  spin: 1.15,
  safe: 1.6, // seconds lost to a hit, seconds of protection after it
  boxBack: 4,
  boxBackLast: 2, // seconds until a crate returns; faster once someone is on the last lap
  roll: 0.9, // seconds the item wheel turns
  shield: 3,
  perfect: 0.45, // the shield's life; raised this shortly before the hit, it throws the hit back
  mud: 3.4,
  mudV: 40,
  mudLife: 1.9,
  mudTop: 0.86,
  splash: 5,
  hole: 40,
  cam: 25,
  camTop: 35.6,
  camSlow: 1.6, // = 128 km/h: plain driving and a slipstream pass, a boost does not
  tractor: 14,
  tractorV: 9,
  tractorLead: 55,
  cast: 1,
  castFar: 90, // car swap: seconds until it happens, and how far ahead it reaches
  // the eight special powers
  swarm: { n: 5, v: 64, life: 7, cling: 4.5, slow: 0.72, drag: 2.6 },
  quake: { air: 1.2, top: 1.4, high: 9, v: 46, reach: 45, lift: 1.1 },
  slowmo: { v: 130, reach: 150, time: 2.6, tempo: 0.45 },
  vortex: { lead: 50, life: 5, pull: 13, eat: 3, back: 9, carry: 0.85 },
  skyway: { time: 4.2, high: 4, top: 1.35 },
  portal: { lead: 38, life: 3, wide: 3.3, jump: 110 },
  train: { time: 7, n: 3, roll: 9, spread: 0.68 },
  barrage: { open: 0.8, n: 7, reach: 160, first: 1.3, gap: 0.2, hit: 3.3 },
  tank: 3,
  startFuel: 1,
  canBack: 1.6,
  draft: 0.05, // extra speed right behind another car
  sling: { charge: 1.1, time: 0.95, top: 1.24, keep: 0.5 }, // after that long in its wind shadow, pulling out to pass gives a push; keep = how long the charge lasts outside
  petrol: { time: 1.0, top: 1.44 },
  diesel: { time: 1.9, top: 1.35 }, // one portion of boost
  battery: 11, // seconds of drifting that give the plug-in hybrid one portion
  help: { from: 30, full: 200, gold: 0.5, tank: 2, burn: 0.6 }, // who is far behind the leader (metres: from … full): chance of the own power in any crate, more jerrycans, longer boosts
  urea: 1.5,
  ureaLow: 0.3, // laps a full tank lasts; below this share the smoke starts
};
/** Computer drivers: skill, top speed, how much they wait for you when ahead and hurry when behind, how often they use items. */
export const LEVELS = {
  easy: { name: "קל", skill: 0.2, top: 0.93, wait: 0.13, rush: 0.01, act: 0.4 },
  mid: { name: "בינוני", skill: 0.42, top: 0.965, wait: 0.1, rush: 0.035, act: 0.7 },
  hard: { name: "קשה", skill: 0.65, top: 1, wait: 0.06, rush: 0.06, act: 1 },
  wild: { name: "מטורף", skill: 0.95, top: 1.015, wait: 0.025, rush: 0.08, act: 1.5 },
};
const ODDS = [
  // by place: first, 2–4, 5–8
  { hole: 5, cam: 3, shield: 3 },
  { hole: 2.5, cam: 2.5, shield: 2.5, mud: 4 },
  { tank: 4, mud: 4, tractor: 2.5, swap: 2.5, shield: 1 },
];
const rng = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** How far b is ahead of a along the track; on a closed one -len/2 … len/2. */
export const ahead = (T, a, b) => {
  if (T.open) return T.gap(a, b);
  const d = (((b - a) % T.len) + T.len) % T.len;
  return d > T.len / 2 ? d - T.len : d;
};
const TIMERS = ["shield", "mud", "nitro", "leap", "slowmo", "slowed", "skyway", "train"];
/** Height above the road, whatever the reason: a jump, a leap, the road of light, thrown up by a shock wave. */
export const highY = (c, F) => hopY(c, F) + (c.alt || 0);

/** me = index in CARS of the person's car, or -1 when only computers race. grid = the order on the start line; solo = a bare track, without items and cans. */
export function newRace(T, { me = -1, seed = 1, level = "hard", grid, solo = false, people = [], bots = 7 } = {}) {
  const r = rng(seed),
    wide = T.def.half / 8,
    L = LEVELS[level] || LEVELS.hard,
    order =
      grid ||
      CARS.map((_, i) => i)
        .filter((i) => i !== me)
        .sort(() => r() - 0.5)
        .slice(0, me >= 0 ? bots : 8);
  if (me >= 0 && !grid) order.splice(Math.ceil(order.length * 0.7), 0, me); // the person starts sixth of eight
  const R = {
    T,
    r,
    L,
    t: 0,
    me: order.indexOf(me),
    hazards: [],
    shots: [],
    waves: [],
    marks: [],
    minis: [],
    portals: [],
    calm: false,
    force: null, // calm + force: the test ground, where nobody acts by himself
    mudT: 0,
    done: [],
    id: 0,
    own: null,
    host: true,
    inbox: [],
  }; // own: in a room, which cars this phone decides about (null = all); see sync.js
  R.cars = order.map((k, slot) =>
    Object.assign(newCar(T, CARS[k], slot), {
      k,
      bot: k !== me && !people.includes(k),
      skill: clamp(L.skill + (r() - 0.5) * 0.3, 0.05, 1),
      mem: {},
      item: null,
      roll: 0,
      fuel: RULES.startFuel,
      urea: CARS[k].fuel === "diesel" ? 1 : null,
      smoke: 0,
      cast: null,
      place: slot + 1,
      batt: 0,
      usedItem: false,
      usedFuel: false,
      cars: null,
      inside: null,
      alt: 0,
      fall: 0,
      toss: 0,
      tempo: 1,
      cling: null,
      ...Object.fromEntries(TIMERS.map((t) => [t, 0])),
    }),
  );
  const rows = T.open
      ? Array.from({ length: Math.round(T.run / 290) }, (_, i) => T.start + 130 + i * 290).filter(
          (s) => s < T.goal - 120,
        )
      : [0.1, 0.34, 0.58, 0.83].map((f) => f * T.len),
    lots = T.open ? Math.round(T.run / 140) : 8;
  R.boxes = [];
  R.gold = [];
  rows.forEach((s, row) => {
    const at = T.def.half < 7 ? [-4, 0, 4] : [-5.4, -1.8, 1.8, 5.4];
    R.row = at.length;
    R.gold.push(Math.floor(r() * at.length));
    at.forEach((d, col) => R.boxes.push({ ...T.on(s, d), row, col, back: 0 }));
  });
  // cans: petrol and diesel side by side (choose your line), and petrol alone in between, because more cars need it
  R.cans = [];
  for (let i = 0; i < lots; i++) {
    const s = T.start + ((i + 0.6) / lots) * T.run,
      d = [4.6, -4.2, 2, -5, 5, -2][i % 6] * wide;
    R.cans.push({ ...T.on(s, d), kind: "petrol", back: 0 });
    if (i % 2 === 0) R.cans.push({ ...T.on(s + 3, -d), kind: "diesel", back: 0 });
  }
  R.seed = seed;
  Object.assign(
    R,
    solo ? { traffic: [], works: null } : (({ list, works }) => ({ traffic: list, works }))(planTraffic(T, seed, rows)),
  );
  R.road = []; // ordinary traffic; R.road = who is near the field right now, and where
  if (R.works) for (const b of R.cans) if (closed(R.works, b.s, b.d, 3)) Object.assign(b, T.on(b.s, -b.d));
  moveUrea(R);
  if (solo) {
    R.boxes = [];
    R.cans = [];
    R.urea = null;
    R.cars[0].urea = null;
    R.cars[0].fuel = 0;
  }
  return R;
}
function moveUrea(R) {
  if (R.T.open) {
    const T = R.T,
      front = Math.max(0, ...R.cars.filter((c) => !c.done).map((c) => c.prog)),
      f = Math.min(T.run - 60, front + 170 + R.r() * 260);
    R.urea = { ...T.on(T.start + f, (R.r() * 2 - 1) * 0.62 * R.T.def.half), f, kind: "urea", back: 0 };
    if (closed(R.works, R.urea.s, R.urea.d, 3)) Object.assign(R.urea, T.on(R.urea.s, -R.works.side * 3));
    return;
  } // always somewhere before the leader
  const f = [0.05, 0.22, 0.4, 0.53, 0.7, 0.92],
    was = R.urea ? R.urea.f : -1;
  let f2;
  do f2 = f[Math.floor(R.r() * f.length)];
  while (f2 === was);
  R.urea = { ...R.T.on(f2 * R.T.len, (R.r() * 2 - 1) * 0.62 * R.T.def.half), f: f2, kind: "urea", back: 2 };
}

/** Something is about to happen to car i: its kind, the seconds left and whether a jump helps; or null. The HUD warns with it, computer drivers react to it. */
export function threat(R, i) {
  const c = R.cars[i];
  let best = null;
  const put = (kind, t, jump) => {
    if (t > 0 && (!best || t < best.t)) best = { kind, t, jump };
  };
  for (const h of R.shots) {
    const q = ahead(R.T, h.s, c.s),
      rel = h.v - c.v;
    if (q > 0 && rel > 1 && h.by !== i && q < 45 && Math.abs(h.d - c.d) < 2.6) put("mud", q / rel, true);
  }
  R.cars.forEach((o) => {
    if (o.cast && o.cast.k === i) put("swap", o.cast.t, true);
  });
  for (const w of R.waves)
    if (w.by !== i && !w.seen.includes(i) && reaches(R, w, c)) put(w.kind, (dist(c, w) - w.r) / w.v, true);
  for (const m of R.marks)
    if (
      m.x !== undefined &&
      m.by !== i &&
      Math.abs(c.s + c.v * m.t - m.s) % R.T.len < 6 &&
      Math.abs(c.d - m.d) < RULES.barrage.hit
    )
      put("rocket", m.t, true);
  for (const m of R.minis)
    if (!m.on && m.k === i) {
      const q = Math.abs(ahead(R.T, m.s, c.s));
      if (q < 40) put("swarm", q / Math.max(8, Math.abs(m.v - c.v)), true);
    }
  for (const h of R.hazards)
    if (h.by !== i) {
      const q = ahead(R.T, c.s, h.s);
      if (q > 0 && c.v > 5) {
        if (h.kind === "vortex" && q < 60) put("vortex", q / c.v, false);
        if (h.kind === "cam" && c.v > RULES.camTop && q < 45 && !h.seen.includes(i)) put("cam", q / c.v, false);
      }
    }
  if (!c.done)
    for (const [v, o] of R.road) {
      const q = o.s - c.s,
        rel = c.v - o.v * v.dir;
      if (o.v > 1 && q > 0 && rel > 4 && q / rel < 1.5 && Math.abs(o.d - c.d) < v.wide / 2 + 1)
        put("traffic", q / rel, false);
    }
  if (R.works && !c.done) {
    const w = R.works,
      q = w.a - c.s;
    if (q > 0 && q < 75 && c.v > 8 && (c.d - w.edge) * w.side > -1) put("works", q / c.v, false);
  }
  return best && best.t < 3 ? best : null;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const reaches = (R, w, c) => dist(c, w) < w.reach && Math.abs(ahead(R.T, w.s, c.s)) < w.reach * 1.5; // not over the fields to another stretch

/** One step. input is the person's: { steer, drift, brake, fuel, item } (fuel and item count once per press). Returns [{ e, c, … }], c = index in R.cars. */
export function stepRace(R, input, F = FEEL) {
  const { T, cars, r, L } = R,
    out = [],
    own = (i) => !R.own || R.own[i],
    say = (e, c, o) => {
      if (own(c) || e === "boom" || e === "box") out.push({ e, c, ...o });
    };
  R.t += DT;
  R.mudT = Math.max(0, R.mudT - DT);
  const rank = cars
    .map((c, i) => i)
    .sort((a, b) => (cars[a].doneAt ?? 1e9) - (cars[b].doneAt ?? 1e9) || cars[b].prog - cars[a].prog || a - b);
  rank.forEach((i, k) => (cars[i].place = k + 1));
  const leader = cars[rank[0]],
    last = T.open ? cars.some((c) => c.prog > T.run * 0.7) : cars.some((c) => c.lap >= T.laps),
    people = cars.filter((c) => !c.bot && !c.done),
    person = people.length ? { prog: people.reduce((a, c) => a + c.prog, 0) / people.length } : null;

  /** 0 … 1: how far car i is behind the leader. The crates and the fuel help with it, the car itself is never faster. */
  const need = (i) => clamp((leader.prog - cars[i].prog - RULES.help.from) / (RULES.help.full - RULES.help.from), 0, 1);
  const spin = (i, why, by) => {
    const c = cars[i];
    if (!own(i) || c.hit > 0 || c.safe > 0 || c.done) return false;
    c.hit = RULES.spin;
    c.safe = RULES.spin + RULES.safe;
    c.boost = c.nitro = 0;
    c.drift = 0;
    c.charge = 0;
    c.level = 0;
    c.cast = null;
    say("hit", i, { why, by });
    return true;
  };
  /** Does something stop this attack? Decided by the car it would happen to. back = may be thrown back at the sender. */
  const guarded = (i, why, by, back = true) => {
    if (!own(i)) return true;
    const c = cars[i];
    if (c.safe > 0 || c.hit > 0 || c.done) return true;
    if (c.shield <= 0) return false;
    const perfect = c.shield > RULES.shield - RULES.perfect;
    c.shield = 0;
    c.safe = 0.8;
    say(perfect ? "perfect" : "saved", i, { why, by, back: perfect && back });
    if (perfect && back && cars[by] && by !== i) {
      if (why === "mud") muddy(by, i, true);
      else spin(by, "back", i);
    }
    return true;
  };
  const strike = (i, why, by) => !guarded(i, why, by) && spin(i, why, by);
  const muddy = (i, by, back = false) => {
    if (!own(i)) return;
    const c = cars[i];
    c.mud = RULES.mud;
    c.boost = c.nitro = 0;
    say("mud", i, { by, back });
    if (i === R.me) R.mudT = 8;
  };
  const use = (i) => {
    const c = cars[i],
      it = c.item;
    if (!it || c.roll > 0 || c.hit > 0 || c.cast) return;
    c.item = null;
    const no = () => {
      c.item = it;
      say("no", i, { item: it });
    };
    if (it === "swap") {
      const k = rank[c.place - 2];
      if (k === undefined || cars[k].done || cars[k].prog - c.prog > RULES.castFar) return no();
      c.cast = { t: RULES.cast, k };
    }
    if (it === "mud") {
      const off = angDiff(c.mv, T.at(c.s).th);
      R.shots.push({
        kind: "mud",
        id: ++R.id,
        by: i,
        s: c.s + 2.5,
        d: c.d,
        dv: clamp(-Math.sin(off) * c.v, -14, 14),
        v: c.v + RULES.mudV,
        life: RULES.mudLife,
        y: 1.2,
        ...place(c.s + 2.5, c.d),
      });
    }
    if (it === "tank") c.fuel = RULES.tank;
    if (it === "shield") c.shield = RULES.shield;
    if (it in SPECIAL) SPECIAL[it](c, i);
    if (it === "hole") lay("hole", i, c.s - 5.5, clamp(c.d, -T.def.half + 1.6, T.def.half - 1.6), RULES.hole);
    if (it === "cam") lay("cam", i, c.s - 8, 0, RULES.cam);
    if (it === "tractor")
      lay("tractor", i, leader.s + RULES.tractorLead, (r() < 0.5 ? -1 : 1) * 0.35 * T.def.half, RULES.tractor);
    say("use", i, { item: it });
  };
  /** The eight special powers: what happens at the press. */
  const SPECIAL = {
    swarm(c, i) {
      const front = others(i, 200),
        list = front.length ? front : others(i, -90);
      for (let n = 0; n < RULES.swarm.n; n++)
        R.minis.push({
          id: ++R.id,
          by: i,
          k: list[n] ?? -1,
          s: c.s + 3 + n * 1.3,
          d: clamp(c.d + (n - 2) * 1.3, -T.def.half, T.def.half),
          v: RULES.swarm.v,
          life: RULES.swarm.life,
          on: false,
          ...place(c.s + 3 + n * 1.3, c.d + (n - 2) * 1.3),
        });
    },
    quake(c) {
      c.leap = RULES.quake.air;
      c.drift = 0;
      c.level = 0;
    },
    slowmo(c, i) {
      c.slowmo = RULES.slowmo.time;
      wave("slowmo", c, i);
    },
    vortex(c, i) {
      const V = RULES.vortex,
        k = others(i, 1e9)[0],
        o = cars[k];
      if (o) lay("vortex", i, o.s + V.lead, clamp(o.d, -0.62 * T.def.half, 0.62 * T.def.half), V.life);
      else lay("vortex", i, c.s - 14, clamp(c.d, -0.62 * T.def.half, 0.62 * T.def.half), V.life);
    },
    skyway(c) {
      c.skyway = RULES.skyway.time;
      c.drift = 0;
      c.level = 0;
    },
    portal(c, i) {
      const P = RULES.portal,
        off = angDiff(c.mv, T.at(c.s).th),
        s = c.s + P.lead,
        d = clamp(c.d - Math.sin(off) * 20, -T.def.half + 2.6, T.def.half - 2.6);
      R.portals.push({ id: ++R.id, by: i, life: P.life, age: 0, d, seen: [], ...T.on(s, d), out: T.on(s + P.jump, d) });
    },
    train(c) {
      const L = c.spec.size[0] / 2;
      c.train = RULES.train.time;
      c.cars = Array.from({ length: RULES.train.n }, (_, n) => ({
        th: c.th,
        x: c.x - Math.sin(c.th) * (L + 3 * (n + 1)),
        z: c.z - Math.cos(c.th) * (L + 3 * (n + 1)),
      }));
    },
    barrage(c, i) {
      const B = RULES.barrage,
        front = others(i, B.reach),
        list = front.length ? front : others(i, -80);
      for (let n = 0; n < B.n; n++)
        R.marks.push({
          id: ++R.id,
          by: i,
          n,
          k: list[n] ?? -1,
          wait: B.open + n * B.gap,
          t: B.first,
          off: r() * 60 + 25,
          side: r() * 12 - 6,
        });
    },
  };
  /** Cars ahead of car i (or behind it, when far is negative), the nearest first. */
  const others = (i, far) =>
    cars
      .map((o, k) => [k, o.prog - cars[i].prog])
      .filter(([k, q]) => k !== i && !cars[k].done && (far > 0 ? q > 0 && q < far : q < 0 && q > far))
      .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))
      .map(([k]) => k);
  const wave = (kind, c, by) =>
    R.waves.push({
      id: ++R.id,
      kind,
      by,
      x: c.x,
      z: c.z,
      s: c.s,
      r: 0,
      v: RULES[kind].v,
      reach: RULES[kind].reach,
      seen: [],
    });
  /** Put a car somewhere else on the track: m metres from progress s. */
  const seat = (c, s, d, prog) => {
      const q = T.on(s, d);
      Object.assign(c, {
        x: q.x,
        z: q.z,
        th: q.th,
        mv: q.th,
        s: q.s,
        d,
        i: T.idx(q.s),
        prog,
        kx: 0,
        kz: 0,
        drift: 0,
        level: 0,
        charge: 0,
        cling: null,
      });
    },
    shift = (c, m, d) => seat(c, c.s + m, d, c.prog + (T.open ? T.gap(c.s, T.wrap(c.s + m)) : m));
  /** The trailers are let go: they roll on alone, fan out over the whole road and become things on it. */
  const loose = (c, i) => {
    const way = c.d > 0 ? 1 : -1;
    for (const [n, w] of (c.cars || []).entries()) {
      const q = T.locate(w.x, w.z, c.i);
      R.hazards.push({
        ...T.on(q.s, q.d),
        d: q.d,
        yaw: w.th,
        n,
        kind: "wagon",
        id: ++R.id,
        life: RULES.train.roll,
        age: 0,
        by: i,
        seen: [],
        v: c.v * (0.8 - n * 0.08),
        goal: [way, -way, 0][n] * T.def.half * RULES.train.spread,
      });
    }
    c.cars = null;
    c.train = 0;
    say("loose", i);
  };
  // a car swap in two halves, because the other car may belong to another phone: it answers with the place it leaves, or not at all
  const spot = (c) =>
    Object.fromEntries(["x", "z", "th", "mv", "v", "i", "s", "d", "prog", "lap", "lapStart"].map((f) => [f, c[f]]));
  const arrive = (i, by, f) => {
    const w = cars[i];
    if (w.cars) loose(w, i);
    Object.assign(w, f, {
      cling: null,
      alt: 0,
      fall: 0,
      toss: 0,
      drift: 0,
      level: 0,
      charge: 0,
      safe: Math.max(w.safe, 1),
    });
    say("swap", i, { by });
  };
  const swapped = (k, by, f) => {
    const o = cars[k];
    if (highY(o, F) > 0.25) {
      say("dodge", k, { why: "swap", by });
      return null;
    }
    if (guarded(k, "swap", by)) return null;
    const was = spot(o);
    arrive(k, by, f);
    return was;
  };
  const place = (s, d) => {
    const q = T.on(s, d);
    return { x: q.x, z: q.z, th: q.th };
  };
  const lay = (kind, by, s, d, life) => R.hazards.push({ ...T.on(s, d), kind, id: ++R.id, life, age: 0, by, seen: [] });
  const burn = (i) => {
    const c = cars[i];
    if (c.fuel < 1 || c.hit > 0 || c.nitro > 0) return;
    const f = RULES[c.spec.fuel];
    c.fuel--;
    const time = f.time * (1 + RULES.help.burn * need(i));
    c.boost = Math.max(c.boost, time);
    c.bk = Math.max(c.bk, f.top);
    c.nitro = time;
    say("nitro", i);
  };
  const push = (c, k) => {
    c.boost = Math.max(c.boost, DT * 2);
    c.bk = Math.max(c.bk, k);
  };

  /** The trailers follow the car and knock away whom they touch. */
  const tow = (c, i) => {
    let px = c.x - Math.sin(c.th) * (c.spec.size[0] / 2),
      pz = c.z - Math.cos(c.th) * (c.spec.size[0] / 2),
      pull = c.th - c.drift * 0.9;
    const arm = 3;
    for (const t of c.cars) {
      t.th += clamp(angDiff(pull, t.th), -1.3, 1.3) * Math.min(1, (c.v / arm) * DT * 1.05);
      t.x = px - Math.sin(t.th) * arm;
      t.z = pz - Math.cos(t.th) * arm;
      px = t.x;
      pz = t.z;
      pull = t.th;
      cars.forEach((o, k) => {
        if (k !== i && near(o, t, 2.3) && highY(o, F) < 0.9) strike(k, "train", i);
      });
    }
  };
  const carry = (c) => {
    const V = RULES.vortex,
      u = cars[c.inside.by];
    seat(c, u.s - V.back, c.inside.d, u.prog - V.back);
    c.v = u.v;
    c.t += DT;
    c.safe = 1.2;
    c.inside.t -= DT;
    return u;
  };
  /** A car of another phone: it goes on as it was last seen (sync.js puts it right whenever news arrive), and nothing is decided about it here. */
  const puppet = (c, i) => {
    for (const t of TIMERS) if (c[t] > 0) c[t] = Math.max(0, c[t] - DT);
    if (c.cast) c.cast.t = Math.max(0, c.cast.t - DT);
    if (c.roll > 0) c.roll -= DT;
    if (c.inside) {
      if (c.inside.t > DT) carry(c);
      return;
    }
    const Q = RULES.quake;
    if (c.leap > 0) {
      const u = 1 - c.leap / Q.air;
      c.alt = Q.high * 4 * u * (1 - u);
    } else if (c.toss > 0) {
      c.toss = Math.max(0, c.toss - DT * c.tempo);
      c.alt = 3 * Math.sin((c.toss / Q.lift) * Math.PI);
    } else if (c.skyway > 0) c.alt += (RULES.skyway.high - c.alt) * Math.min(1, DT * 5);
    else if (c.alt > 0) {
      c.fall += 24 * DT;
      c.alt = Math.max(0, c.alt - c.fall * DT);
      if (!c.alt) c.fall = 0;
    }
    stepCar(c, c.q || {}, T, F, DT * c.tempo);
    c.done = c.doneAt !== undefined;
    if (c.cars) tow(c, i);
  };
  // 0. what happened on the other phones
  for (const e of R.inbox.splice(0)) {
    const c = cars[e.c];
    if (!c) continue;
    if (e.e === "swapask") {
      if (own(e.k)) {
        const f = swapped(e.k, e.c, e.f);
        if (f) say("swapok", e.k, { to: e.c, f });
      }
      continue;
    }
    if (e.e === "swapok") {
      if (own(e.to)) arrive(e.to, e.to, e.f);
      continue;
    }
    if (own(e.c)) continue;
    if (e.f) Object.assign(c, e.f, { err: null });
    out.push({ ...e, net: true });
    if (e.e === "perfect" && e.back) {
      if (e.why === "mud") muddy(e.by, e.c, true);
      else spin(e.by, "back", e.c);
    }
    if (e.e === "down")
      cars.forEach((o, k) => {
        if (highY(o, F) < 1 && near(o, e, 3)) strike(k, "stomp", e.c);
      });
    if (e.e === "finish" && !R.done.includes(e.c)) {
      c.done = true;
      c.doneAt = e.t;
      R.done.push(e.c);
    }
  }

  // ordinary traffic near the field
  if (R.traffic.length) {
    let lo = 1e9,
      hi = -1e9;
    for (const c of cars)
      if (!c.done) {
        const s = T.flat(c.s);
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
      }
    R.road = [];
    for (const v of R.traffic)
      if (Math.max(v.a, v.b) > lo - 30 && Math.min(v.a, v.b) < hi + 140) R.road.push([v, vehicleAt(v, R.t)]);
  }

  // 1. every car drives
  cars.forEach((c, i) => {
    if (!own(i)) return puppet(c, i);
    if (c.inside) {
      // swallowed by the black hole: on the way out of the boot of the car that opened it
      const u = carry(c);
      if (c.inside.t <= 0) {
        c.inside = null;
        c.v = u.v * 0.6;
        c.hit = 0.35;
        say("out", i, { x: c.x, z: c.z });
      }
      return;
    }
    const auto = c.bot || c.done || R.auto;
    let q = auto ? botInput(R, i) : input;
    if (c.skyway > 0) {
      if (!auto) {
        if (input.drift && !c.held && c.skyway < RULES.skyway.time - 0.5) c.skyway = 0.01;
        q = { ...botInput(R, i, 1), item: input.item, fuel: input.fuel };
      }
      c.held = !!(auto ? false : input.drift);
      q = { ...q, drift: false };
    } // the road of light steers for you; jump = come down now
    if (c.leap > 0 || c.alt > 0.3) q = { ...q, drift: c.held };
    c.tempo = c.slowed > 0 ? RULES.slowmo.tempo : 1;
    if (R.calm && i === R.me && input.drift) q = { ...q, drift: true }; // on the test ground the computer steers and you only jump
    c.band = 1;
    if (c.bot && person && !c.done) {
      const g = clamp((person.prog - c.prog) / 140, -1, 1);
      c.band = L.top * (1 + (g < 0 ? g * L.wait : g * L.rush));
    }
    c.draft =
      !c.done &&
      c.v > 15 &&
      cars.some((o) => {
        if (o === c) return false;
        const w = ahead(T, c.s, o.s);
        return w > 4 && w < 17 && Math.abs(o.d - c.d) < 2.2;
      });
    if (c.draft) c.band += RULES.draft;
    {
      const G = RULES.sling;
      if (c.draft && c.hit <= 0 && !c.rug) {
        c.sling = Math.min(G.charge, (c.sling || 0) + DT);
        c.free = 0;
      } else if (c.sling) {
        if (
          c.sling >= G.charge &&
          c.hit <= 0 &&
          !c.rug &&
          c.v > 15 &&
          cars.some((o) => {
            const w = ahead(T, c.s, o.s);
            return o !== c && w > -2 && w < 19 && Math.abs(o.d - c.d) >= 1.9;
          })
        ) {
          c.boost = Math.max(c.boost, G.time);
          c.bk = Math.max(c.bk, G.top);
          c.sling = 0;
          say("sling", i);
        } else if ((c.free = (c.free || 0) + DT) > G.keep) c.sling = 0;
      }
    }
    if (c.mud > 0) c.band *= RULES.mudTop;
    if (c.cling) c.band *= RULES.swarm.slow;
    if (q.item && !c.usedItem) {
      if (c.train > 0 && c.train < RULES.train.time - 0.4) loose(c, i);
      else use(i);
    }
    if (q.fuel && !c.usedFuel) burn(i);
    c.usedItem = !!q.item;
    c.usedFuel = !!q.fuel;
    if (R.force === i) {
      R.force = null;
      if (c.train > 0) loose(c, i);
      else use(i);
    }
    for (const t of TIMERS)
      if (c[t] > 0) {
        c[t] = Math.max(0, c[t] - DT);
        if (!c[t] && t !== "nitro" && t !== "mud") say("over", i, { item: t });
      }
    if (c.leap > 0) push(c, RULES.quake.top);
    if (c.train > 0) push(c, 1.1);
    if (c.skyway > 0) push(c, RULES.skyway.top);
    if (c.slowmo > 0) push(c, 1.06);
    const Q = RULES.quake;
    if (c.leap > 0) {
      const u = 1 - c.leap / Q.air;
      c.alt = Q.high * 4 * u * (1 - u);
      if (c.leap <= DT) {
        c.leap = 0;
        c.alt = 0;
        say("land", i, { x: c.x, z: c.z });
        wave("quake", c, i);
      }
    } else if (c.toss > 0) {
      c.toss = Math.max(0, c.toss - DT * c.tempo);
      c.alt = 3 * Math.sin((c.toss / Q.lift) * Math.PI);
    } else if (c.skyway > 0) {
      c.alt += (RULES.skyway.high - c.alt) * Math.min(1, DT * 5);
      c.fall = 0;
    } else if (c.alt > 0) {
      c.fall += 24 * DT;
      c.alt -= c.fall * DT;
      if (c.alt <= 0) {
        c.alt = 0;
        c.fall = 0;
        say("down", i, { x: c.x, z: c.z });
        cars.forEach((o, k) => {
          if (k !== i && highY(o, F) < 1 && near(o, c, 3)) strike(k, "stomp", i);
        });
      }
    }
    if (c.roll > 0) {
      c.roll -= DT;
      if (c.roll <= 0) say("item", i);
    }
    if (R.own) c.in = { steer: q.steer || 0, drift: !!q.drift, brake: !!q.brake };
    const was = c.prog;
    for (const e of stepCar(c, q, T, F, DT * c.tempo)) {
      say(e, i, e === "finish" ? { t: R.t } : undefined);
      if (e === "hop" && c.cling && ++c.cling.shook >= 2) {
        say("shaken", i, { by: c.cling.by });
        c.cling = null;
      }
      if (e === "finish") {
        c.doneAt = R.t;
        R.done.push(i);
        if (c.cars) loose(c, i);
      }
    }
    if (c.cling) {
      const p = T.at(c.s);
      c.kx += p.rx * c.cling.side * RULES.swarm.drag * 6 * DT;
      c.kz += p.rz * c.cling.side * RULES.swarm.drag * 6 * DT;
      if ((c.cling.t -= DT) <= 0 || c.done) c.cling = null;
    }
    if (c.cast) {
      const o = cars[c.cast.k],
        k = c.cast.k;
      c.cast.t -= DT;
      if (o.done || c.hit > 0) c.cast = null;
      else if (c.cast.t <= 0) {
        c.cast = null;
        if (own(k)) {
          const there = swapped(k, i, spot(c));
          if (there) arrive(i, i, there);
        } else say("swapask", i, { k, f: spot(c) });
      }
    }
    if (c.cars) {
      tow(c, i);
      if (c.train <= 0) loose(c, i);
    }
    if (c.spec.battery && c.drift && c.fuel < RULES.tank) {
      c.batt += DT / RULES.battery;
      if (c.batt >= 1) {
        c.batt = 0;
        c.fuel++;
        say("fuel", i, { own: true });
      }
    }
    if (c.urea !== null && !c.done) {
      c.urea = Math.max(0, c.urea - Math.max(0, c.prog - was) / (RULES.urea * T.part));
      const lv = c.urea <= 0 ? 2 : c.urea < RULES.ureaLow ? 1 : 0;
      if (lv > c.smoke) say("smoke", i, { level: lv });
      c.smoke = lv;
    }
  });

  // 2. cars push each other apart; the lighter one gives way
  for (let a = 0; a < cars.length; a++)
    for (let b = a + 1; b < cars.length; b++) {
      const A = cars[a],
        B = cars[b];
      if (
        A.inside ||
        B.inside ||
        Math.abs(A.x - B.x) > 5 ||
        Math.abs(A.z - B.z) > 5 ||
        Math.abs(highY(A, F) - highY(B, F)) > 0.8
      )
        continue;
      let best = 0,
        nx = 0,
        nz = 0;
      const [la, wa] = A.spec.size,
        [lb, wb] = B.spec.size,
        ra = wa / 2,
        rb = wb / 2;
      for (const u of [-1, 0, 1])
        for (const w of [-1, 0, 1]) {
          // each car is three circles in a row
          const dx = A.x + Math.sin(A.th) * u * (la / 2 - ra) - B.x - Math.sin(B.th) * w * (lb / 2 - rb),
            dz = A.z + Math.cos(A.th) * u * (la / 2 - ra) - B.z - Math.cos(B.th) * w * (lb / 2 - rb),
            q = Math.hypot(dx, dz) || 0.01,
            over = ra + rb - q;
          if (over > best) {
            best = over;
            nx = dx / q;
            nz = dz / q;
          }
        }
      if (!best) continue;
      const ma = 2 + A.spec.weight,
        mb = 2 + B.spec.weight,
        sa = mb / (ma + mb),
        sb = 1 - sa;
      const va = [Math.sin(A.mv) * A.v, Math.cos(A.mv) * A.v],
        vb = [Math.sin(B.mv) * B.v, Math.cos(B.mv) * B.v],
        close = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * nz;
      for (const [C, s, m, k] of [
        [A, 1, sa, a],
        [B, -1, sb, b],
      ]) {
        if (!own(k)) continue;
        C.x += nx * s * best * m;
        C.z += nz * s * best * m;
        if (close > 0) {
          const p = (close * 0.7 + 1.5) * m * 2 * s,
            along = (nx * Math.sin(C.mv) + nz * Math.cos(C.mv)) * p;
          C.v = clamp(C.v + along * 0.6, 0, 60);
          C.kx += nx * p * 0.8;
          C.kz += nz * p * 0.8;
        }
      }
      if (close > 3 && !(A.knock > 0)) {
        const at = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 };
        say("knock", a, { o: b, f: close, ...at });
        say("knock", b, { o: a, f: close, ...(own(a) ? {} : at) });
        A.knock = B.knock = 0.4;
      }
    }

  // 3. mud balls in flight, waves over the ground, rockets that fall, the small Brunos, the gates. A jump at the right moment helps against most
  const slower = cars.findIndex((c) => c.slowmo > 0);
  for (const h of R.shots) {
    const dt = DT * (slower >= 0 && slower !== h.by ? RULES.slowmo.tempo : 1);
    h.life -= dt;
    h.s += h.v * dt;
    h.d += h.dv * dt;
    h.y = 1.2 + Math.sin((1 - h.life / RULES.mudLife) * Math.PI) * 1.1;
    if (Math.abs(h.d) > T.def.half + 5) h.life = 0;
    Object.assign(h, place(h.s, h.d));
    h.s = T.wrap(h.s);
    cars.forEach((c, i) => {
      if (h.life <= 0 || i === h.by || c.done || !near(c, h, 2.3)) return;
      if (highY(c, F) > 0.35) {
        if (h.over !== i) {
          h.over = i;
          say("dodge", i, { why: "mud", by: h.by });
        }
        return;
      }
      h.life = 0;
      say("boom", i, { kind: "mud", x: h.x, z: h.z });
      cars.forEach((o, k) => {
        if (
          k !== h.by &&
          !o.done &&
          (k === i || (near(o, h, RULES.splash) && highY(o, F) < 0.35)) &&
          !guarded(k, "mud", h.by)
        )
          muddy(k, h.by);
      });
    });
  }
  R.shots = R.shots.filter((h) => h.life > 0);
  for (const w of R.waves) {
    w.r += w.v * DT;
    cars.forEach((c, i) => {
      if (i === w.by || c.done || w.seen.includes(i) || dist(c, w) > w.r || !reaches(R, w, c)) return;
      w.seen.push(i);
      if (highY(c, F) > 0.3) return say("dodge", i, { why: w.kind, by: w.by });
      if (guarded(i, w.kind, w.by, w.kind === "quake")) return;
      if (w.kind === "quake") {
        if (spin(i, "quake", w.by)) c.toss = RULES.quake.lift;
      } else {
        c.slowed = Math.max(0.5, cars[w.by].slowmo);
        say("slowed", i, { by: w.by });
      }
    });
  }
  R.waves = R.waves.filter((w) => w.r < w.reach);
  for (const m of R.marks) {
    if (m.wait > 0) {
      m.wait -= DT;
      continue;
    }
    if (m.x === undefined) {
      const o = cars[m.k],
        u = cars[m.by],
        q = o
          ? T.on(o.s + o.v * m.t * o.tempo, clamp(o.d, -T.def.half, T.def.half))
          : T.on(u.s + m.off + u.v * m.t, m.side);
      Object.assign(m, q, { x0: u.x, z0: u.z, th0: u.th });
    } // from here the ring stands still
    if ((m.t -= DT) > 0) continue;
    say("boom", m.k >= 0 ? m.k : m.by, { kind: "rocket", x: m.x, z: m.z });
    cars.forEach((c, i) => {
      if (i === m.by || c.done || !near(c, m, RULES.barrage.hit)) return;
      if (highY(c, F) > 0.35) say("dodge", i, { why: "rocket", by: m.by });
      else strike(i, "rocket", m.by);
    });
  }
  R.marks = R.marks.filter((m) => m.t > 0);
  for (const m of R.minis) {
    const o = cars[m.k];
    m.life -= DT;
    if (m.on) {
      if (!o.cling || o.cling.id !== m.id) m.life = 0;
      else {
        m.life = 1;
        Object.assign(m, { x: o.x, z: o.z, th: o.th, s: o.s, d: o.d });
      }
      continue;
    }
    const q = o ? ahead(T, m.s, o.s) : 1;
    m.v = q > 0 ? Math.max(RULES.swarm.v, o ? o.v + 24 : 0) : 8;
    m.s += m.v * DT;
    m.d += clamp((o ? o.d : 0) - m.d, -10 * DT, 10 * DT);
    Object.assign(m, place(m.s, m.d));
    m.s = T.wrap(m.s);
    if (o && (o.done || o.cling)) {
      m.k = cars.findIndex(
        (c, k) =>
          k !== m.by &&
          !c.done &&
          !c.cling &&
          !R.minis.some((n) => n.k === k) &&
          ahead(T, m.s, c.s) > 0 &&
          ahead(T, m.s, c.s) < 160,
      );
      continue;
    }
    if (o && !own(m.k) && near(o, m, 2.1)) {
      if (o.cling?.id === m.id) m.on = true;
      else if ((m.near = (m.near || 0) + DT) > 0.6) m.life = 0;
      continue;
    } // its own phone decides
    if (o && near(o, m, 2.1)) {
      if (highY(o, F) > 0.5) {
        m.life = 0;
        say("dodge", m.k, { why: "swarm", by: m.by });
      } else if (guarded(m.k, "swarm", m.by, false)) m.life = 0;
      else {
        m.on = true;
        o.cling = { id: m.id, t: RULES.swarm.cling, by: m.by, shook: 0, side: r() < 0.5 ? -1 : 1 };
        o.boost = o.nitro = 0;
        say("swarm", m.k, { by: m.by });
      }
    }
  }
  R.minis = R.minis.filter((m) => m.life > 0);
  for (const p of R.portals) {
    p.life -= DT;
    p.age += DT;
    cars.forEach((c, i) => {
      const q = ahead(T, p.s, c.s),
        was = p["q" + i] ?? -1;
      p["q" + i] = q;
      if (
        !own(i) ||
        c.done ||
        p.seen.includes(i) ||
        !(was < 0 && q >= 0 && q < 4) ||
        Math.abs(c.d - p.d) > RULES.portal.wide ||
        highY(c, F) > 3
      )
        return;
      p.seen.push(i);
      const from = { x: c.x, z: c.z };
      shift(c, RULES.portal.jump, c.d);
      c.boost = Math.max(c.boost, 0.9);
      c.bk = Math.max(c.bk, 1.4);
      c.safe = Math.max(c.safe, 0.5);
      if (c.cars)
        c.cars.forEach((w, n) => {
          w.th = c.th;
          w.x = c.x - Math.sin(c.th) * (2 + 3 * (n + 1));
          w.z = c.z - Math.cos(c.th) * (2 + 3 * (n + 1));
        });
      say("warp", i, { by: p.by, from });
    });
  }
  R.portals = R.portals.filter((p) => p.life > 0);

  // 4. things on the road
  for (const b of R.boxes) {
    const gold = R.gold[b.row] === b.col;
    if (b.back > 0) {
      b.back -= DT;
      if (b.back <= 0 && gold && R.host) R.gold[b.row] = Math.floor(r() * R.row);
      continue;
    }
    const i = cars.findIndex((c) => !c.done && highY(c, F) < 2 && near(c, b, 2.3));
    if (i < 0) continue;
    b.back = last ? RULES.boxBackLast : RULES.boxBack;
    const c = cars[i],
      n = need(i),
      rich = gold || (own(i) && !c.item && n > 0 && r() < n * RULES.help.gold);
    say("box", i, { x: b.x, z: b.z, gold: rich });
    if (own(i) && !c.item) {
      if (rich) {
        c.item = SPECIALS[c.spec.id];
        c.roll = 0.35;
      } else {
        const odds = ODDS[c.place === 1 ? 0 : c.place <= cars.length / 2 ? 1 : 2];
        c.item = draw(r, n > 0 && odds.tank ? { ...odds, tank: odds.tank * (1 + RULES.help.tank * n) } : odds);
        c.roll = RULES.roll;
      }
    }
  }
  if (
    T.open &&
    R.host &&
    R.urea &&
    cars.every((c) => c.urea === null || c.done || c.prog > R.urea.f + 25) &&
    cars.some((c) => c.urea !== null && !c.done)
  )
    moveUrea(R); // everybody has passed it
  for (const b of R.urea ? [...R.cans, R.urea] : R.cans) {
    if (b.back > 0) {
      b.back -= DT;
      continue;
    }
    const i = cars.findIndex(
      (c) => !c.done && (b.kind !== "urea" || c.urea !== null) && highY(c, F) < 0.45 && near(c, b, 2.2),
    );
    if (i < 0) continue;
    const c = cars[i];
    if (b.kind === "urea") {
      if (own(i)) {
        c.urea = 1;
        c.smoke = 0;
        say("urea", i);
      }
      if (R.host) moveUrea(R);
      else b.back = 1e9;
      continue;
    }
    b.back = RULES.canBack;
    if (!own(i)) continue;
    if (b.kind === c.spec.fuel) {
      c.fuel = Math.min(RULES.tank, c.fuel + 1);
      say("fuel", i);
    } else {
      const had = c.fuel >= 1 || c.nitro > 0;
      if (c.nitro > 0) {
        c.nitro = 0;
        c.boost = 0;
      } else c.fuel = Math.max(0, c.fuel - 1);
      if (had) say("wrong", i);
    }
  }
  for (const h of R.hazards) {
    h.life -= DT;
    h.age += DT;
    if (h.kind === "tractor")
      Object.assign(
        h,
        T.on(
          h.s + RULES.tractorV * DT,
          R.works && closed(R.works, h.s + 18, h.d, 20) ? h.d + clamp(-R.works.side * 3 - h.d, -3 * DT, 3 * DT) : h.d,
        ),
      );
    if (h.kind === "wagon" && h.v > 0.1) {
      h.v *= Math.exp(-0.9 * DT);
      const side = (h.goal - h.d) * 2.6;
      Object.assign(h, T.on(h.s + h.v * DT, h.d + side * DT));
      h.yaw += angDiff(h.th - Math.atan2(side, Math.max(6, h.v)), h.yaw) * Math.min(1, DT * 9);
    }
    cars.forEach((c, i) => {
      if (c.done || h.life <= 0 || (i === h.by && h.age < 1)) return;
      const y = highY(c, F);
      if (
        (h.kind === "hole" || h.kind === "wagon") &&
        near(c, h, h.kind === "hole" ? 1.9 : 2.1) &&
        !h.seen.includes(i)
      ) {
        h.seen.push(i);
        if (y > 0.3) say("dodge", i, { why: h.kind, by: h.by });
        else {
          if (strike(i, h.kind === "hole" ? "hole" : "train", h.by)) h.hits = (h.hits || 0) + 1;
          if (h.kind === "wagon" || h.hits > 2) h.life = 0;
        }
      }
      if (h.kind === "tractor" && y < 2.4 && near(c, h, 3) && own(i)) {
        strike(i, "tractor", h.by);
        const q = Math.hypot(c.x - h.x, c.z - h.z) || 1;
        c.x += ((c.x - h.x) / q) * 0.25;
        c.z += ((c.z - h.z) / q) * 0.25;
      }
      if (h.kind === "vortex" && own(i) && i !== h.by && h.age > 0.35 && y < 2 && c.safe <= 0) {
        const V = RULES.vortex,
          q = dist(c, h);
        if (q < V.pull) {
          const p = 78 * (1 - q / V.pull) * (c.boost > 0 ? 0.35 : 1) * DT;
          c.kx += ((h.x - c.x) / (q || 1)) * p;
          c.kz += ((h.z - c.z) / (q || 1)) * p;
        }
        if (q < V.eat && !h.seen.includes(i) && !guarded(i, "vortex", h.by, false)) {
          h.seen.push(i);
          const u = cars[h.by],
            from = { x: c.x, z: c.z },
            m = Math.min(0, u.prog - V.back - c.prog);
          shift(c, m, clamp(u.d, 2 - T.def.half, T.def.half - 2));
          c.v = u.v * 0.6;
          c.boost = c.nitro = 0;
          c.hit = 0.5;
          c.safe = 2;
          c.cast = null;
          if (m < 0) {
            if (c.cars) loose(c, i);
            c.leap = c.slowmo = c.alt = 0;
            c.inside = { by: h.by, t: V.carry, d: c.d };
          }
          say("eaten", i, { by: h.by, from, home: m < 0 });
        }
      }
      if (h.kind === "cam" && i !== h.by && !h.seen.includes(i) && Math.abs(ahead(T, h.s, c.s)) < 2) {
        h.seen.push(i);
        if (c.v > RULES.camTop && y < 2 && !guarded(i, "cam", h.by, false)) {
          say("flash", i, { x: h.x, z: h.z, by: h.by, v: c.v });
          c.slow = RULES.camSlow;
          c.boost = c.nitro = 0;
        }
      }
    });
  }
  R.hazards = R.hazards.filter((h) => h.life > 0);
  // 5. ordinary traffic: it does not give way. Past it with a hand's width of air = a short push
  if (R.road.length)
    cars.forEach((c, i) => {
      if (!own(i) || c.done || c.inside) return;
      const y = highY(c, F);
      for (const [v, o] of R.road) {
        if (Math.abs(o.s - c.s) > 16) continue;
        const p = T.at(c.s);
        if (y < (v.kind === "bus" ? 2.6 : 1.5) && touching(c, v, o)) {
          const side = Math.sign(c.d - o.d) || 1;
          c.kx += p.rx * side * 26 * DT * 6;
          c.kz += p.rz * side * 26 * DT * 6;
          if (strike(i, "traffic")) {
            c.v *= 0.35;
            c.met = v.id;
          }
          continue;
        }
        const k = v.dir < 0 && o.v > 5 ? c.s - o.s : -1;
        if (k > 0 && k < 3 && c.met !== v.id) {
          c.met = v.id;
          const air = Math.abs(o.d - c.d) - v.wide / 2 - c.spec.size[1] / 2;
          if (y < 1 && c.v > 22 && c.hit <= 0 && c.safe <= 0 && air < TRAFFIC.close) {
            c.boost = Math.max(c.boost, TRAFFIC.closeTime);
            c.bk = Math.max(c.bk, TRAFFIC.closeTop);
            say("close", i, { v: v.id });
          }
        }
      }
    });
  // roadworks: the barriers are solid; whoever is behind them by some trick is pushed out
  if (R.works) {
    const w = R.works;
    cars.forEach((c, i) => {
      if (!own(i) || c.done || c.inside || c.skyway > 0 || highY(c, F) > 1.2 || c.s < w.a - 1.6 || c.s > w.b) return;
      const over = (c.d - w.edge) * w.side + c.spec.size[1] / 2;
      if (over <= 0) return;
      const p = T.at(c.s),
        m = Math.min(over, 0.24);
      if (c.s < w.a + 2 && over > 0.5 && c.v > 9) {
        strike(i, "works");
        c.v = Math.min(c.v, 6);
      } else if (over < 0.6 && c.bump <= 0 && Math.abs(Math.sin(angDiff(c.mv, p.th))) * c.v > 4) {
        say("bump", i);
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
  return out;
}
const near = (c, o, q) =>
  !c.inside && Math.abs(c.x - o.x) < q && Math.abs(c.z - o.z) < q && Math.hypot(c.x - o.x, c.z - o.z) < q;
function draw(r, odds) {
  const e = Object.entries(odds);
  let x = r() * e.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of e) if ((x -= w) < 0) return k;
  return e[0][0];
}

/** A computer driver: aims at a point ahead, drifts through long bends, picks what it needs, avoids what it can. skill 0…1. */
export function botInput(R, i, skill = R.cars[i].skill) {
  const { T, cars, r } = R,
    c = cars[i],
    m = c.mem,
    look = 6 + c.v * 0.35;
  if (m.cut === undefined) m.cut = T.cuts.length && r() < 0.2 + skill * 0.4 ? Math.floor(r() * T.cuts.length) : -1; // some know the short cuts
  const on = (a) => T.at(T.via(c.s, a, m.cut)),
    p = on(look),
    far = on(look + 14),
    half = p.half,
    off = T.cuts.length && !!p.cut !== c.i >= T.N; // off = about to change roads: nothing else matters then
  let want = clamp(far.k * 34, -1, 1) * -0.2 * half * skill,
    goal = 1e9; // lean to the inside of the bend
  m.think = (m.think || 0) - DT;
  if (off) {
    m.want = null;
    m.shy = [];
    want = 0;
  } else if (m.think <= 0 && !c.done) {
    // a few times a second: what is worth a detour, what must be avoided?
    m.think = 0.16 + r() * 0.1;
    m.want = null;
    m.shy = [];
    const pick = (o, worth) => {
      const q = ahead(T, c.s, o.s);
      if (o.back > 0.3 || q < 5 || q > 46) return;
      const cost = q + Math.abs(o.d - c.d) * 2.6 - worth;
      if (Math.abs(o.d - c.d) < q * 0.42 && cost < goal) {
        goal = cost;
        m.want = { s: o.s, d: o.d };
      }
    };
    if (!c.item)
      for (const b of R.boxes)
        pick(b, 10 + ((b.s * 7 + b.d * 13 + i * 31) % 9) + (R.gold[b.row] === b.col ? 8 * skill : 0));
    for (const b of R.cans)
      if (b.kind === c.spec.fuel) {
        if (c.fuel < RULES.tank) pick(b, 8 + skill * 10);
      } else if (ahead(T, c.s, b.s) > 0 && ahead(T, c.s, b.s) < 24 && b.back <= 0) m.shy.push([b.s, b.d, 2.6]);
    if (c.urea !== null && c.urea < 0.75) pick(R.urea, 22);
    if (!R.calm)
      for (const h of R.marks)
        if (h.x !== undefined && h.by !== i && m.blind !== h.id) {
          const q = ahead(T, c.s, h.s);
          if (q > 0 && q < 45 && Math.abs(h.d - c.d) < 3) {
            if (m.saw !== h.id) {
              m.saw = h.id;
              if (r() > 0.1 + skill * 0.5) {
                m.blind = h.id;
                continue;
              }
            }
            m.shy.push([h.s, h.d, 3.6]);
          }
        }
    for (const p of R.portals)
      if (!p.seen.includes(i)) {
        const q = ahead(T, c.s, p.s);
        if (q > 3 && q < c.v * p.life && Math.abs(p.d - c.d) < q * 0.3 && (p.by === i || r() < skill)) {
          goal = -99;
          m.want = { s: p.s + 3, d: p.d };
        }
      }
    for (const h of R.hazards) {
      const q = ahead(T, c.s, h.s);
      if (!R.calm && h.kind !== "cam" && h.by !== i && q > 0 && q < 14 + skill * 24 && !(m.blind === h.id)) {
        if (m.saw !== h.id) {
          m.saw = h.id;
          if (r() > 0.4 + skill * 0.55) {
            m.blind = h.id;
            continue;
          }
        }
        m.shy.push([h.s, h.d, h.kind === "vortex" ? 7.5 : h.kind === "tractor" ? 4.2 : 3.2]);
      }
    }
  }
  if (m.want) {
    const q = ahead(T, c.s, m.want.s);
    if (q < 1) m.want = null;
    else want = m.want.d;
  }
  for (const [s, d, w] of m.shy || [])
    if (ahead(T, c.s, s) > 0 && Math.abs(want - d) < w)
      want = d + (c.d >= d ? w : -w) * (Math.abs(d + (c.d >= d ? w : -w)) > half - 0.8 ? -1 : 1);
  if (!off)
    for (const o of cars) {
      if (o === c) continue;
      const q = ahead(T, c.s, o.s);
      if (q > 1 && q < 11 && o.v < c.v + 1 && Math.abs(want - o.d) < 2.5) {
        want = o.d + (c.d >= o.d ? 2.7 : -2.7);
        break;
      }
    } // overtake
  let quick = 4;
  if (R.road.length && !c.done) {
    // oncoming and slow traffic: the free lane with most room, judged by how soon they meet
    const bad = [];
    for (const [v, o] of R.road) {
      const q = o.s - c.s,
        rel = c.v - o.v * v.dir;
      if (q < -v.len / 2 - 1 || rel < 2 || q / rel > 1.1 + skill * 0.8 || Math.abs(o.d) > half + 1.5) continue;
      if (m.road !== v.id && !(m.seenRoad ||= {})[v.id]) {
        m.seenRoad[v.id] = 1;
        if (r() > 0.93 + skill * 0.06) m.road = v.id;
      }
      if (m.road !== v.id) bad.push([o.d, v.wide / 2 + c.spec.size[1] / 2 + 0.45 + (1 - skill) * 0.4, q / rel]);
    }
    if (bad.some(([d, w]) => Math.abs(want - d) < w || Math.abs(c.d - d) < w)) {
      let best = -1e9,
        to = want;
      for (let d = -half + 1; d <= half - 1; d += 0.5) {
        let k = -Math.abs(d - want) * 0.25 - Math.abs(d - c.d) * 0.5;
        for (const [x, w, t] of bad) {
          const a = Math.abs(d - x);
          if (a < w) k -= (12 * (w - a + 0.5)) / (0.3 + Math.max(0, t));
        }
        if (k > best) {
          best = k;
          to = d;
        }
      }
      want = to;
      quick = 8;
    }
  }
  if (R.works && !c.done) {
    const w = R.works,
      q = w.a - c.s;
    if (q < 55 + skill * 40 && c.s < w.b + 2 && (want - w.edge) * w.side > -1.6) {
      want = -w.side * clamp(Math.abs(want), 1.8, half - 1.4);
      quick = 6;
    }
  }
  want = clamp(want, -half + 1.2, half - 1.2);
  m.d = (m.d ?? c.d) + (want - (m.d ?? c.d)) * Math.min(1, DT * quick);
  const tx = p.x + p.rx * m.d,
    tz = p.z + p.rz * m.d,
    err = angDiff(Math.atan2(tx - c.x, tz - c.z), c.mv);
  let bend = 0;
  for (let a = 4; a < 34; a += 5) bend += on(a).k * 5; // turn over the next stretch
  m.wait = Math.max(0, (m.wait || 0) - DT);
  const was = m.hold;
  if (!c.drift)
    m.hold =
      !c.rug &&
      !m.wait &&
      skill > 0.3 &&
      Math.abs(bend) > 0.9 &&
      Math.abs(err) > 0.1 &&
      Math.sign(bend) === Math.sign(err);
  else if (Math.abs(bend) < 0.16 || Math.sign(bend) !== -c.drift || c.d * -c.drift > p.half - 0.5) m.hold = false;
  if (was && !m.hold) m.wait = 0.5;
  let steer = clamp(-err * (c.drift ? 5 : 3.2), -1, 1);
  if (c.mud > 0) steer = clamp(steer + Math.sin(R.t * 5 + i) * 0.35, -1, 1);
  // buttons: react to what is coming (once per threat, the better drivers more often), then attack
  let item = false,
    fuel = false,
    jump = false;
  m.act = (m.act ?? 1 + r() * 2) - DT;
  const th = c.done ? null : threat(R, i);
  if (!th) m.seen = null;
  else if (m.seen !== th.kind) {
    m.seen = th.kind;
    m.react = r() < 0.15 + skill * 0.6;
  }
  if (th && m.react && !R.calm) {
    if (c.item === "shield" && c.roll <= 0) {
      if (th.t < (skill > 0.6 ? 0.35 : 1)) item = true;
    } else if (th.jump && th.t < 0.2) jump = true;
  }
  if (R.calm) m.react = false;
  if (c.cling && !R.calm && c.hop <= 0 && r() < 0.008 + skill * 0.02) jump = true;
  if (!R.calm)
    for (const h of R.hazards)
      if ((h.kind === "hole" || h.kind === "wagon") && h.by !== i && m.blind !== h.id && Math.abs(h.d - c.d) < 1.8) {
        const q = ahead(T, c.s, h.s);
        if (q > 0 && q < c.v * 0.2) jump = true;
      }
  if (m.act <= 0 && !c.done && !R.calm) {
    m.act = (0.35 + r() * 0.5) / (c.bot ? R.L.act : 1);
    const gap = (o) => ahead(T, c.s, o.s),
      me = cars[R.me],
      atMe = me && c.bot && me.prog > c.prog;
    const behind = cars.some((o) => o !== c && gap(o) < -4 && gap(o) > -22),
      lane = cars.some(
        (o) => o !== c && !o.done && gap(o) > 8 && gap(o) < 48 && Math.abs(o.d - c.d) < 2.2 + (1 - skill) * 3,
      ),
      front = cars.some((o) => o !== c && gap(o) > 3 && gap(o) < 14 && Math.abs(o.d - c.d) < 2.5);
    if (c.item && c.roll <= 0 && !item) {
      m.held = (m.held || 0) + 1;
      const calm = !(atMe && R.mudT > 0),
        straight = Math.abs(bend) < 0.4;
      item = {
        tank: c.fuel < 2,
        shield: m.held > 14,
        hole: behind && r() < 0.5,
        cam: behind && r() < 0.5,
        swap: c.place > 1 && r() < 0.4,
        mud: lane && calm,
        tractor: r() < 0.35,
        swarm: c.place > 1 || m.held > 10,
        quake: cars.filter((o) => o !== c && Math.abs(gap(o)) < 32).length > 1 || m.held > 14,
        slowmo: c.place > 1 || m.held > 10,
        vortex: r() < 0.4,
        skyway: !straight || m.held > 8,
        portal: straight && Math.abs(c.d) < half - 2.5,
        train: behind || m.held > 12,
        barrage: calm && (c.place > 1 || behind) && r() < 0.5,
      }[c.item];
      if (item) m.held = 0;
    }
    if (c.train > 0 && c.train < 4 && behind && r() < 0.2) item = true;
    if (c.fuel >= 1 && c.boost <= 0 && Math.abs(bend) < 0.35 && !c.rug && r() < 0.25 + skill * 0.5) fuel = true;
  }
  if (!c.item) m.held = 0;
  const camAhead = R.hazards.some(
    (h) => h.kind === "cam" && h.by !== i && !h.seen.includes(i) && ahead(T, c.s, h.s) > 0 && ahead(T, c.s, h.s) < 9,
  );
  if (T.open && c.done) {
    const stop = T.len - 14 - 7 * ((c.place - 1) >> 1),
      left = stop - c.s;
    return {
      steer: clamp(
        -angDiff(
          Math.atan2(p.x + p.rx * (c.place % 2 ? 3.2 : -3.2) - c.x, p.z + p.rz * (c.place % 2 ? 3.2 : -3.2) - c.z),
          c.mv,
        ) * 3.2,
        -1,
        1,
      ),
      drift: false,
      brake: left < 0 || c.v * c.v > 2 * 24 * left,
      item: false,
      fuel: false,
    };
  } // past the goal they park in two rows
  return {
    steer,
    drift: !!m.hold || (jump && !c.held),
    brake: camAhead && skill > 0.75 && c.v > RULES.camTop && c.safe <= 0,
    item,
    fuel,
  };
}
