// Tufts of dry and green grass along the road, and in spring the flowers of the valley between them: small upright pictures, painted once in code.
import { MAT } from "../engine/gl.js";

const KINDS = 4;
/** Anemones, crown daisies, lupins, cyclamens: [petals, middle, how many heads, how large, how high (of the cell)]. */
const BLOOMS = [
  [[232, 38, 44], [40, 20, 30], 7, 9, 0.5],
  [[255, 205, 40], [225, 140, 20], 13, 7, 0.72],
  [[92, 84, 214], [150, 140, 240], 6, 6, 0.85],
  [[242, 108, 172], [250, 190, 215], 9, 6.5, 0.42],
];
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
  // the lower half of the sheet: flowers
  BLOOMS.forEach(([petal, eye, many, size, high], kind) => {
    const stems = Array.from({ length: many }, () => {
      const x = cell * (0.5 + (r() - 0.5) * 0.72);
      return {
        x,
        top: cell * (1 - high * (0.55 + r() * 0.42)),
        lean: (r() - 0.5) * 16,
        s: size * (0.75 + r() * 0.5),
        t: r(),
      };
    });
    const blades = Array.from({ length: 34 }, () => [
      cell * (0.5 + (r() - 0.5) * 0.7),
      (r() - 0.5) * 34,
      cell * (0.18 + r() * 0.3),
      r(),
    ]);
    for (const [row, k] of [
      [2, 1],
      [3, 1.15],
    ]) {
      const rgb = (c3, q) => `rgb(${c3.map((v) => Math.min(255, v * k * q) | 0).join()})`;
      g.save();
      g.beginPath();
      g.rect(kind * cell, row * cell, cell, cell);
      g.clip();
      g.translate(kind * cell, row * cell);
      for (const [x, lean, tall, t] of blades) {
        g.strokeStyle = rgb([70, 104, 40], 0.7 + t * 0.6);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, cell);
        g.quadraticCurveTo(x + lean * 0.2, cell - tall * 0.6, x + lean, cell - tall);
        g.stroke();
      }
      for (const { x, top, lean, s, t } of stems) {
        g.strokeStyle = rgb([84, 122, 48], 0.9);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, cell);
        g.quadraticCurveTo(x, (cell + top) / 2, x + lean, top);
        g.stroke();
        const [X, Y] = [x + lean, Math.max(top, s + 1)];
        if (kind === 2) {
          // a candle of many small flowers
          for (let j = 0; j < 9; j++) {
            g.fillStyle = rgb(j % 3 ? petal : eye, 0.9 + t * 0.25);
            g.beginPath();
            g.arc(X + (j % 2 ? 1 : -1) * (1.5 + j * 0.35), Y + j * 4.4, 2.6 + j * 0.32, 0, 7);
            g.fill();
          }
          continue;
        }
        for (let j = 0; j < 7; j++) {
          const a = j * 0.8976 + t * 6;
          g.fillStyle = rgb(petal, 0.86 + (j % 2) * 0.2);
          g.beginPath();
          g.ellipse(X + Math.cos(a) * s * 0.55, Y + Math.sin(a) * s * 0.42, s * 0.62, s * 0.42, a, 0, 7);
          g.fill();
        }
        g.fillStyle = rgb(eye, 1);
        g.beginPath();
        g.arc(X, Y, s * 0.34, 0, 7);
        g.fill();
      }
      g.restore();
    }
  });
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
        // flowers stand together, one kind here and another one further on
        const [gx, gz] = [Math.floor(x / 15), Math.floor(z / 15)];
        const bed = rnd(gx * 3 + 1, gz * 5 + 2);
        const bloom = bed < 0.42 && a > 0.45;
        const kind = bloom ? Math.floor((bed / 0.42) * 3.999) : (grove < 0.6 ? 0 : 2) + (a > 0.7 ? 1 : 0);
        const row = bloom ? 0.5 : 0;
        const s = (0.32 + rnd(i * 7 + j, e + 229) ** 2 * 0.75) * (bloom ? 1.15 : 1);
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
          corner(-0.5, 0, u0, row + 0.249),
          corner(0.5, 0, u1, row + 0.249),
          corner(0.5, 1, u1, row + 0.002),
          corner(-0.5, 1, u0, row + 0.002),
        ];
        for (const k of [0, 1, 2, 0, 2, 3]) meshOf(p).v.push(q[k]);
        n++;
      }
    }
  }
  return n;
}
export const drawVerge = (R, mesh, tex) => R.draw(mesh, { mat: MAT.leaf, tex });
