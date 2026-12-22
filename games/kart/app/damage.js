// What a race does to the bodywork: dents, scratches, cracked glass, and doors, bumpers, bonnets and mirrors that first hang and then
// fly off. Only for the eye: nothing here is known to the rules, so a wreck drives as well as a new car. Every phone works it out
// from the events it hears. It can be switched off in the menu.
import { MAT, MB, rgb } from "../engine/gl.js";
import { turned } from "../engine/carkit.js";
import * as A from "../sound/audio.js";
import { G, R, T, models } from "./game.js";
import { angDiff } from "../race/track.js";
import { clamp, store } from "./page.js";

export const DAMAGE = { on: store.get("damage", true) };
export const setDamage = (on) => {
  DAMAGE.on = on;
  store.set("damage", on);
};
const SIZE = 0.92; // as the cars are drawn
const FALL = 15;
const LIFE = 11; // seconds that a part lies about
const pieces = []; // parts on their way to the ground, or lying there

const fresh = () => {
  const luck = () => 0.8 + Math.random() * 0.5;
  return {
    load: { front: 0, rear: 0, frontL: 0, frontR: 0, rearL: 0, rearR: 0 },
    luck: { front: luck(), rear: luck(), frontL: luck(), frontR: luck(), rearL: luck(), rearR: luck() },
    L: [0, 0, 0, 0], // front door, rear door, their windows (0.5 = cracked)
    R: [0, 0, 0, 0],
    M: [0, 0, 0, 0], // bumpers, bonnet
    W: [0, 0, 0, 0], // windscreen, rear window, the small windows behind the doors
    mirrors: [0, 0],
    hang: [],
    dents: new Float32Array(20),
    boot: null, // the tailgate has sprung open: { t, open 0 … 1, left: how many things are still to fall out }
    open: 0, // something is gone behind which there is more to see
  };
};

/** Where a part keeps its place in the lists above. */
const SLOT = {
  doorFL: ["L", 0],
  doorFR: ["R", 0],
  doorRL: ["L", 1],
  doorRR: ["R", 1],
  bumperF: ["M", 0],
  bumperR: ["M", 1],
  bonnet: ["M", 2],
};
// What gives way at how much load in a zone, in this order. ~ = it hangs, ! = it is gone, / = the glass cracks, * = it bursts
const YIELD = {
  front: [[0.55, "~bumperF"], [1.0, "!bumperF"], [1.15, "/W0"], [1.35, "~bonnet"], [1.95, "!bonnet"], [2.3, "*W0"]], // prettier-ignore
  rear: [
    [0.55, "~bumperR"],
    [0.85, "/W1"],
    [1.05, "!bumperR"],
    [1.5, "*W1"],
  ],
  frontL: [
    [0.4, "!mirror0"],
    [0.65, "/L2"],
    [0.9, "*L2"],
    [1.15, "~doorFL"],
    [1.6, "!doorFL"],
  ],
  frontR: [
    [0.4, "!mirror1"],
    [0.65, "/R2"],
    [0.9, "*R2"],
    [1.15, "~doorFR"],
    [1.6, "!doorFR"],
  ],
  rearL: [
    [0.55, "/L3"],
    [0.85, "*L3"],
    [1.05, "/W2"],
    [1.2, "~doorRL"],
    [1.7, "!doorRL"],
  ],
  rearR: [
    [0.55, "/R3"],
    [0.85, "*R3"],
    [1.05, "/W3"],
    [1.2, "~doorRR"],
    [1.7, "!doorRR"],
  ],
};

/** Something hit car i from the direction (dx, dz) of the world, with a force of about 0 … 1. */
function hurt(i, dx, dz, force) {
  const v = G.vis[i];
  const c = G.race.cars[i];
  if (!DAMAGE.on || !v || !c) return;
  const D = (v.dmg ||= fresh());
  const spec = models[c.spec.id].spec;
  const long = models[c.spec.id].len / 2;
  const wide = spec.halfW;
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const l = clamp((dx * k - dz * s) / wide, -1.5, 1.5); // to the left, in half widths
  const f = clamp((dx * s + dz * k) / long, -1.5, 1.5); // forwards, in half lengths
  const end = Math.abs(f) > Math.abs(l) * 0.8;
  const zone = end ? (f > 0 ? "front" : "rear") : (f > -0.1 ? "front" : "rear") + (l > 0 ? "L" : "R");
  D.load[zone] += force * (end ? 0.72 : 0.84);
  dent(D, end ? [clamp(l, -0.7, 0.7) * wide, 0.45 + Math.random() * 0.25, Math.sign(f) * (long - 0.12)] : [Math.sign(l) * wide, 0.5 + Math.random() * 0.3, clamp(f, -0.62, 0.62) * long], force); // prettier-ignore
  if (zone === "rear" && spec.id === "combo" && !D.boot && D.load.rear >= 0.42 * D.luck.rear) {
    D.boot = { t: 0, open: 0.01, left: LOOT.length + 4, next: 0.12 };
    if (Math.hypot(c.x - G.me.x, c.z - G.me.z) < 70) A.sfx.clank?.(1);
  }
  for (const [at, what] of YIELD[zone]) if (D.load[zone] >= at * D.luck[zone]) give(D, i, what, c);
}
/** Deeper where there is a dent already, else a new one; the shallowest makes room. */
function dent(D, p, force) {
  const d = D.dents;
  let to = 0;
  for (let n = 0; n < 5; n++) {
    if (d[n * 4 + 3] > 0 && Math.hypot(d[n * 4] - p[0], d[n * 4 + 1] - p[1], d[n * 4 + 2] - p[2]) < 0.6) {
      d[n * 4 + 3] = Math.min(1.15, d[n * 4 + 3] + force * 0.8);
      return;
    }
    if (d[n * 4 + 3] < d[to * 4 + 3]) to = n;
  }
  if (d[to * 4 + 3] < 0.2 + force) d.set([...p, Math.min(1, 0.22 + force * 0.9)], to * 4);
}
function give(D, i, what, c) {
  const [how, name] = [what[0], what.slice(1)];
  const near = Math.hypot(c.x - G.me.x, c.z - G.me.z) < 70;
  if (how === "/" || how === "*") {
    const [list, n] = [D[name[0]], +name[1]];
    if (list[n] >= (how === "/" ? 0.5 : 1)) return;
    list[n] = how === "/" ? 0.5 : 1;
    if (how === "*") shatter(c, name);
    if (near) A.sfx[how === "*" ? "shatter" : "crack"]?.();
    return;
  }
  if (name.startsWith("mirror")) {
    const n = +name.at(-1);
    if (D.mirrors[n]) return;
    D.mirrors[n] = 1;
    fly(c, { mirror: n });
    if (near) A.sfx.clank?.(0.5);
    return;
  }
  const [list, n] = SLOT[name];
  const held = D.hang.findIndex((h) => h.part === name);
  if (how === "~") {
    if (D[list][n]) return;
    D.hang.push({ part: name, t: 0, wild: 0.8 + Math.random() * 0.4 });
  } else {
    if (D[list][n] && held < 0) return;
    if (held >= 0) D.hang.splice(held, 1);
    fly(c, { part: name });
  }
  D[list][n] = 1;
  D.open = D.M[0] || D.M[1] || D.M[2];
  if (near) A.sfx.clank?.(how === "~" ? 0.4 : 1);
}
/** Glass in a thousand pieces. */
const PANE = { W0: [0, 0.35], W1: [0, -0.7], L2: [1, 0.1], R2: [-1, 0.1], L3: [1, -0.3], R3: [-1, -0.3] };
function shatter(c, name) {
  const [l, f] = PANE[name] || [0, 0];
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const [w, h] = [c.spec.size[1] / 2, c.spec.size[0] / 2];
  for (let n = 0; n < 26; n++) {
    const [a, b] = [l * w + (Math.random() - 0.5) * (l ? 0.2 : 1), f * h + (Math.random() - 0.5) * 0.7];
    G.parts.push({
      x: c.x + a * k + b * s,
      y: 0.9 + Math.random() * 0.4,
      z: c.z - a * s + b * k,
      vx: s * c.v * 0.6 + l * k * 2.5 + (Math.random() - 0.5) * 4,
      vy: 1 + Math.random() * 3,
      vz: k * c.v * 0.6 - l * s * 2.5 + (Math.random() - 0.5) * 4,
      t: 0.7 + Math.random() * 0.5,
      life: 1.2,
      s: 0.035 + Math.random() * 0.04,
      tint: [0.75, 0.92, 1],
      glow: true,
      fall: 13,
      roll: Math.random() * 3,
    });
  }
}
// ---------- what Tosia carries: it falls out once, when her tailgate breaks open ----------
const make = (f) => {
  const mb = new MB();
  f(mb);
  return R.upload(mb);
};
const [CARD, TAPE, STEEL, WOOD, RED, BLACK] = [0xb98a58, 0xd9c08a, 0x9aa1a8, 0x9c6b3d, 0xc0282a, 0x1b1d20].map(rgb);
const carton = (w, h, d) => (m) => {
  m.box(0, -h, 0, w, 2 * h, d, CARD);
  m.box(0, h, 0, w * 0.16, 0.004, d * 1.002, TAPE);
  m.box(0, -h * 0.4, d, w * 0.5, h * 0.5, 0.004, rgb(0xf0ece0));
};
/** [mesh, how high its middle lies when it has come to rest]; "wheel" = her own spare wheel. */
const LOOT = [
  ["wheel", 0.11],
  [make(carton(0.24, 0.17, 0.2)), 0.17],
  [make(carton(0.17, 0.14, 0.17)), 0.14],
  [make(carton(0.3, 0.12, 0.2)), 0.12],
  // a toolbox
  [
    make((m) => {
      m.box(0, -0.1, 0, 0.24, 0.17, 0.12, RED);
      m.box(0, 0.07, 0, 0.23, 0.025, 0.11, rgb(0x8d1b1d));
      m.box(0, 0.1, 0, 0.09, 0.03, 0.015, BLACK);
      for (const x of [-0.13, 0.13]) m.box(x, 0.02, 0.122, 0.02, 0.06, 0.006, STEEL);
    }),
    0.11,
  ],
  // a spanner
  [
    make((m) => {
      m.box(0, -0.012, 0, 0.022, 0.024, 0.2, STEEL);
      for (const e of [-1, 1]) for (const x of [-1, 1]) m.box(x * 0.035, -0.014, e * 0.225, 0.02, 0.028, 0.045, STEEL);
      for (const e of [-1, 1]) m.box(0, -0.014, e * 0.19, 0.05, 0.028, 0.02, STEEL);
    }),
    0.03,
  ],
  // a hammer
  [
    make((m) => {
      m.box(0, -0.018, -0.02, 0.018, 0.036, 0.19, WOOD);
      m.box(0, -0.032, 0.18, 0.09, 0.064, 0.032, STEEL);
    }),
    0.04,
  ],
  // a screwdriver
  [
    make((m) => {
      m.cyl(0, 0, -0.1, 0.026, 0.15, rgb(0xf0b020), "z", 0.022, 8);
      m.cyl(0, 0, 0.09, 0.009, 0.24, STEEL, "z", 0.009, 6);
    }),
    0.03,
  ],
  // a warning triangle
  [
    make((m) => {
      const P = [0, 1, 2].map((i) => [Math.sin(i * 2.0944) * 0.25, 0, Math.cos(i * 2.0944) * 0.25]);
      P.forEach((a, i) => {
        const b = P[(i + 1) % 3];
        for (let k = 0; k <= 8; k++) m.box(a[0] + ((b[0] - a[0]) * k) / 8, -0.012, a[2] + ((b[2] - a[2]) * k) / 8, 0.035, 0.024, 0.035, RED); // prettier-ignore
      });
    }),
    0.03,
  ],
  // a rolled up blanket
  [make((m) => m.cyl(0, 0, 0, 0.1, 0.46, rgb(0x3f6f9e), "x", 0.1, 12)), 0.1],
];
function spill(c, boot) {
  const M = models[c.spec.id];
  const n = LOOT.length + 4 - boot.left--;
  const [mesh, low] = LOOT[n < LOOT.length ? n : 1 + (n % 8)]; // the wheel first, then the rest, some of it twice
  const [x, y, z] = turned([(Math.random() - 0.5) * 0.9, 0.85, -M.len / 2 - 0.1], { yaw: c.th });
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const keep = 0.25 + Math.random() * 0.4;
  const across = (Math.random() - 0.5) * 5;
  while (pieces.length > 36) pieces.shift();
  pieces.push({
    m: M,
    mesh: mesh === "wheel" ? M.wheel : mesh,
    wheel: mesh === "wheel",
    color: c.spec.color,
    x: c.x + x * SIZE,
    y: y * SIZE + (c.air || 0),
    z: c.z + z * SIZE,
    vx: s * c.v * keep + k * across,
    vy: 1.5 + Math.random() * 3.5,
    vz: k * c.v * keep - s * across,
    yaw: Math.random() * 6.28,
    pitch: 0,
    roll: 0,
    wy: (Math.random() - 0.5) * 9,
    wp: (Math.random() - 0.5) * 12,
    wr: (Math.random() - 0.5) * 9,
    t: Math.random(),
    flat: mesh === "wheel" ? 1.571 : 0,
    low: low * (mesh === "wheel" ? SIZE : 1.3),
  });
}

/** A part leaves its car. */
function fly(c, what) {
  const M = models[c.spec.id];
  const p = what.part ? M.pieces[what.part] : null;
  const mid = p ? p.mid : [(what.mirror ? -1 : 1) * M.mirrorAt[0], M.mirrorAt[1], M.mirrorAt[2]];
  const [x, y, z] = turned(
    mid.map((v) => v * SIZE),
    { yaw: c.th },
  );
  const side = Math.abs(mid[0]) > 0.4 ? Math.sign(mid[0]) : (Math.random() - 0.5) * 1.2;
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const keep = what.part === "bumperR" ? 0.45 : 0.72;
  const out = 2.2 + Math.random() * 2.5;
  while (pieces.length > 36) pieces.shift();
  pieces.push({
    ...what,
    m: M,
    mid,
    color: c.spec.color,
    x: c.x + x,
    y: y + (c.air || 0),
    z: c.z + z,
    vx: s * c.v * keep + side * k * out,
    vy: 2.5 + Math.random() * 2.5 + (what.part === "bonnet" ? 3.5 : 0),
    vz: k * c.v * keep - side * s * out,
    yaw: c.th,
    pitch: 0,
    roll: 0,
    wy: (Math.random() - 0.5) * 7,
    wp: what.part === "bonnet" ? -6 - Math.random() * 4 : (Math.random() - 0.5) * 9,
    wr: -side * (3 + Math.random() * 5),
    t: 0,
    // how it comes to rest: a door on its side, everything else as it was
    flat: /door/.test(what.part || "") ? Math.sign(mid[0]) * 1.5 : 0,
    low: /door/.test(what.part || "") ? 0.09 : what.part === "bonnet" ? 0.07 : 0.16,
  });
}

/** Called for every event of the race. */
export function damageBy(e) {
  if (!DAMAGE.on || G.mode !== "race") return;
  const c = G.race.cars[e.c];
  if (!c) return;
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const along = (f, l) => [s * f + k * l, k * f - s * l];
  if (e.e === "knock") {
    const o = G.race.cars[e.o];
    if (o) hurt(e.c, (o.x - c.x) / 2, (o.z - c.z) / 2, clamp(0.05 + e.f / 42, 0, 0.5));
  } else if (e.e === "bump") {
    // the edge of the road: to the right where d is above 0, and the nose arrives first
    const p = T.at(c.s);
    const side = Math.sign(c.d) || 1;
    const slant = angDiff(c.th, p.th) * -side; // how much the car points at the wall
    const [dx, dz] = [p.rx * side * 0.9, p.rz * side * 0.9];
    const [a, b] = along(0.5 + clamp(slant, 0, 1) * 2.4, 0);
    hurt(e.c, dx + a, dz + b, clamp(0.12 + c.v / 160, 0, 0.42));
  } else if (e.e === "hit") {
    const hard = { train: 0.7, tractor: 0.75, traffic: 0.75, rocket: 0.6, hole: 0.5, herd: 0.5, quake: 0.35, stomp: 0.45 }[e.why]; // prettier-ignore
    if (!hard) return;
    const from = { rocket: [-1, 0.5], train: [-0.3, 1], stomp: [0.4, 0.6] }[e.why] || [2, 0.3];
    hurt(e.c, ...along(from[0], from[1] * (Math.random() < 0.5 ? -1 : 1)), hard);
  } else if (e.e === "touch") hurt(e.c, ...along(2, 0), 0.16);
}
export const clearDamage = () => pieces.splice(0);

/** Hanging parts swing, loose ones fly, once for every picture. */
export function stepDamage(dt) {
  G.vis.forEach((v, i) => {
    const c = G.race?.cars[i];
    if (!v.dmg || !c) return;
    const { boot } = v.dmg;
    if (boot) {
      boot.t += dt;
      // it flies up, and then bobs on its struts
      boot.open = clamp(boot.t * 4.5, 0.01, 1) * (0.86 + 0.14 * Math.sin(boot.t * 6) * Math.exp(-boot.t * 0.4) - 0.05 * clamp(c.v / 40, 0, 1)); // prettier-ignore
      for (; boot.left > 0 && boot.t > boot.next; boot.next += 0.07 + Math.random() * 0.12) spill(c, boot);
    }
    for (const h of v.dmg.hang) {
      h.t += dt;
      const wind = clamp(c.v / 35, 0, 1);
      const shake = Math.sin(h.t * 13 * h.wild) * 0.6 + Math.sin(h.t * 22) * 0.4;
      const came = Math.min(1, h.t * 5);
      if (h.part === "bonnet") h.pitch = -came * (0.1 + 0.55 * wind + 0.1 * shake * wind);
      else if (h.part.startsWith("bumper")) h.roll = came * (0.13 + 0.025 * shake * (0.3 + wind));
      else {
        const s = h.part.at(-1) === "L" ? -1 : 1;
        h.yaw =
          s * came * clamp(0.5 - 0.34 * wind + 0.12 * shake + 0.5 * clamp(-s * (c.yr || 0) * 0.5, 0, 1), 0.04, 1.1);
      }
    }
  });
  for (const p of pieces) {
    p.t += dt;
    if (p.still) continue;
    p.vy -= FALL * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.yaw += p.wy * dt;
    p.pitch += p.wp * dt;
    p.roll += p.wr * dt;
    if (p.y > p.low) continue;
    p.y = p.low;
    const hard = p.vy < -3;
    p.vy = hard ? -p.vy * 0.36 : 0;
    for (const k of ["vx", "vz", "wy"]) p[k] *= hard ? 0.62 : Math.exp(-3.5 * dt);
    p.wp *= hard ? 0.5 : 0;
    p.wr *= hard ? 0.5 : 0;
    if (hard) continue;
    // it slides to a halt and lies down
    const turn = (a, goal) => a + angDiff(goal, a) * Math.min(1, dt * 9);
    p.pitch = turn(p.pitch, 0);
    p.roll = turn(p.roll, p.flat);
    if (Math.hypot(p.vx, p.vz) < 0.25 && Math.abs(angDiff(p.flat, p.roll)) < 0.02) p.still = true;
  }
  while (pieces.length && pieces[0].t > LIFE) pieces.shift();
}
const placeOf = (p) => {
  const turn = { yaw: p.yaw, pitch: p.pitch, roll: p.roll };
  const sink = Math.max(0, p.t - LIFE + 1.5) * 0.25; // at the end it goes into the ground
  if (p.mesh) return [p.mesh, { x: p.x, y: p.y - sink, z: p.z, ...turn, s: p.wheel ? SIZE : 1.3, ref: [p.x, p.z] }];
  const mesh = p.part ? p.m.pieces[p.part].mesh : p.m.mirrors[p.mirror];
  const v = p.part
    ? turned(
        p.mid.map((q) => q * SIZE),
        turn,
      )
    : [0, 0, 0];
  return [mesh, { x: p.x - v[0], y: p.y - v[1] - sink, z: p.z - v[2], ...turn, s: SIZE, ref: [p.x, p.z] }];
};
const seen = (p) => R.sees(p.x, p.z) && Math.hypot(p.x - R.camPos[0], p.z - R.camPos[2]) < 90;
export function drawPieces() {
  for (const p of pieces) {
    if (!seen(p)) continue;
    const [mesh, o] = placeOf(p);
    if (p.mesh && !p.wheel) {
      R.draw(mesh, { ...o, gloss: 0.2 });
      continue;
    }
    const only = p.part ? p.m.pieces[p.part].id : 0;
    R.draw(mesh, { ...o, mat: MAT.car, tex: p.m.paint, skin: p.m.skin, tint: rgb(p.color), only, both: true, pass: 0 });
  }
}
export function pieceShadows() {
  for (const p of pieces)
    if (seen(p) && p.t < LIFE - 1.5) {
      const [mesh, o] = placeOf(p);
      R.draw(mesh, { ...o, mat: MAT.cast, alpha: 0.5, both: true });
    }
}
