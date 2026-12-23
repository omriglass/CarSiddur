// What the garage puts on a car: spoilers, bumpers, skirts, rims, things on the roof, decals painted under its own painting, and an engine bay to look into. Every part is
// worked out from the measured curves of the car, so that it sits right on all seven bodies. race/mods.js says what exists; here is what it looks like.
import { MB, rgb } from "./mesh.js";
import { TAU, measures, tube } from "./shapes.js";
import { SPOILERS, TAIL } from "./spoilers.js";
import { FRONTS, REARS, SKIRTS } from "./bumpers.js";
import { ROOF, ROOFS } from "./roof.js";
import { buildRim } from "./rims.js";
import { painter } from "./decals.js";
import { LOOKS, hexOf } from "../race/mods.js";

/** By the letter of race/mods.js. Each maker writes into T (takes the colour of the car), D (dark or its own colour) and G (shines by itself). */
const MAKE = { s: SPOILERS, b: FRONTS, r: REARS, k: SKIRTS, o: ROOFS };

/** Parts that stand in front of the number plate carry it on themselves: metres further out; null = it is gone. */
export const PLATE = { b: { chin: 0.06, light: 0.05, winch: null, rally: 0.09, shark: 0.12, plow: null, spikes: null }, r: { strip: 0.05, spare: 0 } }; // prettier-ignore
/** What goes under the painting of a car with this look, for paintCar(); null = nothing. */
export function under(mods) {
  if (!mods?.d) return null;
  const hex = hexOf("p", mods.c || "white") ?? 0xffffff;
  return painter(mods.d, [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]);
}

// ---------- the engine ----------
/** Five groups that light up one by one. levels = mods.e: the better a part, the more there is of it, and the more it shines. */
export function buildBay(spec, zOf, F, levels) {
  const M = measures(spec, zOf, F);
  const { long, bonnet } = { long: M.axles[0], bonnet: 96 };
  const y = M.top(62) - 0.12; // how high things may stand
  const w = M.wide * 0.62;
  const z = (cm) => M.z(cm);
  const G = Object.fromEntries(["room", "motor", "turbo", "gears", "tank"].map((k) => [k, new MB()]));
  const [motor, turbo, gears, , tank] = levels;
  const [black, grey, alu] = [rgb(0x15171a), rgb(0x3a3e44), rgb(0xa9b0b6)];
  const cover = [rgb(0x2b2f35), rgb(0x9aa2a8), rgb(0xb3121d), rgb(0xe0a526)][motor];
  // the room itself: walls, wheel houses, a strut from side to side, radiator, battery
  const R = G.room;
  R.box(0, 0.24, z((30 + bonnet) / 2), w, 0.02, (z(30) - z(bonnet)) / 2, black);
  R.box(0, 0.24, z(bonnet), w, y - 0.2, 0.03, grey);
  for (const e of [-1, 1]) {
    R.box(e * (w + 0.02), 0.24, z((30 + bonnet) / 2), 0.02, y - 0.28, (z(30) - z(bonnet)) / 2, rgb(0x4a4f56));
    R.cyl(e * w * 0.86, y - 0.05, z(long - 4), 0.1, 0.1, grey, "y", 0.075, 14);
    R.cyl(e * w * 0.86, y + 0.01, z(long - 4), 0.035, 0.04, alu, "y", 0.035, 10);
  }
  tube(
    R,
    [-w * 0.86, y + 0.02, z(long - 4)],
    [w * 0.86, y + 0.02, z(long - 4)],
    0.022,
    motor > 1 ? rgb(0xb3121d) : alu,
    10,
  );
  R.box(0, 0.28, z(33), w * 0.82, y - 0.36, 0.03, rgb(0x22252a));
  for (const e of [-1, 1]) R.cyl(e * w * 0.38, 0.28 + (y - 0.36) / 2, z(37), 0.15, 0.03, black, "z", 0.15, 16);
  R.box(w * 0.74, y - 0.2, z(50), 0.12, 0.17, 0.085, rgb(0x20242a));
  R.box(w * 0.74, y - 0.03, z(50), 0.12, 0.02, 0.085, rgb(0x2d56a8));
  for (const [e, c] of [[-1, 0xc8202a], [1, 0x202226]]) R.cyl(w * 0.74 + e * 0.07, y + 0.005, z(50), 0.018, 0.035, rgb(c), "y", 0.018, 8); // prettier-ignore
  R.cyl(-w * 0.8, y - 0.08, z(42), 0.055, 0.14, rgb(0xdde3e6), "y", 0.055, 12);
  R.cyl(-w * 0.8, y + 0.005, z(42), 0.03, 0.03, rgb(0x2f7bd6), "y", 0.03, 10);

  // the motor: block, head, cover with ribs, plugs, belts
  const E = G.motor;
  const mz = z(61);
  E.box(0.02, 0.3, mz, 0.3, y - 0.46, 0.17, rgb(0x55595e));
  E.box(0.02, y - 0.17, mz, 0.29, 0.09, 0.14, alu);
  E.box(0.02, y - 0.08, mz, 0.27, 0.06, 0.12, cover, 0.25, 0.1);
  for (let i = 0; i < 6; i++) E.box(-0.19 + i * 0.084, y - 0.02, mz, 0.014, 0.012, 0.095, cover.map((v) => v * 0.75)); // prettier-ignore
  for (let i = 0; i < 4; i++) {
    E.cyl(-0.17 + i * 0.125, y + 0.005, mz + 0.03, 0.02, 0.05, motor ? rgb(0xc8202a) : black, "y", 0.016, 8);
    tube(E, [-0.17 + i * 0.125, y + 0.03, mz + 0.03], [-0.2 + i * 0.05, y - 0.02, mz - 0.14], 0.009, motor ? rgb(0xe8542c) : black, 6); // prettier-ignore
  }
  for (const [b, c, r] of [[0.33, y - 0.16, 0.05], [0.33, y - 0.3, 0.07], [0.33, y - 0.24, 0.035]]) E.cyl(b, c, mz + (r - 0.05) * 3, r, 0.035, grey, "x", r, 14); // prettier-ignore
  E.cyl(0.1, y + 0.0, mz - 0.05, 0.035, 0.025, rgb(0xe0a526), "y", 0.035, 10); // the oil cap
  if (motor === 3) for (let i = 0; i < 4; i++) for (const e of [0, 1]) E.cyl(-0.17 + i * 0.125, y + 0.07, mz - 0.09 + e * 0.02, 0.034, 0.09, alu, "y", 0.045, 12); // prettier-ignore

  // the turbo: a snail with a big mouth, pipes to the intercooler in front, and a filter
  const U = G.turbo;
  const snail = (x, s) => {
    const [cy, cz] = [y - 0.13, z(47)];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU * 0.85;
      const r = 0.045 * s * (1 - i * 0.05);
      const p = (k) => [x, cy + Math.sin(k) * 0.075 * s, cz + Math.cos(k) * 0.075 * s];
      tube(U, p(a), p(a + 0.68), r, turbo > 1 ? rgb(0xd5dadd) : rgb(0x868c91), 8);
    }
    U.cyl(x - 0.06 * s, cy, cz, 0.055 * s, 0.09 * s, alu, "x", 0.045 * s, 14);
    U.cyl(x + 0.05 * s, cy, cz, 0.07 * s, 0.06 * s, rgb(0x7a4a2c), "x", 0.06 * s, 14);
  };
  snail(-0.28, turbo ? 1.15 : 0.8);
  if (turbo > 0) snail(0.18, 1);
  const hose = turbo > 1 ? rgb(0x2a66e0) : turbo ? rgb(0xc8202a) : black;
  tube(U, [-0.36, y - 0.13, z(47)], [-w * 0.78, y - 0.1, z(56)], 0.045, hose, 10);
  U.cyl(-w * 0.82, y - 0.08, z(64), 0.085, 0.2, turbo ? rgb(0xd13a2a) : black, "z", 0.06, 16);
  tube(U, [-0.2, y - 0.2, z(45)], [-0.3, y - 0.3, z(34)], 0.04, hose, 10);
  if (turbo > 1) {
    U.box(0, 0.42, z(28), w * 0.62, 0.13, 0.035, alu);
    for (let i = 0; i < 9; i++) U.box(0, 0.43 + i * 0.013, z(28) + 0.036, w * 0.6, 0.004, 0.002, grey);
  }
  if (turbo === 3) U.sphere(-0.28, y - 0.02, z(47), 0.045, 0.045, 0.045, rgb(0x9b4bff), 10, 8);

  // the gearbox behind the motor, with its lever
  const B = G.gears;
  const col = [rgb(0x7d8388), rgb(0x9aa2a8), rgb(0x3b6fd8), rgb(0xe0a526)][gears];
  B.cyl(-0.42, y - 0.26, mz, 0.15, 0.2, col, "x", 0.11, 16);
  B.cyl(-0.54, y - 0.26, mz, 0.09, 0.1, col, "x", 0.07, 14);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    B.cyl(-0.33, y - 0.26 + Math.sin(a) * 0.145, mz + Math.cos(a) * 0.145, 0.014, 0.03, alu, "x", 0.014, 6);
  }
  tube(B, [-0.45, y - 0.12, mz], [-0.45, y - 0.02, mz - 0.03], 0.012, alu, 6);
  if (gears > 1) for (const e of [0, 1]) for (let i = 0; i < 12; i++) B.box(-0.45 - e * 0.05, y - 0.11 + Math.sin((i / 12) * TAU) * 0.055, mz + 0.2 + Math.cos((i / 12) * TAU) * 0.055, 0.012, 0.018, 0.009, col); // prettier-ignore

  // bottles of nitro
  const N = G.tank;
  const bottle = (x, cz, c) => {
    N.cyl(x, y - 0.12, cz, 0.062, 0.34, c, "z", 0.062, 16);
    N.sphere(x, y - 0.12, cz + 0.17, 0.062, 0.062, 0.045, c, 14, 8);
    N.cyl(x, y - 0.12, cz + 0.23, 0.02, 0.05, alu, "z", 0.02, 10);
    N.box(x, y - 0.075, cz, 0.05, 0.018, 0.1, rgb(0xf4f4f1));
    tube(N, [x, y - 0.12, cz + 0.25], [0.1, y + 0.03, mz + 0.05], 0.009, rgb(0x33e0ff), 6);
  };
  const blue = tank === 3 ? rgb(0x9b4bff) : rgb(0x2468e8);
  if (tank) bottle(w * 0.45, z(78), blue);
  else N.box(w * 0.5, y - 0.2, z(80), 0.12, 0.14, 0.09, rgb(0x2a2d31));
  if (tank > 1) bottle(w * 0.45 + 0.14, z(78), blue);
  if (tank > 2) bottle(w * 0.45 - 0.14, z(78), blue);
  const at = {
    motor: [0.02, y, mz],
    turbo: [-0.28, y - 0.08, z(47)],
    gears: [-0.45, y - 0.2, mz],
    tank: [w * 0.5, y - 0.1, z(78)], // prettier-ignore
    tyres: [M.wide * 0.98, spec.wheel.r, M.z(M.axles[0])],
  };
  return { groups: G, at };
}

/** Everything of one body that the garage can put on it; made when it is first wanted. */
export function makeAddons(R, spec, zOf, F) {
  const M = measures(spec, zOf, F);
  const made = new Map();
  return {
    get(k, id) {
      const key = k + id;
      if (!made.has(key)) {
        const p = { T: new MB(), D: new MB(), G: new MB() };
        MAKE[k]?.[id]?.({ ...p, M, id: spec.id, spec });
        made.set(key, Object.fromEntries(Object.entries(p).map(([n, mb]) => [n, mb.v.length ? R.upload(mb) : null])));
      }
      return made.get(key);
    },
    bay(levels) {
      const key = "bay" + levels.join("");
      if (!made.has(key)) {
        const { groups, at } = buildBay(spec, zOf, F, levels);
        made.set(key, { at, groups: Object.fromEntries(Object.entries(groups).map(([n, mb]) => [n, R.upload(mb)])) });
      }
      return made.get(key);
    },
    spots: { tail: [0, M.top(TAIL[spec.id][0]) + 0.1, M.z(TAIL[spec.id][0])], nose: [0, 0.4, M.z(0)], back: [0, 0.45, M.z(M.L)], roof: [0, M.top(ROOF[spec.id][0]), M.z(ROOF[spec.id][0])], side: [M.wide, 0.5, 0], wheel: [M.wide, spec.wheel.r, M.z(M.axles[0])], bonnet: [0, M.top(60), M.z(60)] }, // prettier-ignore
    low: M.low(200),
    long: M.L / 100,
    wide: M.wide,
  };
}
const rims = new Map();
export function rimOf(R, id) {
  if (!rims.has(id)) {
    const parts = buildRim(id);
    rims.set(
      id,
      parts && Object.fromEntries(Object.entries(parts).map(([k, mb]) => [k, mb.v.length ? R.upload(mb) : null])),
    );
  }
  return rims.get(id);
}
export const FINISH = Object.fromEntries(LOOKS.f.list.map((o, i) => [o.id, i]));
/** Windows: colour, and how much of it. */
export const PANES = {
  "": [0, 0, 0, 0],
  dark: [0.01, 0.01, 0.012, 0.9],
  blue: [0.1, 0.35, 0.9, 0.8],
  fire: [0.95, 0.5, 0.08, 0.8],
};
