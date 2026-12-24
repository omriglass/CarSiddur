// What can happen to a car, and what its driver can set off. Every effect is decided by the car it happens to, so in a race
// with friends each phone runs this for its own cars only (design doc D2, D3): own(i) says whether that is this phone.
import { power } from "./mods.js";
import { angDiff } from "./track.js";
import { DT, hopY } from "./sim.js";

import { ahead, clamp, cowsOf, near, RULES } from "./rules.js";
import { kerb, layDrums, letGo } from "./duels.js";

/** Height above the road, whatever the reason: a jump, a leap, the road of light, thrown up by a shock wave. */
export const highY = (c, F) => hopY(c, F) + (c.alt || 0) + (c.air || 0);

/** R.act: made once for a race; R.out collects what happened in the present step. */
export function makeActions(R) {
  const { T, cars, r } = R;
  const half = T.def.half;
  const own = (i) => !R.own || R.own[i];
  const say = (e, c, more) => {
    if (own(c) || e === "boom" || e === "box") R.out.push({ e, c, ...more });
  };
  const place = (s, d) => {
    const q = T.on(s, d);
    return { x: q.x, z: q.z, th: q.th };
  };
  const nextId = () => ++R.id;
  const lay = (kind, by, s, d, life, more) =>
    R.hazards.push({ ...T.on(s, d), kind, id: nextId(), life, age: 0, by, seen: [], ...more });
  const wave = (kind, c, by) => {
    const { v, reach } = RULES[kind];
    R.waves.push({ id: nextId(), kind, by, x: c.x, z: c.z, s: c.s, r: 0, v, reach, seen: [] });
  };
  /** Cars ahead of car i (or behind it, when far is negative), the nearest first. */
  const others = (i, far) =>
    cars
      .map((o, k) => [k, o.prog - cars[i].prog])
      .filter(
        ([k, q]) =>
          k !== i && !cars[k].done && !T.apart(cars[i].s, cars[k].s) && (far > 0 ? q > 0 && q < far : q < 0 && q > far),
      )
      .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))
      .map(([k]) => k);
  /** 0 … 1: how far car i is behind the leader. Crates and fuel help with it, the car itself is never faster. */
  const need = (i) =>
    clamp((R.leader.prog - cars[i].prog - RULES.help.from) / (RULES.help.full - RULES.help.from), 0, 1);

  // ---------- being hurt ----------
  const spin = (i, why, by) => {
    const c = cars[i];
    if (!own(i) || c.hit > 0 || c.safe > 0 || c.done) return false;
    c.hit = RULES.spin;
    c.safe = RULES.spin + RULES.safe;
    c.rest = RULES.rest;
    c.boost = c.nitro = c.drift = c.charge = c.level = 0;
    c.cast = c.aim = null;
    say("hit", i, { why, by });
    return true;
  };
  /** A knock instead of a spin: aside, a little hop, the push of a boost gone. at = where it came from. */
  const bonk = (i, why, by, at) => {
    const c = cars[i];
    if (!own(i) || c.hit > 0 || c.done) return false;
    const p = T.at(c.s);
    let side = c.d > 0 ? -1 : 1; // towards the middle of the road, never off it
    if (at && Math.abs(c.d) < half * 0.5) side = Math.sign((c.x - at.x) * p.rx + (c.z - at.z) * p.rz) || side;
    c.kx += p.rx * side * 11;
    c.kz += p.rz * side * 11;
    c.v *= 0.9;
    c.hop = Math.max(c.hop, R.F.hop * 0.8);
    c.boost = c.nitro = c.drift = c.charge = c.level = 0;
    c.rest = RULES.rest;
    say("hit", i, { why, by, soft: true });
    return true;
  };
  /** Does something stop this attack? back = may be thrown back at the sender. */
  const guarded = (i, why, by, back = true) => {
    if (!own(i)) return true;
    const c = cars[i];
    if (c.safe > 0 || c.hit > 0 || c.done || c.rest > 0) return true;
    if (c.shield <= 0) return false;
    const perfect = c.shield > RULES.shield - RULES.perfect;
    c.shield = 0;
    c.safe = 0.8;
    say(perfect ? "perfect" : "saved", i, { why, by, back: perfect && back });
    if (perfect && back && cars[by] && by !== i) returnTo(by, why, i);
    return true;
  };
  const returnTo = (by, why, i) => (why === "mud" ? muddy(by, i, true) : spin(by, "back", i));
  const strike = (i, why, by) => !guarded(i, why, by) && spin(i, why, by);
  const muddy = (i, by, back = false) => {
    if (!own(i)) return;
    const c = cars[i];
    c.mud = RULES.mud;
    c.rest = RULES.rest;
    say("mud", i, { by, back });
    if (i === R.me) R.mudT = 8;
  };
  /** Jumped over it, in time: that is good driving. */
  const dodge = (i, why, by) => {
    say("dodge", i, { why, by });
    trick(i, "dodge");
    style(i, RULES.style.dodge);
  };
  /** Good driving fills the tank, a part of a portion at a time. */
  const style = (i, part) => {
    const c = cars[i];
    if (!own(i) || c.done || c.fuel >= RULES.tank) return;
    c.batt += part;
    if (c.batt < 1) return;
    c.batt -= 1;
    c.fuel++;
    say("fuel", i, { own: true });
  };

  // ---------- being somewhere else ----------
  /** Put a car somewhere on the track. */
  const seat = (c, s, d, prog) => {
    const q = T.on(s, d);
    Object.assign(c, { x: q.x, z: q.z, th: q.th, mv: q.th, s: q.s, d, i: T.idx(q.s), prog });
    Object.assign(c, { yr: 0, kx: 0, kz: 0, drift: 0, level: 0, charge: 0, cling: null });
  };
  /** The same, m metres on from where it is. */
  const shift = (c, m, d) => seat(c, c.s + m, d, c.prog + (T.open || T.cuts.length ? T.gap(c.s, T.wrap(c.s + m)) : m));
  const SPOT = ["x", "z", "th", "mv", "v", "i", "s", "d", "prog", "lap", "lapStart"];
  const spot = (c) => Object.fromEntries(SPOT.map((f) => [f, c[f]]));
  // a car swap in two halves, because the other car may belong to another phone: it answers with the place it leaves, or not at all
  const arrive = (i, by, f) => {
    const c = cars[i];
    if (c.cars) loose(i);
    Object.assign(c, f, { cling: null, alt: 0, fall: 0, toss: 0, drift: 0, level: 0, charge: 0 });
    c.safe = Math.max(c.safe, 1);
    say("swap", i, { by });
  };
  const swapped = (k, by, f) => {
    const o = cars[k];
    if (highY(o, R.F) > 0.25) {
      dodge(k, "swap", by);
      return null;
    }
    if (guarded(k, "swap", by)) return null;
    const was = spot(o);
    arrive(k, by, f);
    return was;
  };

  // ---------- the trailers ----------
  /** They follow the car and knock away whom they touch. */
  const tow = (i) => {
    const c = cars[i];
    const arm = 3;
    let px = c.x - Math.sin(c.th) * (c.spec.size[0] / 2);
    let pz = c.z - Math.cos(c.th) * (c.spec.size[0] / 2);
    let pull = c.th - c.drift * 0.5;
    for (const t of c.cars) {
      t.th += clamp(angDiff(pull, t.th), -1.3, 1.3) * Math.min(1, (c.v / arm) * DT * 1.05);
      t.x = px - Math.sin(t.th) * arm;
      t.z = pz - Math.cos(t.th) * arm;
      px = t.x;
      pz = t.z;
      pull = t.th;
      cars.forEach((o, k) => {
        if (k !== i && near(o, t, 2.3) && highY(o, R.F) < 0.9) strike(k, "train", i);
      });
    }
  };
  /** Let go, they roll on alone, fan out over the whole road and become things on it. */
  const loose = (i) => {
    const c = cars[i];
    const way = c.d > 0 ? 1 : -1;
    for (const [n, w] of (c.cars || []).entries()) {
      const q = T.locate(w.x, w.z, c.i);
      const goal = [way, -way, 0][n] * half * RULES.train.spread;
      const roll = { d: q.d, yaw: w.th, n, v: c.v * (0.8 - n * 0.08), goal };
      R.hazards.push({
        ...T.on(q.s, q.d),
        kind: "wagon",
        id: nextId(),
        life: RULES.train.roll,
        age: 0,
        by: i,
        seen: [],
        ...roll,
      });
    }
    c.cars = null;
    c.train = 0;
    say("loose", i);
  };

  // ---------- using something ----------
  const burn = (i) => {
    const c = cars[i];
    if (c.fuel < 1 || c.hit > 0 || c.nitro > 0) return;
    const f = RULES[c.spec.fuel];
    const time = f.time * (1 + RULES.help.burn * need(i)) * power(c.mods).burn;
    c.fuel--;
    c.boost = Math.max(c.boost, time);
    c.bk = Math.max(c.bk, f.top);
    c.nitro = time;
    say("nitro", i);
  };

  /** What each item and power does at the press. false = not possible now: see use(). */
  const USE = {
    shield: (c) => (c.shield = RULES.shield),
    tank: (c) => (c.fuel = RULES.tank),
    hole: (c, i) => lay("hole", i, c.s - 5.5, clamp(c.d, -half + 1.6, half - 1.6), RULES.hole),
    water: (c, i) => lay("water", i, c.s - RULES.water.behind - RULES.water.long / 2, 0, RULES.water.life),
    mud(c, i) {
      const off = angDiff(c.mv, T.at(c.s).th);
      const dv = clamp(-Math.sin(off) * c.v, -14, 14);
      const at = { s: c.s + 2.5, d: c.d, ...place(c.s + 2.5, c.d) };
      R.shots.push({ kind: "mud", id: nextId(), by: i, dv, v: c.v + RULES.mudV, life: RULES.mudLife, y: 1.2, ...at });
    },
    police(c, i) {
      const k = others(i, RULES.police.reach)[0] ?? (R.leader === c ? others(i, -200)[0] : cars.indexOf(R.leader));
      if (k === undefined || k < 0) return false;
      const o = cars[k];
      const s = o.s - RULES.police.behind;
      const d = o.d > 0 ? -half - 2 : half + 2;
      R.patrols.push({ id: nextId(), by: i, k, s, d, v: o.v, life: RULES.police.life, out: 0, ...place(s, d) });
    },
    tractor: (c, i) => lay("tractor", i, R.leader.s + RULES.lead, (r() < 0.5 ? -1 : 1) * 0.35 * half, RULES.tractor),
    herd: (c, i) => lay("herd", i, R.leader.s + RULES.lead + 25, 0, RULES.herd.life, { side: r() < 0.5 ? -1 : 1 }),
    swap(c) {
      const k = R.rank[c.place - 2];
      if (k === undefined || cars[k].done || T.apart(c.s, cars[k].s) || cars[k].prog - c.prog > RULES.castFar)
        return false;
      c.cast = { t: RULES.cast, k };
    },

    // the ones that want a good driver (duels.js)
    matkot(c, i) {
      const k = others(i, RULES.matkot.reach)[0] ?? others(i, -50)[0];
      if (k === undefined) return false;
      const { fly } = RULES.matkot;
      R.rallies.push({ id: nextId(), from: i, to: k, t: fly, T: fly, n: 0, life: 1 });
    },
    fish(c, i) {
      if (R.fishes.length) return false;
      R.fishes.push({ id: nextId(), by: i, t: 0, life: 9, seen: [] });
    },
    drums(c, i) {
      if (T.open && c.s > T.goal - 130) return false;
      R.drums.push({ id: nextId(), by: i, life: RULES.drums.life, pads: layDrums(R, c) });
    },
    tremp(c, i) {
      const side = r() < 0.5 ? -1 : 1;
      const at = kerb(T, c.s + RULES.tremp.lead, side);
      const to = at && kerb(T, at.s + RULES.tremp.way, -side);
      if (!to) return false;
      R.tremps.push({ id: nextId(), by: i, at, to, rider: -1, life: 12, look: Math.floor(r() * 1e6) });
    },
    rope(c, i) {
      const { v, life } = RULES.rope;
      const dv = clamp(-Math.sin(angDiff(c.mv, T.at(c.s).th)) * c.v, -12, 12);
      const at = { s: c.s + 2.5, d: c.d, ...place(c.s + 2.5, c.d) };
      R.hooks.push({ id: nextId(), by: i, dv, v: c.v + v, life, ...at });
    },
    pool(c, i) {
      const { reach, life } = RULES.pool;
      const k = [...others(i, reach), ...others(i, -reach)].sort(
        (a, b) => Math.abs(cars[a].prog - c.prog) - Math.abs(cars[b].prog - c.prog),
      )[0];
      if (k === undefined) return false;
      c.pool = { k, t: life, fill: 0 };
    },

    // the golden ones
    swarm(c, i) {
      const front = others(i, 200);
      const list = front.length ? front : others(i, -90);
      const { n, v, life } = RULES.swarm;
      for (let k = 0; k < n; k++) {
        const s = c.s + 3 + k * 1.3;
        const d = clamp(c.d + (k - 2) * 1.3, -half, half);
        R.minis.push({ id: nextId(), by: i, k: list[k] ?? -1, s, d, v, life, on: false, ...place(s, d) });
      }
    },
    quake: (c) => Object.assign(c, { leap: RULES.quake.air, drift: 0, level: 0 }),
    slowmo(c, i) {
      c.slowmo = RULES.slowmo.time;
      wave("slowmo", c, i);
    },
    vortex: (c) => (c.aim = { kind: "vortex", m: RULES.aim.from }),
    skyway: (c) => Object.assign(c, { skyway: RULES.skyway.time, drift: 0, level: 0, toll: tollFrom(c) }),
    pearls: (c) => Object.assign(c, { show: RULES.pearls.time, pearls: 0, trick: "" }),
    portal(c, i) {
      const { lead, life, jump } = RULES.portal;
      const off = angDiff(c.mv, T.at(c.s).th);
      const s = c.s + lead;
      const d = clamp(c.d - Math.sin(off) * 20, -half + 2.6, half - 2.6);
      R.portals.push({ id: nextId(), by: i, life, age: 0, d, seen: [], ...T.on(s, d), out: T.on(s + jump, d) });
    },
    train(c) {
      const back = c.spec.size[0] / 2;
      const behind = (n) => ({
        th: c.th,
        x: c.x - Math.sin(c.th) * (back + 3 * (n + 1)),
        z: c.z - Math.cos(c.th) * (back + 3 * (n + 1)),
      });
      c.train = RULES.train.time;
      c.cars = Array.from({ length: RULES.train.n }, (_, n) => behind(n));
    },
    barrage: (c) => (c.aim = { kind: "barrage", m: RULES.aim.from }),
  };
  /** The second press of the two powers that are aimed. The ring is where things will be if they keep their speed. */
  const FIRE = {
    vortex(c, i, m) {
      const wide = 0.62 * half;
      lay("vortex", i, T.wrap(c.s + m + RULES.vortex.lead * 0.4), clamp(c.d, -wide, wide), RULES.vortex.life);
    },
    barrage(c, i, m) {
      const { n, open, gap, first, spread } = RULES.barrage;
      for (let k = 0; k < n; k++) {
        const [along, side] = spread[k];
        const s = c.s + m + along + c.v * (open + k * gap + first);
        const goal = { s0: s, d0: clamp(c.d * 0.5 + side, -half, half) };
        R.marks.push({ id: nextId(), by: i, n: k, k: -1, wait: open + k * gap, t: first, ...goal });
      }
    },
  };
  const fire = (i) => {
    const c = cars[i];
    const { kind, m } = c.aim;
    c.aim = null;
    FIRE[kind](c, i, m);
    say("fire", i, { kind });
  };
  /** Pressing again while something of one's own is still going on; false = there is nothing. */
  const again = (i) => {
    const c = cars[i];
    if (c.aim) {
      if (c.aim.m > RULES.aim.from + 6) fire(i);
      return true;
    }
    if (c.rope) {
      letGo(R, i);
      return true;
    }
    if (c.show > 0 && c.show < RULES.pearls.time - 0.4) {
      if (c.pearls) snap(i);
      return true;
    }
    if (c.train > 0 && c.train < RULES.train.time - 0.4) {
      loose(i);
      return true;
    }
    return false;
  };
  /** A trick while the show is on: one more pearl, if it was not the same trick again. */
  const trick = (i, what) => {
    const c = cars[i];
    const Q = RULES.pearls;
    if (!(c.show > 0) || c.trick === what || c.hit > 0) return;
    c.trick = what;
    c.pearls++;
    const whole = c.pearls >= Q.most;
    c.boost = Math.max(c.boost, whole ? Q.full : Q.each);
    c.bk = Math.max(c.bk, Q.top);
    say("pearl", i, { n: c.pearls });
    if (!whole) return;
    c.fuel = RULES.tank;
    say("necklace", i);
    snap(i);
  };
  /** The string breaks: the pearls lie and roll on the road behind the car. */
  const snap = (i) => {
    const c = cars[i];
    if (c.pearls) lay("pearls", i, c.s - 7, c.d, RULES.pearls.life, { n: c.pearls });
    if (c.pearls) say("snap", i, { n: c.pearls });
    c.show = c.pearls = 0;
  };
  const tollFrom = (c) => c.s + 12;
  const use = (i) => {
    const c = cars[i];
    const item = c.item;
    if (!item || c.roll > 0 || c.hit > 0 || c.cast) return;
    c.item = null;
    if (USE[item](c, i) === false) {
      // nobody to use it on: a person throws it away, to have a hand free for the next crate; a computer driver keeps it
      if (!c.bot) return say("drop", i, { item });
      c.item = item;
      return say("no", i, { item });
    }
    say("use", i, { item });
  };

  return {
    own,
    say,
    place,
    others,
    need,
    wave,
    spin,
    bonk,
    guarded,
    strike,
    muddy,
    dodge,
    style,
    returnTo,
    seat,
    shift,
    spot,
    arrive,
    swapped,
    tow,
    loose,
    burn,
    use,
    fire,
    trick,
    snap,
    again,
    herd: (h) => cowsOf(T, h),
    gap: (a, b) => ahead(T, a, b),
  };
}
