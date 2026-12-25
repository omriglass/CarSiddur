// Everything that moves or lies on the road and is not a car: one step of each kind.
import { angDiff } from "./track.js";
import { DT } from "./sim.js";
import { SPECIALS, powerOf } from "./powers.js";
import { closed } from "./traffic.js";
import { highY } from "./actions.js";
import { ahead, clamp, dist, near, ODDS, RULES } from "./rules.js";

const alive = (list) => list.filter((o) => o.life > 0);

/** Mud balls fly straight on; the first car in the way gets it, and whoever is close to that one. */
export function stepShots(R) {
  const { T, cars, act, F } = R;
  const slower = cars.findIndex((c) => c.slowmo > 0);
  for (const h of R.shots) {
    const dt = DT * (slower >= 0 && slower !== h.by ? RULES.slowmo.tempo : 1);
    h.life -= dt;
    h.s += h.v * dt;
    h.d += h.dv * dt;
    h.y = 1.2 + Math.sin((1 - h.life / RULES.mudLife) * Math.PI) * 1.1;
    if (Math.abs(h.d) > T.def.half + 5) h.life = 0;
    Object.assign(h, act.place(h.s, h.d));
    h.s = T.wrap(h.s);
    cars.forEach((c, i) => {
      if (h.life <= 0 || i === h.by || c.done) return;
      if (c.cars && c.cars.some((w) => dist(w, h) < 2)) {
        h.life = 0; // the trailers catch it
        act.say("boom", i, { kind: "mud", x: h.x, z: h.z });
        return;
      }
      if (!near(c, h, 2.3)) return;
      if (highY(c, F) > 0.35) {
        if (h.over !== i) act.dodge(i, "mud", h.by);
        h.over = i;
        return;
      }
      h.life = 0;
      act.say("boom", i, { kind: "mud", x: h.x, z: h.z });
      cars.forEach((o, k) => {
        const hurt = k === i || (near(o, h, RULES.splash) && highY(o, F) < 0.35);
        if (k !== h.by && !o.done && hurt && !act.guarded(k, "mud", h.by)) act.muddy(k, h.by);
      });
    });
  }
  R.shots = alive(R.shots);
}

/** Does this wave reach the car at all? Not over the fields to another stretch of road. */
export const reaches = (R, w, c) => dist(c, w) < w.reach && Math.abs(ahead(R.T, w.s, c.s)) < w.reach * 1.5;

/** Shock waves and waves of slow time run over the ground; a jump at the right moment lets them pass. */
export function stepWaves(R) {
  const { cars, act, F } = R;
  for (const w of R.waves) {
    w.r += w.v * DT;
    cars.forEach((c, i) => {
      if (i === w.by || c.done || w.seen.includes(i) || dist(c, w) > w.r || !reaches(R, w, c)) return;
      w.seen.push(i);
      if (highY(c, F) > 0.3) return act.dodge(i, w.kind, w.by);
      if (act.guarded(i, w.kind, w.by, w.kind !== "slowmo")) return;
      if (w.kind === "drums") act.bonk(i, "drums", w.by, w);
      else if (w.kind === "quake") {
        if (act.spin(i, "quake", w.by)) c.toss = RULES.quake.lift;
      } else {
        c.slowed = Math.max(0.5, cars[w.by].slowmo);
        c.rest = RULES.rest;
        act.say("slowed", i, { by: w.by });
      }
    });
  }
  R.waves = R.waves.filter((w) => w.r < w.reach);
}

/** Rockets from the roof: a ring on the road shows where each one lands; close to it one is pushed aside. */
export function stepMarks(R) {
  const { T, cars, act, F } = R;
  const { hit, blast } = RULES.barrage;
  for (const m of R.marks) {
    if (m.wait > 0) {
      m.wait -= DT;
      continue;
    }
    if (m.x === undefined) {
      const u = cars[m.by];
      Object.assign(m, T.on(m.s0, m.d0), { x0: u.x, z0: u.z, th0: u.th }); // from here on the ring stands still
    }
    if ((m.t -= DT) > 0) continue;
    act.say("boom", m.k >= 0 ? m.k : m.by, { kind: "rocket", x: m.x, z: m.z });
    cars.forEach((c, i) => {
      if (i === m.by || c.done || !near(c, m, blast)) return;
      if (near(c, m, hit)) {
        if (highY(c, F) > 0.35) act.dodge(i, "rocket", m.by);
        else act.strike(i, "rocket", m.by);
      } else if (act.own(i) && c.safe <= 0) {
        const q = dist(c, m) || 1;
        const push = 16 * (1 - (q - hit) / (blast - hit));
        c.kx += ((c.x - m.x) / q) * push;
        c.kz += ((c.z - m.z) / q) * push;
      }
    });
  }
  R.marks = R.marks.filter((m) => m.t > 0);
}

/** The small Brunos run after a car each and hang on to it; meanwhile they siphon its fuel for the big one. */
export function stepMinis(R) {
  const { T, cars, act, F, r } = R;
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
    Object.assign(m, act.place(m.s, m.d));
    m.s = T.wrap(m.s);
    if (o && (o.done || o.cling)) {
      const free = (c, k) => k !== m.by && !c.done && !c.cling && !R.minis.some((n) => n.k === k);
      m.k = cars.findIndex((c, k) => free(c, k) && ahead(T, m.s, c.s) > 0 && ahead(T, m.s, c.s) < 160);
      continue;
    }
    if (!o || !near(o, m, 2.1)) continue;
    if (!act.own(m.k)) {
      // its own phone decides
      if (o.cling?.id === m.id) m.on = true;
      else if ((m.near = (m.near || 0) + DT) > 0.6) m.life = 0;
      continue;
    }
    if (highY(o, F) > 0.5) {
      m.life = 0;
      act.dodge(m.k, "swarm", m.by);
    } else if (act.guarded(m.k, "swarm", m.by, false)) m.life = 0;
    else {
      m.on = true;
      o.cling = {
        id: m.id,
        t: RULES.swarm.cling,
        by: m.by,
        shook: 0,
        side: r() < 0.5 ? -1 : 1,
        sip: RULES.swarm.steal,
      };
      o.nitro = 0;
      o.rest = RULES.rest;
      act.say("swarm", m.k, { by: m.by });
    }
  }
  R.minis = alive(R.minis);
}

/** A patrol car hunts one car: outrun it, or leave the road, where it does not follow. */
export function stepPatrols(R) {
  const { T, cars, act } = R;
  const P = RULES.police;
  for (const m of R.patrols) {
    const o = cars[m.k];
    m.life -= DT;
    if (!o || o.done) {
      m.life = Math.min(m.life, 0.5);
      continue;
    }
    const q = ahead(T, m.s, o.s);
    const trailer = o.cars?.some((w) => dist(w, m) < 3);
    m.out = o.rug && o.alt < 1 ? m.out + DT : Math.max(0, m.out - DT);
    if (m.out > P.field || trailer) {
      m.life = 0;
      if (act.own(m.k)) act.say("escaped", m.k, { by: m.by });
      continue;
    }
    // far behind it hurries, close behind it hangs on, and it never quite keeps up with a burning tank
    m.v += (clamp(q > 14 ? P.v : o.v + 5, 12, P.v) - m.v) * Math.min(1, DT * 2.5);
    m.s += m.v * DT;
    const side = clamp(o.d, -T.def.half + 1, T.def.half - 1);
    m.d += clamp(side - m.d, -7 * DT, 7 * DT);
    Object.assign(m, act.place(m.s, m.d));
    m.s = T.wrap(m.s);
    if (m.life <= 0 && act.own(m.k)) act.say("escaped", m.k, { by: m.by });
    if (!near(o, m, 3.4) || o.alt > 1.2) continue;
    m.life = 0;
    if (!act.own(m.k) || act.guarded(m.k, "police", m.by)) continue;
    o.slow = P.ticket;
    o.rest = RULES.rest;
    o.boost = o.nitro = 0;
    act.say("ticket", m.k, { by: m.by, v: o.v });
  }
  R.patrols = alive(R.patrols);
}

/** A gate to drive through; the other side is a good way further on. */
export function stepPortals(R) {
  const { T, cars, act, F } = R;
  for (const p of R.portals) {
    p.life -= DT;
    p.age += DT;
    cars.forEach((c, i) => {
      const q = ahead(T, p.s, c.s);
      const was = p["q" + i] ?? -1;
      p["q" + i] = q;
      const through = was < 0 && q >= 0 && q < 4 && Math.abs(c.d - p.d) <= RULES.portal.wide && highY(c, F) <= 3;
      if (!act.own(i) || c.done || p.seen.includes(i) || !through) return;
      p.seen.push(i);
      const from = { x: c.x, z: c.z };
      act.shift(c, RULES.portal.jump, clamp(c.d, -T.def.half, T.def.half));
      c.boost = Math.max(c.boost, 0.9);
      c.bk = Math.max(c.bk, 1.4);
      c.safe = Math.max(c.safe, 0.5);
      c.cars?.forEach((w, n) => {
        w.th = c.th;
        w.x = c.x - Math.sin(c.th) * (2 + 3 * (n + 1));
        w.z = c.z - Math.cos(c.th) * (2 + 3 * (n + 1));
      });
      act.say("warp", i, { by: p.by, from });
    });
  }
  R.portals = alive(R.portals);
}

const draw = (r, odds) => {
  const list = Object.entries(odds);
  let x = r() * list.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of list) if ((x -= w) < 0) return k;
  return list[0][0];
};

/** Crates: one of each row is golden and holds the power of the car that takes it. */
export function stepBoxes(R) {
  const { T, cars, act, F, r } = R;
  const last = cars.some((c) => (T.open ? c.prog > T.run * 0.7 : c.lap >= T.laps));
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
    const c = cars[i];
    const n = act.need(i);
    const free = act.own(i) && !c.item;
    const rich = gold || (free && n > 0 && r() < n * RULES.help.gold);
    act.say("box", i, { x: b.x, z: b.z, gold: rich });
    if (!free) continue;
    if (rich) {
      c.item = powerOf(c.spec.id, r);
      c.roll = SPECIALS[c.spec.id] ? 0.35 : RULES.roll; // whose power will it be this time?
      continue;
    }
    const all = ODDS[c.place === 1 ? 0 : c.place <= cars.length / 2 ? 1 : 2];
    const odds = R.T.def.calm ? { ...all, tractor: 0 } : all; // where there is no traffic, nobody makes a jam either
    c.item = draw(r, n > 0 && odds.tank ? { ...odds, tank: odds.tank * (1 + RULES.help.tank * n) } : odds);
    c.roll = RULES.roll;
  }
}

/** The one can of urea moves on to another place each time. */
export function moveUrea(R) {
  const { T, r, cars } = R;
  const side = (r() * 2 - 1) * 0.62 * T.def.half;
  if (T.open) {
    // always somewhere before the leader
    const front = Math.max(0, ...cars.filter((c) => !c.done).map((c) => c.prog));
    const f = Math.min(T.run - 60, front + 170 + r() * 260);
    R.urea = { ...T.on(T.start + f, side), f, kind: "urea", back: 0 };
    if (closed(R.works, R.urea.s, R.urea.d, 3)) Object.assign(R.urea, T.on(R.urea.s, -R.works.side * 3));
    return;
  }
  const spots = [0.05, 0.22, 0.4, 0.53, 0.7, 0.92].filter((f) => f !== R.urea?.f);
  const f = spots[Math.floor(r() * spots.length)];
  R.urea = { ...T.on(f * T.len, side), f, kind: "urea", back: 2 };
}

/** Petrol, diesel and urea lying on the road. */
export function stepCans(R) {
  const { T, cars, act, F } = R;
  const passed = (c) => c.urea === null || c.done || c.prog > R.urea.f + 25;
  if (T.open && R.host && R.urea && cars.every(passed) && cars.some((c) => c.urea !== null && !c.done)) moveUrea(R);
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
      if (act.own(i)) {
        c.urea = 1;
        c.smoke = 0;
        act.say("urea", i);
      }
      if (R.host) moveUrea(R);
      else b.back = 1e9;
      continue;
    }
    b.back = RULES.canBack;
    if (!act.own(i)) continue;
    if (b.kind === c.spec.fuel) {
      c.fuel = Math.min(RULES.tank, c.fuel + 1);
      act.say("fuel", i);
      continue;
    }
    const had = c.fuel >= 1 || c.nitro > 0;
    if (c.nitro > 0) c.nitro = c.boost = 0;
    else c.fuel = Math.max(0, c.fuel - 1);
    if (had) act.say("wrong", i);
  }
}

/** What each thing on the road does to a car that is there. */
const HAZARD = {
  hole(R, h, c, i, y) {
    if (!near(c, h, 1.9) || h.seen.includes(i)) return;
    h.seen.push(i);
    if (y > 0.3) return R.act.dodge(i, "hole", h.by);
    if (R.act.strike(i, "hole", h.by)) h.hits = (h.hits || 0) + 1;
    if (h.hits > 2) h.life = 0;
  },
  wagon(R, h, c, i, y) {
    if (!near(c, h, 2.1) || h.seen.includes(i)) return;
    h.seen.push(i);
    if (y > 0.3) return R.act.dodge(i, "wagon", h.by);
    R.act.strike(i, "train", h.by);
    h.life = 0;
  },
  water(R, h, c, i, y) {
    if (y > 0.3 || c.rug || Math.abs(ahead(R.T, h.s, c.s)) > RULES.water.long / 2 || !R.act.own(i)) return;
    if (!h.seen.includes(i)) {
      h.seen.push(i);
      R.act.say("wet", i, { by: h.by });
    }
    if (c.shield <= 0) c.wet = 0.25;
  },
  /** Pearls under the wheels: for a moment they roll, and the car goes where it likes. */
  pearls(R, h, c, i, y) {
    const Q = RULES.pearls;
    if (h.seen.includes(i) || i === h.by || !R.act.own(i)) return;
    const q = ahead(R.T, h.s, c.s);
    if (Math.abs(q) > 2.5 + h.n * 0.35 || Math.abs(c.d - h.d) > 1.2 + h.n * 0.3 * Math.min(1, h.age)) return;
    h.seen.push(i);
    if (y > 0.3) return R.act.dodge(i, "pearls", h.by);
    if (R.act.guarded(i, "pearls", h.by, false)) return;
    const p = R.T.at(c.s);
    const side = c.d > h.d ? 1 : -1;
    c.wet = Q.wet;
    c.kx += p.rx * side * Q.shove;
    c.kz += p.rz * side * Q.shove;
    c.rest = RULES.rest;
    R.act.say("rolled", i, { by: h.by });
  },
  tractor(R, h, c, i, y) {
    if (y > 2.4 || !near(c, h, 3) || !R.act.own(i)) return;
    R.act.strike(i, "tractor", h.by);
    const q = dist(c, h) || 1;
    c.x += ((c.x - h.x) / q) * 0.25;
    c.z += ((c.z - h.z) / q) * 0.25;
  },
  herd(R, h, c, i, y) {
    if (y > 1.8 || !R.act.own(i) || dist(c, h) > 26) return;
    for (const cow of h.cows) {
      if (!near(c, cow, RULES.herd.wide + 0.5)) continue;
      R.act.strike(i, "herd", h.by);
      const q = dist(c, cow) || 1;
      c.x += ((c.x - cow.x) / q) * 0.2;
      c.z += ((c.z - cow.z) / q) * 0.2;
    }
  },
  vortex(R, h, c, i, y) {
    const { act, T, cars } = R;
    if (!act.own(i) || i === h.by || h.age < 0.35 || y > 2 || c.safe > 0 || c.rest > 0) return;
    const V = RULES.vortex;
    const q = dist(c, h);
    if (q < V.pull) {
      const p = 78 * (1 - q / V.pull) * (c.boost > 0 ? 0.35 : 1) * DT;
      c.kx += ((h.x - c.x) / (q || 1)) * p;
      c.kz += ((h.z - c.z) / (q || 1)) * p;
    }
    if (q > V.eat || h.seen.includes(i) || act.guarded(i, "vortex", h.by, false)) return;
    h.seen.push(i);
    const u = cars[h.by];
    const from = { x: c.x, z: c.z };
    const m = Math.min(0, u.prog - V.back - c.prog);
    act.shift(c, m, clamp(u.d, 2 - T.def.half, T.def.half - 2));
    Object.assign(c, { v: Math.max(24, u.v * 0.95), boost: 0, nitro: 0, safe: 2, rest: RULES.rest, cast: null });
    if (m < 0) {
      if (c.cars) act.loose(i);
      c.leap = c.slowmo = c.alt = 0;
      c.inside = { by: h.by, t: V.carry, d: c.d };
    }
    act.say("eaten", i, { by: h.by, from, home: m < 0 });
  },
};

export function stepHazards(R) {
  const { T, cars, F } = R;
  for (const h of R.hazards) {
    h.life -= DT;
    h.age += DT;
    if (h.kind === "herd") h.cows = R.act.herd(h);
    if (h.kind === "tractor") {
      const blocked = R.works && closed(R.works, h.s + 18, h.d, 20);
      const d = blocked ? h.d + clamp(-R.works.side * 3 - h.d, -3 * DT, 3 * DT) : h.d;
      Object.assign(h, T.on(h.s + RULES.tractorV * DT, d));
    }
    if (h.kind === "wagon" && h.v > 0.1) {
      h.v *= Math.exp(-0.9 * DT);
      const side = (h.goal - h.d) * 2.6;
      Object.assign(h, T.on(h.s + h.v * DT, h.d + side * DT));
      h.yaw += angDiff(h.th - Math.atan2(side, Math.max(6, h.v)), h.yaw) * Math.min(1, DT * 9);
    }
    cars.forEach((c, i) => {
      if (c.done || c.inside || h.life <= 0 || (i === h.by && h.age < 1)) return;
      HAZARD[h.kind](R, h, c, i, highY(c, F));
    });
  }
  R.hazards = alive(R.hazards);
}
