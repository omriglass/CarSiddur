// What only big roads have: guard rails and the concrete barrier in the middle, green boards over the lanes, and bridges on which other roads cross above the race.
import { face, block, level } from "./land.js";
import { rgb } from "../engine/mesh.js";
const UP = [0, 1, 0];
const STEEL = rgb(0x9aa3a8);
const POST = rgb(0x6d757a);
const CONCRETE = [0.86, 0.84, 0.8];
const SHADE = [0.5, 0.49, 0.47];
const hyp = Math.hypot;

/** Along a fast road: steel on the outside, concrete in the middle. Both stand exactly where the rules stop a car (p.lim). */
export function guardRails({ T, ways, at, piece, taken, GOAL }) {
  if (!T.def.fast) return;
  for (const w of ways) {
    const race = w === ways[0];
    for (let i = 0; i < w.L.length - 1; i++) {
      const [p, q] = [w.L[i], w.L[i + 1]];
      if (race && (p.s > GOAL - 6 || p.s < 6)) continue;
      const mb = piece(p).built;
      const outer = -w.e;
      const k = outer > 0 ? 1 : 0;
      const [a, b] = [outer * (p.lim[k] + 0.9), outer * (q.lim[k] + 0.9)];
      if (Math.abs(a) < 40 && !taken(...pick(at(p, a)), 0.6, w.road)) {
        const n = [-p.rx * outer, 0, -p.rz * outer];
        const band = (y0, y1, o0, o1, col) =>
          face(mb, at(p, a + outer * o0, y0), at(q, b + outer * o0, y0), at(q, b + outer * o1, y1), at(p, a + outer * o1, y1), n, "plain", col); // prettier-ignore
        band(0.46, 0.56, 0, 0.07, STEEL); // the wave of the steel band
        band(0.56, 0.66, 0.07, 0, STEEL);
        band(0.66, 0.76, 0, 0.07, STEEL);
        band(0.76, 0.86, 0.07, 0, STEEL);
        if (i % 2 === 0) block(mb, ...at(p, a + outer * 0.14), 0.05, 0.84, 0.07, p.th, "plain", POST);
      }
      // the barrier in the middle: once for both halves
      if (!race || !w.inn[i] || !w.inn[i + 1]) continue;
      const [c, d] = [-w.inn[i] / 2, -w.inn[i + 1] / 2];
      const tone = i % 4 < 2 ? CONCRETE : [0.8, 0.78, 0.74];
      for (const e of [-1, 1]) {
        const n = [p.rx * e, 0.2, p.rz * e];
        for (const [y0, y1, o0, o1] of [
          [0.16, 0.36, 0.34, 0.3],
          [0.36, 0.56, 0.3, 0.14],
          [0.56, 1.05, 0.14, 0.09],
        ])
          face(mb, at(p, c + e * o0, y0), at(q, d + e * o0, y0), at(q, d + e * o1, y1), at(p, c + e * o1, y1), n, "concrete", tone); // prettier-ignore
      }
      face(mb, at(p, c - 0.09, 1.05), at(q, d - 0.09, 1.05), at(q, d + 0.09, 1.05), at(p, c + 0.09, 1.05), UP, "concrete", tone); // prettier-ignore
    }
  }
}
const pick = ([x, , z]) => [x, z];

/** A frame over the lanes of one half with a green board: texts = names of pictures (sign…). */
export function gantry({ T, at, piece, h }, s, pictures) {
  const p = T.at(s);
  const m = piece(p);
  const [x, , z] = at(p, 0);
  level(m.built, x, z, (mb) => {
    for (const e of [-1, 1]) block(mb, ...at(p, e * (h + 1.9)), 0.22, 7.6, 0.22, p.th, "tin");
    const beam = (y) => {
      const Q = (d, y, t) => {
        const a = at(p, d, y);
        return [a[0] + p.tx * t, y, a[2] + p.tz * t];
      };
      for (const t of [-0.25, 0.25])
        face(mb, Q(-h - 1.9, y, t), Q(h + 1.9, y, t), Q(h + 1.9, y + 0.22, t), Q(-h - 1.9, y + 0.22, t), [p.tx * Math.sign(t), 0, p.tz * Math.sign(t)], "plain", POST); // prettier-ignore
      return Q;
    };
    const Q = beam(6.2);
    beam(7.4);
    const wide = Math.min(3.4, (h - 0.6) / pictures.length);
    pictures.forEach((k, i) => {
      if (!k) return;
      const mid = (i - (pictures.length - 1) / 2) * -(wide * 2 + 0.4);
      // seen by whoever comes: its right side is on the driver's right
      face(mb, Q(mid - wide, 5.7, -0.36), Q(mid + wide, 5.7, -0.36), Q(mid + wide, 8.1, -0.36), Q(mid - wide, 8.1, -0.36), [-p.tx, 0, -p.tz], k); // prettier-ignore
      face(mb, Q(mid - wide, 5.7, -0.3), Q(mid + wide, 5.7, -0.3), Q(mid + wide, 8.1, -0.3), Q(mid - wide, 8.1, -0.3), [p.tx, 0, p.tz], "tin"); // prettier-ignore
    });
  });
}

/** Bridges above the race: a deck on pillars, banks of earth on both sides, a railing. over = [x, z, the way of that road x, z, half its width]. */
export function bridges({ T, R, M, home, h, ways, shade }) {
  const HIGH = 6.4;
  for (const [x, z, dx, dz, wide] of M.over || []) {
    const q = T.locate(x, z);
    const m = home(x, z);
    const inn = ways[0].inn[Math.min(q.i, ways[0].inn.length - 1)] || 0;
    const base = R.groundAt(x, z);
    // t along the bridge, u across it, y above the race road
    const P = (t, u) => [x + dx * t - dz * u, z + dz * t + dx * u];
    const Q = (t, u, y) => {
      const [a, b] = P(t, u);
      return [a, y, b];
    };
    // how far to each side the race road (and its other half, on the left) reaches along the bridge
    const slope = Math.max(0.45, Math.abs(dx * q.p.rx + dz * q.p.rz));
    const right = dx * q.p.rx + dz * q.p.rz > 0 ? 1 : -1; // the race's right-hand side lies at t > 0
    const reach = { [right]: (h + 5) / slope, [-right]: (inn ? inn + h + 5 : h + 5) / slope };
    const RAMP = 62;
    const ground = (t, u) => R.groundAt(...P(t, u)) - base;
    level(m.built, x, z, (mb) => {
      const side = (e) => [-dz * e, 0, dx * e];
      const [a, b] = [-reach[-1], reach[1]];
      const n = 8;
      for (let k = 0; k < n; k++) {
        const [t0, t1] = [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n];
        face(mb, Q(t0, -wide, HIGH - 0.9), Q(t1, -wide, HIGH - 0.9), Q(t1, wide, HIGH - 0.9), Q(t0, wide, HIGH - 0.9), [0, -1, 0], "concrete", SHADE); // prettier-ignore
        face(mb, Q(t0, -wide, HIGH), Q(t1, -wide, HIGH), Q(t1, wide, HIGH), Q(t0, wide, HIGH), UP, "plain", [0.24, 0.24, 0.25]); // prettier-ignore
        for (const e of [-1, 1]) {
          face(mb, Q(t0, wide * e, HIGH - 0.95), Q(t1, wide * e, HIGH - 0.95), Q(t1, wide * e, HIGH + 0.45), Q(t0, wide * e, HIGH + 0.45), side(e), "concrete", CONCRETE); // prettier-ignore
          for (const y of [0.75, 1.1])
            face(mb, Q(t0, wide * e, HIGH + y), Q(t1, wide * e, HIGH + y), Q(t1, wide * e, HIGH + y + 0.08), Q(t0, wide * e, HIGH + y + 0.08), side(e), "plain", STEEL); // prettier-ignore
        }
      }
      // pillars: on the strip in the middle, and outside both roads
      const rows = [right * ((h + 2.6) / slope), inn ? -right * (inn / 2 / slope) : null, -right * (((inn || 0) + h + 2.6) / slope)]; // prettier-ignore
      const turn = Math.atan2(dx, dz);
      for (const t of rows)
        if (t !== null)
          for (const u of wide > 7 ? [-wide * 0.6, 0, wide * 0.6] : [-wide * 0.5, wide * 0.5]) {
            const [px, pz] = P(t, u);
            const low = Math.min(0, ground(t, u)) - 0.4;
            block(mb, px, low, pz, 0.45, HIGH - 0.9 - low, 0.45, turn, "concrete", CONCRETE);
            T.solids.circle(px, pz, 0.6);
          }
      for (const e of [-1, 1]) {
        const t0 = e * reach[e];
        // the wall at the end of the bridge
        face(mb, Q(t0, -wide, Math.min(0, ground(t0, 0)) - 0.5), Q(t0, wide, Math.min(0, ground(t0, 0)) - 0.5), Q(t0, wide, HIGH), Q(t0, -wide, HIGH), [-dx * e, 0, -dz * e], "concrete", CONCRETE); // prettier-ignore
        // the bank that brings that road down again
        const steps = 6;
        const top = (k) => {
          const f = k / steps;
          return HIGH + (ground(t0 + e * RAMP, 0) + 0.05 - HIGH) * (f * f * (3 - 2 * f));
        };
        for (let k = 0; k < steps; k++) {
          const [s0, s1] = [t0 + (e * RAMP * k) / steps, t0 + (e * RAMP * (k + 1)) / steps];
          const [y0, y1] = [top(k), top(k + 1)];
          face(mb, Q(s0, -wide, y0), Q(s1, -wide, y1), Q(s1, wide, y1), Q(s0, wide, y0), UP, "plain", [0.24, 0.24, 0.25]); // prettier-ignore
          for (const f of [-1, 1]) {
            const foot = (s, y) => {
              const u = f * (wide + Math.max(0.2, (y - ground(s, f * wide)) * 1.5));
              return Q(s, u, ground(s, u) - 0.4);
            };
            const slopeN = [-dz * f * 0.55, 0.8, dx * f * 0.55];
            face(mb, foot(s0, y0), foot(s1, y1), Q(s1, wide * f, y1), Q(s0, wide * f, y0), slopeN, "grass", [0.8, 0.72, 0.42]); // prettier-ignore
            face(mb, Q(s0, wide * f, y0 + 0.5), Q(s1, wide * f, y1 + 0.5), Q(s1, wide * f, y1 + 0.75), Q(s0, wide * f, y0 + 0.75), side(f), "plain", STEEL); // prettier-ignore
          }
        }
      }
    });
    shade(m.dark, x, z, wide * 2.4, wide * 2.6, wide * 1.2);
  }
}
/** Is a place under or beside one of the bridges (nothing is planted there)? */
export const nearBridge = (M, x, z, room = 0) =>
  (M.over || []).some(([a, b, dx, dz, wide]) => {
    const [ex, ez] = [x - a, z - b];
    return Math.abs(ex * dx + ez * dz) < 115 && Math.abs(-ex * dz + ez * dx) < wide + 11 + room && hyp(ex, ez) < 130;
  });
