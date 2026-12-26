// Under the ground: the trenches that lead down, and the pipes of the kibbutz with everything that runs along their walls. The lamps down there are real ones: each returns
// its place and colour, and the shaders light walls, water and cars with them (engine/shaders.js, lamps()).
import { BRIGHT } from "./toybits.js";
const UP = [0, 1, 0];
const TAU = Math.PI * 2;
const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);

/** What the pipe is made of, stretch by stretch: colour, how it is ribbed, the light in it. */
const KINDS = [
  { name: "concrete", col: [0.72, 0.7, 0.66], rib: 0.16, lamp: [1, 0.72, 0.4], cell: "concrete" },
  { name: "pvc", col: [1.05, 0.46, 0.14], rib: 0.05, lamp: [1, 0.86, 0.62], cell: "plain" },
  { name: "hall", col: [0.6, 0.62, 0.66], rib: 0.1, lamp: [0.35, 0.85, 1], cell: "brick" },
  { name: "rubber", col: [0.16, 0.2, 0.26], rib: 0.42, lamp: [0.95, 0.3, 0.75], cell: "plain" },
  { name: "tin", col: [0.6, 0.68, 0.7], rib: 0.3, lamp: [0.45, 1, 0.5], cell: "sheet" },
];

/** raw(mesh, corners, normal, cell, colour), at(point, d, y), meshAt(p) = { out, in, flat, glow }. */
export function buildPipes({ T, raw, at, meshAt, dice }) {
  const lamps = [];
  if (!T.pipe) return { lamps, pits: [], sprites: [] };
  const { a, b, dig, up } = T.pipe;
  const L = b - a;
  const h = T.def.half;
  const RADIUS = h + 3.1; // of the pipe, in kart units
  const LOW = Math.sqrt(RADIUS ** 2 - (h + 0.3) ** 2); // so far below its middle lies the road: there the pipe is just as wide as it
  const point = (s) => {
    const q = T.on(s);
    return { ...q, rx: -Math.cos(q.th), rz: Math.sin(q.th), tx: Math.sin(q.th), tz: Math.cos(q.th) };
  };
  /** The five stretches; the hall in the middle is wider than the rest. */
  const cuts = [0, 0.2, 0.42, 0.58, 0.8, 1];
  const kindAt = (s) => KINDS[Math.max(0, Math.min(4, cuts.findIndex((c, i) => i && (s - a) / L < c) - 1))];
  const wide = (s) => {
    const u = (s - a) / L;
    const f = Math.max(0, Math.min(1, Math.min(u - 0.42, 0.58 - u) / 0.025));
    return RADIUS + 6 * f * f * (3 - 2 * f);
  };
  const N = 16;
  /** Corner k of the ring at s: across, over the road; the floor of the pipe is flat where the road lies. */
  const ring = (s, k, r = wide(s)) => {
    const t = (k / N) * TAU - Math.PI / 2;
    return [Math.cos(t) * r, Math.sin(t) * r * (r > RADIUS + 0.1 ? 0.86 : 1) + LOW + (r - RADIUS) * 0.5];
  };
  const steps = Math.round(L / 3);
  for (let i = 0; i < steps; i++) {
    const [s0, s1] = [a + (L * i) / steps, a + (L * (i + 1)) / steps];
    const [p, q] = [point(s0), point(s1)];
    const kind = kindAt((s0 + s1) / 2);
    const m = meshAt(p);
    const ribbed = i % 2 ? 1 - kind.rib : 1;
    const joint = kind.name === "concrete" && i % 6 === 0 ? 0.55 : 1;
    for (let k = 0; k < N; k++) {
      const [c0, c1, d0, d1] = [ring(s0, k), ring(s0, k + 1), ring(s1, k), ring(s1, k + 1)];
      if (c0[1] < -0.4 && c1[1] < -0.4) continue;
      const t = ((k + 0.5) / N) * TAU - Math.PI / 2;
      const n = [-p.rx * Math.cos(t), -Math.sin(t), -p.rz * Math.cos(t)];
      const damp = c0[1] < 3 ? 0.72 : 1; // darker where the water stands
      const tone = ribbed * joint * damp * (0.94 + dice(i, k) * 0.1);
      raw(m.in, [at(p, c0[0], c0[1]), at(q, d0[0], d0[1]), at(q, d1[0], d1[1]), at(p, c1[0], c1[1])], n, kind.cell, kind.col.map((v) => v * tone)); // prettier-ignore
    }
    // the road down there: wet plates, a line of tape, and a gutter on both sides
    const w = Math.min(wide(s0), 14);
    raw(m.in, [at(p, -w, 0), at(p, w, 0), at(q, w, 0), at(q, -w, 0)], UP, "concrete", (i % 3 ? [0.42, 0.43, 0.45] : [0.36, 0.37, 0.4])); // prettier-ignore
    if (i % 3 !== 2) raw(m.in, [at(p, -0.2, 0.05), at(p, 0.2, 0.05), at(q, 0.2, 0.05), at(q, -0.2, 0.05)], UP, "plain", [0.95, 0.9, 0.6]); // prettier-ignore
    for (const e of [-1, 1]) {
      raw(m.in, [at(p, e * (h + 0.1), -0.1), at(q, e * (h + 0.1), -0.1), at(q, e * (h + 0.1), 0.7), at(p, e * (h + 0.1), 0.7)], [-p.rx * e, 0.2, -p.rz * e], "plain", i % 4 < 2 ? [1.1, 0.8, 0.1] : [0.12, 0.12, 0.13]); // prettier-ignore
      raw(m.in, [at(p, e * (h + 0.1), 0.7), at(q, e * (h + 0.1), 0.7), at(q, e * (h + 0.5), 0.7), at(p, e * (h + 0.5), 0.7)], UP, "plain", i % 4 < 2 ? [1.1, 0.8, 0.1] : [0.12, 0.12, 0.13]); // prettier-ignore
    }
    // what runs along the walls: a red, a blue and a yellow line, and a bundle of cables on the other side
    const line = (t, r, thick, col) => {
      const c = [0, 1, 2, 3].map((j) => {
        const z = (j / 4) * TAU;
        return (s) => {
          const R = wide(s) - r;
          const [x, y] = [Math.cos(t) * R, Math.sin(t) * R + LOW + (wide(s) - RADIUS) * 0.5];
          return [x + Math.cos(z) * thick, y + Math.sin(z) * thick];
        };
      });
      for (let j = 0; j < 4; j++) {
        const [u, v] = [c[j], c[(j + 1) % 4]];
        const z = ((j + 0.5) / 4) * TAU;
        const [A, B, C, D] = [u(s0), u(s1), v(s1), v(s0)];
        raw(m.in, [at(p, ...A), at(q, ...B), at(q, ...C), at(p, ...D)], [p.rx * Math.cos(z), Math.sin(z), p.rz * Math.cos(z)], "plain", col); // prettier-ignore
      }
    };
    line(0.15, 0.8, 0.45, [0.85, 0.12, 0.1]);
    line(0.34, 0.7, 0.36, [0.12, 0.36, 0.9]);
    line(Math.PI - 0.2, 0.8, 0.5, [0.95, 0.72, 0.1]);
    for (const [o, col] of [[0, [0.1, 0.1, 0.1]], [0.05, [0.7, 0.7, 0.72]], [0.1, [0.15, 0.6, 0.3]]]) line(Math.PI - 0.5 - o, 0.45, 0.17, col); // prettier-ignore
    // holders round the pipe
    if (i % 8 === 4)
      for (let k = 4; k < 13; k++) {
        const [c0, c1] = [ring(s0, k, wide(s0) - 0.25), ring(s0, k + 1, wide(s0) - 0.25)];
        const f = point(s0 + 0.6);
        raw(m.in, [at(p, ...c0), at(f, ...c0), at(f, ...c1), at(p, ...c1)], [0, -1, 0], "plain", [0.3, 0.32, 0.34]);
      }
  }
  // lamps: a wire cage with a bulb under the ceiling, each stretch in its own light
  const every = 34;
  for (let s = a + 6, i = 0; s < b - 4; s += every, i++) {
    const p = point(s);
    const kind = kindAt(s);
    const top = LOW + wide(s) * (kind.name === "hall" ? 0.86 : 1) + (wide(s) - RADIUS) * 0.5 - 0.9;
    const m = meshAt(p);
    const glow = kind.lamp.map((v) => 2.1 + v * 1.6);
    const side = kind.name === "hall" ? 0 : i % 2 ? 2.4 : -2.4;
    const f = [point(s - 0.8), point(s + 0.8)];
    raw(m.in, [at(f[0], side - 0.7, top), at(f[1], side - 0.7, top), at(f[1], side + 0.7, top), at(f[0], side + 0.7, top)], [0, -1, 0], "plain", glow); // prettier-ignore
    for (const e of [-1, 1]) raw(m.in, [at(f[0], side + e * 0.7, top), at(f[1], side + e * 0.7, top), at(f[1], side + e * 0.5, top + 0.6), at(f[0], side + e * 0.5, top + 0.6)], [p.rx * e, 0, p.rz * e], "plain", glow); // prettier-ignore
    const [x, y, z] = at(p, side, top - 0.6);
    lamps.push({
      x,
      y,
      z,
      r: kind.name === "hall" ? 52 : 40,
      c: kind.lamp.map((v) => v * (kind.name === "hall" ? 2.6 : 2)),
      flicker: i % 7 === 3,
    });
  }
  // the hall: big wheels to turn, a board with little lights, and numbers on the wall
  const mid = a + L * 0.5;
  for (const [ds, e, col] of [
    [-22, 1, [0.9, 0.1, 0.08]],
    [-8, 1, [0.1, 0.35, 0.9]],
    [8, 1, [0.95, 0.7, 0.05]],
    [22, 1, [0.1, 0.6, 0.25]],
  ]) {
    // prettier-ignore
    const p = point(mid + ds);
    const m = meshAt(p);
    const R = wide(mid + ds) - 1.6;
    for (let k = 0; k < 12; k++) {
      const [t0, t1] = [(k / 12) * TAU, ((k + 1) / 12) * TAU];
      const c = (t, r) => at(point(mid + ds + Math.cos(t) * r), e * R, 6 + Math.sin(t) * r);
      raw(m.in, [c(t0, 1.5), c(t1, 1.5), c(t1, 2.1), c(t0, 2.1)], [-p.rx * e, 0, -p.rz * e], "plain", col);
      if (k % 4 === 0) raw(m.in, [c(t0 - 0.12, 0), c(t0 + 0.12, 0), c(t0 + 0.1, 1.7), c(t0 - 0.1, 1.7)], [-p.rx * e, 0, -p.rz * e], "plain", col.map((v) => v * 0.8)); // prettier-ignore
    }
  }
  const lights = [];
  for (let i = 0; i < 40; i++) {
    const s = mid - 18 + (i % 10) * 4;
    const [y, col] = [4.6 + Math.floor(i / 10) * 1.5, BRIGHT[Math.floor(dice(i, 3) * 6)]];
    const [p, q] = [point(s), point(s + 0.8)];
    const R = -(wide(s) - 1.1);
    raw(meshAt(p).in, [at(p, R, y), at(q, R, y), at(q, R, y + 0.8), at(p, R, y + 0.8)], [p.rx, 0, p.rz], "plain", col.map((v) => 2.2 + v * 1.4)); // prettier-ignore
    if (i % 5 === 0) lights.push({ at: at(p, R + 0.4, y + 0.4), c: col });
  }
  const [bx, by, bz] = at(point(mid), -(wide(mid) - 3), 7);
  lamps.push({ x: bx, y: by, z: bz, r: 34, c: [1.6, 0.7, 1.9] });

  // ---------- the mouths and the trenches ----------
  const pits = [];
  const H = h + 0.55;
  for (const [from, to, mouth] of [
    [dig, a, a],
    [b, up, b],
  ]) {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const [p, q] = [point(from + ((to - from) * i) / n), point(from + ((to - from) * (i + 1)) / n)];
      const m = meshAt(p);
      const [y0, y1] = [T.high(p.s), T.high(q.s)];
      raw(m.flat, [at(p, -H, 0.02), at(p, H, 0.02), at(q, H, 0.02), at(q, -H, 0.02)], UP, "concrete", i % 2 ? [0.6, 0.6, 0.6] : [0.54, 0.54, 0.55]); // prettier-ignore
      for (const e of [-1, 1]) {
        const wall = (o, sign, top, col) =>
          raw(m.out, [at(p, e * o, -0.3), at(q, e * o, -0.3), at(q, e * o, top - y1), at(p, e * o, top - y0)], [-p.rx * e * sign, 0, -p.rz * e * sign], "concrete", col); // prettier-ignore
        wall(H, 1, 1.1, mix([0.78, 0.76, 0.72], [0.62, 0.6, 0.58], i % 2));
        wall(H + 0.7, -1, 1.1, [0.8, 0.78, 0.74]);
        raw(m.out, [at(p, e * H, 1.1 - y0), at(q, e * H, 1.1 - y1), at(q, e * (H + 0.7), 1.1 - y1), at(p, e * (H + 0.7), 1.1 - y0)], UP, "plain", i % 4 < 2 ? [1.05, 0.75, 0.08] : [0.13, 0.13, 0.14]); // prettier-ignore
      }
    }
    // small lamps on the walls all the way down, amber, on alternate sides
    for (let k = 1; k < 5; k++) {
      const q = point(from + ((to - from) * k) / 5);
      const e = k % 2 ? 1 : -1;
      const y2 = Math.min(5.5, 0.6 - T.high(q.s) + 0.4);
      const [f0, f1] = [point(q.s - 0.5), point(q.s + 0.5)];
      const [x, y, z] = at(q, e * (H - 0.5), y2);
      raw(meshAt(q).out, [at(f0, e * (H - 0.08), y2 - 0.4), at(f1, e * (H - 0.08), y2 - 0.4), at(f1, e * (H - 0.08), y2 + 0.4), at(f0, e * (H - 0.08), y2 + 0.4)], [-q.rx * e, 0, -q.rz * e], "plain", [3.6, 2.9, 2.1]); // prettier-ignore
      lamps.push({ x, y, z, r: 34, c: [1.7, 1.15, 0.55], size: 1.4 });
    }
    // the wall over the mouth, with the round hole in it
    const p = point(mouth);
    const y = T.high(mouth);
    const dir = mouth === a ? -1 : 1; // it looks out of the pipe
    const nrm = [p.tx * dir, 0, p.tz * dir];
    const m = meshAt(p);
    for (let k = 0; k < N; k++) {
      const [c0, c1] = [ring(a, k, RADIUS), ring(a, k + 1, RADIUS)];
      const out = (c) => [Math.max(-RADIUS - 2.5, Math.min(RADIUS + 2.5, c[0] * 1.6)), Math.max(-1, Math.min(1.6 - y, LOW + (c[1] - LOW) * 2.4))]; // prettier-ignore
      raw(
        m.out,
        [at(p, ...c0), at(p, ...c1), at(p, ...out(c1)), at(p, ...out(c0))],
        nrm,
        "concrete",
        [0.82, 0.8, 0.76],
      );
      raw(m.out, [at(p, ...c0), at(p, ...c1), at(p, ...ring(a, k + 1, RADIUS + 0.8)), at(p, ...ring(a, k, RADIUS + 0.8))].map((v) => [v[0] + nrm[0] * 0.08, v[1], v[2] + nrm[2] * 0.08]), nrm, "plain", k % 2 ? [1.05, 0.75, 0.08] : [0.13, 0.13, 0.14]); // prettier-ignore
    }
    // seen from inside: the pipe is wider than the trench, so there is a wall round the opening here too
    for (let k = 0; k < N; k++) {
      const [c0, c1] = [ring(a, k, RADIUS), ring(a, k + 1, RADIUS)];
      const inner = (c) => [Math.max(-H, Math.min(H, c[0])), Math.max(-0.1, Math.min(1.1 - y, c[1]))];
      raw(m.in, [at(p, ...c0), at(p, ...c1), at(p, ...inner(c1)), at(p, ...inner(c0))].map((v) => [v[0] - nrm[0] * 0.05, v[1], v[2] - nrm[2] * 0.05]), nrm.map((v) => -v), "concrete", [0.6, 0.58, 0.55]); // prettier-ignore
    }
    // the hole in the ground, in four straight pieces that follow the bend of the trench
    const [f0, f1] = mouth === a ? [dig, a] : [b, up];
    for (let k = 0; k < 4; k++) {
      const [u, w] = [point(f0 + ((f1 - f0) * k) / 4), point(f0 + ((f1 - f0) * (k + 1)) / 4)];
      const l = Math.hypot(w.x - u.x, w.z - u.z);
      const more = (k === 0 && f0 === dig) || (k === 3 && f1 === up) ? -0.3 : 0.4;
      pits.push([(u.x + w.x) / 2, (u.z + w.z) / 2, (w.x - u.x) / l, (w.z - u.z) / l, l / 2 + more, H + 0.5]);
    }
  }
  return { lamps, pits, sprites: lights };
}
