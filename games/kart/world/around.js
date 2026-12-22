// What one sees from the roofs of Nevo beyond Givat Haviva: Ma'anit with its houses and its silo, roads, fields, groves, and the real skyline. All of it from the
// map (places/nevo.js, "around"); single trees and the look of a house are invented by rule.
import NEVO from "../places/nevo.js";
import { STEEL, dice } from "./kit.js";

const A = NEVO.around;
const FAR = 7600; // units to the skyline
/** Colours of the ground, more brown and green than yellow (owner, 2026-12-22). */
export const GROUND = [0.24, 0.39, 0.25];
const TONE = {
  m: GROUND,
  w: [0.19, 0.34, 0.2],
  o: [0.24, 0.38, 0.23],
  t: [0.25, 0.42, 0.24],
  s: [0.3, 0.4, 0.31],
  l: [0.26, 0.48, 0.18],
  a: [0.26, 0.38, 0.42],
};
const CROPS = [
  [0.22, 0.4, 0.19],
  [0.29, 0.36, 0.26],
  [0.3, 0.41, 0.25],
  [0.18, 0.37, 0.16],
  [0.27, 0.34, 0.25],
  [0.24, 0.42, 0.21],
];

const letter = (x, z) => {
  const [i, j] = [Math.floor((x - A.x) / A.step + 0.5), Math.floor((z - A.z) / A.step + 0.5)];
  return i < 0 || j < 0 || i >= A.nx || j >= A.nz ? "f" : A.cells[j * A.nx + i];
};
export function groundTone(x, z) {
  const k = letter(x, z);
  if (k !== "f") return TONE[k];
  // a field is many plots, each with its own crop
  const [u, v] = [x * 0.94 + z * 0.34, z * 0.94 - x * 0.34];
  return CROPS[Math.floor(dice(Math.floor(u / 110), Math.floor(v / 70)) * CROPS.length)];
}

/** Houses for the builder of plain buildings (world/giva.js). */
export const aroundHouses = A.houses
  .filter((h) => h[0] !== "tower")
  .map(([kind, floors, ...L], i) => {
    const pts = Array.from({ length: L.length / 2 }, (_, k) => [L[k * 2] / 10, L[k * 2 + 1] / 10]);
    const m = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    const far = Math.hypot(m[0] - 288, m[1] - 55);
    const tiled = kind === "home" && pts.length === 4 && dice(i, 4) < 0.8;
    return {
      id: 500 + i * 7,
      pts,
      levels: floors || (kind === "home" ? (dice(i, 6) < 0.3 ? 2 : 1) : undefined),
      storey: kind === "shed" ? 5 : 3,
      roof: tiled ? "tiles" : "flat",
      look: kind === "public" ? "white" : undefined,
      plain: far > 210,
      warm: far < 330,
    };
  });

/** Roads, trees, the silo, the skyline. sheet(at) = the mesh for a place; grow(kind, at, height). */
export function buildAround(K, sheet, grow, taken) {
  for (const [w, ...L] of A.roads)
    for (let i = 0; i + 3 < L.length; i += 2) {
      const [p, q] = [
        [L[i] / 10, L[i + 1] / 10],
        [L[i + 2] / 10, L[i + 3] / 10],
      ];
      if (taken(p) || taken(q)) continue;
      const F = K.frame(p, q);
      const b = Math.abs(w);
      K.mb = sheet(p);
      K.face(
        F(-0.4, 0.02, b),
        F(F.l + 0.4, 0.02, b),
        F(F.l + 0.4, 0.02, -b),
        F(-0.4, 0.02, -b),
        [0, 1, 0],
        "concrete",
        w > 0 ? [0.42, 0.43, 0.45] : [0.52, 0.42, 0.29],
      );
    }
  let n = 0;
  for (let j = 0; j < A.nz; j++)
    for (let i = 0; i < A.nx; i++) {
      const k = A.cells[j * A.nx + i];
      const many = { t: 3, w: 6, o: 7, l: 1, m: 0.35, s: 0.4 }[k] || 0;
      for (let e = 0; e < many; e++) {
        const s = (j * A.nx + i) * 8 + e;
        if (dice(s, 1) > many - e) continue;
        const p = [A.x + (i - 0.5 + dice(s, 2)) * A.step, A.z + (j - 0.5 + dice(s, 3)) * A.step];
        if (taken(p) || Math.hypot(p[0] - 288, p[1] - 55) > 620) continue;
        const kind =
          k === "o" ? "bush" : ["oak", "shady", "cypress", "euca", "pine", "oak", "palm"][Math.floor(dice(s, 4) * 7)];
        grow(kind, p, k === "o" ? 4 : (k === "w" ? 9 : 5) + dice(s, 5) * 5);
        n++;
      }
    }
  // the old silo of Ma'anit: a half-round tower of raw concrete with aerials on top
  const S = [545.6, 121.3];
  K.mb = sheet(S);
  K.arc(S, 5, -1, 24.4, 18, "concrete", [0.86, 0.8, 0.7]);
  K.disc(S, 5.1, 24.4, 18, "flat");
  for (const [x, z, h] of [
    [-2, 1, 6],
    [1.5, -1, 4],
    [0.5, 2, 3],
  ])
    K.bar([S[0] + x, 24, S[1] + z], [S[0] + x, 24.4 + h, S[1] + z], 0.18, STEEL);
  return n;
}

/** The hills all round, as they stand on the horizon, and the four chimneys of Hadera. Written in kart units round the camera. */
export function skyline(mb) {
  const n = A.sky.length;
  const top = (i) => 60 + (A.sky[((i % n) + n) % n] / 1e4) * FAR * 2.6;
  const P = (i, y) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * FAR, y, Math.sin(a) * FAR];
  };
  for (let i = 0; i < n; i++) {
    const c = [0.36, 0.42, 0.36].map((v) => v * (0.94 + dice(i, 2) * 0.1));
    const a = ((i + 0.5) / n) * Math.PI * 2;
    mb.quad(P(i, -500), P(i + 1, -500), P(i + 1, top(i + 1)), P(i, top(i)), c, null, [
      -Math.cos(a) * 0.6,
      0.6,
      -Math.sin(a) * 0.6,
    ]);
  }
}
