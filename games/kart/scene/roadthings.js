// What lies and moves on the road and is not a car: crates, cans, holes, wet stretches, the tractor, cows, mud balls, patrol cars.
import { MAT } from "../engine/gl.js";
import { drawCarModel } from "../engine/carkit.js";
import { drawTractor } from "../world/tractor.js";
import { cowKit } from "../world/cow.js";
import { RULES } from "../race/rules.js";

const SIN = Math.sin;
const COS = Math.cos;
const BLUE = [0.12, 0.35, 1];
const RED = [1, 0.08, 0.05];

export function makeRoadThings({ R, M, T, G, models, tex, glow, sprite, size }) {
  const cow = cowKit(R);
  const near = (o, r = 170) => R.sees(o.x, o.z) && Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]) < r;
  const round = (o, s) =>
    R.draw(M.shadow, { x: o.x, y: 0.045, z: o.z, s, mat: MAT.shade, tex: tex.round, alpha: 0.6, both: true });
  const built = { mat: MAT.built, tex: tex.surf };

  function crate(b, gold) {
    const t = G.t;
    const y = 0.5 + Math.abs(SIN(t * 2.4 + b.d)) * 0.28;
    const thick = 1 + SIN(t * 4.8 + b.d * 2 + 1.5) * 0.05;
    round(b, 0.9);
    R.draw(gold ? M.gold : M.crate, {
      x: b.x,
      y,
      z: b.z,
      yaw: b.th + t * (gold ? 1.6 : 0.9) + b.d,
      sx: 2 - thick,
      sy: thick,
      sz: 2 - thick,
      ...built,
      gloss: gold ? 1 : 0,
    });
    if (!gold) return;
    glow(b.x, y + 0.8, b.z, 2.2, [1, 0.72, 0.2], 0.24 + 0.06 * SIN(t * 5));
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4 + t * 1.3;
      const q = (t * 0.6 + k * 0.37) % 1;
      const s = 0.17 * Math.abs(SIN(t * 7 + k * 1.9)) + 0.03;
      glow(b.x + COS(a) * 1.25, 0.3 + q * 2.4, b.z + SIN(a) * 1.25, s, [1, 0.95, 0.7], 1 - q);
    }
  }
  function can(b) {
    const t = G.t;
    round(b, 0.8);
    const yaw = b.th + Math.PI + SIN(t * 1.3 + b.s) * 0.5;
    R.draw(M[b.kind], { x: b.x, y: 0.2 + SIN(t * 2.4 + b.s) * 0.06, z: b.z, yaw, s: 1.15, ...built, gloss: 0.5 });
  }
  /** A wet stretch: the road darkens and shines, a sprinkler turns at each side. */
  function water(h) {
    const t = G.t;
    const { long } = RULES.water;
    const half = T.def.half;
    const fresh = Math.min(1, h.age * 1.5) * Math.min(1, h.life);
    for (let k = 0; k < 6; k++) {
      const q = T.on(h.s + ((k + 0.5) / 6 - 0.5) * long, 0);
      if (!R.sees(q.x, q.z, 8)) continue;
      const wet = { x: q.x, z: q.z, yaw: q.th, sx: half * 1.12, sz: long / 8, both: true, tex: tex.round };
      R.draw(M.shadow, { ...wet, y: 0.05, mat: MAT.shade, alpha: 0.75 * fresh });
      R.draw(M.sheen, { ...wet, y: 0.06, mat: MAT.glow, add: true, tint: [0.75, 0.86, 1], alpha: 0.16 * fresh });
    }
    for (const e of [-1, 1]) {
      const q = T.on(h.s + e * 7, e * (half + 0.9));
      if (!near(q, 120)) continue;
      R.draw(M.sprinkler, { x: q.x, z: q.z, yaw: q.th, gloss: 0.5 });
      const turn = q.th + (e > 0 ? 1 : -1) * (Math.PI / 2) + SIN(t * 1.9 + e) * 0.9;
      for (let k = 0; k < 22; k++) {
        const u = (k / 22 + t * 1.7) % 1;
        const r = u * 9.5;
        const y = 1.05 + 5.6 * u * (1 - u) * 1.1 - u;
        if (y < 0) continue;
        const a = turn - (1 - u) * 0.12;
        sprite(q.x + SIN(a) * r, y, q.z + COS(a) * r, 0.1 + u * 0.34, [0.86, 0.92, 1], 0.55 * (1 - u * 0.6) * fresh);
      }
    }
  }
  /** One of the fleet's bodies in white with a blue belt of light. */
  function patrol(m) {
    const t = G.t;
    const at = { x: m.x, y: 0, z: m.z, yaw: m.th };
    drawCarModel(R, models.marisa, {
      ...at,
      s: size,
      color: 0xf2f4f6,
      flag: null,
      plain: true,
      far: !near(m, 34),
      spin: t * 30,
    });
    const y = models.marisa.high * size;
    R.draw(M.lightbar, { ...at, y, s: size, gloss: 0.8 });
    const left = SIN(t * 16) > 0;
    for (const e of [-1, 1]) {
      const on = e > 0 === left;
      const x = m.x + COS(m.th) * e * 0.42;
      const z = m.z - SIN(m.th) * e * 0.42;
      glow(x, y + 0.12, z, on ? 1.5 : 0.3, e > 0 ? BLUE : RED, on ? 0.9 : 0.4);
      if (on) glow(x, 0.4, z, 4.2, e > 0 ? BLUE : RED, 0.13);
      glow(
        m.x + SIN(m.th) * 2 + COS(m.th) * e * 0.6,
        0.65,
        m.z + COS(m.th) * 2 - SIN(m.th) * e * 0.6,
        0.5,
        [1, 0.97, 0.9],
        0.7,
      );
    }
  }
  /** The pearls of a broken string: they jump at first, then roll to the sides and lie there. */
  const pearls = (h) => {
    for (let k = 0; k < h.n * 3; k++) {
      const u = 1 - Math.exp(-h.age * 1.3);
      const a = k * 2.4 + h.id;
      const [along, side] = [COS(a) * (1.5 + h.n * 0.35) * u, SIN(a * 1.7) * (0.8 + h.n * 0.3) * u];
      const y = 0.24 + Math.abs(SIN(h.age * 7 + k)) * 1.1 * Math.exp(-h.age * 2.2);
      const s = 0.24 * Math.min(1, h.life * 2);
      const [x, z] = [h.x + SIN(h.th) * along + COS(h.th) * side, h.z + COS(h.th) * along - SIN(h.th) * side];
      R.draw(M.ball, { x, y, z, s, tint: k % 3 ? [1.25, 1.18, 1.12] : [1.3, 1.08, 1.12], gloss: 1 });
    }
    glow(h.x, 0.4, h.z, 1.6, [1, 0.85, 0.9], 0.12);
  };
  const HAZARD = {
    pearls,
    hole: (h) => R.draw(M.hole, { x: h.x, z: h.z, gloss: 0 }),
    water,
    herd: (h) => h.cows?.forEach((q) => near(q, 260) && cow(q, G.t)),
    tractor(h) {
      drawTractor(R, M.tractor, { x: h.x, z: h.z, yaw: h.th }, 0, h.s);
      if (SIN(G.t * 8) > 0) glow(h.x - SIN(h.th) * 0.75, 2.8, h.z - COS(h.th) * 0.75, 0.55, [1, 0.6, 0.1], 0.9);
    },
  };

  return {
    shadows(race, hazards) {
      const flat = { mat: MAT.cast, alpha: 0.6, both: true };
      for (const h of hazards) {
        if (h.kind === "tractor" && near(h, 200)) drawTractor(R, M.tractor, { x: h.x, z: h.z, yaw: h.th, ...flat });
        if (h.kind === "herd") h.cows?.forEach((q) => near(q, 110) && cow(q, G.t, true));
      }
      for (const m of race.patrols)
        if (near(m, 90)) R.draw(models.marisa.far, { x: m.x, z: m.z, yaw: m.th, s: size, ...flat });
    },
    /** Things that lie there, before the cars. */
    lying(race, hazards) {
      for (const b of race.boxes) if (b.back <= 0 && near(b)) crate(b, race.gold[b.row] === b.col);
      for (const b of race.urea ? [...race.cans, race.urea] : race.cans) if (b.back <= 0 && near(b)) can(b);
      for (const h of hazards) if (near(h, 260)) HAZARD[h.kind]?.(h);
    },
    /** Things in flight and on the hunt, after the cars. */
    moving(race, shots) {
      for (const h of shots) {
        if (!near(h, 300)) continue;
        round(h, 0.6);
        R.draw(M.lump, { x: h.x, y: h.y, z: h.z, yaw: G.t * 9, pitch: G.t * 13, s: 1.15, gloss: 0.6 });
      }
      for (const m of race.patrols) if (near(m, 260)) patrol(m);
    },
  };
}
