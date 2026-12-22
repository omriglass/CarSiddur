// The meshes of the scenes beside the road, each in its own metres: +z looks at the road, x runs along it. Made when first needed.
import { MB, rgb } from "../engine/gl.js";
import { chair, person, put, stick } from "./people.js";

const WOOD = rgb(0x8a6238);
const ROPE = rgb(0xc9b07a);
const BLUE = rgb(0x2a4f8f); // the shirt of the movement
const KHAKI = rgb(0x9a8d5f);
const WHITE = [0.92, 0.91, 0.87];
const STEEL = rgb(0x9aa2a7);
const STRAW = [0.8, 0.63, 0.31];
const HATS = [rgb(0x2f55a0), rgb(0xe9e4d4), rgb(0xb8432f), rgb(0x5d7a3a)];
const BRIGHT = [0xd8483a, 0x2f8f6a, 0xe0a62c, 0x7a4fa0, 0x2f7fb5, 0xe07a9a].map(rgb);
const pick = (L, i) => L[(((i * 7) % L.length) + L.length) % L.length];

/** Name → what builds it. "crowd" pieces are drawn with a hop of their own. */
export const BUILD = {
  // ---------- the camp: a rope and pole gate for the letters of fire, tents, a tower, a fire with a circle round it ----------
  camp(m) {
    for (const e of [-1, 1]) {
      stick(m, [e * 6.5, 0, 6], [e * 6.5, 7, 6], 0.13, WOOD, 7);
      stick(m, [e * 6.5, 0, 4.2], [e * 6.5, 4.6, 6], 0.09, WOOD);
      stick(m, [e * 6.5, 7, 6], [e * 6.5, 7.9, 6], 0.03, WOOD);
      const flag = e > 0 ? rgb(0xc8161d) : BLUE;
      m.quad(
        [e * 6.5, 7.9, 6],
        [e * 6.5 + 1.2, 7.8, 6.1],
        [e * 6.5 + 1.2, 7.2, 6.1],
        [e * 6.5, 7.2, 6],
        flag,
        null,
        [0, 0, 1],
      );
      m.quad(
        [e * 6.5, 7.9, 6],
        [e * 6.5 + 1.2, 7.8, 6.1],
        [e * 6.5 + 1.2, 7.2, 6.1],
        [e * 6.5, 7.2, 6],
        flag,
        null,
        [0, 0, -1],
      );
      for (let k = 0; k < 7; k++)
        stick(m, [e * 6.5, 0.6 + k * 0.62, 6.1], [e * 5.4, 0.6 + k * 0.62, 6.1], 0.035, WOOD, 4);
      stick(m, [e * 5.4, 0, 6.1], [e * 5.4, 4.6, 6.1], 0.05, WOOD);
    }
    for (const y of [2.5, 5.9]) stick(m, [-6.8, y, 6], [6.8, y, 6], 0.1, WOOD, 6);
    // a black cloth behind the letters of fire, laced to the poles
    for (const n of [1, -1])
      m.quad([-6, 2.6, 5.95], [6, 2.6, 5.95], [6, 5.8, 5.95], [-6, 5.8, 5.95], [0.09, 0.07, 0.07], null, [0, 0, n]);
    for (let k = 0; k < 6; k++)
      for (const e of [-1, 1]) stick(m, [e * 6, 2.8 + k * 0.55, 6], [e * 6.5, 3 + k * 0.55, 6], 0.015, ROPE, 3);
    // tents
    for (const [x, z, yaw, c] of [
      [-9, -2, 0.7, KHAKI],
      [-5.5, -7, 0.35, WHITE],
      [9, -3, -0.7, KHAKI],
      [5.5, -8, -0.3, KHAKI],
      [0, -9.5, 0, WHITE],
    ])
      put(m, x, z, yaw, (t) => {
        const [w, h, d] = [1.5, 1.75, 1.8];
        for (const e of [-1, 1]) {
          t.quad(
            [e * w, 0, -d],
            [e * w, 0, d],
            [0, h, d],
            [0, h, -d],
            c.map((v) => v * (e > 0 ? 1 : 0.88)),
            [0, 0, 0],
          );
          stick(t, [e * w, 0.05, d], [e * (w + 0.7), 0, d + 0.7], 0.015, ROPE, 3);
        }
        t.tri([-w, 0, -d], [w, 0, -d], [0, h, -d], c, [0, 0.5, 0]);
        t.tri([-w * 0.98, 0, d - 0.02], [-0.12, 0, d - 0.02], [0, h, d - 0.02], c, [0, 0.5, 0]);
        t.tri([w * 0.98, 0, d - 0.02], [0.12, 0, d - 0.02], [0, h, d - 0.02], c, [0, 0.5, 0]);
        t.tri([-w, 0, d - 0.1], [w, 0, d - 0.1], [0, h, d - 0.1], [0.05, 0.05, 0.06], null, [0, 0, 1]);
        stick(t, [0, 0, d + 0.03], [0, h + 0.15, d + 0.03], 0.035, WOOD);
      });
    // the tower: three trunks tied together, a floor of poles, a flag
    const foot = [0, 1, 2].map((k) => [8 + Math.cos(k * 2.094) * 2, Math.sin(k * 2.094) * 2 - 10.5]);
    for (const [x, z] of foot) stick(m, [x, 0, z], [8 - (x - 8) * 0.45, 9, -10.5 - (z + 10.5) * 0.45], 0.12, WOOD, 6);
    for (let k = 0; k < 9; k++) stick(m, [6.7, 5.4, -11.6 + k * 0.27], [9.3, 5.4, -11.6 + k * 0.27], 0.07, WOOD, 4);
    // logs to sit on, and the wood of the fire
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + 0.5;
      stick(
        m,
        [Math.cos(a) * 2.7 - Math.sin(a) * 0.8, 0.18, Math.sin(a) * 2.7 + Math.cos(a) * 0.8 - 1.5],
        [Math.cos(a) * 2.7 + Math.sin(a) * 0.8, 0.18, Math.sin(a) * 2.7 - Math.cos(a) * 0.8 - 1.5],
        0.17,
        WOOD,
        6,
      );
      stick(m, [Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7 - 1.5], [0, 0.9, -1.5], 0.08, rgb(0x3a2a1c), 5);
    }
    for (let k = 0; k < 11; k++) {
      const a = k * 0.571;
      person(m, {
        x: Math.cos(a) * 2.75,
        z: Math.sin(a) * 2.75 - 1.5,
        yaw: -a - Math.PI / 2,
        s: 0.88,
        y: -0.12,
        shirt: BLUE,
        legs: KHAKI,
        pose: "sit",
        skin: k,
        hair: k * 3,
        hat: k % 4 === 0 ? HATS[0] : null,
      });
    }
    person(m, { x: 8, z: -10.3, y: 5.45, yaw: 0, shirt: BLUE, legs: KHAKI, pose: "wave", hat: HATS[1] });
  },
  campKids: (m) =>
    crowd(m, 5, 4.6, 9.4, (i) => ({
      shirt: BLUE,
      legs: KHAKI,
      s: 0.88 + (i % 3) * 0.05,
      hat: i % 3 === 1 ? HATS[i % 4] : null,
    })),
  campKids2: (m) => crowd(m, 5, 5.4, 10.6, (i) => ({ shirt: i === 2 ? WHITE : BLUE, legs: KHAKI, s: 0.92 })),

  // ---------- the film on the lawn ----------
  cinema(m) {
    for (const e of [-1, 1]) {
      stick(m, [e * 5, 0, -6], [e * 5, 6.8, -6], 0.09, STEEL, 6);
      stick(m, [e * 5, 0, -8], [e * 5, 5, -6], 0.06, STEEL);
      stick(m, [e * 5, 0, -6], [e * 5, 0.05, -8], 0.06, STEEL);
      m.box(e * 5.7, 0.2, -5.6, 0.4, 1.5, 0.35, rgb(0x17181a)); // loudspeakers
    }
    stick(m, [-5, 6.7, -6], [5, 6.7, -6], 0.08, STEEL, 6);
    m.quad(
      [-4.8, 1.7, -6.06],
      [4.8, 1.7, -6.06],
      [4.8, 6.6, -6.06],
      [-4.8, 6.6, -6.06],
      [0.75, 0.75, 0.73],
      null,
      [0, 0, -1],
    );
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 7; k++) {
        const x = (k - 3) * 0.95 + (r % 2) * 0.3;
        const z = 0.4 + r * 1.5;
        chair(m, x, z, Math.PI);
        if ((k * 5 + r * 3) % 4)
          person(m, {
            x,
            z,
            yaw: Math.PI,
            shirt: pick(BRIGHT, k + r * 3),
            pose: "sit",
            skin: k + r,
            hair: k * 2 + r,
            y: 0.02,
          });
      }
    m.box(0, 0, 6.6, 0.45, 0.85, 0.35, WOOD);
    m.box(0, 0.85, 6.6, 0.2, 0.3, 0.34, rgb(0x2b2d30));
    for (const z of [6.35, 6.85]) m.cyl(0.02, 1.42, z, 0.2, 0.05, rgb(0x3a3d40), "x", 0.2, 10);
    person(m, { x: 0.8, z: 6.9, yaw: Math.PI, shirt: WHITE, pose: "stand", hat: HATS[0] });
    m.box(-4.4, 0, 3.4, 0.7, 0.9, 0.35, BRIGHT[0]); // the corn stand
    m.box(-4.4, 0.9, 3.4, 0.35, 0.5, 0.25, [0.9, 0.8, 0.4]);
  },

  // ---------- the wedding ----------
  wedding(m) {
    for (const x of [-1.4, 1.4]) for (const z of [-8.2, -5.8]) stick(m, [x, 0, z], [x, 2.7, z], 0.05, WHITE);
    m.quad([-1.6, 2.7, -8.4], [1.6, 2.7, -8.4], [1.6, 2.6, -5.6], [-1.6, 2.6, -5.6], WHITE, null, [0, 1, 0]);
    m.quad([-1.6, 2.68, -8.4], [1.6, 2.68, -8.4], [1.6, 2.58, -5.6], [-1.6, 2.58, -5.6], WHITE, null, [0, -1, 0]);
    m.quad([-1.6, 2.6, -5.6], [1.6, 2.6, -5.6], [1.6, 2.25, -5.6], [-1.6, 2.25, -5.6], WHITE, null, [0, 0, 1]);
    for (const [x, z] of LAMPS) stick(m, [x, 0, z], [x, 4.4, z], 0.06, WOOD);
    for (const e of [-1, 1]) {
      m.cyl(e * 9, 0.4, 3, 0.85, 0.75, WHITE, "y", 0.8, 14);
      m.cyl(e * 9, 0.95, 3, 0.1, 0.35, rgb(0x3e7a3a), "y", 0.05, 6);
      m.sphere(e * 9, 1.2, 3, 0.22, 0.18, 0.22, rgb(0xe07a9a), 7, 5);
      for (let k = 0; k < 4; k++)
        chair(
          m,
          e * 9 + Math.cos(k * 1.57 + 0.5) * 1.4,
          3 + Math.sin(k * 1.57 + 0.5) * 1.4,
          -k * 1.57 - 0.5 - Math.PI / 2,
        );
    }
    person(m, { x: -5, z: -5, yaw: 0.6, shirt: rgb(0x23262b), legs: rgb(0x23262b) });
    m.box(-4.5, 0.95, -4.55, 0.3, 0.34, 0.12, rgb(0x8f1f1c), 0.34, 0.12); // the accordion
  },
  /** Twelve who dance in a ring; the whole ring is turned. */
  hora(m) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 6.2832;
      const dress = k % 2;
      person(m, {
        x: Math.cos(a) * 3.3,
        z: Math.sin(a) * 3.3,
        yaw: -a - Math.PI / 2,
        y: (k % 3) * 0.09,
        shirt: dress ? pick(BRIGHT, k) : WHITE,
        legs: dress ? pick(BRIGHT, k) : rgb(0x2a2d33),
        pose: "ring",
        skin: k,
        hair: k * 5,
      });
    }
  },
  couple(m) {
    for (const [e, col] of [
      [-0.55, WHITE],
      [0.55, rgb(0x2a2d33)],
    ]) {
      chair(m, e, 0, 0, WOOD);
      person(m, {
        x: e,
        shirt: col,
        legs: col,
        pose: e < 0 ? "wave" : "sit",
        skin: e < 0 ? 0 : 1,
        y: e < 0 ? -0.35 : 0,
      });
      if (e < 0) m.cyl(e, 0.35, 0.15, 0.42, 0.7, WHITE, "y", 0.2, 10);
    }
    for (const [x, z] of [
      [-0.95, 0.5],
      [0.95, 0.5],
      [-0.95, -0.5],
      [0.95, -0.5],
    ])
      person(m, { x, z, y: -1.55, shirt: WHITE, legs: rgb(0x2a2d33), pose: "cheer", skin: 1 });
  },
  bouquet(m) {
    m.cyl(0, 0.25, 0, 0.05, 0.5, rgb(0x3e7a3a), "y", 0.16, 7);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      const r = k ? 0.24 : 0;
      m.sphere(
        Math.cos(a) * r,
        0.62 + (k ? 0 : 0.12),
        Math.sin(a) * r,
        0.15,
        0.14,
        0.15,
        [WHITE, rgb(0xe0486a), rgb(0xf0b0c4)][k % 3],
        6,
        4,
      );
    }
  },

  // ---------- straw people, and what else grows ----------
  doll(m) {
    m.cyl(0, 0.62, 0, 0.62, 1.24, STRAW, "y", 0.58, 12);
    for (const y of [0.35, 0.9]) m.cyl(0, y, 0, 0.635, 0.05, rgb(0xb8432f), "y", 0.63, 12);
    m.cyl(
      0,
      1.62,
      0,
      0.36,
      0.72,
      STRAW.map((v) => v * 1.06),
      "y",
      0.36,
      12,
    );
    m.cyl(0, 2.02, 0, 0.5, 0.1, HATS[0], "y", 0.4, 12);
    m.cyl(0, 2.2, 0, 0.36, 0.3, HATS[0], "y", 0.2, 12);
    for (const e of [-1, 1]) {
      m.sphere(e * 0.13, 1.72, 0.34, 0.07, 0.08, 0.04, [0.05, 0.04, 0.04], 6, 4);
      stick(m, [e * 0.55, 1.05, 0], [e * 1.05, 1.35, 0.1], 0.06, WOOD);
      m.box(e * 0.08, 1.47 + 0.0, 0.35, 0.09, 0.05, 0.02, rgb(0xb8241c));
    }
  },
  stems(m) {
    for (const [x, z, h] of FLOWERS) {
      stick(m, [x, 0, z], [x, h, z], 0.045, rgb(0x55752f), 4);
      for (const [e, y] of [
        [1, 0.45],
        [-1, 0.65],
      ])
        m.tri(
          [x, h * y, z],
          [x + e * 0.5, h * y + 0.12, z + 0.2],
          [x + e * 0.3, h * y - 0.12, z - 0.1],
          rgb(0x4d6b2a),
          null,
          [0, 1, 0.3],
        );
    }
  },
  /** A sunflower's face. It looks along +z, and it does look. */
  flower(m) {
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.2832;
      const p = (r, o, z) => [Math.cos(a + o) * r, Math.sin(a + o) * r, z];
      for (const n of [1, -1])
        m.quad(p(0.2, -0.2, 0), p(0.46, -0.12, 0.04), p(0.62, 0, 0), p(0.46, 0.14, 0.04), [1.35, 0.95, 0.12], null, [
          0,
          0.2,
          n,
        ]);
    }
    m.cyl(0, 0, 0.02, 0.27, 0.1, rgb(0x4a2d16), "z", 0.23, 12);
    for (const e of [-1, 1]) {
      m.sphere(e * 0.1, 0.06, 0.09, 0.075, 0.085, 0.04, [0.95, 0.95, 0.92], 7, 5);
      m.sphere(e * 0.1, 0.06, 0.13, 0.033, 0.042, 0.02, [0.03, 0.03, 0.03], 6, 4);
    }
  },

  // ---------- the water cannon ----------
  reel(m) {
    for (const e of [-1, 1]) {
      m.cyl(e * 0.75, 0.45, 0, 0.45, 0.22, rgb(0x17181a), "x", 0.45, 12);
      m.cyl(e * 0.42, 1.25, -0.2, 0.95, 0.07, rgb(0x2f7a4a), "x", 0.95, 14);
    }
    m.cyl(0, 1.25, -0.2, 0.7, 0.8, rgb(0x1d2a4a), "x", 0.7, 14);
    m.box(0, 0.4, 0.2, 0.5, 0.12, 1.1, rgb(0xb8432f));
    stick(m, [0, 0.5, 1], [0, 1.9, 1.1], 0.08, STEEL, 6);
  },

  /** A half circle of coloured light, one band beside the other. */
  rainbow(m) {
    const bands = [0xff1a10, 0xff7a08, 0xffe615, 0x20e040, 0x2060ff, 0x7a20e0].map(rgb);
    for (const [i, c] of bands.entries())
      for (let k = 0; k < 40; k++) {
        const p = (j, r, v) => {
          const a = (j / 40) * Math.PI;
          return { p: [Math.cos(a) * r, Math.sin(a) * r, 0], n: [0, 1, 0], c, u: [0.5, v] };
        };
        const r = 15 - i * 0.55;
        const Q = [p(k, r - 0.65, 0), p(k + 1, r - 0.65, 0), p(k + 1, r + 0.65, 1), p(k, r + 0.65, 1)];
        for (const n of [0, 1, 2, 0, 2, 3]) m.v.push(Q[n]);
      }
  },

  // ---------- the harvest ----------
  combine(m) {
    const red = rgb(0xa8281f);
    m.box(0, 1.2, -0.6, 1.45, 1.9, 2.4, red, 1.35, 2.2);
    m.box(0, 3.1, -1.1, 1.25, 0.6, 1.5, rgb(0xc9c4b4), 1.45, 1.7);
    m.box(0, 1.9, 2.3, 0.85, 1.6, 0.7, [0.07, 0.1, 0.12], 0.75, 0.6); // the cabin
    m.box(0, 3.5, 2.25, 0.95, 0.12, 0.85, red);
    for (const e of [-1, 1]) {
      m.cyl(e * 1.5, 0.95, 1.3, 0.95, 0.6, rgb(0x17181a), "x", 0.95, 16);
      m.cyl(e * 1.82, 0.95, 1.3, 0.5, 0.06, rgb(0xe0b21c), "x", 0.45, 12);
      m.cyl(e * 1.35, 0.55, -2.4, 0.55, 0.4, rgb(0x17181a), "x", 0.55, 14);
    }
    m.box(0, 0.35, 4, 3.3, 0.7, 0.6, red, 3.3, 0.3, -0.2);
    m.box(0, 0.7, 3.1, 0.6, 0.7, 0.6, rgb(0x4a4d50));
    stick(m, [1.3, 3.4, -0.8], [4.6, 4.3, -0.8], 0.2, red, 8);
  },
  spool(m) {
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047;
      m.box(0, Math.sin(a) * 0.62, Math.cos(a) * 0.62, 3.1, 0.05, 0.05, rgb(0xe0b21c));
    }
    m.cyl(0, 0, 0, 0.07, 6.3, STEEL, "x", 0.07, 6);
    for (const e of [-1, 0, 1])
      for (let k = 0; k < 3; k++)
        stick(
          m,
          [e * 3, Math.sin(k * 1.047) * 0.62, Math.cos(k * 1.047) * 0.62],
          [e * 3, -Math.sin(k * 1.047) * 0.62, -Math.cos(k * 1.047) * 0.62],
          0.03,
          STEEL,
          4,
        );
  },

  // ---------- the pool ----------
  pool(m) {
    const [w, d] = [6, 3.4];
    const edge = [0.86, 0.84, 0.78];
    m.box(0, 0, d + 0.5, w + 1, 0.4, 0.5, edge);
    m.box(0, 0, -d - 0.5, w + 1, 0.4, 0.5, edge);
    for (const e of [-1, 1]) m.box(e * (w + 0.5), 0, 0, 0.5, 0.4, d, edge);
    m.quad([-w, 0.3, -d], [w, 0.3, -d], [w, 0.3, d], [-w, 0.3, d], rgb(0x2fb4d0), null, [0, 1, 0]);
    for (let k = -2; k <= 2; k++) m.box(k * 2.2, 0.3, 0, 0.05, 0.02, d, [0.5, 0.88, 0.95]);
    stick(m, [-7, 0, -3], [-7, 3.2, -3], 0.1, STEEL, 6);
    stick(m, [-7.7, 0, -3], [-7.7, 3.2, -3], 0.06, STEEL);
    for (let k = 0; k < 6; k++) stick(m, [-7.7, 0.5 + k * 0.5, -3], [-7, 0.5 + k * 0.5, -3], 0.03, STEEL, 4);
    m.box(-5.9, 3.2, -3 + 0.6, 1.9, 0.08, 0.35, WHITE);
    for (const [x, c] of [
      [3, BRIGHT[0]],
      [7.8, BRIGHT[2]],
    ]) {
      stick(m, [x, 0, 6], [x, 2.6, 6], 0.04, WHITE);
      m.cyl(x, 2.55, 6, 1.5, 0.45, c, "y", 0.05, 8);
      m.box(x + 0.5, 0.25, 6.4, 0.3, 0.07, 0.95, WHITE);
      person(m, { x: x + 0.5, z: 6.1, y: -0.2, shirt: rgb(0xd9a679), legs: pick(BRIGHT, x | 0), pose: "sit" });
    }
    [
      [-2, 1],
      [1.5, -1.4],
      [3.6, 1.2],
    ].forEach(([x, z], i) =>
      person(m, { x, z, y: -0.95, yaw: i * 2, shirt: rgb(0xd9a679), pose: i ? "cheer" : "wave", skin: i }),
    );
  },
  bomb(m) {
    m.sphere(0, 0, 0, 0.32, 0.34, 0.34, rgb(0xd9a679), 8, 6);
    m.sphere(0, 0.34, 0.12, 0.14, 0.15, 0.14, rgb(0x3a2718), 7, 5);
    m.box(0, -0.25, -0.05, 0.3, 0.22, 0.28, rgb(0xd8483a));
    for (const e of [-1, 1]) stick(m, [e * 0.25, 0.1, 0], [e * 0.2, -0.2, 0.34], 0.06, rgb(0xd9a679), 5);
  },

  // ---------- three who have seen better slides ----------
  judges(m) {
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * 1.25;
      chair(m, x, 0, 0);
      person(m, {
        x,
        y: 0.02,
        shirt: [rgb(0x6f8fb0), rgb(0xd8d2c0), rgb(0x8a4a44)][k],
        legs: rgb(0x55584a),
        pose: "sit",
        hair: 3,
        skin: k,
        hat: k === 1 ? null : HATS[k],
      });
    }
    m.box(-0.62, 0, 0.75, 0.3, 0.5, 0.3, WOOD);
    m.cyl(-0.62, 0.62, 0.75, 0.07, 0.26, rgb(0xb8432f), "y", 0.06, 8); // the thermos
    stick(m, [2.1, 0, -0.5], [2.1, 2.7, -0.5], 0.035, WHITE);
    m.cyl(2.1, 2.6, -0.5, 1.5, 0.45, rgb(0x2f7fb5), "y", 0.05, 8);
  },
  card: (m) => picture(m, 0.36, 0.44),
  screen: (m) => picture(m, 4.8, 2.45),
  board(m) {
    for (const e of [-1, 1]) stick(m, [e * 1.2, 0, -0.06], [e * 1.2, 2.9, -0.06], 0.06, WOOD);
    m.quad([-1.9, 1.35, -0.03], [1.9, 1.35, -0.03], [1.9, 2.95, -0.03], [-1.9, 2.95, -0.03], WOOD, null, [0, 0, -1]);
  },
  boardText: (m) => picture(m, 1.9, 0.8),

  // ---------- animals ----------
  gazelle: (m) => gazelle(m, 0.45),
  gazelle2: (m) => gazelle(m, -0.3),
  egret(m) {
    m.sphere(0, 0, 0, 0.11, 0.1, 0.27, WHITE, 7, 5);
    stick(m, [0, 0.04, 0.2], [0, 0.26, 0.34], 0.035, WHITE, 5);
    m.sphere(0, 0.28, 0.37, 0.045, 0.045, 0.07, WHITE, 6, 4);
    stick(m, [0, 0.27, 0.42], [0, 0.24, 0.56], 0.014, rgb(0xe0a62c), 4);
    for (const e of [-1, 1]) stick(m, [e * 0.04, -0.05, -0.05], [e * 0.04, -0.4, -0.1], 0.014, [0.1, 0.1, 0.1], 3);
  },
  wings(m) {
    for (const e of [-1, 1])
      for (const n of [1, -1]) {
        m.quad([0, 0, 0.16], [e * 0.34, 0.24, 0.13], [e * 0.34, 0.24, -0.16], [0, 0, -0.14], WHITE, null, [0, n, 0]);
        m.tri([e * 0.34, 0.24, 0.13], [e * 0.72, 0.14, -0.1], [e * 0.34, 0.24, -0.16], WHITE, null, [0, n, 0]);
      }
  },
  storks: (m) => {
    for (let k = 0; k < 13; k++) {
      const a = k * 2.4;
      const r = 9 + ((k * 5) % 13);
      bird(m, Math.cos(a) * r, ((k * 7) % 9) - 4, Math.sin(a) * r, -a, 1.25, true, 0.16);
    }
  },
  cranes: (m) => {
    for (let k = 0; k < 17; k++) {
      const n = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
      bird(m, n * 2.2, 0, -Math.abs(n) * 2 - (k % 3) * 0.3, 0, 1.2, false, 0.55);
    }
  },
  starlings: (m) => {
    for (let k = 0; k < 90; k++) {
      const [a, b, r] = [k * 2.399, Math.acos(1 - (2 * (k + 0.5)) / 90), 0.45 + 0.55 * (((k * 37) % 90) / 90)];
      const p = [Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r].map((v) => v * 10);
      bird(m, ...p, k, 0.42, false, 0.5, 1);
    }
  },

  // ---------- for the items ----------
  bat(m) {
    m.cyl(0, 0.62, 0, 0.3, 0.05, rgb(0xb98a50), "z", 0.3, 14);
    m.cyl(0, 0.62, 0, 0.24, 0.056, rgb(0xd8483a), "z", 0.24, 14);
    m.box(0, 0, 0, 0.045, 0.36, 0.03, rgb(0x6a4526));
  },
  fish(m) {
    const back = rgb(0x35516b);
    const silver = rgb(0xb9c6cc);
    m.sphere(0, 0, 0, 1.5, 3.4, 1.05, back, 16, 12);
    for (const q of m.v) if (q.p[2] > 0.1) q.c = silver;
    for (let r = 0; r < 5; r++)
      for (let k = -2; k <= 2; k++)
        m.sphere(
          k * 0.42 + (r % 2) * 0.2,
          -1.7 + r * 0.5,
          0.86 - Math.abs(k) * 0.1 - Math.abs(r - 3) * 0.05,
          0.17,
          0.12,
          0.1,
          r % 2 ? rgb(0x9fb0b8) : rgb(0xd5dfe2),
          5,
          3,
        );
    for (const e of [-1, 1]) {
      m.sphere(e * 0.62, 1.75, 0.78, 0.44, 0.5, 0.28, [0.95, 0.95, 0.92], 10, 7);
      m.sphere(e * 0.56, 1.72, 1.03, 0.19, 0.24, 0.08, [0.03, 0.03, 0.03], 8, 5);
      for (const n of [1, -1]) {
        m.tri([e * 0.1, -3, 0], [e * 1.9, -4.5, 0], [e * 0.5, -4.1, 0], back, null, [0, 0, n]);
        m.tri([e * 1.35, 0.5, 0.2], [e * 2.9, -0.5, 0.7], [e * 1.3, -0.8, 0.2], back, null, [0, 0, n]);
      }
      m.box(e * 0.62, 2.28, 0.86, 0.42, 0.13, 0.1, back, 0.3, 0.05); // stern eyebrows
    }
    m.sphere(0, 0.95, 1.0, 0.5, 0.13, 0.16, rgb(0xc25a4e), 10, 5);
    m.cyl(0, 3.05, 0, 1.35, 0.2, HATS[0], "y", 1.1, 14);
    m.cyl(0, 3.55, 0, 1, 0.85, HATS[0], "y", 0.55, 14);
    for (let k = 0; k < 26; k++)
      m.box(
        Math.sin(k * 5.1) * 1.3,
        -2 + (k % 13) * 0.33,
        Math.cos(k * 5.1) * 0.95 - 0.02,
        0.05,
        0.08,
        0.05,
        [1, 1, 1],
      ); // the salt
  },
  darbuka(m) {
    m.cyl(0, 0.28, 0, 0.5, 0.56, rgb(0x2a5f9a), "y", 0.24, 14);
    m.cyl(0, 0.86, 0, 0.26, 0.6, rgb(0xc9a13a), "y", 0.72, 14);
    m.cyl(0, 1.2, 0, 0.75, 0.12, rgb(0xb8432f), "y", 0.75, 16);
    m.disc(0, 1.265, 0, 0.7, 0.7, [0.95, 0.92, 0.84], 16);
    m.disc(0, 1.27, 0, 0.25, 0.25, rgb(0xb8432f), 12);
    for (let k = 0; k < 7; k++)
      m.box(Math.cos(k * 0.9) * 0.5, 0.78, Math.sin(k * 0.9) * 0.5, 0.06, 0.12, 0.06, [0.95, 0.92, 0.84]);
  },
  hiker0: (m) => hiker(m, rgb(0xd8483a), HATS[1]),
  hiker1: (m) => hiker(m, rgb(0x3e8a5a), null),
  hiker2: (m) => hiker(m, rgb(0x6b5a9a), HATS[3]),
  rider0: (m) => person(m, { shirt: rgb(0xd8483a), hat: HATS[1], pose: "cheer" }),
  rider1: (m) => person(m, { shirt: rgb(0x3e8a5a), pose: "cheer", hair: 2 }),
  rider2: (m) => person(m, { shirt: rgb(0x6b5a9a), hat: HATS[3], pose: "cheer", skin: 2 }),
  goal(m) {
    stick(m, [0, 0, 0], [0, 2.6, 0], 0.06, STEEL, 6);
    m.cyl(0, 2.7, 0, 0.55, 0.06, rgb(0x2f7a4a), "z", 0.55, 16);
    person(m, { x: 0, y: 2.36, z: 0.05, s: 0.36, shirt: [1, 1, 1], legs: [1, 1, 1], pose: "stand" });
  },
  // painted on the road in light: the diamond of a car-pool lane, and an arrow that says where to go
  diamond: (m) => {
    const L = [
      [0, 2],
      [0.85, 0],
      [0, -2],
      [-0.85, 0],
    ];
    for (let k = 0; k < 4; k++) {
      const [a, b] = [L[k], L[(k + 1) % 4]];
      strip(m, a, b, 0.55);
    }
  },
  chevron: (m) => {
    strip(m, [-1.5, -0.9], [0, 0.7], 0.6);
    strip(m, [0, 0.7], [1.5, -0.9], 0.6);
  },
  /** One metre along +z, to be stretched: ropes and strings. */
  rod: (m) => m.box(0, -0.5, 0.5, 0.5, 1, 0.5, [1, 1, 1]),
  weeds(m) {
    for (let k = 0; k < 46; k++) {
      const a = k * 2.4;
      const [x, z] = [Math.cos(a) * (1 + (k % 5) * 0.16), Math.sin(a) * (2.1 + (k % 4) * 0.22)];
      const h = 0.4 + (k % 7) * 0.14;
      for (const n of [1, -1])
        m.tri(
          [x - 0.1, 0, z],
          [x + 0.1, 0, z],
          [x + Math.sin(k) * 0.2, h, z + 0.1],
          [0.36 + (k % 3) * 0.06, 0.42, 0.17],
          null,
          [0, 0.4, n],
        );
    }
    put(m, 0, 0, 0, (t) => t.box(0, 1.42, -0.3, 0.3, 0.07, 0.22, STRAW), 1); // somebody nests on the roof
    m.sphere(0.02, 1.62, -0.3, 0.12, 0.17, 0.13, rgb(0x7a5b3a), 7, 5);
    for (const e of [-1, 1]) m.sphere(e * 0.05 + 0.02, 1.68, -0.19, 0.045, 0.045, 0.02, rgb(0xf2c21c), 6, 4);
  },
};
export const LAMPS = [
  [-8, 6],
  [8, 6],
  [-8.5, -6],
  [8.5, -6],
  [0, -9],
];
/** Where the sunflowers stand, and how high. */
export const FLOWERS = Array.from({ length: 24 }, (_, i) => [
  ((i % 8) - 3.5) * 2.5 + Math.sin(i * 4.7) * 0.5,
  Math.floor(i / 8) * -2.6 + 8 + Math.cos(i * 3.1) * 0.5,
  1.7 + 0.5 * Math.abs(Math.sin(i * 2.3)),
]);

/** A line of light lying on the ground from a to b, drawn with MAT.glow. */
function strip(m, a, b, w) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [nx, nz] = [((b[1] - a[1]) / l) * w * 0.5, (-(b[0] - a[0]) / l) * w * 0.5];
  const v = (p, e, u) => ({ p: [p[0] + nx * e, 0, p[1] + nz * e], n: [0, 1, 0], c: [1, 1, 1], u: [0.5, u] });
  const Q = [v(a, -1, 0.1), v(a, 1, 0.9), v(b, 1, 0.9), v(b, -1, 0.1)];
  for (const k of [0, 1, 2, 0, 2, 3]) m.v.push(Q[k]);
}
function hiker(m, shirt, hat) {
  person(m, { shirt, hat, pose: "thumb", hair: 2 });
  m.box(0, 0.95, -0.24, 0.2, 0.55, 0.12, rgb(0xc98a22)); // the rucksack
}
function crowd(m, n, wide, z, look) {
  for (let i = 0; i < n; i++)
    person(m, {
      x: (i / (n - 1) - 0.5) * 2 * wide,
      z: z + Math.sin(i * 9) * 0.4,
      y: (i % 3) * 0.13,
      pose: i % 3 ? "cheer" : "wave",
      skin: i,
      hair: i * 3,
      yaw: Math.sin(i * 5) * 0.3,
      ...look(i),
    });
}
/** An upright picture, readable from +z. */
function picture(m, w, h) {
  const q = (x, y, u, v) => ({ p: [x * w, y * h, 0], n: [0, 0, 1], c: [1, 1, 1], u: [u, v] });
  m.v.push(q(-1, -1, 0, 1), q(1, -1, 1, 1), q(1, 1, 1, 0), q(-1, -1, 0, 1), q(1, 1, 1, 0), q(-1, 1, 0, 0));
}
function gazelle(m, reach) {
  const tan = rgb(0xb98550);
  const pale = [0.93, 0.9, 0.84];
  m.sphere(0, 0.82, 0, 0.17, 0.2, 0.48, tan, 9, 6);
  m.sphere(0, 0.72, 0, 0.15, 0.14, 0.42, pale, 8, 5);
  stick(m, [0, 0.92, 0.38], [0, 1.28, 0.6], 0.07, tan, 6);
  m.sphere(0, 1.34, 0.7, 0.07, 0.075, 0.16, tan, 7, 5);
  m.sphere(0, 0.88, -0.5, 0.1, 0.12, 0.06, pale, 6, 4);
  for (const e of [-1, 1]) {
    stick(m, [e * 0.04, 1.4, 0.62], [e * 0.09, 1.72, 0.5], 0.018, [0.12, 0.1, 0.08], 4);
    stick(m, [e * 0.09, 0.72, 0.34], [e * 0.09, 0.36, 0.34 + reach], 0.035, tan, 4);
    stick(m, [e * 0.09, 0.36, 0.34 + reach], [e * 0.09, 0.08, 0.34 + reach * 1.5], 0.022, tan, 4);
    stick(m, [e * 0.09, 0.72, -0.36], [e * 0.09, 0.4, -0.36 - reach], 0.04, tan, 4);
    stick(m, [e * 0.09, 0.4, -0.36 - reach], [e * 0.09, 0.08, -0.36 - reach * 1.5], 0.022, tan, 4);
  }
}
/** A bird far away: a body and two wings; the height of the wing tips is what flaps. */
function bird(m, x, y, z, yaw, s, stork, lift, seen = 2) {
  const dark = [0.05, 0.05, 0.06];
  const col = stork ? [0.85, 0.84, 0.8] : dark;
  put(
    m,
    x,
    z,
    yaw,
    (t) => {
      for (const e of [-1, 1])
        for (const n of seen > 1 ? [1, -1] : [1]) {
          t.quad([0, 0, 0.22], [e * 0.6, lift * 0.7, 0.2], [e * 0.6, lift * 0.7, -0.16], [0, 0, -0.2], col, null, [
            0,
            n,
            0,
          ]);
          t.tri([e * 0.6, lift * 0.7, 0.2], [e * 1.25, lift, -0.06], [e * 0.6, lift * 0.7, -0.16], dark, null, [
            0,
            n,
            0,
          ]);
        }
      if (seen > 1) stick(t, [0, 0, 0.75], [0, 0, -0.4], 0.05, col, 3);
    },
    s,
    y,
  );
}

export function makeStage(R) {
  const made = {};
  return (name) => {
    if (!made[name]) {
      const m = new MB();
      BUILD[name](m);
      made[name] = R.upload(m);
    }
    return made[name];
  };
}
