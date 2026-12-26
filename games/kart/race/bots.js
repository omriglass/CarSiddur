// The computer drivers, and what is about to happen to a car (which the display warns of and the drivers react to).
import { angDiff } from "./track.js";
import { DT } from "./sim.js";
import { otherWay } from "./ground.js";

import { ahead, clamp, dist, RULES, tollGate } from "./rules.js";
import { reaches } from "./things.js";
import { sweet } from "./duels.js";
import { pumpLane } from "./pumps.js";
import { overHump } from "./lanes.js";
import { ski } from "./gates.js";

/** Something is about to happen to car i: its kind, the seconds left and whether a jump helps; or null. */
export function threat(R, i) {
  const { T, cars } = R;
  const c = cars[i];
  let best = null;
  const put = (kind, t, jump) => {
    if (t > 0 && t < 3 && (!best || t < best.t)) best = { kind, t, jump };
  };
  for (const h of R.shots) {
    const q = ahead(T, h.s, c.s);
    const rel = h.v - c.v;
    if (q > 0 && rel > 1 && h.by !== i && q < 45 && Math.abs(h.d - c.d) < 2.6) put("mud", q / rel, true);
  }
  for (const o of cars) if (o.cast && o.cast.k === i) put("swap", o.cast.t, true);
  for (const w of R.waves)
    if (w.by !== i && !w.seen.includes(i) && reaches(R, w, c)) put(w.kind, (dist(c, w) - w.r) / w.v, true);
  for (const m of R.marks) {
    if (m.x === undefined || m.by === i) continue;
    const under = Math.abs(ahead(T, m.s, c.s + c.v * m.t)) < 6 && Math.abs(c.d - m.d) < RULES.barrage.hit;
    if (under) put("rocket", m.t, true);
  }
  for (const m of R.rallies) if (m.to === i) put("matkot", m.t - 0.12, true);
  for (const h of R.fishes) if (h.by !== i && !h.seen.includes(i)) put("fish", RULES.fish.chant - h.t, false);
  for (const h of R.hooks) {
    const q = ahead(T, h.s, c.s);
    if (h.by !== i && q > 0 && q < 45 && Math.abs(h.d - c.d) < 2.4) put("rope", q / Math.max(4, h.v - c.v), true);
  }
  for (const m of R.minis) {
    const q = Math.abs(ahead(T, m.s, c.s));
    if (!m.on && m.k === i && q < 40) put("swarm", q / Math.max(8, Math.abs(m.v - c.v)), true);
  }
  for (const m of R.patrols) if (m.k === i) put("police", clamp(ahead(T, m.s, c.s) / 16, 0.2, 2.9), false);
  for (const h of R.hazards) {
    const q = ahead(T, c.s, h.s);
    if (h.by === i || q < 0 || c.v < 5) continue;
    if (h.kind === "vortex" && q < 60) put("vortex", q / c.v, false);
    if (h.kind === "water" && q < 50 && !h.seen.includes(i))
      put("water", Math.max(0.1, q - RULES.water.long / 2) / c.v, false);
    if (h.kind === "pearls" && q < 40 && Math.abs(h.d - c.d) < 1.2 + h.n * 0.3 && !h.seen.includes(i))
      put("pearls", Math.max(0, q - 2) / c.v, true);
    if (h.kind === "herd" && q < 85) put("herd", q / c.v, false);
  }
  if (!c.done)
    for (const [v, o] of R.road) {
      const q = o.s - c.s;
      const rel = c.v - o.v * v.dir;
      const meet = o.v > 1 && q > 0 && rel > 4 && q / rel < 1.5 && Math.abs(o.d - c.d) < v.wide / 2 + 1;
      if (meet) put("traffic", q / rel, false);
    }
  if (R.works && !c.done) {
    const w = R.works;
    const q = w.a - c.s;
    if (q > 0 && q < 75 && c.v > 8 && (c.d - w.edge) * w.side > -1) put("works", q / c.v, false);
  }
  return best;
}

/** A few times a second: what is worth a detour, and what must be avoided? */
function lookRound(R, i, skill) {
  const { T, cars, r } = R;
  const c = cars[i];
  const m = c.mem;
  const half = T.def.half;
  let goal = 1e9;
  m.think = 0.16 + r() * 0.1;
  m.want = null;
  m.shy = [];
  const pick = (o, worth) => {
    const q = ahead(T, c.s, o.s);
    const aside = Math.abs(o.d - c.d);
    if (o.back > 0.3 || q < 5 || q > 46 || aside > q * 0.36) return;
    const cost = q + aside * 2.6 - worth;
    if (cost < goal) {
      goal = cost;
      m.want = { s: o.s, d: o.d };
    }
  };
  if (!c.item)
    for (const b of R.boxes) {
      const taste = (b.s * 7 + b.d * 13 + i * 31) % 9; // not everybody goes for the same one
      pick(b, 10 + taste + (R.gold[b.row] === b.col ? 8 * skill : 0));
    }
  for (const b of R.cans) {
    const q = ahead(T, c.s, b.s);
    if (b.kind !== c.spec.fuel) {
      if (q > 0 && q < 24 && b.back <= 0) m.shy.push([b.s, b.d, 2.6]);
    } else if (c.fuel < RULES.tank) pick(b, 8 + skill * 10);
  }
  if (c.urea !== null && c.urea < 0.75) pick(R.urea, 22);
  /** Is this seen in time? Better drivers miss less; what is missed once stays missed. */
  const notice = (h, chance) => {
    if (m.blind === h.id) return false;
    if (m.saw === h.id) return true;
    m.saw = h.id;
    if (r() <= chance) return true;
    m.blind = h.id;
    return false;
  };
  for (const p of R.portals) {
    const q = ahead(T, c.s, p.s);
    const possible = q > 3 && q < c.v * p.life && Math.abs(p.d - c.d) < q * 0.3;
    if (!p.seen.includes(i) && possible && (p.by === i || r() < skill)) {
      goal = -99;
      m.want = { s: p.s + 3, d: p.d };
    }
  }
  for (const h of R.drums)
    for (const p of h.pads) {
      const q = ahead(T, c.s, p.s);
      if (p.gone || q < 2 || q > 34 || goal < -50 || (h.by !== i && r() > skill)) continue;
      goal = -60;
      m.want = { s: p.s, d: p.d };
    }
  for (const h of R.tremps) {
    const o = h.rider < 0 ? h.at : h.rider === i ? h.to : null;
    const q = o ? ahead(T, c.s, o.s) : 0;
    if (q > 1 && q < 60 && (h.rider === i || h.by === i || r() < 0.5)) m.want = { s: o.s, d: o.side * (half - 1) };
  }
  const mate = c.pool ? c.pool.k : cars.findIndex((o) => o.pool?.k === i);
  if (mate >= 0) {
    const o = cars[mate];
    if (Math.abs(ahead(T, c.s, o.s)) < 7) m.want = { s: c.s + 25, d: o.d + (c.d > o.d ? 2.4 : -2.4) };
  }
  if (R.calm) return;
  for (const h of R.marks) {
    if (h.x === undefined || h.by === i) continue;
    const q = ahead(T, c.s, h.s);
    if (q > 0 && q < 45 && Math.abs(h.d - c.d) < 3 && notice(h, 0.1 + skill * 0.5)) m.shy.push([h.s, h.d, 3.6]);
  }
  const WIDE = { vortex: 7.5, tractor: 4.2, hole: 3.2, wagon: 3.2, pearls: 3.4 };
  for (const h of R.hazards) {
    const q = ahead(T, c.s, h.s);
    if (h.by === i || q < 0 || q > 14 + skill * 28 || h.kind === "water" || !notice(h, 0.4 + skill * 0.55)) continue;
    if (h.kind !== "herd") m.shy.push([h.s, h.d, WIDE[h.kind]]);
    else m.gap = widestGap(h, q / Math.max(8, c.v), half);
  }
}

/** Where will the cows leave most room when the car gets there? */
function widestGap(h, t, half) {
  let best = -1;
  let at = 0;
  for (let d = -half + 1.2; d <= half - 1.2; d += 0.6) {
    const room = Math.min(...(h.cows || []).map((w) => Math.abs(w.d + h.side * RULES.herd.v * t - d)), 9);
    if (room > best) {
      best = room;
      at = d;
    }
  }
  return { s: h.s, d: at };
}

/** Oncoming and slow traffic: the free lane with most room, judged by how soon they meet. null = the way is free. */
function pastTraffic(R, i, want, skill) {
  const { T, r } = R;
  const c = R.cars[i];
  const m = c.mem;
  const half = T.def.half;
  const bad = [];
  for (const [v, o] of R.road) {
    const q = o.s - c.s;
    const rel = c.v - o.v * v.dir;
    if (q < -v.len / 2 - 1 || rel < 2 || q / rel > 1.1 + skill * 0.8 || Math.abs(o.d) > half + 1.5) continue;
    if (m.road !== v.id && !(m.seenRoad ||= {})[v.id]) {
      m.seenRoad[v.id] = 1;
      if (r() > 0.93 + skill * 0.06) m.road = v.id; // overlooked
    }
    if (m.road !== v.id) bad.push([o.d, v.wide / 2 + c.spec.size[1] / 2 + 0.45 + (1 - skill) * 0.4, q / rel]);
  }
  if (!bad.some(([d, w]) => Math.abs(want - d) < w || Math.abs(c.d - d) < w)) return null;
  let best = -1e9;
  let to = want;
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
  return to;
}

/** When is each item best used? Asked now and then while it is in the hand. */
function worthIt(R, i, skill, bend) {
  const { T, cars, r } = R;
  const c = cars[i];
  const m = c.mem;
  const half = T.def.half;
  const me = cars[R.me];
  const gap = (o) => ahead(T, c.s, o.s);
  const some = (f) => cars.some((o) => o !== c && !o.done && f(gap(o), o));
  const behind = some((q) => q < -4 && q > -22);
  const calm = !(me && c.bot && me.prog > c.prog && R.mudT > 0); // never two at once on the person
  const straight = Math.abs(bend) < 0.4;
  const back = c.place > 1;
  const long = (n) => m.held > n;
  m.held = (m.held || 0) + 1;
  switch (c.item) {
    case "tank":
      return c.fuel < 2;
    case "shield":
      return long(14);
    case "hole":
    case "water":
      return behind && r() < 0.5;
    case "mud":
      return calm && some((q, o) => q > 8 && q < 48 && Math.abs(o.d - c.d) < 2.2 + (1 - skill) * 3);
    case "police":
      return calm && back && r() < 0.4;
    case "tractor":
    case "herd":
      return r() < 0.35;
    case "matkot":
      return calm && some((q) => q > 4 && q < 60) && r() < 0.6;
    case "fish":
      return Math.abs(T.at(c.s + c.v * 2.3).k) > 0.012 || long(14);
    case "drums":
      return straight && !c.wet;
    case "tremp":
      return r() < 0.5;
    case "rope":
      return some((q, o) => q > 9 && q < 48 && Math.abs(o.d - c.d) < 1.6 + (1 - skill) * 2);
    case "pool":
      return some((q) => Math.abs(q) < 14) && r() < 0.5;
    case "swap":
      return back && r() < 0.4;
    case "swarm":
    case "slowmo":
      return back || long(10);
    case "quake":
      return cars.filter((o) => o !== c && Math.abs(gap(o)) < 32).length > 1 || long(14);
    case "vortex":
      return back && some((q) => q > 25 && q < 140) && r() < 0.5;
    case "skyway":
      return !straight || long(8);
    case "pearls":
      return !straight || some((q) => Math.abs(q) < 25) || long(8);
    case "portal":
      return straight && Math.abs(c.d) < half - 2.5;
    case "train":
      return behind || long(12);
    case "barrage":
      return calm && some((q) => q > 15 && q < 130) && r() < 0.5;
  }
  return false;
}

/** Past the goal they park in two rows. */
function park(R, i, p) {
  const { T } = R;
  const c = R.cars[i];
  const left = T.len - 14 - 7 * ((c.place - 1) >> 1) - c.s;
  const side = c.place % 2 ? 3.2 : -3.2;
  const err = angDiff(Math.atan2(p.x + p.rx * side - c.x, p.z + p.rz * side - c.z), c.mv);
  return {
    steer: clamp(-err * 3.2, -1, 1),
    drift: false,
    brake: left < 0 || c.v * c.v > 2 * 20 * left,
    item: false,
    fuel: false,
  };
}

/** On roundabouts of a divided street. Who comes from the other roadway drives on past the island on that side, to where it wants to go behind it. And where the
 * island lies between a car and the place it aims at, it aims at a place on the way round, the shorter way. */
function roundIsland(T, c, m, tx, tz) {
  const s = T.flat(c.s);
  const g = T.rings.find((o) => s > o.a - 30 && s < o.b + 30);
  if (!g) return [tx, tz];
  if (c.s > T.len) m.left = s < g.a ? g : null;
  else if (m.left !== g || s > g.b + 6) m.left = null;
  const far = Math.hypot(c.x - g.x, c.z - g.z);
  if (m.left && far < g.r1 + 12) {
    const next = c.s < T.len && m.cut >= 0 ? T.cuts[m.cut] : null;
    const p = next && Math.abs(next.from - g.b) < 20 ? T.at(next.s0 + 4) : T.on(g.b + 7, -2);
    [tx, tz] = [p.x, p.z];
  }
  const [dx, dz] = [tx - c.x, tz - c.z];
  const u = clamp(((g.x - c.x) * dx + (g.z - c.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  if (Math.hypot(c.x + dx * u - g.x, c.z + dz * u - g.z) > g.r0 + 2.6) return [tx, tz];
  const angle = Math.atan2(c.x - g.x, c.z - g.z);
  const turn = angDiff(Math.atan2(tx - g.x, tz - g.z), angle);
  const to = angle + Math.sign(turn || 1) * Math.min(Math.abs(turn), 0.8);
  const mid = (g.r0 + g.r1) / 2 + 1.2;
  return [g.x + Math.sin(to) * mid, g.z + Math.cos(to) * mid];
}

/** Does it take the other road that begins ahead? Decided once for each time it comes to one: short cuts are for those who know them, the wrong side of the street for the bold. */
function sideWay(T, c, m, r, skill) {
  if (c.s > T.len) {
    // on such a road already: too late to change one's mind, unless both still share the paving
    const p = T.at(c.s);
    const k = p.cut - 1;
    if (m.way === k && (p.soft || c.s <= T.cuts[k].gate1)) return m.cut;
    if (p.soft && T.cuts[k].base === -1) return ((m.way = k), (m.cut = -1)); // pushed over the strip: back again
    return (m.way = m.cut = k);
  }
  const open = T.cuts.flatMap((C, k) => (!C.closed && c.s > C.from - 70 && c.s < (C.late || C.way[0]) ? [k] : []));
  if (!open.length) return (m.way = m.cut = -1);
  open.sort((a, b) => !!T.cuts[b].fork - !!T.cuts[a].fork); // a road of its own is thought of first
  if (m.way === open[0]) return m.cut;
  m.way = open[0];
  const likes = (k) =>
    r() <
    (T.cuts[k].fork
      ? 0.3
      : T.cuts[k].avenue
        ? 0.12 + skill * 0.3
        : T.cuts[k].bends
          ? 0.08 + skill * 0.2
          : 0.2 + skill * 0.4);
  return open.find(likes) ?? -1;
}

/** A computer driver: aims at a point ahead, brakes for bends, slides through sharp ones, picks what it needs, avoids what it can. skill 0…1. */
export function botInput(R, i, skill = R.cars[i].skill) {
  const { T, cars, r } = R;
  const c = cars[i];
  const m = c.mem;
  const half = T.def.half;
  if (T.cuts.length) m.cut = sideWay(T, c, m, r, skill);
  const here = m.cut < 0 && c.s > T.len ? T.flat(c.s) : c.s; // on the paving that both roads share, but bound for the race road
  const on = (a) => T.at(T.via(here, a, m.cut));
  const look = 6 + c.v * 0.35;
  const p = on(look);
  if (T.open && c.done) return park(R, i, p);
  const far = on(look + 14);
  const off = T.cuts.length && !!p.cut !== c.i >= T.N; // about to change roads: nothing else matters then

  // where to be on the road
  let want = clamp(far.k * 34, -1, 1) * -0.28 * p.half * (0.4 + skill * 0.6); // lean to the inside of the bend
  let quick = 4;
  let busy = false; // with somebody just ahead
  m.think = (m.think || 0) - DT;
  if (off) {
    m.want = null;
    m.shy = [];
    want = 0;
  } else if (m.think <= 0 && !c.done) lookRound(R, i, skill);
  if (m.want) {
    if (ahead(T, c.s, m.want.s) < 1) m.want = null;
    else want = m.want.d;
  }
  if (c.skyway > 0) want = r() < 0.98 ? tollGate(T, c.toll ?? c.s + 3).d * (0.7 + 0.3 * skill) : want;
  for (const [s, d, w] of m.shy || []) {
    if (ahead(T, c.s, s) <= 0 || Math.abs(want - d) >= w) continue;
    const side = c.d >= d ? w : -w;
    want = d + (Math.abs(d + side) > half - 0.8 ? -side : side);
  }
  if (!off)
    for (const o of cars) {
      const q = ahead(T, c.s, o.s);
      if (o === c || q < 1 || q > 11 || o.v > c.v + 1 || Math.abs(want - o.d) > 2.5) continue;
      want = o.d + (c.d >= o.d ? 2.7 : -2.7); // overtake
      busy = true;
      break;
    }
  if (m.gap) {
    if (ahead(T, c.s, m.gap.s) < -3) m.gap = null;
    else {
      want = m.gap.d;
      quick = 7;
    }
  }
  if (R.road.length && !c.done) {
    const lane = pastTraffic(R, i, want, skill);
    if (lane !== null) {
      want = lane;
      quick = 8;
    }
  }
  if (R.works && !c.done) {
    const w = R.works;
    const q = w.a - c.s;
    if (q < 55 + skill * 40 && c.s < w.b + 2 && (want - w.edge) * w.side > -1.6) {
      want = -w.side * clamp(Math.abs(want), 1.8, half - 1.4);
      quick = 6;
    }
  }
  const ring = T.rings.find((g) => c.s > g.a - 45 && c.s < g.b);
  if (ring && R.rounds.some((v) => v.g === ring)) want = Math.max(want, 0.5); // keep to the outside of whoever goes round there
  const pump = c.done || off ? null : pumpLane(R, i, skill);
  if (pump !== null) quick = 5;
  want = pump ?? clamp(want, -half + 1.2, half - 1.2);
  m.d = (m.d ?? c.d) + (want - (m.d ?? c.d)) * Math.min(1, DT * quick);

  // steer there
  let tx = p.x + p.rx * m.d;
  let tz = p.z + p.rz * m.d;
  if (ring) {
    if (m.ring !== ring) {
      m.ring = ring;
      m.other = ring.sweep > 2.4 && r() < 0.35 && !R.rounds.some((v) => v.g === ring && r() < 0.8); // sometimes the forbidden side
    }
    if (m.other) {
      const f = clamp((T.via(c.s, look, m.cut) - ring.a) / (ring.b - ring.a), 0, 1);
      if (f > 0 && f < 1) ({ x: tx, z: tz } = otherWay(ring, f));
      else if (c.s < ring.a) {
        tx = p.x - p.rx * 3.5;
        tz = p.z - p.rz * 3.5;
      }
    }
  } else m.ring = null;
  if (T.cuts.some((C) => C.avenue)) [tx, tz] = roundIsland(T, c, m, tx, tz);
  const err = angDiff(Math.atan2(tx - c.x, tz - c.z), c.mv);
  let bend = 0;
  for (let a = 4; a < 34; a += 5) bend += on(a).k * 5; // how far it turns over the next stretch

  let safe = Math.min(on(c.v * 0.12).fast, on(c.v * 0.12 + 6).fast) * (0.84 + 0.16 * skill) * (c.wet > 0 ? 0.75 : 1);
  // whoever is about to turn off into a lane slows down in time
  const lane = m.cut >= 0 && c.s < T.len ? T.cuts[m.cut] : null;
  if (lane?.slow) safe = Math.min(safe, Math.sqrt((lane.slow * 0.9) ** 2 + 34 * Math.max(0, lane.from - c.s)));
  // a drift through long bends; the brake only before what even a drift would not hold
  m.wait = Math.max(0, (m.wait || 0) - DT);
  const was = m.hold;
  if (!c.drift) {
    const long = Math.abs(bend) > 0.9 && Math.abs(err) > 0.1 && Math.sign(bend) === Math.sign(err);
    m.hold = long && !c.rug && !m.wait && skill > 0.3;
  } else if (Math.abs(bend) < 0.16 || Math.sign(bend) !== -c.drift || c.rug || c.d * -c.drift > p.half - 0.5)
    m.hold = false;
  if (was && !m.hold) m.wait = 0.5;
  let steer = clamp(-err * (c.drift ? 5 : 3.2), -1, 1);
  if (T.gates.length && !off && !busy && !m.gap && !c.done && !c.rug && c.hit <= 0) {
    const s = ski(R, c, m, skill);
    if (s) [steer, m.hold] = [s.steer, s.hold];
  }
  if (c.mud > 0) steer = clamp(steer + Math.sin(R.t * 5 + i) * 0.35, -1, 1);
  const brake = c.v > safe + 1.5 && c.v > 14 && !(c.skyway > 0);

  // buttons: react to what is coming (once per threat, the better drivers more often), then attack
  let item = false;
  let fuel = false;
  let jump = false;
  m.act = (m.act ?? 1 + r() * 2) - DT;
  const th = c.done ? null : threat(R, i);
  if (!th) m.seen = null;
  else if (m.seen !== th.kind) {
    m.seen = th.kind;
    m.react = r() < 0.15 + skill * 0.6;
  }
  if (R.calm) m.react = false;
  if (th && m.react) {
    if (c.item === "shield" && c.roll <= 0) item = th.t < (skill > 0.6 ? 0.35 : 1);
    else if (th.jump && th.t < 0.2) jump = true;
    else if (th.kind === "police" && c.fuel >= 1 && th.t < 1.2) fuel = true;
  }
  if (!R.calm) {
    if (c.cling && c.hop <= 0 && r() < 0.008 + skill * 0.02) jump = true;
    for (const h of R.hazards) {
      if (!/hole|wagon|pearls/.test(h.kind) || h.by === i || m.blind === h.id || Math.abs(h.d - c.d) > 1.8) continue;
      const q = ahead(T, c.s, h.s);
      if (q > 0 && q < c.v * 0.2) jump = true;
    }
  }
  if (overHump(R, i, skill)) jump = true;
  // the second press: let go of the rope at the right moment, stop the ring where a car is
  if (c.rope && sweet(c) && r() < 0.03 + skill * 0.15) item = true;
  if (c.aim && c.aim.m > RULES.aim.from + 8) {
    const want = c.aim.kind === "vortex" ? 6 : 0;
    const over = cars.some((o) => o !== c && !o.done && Math.abs(ahead(T, c.s, o.s) + want - c.aim.m) < 3);
    if (over && r() < 0.1 + skill * 0.3) item = true;
  }
  if (m.act <= 0 && !c.done && !R.calm) {
    m.act = (0.35 + r() * 0.5) / (c.bot ? R.L.act : 1);
    if (c.item && c.roll <= 0 && !item && worthIt(R, i, skill, bend)) {
      item = true;
      m.held = 0;
    }
    if (c.train > 0 && c.train < 4 && r() < 0.15) item = true;
    if (c.fuel >= 1 && c.boost <= 0 && Math.abs(bend) < 0.35 && safe > 34 && !c.rug && r() < 0.25 + skill * 0.5)
      fuel = true;
  }
  if (!c.item) m.held = 0;
  // while the salted fish looks they hold the wheel still, if they have the nerve and the road allows it
  const fish = R.fishes.find((h) => h.by !== i && h.t > RULES.fish.chant - 0.3);
  if (!fish) m.still = null;
  else {
    m.still ??= { st: clamp(c.st, -1, 1), on: r() < 0.3 + skill * 0.45 && Math.abs(bend) < 0.55 };
    if (m.still.on) return { steer: m.still.st, drift: false, brake: false, item: false, fuel: false };
  }
  if (T.high && c.s > T.lip && c.s < T.edge) {
    // the great jump: some press at the right moment
    if (m.lip !== c.lap) {
      m.lip = c.lap;
      jump = r() < 0.15 + skill * 0.55;
    }
  }
  return { steer, drift: !!m.hold || (jump && !c.held), brake: brake && !m.hold, item, fuel };
}
