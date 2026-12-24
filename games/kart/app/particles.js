import { RULES, threat, highY } from "../race/race.js";
import * as A from "../sound/audio.js";
import { F, T, R, G } from "./game.js";

export const SKIDS = 900,
  skid = R.dynamic(SKIDS * 6);
let skidAt = 0;
export function clearMarks() {
  skid.count = skidAt = 0;
}
/** Smoke, dust and tyre marks of every moment. */
export function after() {
  const R0 = G.race,
    me = R0.me;
  if (!G.tv) {
    const th = G.me.done ? null : threat(R0, me);
    if (th && (!G.warn || G.warn.kind !== th.kind)) {
      if (th.kind === "traffic") A.sfx.horn();
      else A.sfx.warn();
    }
    G.warn = th;
  }
  trails(R0, G.n);
  for (const h of R0.shots)
    if (G.n % 3 === 0 && h.life < RULES.mudLife - 0.25)
      G.parts.push({
        x: h.x,
        y: h.y,
        z: h.z,
        vx: Math.sin(h.th) * h.v * 0.7,
        vy: 0.5,
        vz: Math.cos(h.th) * h.v * 0.7,
        t: 0.35,
        life: 0.35,
        s: 0.2,
        tint: [0.3, 0.2, 0.12],
        fall: 16,
      }); // drops fly on with the ball, so that your own car never drives through them
}
/** What the wheels leave behind: smoke, sparks, spray, tyre marks. again = shown once more: the marks are on the road already. */
export function trails(R0, now, again = false) {
  const me = R0.me;
  R0.cars.forEach((c, i) => {
    const n = now + i,
      slide = (c.v > 6 && Math.abs(Math.sin(c.mv - c.th)) > 0.2) || (c.hit > 0 && c.v > 6);
    if (slide && !c.rug && n % 2 === 0) puff(c, 0.75, [0.72, 0.7, 0.67], 0.7);
    if (T.def.rain && c.v > 9 && !c.inside && highY(c, F) < 0.2) spray(c);
    if (c.scrape > 0 && n % 2 === 0) burst(c.x, 0.5, c.z, 3, [1, 0.75, 0.35], true);
    if (c.level && n % 2 === 0) puff(c, 0.13, c.level === 2 ? [1, 0.3, 0.5] : [1, 0.66, 0.2], 0.3, false, true);
    else if ((c.rug || T.at(c.s).dirt) && c.v > 8 && n % 3 === 0) puff(c, 1.1, [0.6, 0.5, 0.37], 0.8);
    if (c.smoke && n % (c.smoke === 2 ? 4 : 12) === 0)
      puff(c, c.smoke === 2 ? 2.4 : 1.1, [0.13, 0.13, 0.14], c.smoke === 2 ? 1.7 : 0.9, true);
    if (T.high && (c.boost > 0 || c.air > 1) && n % (i === me ? 1 : 3) === 0) glitter(c);
    if (!again) marks(c, i, slide && !c.rug && !T.at(c.s).dirt && highY(c, F) <= 0);
  });
}
/** Black tyre marks where a car slides, kept in a ring of the last SKIDS pieces. */
function marks(c, i, on) {
  const v = G.vis[i];
  if (!on || Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 180) {
    v.mark = null;
    return;
  }
  if (G.n % 2) return;
  const L = c.spec.size[0] * 0.31,
    w = c.spec.size[1] * 0.4,
    yaw = c.th,
    s = Math.sin(yaw),
    k = Math.cos(yaw),
    now = [-1, 1].map((e) => [c.x - s * L + k * e * w, c.z - k * L - s * e * w]);
  if (v.mark) {
    const V = [],
      vx = Math.sin(c.mv),
      vz = Math.cos(c.mv),
      q = (p, e) => ({
        p: [p[0] + vz * e * 0.11, 0.032 + (T.high ? T.lift(p[0], p[1]) : 0), p[1] - vx * e * 0.11],
        n: [0, 1, 0],
        c: [1, 1, 1],
        u: [0.5, 0.5],
      });
    now.forEach((p, n) => {
      const o = v.mark[n];
      V.push(q(o, -1), q(p, -1), q(p, 1), q(o, -1), q(p, 1), q(o, 1));
    });
    R.write(skid, skidAt * 6, V);
    skidAt = (skidAt + 2) % SKIDS;
    skid.count = Math.max(skid.count, Math.min(SKIDS, skidAt || SKIDS) * 6);
  }
  v.mark = now;
}
const GLITTER = [
  [1, 0.4, 0.35],
  [1, 0.85, 0.3],
  [0.45, 1, 0.6],
  [0.45, 0.75, 1],
  [1, 0.55, 1],
  [1, 1, 0.9],
];
/** A tail of coloured glitter. */
export function glitter(c, n = 1, wide = 1) {
  for (let i = 0; i < n; i++) {
    const back = c.spec ? c.spec.size[0] / 2 : 0,
      a = Math.random() * 6.283;
    G.parts.push({
      x: c.x - Math.sin(c.th || 0) * back + Math.cos(a) * 0.7 * wide,
      y: (c.y ?? highY(c, F)) + 0.3 + Math.random() * 0.9,
      z: c.z - Math.cos(c.th || 0) * back + Math.sin(a) * 0.7 * wide,
      vx: Math.cos(a) * 1.6 * wide,
      vy: 1.5 + Math.random() * 3 * wide,
      vz: Math.sin(a) * 1.6 * wide,
      t: 0.5 + Math.random() * 0.6,
      life: 1.1,
      s: 0.08 + Math.random() * 0.13,
      tint: GLITTER[Math.floor(Math.random() * GLITTER.length)],
      glow: true,
      fall: 5,
      roll: Math.random() * 3,
    });
  }
}
/** Sparks (glow) or splinters flying from one point. */
export function burst(x, y, z, n, tint, glow = false) {
  if (Math.abs(x - G.me.x) + Math.abs(z - G.me.z) > 200) return;
  if (R.frugal) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283,
      v = 2 + Math.random() * 7;
    G.parts.push({
      x,
      y,
      z,
      vx: Math.cos(a) * v,
      vy: 1 + Math.random() * 6,
      vz: Math.sin(a) * v,
      t: 0.35 + Math.random() * 0.5,
      life: 0.85,
      s: glow ? 0.055 : 0.3,
      tint,
      glow,
      fall: 15,
      roll: glow ? Math.random() * 2 - 1 : 0,
    });
  }
}
/** What the wheels throw up from a wet road: a low veil, close behind the car. */
function spray(c) {
  if (R.frugal && Math.random() < 0.75) return;
  if (Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 160) return;
  const e = Math.random() < 0.5 ? -1 : 1;
  const [s, k] = [Math.sin(c.th), Math.cos(c.th)];
  const back = c.spec.size[0] * 0.42;
  const fast = c.v * 0.45;
  G.parts.push({
    x: c.x - s * back - k * e * 0.65,
    y: 0.25,
    z: c.z - k * back + s * e * 0.65,
    vx: s * fast + (Math.random() - 0.5) * 2,
    vy: 1 + Math.random() * 1.8,
    vz: k * fast + (Math.random() - 0.5) * 2,
    t: 0.34,
    life: 0.34,
    s: 0.45 + c.v * 0.012,
    tint: [0.7, 0.74, 0.78],
    thin: 0.32,
  });
}
/** Smoke, dust and sparks behind a car. tall = rises high, so that others see it from afar. */
export function puff(c, s, tint, life = 0.45, tall = false, glow = false) {
  if (R.frugal && Math.random() < 0.6) return;
  if (Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 260) return;
  const side = Math.random() < 0.5 ? -1 : 1,
    th = c.th,
    back = c.y ? 0 : (c.spec.size[0] / 2) * 0.95;
  G.parts.push({
    x: c.x - Math.sin(th) * back - Math.cos(th) * side * 0.6,
    z: c.z - Math.cos(th) * back + Math.sin(th) * side * 0.6,
    y: c.y || 0.35,
    vx: (Math.random() - 0.5) * 2.5,
    vy: tall ? 2.5 + Math.random() * 2 : 0.6 + Math.random() * 1.4,
    vz: (Math.random() - 0.5) * 2.5,
    t: life,
    life,
    s,
    tint,
    glow,
  });
  while (G.parts.length > 230) G.parts.shift();
}
