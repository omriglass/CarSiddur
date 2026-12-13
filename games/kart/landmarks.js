// Buildings that everybody there knows, made by hand after free photographs of the real ones (Wikimedia Commons).
// LANDMARK[kind](c, k): c = the workshop of land.js, k = { at: [x, z], face: [x, z] a point it looks at }.
import { block, face, level } from "./land.js";
const CONCRETE = [0.74, 0.69, 0.6], DARK = [0.2, 0.2, 0.19], STEEL = [0.72, 0.74, 0.75];
export const LANDMARK = {
  /** The old silo of Ma'anit beside the dining hall: a half-round tower of raw concrete with a square stair shaft, aerials on top and a garden round its foot. */
  silo(c, { at: [x, z], face: f }) {
    const { home, rnd, shade, plant, mark } = c, m = home(x, z), a = Math.atan2(f[0] - x, f[1] - z), s = Math.sin(a), k = Math.cos(a), Q = (u, t) => [x + k * u + s * t, z - s * u + k * t];
    level(m.solid, x, z, (mb) => { for (let i = 0; i < 8; i++) { const g = 0.94 + rnd(i, 3) * 0.1; mb.cyl(x, 1.5 + i * 3, z, 5, 3, CONCRETE.map((v) => v * g), "y", 5, 28); } mb.cyl(x, 24.2, z, 5.1, 0.5, CONCRETE.map((v) => v * 0.8), "y", 5.1, 28); for (const y of [7, 14.5]) mb.cyl(x, y, z, 5.04, 0.12, CONCRETE.map((v) => v * 0.78), "y", 5.04, 28);
      for (const [u, t, h] of [[-3.6, -1.8, 6], [-2.6, -3, 4], [2, 1.2, 2.4], [0.5, -2, 3]]) { const [X, Z] = Q(u, t); mb.cyl(X, 24.5 + h / 2 + (u < -2 ? 2.8 : 0), Z, 0.06, h, DARK, "y", 0.04, 5); } const [X, Z] = Q(-3.4, -2.6); mb.cyl(X, 29.3, Z, 0.5, 0.18, [0.85, 0.85, 0.83], "x", 0.5, 10); });
    level(m.built, x, z, (mb) => { const [X, Z] = Q(-4.2, -2.4); block(mb, X, 0, Z, 2, 27.4, 2.6, a, "concrete", [1, 0.95, 0.85]); for (const y of [4, 10, 16, 22]) { const [U, V] = Q(-4.2, 0.22); block(mb, U, y, V, 0.4, 1.1, 0.04, a, "plain", DARK); } const [B, D] = Q(-6.6, -2); block(mb, B, 13, D, 0.9, 3, 1, a, "concrete", [0.95, 0.9, 0.8]);
      for (let i = 0; i < 18; i++) { const g = (i / 18) * 6.2832, r = 8.4, [U, V] = Q(Math.sin(g) * r, Math.cos(g) * r); block(mb, U, -0.2, V, 1.5, 0.65, 0.25, a + g, "ashlar", [0.95, 0.88, 0.74]); } });
    shade(m.dark, x, z, 30, 13, 6); mark(x, z, 5.5); for (let i = 0; i < 12; i++) { const g = i * 0.524 + rnd(i, 1) * 0.2, r = 7; const [U, V] = Q(Math.sin(g) * r, Math.cos(g) * r); plant(i % 4 === 1 ? "cypress" : "bush", U, V, i % 4 === 1 ? 0.22 : 0.45 + rnd(i, 2) * 0.25, 0.5); }
  },
  /** The works behind the fence: tall steel vats with a walk between them, and pipes. */
  vats(c, { at: [x, z] }) {
    const { home, shade, mark } = c, m = home(x, z); level(m.solid, x, z, (mb) => { for (let i = 0; i < 6; i++) { const X = x + ((i % 3) - 1) * 8.4, Z = z + (i > 2 ? 4.4 : -4.4), h = 13 + ((i * 5) % 4) * 1.5; mb.cyl(X, h / 2, Z, 3.4, h, STEEL, "y", 3.4, 20).cyl(X, h + 0.8, Z, 3.4, 1.6, STEEL.map((v) => v * 0.9), "y", 0.5, 20); for (const y of [0.3, 0.6, 0.9]) mb.cyl(X, h * y, Z, 3.46, 0.14, STEEL.map((v) => v * 0.7), "y", 3.46, 20); } mb.box(x, 13.2, z, 10, 0.25, 1.4, [0.35, 0.37, 0.38]); for (const e of [-0.7, 0.7]) mb.box(x, 14.2, z + e, 10, 0.08, 0.06, [0.8, 0.62, 0.1]); for (const u of [-8, 0, 8]) mb.box(x + u, 6.6, z, 0.3, 13.2, 0.3, [0.35, 0.37, 0.38]); });
    for (let i = 0; i < 6; i++) { const X = x + ((i % 3) - 1) * 8.4, Z = z + (i > 2 ? 4.4 : -4.4); shade(m.dark, X, Z, 18, 8, 4); mark(X, Z, 4); }
  },
};
