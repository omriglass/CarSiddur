// The world of the toy cars: Nevo from inside and outside, twenty times as large, with an orange track through it (race/toy.js says where it runs). The houses it
// passes through are built whole, walls with their openings and the furniture of the rooms; the others only from outside.
import { MB, MAT } from "../engine/gl.js";
import { TREES } from "../engine/pictures.js";
import GIVA from "../places/giva.js";
import NEVO from "../places/nevo.js";
import { planOf, within } from "../race/place.js";
import { TOY, toyTrees } from "../race/toy.js";
import { CAMPUS_BOX, inCampusBox } from "../race/toytracks.js";
import { buildPipes } from "./pipes.js";
import { buildGiva } from "./giva.js";
import { givaSheet } from "./givasheet.js";
import { COLOR, CREAM, STEEL, W, WOOD, dice, makeKit } from "./kit.js";
import { extra, heater, heaters, roofs, roofSpan, roofTop, skinOf } from "./nevohouse.js";
import { BITS, BRIGHT, babySwing } from "./toybits.js";
import { GROUND, aroundHouses, buildAround, groundTone, skyline } from "./around.js";
import { ears } from "./land.js";
import { drawVerge } from "./verge.js";

const FLOOR_LAMP = 2.55; // metres over the ground: under the ceilings
const CELL = 420; // the world is cut into squares of so many units, and only what is near is drawn
const UP = [0, 1, 0];
const hyp = Math.hypot;
const PAINT = {
  cab_white: [0.96, 0.96, 0.94],
  wood_light: [0.86, 0.68, 0.46],
  wood_dark: [0.5, 0.35, 0.23],
  duvet_blue: [0.36, 0.5, 0.72],
  duvet_white: [0.95, 0.95, 0.93],
  duvet_grey: [0.62, 0.63, 0.66],
  duvet_green: [0.45, 0.6, 0.42],
  duvet_red: [0.75, 0.32, 0.28],
  rug_sand: [0.82, 0.7, 0.52],
  rug_red: [0.68, 0.28, 0.24],
  rug_blue: [0.32, 0.42, 0.6],
};

export function* buildToy(R, T, photos, shared) {
  const { toToy, fromToy } = T.def.frame;
  const first = T.def.id === "toy";
  const campus = T.def.scene === "campus"; // among the big buildings of the Giva instead of the houses of Nevo
  const night = !!T.def.night;
  const HOUSES = campus ? [] : NEVO.houses;
  const lamps = []; // everything that gives light: { x, y, z, r = how far, c = colour }
  const cells = new Map();
  const NAMES = ["out", "in", "leaf", "tuft", "field", "flat", "glass", "bits"];
  const cellAt = (x, z) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    if (!cells.has(k))
      cells.set(k, {
        x: (Math.floor(x / CELL) + 0.5) * CELL,
        z: (Math.floor(z / CELL) + 0.5) * CELL,
        m: Object.fromEntries(NAMES.map((n) => [n, new MB()])),
      });
    return cells.get(k).m;
  };
  const K = makeKit(toToy, TOY);
  const { emit, face, tiled, tri, frame, box, on, text, bar, arc, disc } = K;
  const write = (p, name) => (K.mb = cellAt(...toToy(p))[name]);
  const H = TOY;

  // ---------- where the track is: [distance in metres, its height there in metres] ----------
  const WAYS = [...T.pts, ...T.cuts.flatMap((C) => C.pts)];
  const track = (p, pad = 0) => {
    const [x, z] = toToy(p);
    let best = null;
    let d = 1e18;
    for (const q of WAYS) {
      const e = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (e < d) [d, best] = [e, q];
    }
    return { d: Math.sqrt(d) / H - pad, y: T.high(best.s) / H, p: best };
  };
  const HALF = T.def.half / H;

  // ---------- the ground ----------
  const lay = (pts, y, col, step = 3) => {
    const area = pts.reduce(
      (s, p, i) => s + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1],
      0,
    );
    const L = area > 0 ? pts : [...pts].reverse();
    const cut = (a, b, c) => {
      const l = [hyp(a[0] - b[0], a[1] - b[1]), hyp(b[0] - c[0], b[1] - c[1]), hyp(c[0] - a[0], c[1] - a[1])];
      const m = Math.max(...l);
      if (m > step) {
        const [p, q, r] = m === l[0] ? [a, b, c] : m === l[1] ? [b, c, a] : [c, a, b];
        const o = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        cut(p, o, r);
        cut(o, q, r);
        return;
      }
      write(a, "field");
      for (const p of [a, b, c]) {
        const [x, z] = toToy(p);
        K.mb.v.push({ p: [x, y * H, z], n: UP, c: col, u: [0, col[1] - col[0] > 0.15 ? 0.1 : 0.6] }); // the second number: how much bare soil shows
      }
    };
    const I = ears(L);
    for (let i = 0; i < I.length; i += 3) cut(L[I[i]], L[I[i + 1]], L[I[i + 2]]);
  };
  const EARTH = GROUND;
  /** How green the ground of the campus is at a place: its lawns, from the aerial picture. */
  const green = (() => {
    const { x: gx, z: gz, nx, nz, bits } = GIVA.lawns;
    const B = Uint8Array.from(atob(bits), (q) => q.charCodeAt(0));
    return (x, z) => {
      let s = 0;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const [i, j] = [Math.floor((x - gx) / 2) + a, Math.floor((z - gz) / 2) + b];
          const k = j * nx + i;
          if (i >= 0 && j >= 0 && i < nx && j < nz && B[k >> 3] & (1 << (k & 7))) s++;
        }
      return s / 25;
    };
  })();
  const lushAt = (x, z) => groundTone(x, z).map((v, k) => v + ([0.31, 0.5, 0.18][k] - v) * green(x, z));
  const [gx0, gx1, gz0, gz1] = campus ? CAMPUS_BOX : [225, 345, -40, 112];
  yield;
  for (let x = gx0; x < gx1; x += 8)
    for (let z = gz0; z < gz1; z += 8)
      lay(
        [
          [x, z],
          [x + 8, z],
          [x + 8, z + 8],
          [x, z + 8],
        ],
        -0.012,
        (campus ? lushAt(x + 4, z + 4) : EARTH).map((v) => v * (0.92 + dice(x, z) * 0.16)),
        12,
      );
  const LAWN = campus ? [] : NEVO.lawn;
  if (LAWN.length) lay(LAWN, 0.31, [0.3, 0.52, 0.18]);
  yield;
  LAWN.forEach((p, i) => {
    const q = LAWN[(i + 1) % LAWN.length];
    write(p, "out");
    const F = frame(q, p);
    tiled(
      F(0, -0.05, 0),
      F(F.l, -0.05, 0),
      F(F.l, 0.31, 0),
      F(0, 0.31, 0),
      F.n(0, 0, 1),
      "stone",
      [0.9, 0.85, 0.76],
      1.2,
      0,
    );
    const G = frame(p, q);
    tiled(
      G(0, -0.05, 0),
      G(G.l, -0.05, 0),
      G(G.l, 0.31, 0),
      G(0, 0.31, 0),
      G.n(0, 0, 1),
      "stone",
      [0.9, 0.85, 0.76],
      1.2,
      0,
    );
  });
  yield;
  for (const [, w, ...L] of campus ? [] : NEVO.walks)
    for (let i = 0; i + 3 < L.length; i += 2) {
      const F = frame([L[i], L[i + 1]], [L[i + 2], L[i + 3]]);
      write([L[i], L[i + 1]], "flat");
      const n = Math.max(1, Math.round(F.l / 1.6));
      for (let k = 0; k < n; k++)
        face(
          F((F.l * k) / n, 0.01, w / 2),
          F((F.l * (k + 1)) / n, 0.01, w / 2),
          F((F.l * (k + 1)) / n, 0.01, -w / 2),
          F((F.l * k) / n, 0.01, -w / 2),
          UP,
          "concrete",
          [0.79, 0.81, 0.83],
        );
    }
  yield;
  for (const [i, [x, z]] of (campus ? [] : NEVO.rocks).entries()) {
    yield;
    write([x, z], "out");
    for (const [r, y, s] of [
      [0.42, 0, 0.34],
      [0.3, 0.34, 0.12],
    ])
      arc([x, z], r, y, y + s, 7, "stone", [0.95, 0.92, 0.86], i, i + 6.28319, r * 0.72);
    disc([x, z], 0.22, 0.46, 7, "stone", W, 1, 0, i, i + 6.28319);
  }

  // ---------- houses ----------
  const through = new Set(T.def.through);
  function house(h) {
    const P = planOf(h);
    const o = P(0, 0);
    const V = Object.assign(
      (x, y, z) => {
        const [a, b] = P(x, z);
        return [a, y, b];
      },
      {
        n: (x, y, z) => {
          const [a, b] = P(x, z);
          return [a - o[0], y, b - o[1]];
        },
      },
    );
    const deep = through.has(h.id);
    const F0 = h.floor;
    const roomAt = (x, y) => h.floors.some(({ rect: r }) => r[0] <= x && x <= r[2] && r[1] <= y && y <= r[3]);
    const inside = (f) => {
      K.tone = 0.74; // indoors the sun reaches little
      f();
      K.tone = 1;
    };
    for (const f of h.floors) {
      const [x0, y0, x1, y1] = f.rect;
      const mid = P((x0 + x1) / 2, (y0 + y1) / 2);
      if (deep) {
        inside(() => {
          for (let x = x0; x < x1; x += 2)
            for (let y = y0; y < y1; y += 2) {
              const [X, Y] = [Math.min(x + 2, x1), Math.min(y + 2, y1)];
              write(P(x, y), "in");
              tiled(V(x, F0, Y), V(X, F0, Y), V(X, F0, y), V(x, F0, y), UP, "tile", W, 0.9);
            }
          if (!f.open) {
            write(mid, "in");
            const y = F0 + (f.h || h.high) - 0.07;
            tiled(
              V(x0, y, y0),
              V(x1, y, y0),
              V(x1, y, y1),
              V(x0, y, y1),
              [0, -0.4, 0.9],
              "plaster",
              [1.1, 1.08, 1.02],
              3,
            );
          }
        });
      }
      write(mid, "out");
      box(V, x0 + 0.02, -0.4, y0 + 0.02, x1 - x0 - 0.04, F0 + 0.38, y1 - y0 - 0.04, "concrete", [0.86, 0.84, 0.8], 3);
    }
    h.walls.forEach((w, i) => {
      const l = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const d = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
      const across = Math.abs(d[0]) > Math.abs(d[1]) ? 0 : 1;
      const holes = w.holes
        .map(([k, at, wide, sill, head, back]) => {
          const u = w.diag
            ? [at, at + wide]
            : [(at - w.a[across]) * d[across], (at + wide - w.a[across]) * d[across]].sort((m, n) => m - n);
          return { k, a: u[0], b: u[1], sill: k === "w" ? sill : 0, head, back };
        })
        .sort((m, n) => m.a - n.a);
      const side = (s, e) => {
        const g = w.t / 2 + 0.3;
        return !roomAt(w.a[0] + d[0] * s - d[1] * g * e, w.a[1] + d[1] * s + d[0] * g * e);
      };
      const high = w.h || h.high;
      const tops = high < 2;
      const A = P(...w.a);
      const B = P(...w.b);
      // one frame for each face of the wall, as one stands before it
      const faces = [
        { e: 1, F: frame(A, B, F0), at: (s) => s },
        { e: -1, F: frame(B, A, F0), at: (s) => l - s },
      ];
      const piece = (s0, s1, y0, y1) => {
        if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
        for (const { e, F, at } of faces) {
          const out = side((s0 + s1) / 2, e);
          if (!deep && !out) continue;
          const [u, v] = [at(s0), at(s1)].sort((m, n) => m - n);
          const z = w.t / 2;
          write(P(w.a[0] + d[0] * ((s0 + s1) / 2), w.a[1] + d[1] * ((s0 + s1) / 2)), out ? "out" : "in");
          const [cell, col] = out
            ? skinOf(w.out || h.color)
            : [
                "plaster",
                w.in === "plaster_accent"
                  ? [0.9, 0.7, 0.5]
                  : w.in === "paint_yellow"
                    ? [0.98, 0.8, 0.25]
                    : [0.97, 0.95, 0.9],
              ];
          const q = [
            F(u, y0, z),
            F(v, y0, z),
            F(v, y1, z),
            F(u, y1, z),
            F.n(0, 0, 1),
            cell,
            col,
            cell === "plaster" ? 3.5 : 2,
            0,
          ];
          if (out) tiled(...q);
          else inside(() => tiled(...q));
        }
      };
      let from = 0;
      for (const o of holes) {
        piece(from, o.a, 0, high);
        piece(o.a, o.b, o.head, high);
        piece(o.a, o.b, 0, o.sill);
        from = o.b;
        const mid = P(w.a[0] + d[0] * ((o.a + o.b) / 2), w.a[1] + d[1] * ((o.a + o.b) / 2));
        const q = track(mid);
        const open = deep && q.d < 0.3 && q.y < F0 + 2;
        const { F } = faces[0];
        const wide = o.b - o.a;
        write(mid, "out");
        // the thickness of the wall round the opening, white as a window frame
        const [a, b, z] = [o.a, o.b, w.t / 2 + 0.012];
        const rim = [0.95, 0.95, 0.93];
        const t = 0.045;
        box(F, a, o.sill, -z, t, o.head - o.sill, 2 * z, "plain", rim);
        box(F, b - t, o.sill, -z, t, o.head - o.sill, 2 * z, "plain", rim);
        box(F, a, o.head - t, -z, wide, t, 2 * z, "plain", rim);
        if (o.k === "w")
          box(F, a - 0.04, o.sill - 0.03, -z - 0.03, wide + 0.08, 0.05, 2 * z + 0.06, "stone", [1.05, 1.02, 0.96]);
        if (o.k === "p" || (open && o.k !== "s")) continue;
        const cell = { w: dice(i, a * 9) < 0.35 ? "half" : "win", s: "slider", d: o.back ? "back" : "door" }[o.k];
        const tint = o.k === "d" && !o.back ? [0.62, 0.45, 0.3] : W;
        // an open sliding door stands before its other half
        const [m, n] = open ? [a, a + wide * 0.22] : [a + t, b - t];
        for (const { F: G, at } of faces) {
          const [u, v] = [at(m), at(n)].sort((p, q2) => p - q2);
          face(
            G(u, o.sill, 0.02),
            G(v, o.sill, 0.02),
            G(v, o.head - t, 0.02),
            G(u, o.head - t, 0.02),
            G.n(0, 0, 1),
            cell,
            tint,
          );
        }
      }
      piece(from, l, 0, high);
      if (tops && deep) {
        write(P(...w.a), "in");
        box(faces[0].F, 0, high, -w.t / 2, l, 0.03, w.t, "planks", [0.9, 0.8, 0.7], 1);
      }
    });
    write(P((h.floors[0].rect[0] + h.floors[0].rect[2]) / 2, (h.floors[0].rect[1] + h.floors[0].rect[3]) / 2), "out");
    roofs(K, V, h, F0);
    for (const [x, y, top, two] of heaters(h)) {
      const p = P(x, y);
      const q = track(p);
      if (q.y > 2 && q.d < HALF + 0.95) continue; // the way leads over this one
      write(p, "out");
      heater(K, K.spin(p, 0, top), two);
    }
    for (const e of h.extras) {
      const r = e.rect || [e.at[0], e.at[1], e.at[0], e.at[1]];
      if (e.kind === "steps" && track(P(...e.at)).d < 1.1) continue; // the track lies there
      write(P((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), "out");
      extra(K, V, e, F0);
    }
    if (deep) for (const f of h.things) thing(V, P, f, F0);
  }

  // ---------- furniture ----------
  const paint = (m) =>
    PAINT[m] || PAINT[m?.startsWith("duvet") ? "duvet_blue" : m?.startsWith("rug") ? "rug_sand" : "cab_white"];
  function thing(V, P, [kind, x, y, fx, fy, w, d, high, z, mat], F0) {
    const G = Object.assign((u, h, v) => V(x - fy * u + fx * v, F0 + z + h, y + fx * u + fy * v), {
      n: (u, h, v) => V.n(-fy * u + fx * v, h, fx * u + fy * v),
    });
    const at = P(x, y);
    // does it stand on the way? then it has been carried out. A table stays when the way leads under it.
    const q = track(at);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [0, 0],
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ].map(([a, b]) => P(x - fy * a * (w / 2) + fx * b * (d / 2), y + fx * a * (w / 2) + fy * b * (d / 2)));
    const gap = Math.min(...corners.map((p) => track(p).d));
    const table = /table/i.test(kind) && !/coffee|night/i.test(kind);
    if (q.y < F0 + 1.6 && gap < HALF + 0.09 && !/rug/.test(kind) && !(table && q.d < 0.6) && z < 1.2) return;
    write(at, "in");
    K.tone = 0.8;
    const B = (u0, y0, v0, a, b, c, cell, col, size = 0) => box(G, u0, y0, v0, a, b, c, cell, col, size);
    const [U, D] = [w / 2, d / 2];
    const col = paint(mat);
    const PORCELAIN = [1, 1, 0.98];
    if (kind === "counter" || kind === "island") {
      if (kind === "counter" && w > 1.5) BITS.dishes(K, G, Math.round(x * 7));
      B(-U, 0, -D, w, 0.86, d - 0.03, "plain", kind === "island" ? PAINT.wood_light : col);
      B(-U, 0.86, -D, w, 0.04, d + 0.02, "stone", [0.8, 0.78, 0.74], 1);
      for (let u = -U + 0.5; u < U - 0.1; u += 0.5) B(u, 0.1, D - 0.03, 0.012, 0.7, 0.012, "plain", [0.4, 0.4, 0.4]);
    } else if (kind === "upper" || kind === "ac_in") B(-U, 0, -D, w, high, d, "plain", col);
    else if (kind === "fridge") {
      B(-U, 0, -D, w, high, d, "plain", [0.78, 0.8, 0.82]);
      B(-U, 1.18, D, w, 0.015, 0.01, "plain", [0.3, 0.3, 0.3]);
      B(U - 0.1, 0.7, D, 0.03, 0.4, 0.04, "plain", STEEL);
      for (let k = 0; k < 4; k++)
        on(G, -U + 0.1 + k * 0.12, 1.35 + dice(k, x) * 0.3, 0.09, 0.09, "plain", BRIGHT[k], D + 0.01); // magnets
    } else if (kind === "bed") {
      B(-U, 0.08, -D, w, 0.26, d, "planks", PAINT.wood_light, 1);
      B(-U, 0, -D - 0.05, w, 1, 0.07, "planks", PAINT.wood_light, 1);
      B(-U + 0.02, 0.34, -D + 0.03, w - 0.04, 0.18, d - 0.05, "cloth", [0.97, 0.97, 0.95], 0.8);
      B(-U - 0.02, 0.38, -D + 0.55, w + 0.04, 0.2, d - 0.56, "cloth", col, 0.6);
      for (const e of w > 1.2 ? [-1, 1] : [0]) B((e * w) / 4 - 0.27, 0.52, -D + 0.1, 0.54, 0.12, 0.36, "cloth", W);
    } else if (kind === "wardrobe") {
      B(-U, 0, -D, w, high, d, "planks", mat === "cab_white" ? [1.1, 1.1, 1.1] : [0.95, 0.85, 0.75], 1.2);
      for (let u = -U + 0.5; u < U - 0.1; u += 0.5) B(u, 0.05, D, 0.012, high - 0.1, 0.01, "plain", [0.35, 0.28, 0.2]);
    } else if (kind === "toilet") {
      B(-0.13, 0, -D + 0.12, 0.26, 0.38, d - 0.24, "plain", PORCELAIN);
      B(-0.19, 0.38, -D + 0.12, 0.38, 0.05, d - 0.14, "plain", PORCELAIN);
      B(-0.2, 0.38, -D, 0.4, 0.4, 0.17, "plain", PORCELAIN);
    } else if (kind === "basin") B(-U, 0.7, -D, w, 0.16, d, "plain", PORCELAIN);
    else if (kind === "shower") B(-U, 0, -D, w, 0.05, d, "plain", PORCELAIN);
    else if (kind === "washer") {
      B(-U, 0, -D, w, high, d, "plain", PORCELAIN);
      on(G, -0.18, 0.22, 0.36, 0.36, "ac", W, D + 0.01);
    } else if (kind === "tv") {
      B(-U, 0.1, -0.03, w, high, 0.04, "plain", [0.05, 0.05, 0.06]);
      on(G, -U + 0.03, 0.13, w - 0.06, high - 0.06, "glass", [0.4, 0.6, 0.95], 0.02);
      B(-0.15, 0, -0.1, 0.3, 0.1, 0.16, "plain", [0.05, 0.05, 0.06]);
    } else if (kind === "chair") {
      for (const u of [-0.19, 0.17])
        for (const v of [-0.2, 0.17]) B(u, 0, v, 0.036, v < 0 ? 0.92 : 0.44, 0.036, "plain", col);
      B(-0.21, 0.44, -0.21, 0.42, 0.035, 0.44, "plain", col);
      for (const e of [0.62, 0.8]) B(-0.19, e, -0.2, 0.38, 0.07, 0.03, "plain", col);
    } else if (kind === "rug")
      face(G(-U, 0.012, D), G(U, 0.012, D), G(U, 0.012, -D), G(-U, 0.012, -D), UP, "cloth", col);
    else if (table) {
      // the legs keep clear of the way
      const [a, b] = [Math.max(U, 0.8), Math.max(D, 0.55)];
      B(-a, 0.71, -b, 2 * a, 0.045, 2 * b, "planks", [0.95, 0.85, 0.75], 1.2);
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        let k = 1;
        const leg = (t) => G(u * (a - 0.06) * t, 0, v * (b - 0.06) * t);
        while (k < 1.6 && track([leg(k)[0], leg(k)[2]]).d < HALF + 0.1) k += 0.05;
        B(
          u * (a - 0.06) * k - 0.035,
          0,
          v * (b - 0.06) * k - 0.035,
          0.07,
          0.72,
          0.07,
          "planks",
          WOOD.map((q2) => q2 * 1.5),
        );
      }
      // what is left of breakfast
      B(-0.3, 0.755, -0.1, 0.09, 0.1, 0.09, "plain", BRIGHT[0]);
      B(0.2, 0.755, 0.1, 0.26, 0.02, 0.2, "plain", BRIGHT[2]);
    } else if (/sofa|couch|armchair|loveseat/i.test(kind)) {
      const c = /arm/i.test(kind) ? [0.8, 0.5, 0.3] : [0.52, 0.58, 0.62];
      B(-U, 0.08, -D, w, 0.34, d, "cloth", c, 0.8);
      B(-U, 0.42, -D, w, 0.4, 0.22, "cloth", c, 0.8);
      for (const e of [-U, U - 0.16]) B(e, 0.42, -D, 0.16, 0.2, d, "cloth", c, 0.8);
      B(-U + 0.25, 0.44, -D + 0.24, 0.36, 0.34, 0.12, "cloth", BRIGHT[1]);
    } else if (/plant|potted|pachira|anthurium/i.test(kind)) {
      B(-0.14, 0, -0.14, 0.28, 0.3, 0.28, "plain", [0.75, 0.42, 0.28]);
      for (let k = 0; k < 3; k++) {
        const [c, s] = [Math.cos(k * 1.05) * 0.35, Math.sin(k * 1.05) * 0.35];
        face(G(-c, 0.25, -s), G(c, 0.25, s), G(c, 1, s), G(-c, 1, -s), G.n(s, 0.5, -c), "vine");
      }
    } else if (/shelf|bookshelf/i.test(kind)) {
      B(-U, 0, -D, w, high || 1.8, 0.03, "planks", [0.8, 0.7, 0.6], 1);
      for (let e = 0; e < (high || 1.8); e += 0.36) {
        B(-U, e, -D, w, 0.03, d, "planks", [0.9, 0.78, 0.66], 1);
        for (let u = -U + 0.05, k = 0; u < U - 0.12 && e < (high || 1.8) - 0.3; k++) {
          const t = 0.03 + dice(k, e * 9) * 0.04;
          B(u, e + 0.03, -D + 0.04, t, 0.2 + dice(k, e * 7) * 0.09, 0.17, "plain", BRIGHT[Math.floor(dice(k, e) * 6)]);
          u += t + 0.004;
        }
      }
    } else B(-U, 0, -D, w, high || 0.5, d, "planks", [0.92, 0.8, 0.68], 0.8);
    K.tone = 1;
  }
  yield;
  for (const h of HOUSES) house(h);

  yield;
  // ---------- fences of the place, trees, grass ----------
  for (const [kind, high, ...L] of campus ? [] : NEVO.fences)
    for (let i = 0; i + 3 < L.length; i += 2) {
      write([L[i], L[i + 1]], "flat");
      const F = frame([L[i], L[i + 1]], [L[i + 2], L[i + 3]]);
      tiled(
        F(0, 0, 0),
        F(F.l, 0, 0),
        F(F.l, high, 0),
        F(0, high, 0),
        F.n(0, 0, 1),
        { mesh: "mesh", picket: "picket", bamboo: "bamboo" }[kind],
        W,
        kind === "mesh" ? 2.6 : 1.7,
        0,
      );
    }
  const PICTURE = {
    pine: ["pine", 1.03],
    oak: ["oak", 1.05],
    olive: ["acacia", 1.7],
    eucalyptus: ["euca", 1.03],
    cypress: ["cypress", 1.03],
    shrub: ["bush", 1.1],
    jacaranda: ["shady", 1.35],
    citrus: ["shady", 1.4],
    palm: ["palm", 1.04],
  };
  const upright = (mb, x, y, z, s, [u0, v0, u1, v1], t, foot = 0.5) => {
    const q = (sx, h, u, v) => ({ p: [x, y, z], n: UP, o: [sx * s, h * s, 0], c: [t, t, t * 0.97], u: [u, v] });
    const V = [q(-foot, 0, u0, v1), q(1 - foot, 0, u1, v1), q(1 - foot, 1, u1, v0), q(-foot, 1, u0, v0)];
    for (const k of [0, 1, 2, 0, 2, 3]) mb.v.push(V[k]);
  };
  yield;
  for (const tree of toyTrees(T)) {
    yield;
    if (!tree) continue;
    const [x, z, kind, high] = tree;
    const [name, s] = PICTURE[kind];
    const [i, j] = TREES[name];
    const [X, Z] = toToy([x, z]);
    upright(
      cellAt(X, Z).leaf,
      X,
      -1,
      Z,
      high * s * H,
      [(i + 0.004) / 4, (j + 0.004) / 4, (i + 0.996) / 4, (j + 0.994) / 4],
      0.95,
    );
  }
  const plans = Object.fromEntries(HOUSES.map((q) => [q.id, planOf(q)]));
  /** Is this place inside one of the rooms of a house, a little away from its walls? */
  const inRoom = (q, p) => {
    const [dx, dy] = [p[0] - q.at[0], p[1] - q.at[1]];
    const r = (q.rot * Math.PI) / 180;
    const [x, y] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
    return (
      q.floors.some(({ rect: f }) => x > f[0] + 0.3 && x < f[2] - 0.3 && y > f[1] + 0.3 && y < f[3] - 0.3) &&
      !q.things.some(
        (t) => !/rug|upper|ac_in|chair/.test(t[0]) && hyp(t[1] - x, t[2] - y) < Math.max(t[5], t[6]) / 2 + 0.16,
      ) &&
      !q.walls.some((w) => {
        const [ax, ay] = w.a;
        const [ex, ey] = [w.b[0] - ax, w.b[1] - ay];
        const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
        return hyp(x - ax - ex * u, y - ay - ey * u) < 0.24;
      })
    );
  };
  const inLawn = (p) => {
    let c = false;
    const L = LAWN;
    for (let i = 0, j = L.length - 1; i < L.length; j = i++)
      if (
        L[i][1] > p[1] !== L[j][1] > p[1] &&
        p[0] < ((L[j][0] - L[i][0]) * (p[1] - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]
      )
        c = !c;
    return c;
  };
  const inBuilding = (p) => campus && GIVA.buildings.some((b) => within(p, b.pts));
  /** Close to a trench. */
  const nearPit = (p) => {
    const [x, z] = toToy(p);
    return [T.pipe.dig, T.pipe.a, T.pipe.b, T.pipe.up].some((s, i, L) => {
      if (i % 2) return false;
      const [u, v] = [T.on(s), T.on(L[i + 1])];
      const l2 = (v.x - u.x) ** 2 + (v.z - u.z) ** 2;
      const k = Math.max(0, Math.min(1, ((x - u.x) * (v.x - u.x) + (z - u.z) * (v.z - u.z)) / l2));
      return hyp(u.x + (v.x - u.x) * k - x, u.z + (v.z - u.z) * k - z) < T.def.half + 3;
    });
  };
  const covered = (p) =>
    HOUSES.some((h) => {
      const [dx, dy] = [p[0] - h.at[0], p[1] - h.at[1]];
      const r = (h.rot * Math.PI) / 180;
      const [x, y] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
      return [
        ...h.floors.map((f) => f.rect),
        ...h.extras.filter((e) => /deck|lean/.test(e.kind)).map((e) => e.rect),
      ].some((q) => x > q[0] - 0.1 && x < q[2] + 0.1 && y > q[1] - 0.1 && y < q[3] + 0.1);
    });
  yield;
  // blades as high as a car: on the lawn everywhere, elsewhere in dry bunches
  for (let i = 0; i < 9000 && !first; i++) {
    yield;
    // elsewhere: in bunches beside the way
    const s = T.pts[Math.floor(dice(i, 1) * T.N)];
    const e = dice(i, 2) < 0.5 ? -1 : 1;
    if (!/[get]/.test(T.kind(s.s)) && !campus) continue;
    const d = e * (T.def.half + 1.2 + dice(i, 3) ** 1.5 * 60);
    const p = fromToy(s.x + s.rx * d, s.z + s.rz * d);
    if (dice(Math.floor(p[0] * 2), Math.floor(p[1] * 2)) < 0.35 || covered(p) || inBuilding(p)) continue;
    const q = track(p);
    if (q.d < HALF + 0.06 && q.y < 1) continue;
    if (T.pipe && nearPit(p)) continue;
    if (T.def.stand && hyp(p[0] - T.def.stand[0], p[1] - T.def.stand[1]) < 0.8) continue;
    const kind = (campus && dice(i, 8) < 0.3 + green(...p) ? 2 : 0) + (dice(i, 5) < 0.4 ? 1 : 0);
    const [X, Z] = toToy(p);
    upright(cellAt(X, Z).tuft, X, -0.2, Z, 1.6 + dice(i, 6) ** 2 * 3.6, [(kind + 0.02) / 4, 0.002, (kind + 0.98) / 4, 0.249], 0.9 + dice(i, 7) * 0.3); // prettier-ignore
  }
  yield;
  for (let i = 0; i < 9000 && first; i++) {
    yield;
    const lush = i < 5200;
    const p = lush ? [294 + dice(i, 1) * 15, 52 + dice(i, 2) * 22] : [262 + dice(i, 3) * 48, 24 + dice(i, 4) * 54];
    if (lush !== inLawn(p)) continue;
    if (!lush && (dice(Math.floor(p[0]), Math.floor(p[1])) < 0.6 || covered(p))) continue;
    const q = track(p);
    if (q.d < HALF + 0.05 && q.y < 1) continue;
    const kind = (lush || dice(i, 8) < 0.6 ? 2 : 0) + (dice(i, 5) < 0.4 ? 1 : 0);
    const [X, Z] = toToy(p);
    upright(
      cellAt(X, Z).tuft,
      X,
      (lush ? 0.31 : 0) * H - 0.2,
      Z,
      1.8 + dice(i, 6) ** 2 * (lush ? 3.4 : 5),
      [(kind + 0.02) / 4, 0.002, (kind + 0.98) / 4, 0.249],
      0.9 + dice(i, 7) * 0.3,
    );
  }

  // ---------- the track ----------
  const raw = (mb, q, n, cell, col = W) => {
    // corners in kart units, already where they are
    const { uv } = raw;
    const [u0, v0, u1, v1] = uv(cell);
    const V = [
      [q[0], u0, v1],
      [q[1], u1, v1],
      [q[2], u1, v0],
      [q[3], u0, v0],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) mb.v.push({ p: V[k][0], n, c: col, u: [V[k][1], V[k][2]] });
  };
  raw.uv = K.uvOf;
  /** A place on the track: d to the right, y over it. */
  const at = (p, d, y = 0) => [p.x + p.rx * d, T.high(p.s) + y, p.z + p.rz * d];
  /** What a support of the track at this place stands on, in metres: the highest roof under the road there, or the ground. */
  const footAt = ([a, b], road) => {
    let top = 0;
    for (const { id, high } of T.def.roofs || [])
      if (high < road && within([a, b], GIVA.buildings.find((o) => o.id === id).pts)) top = high;
    for (const q of HOUSES) {
      const r = (q.rot * Math.PI) / 180;
      const [dx, dz] = [a - q.at[0], b - q.at[1]];
      const [x, y] = [dx * Math.cos(r) - dz * Math.sin(r), dx * Math.sin(r) + dz * Math.cos(r)];
      for (const f of q.roofs) {
        const [x0, y0, x1, y1] = roofSpan(f);
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        const t = roofTop(q, f, x, y);
        if (t < road) top = Math.max(top, t);
      }
    }
    return top;
  };
  const gapAt = (s) => s > T.edge && s < T.edge + 26;
  const parts = [
    ...T.pts.map((p, i) => [p, T.pts[(i + 1) % T.N], T.def.half, i]),
    ...T.cuts.flatMap((C) => C.pts.slice(1).map((q, i) => [C.pts[i], q, C.half, i])),
  ];
  const h = T.def.half;
  yield;
  for (const [p, q, h, i] of parts) {
    yield;
    if (p.within) continue; // the short cut is still a part of the road there
    /** Where the road and the short cut meet there is no edge between them. */
    const open = (e) => p.ex[e > 0 ? 1 : 0] > 0;
    const low = p.cut ? -0.05 : 0;
    const kind = T.kind(p.s + 0.01);
    if (kind === "p" || kind === "t") continue; // world/pipes.js makes these
    if (p.s <= T.edge && q.s > T.edge && !gapAt(p.s)) continue;
    const out = cellAt(p.x, p.z).out;
    const flat = cellAt(p.x, p.z).flat;
    const N = UP;
    {
      const [a, b] = [p, q];
      if (kind === "v") {
        // glass: one sees through it; its edge is a bar of light
        const w = h + 0.35;
        const g = cellAt(p.x, p.z).glass;
        raw(
          g,
          [at(a, -w, -0.03), at(a, w, -0.03), at(b, w, -0.03), at(b, -w, -0.03)],
          N,
          "glass",
          i % 4 < 2 ? [0.75, 1.05, 1.2] : [0.6, 0.92, 1.1],
        );
        for (const e of [-1, 1]) {
          const side = [p.rx * e, 0, p.rz * e];
          raw(
            g,
            [at(a, e * w, 0), at(b, e * w, 0), at(b, e * w, 1.6), at(a, e * w, 1.6)],
            side,
            "glass",
            [0.8, 1.1, 1.25],
          );
          raw(
            out,
            [at(a, e * w, 1.6), at(b, e * w, 1.6), at(b, e * (w - 0.3), 1.6), at(a, e * (w - 0.3), 1.6)],
            N,
            "plain",
            [0.75, 1.1, 1.25],
          );
          raw(
            out,
            [at(a, e * w, -0.5), at(b, e * w, -0.5), at(b, e * w, 0), at(a, e * w, 0)],
            side,
            "plain",
            [0.75, 1.05, 1.2],
          );
        }
      }
      if (kind === "o") {
        const w = h + 0.35;
        const O = [0.95, 0.62, 0.5];
        raw(
          out,
          [at(a, -w, low - 0.03), at(a, w, low - 0.03), at(b, w, low - 0.03), at(b, -w, low - 0.03)],
          N,
          "track",
          O,
        );
        raw(
          out,
          [at(a, w, -0.7), at(a, -w, -0.7), at(b, -w, -0.7), at(b, w, -0.7)],
          N.map((v) => -v),
          "track",
          [0.6, 0.5, 0.45],
        );
        for (const e of [-1, 1]) {
          if (open(e)) continue;
          const side = [p.rx * e, 0, p.rz * e];
          raw(
            out,
            [at(a, e * w, -0.7), at(b, e * w, -0.7), at(b, e * w, 1.15), at(a, e * w, 1.15)],
            side,
            "track",
            [0.92, 0.85, 0.8],
          );
          raw(
            out,
            [
              at(b, e * (w - 0.45), -0.03),
              at(a, e * (w - 0.45), -0.03),
              at(a, e * (w - 0.45), 1.15),
              at(b, e * (w - 0.45), 1.15),
            ],
            side.map((v) => -v),
            "track",
            [1.05, 1, 1],
          );
          raw(
            out,
            [at(a, e * w, 1.15), at(b, e * w, 1.15), at(b, e * (w - 0.45), 1.15), at(a, e * (w - 0.45), 1.15)],
            N,
            "plain",
            [1, 0.72, 0.3],
          );
        }
      }
    }
    const e2 = [-1, 1];
    if (kind === "o") {
      // it stands on wooden blocks of all colours, on a roof on short ones
      const y = T.high(p.s);
      if (i % 9 === 4 && y > 5 && !gapAt(p.s)) {
        for (const e of e2) {
          const [x, , z] = at(p, e * (h - 0.6));
          const foot = Math.max(0, footAt(fromToy(x, z), y / H) * H - 0.6); // a little into the sheets of the roof
          for (let v = foot, k = i; v < y - 0.8; k++) {
            const t = Math.min(6, y - 0.8 - v);
            const c = BRIGHT[k % 6];
            const F = [-1.3, 1.3];
            const B = (a, b, g) => [x + a, g, z + b];
            for (const [m, n, g] of [
              [
                [F[0], F[1]],
                [F[1], F[1]],
                [0, 0, 1],
              ],
              [
                [F[1], F[0]],
                [F[0], F[0]],
                [0, 0, -1],
              ],
              [
                [F[1], F[1]],
                [F[1], F[0]],
                [1, 0, 0],
              ],
              [
                [F[0], F[0]],
                [F[0], F[1]],
                [-1, 0, 0],
              ],
            ])
              raw(out, [B(...m, v), B(...n, v), B(...n, v + t - 0.12), B(...m, v + t - 0.12)], g, "plain", c);
            v += t;
          }
        }
      }
    } else if (kind === "v") {
      // it stands on thin rods of steel
      if (i % 20 === 5)
        for (const e of [-1, 1]) {
          const [x, , z] = at(p, e * (h - 0.2));
          // only on one side, where no part of the track lies below
          if (WAYS.some((o) => p.y - o.y > 8 && hyp(o.x - x, o.z - z) < T.def.half + 1.5)) continue;
          const [m, n] = fromToy(x, z);
          K.mb = out;
          bar(
            [m, Math.max(0, footAt([m, n], T.high(p.s) / H) - 0.03), n],
            [m, T.high(p.s) / H - 0.03, n],
            0.035,
            [0.85, 0.95, 1],
          );
          break;
        }
    } else
      for (const e of e2) {
        if (open(e)) continue;
        const wall = (o, y, cell, col) => {
          for (const s of [1, -1])
            raw(
              kind === "g" ? flat : out,
              [at(p, e * (h + o), -0.2), at(q, e * (h + o), -0.2), at(q, e * (h + o), y), at(p, e * (h + o), y)],
              [-p.rx * e * s, 0.3, -p.rz * e * s],
              cell,
              col,
            );
        };
        if (kind === "g") wall(0.35, 2.1, "picket", [1.05, 0.95, 0.85]);
        if (kind === "e" || kind === "d" || kind === "r") {
          // a garden hose / a plank laid on its side
          const c = kind === "e" ? [0.2, 0.62, 0.3] : [0.85, 0.66, 0.44];
          wall(0.2, 1.1, kind === "e" ? "plain" : "planks", c);
          wall(
            0.75,
            1.1,
            kind === "e" ? "plain" : "planks",
            c.map((v) => v * 0.8),
          );
          raw(
            out,
            [
              at(p, e * (h + 0.2), 1.1),
              at(q, e * (h + 0.2), 1.1),
              at(q, e * (h + 0.75), 1.1),
              at(p, e * (h + 0.75), 1.1),
            ],
            UP,
            "plain",
            c,
          );
        }
        if (kind === "f") {
          // building blocks side by side
          const c = BRIGHT[(i + (e > 0 ? 3 : 0)) % 6].map((v) => v * 0.85);
          const m = 1.3 + (i % 3 === 0 ? 0.7 : 0);
          wall(0.15, m, "plain", c);
          wall(
            1.1,
            m,
            "plain",
            c.map((v) => v * 0.8),
          );
          raw(
            out,
            [at(p, e * (h + 0.15), m), at(q, e * (h + 0.15), m), at(q, e * (h + 1.1), m), at(p, e * (h + 1.1), m)],
            UP,
            "plain",
            c.map((v) => v * 1.1),
          );
          raw(
            out,
            [
              at(p, e * (h + 0.15), -0.2),
              at(p, e * (h + 1.1), -0.2),
              at(p, e * (h + 1.1), m),
              at(p, e * (h + 0.15), m),
            ],
            [-p.tx, 0, -p.tz],
            "plain",
            c.map((v) => v * 0.7),
          );
        }
      }
    // where it runs on a floor or in the grass (not on the short cut: that one is no road at first sight): a strip of white tape along the middle
    if (!p.cut && kind !== "o" && kind !== "v" && i % 4 < 2)
      raw(
        flat,
        [at(p, -0.22, 0.06), at(p, 0.22, 0.06), at(q, 0.22, 0.06), at(q, -0.22, 0.06)],
        UP,
        "plain",
        [0.95, 0.93, 0.85],
      );
    if (kind === "r")
      raw(flat, [at(p, -h, 0.02), at(p, h, 0.02), at(q, h, 0.02), at(q, -h, 0.02)], UP, "concrete", i % 6 < 3 ? [0.62, 0.7, 0.74] : [0.7, 0.76, 0.78]); // prettier-ignore
    if (kind === "g")
      raw(flat, [at(p, -h, 0.02), at(p, h, 0.02), at(q, h, 0.02), at(q, -h, 0.02)], UP, "concrete", [0.5, 0.42, 0.31]);
    if (kind === "e")
      raw(flat, [at(p, -h, 0.02), at(p, h, 0.02), at(q, h, 0.02), at(q, -h, 0.02)], UP, "concrete", [0.8, 0.82, 0.84]);
  }
  const pipes = buildPipes({ T, raw, at, meshAt: (p) => cellAt(p.x, p.z), dice });
  yield;
  lamps.push(...pipes.lamps);
  yield;
  // over the short cut stands a cardboard box without ends
  for (const C of T.cuts) {
    yield;
    const m = (s) => {
      const q = T.on(s);
      return { ...q, rx: -Math.cos(q.th), rz: Math.sin(q.th) };
    };
    const [w, tall, n] = [C.half + 1.1, 9.5, 8];
    const CARD = [0.78, 0.58, 0.38];
    for (let k = 0; k < n; k++) {
      const [a, b] = [k, k + 1].map((u) => m(C.box.a + ((C.box.b - C.box.a) * u) / n));
      const mb = cellAt(a.x, a.z).out;
      const dark = CARD.map((v) => v * 0.7);
      for (const e of [-1, 1]) {
        const out = [a.rx * e, 0, a.rz * e];
        for (const [o, dir, c] of [
          [w + 0.15, 1, CARD],
          [w, -1, dark],
        ])
          raw(
            mb,
            [at(a, e * o, -0.8), at(b, e * o, -0.8), at(b, e * o, tall), at(a, e * o, tall)],
            out.map((v) => v * dir),
            "plain",
            c,
          );
        // the flaps stand open at both ends
        for (const [end, q] of [
          [0, a],
          [n - 1, b],
        ])
          if (k === end) {
            const z = end ? 3.4 : -3.4;
            const far = { ...q, x: q.x + Math.sin(q.th) * z, z: q.z + Math.cos(q.th) * z };
            raw(
              mb,
              [at(q, e * w, 1.4), at(far, e * (w + 2), 1.4), at(far, e * (w + 2), tall), at(q, e * w, tall)],
              [-Math.sin(q.th) * Math.sign(-z), 0, -Math.cos(q.th) * Math.sign(-z)],
              "plain",
              CARD.map((v) => v * 1.08),
            );
          }
      }
      raw(mb, [at(a, -w, tall + 0.1), at(a, w, tall + 0.1), at(b, w, tall + 0.1), at(b, -w, tall + 0.1)], UP, "plain", CARD.map((v) => v * 1.1)); // prettier-ignore
      raw(mb, [at(a, -w, tall), at(a, w, tall), at(b, w, tall), at(b, -w, tall)], [0, -1, 0], "plain", dark);
      raw(mb, [at(a, -0.9, tall + 0.18), at(a, 0.9, tall + 0.18), at(b, 0.9, tall + 0.18), at(b, -0.9, tall + 0.18)], UP, "plain", [0.88, 0.78, 0.55]); // prettier-ignore
    }
  }
  yield;
  // strips that push, the line, and the gate of two crayons
  for (const o of T.pads)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [T.on(o.s + (o.long * k) / 3), T.on(o.s + (o.long * (k + 1)) / 3)].map((q) => ({
        ...q,
        rx: -Math.cos(q.th),
        rz: Math.sin(q.th),
      }));
      raw(
        cellAt(a.x, a.z).flat,
        [at(a, -3.6, 0.09), at(a, 3.6, 0.09), at(b, 3.6, 0.09), at(b, -3.6, 0.09)],
        UP,
        "arrow",
        [1.2, 1.2, 1.2],
      );
    }
  yield;
  // the end of the ramp: whoever presses the button on this stripe leaps with a push
  for (let k = 0; k < 6; k++) {
    yield;
    const [a, b] = [k, k + 1].map((u) => {
      const q = T.on(T.lip + ((T.edge - 0.6 - T.lip) * u) / 6);
      return { ...q, rx: -Math.cos(q.th), rz: Math.sin(q.th) };
    });
    for (let c = 0; c < 6; c++) {
      const [u, v] = [c, c + 1].map((n) => -T.def.half + (n * T.def.half) / 3);
      const col = (k + c) % 2 ? [0.3, 1.1, 0.45] : [1, 1, 0.95];
      raw(cellAt(a.x, a.z).flat, [at(a, u, 0.09), at(a, v, 0.09), at(b, v, 0.09), at(b, u, 0.09)], UP, "plain", col);
    }
  }
  const S0 = { ...T.on(0), rx: -Math.cos(T.on(0).th), rz: Math.sin(T.on(0).th), s: 0 };
  yield;
  {
    const n = 10;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < 3; b++) {
        const X = (u) => -h + (u * 2 * h) / n;
        const g = (u, l) => {
          const q = T.on(l * 1.1);
          return at({ ...q, rx: S0.rx, rz: S0.rz }, X(u), 0.1);
        };
        raw(
          cellAt(S0.x, S0.z).flat,
          [g(a, b), g(a + 1, b), g(a + 1, b + 1), g(a, b + 1)],
          UP,
          "plain",
          (a + b) % 2 ? [0.12, 0.12, 0.13] : [0.96, 0.95, 0.92],
        );
      }
    const m = cellAt(S0.x, S0.z).out;
    const c = fromToy(...((q) => [q[0], q[2]])(at(S0, h + 1.6)));
    const d = fromToy(...((q) => [q[0], q[2]])(at(S0, -h - 1.6)));
    K.mb = m;
    [c, d].forEach((p, i) => {
      const col = BRIGHT[i ? 2 : 0];
      arc(p, 0.055, 0.25, 1.05, 8, "plain", col);
      arc(p, 0.055, 1.05, 1.17, 8, "plain", [0.93, 0.78, 0.56], 0, 6.28319, 0.018);
      arc(p, 0.018, 1.17, 1.21, 8, "plain", col, 0, 6.28319, 0.002);
    });
    const y = [0.78, 1.02];
    for (const [a, b] of [
      [c, d],
      [d, c],
    ]) {
      const F = frame(a, b);
      const V = F.n(0, 0, 1);
      const z = 0.012;
      face(F(0, y[0], z), F(F.l, y[0], z), F(F.l, y[1], z), F(0, y[1], z), V, "plain", [0.86, 0.22, 0.36]);
      text(F, "toy", F.l / 2, 0.9, 0.12, z + 0.004, 0.6);
    }
  }
  // ---------- what children leave lying about, and other small things ----------
  const TOYS = [
    "bricks",
    "teddy",
    "car",
    "duck",
    "beachball",
    "train",
    "crayon",
    "dino",
    "rings",
    "book",
    "xylophone",
    "bucket",
    "car",
    "crayon",
    "bricks",
  ];
  const taken = T.def.stand ? [[T.def.stand[0], T.def.stand[1], 1]] : []; // [x, z, how much room it needs]; the podium has its place free, and the view of it
  /** Put a thing somewhere, if there is room for it beside the way. */
  const drop = (name, p, y, turn, room, k = 0, seen = "bits") => {
    const q = track(p);
    if (
      (Math.abs(q.y - y) < 1.2 && q.d < HALF + 0.07 + room) ||
      taken.some((o) => hyp(o[0] - p[0], o[1] - p[1]) < room + o[2])
    )
      return false;
    taken.push([p[0], p[1], room]);
    write(p, seen);
    BITS[name](K, K.spin(p, turn, y), k);
    return true;
  };
  const inPlan = (id, x, y) => plans[id](x, y);
  if (first) {
    // bicycles and tricycles, the washing, plants
    drop("bike", [287.5, 40.2], 0, 76, 0.3, 0);
    drop("bike", [280.75, 50], 0, -72, 0.3, 1);
    drop("bike", [283.95, 39.3], 0, 80, 0.3, 2);
    drop("bike", [294.4, 52.6], 0, 20, 0.3, 3);
    drop("trike", [277.35, 54.7], 0.18, 30, 0.25, 0);
    drop("trike", [295.4, 46.3], 0.3, 200, 0.25, 1);
    drop("trike", [288.6, 47.2], 0, 110, 0.25, 2);
    drop("trike", [304.4, 63.8], 0.31, 60, 0.25, 3);
    drop("trike", [280.6, 59.6], 0.18, -40, 0.25, 1);
    drop("laundry", [292.1, 61.5], 0, 97, 0.5);
    drop("can", [294.4, 50.4], 0, 40, 0.2);
    for (const [i, p] of [
      [289.35, 46.9],
      [297.2, 47.9],
      [282.6, 60.6],
      [274.5, 53.1],
      [287.3, 43.6],
      [280.1, 52.3],
      [288.05, 38.4],
    ].entries())
      drop("pot", p, i === 1 ? 0.3 : i === 2 || i === 3 || i === 5 ? 0.18 : 0, i * 50, 0.14, i);
    // on the roofs: a nest with three eggs where the way comes down from the glass, and a cat in the sun
    const onRoof = (name, id, n, x, y, turn, room) => {
      const h = NEVO.houses.find((q) => q.id === id);
      drop(name, inPlan(id, x, y), roofTop(h, h.roofs[n], x, y), turn, room);
    };
    onRoof("nest", "13-15", 1, 5.15, -10.2, 150, 0.22);
    onRoof("nest", "9-10", 6, 12.4, -11.6, 40, 0.2);
    onRoof("cat", "13-15", 0, 3, -9.4, 60, 0.3);
    onRoof("cat", "12", 0, 6.6, 1.2, 10, 0.3);
  } else for (const [name, x, z, turn, room, k] of T.def.bits || []) drop(name, [x, z], 0, turn, room, k);
  yield;
  // toys in the rooms, on the decks and in the grass
  for (let i = 0, n = 0; i < 900 && n < 130; i++) {
    yield;
    const p = T.pts[Math.floor(dice(i, 31) * T.N)];
    const kind = T.kind(p.s);
    if (/[ovtpr]/.test(kind)) continue;
    const e = dice(i, 32) < 0.5 ? -1 : 1;
    const q = at(p, e * (h + 3.6 + dice(i, 33) ** 1.4 * 24));
    const o = fromToy(q[0], q[2]);
    const room = HOUSES.find((f) => through.has(f.id) && inRoom(f, o));
    if ((kind === "f") !== !!room || (first && (kind === "g") !== inLawn(o))) continue;
    if (!first && (inBuilding(o) || (!room && covered(o)) || (T.pipe && nearPit(o)))) continue;
    if (drop(TOYS[i % TOYS.length], o, T.high(p.s) / H, dice(i, 34) * 360, 0.13, i, "bits")) n++;
  }
  // the swing hangs from the beam of the courtyard's frame, between the houses 10 and 12
  const swing = new MB();
  yield;
  {
    const K2 = makeKit(([x, z]) => [-x * TOY, -z * TOY], TOY);
    K2.mb = swing;
    babySwing(K2, K2.spin([0, 0], 0, 0));
  }
  const beam = first ? inPlan("9-10", 12.7, -5.24) : [0, 0];
  const hung = { at: toToy(beam), y: 2.48 * H, yaw: (NEVO.houses.find((q) => q.id === "9-10").rot * Math.PI) / 180 };
  if (first && track(beam).d < HALF + 0.3) throw new Error(`the swing hangs over the way: ${track(beam).d}`);

  // ---------- the view from the roofs: the whole of Givat Haviva, at its real distance ----------
  const WIDE = 2400;
  const views = new Map();
  const viewAt = (x, z) => {
    const k = `${Math.floor(x / WIDE)},${Math.floor(z / WIDE)}`;
    if (!views.has(k)) {
      const m = { giva: new MB(), leaf: new MB(), field: new MB() };
      views.set(k, { x: (Math.floor(x / WIDE) + 0.5) * WIDE, z: (Math.floor(z / WIDE) + 0.5) * WIDE, m });
    }
    const { m } = views.get(k);
    return { ...m, wire: m.giva };
  };
  yield;
  {
    const ours = campus ? () => false : ([x, z]) => x > 238 && x < 325 && z > -40 && z < 108; // built above, better
    const planted = campus ? inCampusBox : ours; // its trees stand above
    const list = (L, n) => Array.from({ length: L.length / n }, (_, i) => L.slice(i * n, i * n + n));
    const trees = Object.fromEntries(
      Object.entries(GIVA.trees).map(([k, L]) => [
        k,
        list(L, 3)
          .filter((t) => !planted([t[0] / 10, t[1] / 10]))
          .flat(),
      ]),
    );
    const walks = GIVA.walks.filter((w) => !ours([w[2], w[3]]));
    const rest = {
      ...GIVA,
      buildings: [...GIVA.buildings, ...aroundHouses],
      trees,
      walks,
      nevo: campus ? GIVA.nevo : [],
      fences: [],
      lamps: [],
      utility: [],
      bikes: null,
    };
    const grow = (name, x, z, s) => {
      const [i, j] = TREES[name];
      const uv = [(i + 0.004) / 4, (j + 0.004) / 4, (i + 0.996) / 4, (j + 0.994) / 4];
      upright(viewAt(x, z).leaf, x, -1, z, s * H, uv, 0.95);
    };
    buildGiva(
      {
        R: { groundAt: () => 0 },
        T,
        home: viewAt,
        nearest: () => ({ d: 1e9 }),
        grow,
        level: (mb, x, z, f) => f(mb),
        shade: () => {},
        ears,
        sites: [],
        view: { to: toToy, scale: TOY },
      },
      rest,
    );
    // the ground out there: dry, green where the lawns are
    const patch = (x, z, s) => {
      const V = [
        [x, z],
        [x + s, z],
        [x + s, z + s],
        [x, z + s],
      ].map((p) => {
        const [X, Z] = toToy(p);
        const g = green(...p);
        const t = 0.9 + dice(...p) * 0.2;
        return {
          p: [X, -1.4, Z],
          n: UP,
          c: groundTone(...p).map((v, k) => (v * (1 - g) + [0.31, 0.5, 0.18][k] * g) * t),
          u: [0, 0.6 - 0.5 * g],
        };
      });
      const { field } = viewAt(...toToy([x, z]));
      for (const k of [0, 1, 2, 0, 2, 3]) field.v.push(V[k]);
    };
    const inner = (x, z) => x >= -120 && x < 420 && z >= -300 && z < 240;
    for (let x = -120; x < 420; x += 10) for (let z = -300; z < 240; z += 10) patch(x, z, 10);
    for (let x = 420; x < 1020; x += 20) for (let z = -680; z < 840; z += 20) patch(x, z, 20);
    for (let x = -120; x < 420; x += 20) for (let z = 240; z < 840; z += 20) patch(x, z, 20);
    for (let x = -780; x < 1080; x += 60)
      for (let z = -900; z < 840; z += 60)
        if (!inner(x, z) && !(x >= -120 && x < 420 && z >= 240) && !(x >= 420 && x < 1020 && z >= -680))
          patch(x, z, 60);
    buildAround(
      K,
      (p) => viewAt(...toToy(p)).giva,
      (kind, p, high) => grow(kind, ...toToy(p), high),
      (p) => ours(p) || within(p, GIVA.edge),
    );
    const ROAD = [
      [246, 12],
      [180, 28],
      [96, 44],
      [81, 32],
      [70, -6],
      [61, -45],
      [43, -77],
      [4, -71],
      [-50, -60],
    ];
    for (let i = 1; i < ROAD.length; i++) {
      const F = frame(ROAD[i - 1], ROAD[i]);
      K.mb = viewAt(...toToy(ROAD[i])).giva;
      face(
        F(-1, 0.02, 2.8),
        F(F.l + 1, 0.02, 2.8),
        F(F.l + 1, 0.02, -2.8),
        F(-1, 0.02, -2.8),
        UP,
        "concrete",
        [0.55, 0.55, 0.56],
      );
    }
  }

  // ---------- lamps along the way ----------
  if (night) {
    // strings of light on poles where it is open, a lamp under the ceiling of every room it leads through
    const TONES = [[1, 0.72, 0.36], [1, 0.45, 0.3], [0.45, 0.8, 1], [0.6, 1, 0.5], [1, 0.5, 0.85]]; // prettier-ignore
    let last = null;
    for (let s = 6, i = 0; s < T.len; s += 27, i++) {
      const kind = T.kind(s);
      if (/[tp]/.test(kind) || (T.edge < s && s < T.edge + 40)) {
        last = null;
        continue;
      }
      const q = T.on(s);
      const p = { ...q, rx: -Math.cos(q.th), rz: Math.sin(q.th) };
      const out = cellAt(p.x, p.z).out;
      if (kind === "f") {
        last = null;
        const [x, y, z] = at(p, 0, 2.35 * H);
        lamps.push({ x, y: y - 3, z, r: 95, c: [3.1, 2.4, 1.5], size: 5 });
        K.mb = cellAt(p.x, p.z).in;
        const [a, b] = fromToy(x, z);
        K.tone = 1;
        disc([a, b], 0.16, FLOOR_LAMP, 10, "plain", [2.6, 2.4, 2], -1);
        arc([a, b], 0.2, FLOOR_LAMP, FLOOR_LAMP + 0.14, 10, "plain", [0.95, 0.5, 0.3], 0, 6.28319, 0.09);
        continue;
      }
      const e = i % 2 ? 1 : -1;
      const foot = at(p, e * (h + 1.9), -T.high(s));
      const top = [foot[0], T.high(s) + 13, foot[2]];
      const [a, b] = fromToy(foot[0], foot[2]);
      if (HOUSES.some((o) => through.has(o.id) && inRoom(o, [a, b])) || covered([a, b])) continue;
      K.mb = out;
      K.tone = 1;
      bar([a, 0, b], [a, top[1] / H, b], 0.03, [0.72, 0.55, 0.36]);
      const tone = TONES[i % 5];
      lamps.push({ x: top[0], y: top[1] - 1, z: top[2], r: 62, c: tone.map((v) => v * 1.9), size: 3 });
      const bulb = (x, y, z, c, r) => {
        const [m, n] = fromToy(x, z);
        arc([m, n], r, y / H - r * 1.3, y / H, 6, "plain", c.map((v) => 2.05 + v * 1.6), 0, 6.28319, r * 0.4); // prettier-ignore
      };
      bulb(top[0], top[1], top[2], tone, 0.05);
      if (last) {
        // the wire sags from pole to pole, with a small bulb every hand's breadth
        const n = 10;
        const P = (u) => [last[0] + (top[0] - last[0]) * u, last[1] + (top[1] - last[1]) * u - Math.sin(u * Math.PI) * 2.6, last[2] + (top[2] - last[2]) * u]; // prettier-ignore
        for (let k = 0; k < n; k++) {
          const [c, d] = [P(k / n), P((k + 1) / n)].map(([x, y, z]) => {
            const [m, o] = fromToy(x, z);
            return [m, y / H, o];
          });
          bar(c, d, 0.008, [0.06, 0.06, 0.07]);
          if (k) bulb(...P(k / n), TONES[(i + k) % 5], 0.022);
        }
      }
      last = top;
    }
  }
  const hills = new MB();
  yield;
  skyline(hills);
  const horizon = R.upload(hills);
  const swinging = R.upload(swing);

  // ---------- upload ----------
  const tex = R.texture(givaSheet(photos), true);
  let count = 0;
  yield;
  for (const c of cells.values())
    for (const n of NAMES) {
      count += c.m[n].v.length;
      const b = R.upload(c.m[n]);
      c.m[n].v = null;
      c.m[n] = b;
    }
  yield;
  for (const c of views.values())
    for (const n of Object.keys(c.m)) {
      count += c.m[n].v.length;
      const b = R.upload(c.m[n]);
      c.m[n].v = null;
      c.m[n] = b;
    }
  R.lift = T.lift;
  const box2 = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  yield;
  for (const p of T.pts) {
    yield;
    box2.x0 = Math.min(box2.x0, p.x);
    box2.x1 = Math.max(box2.x1, p.x);
    box2.z0 = Math.min(box2.z0, p.z);
    box2.z1 = Math.max(box2.z1, p.z);
  }
  const far = (c) => hyp(c.x - R.camPos[0], c.z - R.camPos[2]);
  const seen = (c, r) => R.sees(c.x, c.z, CELL * 0.75) && far(c) < (R.frugal ? r * 0.65 : r);
  const each = (n, o, r = 1500) => {
    for (const c of cells.values()) if (seen(c, r)) R.draw(c.m[n], o);
  };
  const wall = { mat: MAT.built, tex, gloss: 0, both: true };
  return {
    toy: true,
    stand: (() => {
      if (T.def.stand) {
        const [a, b, turn, high = 0] = T.def.stand;
        const [x, z] = toToy([a, b]);
        return { x, z, y: high * H, round: true, th: (turn * Math.PI) / 180 };
      }
      // on the deck of 14, at its edge over the grass, between two posts of the pergola
      const P = plans["13-15"];
      const [x, z] = toToy(P(7.1, -1.1));
      const [u, v] = toToy(P(7.1, 0));
      return { x, z, y: 0.3 * TOY, round: true, th: Math.atan2(u - x, v - z) + Math.PI }; // the lawn is behind it
    })(),
    box: box2,
    stats: { vertices: count, chunks: cells.size, trees: T.def.trees.length, byName: {} },
    lamps,
    /** The light for this moment, before a picture is begun: whose place counts, the way the car looks, how deep it is under the ground. */
    light(me, y, deep, more = []) {
      R.pits = pipes.pits;
      const dark = Math.max(night ? 1 : 0, deep);
      if (night) R.day = [0.05, 0.21, 0.35];
      else R.day = [1 - 0.55 * deep, 1, 1];
      R.light(
        more.length && dark > 0.05 ? [...lamps, ...more] : lamps,
        me.x + Math.sin(me.th) * 14,
        me.z + Math.cos(me.th) * 14,
      );
      const n = [Math.sin(me.th), Math.cos(me.th)];
      R.head =
        dark > 0.05 ? [me.x + n[0] * 2, y + 1.5, me.z + n[1] * 2, n[0] * 0.995, -0.09, n[1] * 0.995, 2.6 * dark] : null;
    },
    /** Halos round the lamps, dust in their light. */
    halos(glow, t) {
      for (const o of lamps) {
        const d = hyp(o.x - R.camPos[0], o.z - R.camPos[2]);
        if (d > 330 || !R.sees(o.x, o.z)) continue;
        const k = o.flicker && Math.sin(t * 31 + o.x) + Math.sin(t * 17) > 1.2 ? 0.2 : 1;
        o.k = k;
        const c = o.c.map((v) => Math.min(1, v * 0.5));
        glow(o.x, o.y, o.z, (o.size || 2.6) * 1.5, c, 0.3 * k);
        glow(o.x, o.y, o.z, (o.size || 2.6) * 0.35, [1, 0.98, 0.9], 0.8 * k);
      }
      for (const q of pipes.sprites)
        if (hyp(q.at[0] - R.camPos[0], q.at[2] - R.camPos[2]) < 150)
          glow(...q.at, 0.9, q.c, 0.45 + 0.4 * Math.sin(t * 5 + q.at[0]));
    },
    drawTall(mirrored = false) {
      if (mirrored) return;
      each("out", wall);
      each("in", wall, 640);
      each("bits", wall, 480); // small things only where one can make them out
      each("leaf", { mat: MAT.leaf, tex: shared.tree }, 2400);
    },
    draw() {
      // from the ground the mist hides what is far away, so it is not drawn either
      const high = R.camPos[1] > 38;
      if (high)
        R.draw(horizon, { x: R.camPos[0], y: 0, z: R.camPos[2], gloss: 0, haze: 9500, loose: true, both: true });
      const push = Math.sin(R.time * 1.9) * 0.42;
      R.draw(swinging, { x: hung.at[0], y: hung.y, z: hung.at[1], yaw: hung.yaw, pitch: push, loose: true, ...wall });
      for (const c of views.values())
        if (R.sees(c.x, c.z, WIDE * 0.75) && (high || far(c) < WIDE * 1.3)) {
          R.draw(c.m.field, { mat: MAT.field, gloss: 0, both: true });
          if (!high && !(campus && far(c) < WIDE * 1.1)) continue;
          R.draw(c.m.giva, { ...wall, dug: true }); // squares and walks end where a trench is dug
          R.draw(c.m.leaf, { mat: MAT.leaf, tex: shared.tree });
        }
      each("field", { mat: MAT.field, gloss: 0, both: true });
      each("flat", wall, 900);
      this.drawTall();
      for (const c of cells.values()) if (seen(c, 520)) drawVerge(R, c.m.tuft, shared.grass);
    },
    drawGlass() {
      each("glass", { ...wall, alpha: 0.34, clear: true }, 900);
    },
    shadows() {
      if (R.frugal) return;
      for (const c of cells.values()) if (seen(c, 460)) R.draw(c.m.out, { mat: MAT.cast, alpha: 0.42, both: true });
    },
  };
}
