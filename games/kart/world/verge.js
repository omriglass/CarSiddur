// Tufts of dry and green grass along the road: small upright pictures, painted once in code.
import { MAT } from "../engine/gl.js";

const KINDS = 4;
/** Four tufts, once lit from the front and once, a quarter lower, from behind (see the shader for leaves). */
export function grassPicture() {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  let seed = 7;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const cell = S / 4;
  for (let kind = 0; kind < KINDS; kind++) {
    const dry = kind < 2;
    for (let i = 0; i < 90; i++) {
      const x = cell * (0.5 + (r() - 0.5) * 0.55);
      const lean = (r() - 0.5) * cell * 0.5 + (x - cell / 2) * 0.7;
      const tall = cell * (0.35 + r() * (kind % 2 ? 0.58 : 0.4));
      const t = r();
      const col = dry ? [112 + t * 62, 98 + t * 52, 56 + t * 34] : [62 + t * 44, 80 + t * 48, 34 + t * 22];
      const width = 1 + r() * 1.8;
      const ear = dry && r() < 0.25;
      for (const [row, k] of [
        [0, 1],
        [1, 1.35],
      ]) {
        g.save();
        g.beginPath();
        g.rect(kind * cell, row * cell, cell, cell);
        g.clip();
        g.translate(kind * cell, row * cell);
        const shade = (q) => `rgb(${col.map((v) => Math.min(255, v * k * q) | 0).join()})`;
        const paint = g.createLinearGradient(0, cell, 0, cell - tall);
        paint.addColorStop(0, shade(0.45));
        paint.addColorStop(1, shade(1.05));
        g.strokeStyle = paint;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x, cell);
        g.quadraticCurveTo(x + lean * 0.2, cell - tall * 0.6, x + lean, cell - tall);
        g.stroke();
        if (ear) {
          g.lineWidth = width * 2.4;
          g.beginPath();
          g.moveTo(x + lean * 0.8, cell - tall * 0.88);
          g.lineTo(x + lean, cell - tall);
          g.stroke();
        }
        g.restore();
      }
    }
  }
  return c;
}

/** Plant them between the shoulder and the field: denser near the road. open(x, z) = nothing is paved there. */
export function plantVerge({ T, P, h, rnd, town, GOAL = T.goal, bare = () => false }, meshOf, open) {
  let n = 0;
  for (let i = 1; i < P.length - 1; i++) {
    const p = P[i];
    if (town[i] || (p.s > GOAL - 8 && p.s <= T.len)) continue;
    for (const e of [-1, 1]) {
      if (bare(i, e)) continue;
      for (let j = 0; j < 7; j++) {
        const a = rnd(i * 7 + j, e + 211);
        if (a < 0.25) continue;
        const along = (rnd(i * 7 + j, e + 223) - 0.5) * 2;
        const d = e * (h + p.ex[e > 0 ? 1 : 0] + 1.7 + rnd(i * 7 + j, e + 227) ** 1.6 * 11);
        const x = p.x + p.rx * d + p.tx * along;
        const z = p.z + p.rz * d + p.tz * along;
        if (!open(x, z)) continue;
        const grove = rnd(Math.floor(x / 23), Math.floor(z / 23));
        const kind = (grove < 0.6 ? 0 : 2) + (a > 0.7 ? 1 : 0);
        const s = 0.32 + rnd(i * 7 + j, e + 229) ** 2 * 0.75;
        const light = 0.85 + rnd(i + j, e + 233) * 0.3;
        const [u0, u1] = [(kind + 0.02) / KINDS, (kind + 0.98) / KINDS];
        const corner = (sx, y, u, v) => ({
          p: [x, -0.04, z],
          n: [0, 1, 0],
          o: [sx * s, y * s, 0],
          c: [light, light, light],
          u: [u, v],
        });
        const q = [
          corner(-0.5, 0, u0, 0.249),
          corner(0.5, 0, u1, 0.249),
          corner(0.5, 1, u1, 0.002),
          corner(-0.5, 1, u0, 0.002),
        ];
        for (const k of [0, 1, 2, 0, 2, 3]) meshOf(p).v.push(q[k]);
        n++;
      }
    }
  }
  return n;
}
export const drawVerge = (R, mesh, tex) => R.draw(mesh, { mat: MAT.leaf, tex });
