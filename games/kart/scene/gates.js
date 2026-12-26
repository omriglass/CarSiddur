// The gates of a ski run: two thin poles with a pennant, red on the right, blue on the left, and a star between them. A pole that a car touches bends over and swings back; it never stops anybody.
import { MB } from "../engine/mesh.js";
import { OPEN } from "../race/gates.js";

const HIGH = 3.5;
const COLOURS = [
  [0.86, 0.05, 0.05],
  [0.04, 0.24, 0.92],
];
const SEEN = 230; // so far away they are drawn

export function makeGateView({ R, T, G, star, glow }) {
  const poles = COLOURS.map((c) => {
    const mb = new MB();
    const white = [0.95, 0.95, 0.93];
    for (let k = 0; k < 5; k++)
      mb.cyl(0, HIGH * (0.1 + k * 0.2), 0, 0.075, HIGH * 0.2, k % 2 ? white : c, "y", 0.075, 8);
    mb.cyl(0, 0.05, 0, 0.42, 0.1, [0.08, 0.08, 0.09], "y", 0.3, 10); // its foot
    return R.upload(mb);
  });
  // the pennant points away from the gate
  const flags = COLOURS.flatMap((c) =>
    [1, -1].map((e) => {
      const mb = new MB();
      const n = 6;
      for (let i = 0; i < n; i++) {
        const [a, b] = [i / n, (i + 1) / n];
        const P = (u, up) => [
          e * (0.06 + u * 1.25),
          HIGH - 0.5 + (up ? 1 : -1) * 0.46 * (1 - u),
          Math.sin(u * 5) * 0.1,
        ];
        mb.quad(P(a, 0), P(b, 0), P(b, 1), P(a, 1), c.map((v) => v * (i % 2 ? 1.12 : 1)), null, [0, 0, 1]); // prettier-ignore
      }
      return R.upload(mb);
    }),
  );
  const bent = new Map(); // pole → { way, t }
  /** cars = everybody in the race; taken = the gate I have just driven through. */
  return (cars, taken) => {
    const t = G.t;
    for (const g of T.gates) {
      if (Math.hypot(g.x - R.camPos[0], g.z - R.camPos[2]) > SEEN || !R.sees(g.x, g.z, 6)) continue;
      const colour = g.d > 0 ? 0 : 1;
      for (const e of [1, -1]) {
        const p = T.on(g.s, g.d + e * OPEN);
        const key = g.k * 2 + (e > 0 ? 1 : 0);
        const hit = cars.find((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1.5 && !(c.air > 1) && c.v > 3);
        if (hit) bent.set(key, { way: hit.mv, t });
        const b = bent.get(key);
        const lean = b ? 1.25 * Math.exp(-(t - b.t) * 2.4) * Math.cos((t - b.t) * 9) : 0;
        if (b && t - b.t > 2.5) bent.delete(key);
        // between the camera and the car it would hide the car: there it ducks
        const up = Math.max(0, Math.min(1, (Math.hypot(p.x - R.camPos[0], p.z - R.camPos[2]) - 6) / 2.2));
        if (up <= 0.02) continue;
        const at = { x: p.x, y: 0, z: p.z, sx: 1, sy: up, sz: 1 };
        // it leans the way the car went; the pennant is turned back, so that it still points aside
        const over = { pitch: lean * Math.cos(b ? b.way - p.th : 0), roll: lean * Math.sin(b ? b.way - p.th : 0) };
        R.draw(poles[colour], { ...at, yaw: p.th, ...over, gloss: 0.4 });
        R.draw(flags[colour * 2 + (e > 0 ? 1 : 0)], { ...at, yaw: p.th, ...over, gloss: 0, both: true });
      }
      if (taken === g.k) continue;
      const y = 1.3 + Math.sin(t * 2.6 + g.k) * 0.2;
      R.draw(star, { x: g.x, y, z: g.z, yaw: t * 2.4 + g.k, s: 0.9, gloss: 1 });
      glow(g.x, y, g.z, 1.7, [1, 0.8, 0.3], 0.28);
    }
  };
}
