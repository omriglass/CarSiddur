// The stairs of Hadar: a lane that goes down the mountain in flights (C.flights and C.ledge of a short cut, race/lanes.js). Pale stone, a stripe of another colour on the edge of every step,
// low walls with iron rails, pots of geranium, and the cats of the house.
import { block, face, level } from "./land.js";
import { put, stick } from "./people.js";
const UP = [0, 1, 0];
const STONE = [[0.5, 0.45, 0.37], [0.45, 0.405, 0.33], [0.55, 0.5, 0.41]]; // prettier-ignore
const JOINT = [0.3, 0.27, 0.22];
const WALL = [0.46, 0.4, 0.31];
const CAP = [0.6, 0.54, 0.44];
const IRON = [0.09, 0.17, 0.2];
const EDGE = [[0.86, 0.2, 0.16], [0.93, 0.5, 0.1], [0.95, 0.78, 0.14], [0.3, 0.62, 0.24], [0.12, 0.52, 0.68], [0.28, 0.3, 0.66], [0.6, 0.25, 0.58]]; // prettier-ignore
const RISER = 0.16;

export function buildStairs(c, C) {
  const { T, R, piece, shade, rnd } = c;
  const wide = C.half + C.verge;
  const first = C.ledge[0][0];
  const last = C.ledge.at(-1)[0];
  const on = (u) => T.on(C.s0 + u);
  const high = (u) => T.ledge(C.s0 + u);
  /** Metres along the lane, metres to the right, metres over the paving. */
  const at = (u, d, y = 0, paving = high(u)) => {
    const p = T.on(C.s0 + u, d);
    return [p.x, paving + y, p.z];
  };
  const paint = (u, y0 = 0) => {
    const p = on(u);
    return { m: piece(T.at(C.s0 + u)), p, y0 };
  };
  // the paving between the flights: slabs, two tones
  const flat = (a, b) => {
    const n = Math.max(1, Math.round((b - a) / 1.6));
    for (let i = 0; i < n; i++) {
      const [u, v] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
      const { m } = paint((u + v) / 2);
      for (let k = 0; k < 6; k++) {
        const [a0, b0] = [-wide + (k * wide) / 3, -wide + ((k + 1) * wide) / 3];
        const [d, e] = [a0 + 0.03, b0 - 0.03];
        m.solid.quad(at(u, a0, 0.03), at(v, a0, 0.03), at(v, b0, 0.03), at(u, b0, 0.03), JOINT, null, UP);
        m.solid.quad(at(u + 0.03, d, 0.06), at(v - 0.03, d, 0.06), at(v - 0.03, e, 0.06), at(u + 0.03, e, 0.06), STONE[Math.floor(rnd(i * 7 + a, k) * 3)], null, UP); // prettier-ignore
      }
    }
  };
  let from = first;
  C.flights.forEach(([a, b], f) => {
    flat(from, a);
    from = b;
    // how far it goes down in the world, not only over the ground
    const ground = (u) => R.groundAt(on(u).x, on(u).z);
    const fall = ground(a) + high(a) - ground(b) - high(b);
    const n = Math.max(4, Math.round(fall / RISER));
    for (let i = 0; i < n; i++) {
      const [u, v] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
      const { m } = paint((u + v) / 2);
      // a tread is level: at its front edge it stands a whole step over the slope
      const top = ground(a) + high(a) - (fall * i) / n - fall / n + RISER * 0.62;
      const Y = (w) => top - ground(w);
      const X = (w, d, y = 0) => at(w, d, y, Y(w));
      const tone = STONE[Math.floor(rnd(i, 40 + f) * 3)];
      m.solid.quad(X(u, -wide), X(v - 0.2, -wide), X(v - 0.2, wide), X(u, wide), tone, null, UP);
      m.solid.quad(X(v - 0.2, -wide, 0.012), X(v, -wide, 0.012), X(v, wide, 0.012), X(v - 0.2, wide, 0.012), EDGE[(i + f * 3) % 7], null, UP); // prettier-ignore
      const p = on(v);
      m.solid.quad(X(v, -wide), X(v, wide), X(v, wide, -fall / n), X(v, -wide, -fall / n), tone.map((q) => q * 0.7), null, [Math.sin(p.th), 0, Math.cos(p.th)]); // prettier-ignore
    }
  });
  flat(from, last);
  // the low walls on both sides, with a coping, and the rail on them
  const STEP = 1.5;
  const count = Math.ceil((last - first) / STEP);
  for (const e of [-1, 1])
    for (let i = 0; i < count; i++) {
      const [u, v] = [first + i * STEP, Math.min(last, first + (i + 1) * STEP)];
      const { m, p } = paint((u + v) / 2);
      const out = [Math.cos(p.th) * -e, 0, Math.sin(p.th) * e];
      const inn = out.map((q) => -q);
      const [d0, d1] = [e * wide, e * (wide + 0.35)];
      const H = 0.5;
      m.solid.quad(at(u, d0, 0), at(v, d0, 0), at(v, d0, H), at(u, d0, H), WALL, null, inn);
      m.solid.quad(at(u, d1, -0.4, 0), at(v, d1, -0.4, 0), at(v, d1, H), at(u, d1, H), WALL.map((q) => q * 0.86), null, out); // prettier-ignore
      m.solid.quad(at(u, d0, H), at(v, d0, H), at(v, d1, H), at(u, d1, H), CAP, null, UP);
      const mid = e * (wide + 0.17);
      stick(m.solid, at(u, mid, 1.2), at(v, mid, 1.2), 0.035, IRON, 5);
      stick(m.solid, at(u, mid, 0.85), at(v, mid, 0.85), 0.02, IRON, 4);
      stick(m.solid, at(u, mid, H), at(u, mid, 1.2), 0.028, IRON, 4);
    }
  // pots on the wall, a lamp at the head of each flight
  const pots = [first + 3, C.flights[0][0] - 1.2, C.flights[0][1] + 2.5, C.flights[1][0] - 1.4, C.flights[1][1] + 1.5];
  pots.forEach((u, i) => {
    for (const e of [-1, 1]) {
      if ((i + (e > 0)) % 3 === 2) continue;
      const { m, p } = paint(u);
      const [x, y, z] = at(u, e * (wide + 0.17), 0.5);
      level(m.solid, x, z, (mb) => {
        mb.cyl(x, y + 0.2, z, 0.17, 0.4, [0.66, 0.3, 0.17], "y", 0.24, 9);
        for (let k = 0; k < 9; k++) {
          const g = k * 2.4 + i;
          const r = 0.05 + (k % 3) * 0.1;
          mb.sphere(x + Math.cos(g) * r, y + 0.5 + (k % 4) * 0.07, z + Math.sin(g) * r, 0.11, 0.1, 0.11, k % 3 ? [0.2, 0.42, 0.13] : [0.92, 0.12, 0.2], 6, 4); // prettier-ignore
        }
      });
      if (i === 1 || i === 3) {
        const [X, Y, Z] = at(u, e * (wide + 0.9), 0, 0);
        level(m.solid, X, Z, (mb) => {
          mb.cyl(X, Y + 2.1, Z, 0.07, 4.2, IRON, "y", 0.05, 8);
          mb.box(X, Y + 4.35, Z, 0.34, 0.4, 0.34, [2.1, 1.8, 1.1]);
          mb.box(X, Y + 4.6, Z, 0.44, 0.1, 0.44, IRON);
        });
        if (T.def.night) c.lamps.push({ x: X, y: R.groundAt(X, Z) + 4.3, z: Z, r: 19, c: [2, 1.5, 0.8], size: 0.9 });
      }
    }
  });
  // over the head of the stairs: what they are called
  {
    const u = first + 2;
    const { m, p } = paint(u);
    const [X, , Z] = at(u, 0);
    const way = [Math.sin(p.th), 0, Math.cos(p.th)];
    const back = way.map((q) => -q);
    const Q = (d, y, t = 0) => at(u + t, d, y, 0);
    for (const e of [-1, 1]) stick(m.solid, Q(e * (wide + 0.5), -0.3), Q(e * (wide + 0.5), 5.7), 0.09, IRON, 7);
    level(m.solid, X, Z, (mb) => mb.quad(Q(wide + 0.5, 4.3, 0.05), Q(-wide - 0.5, 4.3, 0.05), Q(-wide - 0.5, 5.7, 0.05), Q(wide + 0.5, 5.7, 0.05), IRON, null, way)); // prettier-ignore
    level(m.board, X, Z, (mb) => c.boards.panel(mb, Q(-wide - 0.5, 4.3), Q(wide + 0.5, 4.3), Q(wide + 0.5, 5.7), Q(-wide - 0.5, 5.7), back, C.title, { bg: "#0f6b78", fg: "#fff3d0", weight: 900 })); // prettier-ignore
  }
  const spots = [[C.flights[0][0] - 3.4, 1, 0], [C.flights[0][1] + 5.5, -1, 1], [C.flights[1][1] - 2, 1, 2]]; // prettier-ignore
  for (const [u, e, k] of spots) {
    const { m, p } = paint(u);
    const [x, y, z] = at(u, e * (wide + 0.17), 0.5);
    level(m.solid, x, z, (mb) => cat(mb, x, y, z, p.th - (e * Math.PI) / 2, k));
  }
  for (let u = first; u < last; u += 8) shade(piece(T.at(C.s0 + u)).dark, ...[0, 2].map((k) => at(u, 0)[k]), wide + 1.4, 5, 1.6); // prettier-ignore
}

/** A cat that sits and looks at whoever comes by. */
const FUR = [[[0.86, 0.5, 0.2], [0.95, 0.9, 0.82]], [[0.12, 0.12, 0.13], [0.9, 0.9, 0.88]], [[0.55, 0.52, 0.48], [0.8, 0.78, 0.74]]]; // prettier-ignore
function cat(mb, x, y, z, yaw, k) {
  const [fur, belly] = FUR[k % 3];
  put(
    mb,
    x,
    z,
    yaw,
    (t) => {
      t.sphere(0, 0.17, -0.05, 0.13, 0.18, 0.17, fur, 9, 6);
      t.sphere(0, 0.25, 0.06, 0.09, 0.16, 0.09, belly, 8, 6);
      t.sphere(0, 0.46, 0.08, 0.1, 0.09, 0.095, fur, 9, 6);
      for (const e of [-1, 1]) {
        t.tri([e * 0.095, 0.5, 0.07], [e * 0.02, 0.53, 0.07], [e * 0.075, 0.62, 0.07], fur, null, [0, 0, 1]);
        t.tri([e * 0.095, 0.5, 0.06], [e * 0.02, 0.53, 0.06], [e * 0.075, 0.62, 0.06], fur, null, [0, 0, -1]);
        t.sphere(e * 0.04, 0.475, 0.165, 0.017, 0.02, 0.01, [0.75, 0.85, 0.2], 5, 4);
        t.sphere(e * 0.05, 0.06, 0.14, 0.035, 0.06, 0.05, belly, 6, 4);
      }
      stick(t, [0.08, 0.05, -0.15], [0.24, 0.05, 0.02], 0.028, fur);
    },
    1.25,
    y,
  );
}
