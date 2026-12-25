// The workshop of the kibbutz: concrete walls over a dark skirting, a polished floor, tools on a black board, a lit sign, the big doors open on the fields, and the car on a graphite turntable.
// The last light of the day comes in, long strips of light hang under the ceiling, a warm lamp over the bench, and there is whatever colour the car has under its belly (engine/shaders.js, lamps()).
import { MAT, MB, rgb } from "../engine/gl.js";
import { BRIGHT } from "../world/toybits.js";

const TAU = Math.PI * 2;
const hyp = Math.hypot;
const [WIDE, DEEP, HIGH] = [11, 9, 5.4];
const GATE = 3.7; // how high the open doors are

function buildRoom() {
  const mb = new MB();
  const lit = new MB();
  const wall = rgb(0xaeb0b3);
  const low = rgb(0x23272e);
  const q = (m, a, b, c, d, col, n) => m.quad(a, b, c, d, col, null, n);
  // walls in panels, dark below, with an orange line all round. open = [from, to]: there the big door is up, and one sees the fields
  const side = (ax, az, bx, bz, n, open = [9, 9]) => {
    const long = hyp(bx - ax, bz - az);
    const k = Math.round(long / 1.1);
    const P0 = (u, y) => [ax + ((bx - ax) * u) / long, y, az + ((bz - az) * u) / long];
    if (open[1] > open[0] + 1) {
      const [a, b] = open;
      q(mb, P0(a, GATE), P0(b, GATE), P0(b, HIGH), P0(a, HIGH), wall, n);
      for (let j = 0; j < 4; j++) q(mb, P0(a, GATE + j * 0.16), P0(b, GATE + j * 0.16), P0(b, GATE + 0.13 + j * 0.16), P0(a, GATE + 0.13 + j * 0.16), j % 2 ? rgb(0x3a4048) : rgb(0x30353c), n.map((v) => v * 1.01)); // prettier-ignore
      for (const u of open) { const [x, , z] = P0(u, 0); mb.box(x, 0, z, 0.14, GATE + 0.1, 0.14, rgb(0x14171b)); } // prettier-ignore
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
      q(mb, P(i, 1.25), P(i + 1, 1.25), P(i + 1, 1.33), P(i, 1.33), rgb(0xff6410), n);
      q(
        mb,
        P(i, 1.33),
        P(i + 1, 1.33),
        P(i + 1, HIGH),
        P(i, HIGH),
        wall.map((v) => v * t),
        n,
      );
      q(mb, P(i, 0), P(i + 0.03, 0), P(i + 0.03, 1.25), P(i, 1.25), rgb(0x15181c), n);
      q(mb, P(i, 1.33), P(i + 0.03, 1.33), P(i + 0.03, HIGH), P(i, HIGH), rgb(0x8f9296), n);
    }
  };
  side(-WIDE, -DEEP, WIDE, -DEEP, [0, 0, 1], [8.8, 13.6]);
  side(-WIDE, DEEP, -WIDE, -DEEP, [1, 0, 0], [6.6, 13.2]);
  side(WIDE, -DEEP, WIDE, DEEP, [-1, 0, 0]);
  side(WIDE, DEEP, -WIDE, DEEP, [0, 0, -1], [6.6, 15.4]);
  q(mb, [-WIDE, HIGH, -DEEP], [WIDE, HIGH, -DEEP], [WIDE, HIGH, DEEP], [-WIDE, HIGH, DEEP], rgb(0x3b4047), [0, -1, 0]);
  for (let i = -3; i <= 3; i++) mb.box(0, HIGH - 0.35, i * 2.4, WIDE, 0.22, 0.09, rgb(0x1b1f24));
  // strips of light under the ceiling
  for (const e of [-1, 1]) {
    mb.box(e * 3.6, HIGH - 0.75, 0, 0.16, 0.08, 6.2, rgb(0x15181c));
    lit.box(e * 3.6, HIGH - 0.81, 0, 0.1, 0.06, 6.1, [3.4, 3.5, 3.7]);
  }
  // a bench with a vice, tins and a warm lamp; the board with tools over it
  mb.box(-6.4, 0.86, -DEEP + 0.65, 2.9, 0.09, 0.6, rgb(0x9a6a3c));
  for (const x of [-9, -7.4, -5.6, -3.8]) mb.box(x, 0, -DEEP + 0.65, 0.07, 0.86, 0.5, rgb(0x33383d));
  mb.box(-7.2, 0.18, -DEEP + 0.6, 0.75, 0.66, 0.5, rgb(0xb3261e));
  for (let i = 0; i < 4; i++) mb.box(-7.2, 0.24 + i * 0.155, -DEEP + 1.12, 0.62, 0.02, 0.02, rgb(0xd9dde0));
  mb.box(-6.4, 1.75, -DEEP + 0.06, 2.8, 1.5, 0.04, rgb(0x1f2329));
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
const [ROUND, LOW, TOP] = [46, -0.5, 17.5]; // the picture outside: how far away, from what height to what height
/** What one sees through the doors, painted: the sun going down behind the hills, the water tower, trees, a few windows with light. It shines by itself (colours over 2). */
function buildDusk() {
  const mb = new MB();
  const N = 48;
  for (let i = 0; i < N; i++) {
    const P = (k, up) => {
      const a = (k / N) * TAU;
      return { p: [Math.sin(a) * ROUND, up ? TOP : LOW, Math.cos(a) * ROUND], n: [-Math.sin(a), 0, -Math.cos(a)], c: [2.1, 2.1, 2.1], u: [0.5 - (k / N) * 4, up ? 0 : 1] }; // prettier-ignore
    };
    mb.v.push(P(i, 0), P(i + 1, 0), P(i + 1, 1), P(i, 0), P(i + 1, 1), P(i, 1));
  }
  return mb;
}
function duskPicture() {
  const [W, H, M] = [1536, 384, 384 / (TOP - LOW)]; // M = pixels in a metre
  const c = document.createElement("canvas");
  [c.width, c.height] = [W, H];
  const g = c.getContext("2d");
  const [X, Y] = [(x) => W / 2 + x * M, (y) => H - (y - LOW) * M];
  const sky = g.createLinearGradient(0, Y(1.5), 0, 0);
  for (const [at, col] of [[0, "#ffd98c"], [0.16, "#ffad58"], [0.34, "#ef6f45"], [0.55, "#a2475a"], [0.78, "#4d3560"], [1, "#22264a"]]) sky.addColorStop(at, col); // prettier-ignore
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // the sun, and what it does to the air
  const glow = g.createRadialGradient(X(1.6), Y(3.1), 0, X(1.6), Y(3.1), 9 * M);
  glow.addColorStop(0, "#fff2c4");
  glow.addColorStop(0.1, "#fff0b8");
  glow.addColorStop(0.13, "#ffdc8ab8");
  glow.addColorStop(1, "#ff9a4000");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  // thin clouds, lit from below
  for (let i = 0; i < 26; i++) {
    const [x, y, w] = [((i * 373) % W) - 60, Y(5 + ((i * 7) % 11)), 90 + ((i * 53) % 170)];
    g.fillStyle = i % 3 ? "#ffb27538" : "#3b2a5230";
    g.beginPath();
    g.ellipse(x, y, w, 2 + (i % 4), 0, 0, 7);
    g.fill();
  }
  const ridge = (col, base, a, b, k) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, Y(base + a * Math.sin((x / W) * TAU * k + base) + b * Math.sin((x / W) * TAU * 3 * k)));
    g.lineTo(W, H);
    g.fill();
  }; // prettier-ignore
  ridge("#b3565a", 2.5, 0.6, 0.2, 2);
  ridge("#6b3550", 1.7, 0.45, 0.16, 3);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = "#ffdf9a";
    g.fillRect((i * 211) % W, Y(0.75 + ((i * 3) % 5) * 0.12), 2.5, 2.5);
  }
  const dark = "#1a1424";
  ridge(dark, 0.55, 0.2, 0.08, 2);
  g.fillStyle = dark;
  const round = (x, h, r) => {
    g.fillRect(X(x) - 3, Y(h), 6, h * M);
    for (const [a, b, q] of [[0, 0.3, 1], [-0.75, -0.1, 0.72], [0.8, -0.15, 0.7], [0.25, 0.85, 0.66]]) {
      g.beginPath();
      g.arc(X(x + a * r), Y(h + b * r), q * r * M, 0, 7);
      g.fill();
    }
  }; // prettier-ignore
  const cypress = (x, h) => {
    g.beginPath();
    g.moveTo(X(x), Y(h));
    g.quadraticCurveTo(X(x + 0.85), Y(h * 0.3), X(x + 0.3), Y(0));
    g.lineTo(X(x - 0.3), Y(0));
    g.quadraticCurveTo(X(x - 0.85), Y(h * 0.3), X(x), Y(h));
    g.fill();
  };
  for (const [x, h] of [
    [5.4, 4.6],
    [6.7, 5.3],
    [8, 4.2],
    [-12, 5],
    [-20, 4.4],
    [26, 5.2],
    [27.3, 4.3],
    [-31, 5],
  ])
    cypress(x, h);
  for (const [x, h, w] of [[-9.6, 2.7, 1.5], [12.5, 2.8, 1.7], [18, 2.2, 1.2], [-16, 2.4, 1.3], [-25, 3, 1.8], [33, 2.6, 1.5]]) round(x, h, w); // prettier-ignore
  // the water tower
  const t = -4;
  g.lineWidth = 3;
  g.strokeStyle = dark;
  g.beginPath();
  for (const e of [-1, 1]) {
    g.moveTo(X(t + e * 0.7), Y(0));
    g.lineTo(X(t + e * 0.5), Y(2.6));
  }
  for (const [y0, y1] of [
    [0.5, 1.5],
    [1.5, 2.5],
  ]) {
    g.moveTo(X(t - 0.62), Y(y0));
    g.lineTo(X(t + 0.58), Y(y1));
    g.moveTo(X(t + 0.62), Y(y0));
    g.lineTo(X(t - 0.58), Y(y1));
  }
  g.stroke();
  g.beginPath();
  g.moveTo(X(t - 0.95), Y(2.6));
  g.lineTo(X(t - 0.95), Y(3.6));
  g.lineTo(X(t), Y(4.05));
  g.lineTo(X(t + 0.95), Y(3.6));
  g.lineTo(X(t + 0.95), Y(2.6));
  g.fill();
  // the shader squares a colour that shines, and films it (engine/shaders.js): what comes out is to be what was painted
  const film = (v) => Math.sqrt(Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)));
  const back = new Uint8ClampedArray(256);
  for (let t = 0, o = 0; o < 256; o++) {
    while (t < 255 && film(0.82 * 0.4 * (2.1 * (t / 255)) ** 2) * 255 < o) t++;
    back[o] = t;
  }
  const D = g.getImageData(0, 0, W, H);
  for (let i = 0; i < D.data.length; i++) if (i % 4 < 3) D.data[i] = back[D.data[i]];
  g.putImageData(D, 0, 0);
  return c;
}
/** The yard in front of the doors, and the fields behind it. */
function buildYard() {
  const mb = new MB();
  const P = (i, r) => [Math.sin((i / 24) * TAU) * r, -0.03, Math.cos((i / 24) * TAU) * r];
  for (let i = 0; i < 24; i++)
    for (const [a, b, col] of [[8, 17, [0.36, 0.3, 0.28]], [17, 28, [0.27, 0.2, 0.18]], [28, ROUND, [0.17, 0.12, 0.13]]])
      mb.quad(P(i, a), P(i + 1, a), P(i + 1, b), P(i, b), col, null, [0, 1, 0]); // prettier-ignore
  return mb;
}
function buildTable() {
  const mb = new MB();
  mb.cyl(0, 0.07, 0, 2.75, 0.14, rgb(0x14171b), "y", 2.7, 48);
  mb.cyl(0, 0.143, 0, 2.62, 0.006, rgb(0x2b2a2c), "y", 2.62, 48);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    mb.box(Math.sin(a) * 2.35, 0.146, Math.cos(a) * 2.35, 0.05, 0.006, 0.05, i % 6 ? rgb(0x6a717c) : rgb(0xff6410));
  }
  const ring = new MB();
  for (let i = 0; i < 60; i++) {
    const [a, b] = [(i / 60) * TAU, ((i + 1) / 60) * TAU];
    const P = (t, y) => [Math.sin(t) * 2.77, y, Math.cos(t) * 2.77];
    ring.quad(P(a, 0.05), P(b, 0.05), P(b, 0.1), P(a, 0.1), [1, 1, 1], [0, 0.07, 0]);
  }
  return { mb, ring };
}
/** The sign: white letters on a dark plate, and three orange cuts. */
function board(R, text) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#12151b";
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = "#ff6410";
  for (const [x, w] of [[60, 60], [150, 34], [214, 16]]) {
    g.beginPath();
    g.moveTo(x + 34, 48);
    g.lineTo(x + w + 34, 48);
    g.lineTo(x + w, 208);
    g.lineTo(x, 208);
    g.fill();
  } // prettier-ignore
  g.textAlign = "right";
  g.textBaseline = "middle";
  g.direction = "rtl";
  g.fontStretch = "condensed";
  g.font = 'italic 900 150px Race,"Arial Hebrew",Arial,sans-serif';
  g.fillStyle = "#fff";
  g.fillText(text, 968, 136, 700);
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
        const t = 0.94 + ((Math.round(x * 3) * 7 + Math.round(z) * 5) % 4) * 0.02; // slabs of polished concrete
        floor.quad(
          [x, 0, z],
          [x + 1.1, 0, z],
          [x + 1.1, 0, z + 1],
          [x, 0, z + 1],
          [0.185 * t, 0.195 * t, 0.215 * t],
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
      yard: R.upload(buildYard()),
      dusk: R.upload(buildDusk()),
      sky: R.texture(duskPicture(), false, true),
    };
  };
  const LAMPS = [
    { x: -3.6, y: HIGH - 1, z: 1.4, r: 13, c: [0.75, 0.72, 0.62] },
    { x: 3.6, y: HIGH - 1, z: 1.4, r: 13, c: [0.75, 0.72, 0.62] },
    { x: 0, y: 3.4, z: 5.6, r: 11, c: [0.6, 0.57, 0.5] }, // somebody holds a lamp where we stand
    { x: -8.4, y: 1.6, z: -8, r: 6, c: [1.2, 0.7, 0.3] },
    { x: 0.6, y: 1.8, z: -8.4, r: 9, c: [1.7, 0.75, 0.25] }, // the evening comes in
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
    /** The air: warm haze where one looks out. */
    air: { fog: [0.5, 0.26, 0.22], fogSun: [0.6, 0.32, 0.22], far: 400, flat: true },
    /** car(mirrored) draws what stands on the table. */
    draw(yaw, car, tone = [1, 0.4, 0.07]) {
      if (!kit) build();
      const things = (upside) => {
        R.draw(kit.room, { gloss: 0.12, both: true });
        R.draw(kit.yard, { gloss: 0, both: true });
        R.draw(kit.dusk, { gloss: 0, both: true, mat: MAT.built, tex: kit.sky });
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
