// The workshop: a dark room with a shining floor, tools on the wall, a neon sign, and the car on a turntable. The light is real (engine/shaders.js, lamps()): two tubes under
// the ceiling, a warm lamp over the bench, and whatever colour the car has under its belly.
import { MAT, MB, rgb } from "../engine/gl.js";
import { BRIGHT } from "../world/toybits.js";

const TAU = Math.PI * 2;
const hyp = Math.hypot;
const [WIDE, DEEP, HIGH] = [11, 9, 5.4];

function buildRoom() {
  const mb = new MB();
  const lit = new MB();
  const wall = rgb(0x3a4048);
  const low = rgb(0x23282e);
  const q = (m, a, b, c, d, col, n) => m.quad(a, b, c, d, col, null, n);
  // three walls in panels, darker below, with a red line all round
  const side = (ax, az, bx, bz, n) => {
    const k = Math.round(hyp(bx - ax, bz - az) / 1.1);
    for (let i = 0; i < k; i++) {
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
      q(mb, P(i, 1.25), P(i + 1, 1.25), P(i + 1, 1.36), P(i, 1.36), rgb(0xc8321f), n);
      q(
        mb,
        P(i, 1.36),
        P(i + 1, 1.36),
        P(i + 1, HIGH),
        P(i, HIGH),
        wall.map((v) => v * t),
        n,
      );
      q(mb, P(i, 0), P(i + 0.03, 0), P(i + 0.03, HIGH), P(i, HIGH), rgb(0x14171a), n);
    }
  };
  side(-WIDE, -DEEP, WIDE, -DEEP, [0, 0, 1]);
  side(-WIDE, DEEP, -WIDE, -DEEP, [1, 0, 0]);
  side(WIDE, -DEEP, WIDE, DEEP, [-1, 0, 0]);
  side(WIDE, DEEP, -WIDE, DEEP, [0, 0, -1]);
  q(mb, [-WIDE, HIGH, -DEEP], [WIDE, HIGH, -DEEP], [WIDE, HIGH, DEEP], [-WIDE, HIGH, DEEP], rgb(0x15181b), [0, -1, 0]);
  for (let i = -3; i <= 3; i++) mb.box(0, HIGH - 0.35, i * 2.4, WIDE, 0.22, 0.09, rgb(0x2a2f35));
  // the tubes under the ceiling
  for (const e of [-1, 1]) {
    mb.box(e * 3.6, HIGH - 0.75, 0, 0.3, 0.1, 3.4, rgb(0x4b5157));
    lit.box(e * 3.6, HIGH - 0.83, 0, 0.12, 0.08, 3.3, [3.2, 3.4, 3.7]);
  }
  // the roller door, behind on the right
  for (let i = 0; i < 16; i++)
    mb.box(6.6, 0.02 + i * 0.235, -DEEP + 0.06, 2.4, 0.21, 0.05, i % 2 ? rgb(0x59626a) : rgb(0x4d555d));
  for (const e of [-1, 1]) for (let i = 0; i < 12; i++) mb.box(6.6 + e * 2.55, i * 0.32, -DEEP + 0.08, 0.13, 0.32, 0.06, i % 2 ? rgb(0xf2b51c) : rgb(0x17181a)); // prettier-ignore
  // a bench with a vice, tins and a warm lamp; the board with tools over it
  mb.box(-6.4, 0.86, -DEEP + 0.65, 2.9, 0.09, 0.6, rgb(0x9a6a3c));
  for (const x of [-9, -7.4, -5.6, -3.8]) mb.box(x, 0, -DEEP + 0.65, 0.07, 0.86, 0.5, rgb(0x33383d));
  mb.box(-7.2, 0.18, -DEEP + 0.6, 0.75, 0.66, 0.5, rgb(0xb3261e));
  for (let i = 0; i < 4; i++) mb.box(-7.2, 0.24 + i * 0.155, -DEEP + 1.12, 0.62, 0.02, 0.02, rgb(0xd9dde0));
  mb.box(-6.4, 1.75, -DEEP + 0.06, 2.8, 1.5, 0.04, rgb(0x6b4a2c));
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
  return { mb, lit };
}
function buildTable() {
  const mb = new MB();
  mb.cyl(0, 0.07, 0, 2.75, 0.14, rgb(0x4a5158), "y", 2.7, 48);
  mb.cyl(0, 0.143, 0, 2.62, 0.006, rgb(0x30353a), "y", 2.62, 48);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    mb.box(Math.sin(a) * 2.35, 0.146, Math.cos(a) * 2.35, 0.05, 0.006, 0.05, i % 2 ? rgb(0xf2b51c) : rgb(0x1b1e21));
  }
  const ring = new MB();
  for (let i = 0; i < 60; i++) {
    const [a, b] = [(i / 60) * TAU, ((i + 1) / 60) * TAU];
    const P = (t, y) => [Math.sin(t) * 2.77, y, Math.cos(t) * 2.77];
    ring.quad(P(a, 0.05), P(b, 0.05), P(b, 0.1), P(a, 0.1), [1, 1, 1], [0, 0.07, 0]);
  }
  return { mb, ring };
}
function neon(R, text) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  g.font = 'italic 900 118px "Noto Sans Hebrew","Arial Hebrew",Arial,sans-serif';
  g.lineJoin = "round";
  for (const [w, s, b] of [
    [16, "rgba(255,60,120,.35)", 34],
    [7, "#ff5a94", 14],
    [2.5, "#fff0f5", 0],
  ]) {
    // prettier-ignore
    g.shadowColor = "#ff3c78";
    g.shadowBlur = b;
    g.lineWidth = w;
    g.strokeStyle = s;
    g.strokeText(text, 512, 128);
  }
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
          [0.24 * t, 0.26 * t, 0.29 * t],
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
      neon: neon(R, "המוסך של צביקה"),
    };
  };
  const LAMPS = [
    { x: -3.6, y: HIGH - 1, z: 1.4, r: 13, c: [2.3, 2.45, 2.65] },
    { x: 3.6, y: HIGH - 1, z: 1.4, r: 13, c: [2.3, 2.45, 2.65] },
    { x: 0, y: 3.4, z: 5.6, r: 11, c: [2.2, 2.1, 1.9] }, // somebody holds a lamp where we stand
    { x: -8.4, y: 1.6, z: -8, r: 6, c: [2.4, 1.5, 0.7] },
    { x: 0.4, y: 3.6, z: -8, r: 8, c: [1.9, 0.35, 0.75] },
  ];
  return {
    /** Before R.begin: the light of the room. glow = [r, g, b] of the lamps under the car. */
    light(t, glow) {
      R.pits = [];
      R.day = [0, 0.26, 0.85];
      R.head = null;
      const buzz = Math.sin(t * 40) + Math.sin(t * 13) > 1.86 ? 0.35 : 1; // the sign flickers now and then
      const all = LAMPS.map((o, i) => (i === 4 ? { ...o, k: buzz } : o));
      if (glow) for (const e of [-1, 1]) all.push({ x: e * 0.7, y: 0.4, z: 0, r: 4.5, c: glow.map((v) => v * 1.5) });
      R.light(all, 0, 0);
      this.buzz = buzz;
    },
    /** car(mirrored) draws what stands on the table. */
    draw(yaw, car, tone = [1, 0.68, 0.17]) {
      if (!kit) build();
      const things = (upside) => {
        R.draw(kit.room, { gloss: 0.12, both: true });
        R.draw(kit.lit, { gloss: 0, both: true });
        R.draw(kit.table, { yaw, gloss: 0.5 });
        R.draw(kit.ring, { gloss: 0, both: true, tint: tone.map((v) => 2 + v * 2) });
        car(upside);
        R.draw(kit.sign, { x: 0.2, y: 3.75, z: -DEEP + 0.12, tex: kit.neon, mat: MAT.built, tint: [3, 3, 3].map((v) => v * this.buzz), gloss: 0, both: true }); // prettier-ignore
      };
      if (R.fx >= 2) {
        R.mirror(true);
        things(true);
        R.mirror(false);
      }
      R.draw(kit.floor, { gloss: 0.6, alpha: R.fx >= 2 ? 0.86 : 1 });
      things(false);
    },
  };
}
