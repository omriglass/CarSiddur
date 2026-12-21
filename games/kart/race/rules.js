// Every number of the race in one place (owner: "wild", and most powers need timing or aim).

export const RULES = {
  spin: 1.15, // seconds lost to a hit …
  safe: 1.6, // … and seconds of protection after it
  boxBack: 4, // seconds until a crate returns …
  boxBackLast: 2, // … and once somebody is near the end
  roll: 0.9, // seconds the item wheel turns
  start: 0.4, // pressing the button this soon after "go" is a perfect start

  // ordinary items
  shield: 3,
  perfect: 0.45, // raised this shortly before the hit, the shield throws the hit back
  mud: 3.4,
  mudV: 40,
  mudLife: 1.9,
  mudTop: 0.86,
  splash: 5,
  hole: 40,
  water: { life: 14, long: 34, behind: 8 }, // a sprinkler wets the road behind you
  police: { v: 45, life: 9, behind: 42, reach: 220, ticket: 1.9, field: 0.7 }, // field = seconds off the road until the patrol gives up
  tractor: 14,
  tractorV: 9,
  herd: { life: 13, n: 5, v: 2, wide: 1.55 }, // cows that cross the road
  lead: 60, // tractor and herd: metres before the leader
  cast: 1, // car swap: seconds until it happens …
  castFar: 90, // … and how far ahead it reaches

  // the eight golden powers
  swarm: { n: 5, v: 64, life: 7, cling: 4.5, slow: 0.72, drag: 2.6, steal: 1.5 }, // steal = seconds for one portion of fuel
  quake: { air: 1.2, top: 1.4, high: 9, v: 62, reach: 48, lift: 1.1 },
  slowmo: { v: 130, reach: 150, time: 2.6, tempo: 0.45 },
  vortex: { lead: 50, life: 5, pull: 13, eat: 3, back: 9, carry: 0.85 },
  skyway: { time: 5, high: 4, top: 1.3, every: 34, gate: 1.9, paid: 0.75, paidTop: 1.55 }, // toll gates on it: through the middle = a push
  portal: { lead: 38, life: 3, wide: 3.3, jump: 110 },
  train: { time: 8, n: 3, roll: 9, spread: 0.68 },
  barrage: { open: 0.8, n: 7, reach: 160, first: 1.3, gap: 0.2, hit: 3.3, blast: 7 }, // blast = whoever is this near is pushed aside

  // fuel and speed
  tank: 3,
  startFuel: 1,
  canBack: 1.6,
  draft: 0.05, // extra speed right behind another car
  sling: { charge: 1.1, time: 0.95, top: 1.24, keep: 0.5 }, // after that long in its wind shadow, pulling out to pass gives a push
  petrol: { time: 1.0, top: 1.42 },
  diesel: { time: 1.9, top: 1.33 }, // one portion of boost
  battery: 9, // seconds of sliding that give the plug-in hybrid one portion
  style: { slide: 0.34, close: 0.34, dodge: 0.25 }, // good driving fills the tank: a long slide, a near miss, a jump over trouble
  help: { from: 30, full: 200, gold: 0.5, tank: 2, burn: 0.6 }, // who is far behind the leader (metres: from … full): own power in any crate, more fuel, longer boosts
  urea: 1.5, // laps a full tank lasts …
  ureaLow: 0.3, // … and the share below which the smoke starts
};

/** Computer drivers: skill, top speed, how much they wait for you when ahead and hurry when behind, how often they use items. */
export const LEVELS = {
  easy: { name: "קל", skill: 0.2, top: 0.92, wait: 0.13, rush: 0.01, act: 0.4 },
  mid: { name: "בינוני", skill: 0.42, top: 0.96, wait: 0.1, rush: 0.035, act: 0.7 },
  hard: { name: "קשה", skill: 0.65, top: 1, wait: 0.06, rush: 0.06, act: 1 },
  wild: { name: "מטורף", skill: 0.95, top: 1.015, wait: 0.025, rush: 0.08, act: 1.5 },
};

/** What a crate holds, by place: the first, the front half, the back half. */
export const ODDS = [
  { hole: 4, water: 4, shield: 3 },
  { hole: 2, water: 2.5, shield: 2.5, mud: 3.5, police: 2.5 },
  { tank: 3.5, mud: 3, police: 3, tractor: 1.8, herd: 2.2, swap: 2.5, shield: 1 },
];

/** Things that run out by themselves on a car. */
export const TIMERS = ["shield", "mud", "nitro", "leap", "slowmo", "slowed", "skyway", "train"];

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Chance from a seed: the same race on every phone. */
export const rng = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Is o within q metres of the car? */
export const near = (c, o, q) =>
  !c.inside && Math.abs(c.x - o.x) < q && Math.abs(c.z - o.z) < q && Math.hypot(c.x - o.x, c.z - o.z) < q;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** How far b is ahead of a along the track; on a closed one -len/2 … len/2. */
export const ahead = (T, a, b) => {
  if (T.open) return T.gap(a, b);
  const d = (((b - a) % T.len) + T.len) % T.len;
  return d > T.len / 2 ? d - T.len : d;
};
/** Where the cows of a herd are, h.age seconds after they set out: two groups with a gap to drive through. */
export function cowsOf(T, h) {
  const { n, v } = RULES.herd;
  const half = T.def.half;
  return Array.from({ length: n }, (_, i) => {
    const d = h.side * (-half - 1.5 - (i % 3) * 2.5 - (i > 2 ? 11 : 0) + v * h.age * (0.92 + 0.05 * (i % 4)));
    const q = T.on(h.s + (i % 2 ? 3 : -2) + i * 0.8, clamp(d, -half - 9, half + 9));
    return { x: q.x, z: q.z, d: q.d, s: q.s, th: q.th - (h.side * Math.PI) / 2, i };
  });
}
/** The toll gates on the road of light, for whoever is on it: the next one after s, and how far to the side it stands. */
export function tollGate(T, s) {
  const k = Math.ceil(s / RULES.skyway.every);
  return { s: k * RULES.skyway.every, d: Math.sin(k * 2.4) * (T.def.half - 2.4) };
}
