// The workshop of the kibbutz on a sunny morning: cream walls over a blue skirting, tools on the wall, a painted sign, the big doors open on the fields, and the car on a turntable.
// Daylight comes in, two tubes hang under the ceiling, a warm lamp over the bench, and there is whatever colour the car has under its belly (engine/shaders.js, lamps()).
import { MAT, MB, rgb } from "../engine/gl.js";
import { BRIGHT } from "../world/toybits.js";

const TAU = Math.PI * 2;
const hyp = Math.hypot;
const [WIDE, DEEP, HIGH] = [11, 9, 5.4];
const GATE = 3.7; // how high the open doors are

function buildRoom() {
  const mb = new MB();
  const lit = new MB();
  const wall = rgb(0xf6e2bb);
  const low = rgb(0x3f9fd0);
  const q = (m, a, b, c, d, col, n) => m.quad(a, b, c, d, col, null, n);
  // walls in panels, blue below, with a white line all round. open = [from, to]: there the big door is up, and one sees the fields
  const side = (ax, az, bx, bz, n, open = [9, 9]) => {
    const long = hyp(bx - ax, bz - az);
    const k = Math.round(long / 1.1);
    const P0 = (u, y) => [ax + ((bx - ax) * u) / long, y, az + ((bz - az) * u) / long];
    if (open[1] > open[0] + 1) {
      const [a, b] = open;
      q(mb, P0(a, GATE), P0(b, GATE), P0(b, HIGH), P0(a, HIGH), wall, n);
      for (let j = 0; j < 4; j++) q(mb, P0(a, GATE + j * 0.16), P0(b, GATE + j * 0.16), P0(b, GATE + 0.13 + j * 0.16), P0(a, GATE + 0.13 + j * 0.16), j % 2 ? rgb(0xffffff) : rgb(0xe8edf2), n.map((v) => v * 1.01)); // prettier-ignore
      for (const u of open) { const [x, , z] = P0(u, 0); mb.box(x, 0, z, 0.14, GATE + 0.1, 0.14, rgb(0xff8f1c)); } // prettier-ignore
    }
    for (let i = 0; i < k; i++) {
      if ((i * long) / k > open[0] - 0.4 && ((i + 1) * long) / k < open[1] + 0.4) continue;
      const P = (u, y) => [ax + ((bx - ax) * u) / k, y, az + ((bz - az) * u) / k];
      const t = 0.92 + ((i * 7) % 5) * 0.035;
      q(
        mb,
        P(i, 0),
        P(i + 1, 0),
        P(i + 1, 1.25),
        P(i, 1.25),
        low.map((v) => v * t),
        n,
      );
      q(mb, P(i, 1.25), P(i + 1, 1.25), P(i + 1, 1.36), P(i, 1.36), rgb(0xffffff), n);
      q(
        mb,
        P(i, 1.36),
        P(i + 1, 1.36),
        P(i + 1, HIGH),
        P(i, HIGH),
        wall.map((v) => v * t),
        n,
      );
      q(mb, P(i, 0), P(i + 0.03, 0), P(i + 0.03, HIGH), P(i, HIGH), rgb(0xe0c795), n);
    }
  };
  side(-WIDE, -DEEP, WIDE, -DEEP, [0, 0, 1], [8.8, 13.6]);
  side(-WIDE, DEEP, -WIDE, -DEEP, [1, 0, 0], [6.6, 13.2]);
  side(WIDE, -DEEP, WIDE, DEEP, [-1, 0, 0]);
  side(WIDE, DEEP, -WIDE, DEEP, [0, 0, -1], [6.6, 15.4]);
  q(mb, [-WIDE, HIGH, -DEEP], [WIDE, HIGH, -DEEP], [WIDE, HIGH, DEEP], [-WIDE, HIGH, DEEP], rgb(0xe9d3a4), [0, -1, 0]);
  for (let i = -3; i <= 3; i++) mb.box(0, HIGH - 0.35, i * 2.4, WIDE, 0.22, 0.09, rgb(0xb98a54));
  // the tubes under the ceiling
  for (const e of [-1, 1]) {
    mb.box(e * 3.6, HIGH - 0.75, 0, 0.3, 0.1, 3.4, rgb(0xf2f4f6));
    lit.box(e * 3.6, HIGH - 0.83, 0, 0.12, 0.08, 3.3, [3.2, 3.4, 3.7]);
  }
  // a bench with a vice, tins and a warm lamp; the board with tools over it
  mb.box(-6.4, 0.86, -DEEP + 0.65, 2.9, 0.09, 0.6, rgb(0x9a6a3c));
  for (const x of [-9, -7.4, -5.6, -3.8]) mb.box(x, 0, -DEEP + 0.65, 0.07, 0.86, 0.5, rgb(0x33383d));
  mb.box(-7.2, 0.18, -DEEP + 0.6, 0.75, 0.66, 0.5, rgb(0xb3261e));
  for (let i = 0; i < 4; i++) mb.box(-7.2, 0.24 + i * 0.155, -DEEP + 1.12, 0.62, 0.02, 0.02, rgb(0xd9dde0));
  mb.box(-6.4, 1.75, -DEEP + 0.06, 2.8, 1.5, 0.04, rgb(0xc98a4b));
  for (let i = 0; i < 9; i++) {
    const [x, y, l] = [-8.9 + i * 0.6, 2.05, 0.42 + ((i * 5) % 4) * 0.12];
    const c = [rgb(0xc9cfd4), rgb(0xc8321f), rgb(0xc9cfd4), rgb(0x2a66e0)][i % 4];
    mb.box(x, y, -DEEP + 0.12, 0.035, l, 0.025, c);
    if (i % 2) mb.cyl(x, y + l, -DEEP + 0.13, 0.1, 0.05, c, "z", 0.1, 10);
    else mb.box(x, y + l, -DEEP + 0.13, 0.15, 0.1, 0.04, c);
  }
  for (let i = 0; i < 6; i++)
    mb.cyl(-5.3 + i * 0.24, 1.05, -DEEP + 0.4 + (i % 2) * 0.2, 0.09, 0.22, BRIGHT[i], "y", 0.09, 10);
  mb.cyl(-8.6, 1.25, -DEEP + 0.45, 0.03, 0.6, rgb(0x33383d), "y", 0.03, 8);
  mb.cyl(-8.45, 1.6, -DEEP + 0.6, 0.2, 0.18, rgb(0x2f7a3a), "y", 0.07, 14);
  lit.sphere(-8.45, 1.52, -DEEP + 0.6, 0.075, 0.075, 0.075, [3.8, 3, 1.8], 10, 7);
  // towers of tyres, a jack, a trolley, oil drums
  const tyre = (x, y, z, r = 0.42) => {
    mb.cyl(x, y + 0.13, z, r, 0.25, rgb(0x17181b), "y", r, 20);
    mb.cyl(x, y + 0.262, z, r * 0.62, 0.012, rgb(0x080809), "y", r * 0.62, 16);
  };
  for (let i = 0; i < 5; i++) tyre(8.9 + (i % 2) * 0.05, i * 0.26, -4.4);
  for (let i = 0; i < 3; i++) tyre(9.1, i * 0.26, -3.2);
  for (const [x, z, c] of [
    [-9.6, -4.6, 0x1f4fbf],
    [-9.7, -3.4, 0xc8321f],
    [-8.8, -4.1, 0x2b2f35],
  ]) {
    // prettier-ignore
    mb.cyl(x, 0.55, z, 0.4, 1.1, rgb(c), "y", 0.4, 20);
    for (const y of [0.35, 0.75])
      mb.cyl(
        x,
        y,
        z,
        0.415,
        0.05,
        rgb(c).map((v) => v * 0.7),
        "y",
        0.415,
        20,
      );
  }
  mb.box(-9.4, 0.12, 1.5, 0.45, 0.8, 0.9, rgb(0xb3261e));
  for (let i = 0; i < 4; i++) mb.box(-8.93, 0.2 + i * 0.18, 1.5, 0.02, 0.14, 0.8, rgb(0xd84a3c));
  mb.box(-9.4, 0.92, 1.5, 0.5, 0.05, 0.95, rgb(0x2b2f35));
  // shelves on the right with boxes
  for (let k = 0; k < 3; k++) {
    mb.box(WIDE - 0.4, 0.7 + k * 0.95, 1.5, 0.38, 0.05, 2, rgb(0x59626a));
    for (let i = 0; i < 6; i++) mb.box(WIDE - 0.42, 0.75 + k * 0.95, -0.1 + i * 0.62, 0.24, 0.3 + ((i * 3 + k) % 4) * 0.09, 0.24, [rgb(0xb98a54), BRIGHT[(i + k) % 6], rgb(0xb98a54)][(i + k * 2) % 3]); // prettier-ignore
  }
  // ivy, a football, a crate of oranges: somebody lives here
  mb.sphere(7.4, 0.28, -6.9, 0.28, 0.28, 0.28, rgb(0xffffff), 12, 9);
  mb.box(5.6, 0, -8.1, 0.55, 0.42, 0.4, rgb(0xc08a4e));
  for (let i = 0; i < 9; i++) mb.sphere(5.25 + (i % 3) * 0.34, 0.5, -8.35 + Math.floor(i / 3) * 0.26, 0.16, 0.16, 0.16, rgb(0xff8f1c), 8, 6); // prettier-ignore
  return { mb, lit };
}
/** What one sees through the doors: grass, hills, a few round trees, the sky. */
function buildFields() {
  const mb = new MB();
  const N = 40;
  const P = (i, r, y) => [Math.sin((i / N) * TAU) * r, y, Math.cos((i / N) * TAU) * r];
  for (let i = 0; i < N; i++) {
    const inn = [-Math.sin(((i + 0.5) / N) * TAU), 0, -Math.cos(((i + 0.5) / N) * TAU)];
    const hill = (k, u) => 1.6 + k + Math.sin((i + u) * 0.63 + k * 3) * 0.9 + Math.sin((i + u) * 0.25) * 0.7;
    const band = (r, y0, y1, col) => mb.quad(P(i, r, y0(0)), P(i + 1, r, y0(1)), P(i + 1, r, y1(1)), P(i, r, y1(0)), col, null, inn); // prettier-ignore
    const flat = (r0, r1, col) => mb.quad(P(i, r0, -0.03), P(i + 1, r0, -0.03), P(i + 1, r1, -0.03), P(i, r1, -0.03), col, null, [0, 1, 0]); // prettier-ignore
    flat(8, 17, [0.62, 0.5, 0.3]);
    flat(17, 40, i % 3 ? [0.36, 0.55, 0.16] : [0.62, 0.56, 0.2]);
    band(
      40,
      () => -0.5,
      (u) => hill(0, u),
      [0.33, 0.5, 0.2],
    );
    band(
      44,
      () => -0.5,
      (u) => hill(2, u),
      [0.42, 0.58, 0.34],
    );
    band(
      48,
      () => -0.5,
      () => 9,
      [0.95, 1.12, 1.25],
    );
    band(
      48,
      () => 9,
      () => 24,
      [0.5, 0.85, 1.25],
    );
    if (i % 4 === 1) {
      const [x, , z] = P(i, 24 + (i % 3) * 4, 0);
      mb.cyl(x, 1, z, 0.28, 2, [0.4, 0.28, 0.16], "y", 0.22, 7);
      for (const [a, b, c, r] of [[0, 2.9, 0, 1.6], [1, 2.5, 0.4, 1.15], [-0.9, 2.6, -0.3, 1.2]]) mb.sphere(x + a, b, z + c, r, r * 0.9, r, [0.2, 0.42, 0.12], 9, 7); // prettier-ignore
    }
  }
  return mb;
}
function buildTable() {
  const mb = new MB();
  mb.cyl(0, 0.07, 0, 2.75, 0.14, rgb(0xa39c8d), "y", 2.7, 48);
  mb.cyl(0, 0.143, 0, 2.62, 0.006, rgb(0x3a6480), "y", 2.62, 48);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    mb.box(Math.sin(a) * 2.35, 0.146, Math.cos(a) * 2.35, 0.05, 0.006, 0.05, i % 2 ? rgb(0xd9a93a) : rgb(0xcfc8b8));
  }
  const ring = new MB();
  for (let i = 0; i < 60; i++) {
    const [a, b] = [(i / 60) * TAU, ((i + 1) / 60) * TAU];
    const P = (t, y) => [Math.sin(t) * 2.77, y, Math.cos(t) * 2.77];
    ring.quad(P(a, 0.05), P(b, 0.05), P(b, 0.1), P(a, 0.1), [1, 1, 1], [0, 0.07, 0]);
  }
  return { mb, ring };
}
/** A board painted by hand, with a thick white edge. */
function board(R, text) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  const plate = (x, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x, x, 1024 - 2 * x, 256 - 2 * x, 70 - x);
    g.fill();
  };
  plate(4, "#fff");
  plate(20, "#ff8f1c");
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  g.font = '700 128px Fredoka,"Arial Hebrew",Arial,sans-serif';
  g.lineJoin = "round";
  g.lineWidth = 26;
  g.strokeStyle = "#20275c";
  g.strokeText(text, 512, 140);
  g.fillStyle = "#fff";
  g.fillText(text, 512, 134);
  return R.texture(c, true);
}

export function makeWorkshop(R) {
  let kit = null;
  const build = () => {
    const room = buildRoom();
    const table = buildTable();
    const floor = new MB();
    for (let x = -WIDE; x < WIDE; x += 1.1)
      for (let z = -DEEP; z < DEEP; z += 1.0) {
        const t = (Math.round(x / 1.1) + Math.round(z)) % 2 ? 1 : 0.8;
        floor.quad(
          [x, 0, z],
          [x + 1.1, 0, z],
          [x + 1.1, 0, z + 1],
          [x, 0, z + 1],
          [0.74 * t, 0.62 * t, 0.46 * t],
          null,
          [0, 1, 0],
        );
      }
    kit = {
      room: R.upload(room.mb),
      lit: R.upload(room.lit),
      table: R.upload(table.mb),
      ring: R.upload(table.ring),
      floor: R.upload(floor),
      sign: R.quadMesh(3.1, 0.78),
      board: board(R, "המוסך של צביקה"),
      fields: R.upload(buildFields()),
    };
  };
  const LAMPS = [
    { x: -3.6, y: HIGH - 1, z: 1.4, r: 13, c: [0.75, 0.72, 0.62] },
    { x: 3.6, y: HIGH - 1, z: 1.4, r: 13, c: [0.75, 0.72, 0.62] },
    { x: 0, y: 3.4, z: 5.6, r: 11, c: [0.6, 0.57, 0.5] }, // somebody holds a lamp where we stand
    { x: -8.4, y: 1.6, z: -8, r: 6, c: [1.2, 0.7, 0.3] },
  ];
  return {
    /** Before R.begin: the light of the room. glow = [r, g, b] of the lamps under the car. */
    light(t, glow) {
      R.pits = [];
      R.day = [0.42, 0.8, 1];
      R.head = null;
      const all = [...LAMPS];
      if (glow) for (const e of [-1, 1]) all.push({ x: e * 0.7, y: 0.4, z: 0, r: 4.5, c: glow.map((v) => v * 1.9) });
      R.light(all, 0, 0);
    },
    /** The air: pale blue where one looks out. */
    air: { fog: [0.72, 0.88, 1], fogSun: [0.8, 0.92, 1], far: 95, flat: true },
    /** car(mirrored) draws what stands on the table. */
    draw(yaw, car, tone = [1, 0.68, 0.17]) {
      if (!kit) build();
      const things = (upside) => {
        R.draw(kit.room, { gloss: 0.12, both: true });
        R.draw(kit.fields, { gloss: 0, both: true });
        R.draw(kit.lit, { gloss: 0, both: true });
        R.draw(kit.table, { yaw, gloss: 0.5 });
        R.draw(kit.ring, { gloss: 0, both: true, tint: tone.map((v) => 0.35 + v * 0.7) });
        car(upside);
        R.draw(kit.sign, { x: 0.2, y: 3.75, z: -DEEP + 0.12, tex: kit.board, mat: MAT.built, gloss: 0, both: true }); // prettier-ignore
      };
      if (R.fx >= 2) {
        R.mirror(true);
        things(true);
        R.mirror(false);
      }
      R.draw(kit.floor, { gloss: 0.6, alpha: R.fx >= 2 ? 0.88 : 1 });
      things(false);
    },
  };
}
