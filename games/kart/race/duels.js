// The items that ask something of the driver, step by step: a rally with bats, the fish that looks round, drums on the road, the
// hitch-hiker, the tow rope, sharing a ride, and aiming by a second press. Like everything here, each phone decides for its own cars.
import { DT, hopY } from "./sim.js";
import { ahead, clamp, dist, near, RULES } from "./rules.js";
import { highY } from "./actions.js";
import { present } from "./scenes.js";

const push = (c, k, time = DT * 2) => {
  c.boost = Math.max(c.boost, time);
  c.bk = Math.max(c.bk, k);
};
const alive = (list) => list.filter((o) => o.life > 0);

// ---------- matkot ----------
/** The ball flies from one car to the other; whoever is in the air when it arrives hits it back, faster. */
export function stepRallies(R) {
  const { T, cars, act, F } = R;
  const M = RULES.matkot;
  for (const m of R.rallies) {
    const [a, b] = [cars[m.from], cars[m.to]];
    if (a.done || b.done || Math.abs(ahead(T, a.s, b.s)) > M.far) {
      m.life = 0;
      continue;
    }
    m.t -= DT;
    if (m.t > 0) continue;
    if (!act.own(m.to)) {
      if (m.t < -1) m.life = 0; // its own phone decides; silence ends the game
      continue;
    }
    if (hopY(b, F) > 0.28) {
      const e = { id: m.id, n: m.n + 1 };
      volley(m);
      act.say("volley", m.from, e);
      act.style(m.from, 0.2);
      continue;
    }
    m.life = 0;
    // the point is worth more to the winner than it costs the loser
    if (act.guarded(m.to, "matkot", m.from) || !act.bonk(m.to, "matkot", m.from, a)) continue;
    if (act.own(m.from)) act.style(m.from, 0.5 + m.n * 0.15);
  }
  R.rallies = alive(R.rallies);
}
/** The other way round, and quicker. */
export function volley(m) {
  [m.from, m.to] = [m.to, m.from];
  m.n++;
  m.T = m.t = Math.max(RULES.matkot.least, RULES.matkot.fly * RULES.matkot.faster ** m.n);
}

// ---------- the salted fish ----------
/** "One, two, three, salted fish": while it looks, whoever turns the wheel gets the tail. */
export function stepFishes(R) {
  const { cars, act } = R;
  const K = RULES.fish;
  for (const h of R.fishes) {
    h.t += DT;
    h.life = K.chant + K.look - h.t;
    const looks = h.t > K.chant + K.grace;
    h.st ||= {};
    cars.forEach((c, i) => {
      if (i === h.by || c.done || c.inside || !act.own(i) || h.seen.includes(i)) return;
      if (!looks || c.hit > 0 || c.safe > 0) {
        h.st[i] = c.st;
        return;
      }
      h.st[i] ??= c.st;
      if (Math.abs(c.st - h.st[i]) > K.move) {
        h.seen.push(i);
        if (!act.guarded(i, "fish", h.by, false)) act.bonk(i, "fish", h.by);
      } else if (h.life <= DT * 1.5) {
        h.seen.push(i);
        act.say("froze", i, { by: h.by });
        act.style(i, RULES.style.dodge);
      }
    });
  }
  R.fishes = alive(R.fishes);
}

// ---------- drums ----------
/** Five drums on the road, a beat apart and never in one line. Whoever is there first has the beat; four in a row end in a solo. */
export function layDrums(R, c) {
  const D = RULES.drums;
  const { T, r } = R;
  const step = Math.max(15, c.v * D.beat);
  let side = c.d > 0 ? -1 : 1;
  return Array.from({ length: D.n }, (_, n) => {
    const d = side * (0.9 + r() * (T.def.half - 3));
    side = r() < 0.75 ? -side : side;
    return { ...T.on(c.s + step * (n + 1.7), d), n, gone: false };
  });
}
export function stepDrums(R) {
  const { T, cars, act, F } = R;
  for (const h of R.drums) {
    h.life -= DT;
    for (const p of h.pads) {
      if (p.gone) continue;
      cars.forEach((c, i) => {
        if (p.gone || c.done || c.inside || !act.own(i)) return;
        const q = ahead(T, p.s, c.s);
        if (q < 0 || q > 4 || p.past?.includes(i)) return;
        (p.past ||= []).push(i);
        const S = (c.beat = c.beat?.id === h.id ? c.beat : { id: h.id, n: 0 });
        if (Math.abs(p.d - c.d) > RULES.drums.wide || highY(c, F) > 0.5) {
          if (i === h.by && S.n) act.say("offbeat", i);
          S.n = 0;
          return;
        }
        p.gone = true;
        S.n++;
        push(c, 1.16 + S.n * 0.06, 0.75);
        act.say("drum", i, { id: h.id, k: p.n, n: S.n, x: p.x, z: p.z });
        if (S.n < RULES.drums.solo || p.n !== RULES.drums.n - 1) return;
        S.n = 0;
        act.say("solo", i);
        act.style(i, 1);
        act.wave("drums", c, i);
      });
    }
  }
  R.drums = alive(R.drums);
}

// ---------- the hitch-hiker ----------
/** Beside the road, where neither a side road nor a roundabout is; null = no such place before the end. */
export function kerb(T, s, side) {
  for (let m = 0; m < 160; m += 5) {
    const q = T.on(s + m, side * (T.def.half + 0.7));
    if (T.open && s + m > T.goal - 30) return null;
    const clear =
      !T.closed.some((b) => Math.abs(b.s - q.s) < 14) &&
      !T.rings.some((g) => q.s > g.a - 15 && q.s < g.b + 15) &&
      T.at(q.s).ex[side > 0 ? 1 : 0] < 0.6;
    if (clear) return { ...q, side };
  }
  return null;
}
export function stepTremps(R) {
  const { T, cars, act, F } = R;
  const K = RULES.tremp;
  /** Close enough to the edge to open the door? */
  const skims = (c, o) =>
    Math.abs(ahead(T, o.s, c.s)) < 2.6 && Math.abs(c.d - o.side * T.def.half) < K.close && highY(c, F) < 0.6;
  for (const h of R.tremps) {
    h.life -= DT;
    if (h.rider < 0) {
      cars.forEach((c, i) => {
        if (h.rider >= 0 || c.done || !act.own(i) || c.hit > 0 || !skims(c, h.at)) return;
        board(R, h, i);
        act.say("pickup", i, { id: h.id, by: h.by });
      });
      if (h.rider < 0 && cars.every((c) => ahead(T, h.at.s, c.s) > 15)) h.life = Math.min(h.life, 1);
      continue;
    }
    const c = cars[h.rider];
    if (!act.own(h.rider)) continue;
    if (c.hit > 0 || c.done || ahead(T, h.to.s, c.s) > 6) {
      h.life = 0;
      if (!c.done) act.say("bail", h.rider, { id: h.id, hurt: c.hit > 0 });
    } else if (skims(c, h.to)) {
      h.life = 0;
      act.say("dropoff", h.rider, { id: h.id });
      c.fuel = RULES.tank;
      push(c, 1.4, 1.2);
      present(R, c);
    }
  }
  R.tremps = alive(R.tremps);
}
export function board(R, h, i) {
  h.rider = i;
  h.life = RULES.tremp.ride;
}

// ---------- the rope ----------
/** The hook flies straight; the first car in its way pulls the one who threw it, until that one lets go. */
export function stepHooks(R) {
  const { T, cars, act, F } = R;
  for (const h of R.hooks) {
    h.life -= DT;
    h.s = T.wrap(h.s + h.v * DT);
    h.d += h.dv * DT;
    Object.assign(h, act.place(h.s, h.d));
    if (Math.abs(h.d) > T.def.half + 5) h.life = 0;
    if (!act.own(h.by)) {
      if (cars[h.by].rope) h.life = 0;
      continue;
    }
    const k = cars.findIndex((c, i) => i !== h.by && !c.done && !c.inside && near(c, h, 2.4) && highY(c, F) < 0.6);
    if (k < 0) continue;
    h.life = 0;
    if (cars[k].shield > 0 || cars[k].safe > 0) act.say("slipped", h.by, { k });
    else {
      cars[h.by].rope = { k, t: RULES.rope.time, gap: 20 };
      act.say("hooked", h.by, { k });
    }
  }
  R.hooks = alive(R.hooks);
  cars.forEach((c, i) => {
    if (!c.rope) return;
    const o = cars[c.rope.k];
    const q = (c.rope.gap = ahead(T, c.s, o.s));
    if (act.own(c.rope.k)) {
      // the one in front feels it, and shakes it off with two jumps
      o.tow = { by: i, t: 0.1, shook: o.tow?.by === i ? o.tow.shook : 0 };
      if (o.tow.shook >= 2) {
        o.tow = null;
        act.say("cut", c.rope.k, { by: i });
        c.rope = null;
        return;
      }
    }
    if (!act.own(i)) return;
    c.rope.t -= DT;
    if (c.rope.t <= 0 || c.hit > 0 || o.done || q < 4.6 || q > RULES.rope.far) {
      c.rope = null;
      act.say("slack", i);
      return;
    }
    push(c, RULES.rope.pull);
    const p = T.at(c.s);
    const side = clamp(o.d - c.d, -3, 3) * 2.2 * DT;
    c.kx += p.rx * side;
    c.kz += p.rz * side;
  });
}
/** The best moment to let go: close behind the other car. */
export const sweet = (c) => c.rope && c.rope.gap < RULES.rope.sweet;
/** Let go: at the right moment it is a sling, and the steering decides which side it throws one to. */
export function letGo(R, i) {
  const c = R.cars[i];
  const good = sweet(c);
  c.rope = null;
  push(c, good ? RULES.rope.fling : 1.18, good ? RULES.rope.flingTime : 0.5);
  const p = R.T.at(c.s);
  const side = clamp(c.st, -1, 1) * (good ? 15 : 5);
  c.kx += p.rx * side;
  c.kz += p.rz * side;
  R.act.say("fling", i, { good });
}

// ---------- sharing a ride ----------
/** Two rivals are one team as long as they stay close together; when the ring is full, both are paid. */
export function stepPools(R) {
  const { cars, act } = R;
  const P = RULES.pool;
  cars.forEach((c, i) => {
    if (!c.pool) return;
    const o = cars[c.pool.k];
    const close = dist(c, o) < P.near;
    for (const [k, q] of [
      [i, c],
      [c.pool.k, o],
    ])
      if (close && act.own(k)) push(q, P.top);
    if (!act.own(i)) return;
    c.pool.t -= DT;
    c.pool.fill = clamp(c.pool.fill + (close ? DT / P.time : -DT * P.leak), 0, 1);
    if (c.pool.fill >= 1) {
      const { k } = c.pool;
      c.pool = null;
      act.say("pooled", i, { k });
      paid(R, i);
      paid(R, k);
    } else if (c.pool.t <= 0 || c.done || o.done) {
      c.pool = null;
      act.say("parted", i);
    }
  });
}
export function paid(R, i) {
  const c = R.cars[i];
  if (!R.act.own(i)) return;
  c.fuel = RULES.tank;
  push(c, 1.42, 1.6);
}

// ---------- aiming ----------
/** A ring runs up the road before the car; the second press stops it. */
export function stepAim(R, c, i) {
  if (!c.aim) return;
  c.aim.m += RULES.aim.v * DT;
  if (c.aim.m >= RULES.aim.far) R.act.fire(i);
}
