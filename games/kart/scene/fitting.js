// The garage at work, without a hand to be seen: a spray gun goes along the car, film is rolled on, parts fly in and are bolted or welded, wheels change places, a piece sinks into
// the engine. A job says for every moment what is drawn of the car (car()), and draws its own tools (draw()). app/garage.js starts one when something was bought or put on.
import { MAT } from "../engine/gl.js";
import { MB, rgb } from "../engine/mesh.js";
import { SOFT, STEEL, TAU, tube } from "../engine/shapes.js";
import { LOOKS, PRISM, hexOf } from "../race/mods.js";
import { single } from "../engine/stickers.js";

const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
/** There without haste, a little too far, and back. */
const land = (v) => {
  const t = clamp(v);
  return ease(t / 0.86) + Math.sin(clamp((t - 0.8) / 0.2) * Math.PI) * 0.025;
};
const part = (t, a, b) => clamp((t - a) / (b - a));

/** What kind of work each slot is, how long it takes, and what it sounds like. */
const WORK = {
  p: ["spray", 2.5],
  f: ["spray", 2.5],
  n: ["spray", 2.2],
  d: ["film", 2.7],
  t: ["film", 2.4],
  s: ["mount", 2.1],
  b: ["mount", 2.1],
  r: ["mount", 2.1],
  k: ["mount", 2.1],
  o: ["mount", 2],
  w: ["wheels", 2.6],
  l: ["flicker", 1.3],
  g: ["sticker", 1.9],
  x: ["flame", 1.3],
  engine: ["engine", 1.8],
};
/** From where a part comes: metres beside its place. */
const FROM = { s: [0, 0.9, -1.5], b: [0, 0.15, 2.1], r: [0, 0.15, -2.1], k: [0, 0, 0], o: [0, 2.1, 0] };
const PAPER = rgb(0xf1ead8);

export function makeFitting(R, sound) {
  let kit = null;
  const build = () => {
    // the gun: x points at the car
    const gun = new MB();
    const [body, dark] = [rgb(0xc9ced3), SOFT];
    gun.box(-0.12, 0, 0, 0.1, 0.05, 0.022, body);
    tube(gun, [-0.03, 0.025, 0], [0.03, 0.025, 0], 0.02, body, 10, 0.008);
    gun.box(-0.17, -0.13, 0, 0.024, 0.14, 0.018, dark, 0.026, 0.018, 0);
    gun.cyl(-0.1, 0.115, 0, 0.03, 0.11, rgb(0x33383e), "y", 0.048, 14);
    gun.cyl(-0.1, 0.175, 0, 0.05, 0.012, body, "y", 0.05, 14);
    tube(gun, [-0.17, -0.13, 0], [-0.3, -0.5, 0.05], 0.011, rgb(0xb3271f), 6);
    tube(gun, [-0.3, -0.5, 0.05], [-0.8, -1.05, 0.2], 0.011, rgb(0xb3271f), 6);
    // the roll of film, upright, one metre high; and the squeegee behind it
    const [roll, wiper] = [new MB(), new MB()];
    roll.cyl(0, 0.5, 0, 1, 1, PAPER, "y", 1, 18);
    for (let i = 0; i < 3; i++) roll.box(Math.cos((i / 3) * TAU) * 0.98, 0, Math.sin((i / 3) * TAU) * 0.98, 0.06, 1, 0.06, rgb(0xd5ccb4)); // prettier-ignore
    roll.cyl(0, 1.02, 0, 0.45, 0.05, rgb(0xa9743f), "y", 0.45, 12);
    wiper.box(0, -0.055, 0, 0.012, 0.11, 0.1, rgb(0xf2b51c));
    wiper.box(0.02, -0.04, 0, 0.02, 0.08, 0.05, dark);
    // the nut runner: its socket points along -x; the socket turns by itself
    const [driver, socket] = [new MB(), new MB()];
    driver.cyl(0.14, 0, 0, 0.042, 0.17, rgb(0xd8761c), "x", 0.036, 12);
    driver.cyl(0.03, 0, 0, 0.03, 0.06, dark, "x", 0.036, 12);
    driver.box(0.18, -0.17, 0, 0.025, 0.15, 0.02, dark);
    driver.box(0.18, -0.22, 0, 0.045, 0.055, 0.035, rgb(0xd8761c));
    socket.cyl(-0.035, 0, 0, 0.017, 0.08, STEEL, "x", 0.022, 6);
    kit = Object.fromEntries(Object.entries({ gun, roll, wiper, driver, socket }).map(([k, mb]) => [k, R.upload(mb)]));
    kit.leaf = R.quadMesh(1, 1);
  };
  const puff = (x, y, z, s, c, a, glow = false) => R.sprite(x, y, z, s, s, 0, c, a, glow);

  /** k = the slot or "engine"; from, to = the mods before and after; zone = which piece of the engine; M = the model of the car. */
  return function begin(k, from, to, M, zone) {
    const [kind, long] = k === "engine" && zone === "tyres" ? WORK.w : WORK[k];
    const id = k === "g" ? "" : to[k] || "";
    // the sticker that is new, or the one that goes
    const old = from.g || [];
    const now = to.g || [];
    const fresh = now.find((q) => !old.includes(q));
    const gone = old.find((q) => !now.includes(q));
    const item = LOOKS[k]?.list.find((o) => o.id === id);
    const weld = item?.style === "mad" || item?.style === "heavy";
    const [front, wide] = [M.len / 2, M.addons.wide];
    const J = { t: 0, long, done: false, k, kind };
    const u = () => clamp(J.t / long);
    const heard = {};
    const hear = (name, at) => {
      if (heard[name + at] || u() < at) return;
      heard[name + at] = true;
      sound(name);
    };
    /** Where the edge of the new paint or film is now. */
    const edge = () => (kind === "spray" ? 1 : -1) * (front + 0.25) * (1 - 2 * ease(part(u(), 0.06, 0.94)));
    J.step = (dt) => {
      J.t += dt;
      if (kind === "spray") hear("spray", 0);
      if (kind === "film") hear("film", 0);
      if (kind === "mount" || kind === "wheels") {
        hear("whoosh", 0.02);
        hear("whoosh", 0.34);
        hear(kind === "mount" && weld ? "weld" : "ratchet", 0.68);
      }
      if (kind === "engine") hear("ratchet", 0.62);
      if (kind === "sticker") {
        hear("whoosh", 0.02);
        if (fresh) hear("slap", 0.44);
      }
      if (J.t >= long) J.done = true;
    };
    J.finish = () => {
      J.t = long;
      J.done = true;
    };
    J.end = () => J.tex && R.gl.deleteTexture(J.tex);
    /** What drawCarModel gets now. */
    J.car = () => {
      const v = u();
      if (kind === "spray") return { mods: to, wipe: { z: edge(), from, soft: 0.5 } };
      // film goes on from the back to the front: what is new lies behind the edge
      if (kind === "film") return { mods: from, wipe: { z: edge(), from: to, soft: 0 } };
      if (kind === "mount") {
        const off = !from[k] ? 1 : ease(part(v, 0.0, 0.3));
        const far = (q) => ({ k, at: FROM[k].map((x) => x * q), wide: k === "k" ? 1 + q * 1.3 : 1 });
        if (off < 1) return { mods: from, fit: far(off) };
        const { [k]: gone, ...bald } = to;
        const on = part(v, from[k] ? 0.3 : 0.12, 0.68);
        return on > 0 && gone ? { mods: to, fit: far(1 - land(on)) } : { mods: bald };
      }
      if (kind === "wheels") {
        const out = v < 0.36 ? ease(part(v, 0.08, 0.34)) : 1 - land(part(v, 0.36, 0.68));
        const y = 0.16 * (ease(part(v, 0, 0.1)) - ease(part(v, 0.88, 0.97)));
        return { mods: v < 0.35 ? from : to, wheelsOut: out * 1.15, spin: out * 5, lift: y };
      }
      if (kind === "flicker") return { mods: v > 0.8 || Math.sin(J.t * 41) + Math.sin(J.t * 23) > 0.5 - v ? to : { ...to, l: undefined } }; // prettier-ignore
      if (kind === "sticker") return { mods: fresh && v < 0.46 ? { ...to, g: now.filter((q) => q !== fresh) } : to };
      if (kind === "engine") return { mods: to, bay: { name: zone, y: 0.95 * (1 - land(part(v, 0.05, 0.62))) } };
      return { mods: to };
    };
    /** How much of a sink into the springs, when something heavy has arrived. */
    J.sink = () => (kind === "mount" || kind === "engine" ? Math.max(0, 1 - Math.abs(u() - 0.68) * 9) * 0.03 : 0);
    const drivers = (P, on) => {
      const t = J.t * 60;
      for (const [x, y, z, yaw, pitch = 0] of P) {
        const back = (1 - ease(on)) * 0.7 + (on >= 1 ? Math.sin(t * 1.7) * 0.004 : 0);
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
        const at = { x: x + c * (0.08 + back), y: y + Math.sin(pitch) * (0.08 + back), z: z - s * (0.08 + back), yaw, roll: pitch }; // prettier-ignore
        R.draw(kit.driver, { ...at, gloss: 0.6 });
        R.draw(kit.socket, { ...at, pitch: t * 0.8, gloss: 1 });
        if (on < 1) continue;
        const n = weld ? 16 : 7;
        if (weld) {
          const f = 0.5 + Math.random() * 0.5;
          puff(x, y, z, 0.5 * f, [0.6, 0.8, 1], 0.9, true);
          puff(x, y, z, 0.12, [1, 1, 1], 1, true);
        }
        for (let i = 0; i < n; i++) {
          const [a, b, q] = [Math.random() * TAU, Math.random(), Math.random()];
          puff(x + Math.cos(a) * q * 0.35, y + b * 0.3 - q * 0.12, z + Math.sin(a) * q * 0.35, 0.022 + 0.02 * b, [1, 0.75, 0.35], 1 - q * 0.6, true); // prettier-ignore
        }
      }
    };
    /** The tools, and what flies about. */
    J.draw = () => {
      if (!kit) build();
      const v = u();
      const e = edge();
      const inside = v > 0.05 && v < 0.95;
      if (kind === "spray" && inside) {
        const hex = hexOf(k === "n" ? "n" : "p", id) ?? 0xf2f2ee;
        const c = k === "f" ? [0.92, 0.94, 0.96] : [16, 8, 0].map((q) => ((hex >> q) & 255) / 255);
        if (id === PRISM)
          for (const q of [0, 1, 2]) c[q] = [0.62, 0.62, 0.95][q] + [0.34, 0.3, 0.05][q] * Math.cos(J.t * 6 + q * 2.5);
        for (const side of [-1, 1]) {
          const y = (k === "n" ? 0.35 : 0.85) + Math.sin(J.t * 15 + side) * (k === "n" ? 0.12 : 0.45);
          const x = side * (wide + 0.62);
          R.draw(kit.gun, { x, y: y + 0.05, z: e + 0.05, yaw: side > 0 ? Math.PI : 0, roll: (y - 0.85) * 0.5 * side, gloss: 0.8 }); // prettier-ignore
          for (let i = 0; i < 26; i++) {
            const q = Math.random();
            const fan = q * 0.34;
            puff(x - side * (0.07 + q * 0.62), y + 0.06 + (Math.random() - 0.5) * fan * 1.6, e + (Math.random() - 0.5) * fan, 0.05 + q * 0.2, c, 0.34 * (1 - q * 0.55)); // prettier-ignore
          }
        }
        for (let i = 0; i < 12; i++) puff((Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 0.7, e + (Math.random() - 0.5) * 0.7, 0.4, c, 0.09); // prettier-ignore
      }
      if (kind === "film" && inside) {
        const [low, high] = k === "t" ? [0.95, 0.5] : [0.3, 0.78];
        for (const side of [-1, 1]) {
          const x = side * (wide + 0.055 - (k === "t" ? 0.12 : 0));
          const r = 0.075 - 0.035 * v; // it gets thinner as it goes
          R.draw(kit.roll, { x, y: low, z: e, yaw: J.t * 9 * side, sx: r, sy: high, sz: r, gloss: 0.1 });
          const y = low + high * (0.5 + 0.46 * Math.sin(J.t * 11));
          R.draw(kit.wiper, { x: side * (wide + 0.02), y, z: e - 0.17, yaw: side > 0 ? 0 : Math.PI, gloss: 0.3 });
        }
      }
      if (kind === "sticker" && M.back) {
        const which = fresh || gone;
        const art = which && (J.art ||= single(which));
        if (art) {
          J.tex ||= R.texture(art, true);
          const at = M.back.spot(fresh ? now : old, (fresh ? now : old).indexOf(which));
          // it comes from behind, turning; or lets go at one corner and sails away
          const q = fresh ? 1 - ease(part(v, 0.0, 0.44)) : ease(part(v, 0.05, 0.9));
          const fly = { x: at.x + q * (fresh ? 0.5 : 0.9), y: at.y + 0.15 + q * 0.35 - (fresh ? 0 : q * q * 1.3), z: at.z - 0.02 - q * 1.3, pitch: at.lean + q * (fresh ? 0.6 : 2.4), roll: q * (fresh ? -0.7 : 1.6), yaw: Math.PI + q * 0.5 }; // prettier-ignore
          if ((fresh && v < 0.46) || (!fresh && v < 0.95)) R.draw(kit.leaf, { ...fly, sx: at.w, sy: at.h + (at.flat - at.h) * Math.min(1, q * 3), sz: 1, tex: J.tex, mat: MAT.built, gloss: 0.2, tint: [0.74, 0.74, 0.74], both: true }); // prettier-ignore
          // the paper from its back falls to the ground
          const drop = part(v, 0.2, 0.75);
          if (fresh && drop > 0 && drop < 1) R.draw(kit.leaf, { x: at.x + 0.5 + Math.sin(drop * 9) * 0.12, y: at.y + 0.4 - drop * 1.5, z: at.z - 0.8 - drop * 0.4, yaw: 2.6 + drop * 3, pitch: drop * 5, roll: drop * 2, sx: at.w, sy: at.flat, sz: 1, tint: PAPER, gloss: 0.1, both: true }); // prettier-ignore
          // smoothed down: twice across
          if (fresh && v > 0.48 && v < 0.92) {
            const s = Math.sin(part(v, 0.48, 0.92) * Math.PI * 3 - Math.PI / 2);
            R.draw(kit.wiper, { x: at.x + s * at.w * 0.9, y: at.y + 0.17, z: at.z - 0.045, yaw: Math.PI / 2, roll: 0, pitch: 0, gloss: 0.3 }); // prettier-ignore
          }
        }
      }
      const on = part(v, 0.56, 0.7);
      const bolting = v > 0.5 && v < 0.96;
      const S = M.addons.spots;
      if (kind === "mount" && bolting && id) {
        const [y, z] = [S.tail[1] - 0.02, S.tail[2]];
        const P = {
          s: [[-0.5, y, z + 0.05, Math.PI, 0.5], [0.5, y, z + 0.05, 0, 0.5]],
          b: [[-0.66, 0.42, front - 0.18, Math.PI], [0.66, 0.42, front - 0.18, 0]],
          r: [[-0.66, 0.46, -front + 0.14, Math.PI], [0.66, 0.46, -front + 0.14, 0]],
          k: [[-wide - 0.05, 0.3, 0.45, Math.PI], [wide + 0.05, 0.3, 0.45, 0], [wide + 0.05, 0.3, -0.5, 0]],
          o: [[-0.52, S.roof[1] + 0.05, S.roof[2] + 0.4, Math.PI, 0.4], [0.52, S.roof[1] + 0.05, S.roof[2] + 0.4, 0, 0.4]],
        }[k]; // prettier-ignore
        drivers(P, on);
      }
      if (kind === "wheels" && v > 0.5 && v < 0.9) drivers(M.zs.flatMap((z) => [-1, 1].map((q) => [q * (wide + 0.02), M.spec.wheel.r + 0.16, z, q > 0 ? 0 : Math.PI])), on); // prettier-ignore
    };
    return J;
  };
}
