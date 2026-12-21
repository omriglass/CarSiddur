// The race, as pure code: no DOM, no clock, no randomness from outside. 60 fixed steps a second.
// A car only depends on its own state, its input and the track, so another phone can own another car (docs/KART_DESIGN_2026-12.md D2).
import { angDiff } from "./track.js";
export const DT = 1 / 60;

/** Every number that decides how driving feels. The tuning panel (?tune=1) edits a copy of this. */
export const FEEL = {
  top: 32, // top speed, units/s (a car is about 4 long)
  accel: 15, // pull at standstill
  turn: 1.75, // radians/s at full steering
  steerIn: 11, // how fast the wheel follows the finger
  grip: 9, // how fast the movement follows the nose
  driftGrip: 4.5, // the same while drifting: lower = wider slide
  driftTurn: 1.32, // turning strength in a drift
  driftHold: 0.42, // how far you can open a drift by steering out (1 = all the way straight)
  charge1: 0.75,
  charge2: 1.7, // seconds of drift for the small / big boost
  boost1: 0.75,
  boost2: 1.5, // seconds of boost they give
  coast: 2.2, // how gently the extra speed of a boost goes away (a crash, mud or the verge still take it at once)
  boostTop: 1.34,
  boostPull: 46,
  rug: 0.56, // top speed off the road
  hop: 0.4,
  hopHigh: 0.95, // jump: seconds in the air, height
  wallKeep: 0.82, // speed kept in a head-on bump is lower; this is for a glancing one
};

/** Stats 1–5 → multipliers, 12 points each; 3 is neutral. color = the real car's; flag = its usual flag, an id from flags.js (five cars are white).
 *  model = a body from cars/; size = length and width on the track; battery = drifting fills the tank;
 *  even = a hidden touch on top speed that makes the cars win equally often (found by sim.test.mjs). */
// even / road: a small trim of the top speed, found by thousands of races, so that every car wins about as often on a circuit / on a real road
export const CARS = [
  {
    id: "bruno",
    model: "mazda2",
    fuel: "petrol",
    even: 1.0237,
    road: 1.0187,
    size: [3.75, 1.56],
    name: "ברונו",
    color: 0xf4f3ee,
    flag: "blue",
    speed: 2,
    accel: 4,
    handling: 5,
    weight: 1,
  }, // Mazda 2, petrol
  {
    id: "shrek",
    model: "p2008",
    fuel: "petrol",
    even: 1.0086,
    road: 1.0033,
    size: [3.96, 1.63],
    name: "שרק",
    color: 0xf4f3ee,
    flag: "green",
    speed: 3,
    accel: 4,
    handling: 3,
    weight: 2,
  }, // Peugeot 2008, petrol
  {
    id: "hushi",
    model: "megane",
    fuel: "diesel",
    even: 1.0151,
    road: 1.025,
    size: [4.26, 1.67],
    name: "חושי",
    color: 0xc3c7cb,
    flag: "yellow",
    speed: 3,
    accel: 3,
    handling: 4,
    weight: 2,
  }, // Renault Megane Grand Coupe, diesel
  {
    id: "rita",
    model: "focus",
    fuel: "petrol",
    even: 1.0083,
    road: 0.9655,
    size: [4.3, 1.68],
    name: "ריטה",
    color: 0x868b91,
    flag: "red",
    speed: 3,
    accel: 3,
    handling: 3,
    weight: 3,
  }, // Ford Focus estate, petrol
  {
    id: "silvia",
    model: "arkana",
    fuel: "petrol",
    even: 0.9839,
    road: 0.9925,
    size: [4.2, 1.67],
    name: "סילביה",
    color: 0xf4f3ee,
    flag: "purple",
    speed: 4,
    accel: 3,
    handling: 3,
    weight: 2,
  }, // Renault Arkana, petrol
  {
    id: "marisa",
    model: "megane",
    fuel: "diesel",
    even: 0.969,
    road: 0.9712,
    size: [4.26, 1.67],
    name: "מריסה",
    color: 0x4a4e54,
    flag: "pink",
    speed: 5,
    accel: 2,
    handling: 3,
    weight: 2,
  }, // Renault Megane Grand Coupe, diesel
  {
    id: "tosia",
    model: "combo",
    fuel: "diesel",
    even: 0.9956,
    road: 1.018,
    size: [4.05, 1.7],
    name: "טוסיה",
    color: 0xf4f3ee,
    flag: "orange",
    speed: 3,
    accel: 2,
    handling: 2,
    weight: 5,
  }, // Opel Combo, diesel, tow hitch
  {
    id: "michel",
    model: "tiggo8",
    fuel: "petrol",
    battery: true,
    even: 0.9915,
    road: 1.005,
    size: [4.34, 1.71],
    name: "מישל",
    color: 0xf4f3ee,
    flag: "teal",
    speed: 4,
    accel: 3,
    handling: 1,
    weight: 4,
  }, // Chery, plug-in hybrid, 7 seats
];
const mul = (v, per) => 1 + (v - 3) * per;

export function newCar(track, spec, slot = 0) {
  const s = (track.open ? track.start : track.len) - 8 - slot * 6,
    p = track.at(s),
    side = slot % 2 ? 3 : -3;
  return {
    spec,
    x: p.x + p.rx * side,
    z: p.z + p.rz * side,
    th: p.th,
    mv: p.th,
    v: 0,
    st: 0,
    drift: 0,
    charge: 0,
    boost: 0,
    bk: 1,
    level: 0,
    hop: 0,
    held: false,
    hit: 0,
    safe: 0,
    slow: 0,
    kx: 0,
    kz: 0,
    knock: 0,
    band: 1,
    bump: 0,
    rug: false,
    wrong: 0,
    i: track.idx(s),
    s,
    d: side,
    lap: 0,
    prog: s - (track.open ? track.start : track.len),
    t: 0,
    laps: [],
    lapStart: 0,
    done: false,
  };
}

/** Height above the road while jumping. */
export const hopY = (c, F = FEEL) => (c.hop > 0 ? Math.sin((c.hop / F.hop) * Math.PI) * F.hopHigh : 0);

/** input: { steer: -1 (left) … 1 (right), drift: bool, brake: bool }. Returns event names for sound and effects. */
export function stepCar(c, input, track, F = FEEL, dt = DT) {
  // a shorter dt = slow motion for this car alone
  const ev = [],
    k = c.spec;
  const top0 = F.top * mul(k.speed, 0.011) * ((track.open && k.road) || k.even || 1),
    turn = F.turn * mul(k.handling, 0.05),
    grip = F.grip * mul(k.handling, 0.06),
    pull = F.accel * mul(k.accel, 0.14);
  const steer = c.hit > 0 ? 0 : Math.max(-1, Math.min(1, input.steer || 0)),
    press = input.drift && !c.held;
  c.held = !!input.drift;
  c.st += (steer - c.st) * Math.min(1, F.steerIn * dt);

  // one button: a press is a jump; kept down in a turn it becomes a drift, which ends on release (with a boost if it was long enough)
  if (press && c.hop <= 0 && c.hit <= 0) {
    c.hop = F.hop;
    ev.push("hop");
  }
  if (!c.drift && input.drift && Math.abs(c.st) > 0.22 && c.v > 12 && !c.rug && c.hit <= 0) {
    c.drift = Math.sign(c.st);
    c.charge = 0;
    c.level = 0;
  }
  if (c.drift && (!input.drift || c.v < 8)) {
    if (c.level && c.v >= 8) {
      c.boost = Math.max(c.boost, c.level === 2 ? F.boost2 : F.boost1);
      c.bk = Math.max(c.bk, F.boostTop);
      ev.push(c.level === 2 ? "boost2" : "boost1");
    }
    c.drift = 0;
    c.charge = 0;
    c.level = 0;
  }
  let w;
  if (c.drift) {
    const into = c.st * c.drift; // 1 = steering into the turn, -1 = steering out
    w = c.drift * turn * F.driftTurn * (1 - F.driftHold + F.driftHold * into);
    c.charge += dt * (0.8 + 0.5 * Math.max(0, into));
    const lv = c.charge > F.charge2 ? 2 : c.charge > F.charge1 ? 1 : 0;
    if (lv > c.level) {
      c.level = lv;
      ev.push("charge" + lv);
    }
  } else w = c.st * turn;
  const vf = Math.min(1, c.v / 9) * (1 - 0.16 * Math.min(1, c.v / F.top)); // no turning on the spot, a little lazier at speed
  c.th -= w * vf * dt;
  c.mv += angDiff(c.th, c.mv) * Math.min(1, (c.drift ? F.driftGrip : grip) * dt);

  // speed
  c.boost = Math.max(0, c.boost - dt);
  if (c.boost <= 0) c.bk = 1;
  for (const k of ["hit", "safe", "slow", "knock"]) c[k] = Math.max(0, c[k] - dt);
  const top =
    top0 *
    c.band *
    (c.hit > 0 ? 0.22 : c.slow > 0 ? 0.5 : c.boost > 0 ? c.bk : c.rug ? F.rug : 1) *
    (1 - 0.06 * Math.abs(c.drift ? 0 : c.st));
  if (input.brake) c.v = Math.max(0, c.v - 34 * dt);
  else if (c.v < top) c.v = Math.min(top, c.v + (c.boost > 0 ? F.boostPull : pull * (1.15 - c.v / top)) * dt);
  else
    c.v = Math.max(
      top,
      c.v -
        (c.hit > 0 || c.slow > 0
          ? 45
          : c.rug
            ? 30
            : c.mud > 0 || c.slowed > 0 || c.boost > 0
              ? 11
              : F.coast + 0.35 * (c.v - top)) *
          dt,
    );

  c.x += (Math.sin(c.mv) * c.v + c.kx) * dt;
  c.z += (Math.cos(c.mv) * c.v + c.kz) * dt; // k = a push from another car, fading
  const fade = Math.exp(-6 * dt);
  c.kx *= fade;
  c.kz *= fade;
  c.hop = Math.max(0, c.hop - dt);
  c.bump = Math.max(0, c.bump - dt);

  // where are we on the track
  const q = track.locate(c.x, c.z, c.i);
  c.i = q.i;
  c.d = q.d;
  const ds = track.open ? track.flat(q.s) - track.flat(c.s) : q.s - c.s,
    move = track.open ? ds : ds > track.len / 2 ? ds - track.len : ds < -track.len / 2 ? ds + track.len : ds;
  c.s = q.s;
  c.prog += move;
  const hand = q.d > 0 ? 1 : 0;
  c.rug = Math.abs(q.d) > q.p.half + 0.6 + q.p.ex[hand];
  // the border of the mat: slide along it, never stop dead
  const lim = q.p.wall[hand];
  if (Math.abs(q.d) > lim) {
    const side = Math.sign(q.d),
      over = Math.abs(q.d) - lim;
    c.x -= q.p.rx * side * over;
    c.z -= q.p.rz * side * over;
    c.d = side * lim;
    const off = angDiff(c.mv, q.p.th),
      fwd = Math.abs(off) < Math.PI / 2 ? q.p.th : q.p.th + Math.PI;
    const hit = Math.abs(Math.sin(off)) * c.v;
    if (hit > 5 && c.bump <= 0) {
      ev.push("bump");
      c.bump = 0.35;
      c.v *= Math.max(0.45, F.wallKeep - hit * 0.012);
      c.drift = 0;
      c.level = 0;
      c.charge = 0;
    }
    c.mv = fwd + side * 0.06 * (fwd === q.p.th ? 1 : -1); // a nudge back inwards
    c.th += angDiff(c.mv, c.th) * 0.16;
  }
  if (track.open && c.i < track.N && c.s > track.len - 8) {
    c.v *= 0.8;
    c.s = Math.min(c.s, track.len - 4);
  } // the end of the road
  c.wrong = Math.abs(angDiff(c.mv, q.p.th)) > 2 && c.v > 5 ? c.wrong + dt : 0;

  // laps: progress only counts forward, so driving back and forth over the line gives nothing
  if (!c.done) {
    c.t += DT;
    if (c.prog >= c.lap * track.run) {
      if (c.lap > 0) {
        c.laps.push(c.t - c.lapStart);
        ev.push(c.lap >= track.laps ? "finish" : "lap");
      }
      c.lapStart = c.lap > 0 ? c.t : 0;
      if (c.lap >= track.laps) c.done = true;
      else c.lap++;
    }
  }
  return ev;
}
