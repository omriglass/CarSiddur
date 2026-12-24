// A race on several phones (docs/KART_DESIGN_2026-12.md §3). Every phone runs the whole race; each decides only about its own cars:
// the person's, and on the host's phone also the computer drivers'. It tells the others, 15 times a second, where its cars are and what
// they press, and at once what happened to them and what they threw on the road. Nothing here knows about browsers, so Node can test it.
import { highY } from "./actions.js";
import { stepCar, DT } from "./sim.js";
/** Everything about a car that another phone needs; zero, false and null are left out. */
const KEYS = [
  "x",
  "z",
  "th",
  "mv",
  "v",
  "st",
  "yr",
  "soft",
  "wet",
  "s",
  "d",
  "i",
  "prog",
  "lap",
  "lapStart",
  "t",
  "drift",
  "level",
  "charge",
  "hop",
  "held",
  "hit",
  "safe",
  "rest",
  "slow",
  "back",
  "boost",
  "bk",
  "band",
  "kx",
  "kz",
  "nitro",
  "mud",
  "shield",
  "leap",
  "toss",
  "alt",
  "fall",
  "slowmo",
  "slowed",
  "skyway",
  "train",
  "show",
  "pearls",
  "tempo",
  "cast",
  "cars",
  "cling",
  "inside",
  "aim",
  "rope",
  "pool",
  "smoke",
  "item",
  "roll",
  "doneAt",
  "done",
];
const NULLS = new Set(["cast", "cars", "cling", "inside", "item", "aim", "rope", "pool"]),
  OBJECTS = [
    "hazards",
    "shots",
    "waves",
    "marks",
    "minis",
    "portals",
    "patrols",
    "rallies",
    "fishes",
    "drums",
    "tremps",
    "hooks",
  ],
  QUIET = new Set([
    "box",
    "boom",
    "knock",
    "fuel",
    "filled",
    "hump",
    "hurdle",
    "stairs",
    "item",
    "no",
    "drop",
    "over",
    "charge1",
    "charge2",
    "urea",
    "wrong",
    "close",
    "sling",
    "pin",
    "washed",
    "offbeat",
    "slack",
  ]),
  SPAN = 1e6;
const JUMPS = new Set(["swap", "warp", "eaten", "out"]),
  SPOT = ["x", "z", "th", "mv", "v", "i", "s", "d", "prog", "lap", "lapStart", "inside"];
/** owner: for every car the number of its phone; me: this phone; host: the phone that also drives the computer's cars. */
export function claim(R, owner, me, host) {
  R.own = owner.map((p) => (p ?? host) === me);
  R.host = host === me;
  if (!R.id || Math.floor(R.id / SPAN) !== me) R.id = R.sent = me * SPAN;
  R.cars.forEach((c, i) => {
    if (R.own[i]) c.err = null;
  });
}
/** Where my cars are now. */
export function state(R) {
  const cars = {};
  R.cars.forEach((c, i) => {
    if (!R.own[i]) return;
    const o = {};
    for (const k of KEYS) if (c[k]) o[k] = c[k];
    if (c.in) o.q = c.in;
    cars[i] = o;
  });
  const m = { k: "s", t: R.t, cars };
  if (R.host) {
    m.g = R.gold;
    if (R.urea) m.u = R.urea;
  }
  return m;
}
/** What has to arrive: things thrown on the road since last time, and what happened to my cars. null = nothing. */
export function news(R, out) {
  const m = { k: "v", t: R.t },
    at = R.id;
  for (const k of OBJECTS) {
    const L = R[k].filter((o) => o.id > R.sent && o.id <= at);
    if (L.length) m[k] = L;
  }
  R.sent = at;
  const ev = out
    .filter((e) => !e.net && R.own[e.c] && !QUIET.has(e.e))
    .map((e) =>
      e.e === "down"
        ? { ...e, x: R.cars[e.c].x, z: R.cars[e.c].z }
        : JUMPS.has(e.e)
          ? { ...e, f: Object.fromEntries(SPOT.map((f) => [f, R.cars[e.c][f]])) }
          : e,
    );
  if (ev.length) m.e = ev;
  return Object.keys(m).length > 2 ? m : null;
}
export function hear(R, m) {
  for (const k of OBJECTS)
    if (m[k]) for (const o of m[k]) if (!R[k].some((q) => q.id === o.id)) R[k].push({ seen: [], ...o });
  if (m.e) R.inbox.push(...m.e);
}
/** News of cars: put them there, and then as far ahead as the message is old. What the eye would see as a jump is kept in c.err and fades. */
export function see(R, m, F) {
  for (const [i, o] of Object.entries(m.cars)) {
    const c = R.cars[i];
    if (!c || R.own[i] || m.t <= (c.heard ?? -1)) continue;
    const was = { x: c.x + (c.err?.x || 0), z: c.z + (c.err?.z || 0), th: c.th + (c.err?.th || 0) };
    c.heard = m.t;
    const end = c.doneAt;
    for (const k of KEYS)
      c[k] =
        o[k] ??
        (NULLS.has(k)
          ? null
          : k === "doneAt"
            ? undefined
            : k === "tempo" || k === "band" || k === "bk"
              ? 1
              : k === "done" || k === "held" || k === "back"
                ? false
                : 0);
    c.q = o.q || {};
    c.doneAt ??= end;
    c.done = c.doneAt !== undefined;
    if (!c.inside)
      for (let n = Math.min(20, Math.round((R.t - m.t) / DT)); n > 0; n--) {
        stepCar(c, c.q, R.T, F, DT * c.tempo);
        c.done = c.doneAt !== undefined;
      }
    const e = { x: was.x - c.x, z: was.z - c.z, th: Math.atan2(Math.sin(was.th - c.th), Math.cos(was.th - c.th)) };
    c.err = Math.hypot(e.x, e.z) < 9 ? e : null;
    if (c.done && !R.done.includes(+i)) R.done.push(+i);
  }
  if (m.g) R.gold = m.g;
  if (m.u && R.urea && !R.host) {
    if (m.u.f !== R.urea.f || R.urea.back > 1e6) R.urea = { ...m.u };
  }
}
/** After every step. */
export function fade(R) {
  const k = Math.exp(-9 * DT);
  R.cars.forEach((c, i) => {
    if (c.err) {
      c.err.x *= k;
      c.err.z *= k;
      c.err.th *= k;
    }
    if (!R.own[i] && R.t - (c.heard ?? R.t) > 0.7) c.q = { brake: true };
  });
} // silence: it rolls to a stop
export { highY };
