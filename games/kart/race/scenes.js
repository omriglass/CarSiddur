// What stands beside the road and takes part in the race. The track knows where there is room (T.sites, found once); every race deals its
// own hand of scenes from the seed, so all phones see the same ones and the next race has others. Pure code: the pictures are in scene/.
import { ahead, clamp, dist, near, rng, RULES } from "./rules.js";
import { powerOf } from "./powers.js";
import { DT, hopY } from "./sim.js";
import { makeSolids } from "./ground.js";

const hyp = Math.hypot;
export const TURN = 0.85; // how far a scene in a field turns towards those who come
export const BIG = 1.3; // and how much larger than life it is, to be seen at speed
export const ROOM = 13; // the radius of a place for a scene
export const STRIP = { long: 150, d: 7, r: 4.5 }; // a free strip along the road: d metres beyond the verge

/** The scenes, by the kind of place they need. crowd = people and lights: never two of those one after the other. */
const DECK = {
  field: ["camp", "cinema", "wedding", "bales", "sunflowers", "gun", "harvest", "kites", "pool"],
  strip: ["signs", "gazelles"],
};
const CROWD = new Set(["camp", "cinema", "wedding", "pool"]);
const SKY = ["storks", "cranes", "starlings"];

/** Everything the map knows that a scene must not stand on: [x, z, radius], found through squares of 40 m. */
function obstacles(T) {
  const M = T.def.land || {};
  const cells = new Map();
  const put = (x, z, r) => {
    const key = `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([x, z, r]);
  };
  const line = (a, from, k, r) => {
    for (let i = from; i + 3 < a.length; i += 2) {
      const [ax, az, bx, bz] = [a[i] / k, a[i + 1] / k, a[i + 2] / k, a[i + 3] / k];
      const n = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / 4));
      for (let j = 0; j <= n; j++) put(ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, r);
    }
  };
  for (const w of M.roads || []) line(w, 1, 10, Math.abs(w[0]) + 1);
  for (const w of M.houses || []) line(w, 2, 10, 3);
  for (const w of M.pads || []) line(w, 0, 10, 4);
  for (const w of M.rails || []) line(w, 0, 1, 2);
  for (const w of M.poles || []) for (let i = 0; i + 1 < w.length; i += 2) put(w[i], w[i + 1], 1);
  for (const w of M.streams || []) line(w, 1, 1, 6);
  for (const [x, z, , r] of M.rounds || []) put(x, z, r + 3);
  for (const b of T.closed || []) put(b.x, b.z, b.half + 5);
  for (const [s, e] of M.bays || []) {
    const q = T.on(s, e * 9);
    put(q.x, q.z, 7);
  }
  return (x, z, r) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of cells.get(`${Math.floor(x / 40) + i},${Math.floor(z / 40) + j}`) || [])
          if (hyp(o[0] - x, o[1] - z) < o[2] + r) return false;
    return true;
  };
}

/** Where a track has room: { kind: "field" | "strip" | "bend", s, side, d, x, z, th }; th looks at the road. */
export function findSites(T) {
  if (T.def.toy) return []; // the rooms are full enough
  const free = obstacles(T);
  const edge = T.def.half + T.verge;
  const out = [];
  const spot = (kind, s, side, d) => {
    const q = T.on(s, side * d);
    return { kind, s: q.s, side, d: side * d, x: q.x, z: q.z, th: q.th + (side * Math.PI) / 2 };
  };
  const alone = (x, z, r) => {
    const q = T.locate(x, z);
    return hyp(q.p.x - x, q.p.z - z) > edge + r - 0.6;
  };
  const wild = (s, side, lim = "lim") => {
    const p = T.at(s);
    return !(p[lim][side > 0 ? 1 : 0] <= 40) && !T.rings.some((g) => s > g.a - 40 && s < g.b + 40);
  };
  const first = T.start + 110;
  const last = T.open ? T.goal - 90 : T.len - 40;
  for (const b of T.bends) {
    const s = b.to + 10;
    const side = b.turn > 0 ? -1 : 1; // the outside of the bend, where one looks when leaving it
    const q = spot("bend", s, side, T.def.half + 5);
    if (s < first || s > last || Math.abs(b.turn) < 0.6 || !wild(s, side, "wide") || !free(q.x, q.z, 3)) continue;
    if (!alone(q.x, q.z, 5 - T.verge)) continue;
    q.th += side * 0.6;
    out.push({ ...q, from: b.from, to: b.to });
  }
  const busy = (s, room) => out.some((o) => Math.abs(o.s - s) < room + (o.kind === "strip" ? STRIP.long / 2 : 0));
  let want = "field";
  let hand = 1;
  for (let s = first; s < last; s += 6) {
    if (busy(s, want === "strip" ? 125 : 70)) continue;
    for (const side of [hand, -hand]) {
      if (want === "strip") {
        let ok = s + STRIP.long / 2 < last && s - STRIP.long / 2 > first;
        for (let m = -STRIP.long / 2; ok && m <= STRIP.long / 2; m += 8) {
          const q = T.on(s + m, side * (edge + STRIP.d));
          ok = wild(s + m, side) && Math.abs(T.at(s + m).k) < 0.012 && free(q.x, q.z, STRIP.r) && alone(q.x, q.z, 5);
        }
        if (!ok) continue;
      }
      const q = spot(want, s, side, want === "strip" ? edge + STRIP.d : edge + ROOM - 4);
      if (want === "field") q.th += side * TURN; // turned a little towards those who come
      if (want === "field" && !(wild(s, side) && free(q.x, q.z, ROOM) && alone(q.x, q.z, ROOM - 5))) continue;
      out.push(q);
      hand = -side;
      break;
    }
    const n = out.filter((o) => o.kind !== "bend").length;
    want = n % 4 === 3 ? "strip" : "field"; // now and then a strip; where there is none, the next field will do
    if (want === "strip" && s - Math.max(0, ...out.map((o) => o.s)) > 420) want = "field";
  }
  return out.sort((a, b) => a.s - b.s);
}

/** What of a scene is solid, in its own metres: [along the road, towards the road, radius]. */
const SOLID = {
  camp: [
    [-6.5, 6, 0.25],
    [6.5, 6, 0.25],
    [-9, -2, 1.6],
    [-5.5, -7, 1.6],
    [9, -3, 1.6],
    [5.5, -8, 1.6],
    [0, -9.5, 1.3],
  ],
  cinema: [
    [-5, -6, 0.3],
    [5, -6, 0.3],
  ],
  wedding: [
    [-9, 3, 0.9],
    [9, 3, 0.9],
    [0, -7, 1.6],
  ],
  harvest: [
    [0, 0, 2.4],
    [2.4, 0, 2],
    [-2.4, 0, 2],
  ],
  gun: [[0, 6, 0.9]],
  kites: [],
  pool: [[-7, -3, 0.5]],
  bend: [[0, 0, 1.4]],
};
/** A point of a scene in the world: u along the road, w towards it. */
export const inScene = (q, u, w) => {
  const k = q.room === "strip" ? 1 : BIG;
  return {
    x: q.x + (u * Math.cos(q.th) + w * Math.sin(q.th)) * k,
    z: q.z + (w * Math.cos(q.th) - u * Math.sin(q.th)) * k,
  };
};

/** The hand of one race: R.scenes, R.sky and what of them stops a car. */
export function dealScenes(T, seed) {
  const r = rng(seed ^ 0x3a7d);
  const shuffled = (list) => {
    const L = [...list];
    for (let i = L.length - 1; i > 0; i--) {
      const k = Math.floor(r() * (i + 1));
      [L[i], L[k]] = [L[k], L[i]];
    }
    return L;
  };
  const decks = { field: shuffled(DECK.field), strip: shuffled(DECK.strip) };
  let last = null;
  const take = (kind) => {
    if (!decks[kind].length) decks[kind] = shuffled(DECK[kind]); // only a very long road sees something twice
    const D = decks[kind];
    const k = Math.max(
      0,
      D.findIndex((q) => !(CROWD.has(q) && CROWD.has(last))),
    );
    return (last = D.splice(k, 1)[0]);
  };
  /** So many of the places of a kind, spread over the whole road and never the same ones: each scene should be a surprise. */
  const some = (kind, every, most) => {
    const L = T.sites.filter((q) => q.kind === kind);
    const n = Math.min(L.length, most, Math.max(1, Math.round(T.run / every)));
    return Array.from({ length: n }, (_, i) => L[Math.floor(((i + 0.15 + r() * 0.7) / n) * L.length)]);
  };
  const places = [...some("field", 620, 14), ...some("strip", 2100, 4), ...some("bend", 1700, 4)];
  const scenes = [...new Set(places)]
    .sort((a, b) => a.s - b.s)
    .map((q, id) => ({
      ...q,
      id,
      room: q.kind,
      kind: q.kind === "bend" ? "judges" : take(q.kind),
    }));
  const fields = scenes.filter((q) => q.room === "field");
  if (fields.length && !fields.some((q) => q.kind === "camp")) fields[Math.floor(r() * fields.length)].kind = "camp"; // every road has its camp
  const spare = fields.filter((q) => q.kind !== "camp");
  if (spare.length > 2 && r() < 0.35) spare[Math.floor(r() * spare.length)].kind = "lost"; // the car nobody brought back
  for (const q of scenes) {
    if (q.kind === "bales") q.pins = pinsOf(T, q);
    if (q.kind === "wedding") q.bouquet = { t: -1, d: (r() * 1.3 - 0.65) * T.def.half, taken: false };
    if (q.kind === "gun") q.phase = r() * RULES.gun.every;
  }
  const solids = makeSolids();
  for (const q of scenes)
    for (const [u, w, rad] of SOLID[q.kind === "judges" ? "bend" : q.kind] || []) {
      const p = inScene(q, u, w);
      solids.circle(p.x, p.z, rad * BIG);
    }
  for (const q of scenes) if (q.kind === "signs") for (const p of boardsOf(T, q)) solids.circle(p.x, p.z, 0.2);
  // the places that no scene got have trees instead
  const used = new Set(scenes.map((q) => T.sites[T.sites.findIndex((o) => o.s === q.s)]));
  const groves = [];
  for (const q of T.sites)
    if (q.kind === "field" && !used.has(q) && r() < 0.6)
      for (let n = 0; n < 5; n++) {
        const a = r() * 6.283;
        const m = 3 + r() * 8;
        const p = inScene(q, Math.cos(a) * m, Math.sin(a) * m);
        groves.push({ ...p, kind: ["oak", "euca", "acacia", "shady"][Math.floor(r() * 4)], s: 0.6 + r() * 0.5 });
        solids.circle(p.x, p.z, 0.35);
      }
  const from = T.start + 60;
  const sky = shuffled(SKY).map((kind, i) => ({
    kind,
    s: from + ((i + 0.25 + r() * 0.5) / SKY.length) * (T.open ? T.goal - from : T.len),
    side: r() < 0.5 ? -1 : 1,
    seed: r() * 100,
  }));
  return { scenes, sky, solids, groves };
}

/** Ten straw people stand like skittles beside the road, the first one towards whoever comes. */
function pinsOf(T, q) {
  const { row, wide, d } = RULES.bales;
  const out = [];
  for (let k = 0; k < 4; k++)
    for (let n = 0; n <= k; n++) {
      const at = q.side * (T.def.half + d + (n - k / 2) * wide);
      out.push({ ...T.on(q.s - 4 + k * row, at), k, n, down: 0 });
    }
  return out;
}
/** The four boards of a sentence, in the order one reads them. */
export const boardsOf = (T, q) => [-60, -26, 8, 42].map((m) => T.on(q.s + m, q.side * (T.def.half + T.verge + 2)));

/** Which way the water cannon points: 0 = along the field … 1 = right across the road; and whether the road is getting wet. */
export function gunAt(q, t) {
  const u = ((t + q.phase) % RULES.gun.every) / RULES.gun.every;
  const over = Math.sin(u * 2 * Math.PI);
  return { over, wet: over > RULES.gun.wet };
}

/** One step of whatever takes part. */
export function stepScenes(R) {
  for (const q of R.scenes) STEP[q.kind]?.(R, q);
}
const mine = (R, q, reach, f) =>
  R.cars.forEach((c, i) => {
    if (c.done || c.inside || Math.abs(ahead(R.T, q.s, c.s)) > reach) return;
    f(c, i, R.act.own(i));
  });

const STEP = {
  /** Three pensioners give marks for the slide through the bend before them. */
  judges(R, q) {
    const J = RULES.judges;
    mine(R, q, q.s - q.from + 40, (c, i, own) => {
      const u = ahead(R.T, q.from - 6, c.s);
      if (u < 0) return;
      const S = ((c.shows ||= {})[q.id] ||= { slide: 0, bad: 0, mark: 1, given: false });
      if (S.given) return;
      if (c.drift) S.slide += DT * clamp(c.v / 22, 0.4, 1.3);
      if (c.rug || c.bump > 0.3 || c.hit > 0) S.bad = Math.min(3, S.bad + DT * 6);
      S.mark = clamp(Math.round(1 + (9 * S.slide) / J.full - S.bad), 1, 10);
      if (ahead(R.T, q.s - 3, c.s) < 0) return;
      S.given = true;
      if (!own) return;
      R.act.say("judged", i, { n: S.mark, id: q.id });
      if (S.mark >= J.great) c.fuel = Math.min(RULES.tank, c.fuel + 1);
      else if (S.mark >= J.good) R.act.style(i, RULES.style.slide);
    });
  },

  /** Straw skittles: the first one, hit in the middle, takes all the others along. */
  bales(R, q) {
    const B = RULES.bales;
    for (const p of q.pins) if (p.down > 0) p.down = Math.max(0, p.down - DT);
    mine(R, q, 30, (c, i, own) => {
      if (hopY(c, R.F) + c.alt > 1.4) return;
      const hit = q.pins.filter((p) => p.down <= 0 && near(c, p, 1.35));
      if (hit.length) {
        const S = (c.bowl = c.bowl?.id === q.id ? c.bowl : { id: q.id, n: 0 });
        S.t = 0.7;
        for (const p of hit) {
          // straight and fast: everything behind this one falls too
          const full = p.k === 0 && Math.abs(p.d - c.d) < B.sweet && c.v > B.fast;
          for (const o of q.pins) {
            const behind = full || o === p || (o.k === p.k + 1 && (o.n === p.n || o.n === p.n + 1));
            if (o.down > 0 || !behind) continue;
            o.down = B.back;
            o.push = { vx: Math.sin(c.mv) * c.v + (o.n - o.k / 2) * 3, vz: Math.cos(c.mv) * c.v, t: R.t };
            S.n++;
            if (own) R.act.say("pin", i, { x: o.x, z: o.z });
          }
          if (own) c.v *= 0.97;
        }
      }
      if (!c.bowl || c.bowl.id !== q.id || (c.bowl.t -= DT) > 0) return;
      const { n } = c.bowl;
      c.bowl = null;
      if (!own) return;
      R.act.say("bowled", i, { n });
      if (n >= 10) c.fuel = RULES.tank;
      else R.act.style(i, n * 0.09);
    });
  },

  /** The water cannon of the field: it swings over the road, which is wet for that long; it also washes the mud off. */
  gun(R, q) {
    if (!gunAt(q, R.t).wet) return;
    mine(R, q, RULES.gun.wide, (c, i, own) => {
      if (!own || c.rug || c.alt > 1) return;
      if (c.mud > 0) {
        c.mud = 0;
        R.act.say("washed", i);
      } else if (!(c.wet > 0) && c.shield <= 0) R.act.say("wet", i);
      if (c.shield <= 0) c.wet = Math.max(c.wet, 0.3);
    });
  },

  /** The bride throws her flowers over the road when the first car comes; whoever drives under them, or over them, has them. */
  wedding(R, q) {
    const B = q.bouquet;
    if (B.taken) return;
    if (B.t < 0) {
      if (R.cars.some((c) => !c.done && ahead(R.T, c.s, q.s) < RULES.bouquet.see && ahead(R.T, c.s, q.s) > 0)) B.t = 0;
      return;
    }
    B.t += DT;
    if (B.t < RULES.bouquet.fly) return;
    const at = R.T.on(q.s + 6, B.d);
    R.cars.forEach((c, i) => {
      if (B.taken || !R.act.own(i) || c.done || c.alt > 2 || !near(c, at, 2.2)) return;
      B.taken = true;
      R.act.say("bouquet", i, { id: q.id });
      present(R, c);
    });
  },

  /** The car that was never brought back stands in the field; whoever finds it gets everything that was left in it. */
  lost(R, q) {
    if (q.found) return;
    mine(R, q, 25, (c, i, own) => {
      if (q.found || !own || !near(c, inScene(q, 0, RULES.lost.w), RULES.lost.near)) return;
      q.found = true;
      R.act.say("found", i, { id: q.id });
      c.fuel = RULES.tank;
      present(R, c);
    });
  },
};
/** A golden crate's worth: the car's own power, or fuel for whoever has his hands full. */
export function present(R, c) {
  if (c.item) c.fuel = RULES.tank;
  else {
    c.item = powerOf(c.spec.id, R.r);
    c.roll = 0.35;
  }
}
/** What another phone tells about a scene. */
export function hearScene(R, e) {
  const q = R.scenes[e.id];
  if (!q) return;
  if (e.e === "bouquet" && q.bouquet) q.bouquet.taken = true;
  if (e.e === "found") q.found = true;
}
export { dist };
