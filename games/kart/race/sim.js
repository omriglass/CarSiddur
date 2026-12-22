// The race, as pure code: no DOM, no clock, no randomness from outside. 60 fixed steps a second.
// A car only depends on its own state, its input and the track, so another phone can own another car (docs/KART_DESIGN_2026-12.md D2).
import { angDiff } from "./track.js";
export const DT = 1 / 60;

/** Every number that decides how driving feels. The tuning panel (?tune=1) edits a copy of this. */
export const FEEL = {
  top: 34, // top speed, units/s (a car is about 4 long)
  accel: 17, // pull at standstill
  turn: 2.3, // radians/s at full steering, as long as the tyres can follow
  steerIn: 9, // how fast the wheel follows the finger
  yawIn: 9, // how fast the nose follows the wheel: lower = heavier
  grip: 35, // what the tyres hold sideways, units/s²: more than that and the car slides wide
  bite: 11, // how fast a small slide is caught
  over: 1.1, // how far the steering may ask for more than the grip
  scrub: 0.55, // how much speed a tyre loses that slides sideways
  handGrip: 0.78, // in a slide the tyres hold less …
  handIn: 0.2, // … a little more when steering into it, less when steering out
  handBrake: 6.5, // what the handbrake costs, units/s²
  slide: 0.52, // the deepest angle of a slide, radians
  slideIn: 6, // how fast that angle is reached
  align: 3.2, // how fast the nose comes back in line afterwards
  charge1: 0.6, // seconds of good sliding for the small …
  charge2: 1.35, // … and the big push out of the bend
  boost1: 0.7,
  boost2: 1.35, // seconds those pushes last
  coast: 2.2, // how gently the extra speed of a boost goes away (a crash, mud or a field still take it at once)
  boostTop: 1.26,
  boostPull: 30,
  brake: 26,
  rug: 0.5, // top speed deep in a field
  hop: 0.4,
  hopHigh: 0.95, // jump: seconds in the air, height
  tap: 0.17, // a shorter press than this is a jump, also in a bend
  bounce: 0.22, // how much of a crash comes back
  assist: 0.32, // radians/s with which a car that nobody steers follows the road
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
    even: 1.0078,
    road: 1.0193,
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
    even: 1.0044,
    road: 1.0039,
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
    even: 0.9905,
    road: 1.0258,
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
    even: 1.0121,
    road: 0.982,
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
    even: 0.9638,
    road: 0.9481,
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
    even: 0.9305,
    road: 0.958,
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
    even: 1.0359,
    road: 1.0339,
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
    even: 1.0551,
    road: 1.0311,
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
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newCar(track, spec, slot = 0) {
  const s = (track.open ? track.start : track.len) - 8 - slot * 6;
  const p = track.at(s);
  const side = slot % 2 ? 3 : -3;
  const car = { spec, x: p.x + p.rx * side, z: p.z + p.rz * side, th: p.th, mv: p.th, v: 0, st: 0, yr: 0 };
  const slide = { drift: 0, charge: 0, level: 0, held: false, press: 0, boost: 0, bk: 1, hop: 0 };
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

/** What this car's numbers make of the feel: heavier cars are calmer on the verge and in a crash, light ones turn in faster. */
export function statsOf(spec, track, F) {
  return {
    top: F.top * mul(spec.speed, 0.011) * ((track.open && spec.road) || spec.even || 1),
    pull: F.accel * mul(spec.accel, 0.1),
    grip: F.grip * mul(spec.handling, 0.045),
    turn: F.turn * mul(spec.handling, 0.03),
    yawIn: F.yawIn * mul(spec.weight, -0.05),
    rug: F.rug + 0.02 * (spec.weight - 3),
  };
}

/** The one button. A press while driving straight is a jump at once; in a bend it is the handbrake, unless it is let go right away. */
function button(c, input, F, dt, ev) {
  const down = !!input.drift;
  const hop = () => {
    if (c.hop > 0 || c.hit > 0) return;
    c.hop = F.hop;
    ev.push("hop");
  };
  if (down && !c.held) {
    c.press = 1e-6;
    if (Math.abs(c.st) < 0.4 || c.v < 12) {
      hop();
      c.press = F.tap;
    }
  } else if (down) c.press += dt;
  else if (c.held && c.press < F.tap) hop();
  if (!down) c.press = 0;
  c.held = down;
}

/** The slide begins with the handbrake in a bend, and pays when it is let go after long enough. */
function slide(c, F, dt, ev) {
  const slip = Math.abs(angDiff(c.mv, c.th));
  if (!c.drift && c.held && c.hop <= 0 && Math.abs(c.st) > 0.25 && c.v > 12 && c.hit <= 0) {
    c.drift = Math.sign(c.st);
    c.charge = 0;
    c.level = 0;
  }
  if (!c.drift) return;
  if (!c.held || c.v < 8) {
    if (c.level && c.v >= 8) {
      c.boost = Math.max(c.boost, c.level === 2 ? F.boost2 : F.boost1);
      c.bk = Math.max(c.bk, F.boostTop);
      ev.push(c.level === 2 ? "boost2" : "boost1");
    }
    c.drift = c.charge = c.level = 0;
    return;
  }
  c.charge += dt * clamp(slip / 0.3, 0, 1.25);
  const level = c.charge > F.charge2 ? 2 : c.charge > F.charge1 ? 1 : 0;
  if (level > c.level) {
    c.level = level;
    ev.push("charge" + level);
  }
}

/** The most a car can turn at its speed, radians/s: the wheel at low speed, the tyres at high speed. */
export const mostYaw = (c, K, F) => Math.min(K.turn, (F.over * K.grip * (1 - 0.3 * (c.soft || 0))) / Math.max(6, c.v));

/** How fast the driver wants the nose to turn. */
function wantedYaw(c, steer, slip, grip, K, track, F) {
  if (c.hit > 0) return 0;
  if (c.drift) {
    // a slide holds an angle that the driver chooses: steer in for a deep, tight one, out for a shallow, wide one
    const into = c.st * c.drift;
    const angle = F.slide * (0.62 + 0.38 * into);
    return c.drift * (grip / Math.max(10, c.v) + F.slideIn * (angle - slip * c.drift));
  }
  if (!c.bot && Math.abs(steer) < 0.06 && !(c.soft > 0.3) && c.v > 10 && c.i < track.N) {
    const off = angDiff(track.nth(c.i).th, c.th); // nobody steers: follow the road a little
    if (Math.abs(off) < 0.5) return clamp(-off * 1.6, -F.assist, F.assist);
  }
  const want = c.st * mostYaw(c, K, F);
  const wide = Math.sign(want) === Math.sign(slip) ? clamp((Math.abs(slip) - 0.14) / 0.2, 0, 1) : 0;
  return want * (1 - wide); // the car does not let itself be spun
}

/** Steering, tyres and engine: the nose turns, the tyres pull the movement after it as well as they can hold. */
function drive(c, input, steer, K, track, F, dt) {
  const soft = c.soft || 0; // 0 on the road … 1 in a field
  const wet = c.wet > 0 ? 0.42 : 1;
  const hand = c.drift !== 0;
  const into = c.st * c.drift;
  const hold = hand ? F.handGrip + F.handIn * into : c.hop > 0 ? 0.25 : 1;
  const grip = K.grip * (1 - 0.3 * soft) * wet * hold;

  // the nose
  const slip = angDiff(c.mv, c.th);
  const rolling = Math.cos(slip) * c.v;
  const want = wantedYaw(c, steer, slip, grip, K, track, F) * clamp(rolling / 7, -1, 1);
  c.yr += (want - c.yr) * Math.min(1, K.yawIn * wet * dt);
  c.th -= c.yr * dt;
  if (!hand && rolling > 0 && Math.abs(slip) > 0.14)
    c.th += (slip - Math.sign(slip) * 0.14) * Math.min(1, F.align * dt);

  // the tyres: what they cannot hold becomes a slide, and a slide costs speed
  const turned = angDiff(c.mv, c.th);
  let along = Math.cos(turned) * c.v;
  let across = Math.sin(turned) * c.v;
  const held = Math.min(Math.abs(across), Math.min(Math.abs(across) * F.bite, grip) * dt);
  across -= Math.sign(across) * held;
  if (along > 0 && !hand) along = Math.max(0, along - held * F.scrub * clamp((Math.abs(turned) - 0.16) / 0.25, 0, 1));

  // the engine
  c.boost = Math.max(0, c.boost - dt);
  if (c.boost <= 0) c.bk = 1;
  const state =
    c.hit > 0 ? 0.2 : c.slow > 0 ? 0.5 : (c.boost > 0 ? c.bk : 1) * (1 + (K.rug - 1) * soft * (c.boost > 0 ? 0.85 : 1));
  const top = K.top * c.band * state;
  const straightHold = c.held && !c.drift && c.hop <= 0 && c.press > 0.45 && Math.abs(c.st) < 0.25;
  if (input.brake || straightHold) along = along > 0 ? Math.max(0, along - F.brake * dt) : Math.max(-7, along - 9 * dt);
  else if (along < top) {
    const pull = c.boost > 0 ? F.boostPull : K.pull * (1.12 - Math.max(0, along) / top) * (soft > 0.5 ? 0.8 : 1);
    along = Math.min(top, along + Math.max(1.2, pull) * dt);
  } else {
    const hard = c.hit > 0 || c.slow > 0 ? 45 : soft > 0.2 ? 26 : c.mud > 0 || c.slowed > 0 || c.boost > 0 ? 11 : 0;
    along = Math.max(top, along - (hard || F.coast + 0.35 * (along - top)) * dt);
  }
  if (hand && along > 14) along -= F.handBrake * dt;
  c.v = Math.hypot(along, across);
  c.mv = c.v > 0.05 ? c.th + Math.atan2(across, along) : c.th;
}

/** Something solid with its face towards (nx, nz): slide along it, lose what went into it, never stick to it. */
function crash(c, nx, nz, depth, F, ev) {
  c.x += nx * depth;
  c.z += nz * depth;
  let vx = Math.sin(c.mv) * c.v;
  let vz = Math.cos(c.mv) * c.v;
  const into = -(vx * nx + vz * nz);
  if (into <= 0) return;
  vx += (1 + F.bounce) * into * nx;
  vz += (1 + F.bounce) * into * nz;
  const rub = 1 - 0.3 * Math.min(1, into / 18);
  c.v = Math.hypot(vx, vz) * rub;
  if (c.v > 0.05) c.mv = Math.atan2(vx, vz);
  // the nose comes round along the wall, the shorter way
  const wall = Math.atan2(nz, -nx);
  const along = Math.abs(angDiff(wall, c.th)) < Math.PI / 2 ? wall : wall + Math.PI;
  c.th += angDiff(along, c.th) * Math.min(0.5, 0.06 + into * 0.02);
  if (into > 5 && c.bump <= 0) {
    ev.push("bump");
    c.bump = 0.35;
    c.drift = c.level = c.charge = 0;
    c.boost *= 0.4;
  } else if (into > 0.8 && c.v > 8) c.scrape = 0.12;
}

/** What the place itself has standing there, and what this race has put there. */
function touch(track, x, z, r, hit) {
  track.solids.touch(x, z, r, hit);
  track.extra?.touch(x, z, r, hit);
}

/** Everything that can stop a car where it is now: things that stand there, the island of a roundabout, and the edge of a town road. */
function obstacles(c, q, track, F, dt, ev) {
  const low = c.hop <= 0 && !(c.alt > 0.8);
  const body = c.spec.size[1] / 2 + 0.25;
  const nose = c.spec.size[0] * 0.3;
  if (low || c.alt < 3)
    for (const u of [nose, -nose])
      touch(track, c.x + Math.sin(c.th) * u, c.z + Math.cos(c.th) * u, body, (nx, nz, depth, soft) => {
        if (!soft) return crash(c, nx, nz, depth, F, ev);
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
    if (q.dist < g.r0 + body) crash(c, nx, nz, g.r0 + body - q.dist, F, ev);
    else if (g.town && q.off !== undefined && q.dist > g.r1 + 2.2) crash(c, -nx, -nz, q.dist - g.r1 - 2.2, F, ev);
    if (q.off !== undefined) return;
  }
  const hand = q.d > 0 ? 1 : 0;
  const over = Math.abs(q.d) - q.p.lim[hand];
  if (over <= 0) return;
  const side = Math.sign(q.d);
  if (q.p.lim[hand] > 16)
    c.lost = 1; // open country: too far away, see goBack
  else crash(c, -q.p.rx * side, -q.p.rz * side, over, F, ev);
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
  Object.assign(c, { drift: 0, level: 0, charge: 0, boost: 0, kx: 0, kz: 0, stuck: 0, lost: 0, rug: false });
  c.safe = Math.max(c.safe, 1.6);
  ev.push("back");
}

/** input: { steer: -1 (left) … 1 (right), drift: bool, brake: bool }. Returns event names for sound and effects. */
export function stepCar(c, input, track, F = FEEL, dt = DT) {
  // a shorter dt = slow motion for this car alone
  const ev = [];
  const K = statsOf(c.spec, track, F);
  const steer = c.hit > 0 ? 0 : clamp(input.steer || 0, -1, 1);
  c.st += (steer - c.st) * Math.min(1, F.steerIn * dt);
  button(c, input, F, dt, ev);
  slide(c, F, dt, ev);
  for (const k of ["hit", "safe", "slow", "knock", "hop", "bump", "wet", "scrape"])
    c[k] = Math.max(0, (c[k] || 0) - dt);
  drive(c, input, steer, K, track, F, dt);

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
  const move = track.open ? track.flat(q.s) - track.flat(c.s) : wrapped(q.s - c.s, track.len);
  c.s = q.s;
  c.prog += move;
  const outside = q.off !== undefined ? Math.abs(q.off) - q.p.half : Math.abs(q.d) - q.p.half - q.p.ex[q.d > 0 ? 1 : 0];
  c.rug = outside > 0.6 && !(c.alt > 1);
  c.soft = c.alt > 1 ? 0 : clamp((outside - 0.4) / 5, 0, 1); // the verge is firm at first, a field is not
  if (track.open && c.i < track.N && c.s > track.len - 8) {
    c.v *= 0.8;
    c.s = Math.min(c.s, track.len - 4);
  } // the end of the road

  const lazy = !input.brake && !c.held && c.hit <= 0 && !c.done && c.t > 1;
  c.stuck = lazy && c.v < 3 ? (c.stuck || 0) + dt : 0;
  if ((c.lost || c.stuck > 1.4) && !c.done) goBack(c, track, ev);
  const facing = Math.abs(angDiff(c.mv, q.p.th)) > 2 && c.v > 5 && !q.ring;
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
