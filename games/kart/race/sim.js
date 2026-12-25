// The race, as pure code: no DOM, no clock, no randomness from outside. 60 fixed steps a second.
// A car only depends on its own state, its input and the track, so another phone can own another car (docs/KART_DESIGN_2026-12.md D2).
import { angDiff } from "./track.js";
import { power } from "./mods.js";
import { REACH } from "./ground.js";
export const DT = 1 / 60;

/** Every number that decides how driving feels. The tuning panel (?tune=1) edits a copy of this. */
export const FEEL = {
  top: 33, // top speed, units/s (a car is about 4 long)
  accel: 16, // pull at standstill
  turn: 1.75, // radians/s at full steering
  steerIn: 11, // how fast the wheel follows the finger
  grip: 9, // how fast the movement follows the nose
  driftGrip: 4.5, // the same while drifting: lower = wider slide
  rain: 0.68, // in the rain so much of the grip is left …
  rainDrift: 0.8, // … and so much of it in a drift
  rainCharge: 1.2, // but a slide gathers its push faster
  driftTurn: 1.32, // turning strength in a drift
  driftHold: 0.42, // how far a drift opens by steering out (1 = all the way straight)
  charge1: 0.7, // seconds of drift for the small …
  charge2: 1.6, // … and the big push out of the bend
  boost1: 0.75,
  boost2: 1.5, // seconds those pushes last
  coast: 2.2, // how gently the extra speed of a boost goes away (a crash, mud or a field still take it at once)
  boostTop: 1.34,
  boostPull: 46,
  brake: 34,
  rug: 0.5, // top speed deep in a field
  hop: 0.4,
  hopHigh: 0.95, // jump: seconds in the air, height
  bounce: 0.22, // how much of a crash comes back
  knocked: 0.62, // speed left while spinning from a hit: it costs time, it never stops the car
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
    even: 1.021,
    road: 1.0115,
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
    even: 1.0095,
    road: 1.0025,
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
    even: 1.0085,
    road: 1.028,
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
    even: 1.0076,
    road: 0.9893,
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
    even: 0.977,
    road: 0.9665,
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
    even: 0.9585,
    road: 0.9715,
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
    even: 1.013,
    road: 1.0265,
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
    even: 1.0045,
    road: 1.0045,
    size: [4.34, 1.71],
    name: "מישל",
    color: 0xf4f3ee,
    flag: "teal",
    speed: 4,
    accel: 3,
    handling: 1,
    weight: 4,
  }, // Chery, plug-in hybrid, 7 seats
  {
    id: "pnina",
    model: "mazda2",
    fuel: "petrol",
    even: 1.008,
    road: 1.0035,
    size: [3.75, 1.56],
    name: "פנינה",
    color: 0xeee4d8,
    flag: "pearl",
    speed: 2,
    accel: 4,
    handling: 5,
    weight: 1,
  }, // Mazda 2, petrol: the sister of Bruno
  {
    id: "susita",
    model: "susita",
    fuel: "petrol",
    prize: true, // at the end of the story (app/career.js); no computer driver ever takes it
    even: 1.026,
    road: 1.018,
    size: [3.2, 1.36],
    name: "ההגשמה",
    color: 0xf7f3e6,
    flag: "red",
    speed: 4,
    accel: 5,
    handling: 5,
    weight: 2,
  }, // Susita 12 estate, petrol: the first car of the kibbutz
];
/** The makes, as they are called on the road; in the order of CARS. */
export const MAKES = {
  mazda2: "Mazda 2",
  p2008: "Peugeot 2008",
  megane: "Renault Megane",
  focus: "Ford Focus",
  arkana: "Renault Arkana",
  combo: "Opel Combo",
  tiggo8: "Chery Tiggo 8",
  susita: "Sussita 12",
};
/** The numbers of the cars that anybody may drive, the computer too. */
export const FLEET = CARS.map((_, i) => i).filter((i) => !CARS[i].prize);
/** So many race together, however many cars there are. */
export const SEATS = 8;
const mul = (v, per) => 1 + (v - 3) * per;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newCar(track, spec, slot = 0) {
  const s = (track.open ? track.start : track.len) - 8 - slot * 6;
  const p = track.at(s);
  const side = slot % 2 ? 3 : -3;
  const car = { spec, x: p.x + p.rx * side, z: p.z + p.rz * side, th: p.th, mv: p.th, v: 0, st: 0, yr: 0 };
  const slide = { drift: 0, charge: 0, level: 0, held: false, boost: 0, bk: 1, hop: 0 };
  const trouble = {
    hit: 0,
    safe: 0,
    slow: 0,
    wet: 0,
    kx: 0,
    kz: 0,
    knock: 0,
    band: 1,
    bump: 0,
    rug: false,
    stuck: 0,
    wrong: 0,
  };
  const way = { i: track.idx(s), s, d: side, lap: 0, prog: s - (track.open ? track.start : track.len) };
  return { ...car, ...slide, ...trouble, ...way, t: 0, laps: [], lapStart: 0, done: false };
}

/** Height above the road while jumping. */
export const hopY = (c, F = FEEL) => (c.hop > 0 ? Math.sin((c.hop / F.hop) * Math.PI) * F.hopHigh : 0);

/** What this car's numbers make of the feel: heavier cars are calmer on the verge, light ones turn faster. */
export function statsOf(spec, track, F, mods = null) {
  const P = power(mods);
  const fast = track.def?.fast || 1; // a motorway: everybody drives so much faster
  const pace = track.def?.pace || 1; // narrow streets that wind up a hill: everybody a little slower
  return {
    top: F.top * fast * pace * P.top * mul(spec.speed, 0.011) * ((track.open && spec.road) || spec.even || 1),
    pull: F.accel * mul(spec.accel, 0.14) * (1 + (fast - 1) * 0.55) * P.pull,
    grip: F.grip * mul(spec.handling, 0.06) * P.grip,
    turn: F.turn * mul(spec.handling, 0.05) * P.turn,
    rug: F.rug + 0.02 * (spec.weight - 3) + P.field,
    push: P.push,
    last: P.last,
  };
}

/** The one button: a press is a jump; kept down in a turn it becomes a drift, which ends on release, with a push if it was long enough. */
function button(c, input, F, dt, ev, track, K) {
  const down = !!input.drift;
  // pressed on the stripe at the end of the roof, or just after it: a leap with a push that lasts until after the landing
  if (track.high && down && !c.held && c.hit <= 0 && c.s > track.lip && c.s < track.edge + 7) {
    c.boost = Math.max(c.boost, 2.3);
    c.bk = Math.max(c.bk, 1.3);
    ev.push("vault");
  }
  if (down && !c.held && c.hop <= 0 && c.hit <= 0 && !(c.air > 0.3)) {
    c.hop = F.hop;
    ev.push("hop");
  }
  c.held = down;
  if (!c.drift && down && !c.back && Math.abs(c.st) > 0.22 && c.v > 12 && !c.rug && c.hit <= 0) {
    c.drift = Math.sign(c.st);
    c.charge = c.level = 0;
  }
  if (!c.drift) return;
  if (!down || c.v < 8 || c.soft > 0.7) {
    if (c.level && c.v >= 8) {
      c.boost = Math.max(c.boost, (c.level === 2 ? F.boost2 : F.boost1) * K.last);
      c.bk = Math.max(c.bk, F.boostTop);
      ev.push(c.level === 2 ? "boost2" : "boost1");
    }
    c.drift = c.charge = c.level = 0;
    return;
  }
  c.charge += dt * (track.def?.rain ? F.rainCharge : 1) * (0.8 + 0.5 * Math.max(0, c.st * c.drift));
  const level = c.charge > F.charge2 ? 2 : c.charge > F.charge1 ? 1 : 0;
  if (level > c.level) {
    c.level = level;
    ev.push("charge" + level);
  }
}

/** Backwards: the car looks the way it looked (th) and goes the other way (mv = th + half a turn), v stays above zero. Only for who works the pedals (input.gas is a number): a
 *  brake kept down once the car stands puts it in reverse, gas brings it to a stand and then forward again. Answers what the wheels do now. */
const REVERSE = { top: 9, pull: 11, turn: 0.62 };
function gear(c, input, gas, F, dt) {
  // something else has turned it round meanwhile: a wall, a swap, a push
  if (c.back && Math.abs(angDiff(c.mv, c.th + Math.PI)) > 1.7) c.back = false;
  if (!c.back) {
    if (!(input.gas < 0.05) || !input.brake || c.v > 0.6 || c.hit > 0 || c.hop > 0 || c.air > 0 || c.done) return false;
    c.back = true;
    c.mv = c.th + Math.PI;
    c.drift = c.charge = c.level = 0;
  }
  const on = input.brake && input.gas < 0.05 && !(c.boost > 0);
  if (on) c.v = c.v < REVERSE.top ? Math.min(REVERSE.top, c.v + REVERSE.pull * dt) : c.v - F.coast * dt;
  else c.v = Math.max(0, c.v - (gas > 0 ? F.brake : 5) * dt);
  if (!on && c.v < 0.3) {
    c.back = false;
    c.mv = c.th;
    c.v = 0;
  }
  return true;
}

/** Light and direct (version 1): the wheel turns the nose, the movement follows it, no tyre ever lets go. */
function drive(c, input, K, F, dt, rain) {
  const soft = c.soft || 0; // 0 on the road … 1 in a field
  const wet = c.wet > 0;
  const into = c.st * c.drift; // 1 = steering into the drift, -1 = steering out
  const wheel = c.drift ? c.drift * F.driftTurn * (1 - F.driftHold + F.driftHold * into) : c.st;
  const lazy = Math.min(1, c.v / 9) * (1 - 0.16 * Math.min(1, c.v / F.top)) * Math.min(1, 40 / Math.max(1, c.v)); // no turning on the spot, a little calmer at speed
  // input.gas is missing on a phone (and for the computer): there the gas is always down. What throws the car on needs no foot on it
  const carried = c.boost > 0 || c.skyway > 0 || c.leap > 0 || c.alt > 0.3 || c.air > 0.3;
  const gas = input.gas === undefined || carried ? 1 : clamp(input.gas, 0, 1);
  const back = gear(c, input, gas, F, dt);
  c.yr = back ? -wheel * K.turn * REVERSE.turn * Math.min(1, c.v / 4) : wheel * K.turn * lazy;
  c.th -= c.yr * dt;
  const follow =
    (c.drift ? F.driftGrip : K.grip) * (wet ? 0.3 : rain ? (c.drift ? F.rainDrift : F.rain) : 1) * (1 - 0.3 * soft);
  c.mv += angDiff(back ? c.th + Math.PI : c.th, c.mv) * Math.min(1, follow * dt);

  c.boost = Math.max(0, c.boost - dt);
  if (c.boost <= 0) c.bk = 1;
  const field = 1 + (K.rug - 1) * soft * (c.boost > 0 ? 0.85 : 1);
  const state = c.hit > 0 ? F.knocked : c.slow > 0 ? 0.78 : (c.boost > 0 ? c.bk * K.push : 1) * field;
  if (back) return;
  const top =
    K.top *
    c.band *
    (c.calm || 1) *
    state *
    (1 - 0.06 * Math.abs(c.drift ? 0 : c.st)) *
    (gas < 1 ? 0.4 + 0.6 * gas : 1);
  if (!input.brake && gas < 0.05)
    c.v = Math.max(0, c.v - (2 + 0.13 * c.v + (c.v > top ? 6 * soft : 0)) * dt); // it rolls
  else if (input.brake) c.v = Math.max(0, c.v - F.brake * dt);
  else if (c.v < top) c.v = Math.min(top, c.v + (c.boost > 0 ? F.boostPull : K.pull * gas * (1.15 - c.v / top)) * dt);
  else {
    const hard = c.hit > 0 || c.slow > 0 ? 26 : soft > 0.2 ? 26 : c.mud > 0 || c.slowed > 0 || c.boost > 0 ? 11 : 0;
    c.v = Math.max(top, c.v - (hard || F.coast + 0.35 * (c.v - top)) * dt);
  }
}

/** Something solid with its face towards (nx, nz): slide along it, lose what went into it, never stick to it. way = which way the race goes here: whoever hits a wall head-on
 *  is turned along it in that direction, with almost half of the speed: a wall leads on, it does not stop anybody. */
function crash(c, nx, nz, depth, F, ev, way) {
  if (c.back) way = null; // backwards into something: it stops there
  c.x += nx * depth;
  c.z += nz * depth;
  let vx = Math.sin(c.mv) * c.v;
  let vz = Math.cos(c.mv) * c.v;
  const into = -(vx * nx + vz * nz);
  if (into <= 0) return;
  vx += (1 + F.bounce) * into * nx;
  vz += (1 + F.bounce) * into * nz;
  if (into > 3 && way) {
    const slide = vx * -nz + vz * nx;
    const least = Math.min(LEAD.most, LEAD.keep * c.v);
    if (Math.abs(slide) < least) {
      const on = Math.sin(way.th) * -nz + Math.cos(way.th) * nx;
      const side = Math.abs(slide) > 0.25 * c.v ? Math.sign(slide) : Math.sign(on) || 1;
      vx += (side * least - slide) * -nz;
      vz += (side * least - slide) * nx;
    }
  }
  const rub = 1 - 0.3 * Math.min(1, into / 18);
  c.v = Math.hypot(vx, vz) * rub;
  if (c.v > 0.05) c.mv = Math.atan2(vx, vz);
  // the nose comes round along the wall, the shorter way
  const wall = Math.atan2(nz, -nx);
  const goes = way && into > 3 ? c.mv : c.th;
  const along = Math.abs(angDiff(wall, goes)) < Math.PI / 2 ? wall : wall + Math.PI;
  c.th += angDiff(along, c.th) * Math.min(0.5, 0.06 + into * 0.02);
  if (into > 5 && c.bump <= 0) {
    ev.push("bump");
    c.bump = 0.35;
    c.drift = c.level = c.charge = 0;
    c.boost *= 0.4;
  } else if (into > 0.8 && c.v > 8) c.scrape = 0.12;
}

const LEAD = { keep: 0.45, most: 15 };
const WIDE = 15; // metres over which the edge of a roundabout runs over into the edge of the street

/** What the place itself has standing there, and what this race has put there. */
function touch(track, x, z, r, hit) {
  track.solids.touch(x, z, r, hit);
  track.extra?.touch(x, z, r, hit);
}

/** Everything that can stop a car where it is now: things that stand there, the island of a roundabout, and the edge of a town road. */
function obstacles(c, q, track, F, dt, ev) {
  const low = c.hop <= 0 && !(c.alt > 0.8) && !(c.air > 1.5);
  const body = c.spec.size[1] / 2 + 0.25;
  const nose = c.spec.size[0] * 0.3;
  if (low || c.alt < 3)
    for (const u of [nose, -nose])
      touch(track, c.x + Math.sin(c.th) * u, c.z + Math.cos(c.th) * u, body, (nx, nz, depth, soft) => {
        if (!soft) return crash(c, nx, nz, depth, F, ev, q.p);
        if (!low || c.v < 6) return;
        c.v -= c.v * 1.6 * dt;
        if (c.bump <= 0) {
          c.bump = 0.3;
          ev.push("bush");
        }
      });
  if (c.skyway > 0) return;
  if (q.ring) {
    const g = q.ring;
    const nx = (c.x - g.x) / q.dist;
    const nz = (c.z - g.z) / q.dist;
    if (q.dist < g.r0 + body) crash(c, nx, nz, g.r0 + body - q.dist, F, ev, q.p);
    else if (g.town && q.off !== undefined) {
      // the edge of the other way round: a circle that runs over into the edge of the street without a corner
      const ring = q.dist - g.r1 - 2.2;
      const street = q.street ? Math.abs(q.street.d) - q.street.edge : 99;
      const near = Math.max(0, 1 - Math.abs(ring - street) / WIDE);
      const over = Math.min(ring, street) - (near * near * WIDE) / 4;
      if (over > 0) {
        const w = clamp(0.5 + (street - ring) / (2 * WIDE), 0, 1); // 1 = the circle alone
        const side = q.street ? Math.sign(q.street.d) : 0;
        const [x, z] = [
          -nx * w - (q.street?.p.rx || 0) * side * (1 - w),
          -nz * w - (q.street?.p.rz || 0) * side * (1 - w),
        ];
        const l = Math.hypot(x, z) || 1;
        crash(c, x / l, z / l, over, F, ev, q.p);
      }
    }
    if (q.off !== undefined) return;
  }
  const hand = q.d > 0 ? 1 : 0;
  const over = Math.abs(q.d) - q.p.lim[hand];
  if (over <= 0) return;
  const side = Math.sign(q.d);
  if (q.p.lim[hand] > REACH - 1)
    c.lost = 1; // open country: too far away, see goBack
  else crash(c, -q.p.rx * side, -q.p.rz * side, over, F, ev, q.p);
}

/** Put a car back on the road where it left it: after straying too far, or when it is stuck somewhere. */
function goBack(c, track, ev) {
  const at = track.on(c.s, clamp(c.d, -track.def.half + 2.5, track.def.half - 2.5));
  Object.assign(c, {
    x: at.x,
    z: at.z,
    th: at.th,
    mv: at.th,
    v: 13,
    yr: 0,
    st: 0,
    d: at.d,
    i: track.idx(at.s),
    soft: 0,
  });
  Object.assign(c, { air: 0, up: 0, road: undefined });
  Object.assign(c, {
    drift: 0,
    level: 0,
    charge: 0,
    boost: 0,
    kx: 0,
    kz: 0,
    stuck: 0,
    still: 0,
    astray: 0,
    lost: 0,
    back: false,
    rug: false,
  });
  c.safe = Math.max(c.safe, 1.6);
  ev.push("back");
}

const WEIGHT = 75; // how fast a toy falls
/** On a track that goes up and down: a car leaves the road where it ends in the air. */
function fly(c, track, F, dt, ev) {
  const road = track.high(c.s);
  const moved = Math.abs(c.s - (c.roadAt ?? c.s)) > 4; // by a power, or put back: not driven there, so its old height means nothing
  const was = moved ? road : (c.road ?? road);
  c.road = road;
  c.roadAt = c.s;
  if (c.air > 2 && c.s > track.leap.a && c.s < track.leap.b) {
    // the great jump is filmed from the side: nobody has to steer in it
    c.th += angDiff(track.at(c.s).th, c.th) * Math.min(1, dt * 4);
    c.mv = c.th;
  }
  const rise = (road - was) / dt;
  if (Math.abs(road - was) > 4 && !(c.s > track.edge && c.s < track.leap.b)) return; // put somewhere else, not driven there
  if (!(c.air > 0)) {
    // the wheels stay on the road, down a slope too; only where it ends in the air does the car fly on, as steeply as the road rose
    c.up = c.up || 0;
    if (was + c.up * dt - road < 0.6) {
      c.up += (clamp(rise, -60, 60) - c.up) * 0.5;
      return;
    }
    c.air = 0.001;
    c.flown = 0;
  } else c.up -= WEIGHT * dt;
  c.flown += dt;
  c.air += c.up * dt - (road - was);
  if (c.air > 0) return;
  c.air = 0;
  c.up = 0;
  if (c.flown > 0.35) ev.push("touch");
}

/** In the great jump time goes by more slowly, for every car alike: a moment to look round. It slows down softly, and is itself again just before the wheels touch. */
function floating(c, track) {
  if (!(c.air > 0) || !(c.s > track.edge && c.s < track.leap.b)) return 1;
  return Math.max(0.5, 1 - c.flown * 2.5, 1 - c.air / 14);
}

/** input: { steer: -1 (left) … 1 (right), drift: bool, brake: bool, gas: 0 … 1, or missing = always full }. Returns event names for sound and effects. */
export function stepCar(c, input, track, F = FEEL, dt = DT) {
  // a shorter dt = slow motion for this car alone
  if (track.high) dt *= floating(c, track);
  const ev = [];
  const K = statsOf(c.spec, track, F, c.mods);
  const steer = clamp(input.steer || 0, -1, 1) * (c.hit > 0 ? 0.6 : 1); // even while spinning one is not a passenger
  c.st += (steer - c.st) * Math.min(1, F.steerIn * dt);
  button(c, input, F, dt, ev, track, K);
  for (const k of ["hit", "safe", "slow", "knock", "hop", "bump", "wet", "scrape"])
    c[k] = Math.max(0, (c[k] || 0) - dt);
  drive(c, input, K, F, dt, track.def?.rain);

  c.x += (Math.sin(c.mv) * c.v + c.kx) * dt;
  c.z += (Math.cos(c.mv) * c.v + c.kz) * dt; // k = a push from another car, fading
  const fade = Math.exp(-6 * dt);
  c.kx *= fade;
  c.kz *= fade;

  // where are we on the track
  let q = track.locate(c.x, c.z, c.i);
  obstacles(c, q, track, F, dt, ev);
  c.i = q.i;
  c.d = q.d;
  c.calm = q.p.calm;
  const move = track.open ? track.flat(q.s) - track.flat(c.s) : wrapped(track.flat(q.s) - track.flat(c.s), track.len);
  c.s = q.s;
  c.prog += move;
  if (track.high) fly(c, track, F, dt, ev); // after the car has its new place, so that place and height always belong together
  const outside = q.off !== undefined ? Math.abs(q.off) - q.p.half : Math.abs(q.d) - q.p.half - q.p.ex[q.d > 0 ? 1 : 0];
  c.rug = outside > 0.6 && !(c.alt > 1);
  c.soft = c.alt > 1 ? 0 : clamp((outside - 0.4) / 5, 0, 1); // the verge is firm at first, a field is not
  if (track.open && c.i < track.N && c.s > track.len - 8) {
    c.v *= 0.8;
    c.s = Math.min(c.s, track.len - 4);
  } // the end of the road

  // who has pedals may stand still, and has a reverse gear: only when gas gives nothing for a good while is the car put back
  const pedals = input.gas !== undefined;
  const lazy =
    !input.brake && (!c.held || c.bot) && c.hit <= 0 && !c.done && c.t > 1 && !(pedals && (input.gas < 0.5 || c.back));
  c.stuck = lazy && c.v < 3 ? (c.stuck || 0) + dt : 0;
  // a car that shakes in a corner is not slow, but it gets nowhere either
  if (!lazy || !(Math.hypot(c.x - c.nx, c.z - c.nz) < 5)) Object.assign(c, { nx: c.x, nz: c.z, still: 0 });
  else c.still += dt;
  // a computer driver that goes backwards, however slowly and whichever way it looks
  c.astray = lazy && move < 0 ? (c.astray || 0) + dt : 0;
  if (
    (c.lost || c.stuck > (pedals ? 2.4 : 0.9) || c.still > (pedals ? 3.5 : 1.8) || (c.bot && c.astray > 2)) &&
    !c.done
  )
    goBack(c, track, ev);
  const facing = Math.abs(angDiff(c.mv, q.p.th)) > 2 && c.v > 5 && !q.ring && !c.back;
  c.wrong = facing ? c.wrong + dt : 0;
  if (!c.done) countLaps(c, track, ev);
  return ev;
}

const wrapped = (m, len) => (m > len / 2 ? m - len : m < -len / 2 ? m + len : m);

/** Laps: progress only counts forward, so driving back and forth over the line gives nothing. */
function countLaps(c, track, ev) {
  c.t += DT;
  if (c.prog < c.lap * track.run) return;
  if (c.lap > 0) {
    c.laps.push(c.t - c.lapStart);
    ev.push(c.lap >= track.laps ? "finish" : "lap");
  }
  c.lapStart = c.lap > 0 ? c.t : 0;
  if (c.lap >= track.laps) c.done = true;
  else c.lap++;
}
