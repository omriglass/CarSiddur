// Pictures of the items for the buttons, the help page and the test ground: the game's own models, photographed once at the start.
import { MAT, rgb } from "../engine/gl.js";
import { CARS } from "../race/sim.js";
import { SPECIALS } from "../race/powers.js";
import { drawCarModel } from "../engine/carkit.js";
import { drawTractor } from "../world/tractor.js";
import { cowKit } from "../world/cow.js";
export function makeIcons({ R, M, models, tex, skyTex, glow, stage }, size = 176) {
  const light = (m, o) => R.draw(m, { mat: MAT.glow, add: true, both: true, ...o }),
    thing = (m, o) => R.draw(m, { mat: MAT.built, tex: tex.surf, gloss: 0.5, ...o }),
    car = (id, o) => {
      const c = CARS.find((q) => q.id === id);
      drawCarModel(R, models[id], { color: c.color, flag: null, s: 0.92, ...o });
    };
  const shade = (x, z, s) =>
    R.draw(M.shadow, { x, y: 0.01, z, s, mat: MAT.shade, tex: tex.round, alpha: 0.9, both: true });
  const cam = (d, h, y, fov, x = 0.62) => ({ pos: [d * x, h, d], target: [0, y, 0], fov }),
    bg = [0.1, 0.15, 0.27], // dusk
    royal = [0.2, 0.09, 0.38], // behind the golden ones
    road = [0.17, 0.18, 0.22];
  const S = {
    shield: [
      cam(8, 2.6, 0.8, 0.46),
      bg,
      () => {
        car("rita", { yaw: 0.2 });
        R.draw(M.ball, {
          y: 0.8,
          yaw: 0.2,
          sx: 1.6,
          sy: 1.6,
          sz: 2.8,
          tint: [0.35, 0.75, 1],
          mat: MAT.bubble,
          alpha: 1,
        });
      },
    ],
    hole: [cam(4.4, 4.4, 0, 0.62, 0), road, () => R.draw(M.hole, { gloss: 0, s: 1.15 })],
    water: [
      cam(5, 1.9, 0.9, 0.62, 0.7),
      [0.09, 0.22, 0.36],
      () => {
        R.draw(M.sprinkler, { yaw: 2.4, s: 1.5, gloss: 0.6 });
        for (let k = 0; k < 46; k++) {
          const u = (k % 23) / 23;
          const e = k < 23 ? 1 : -1;
          const y = 1.6 + 4.2 * u * (1 - u) - u * 1.5;
          R.sprite(e * u * 2.6, y, 0.3 - u, 0.07 + u * 0.13, 0.07 + u * 0.13, 0, [0.75, 0.88, 1], 0.9 - u * 0.3, false);
        }
      },
    ],
    police: [
      cam(7.6, 2.3, 0.75, 0.44),
      bg,
      () => {
        shade(0, 0, 2.6);
        drawCarModel(R, models.marisa, { color: 0xf2f4f6, flag: null, plain: true, s: 0.92, yaw: 0.25 });
        const y = models.marisa.high * 0.92;
        R.draw(M.lightbar, { y, yaw: 0.25, s: 1.05, gloss: 0.8 });
        glow(0.45, y + 0.1, -0.1, 1.5, [0.12, 0.35, 1], 1);
        glow(-0.45, y + 0.1, 0.1, 1.1, [1, 0.08, 0.05], 0.9);
      },
    ],
    herd: [
      cam(5.2, 1.9, 0.95, 0.56, 0.9),
      [0.13, 0.24, 0.12],
      () => {
        const cow = cowKit(R);
        cow({ x: 0.2, z: 0.5, th: 0.35, i: 0 }, 0.4);
        cow({ x: -1.5, z: -1.6, th: 0.7, i: 1 }, 1.2);
      },
    ],
    mud: [
      cam(3, 0.9, 0, 0.5),
      bg,
      () => {
        R.draw(M.lump, { s: 1.5, gloss: 0.9, yaw: 0.5, tint: [0.62, 0.6, 0.62] });
        for (let i = 0; i < 9; i++)
          R.draw(M.lump, {
            x: Math.cos(i * 2.4) * 1.05,
            y: Math.sin(i * 1.9) * 0.85,
            z: -0.4,
            s: 0.16 + (i % 3) * 0.09,
            gloss: 0.9,
            yaw: i,
            tint: [0.62, 0.6, 0.62],
          });
      },
    ],
    tractor: [
      cam(8, 2.7, 1.45, 0.52, 0.8),
      bg,
      () => {
        shade(0, 0, 2.6);
        drawTractor(R, M.tractor, { x: 0, z: 0, yaw: 0 });
      },
    ],
    swap: [
      cam(9, 6, 0.4, 0.56, 0),
      bg,
      () => {
        car("hushi", { x: -1.6, yaw: 0.35 });
        car("marisa", { x: 1.6, yaw: 0.35 + Math.PI });
        for (let k = 0; k < 14; k++)
          for (const e of [0, Math.PI]) {
            const a = e + 0.4 + (k / 14) * 2.3;
            glow(Math.cos(a) * 3.2, 0.9, Math.sin(a) * 3.2, 0.2 + k * 0.035, [0.4, 0.8, 1], 0.9);
          }
      },
    ],
    matkot: [
      cam(4.4, 1.1, 0.75, 0.5, 0.1),
      [0.09, 0.24, 0.36],
      () => {
        for (const e of [-1, 1])
          R.draw(stage("bat"), { x: e * 0.75, y: 0.1, yaw: -e * 0.3, roll: e * 0.35, s: 1.6, both: true, gloss: 0.3 });
        R.draw(M.ball, { y: 1.45, z: 0.4, s: 0.22, tint: [0.05, 0.05, 0.06], gloss: 0.8 });
        for (let k = 1; k < 7; k++) glow(k * 0.14, 1.45 - k * 0.09, 0.3, 0.2 - k * 0.02, [1, 0.6, 0.25], 0.6);
      },
    ],
    fish: [
      cam(13, 0.8, 0.3, 0.62, 0.22),
      [0.07, 0.2, 0.34],
      () => R.draw(stage("fish"), { yaw: 0.15, roll: 0.12, y: 0.4, both: true, gloss: 0.9 }),
    ],
    drums: [
      cam(5, 2.2, 0.75, 0.56, 0.3),
      bg,
      () => {
        for (const [x, z, s] of [
          [-0.95, -0.5, 0.9],
          [0.85, 0, 1.1],
        ]) {
          shade(x, z, 1);
          R.draw(stage("darbuka"), { x, z, s, yaw: x, roll: -x * 0.12, gloss: 0.5 });
          light(M.ring, { x, y: 1.6 * s, z, s: 1.05, tint: [1, 0.75, 0.25], alpha: 0.8 });
        }
      },
    ],
    tremp: [
      cam(4.4, 1.5, 1, 0.54, -0.25),
      [0.3, 0.13, 0.05],
      () => R.draw(stage("hiker0"), { yaw: -0.25, x: -0.2, both: true, gloss: 0 }),
    ],
    rope: [
      cam(4, 1.6, 0.2, 0.5, 0.2),
      bg,
      () => {
        for (let k = 0; k < 90; k++) {
          const a = k * 0.21;
          const r = 0.75 + (k % 30) * 0.004;
          R.draw(M.ball, {
            x: Math.cos(a) * r,
            y: -0.2 + k * 0.007,
            z: Math.sin(a) * r,
            s: 0.1,
            tint: [0.95, 0.72, 0.18],
            gloss: 0.2,
          });
        }
        R.draw(M.ball, { x: 0.95, y: 0.75, z: 0.5, s: 0.2, tint: [0.75, 0.77, 0.8], gloss: 1 });
      },
    ],
    pool: [
      cam(9, 3.6, 1.3, 0.56, 0.3),
      [0.08, 0.22, 0.16],
      () => {
        for (const x of [-1.9, 1.9])
          for (const z of [-2.6, 2.2])
            R.draw(stage("diamond"), { x, y: 0.03, z, tint: [0.3, 1, 0.45], mat: MAT.glow, add: true, both: true });
        car("shrek", { x: -1.9, yaw: 0.15 });
        car("rita", { x: 1.9, yaw: 0.15 });
        R.draw(stage("rider0"), { x: -1.6, y: 1, z: 0.2, yaw: 0.4, both: true, gloss: 0 });
        R.draw(stage("rider1"), { x: 0.1, y: 2.3, z: 0.2, yaw: 0.8, roll: -0.5, both: true, gloss: 0 });
        R.draw(stage("rider2"), { x: 1.8, y: 1, z: 0.2, yaw: 0.2, both: true, gloss: 0 });
      },
    ],
    tank: [
      cam(5, 1.6, 0.85, 0.56, 0.35),
      bg,
      () => {
        shade(0, 0, 2);
        thing(M.petrol, { yaw: 0.35, x: -0.75, s: 1.1 });
        thing(M.petrol, { yaw: 0.2, x: 0.75, s: 1.1, z: -0.2 });
      },
    ],
    swarm: [
      cam(6, 2.4, 0.6, 0.5, 0.45),
      royal,
      () => {
        [
          [0, 0.5, 1, 0.2],
          [-1.15, 0.1, -0.3, 0.5],
          [1.1, 0.35, -0.4, -0.1],
          [0.2, 0.1, -1.7, 0.3],
        ].forEach(([x, y, z, yaw]) => {
          shade(x, z, 0.7);
          car("bruno", { x, y, z, yaw, s: 0.42, roll: yaw * 0.3 });
        });
      },
    ],
    quake: [
      cam(9, 3.4, 1.4, 0.56, 0.3),
      royal,
      () => {
        for (const s of [1.8, 2.7, 3.6]) light(M.ring, { y: 0.02, s, tint: [0.45, 1, 0.3], alpha: 1.2 - s * 0.2 });
        light(M.wallRing, { sx: 3.5, sz: 3.5, sy: 1.1, tint: [0.45, 1, 0.3], alpha: 0.8 });
        car("shrek", { y: 1.5, yaw: 0.5, s: 1.15, roll: 0.1 });
      },
    ],
    slowmo: [
      cam(9, 2.9, 0.6, 0.5, 1),
      royal,
      () => {
        for (let k = 4; k > 0; k--)
          R.draw(models.hushi.far, {
            z: -k * 1.1,
            x: 0,
            s: 0.92,
            paint: models.hushi.paint,
            tint: [1, 0.72, 0.16],
            alpha: 0.5 - k * 0.1,
          });
        for (let k = 0; k < 5; k++) glow(0, 0.8, -k * 1.1 - 1, 1.5, [1, 0.75, 0.25], 0.3);
        car("hushi", { z: 1 });
      },
    ],
    pearls: [
      cam(8, 2.7, 0.55, 0.52, 0.5),
      royal,
      () => {
        car("pnina", { yaw: 0.45 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * 6.2832;
          const p = { x: Math.cos(a) * 2.1, y: 1.05 + Math.sin(a * 2) * 0.2, z: Math.sin(a) * 2.1 };
          R.draw(M.ball, { ...p, s: 0.27, tint: [1.25, 1.12, 1.12], gloss: 1 });
          glow(p.x, p.y, p.z, 0.55, [1, 0.75, 0.85], 0.35);
        }
      },
    ],
    vortex: [
      cam(8, 2.4, 0, 0.6, 0),
      [0.2, 0.1, 0.42],
      () => {
        for (let k = 0; k < 40; k++) {
          const a = k * 2.4,
            r = 2.4 + (k % 7) * 0.25;
          glow(Math.cos(a) * r, Math.sin(a) * 0.5, Math.sin(a) * r, 0.22, k % 3 ? [1, 0.5, 0.12] : [0.62, 0.3, 1], 0.7);
        }
        R.draw(M.ball, { s: 1.35, tint: [0, 0, 0], gloss: 0 });
        for (const [s, p, t] of [
          [3.2, 0.25, [1, 0.5, 0.12]],
          [2.7, 0.25, [1, 0.85, 0.6]],
          [1.75, 1.5, [1, 0.8, 0.5]],
        ])
          light(M.ring, { s, pitch: p, roll: 0.15, tint: t });
      },
    ],
    skyway: [
      { pos: [2.5, 4.6, -10], target: [0, 1, 4], fov: 0.6 },
      [0.26, 0.15, 0.55],
      () => {
        for (let k = -2; k < 14; k++) light(M.deck, { z: k * 3, y: Math.max(0, k) ** 2 * 0.02, tint: [1, 0.9, 1.25] });
        car("silvia", { y: 0.1, yaw: 0 });
        for (const e of [-1, 1]) glow(e * 0.5, 0.5, -2.2, 0.6, [1, 0.45, 0.15], 0.9);
      },
    ],
    portal: [
      cam(12.5, 1.6, 0.1, 0.52, 0.35),
      royal,
      () => {
        R.draw(M.disc, { s: 2.9, mat: MAT.built, tex: skyTex, tint: [0.16, 0.1, 0.2], gloss: 0, both: true });
        light(M.hoop, { s: 3, tint: [1, 0.4, 0.08] });
        light(M.hoop, { s: 2.8, tint: [0.7, 0.45, 0.2] });
        car(
          Object.keys(SPECIALS).find((id) => SPECIALS[id] === "portal"),
          { y: -1.9, z: 0.6, yaw: 0.5, s: 1.25 },
        );
        for (let k = 0; k < 26; k++) {
          const a = k * 0.2417;
          glow(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 0, 0.3 + (k % 3) * 0.14, [1, 0.42, 0.08], 0.7);
        }
      },
    ],
    train: [
      cam(6.4, 3.1, 0.85, 0.6, 1.1),
      royal,
      () => {
        for (let k = 0; k < 3; k++) {
          const o = { x: 0.5 - k * 0.5, z: 1.9 - k * 2.9, yaw: 0.1 + k * 0.14 };
          shade(o.x, o.z, 1.7);
          thing(M.wagons[k], { ...o, gloss: 0.4 });
        }
      },
    ],
    barrage: [
      cam(7, 1, 0, 0.5, 0.1),
      royal,
      () => {
        [
          [0, 0.5, 0],
          [-1.35, -0.4, -0.6],
          [1.35, -0.2, -0.6],
        ].forEach(([x, y, z]) => {
          R.draw(M.rocket, { x, y, z, s: 1.5, pitch: -1.45, roll: 0.5, gloss: 0.9 });
          for (let k = 0; k < 5; k++)
            glow(x, y - 1.5 - k * 0.28, z, 0.55 - k * 0.06, k < 2 ? [1, 0.9, 0.6] : [1, 0.45, 0.1], 0.9);
        });
      },
    ],
  };
  // whoever borrows a power each time: the car itself, among sparks of all colours
  S.borrowed = [
    cam(7.4, 2.4, 0.95, 0.46),
    royal,
    () => {
      car("susita", { yaw: 0.35 });
      const C = [[1, 0.4, 0.1], [0.2, 0.9, 1], [1, 0.85, 0.2], [0.8, 0.35, 1], [0.35, 1, 0.45]]; // prettier-ignore
      for (let k = 0; k < 20; k++) {
        const a = k * 0.314 + 0.1;
        glow(Math.cos(a) * 2.5, 0.95 + Math.sin(a) * 1.7, -0.6, 0.3 + (k % 3) * 0.16, C[k % 5], 0.9);
      }
    },
  ];
  const out = {},
    fx = R.fx;
  R.resize(size, size, 1 / Math.min(2, window.devicePixelRatio || 1));
  R.cold = 0;
  R.hole = null;
  R.rush = 0;
  R.fx = Math.min(fx, 2);
  for (const [k, [view, fog, draw]] of Object.entries(S)) {
    R.begin(view, { fog, far: 1e5, flat: true });
    draw();
    R.end();
    out[k] = R.canvas.toDataURL("image/jpeg", 0.9);
  }
  R.fx = fx;
  return out;
}
