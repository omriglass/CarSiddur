// Two places where a race ends: the yard of the juice factory in Gan Shmuel, and the filling station with its shop on road 6.
import { face, block, level } from "./land.js";
const UP = [0, 1, 0];
const STEEL = [0.55, 0.58, 0.6];
const WHITE = [0.94, 0.94, 0.92];

/** What both have in common: places measured from the middle of the yard (f = on, r = to the right), and its asphalt. */
function kit(c, half) {
  const { yard, E, home, pave } = c;
  const [cx, , cz] = yard(0, 0);
  const m = home(cx, cz);
  const flat = ([x, , z]) => [x, z];
  pave(
    [[-46, -8], [-34, -half], [30, -half], [30, half], [-34, half], [-46, 8]].map(([f, r]) => flat(yard(f, r))).reverse(), // prettier-ignore
    0.07,
  );
  const back = [-E.tx, 0, -E.tz];
  const right = [E.rx, 0, E.rz];
  const neg = (n) => n.map((v) => -v);
  /** Standing things: everything level with the ground at f, r. */
  const put = (f, r, mesh, g) => {
    const [x, , z] = yard(f, r);
    level(mesh, x, z, (mb) => g(mb));
  };
  /** A box: middle f, r on the ground at height y, half sizes along f and r, height, colour of walls and top. */
  const box = (mb, f, r, y, df, dr, h, col, skin = "plain", top = col) => {
    const Q = (a, b, u) => yard(f + a * df, r + b * dr, u);
    face(mb, Q(-1, -1, y), Q(-1, 1, y), Q(-1, 1, y + h), Q(-1, -1, y + h), back, skin, col);
    face(mb, Q(1, -1, y), Q(1, 1, y), Q(1, 1, y + h), Q(1, -1, y + h), neg(back), skin, col);
    face(mb, Q(-1, 1, y), Q(1, 1, y), Q(1, 1, y + h), Q(-1, 1, y + h), right, skin, col);
    face(mb, Q(-1, -1, y), Q(1, -1, y), Q(1, -1, y + h), Q(-1, -1, y + h), neg(right), skin, col);
    face(mb, Q(-1, -1, y + h), Q(-1, 1, y + h), Q(1, 1, y + h), Q(1, -1, y + h), UP, "plain", top);
  };
  return { m, flat, back, right, neg, put, box };
}

/** Gan Shmuel: crates of oranges, a carton of juice as high as a house, tanks of steel, and the factory behind. */
export function juiceYard(c) {
  const { yard, E, rnd, tree, KIND, shade, board, sign, parked, GOAL, v } = c;
  const { m, flat, back, put, box } = kit(c, 18);
  // the factory: a long hall in white with an orange band, three gates, and a name over them
  put(34, 0, m.built, (mb) => {
    const X = (r, y, f = 0) => yard(30 + f, r, y);
    for (let k = -6; k < 6; k++) {
      const gate = k % 3 === 0;
      face(mb, X(k * 4, 0), X(k * 4 + 4, 0), X(k * 4 + 4, 4), X(k * 4, 4), back, gate ? "coop" : "tin", gate ? [0.8, 0.86, 0.9] : WHITE); // prettier-ignore
      face(mb, X(k * 4, 4), X(k * 4 + 4, 4), X(k * 4 + 4, 5.2), X(k * 4, 5.2), back, "plain", [0.96, 0.5, 0.06]);
      face(mb, X(k * 4, 5.2), X(k * 4 + 4, 5.2), X(k * 4 + 4, 9), X(k * 4, 9), back, "tin", WHITE);
    }
    box(mb, 42, 0, 0, 11.9, 24, 8.9, WHITE, "tin", [0.75, 0.76, 0.76]);
    const k = sign("גן שמואל|מיצים", "y");
    if (k) face(mb, X(-5, 5.7, -0.1), X(5, 5.7, -0.1), X(5, 9.4, -0.1), X(-5, 9.4, -0.1), back, k);
  });
  shade(m.dark, ...flat(yard(34, 0)), 14, 50, 8);
  // the carton
  put(20, 11.5, m.built, (mb) => {
    const [f, r] = [20, 11.5];
    box(mb, f, r, 0, 2.4, 2.4, 7, [0.98, 0.55, 0.05], "plain", [0.98, 0.98, 0.96]);
    box(mb, f, r, 2, 2.44, 2.44, 2.3, [0.98, 0.98, 0.95]);
    // the roof of a carton: two slopes, and the ridge pressed flat
    const Q = (a, b, y) => yard(f + a * 2.4, r + b * 2.4, y);
    for (const e of [-1, 1]) {
      face(mb, Q(e, -1, 7), Q(e, 1, 7), Q(0, 1, 8.7), Q(0, -1, 8.7), [E.tx * e, 0.8, E.tz * e], "plain", [0.99, 0.97, 0.9]); // prettier-ignore
      face(mb, Q(-1, e, 7), Q(1, e, 7), Q(0.02, e, 8.7), Q(-0.02, e, 8.7), [E.rx * e, 0, E.rz * e], "plain", [0.96, 0.5, 0.05]); // prettier-ignore
    }
    box(mb, f, r, 8.7, 0.12, 2.4, 0.9, [0.96, 0.96, 0.94]);
    const k = sign("מיץ|100%", "y");
    if (k) face(mb, yard(f - 2.5, r - 2.2, 2.1), yard(f - 2.5, r + 2.2, 2.1), yard(f - 2.5, r + 2.2, 4.2), yard(f - 2.5, r - 2.2, 4.2), back, k); // prettier-ignore
  });
  const [bx, , bz] = yard(20, 11.5);
  shade(m.dark, bx, bz, 5, 6.5, 2.4);
  put(20, 11.5, m.solid, (mb) => {
    const [x, , z] = yard(20.6, 12.4);
    mb.cyl(x, 9.6, z, 0.2, 3.4, [0.95, 0.95, 0.93], "y", 0.2, 10); // the straw
  });
  // tanks of steel
  for (let i = 0; i < 4; i++) {
    const [f, r] = [12 + i * 5.2, -21.5];
    put(f, r, m.solid, (mb) => {
      const [x, , z] = yard(f, r);
      mb.cyl(x, 3.9, z, 2.1, 6.4, [0.78, 0.81, 0.83], "y", 2.1, 18).cyl(x, 7.5, z, 2.1, 0.9, [0.7, 0.73, 0.75], "y", 0.4, 18); // prettier-ignore
      for (const a of [0.8, 2.4, 3.9, 5.5]) mb.box(x + Math.cos(a) * 1.7, 0.35, z + Math.sin(a) * 1.7, 0.12, 0.4, 0.12, STEEL); // prettier-ignore
    });
    const [x, , z] = yard(f, r);
    shade(m.dark, x, z, 4, 5, 2);
  }
  // crates full of oranges on both sides, three high
  for (let i = 0; i < 16; i++) {
    const [f, r] = [-33 + (i >> 1) * 5.4 + rnd(i, 1), (i % 2 ? 1 : -1) * (15.6 + rnd(i, 2) * 0.8)];
    const n = 1 + Math.floor(rnd(i, 3) * 3);
    put(f, r, m.solid, (mb) => {
      const [x, , z] = yard(f, r);
      for (let k = 0; k < n; k++) {
        const y = 0.45 + k * 0.86;
        const col = [0.6 + rnd(i, k) * 0.1, 0.42, 0.22];
        for (const [a, b, w, d] of [[0, 0.75, 0.8, 0.05], [0, -0.75, 0.8, 0.05], [0.75, 0, 0.05, 0.8], [-0.75, 0, 0.05, 0.8]]) mb.box(x + a, y, z + b, w, 0.36, d, col); // prettier-ignore
        for (let q = 0; q < 9; q++) mb.cyl(x - 0.5 + (q % 3) * 0.5, y + 0.3 + rnd(q, i) * 0.1, z - 0.5 + Math.floor(q / 3) * 0.5, 0.24, 0.4, [0.98, 0.52 + rnd(q, k) * 0.1, 0.04], "y", 0.15, 7); // prettier-ignore
      }
    });
    const [x, , z] = yard(f, r);
    shade(m.dark, x, z, 1.8, 2.2, 0.9);
  }
  for (let i = 0; i < 10; i++) {
    const [x, , z] = yard(-36 + i * 6, (i % 2 ? 1 : -1) * (21 + rnd(i, 7) * 3));
    const S = KIND.oak * 0.3;
    tree(m.leaf, "oak", x, z, S, 1);
    shade(m.dark, x, z, S * 0.2, S * 0.45, S * 0.2);
  }
  for (const [i, f] of [-24, -17].entries()) parked(m, ...flat(yard(f, -11.5)), E.th + Math.PI / 2, i);
  board(GOAL - 60, 1, v > 12 ? 9.6 : v, "גן שמואל|ברוכים הבאים", "g", 2.6);
}

/** Road 6: a canopy with lights over six pumps, cans in both colours, and the shop with its lit windows. */
export function fuelYard(c) {
  const { yard, E, rnd, shade, sign, parked, tree, KIND } = c;
  const { m, flat, back, neg, put, box } = kit(c, 24);
  const RED = [0.86, 0.1, 0.1];
  // the canopy
  put(6, 0, m.built, (mb) => {
    const [f0, f1, w] = [-9, 13, 17];
    const Q = (f, r, y) => yard(f, r, y);
    for (let r = -w; r < w; r += 6.8) {
      face(mb, Q(f0, r, 6.2), Q(f0, r + 6.8, 6.2), Q(f1, r + 6.8, 6.2), Q(f1, r, 6.2), [0, -1, 0], "blank", WHITE);
      for (const f of [-4, 2, 8]) face(mb, Q(f - 0.7, r + 2, 6.17), Q(f - 0.7, r + 4.8, 6.17), Q(f + 0.7, r + 4.8, 6.17), Q(f + 0.7, r + 2, 6.17), [0, -1, 0], "plain", [2.2, 2.1, 1.8]); // prettier-ignore
      face(mb, Q(f0, r, 7.4), Q(f0, r + 6.8, 7.4), Q(f1, r + 6.8, 7.4), Q(f1, r, 7.4), UP, "plain", [0.7, 0.7, 0.7]);
      for (const [f, n] of [
        [f0, back],
        [f1, neg(back)],
      ]) {
        face(mb, Q(f, r, 6.2), Q(f, r + 6.8, 6.2), Q(f, r + 6.8, 7.5), Q(f, r, 7.5), n, "plain", WHITE);
        face(mb, Q(f, r, 6.2), Q(f, r + 6.8, 6.2), Q(f, r + 6.8, 6.55), Q(f, r, 6.55), n, "plain", RED);
      }
    }
    for (const e of [-1, 1]) face(mb, Q(f0, w * e, 6.2), Q(f1, w * e, 6.2), Q(f1, w * e, 7.5), Q(f0, w * e, 7.5), [E.rx * e, 0, E.rz * e], "plain", RED); // prettier-ignore
    const k = sign("דור אלון|כביש 6", "g");
    if (k)
      face(mb, Q(f0 - 0.08, -4, 6.25), Q(f0 - 0.08, 4, 6.25), Q(f0 - 0.08, 4, 9.2), Q(f0 - 0.08, -4, 9.2), back, k);
    for (const r of [-11, 11])
      for (const f of [-4, 8]) {
        box(mb, f, r, 0, 0.3, 0.3, 6.2, WHITE);
        box(mb, f, r, 0, 0.32, 0.32, 0.9, RED);
      }
  });
  shade(m.dark, ...flat(yard(2, 0)), 14, 34, 12);
  // islands with pumps
  for (const r of [-11, 11])
    for (const f of [-1, 5])
      put(f, r, m.built, (mb) => {
        box(mb, f, r, 0, 1.9, 0.9, 0.16, [0.8, 0.8, 0.78]);
        box(mb, f, r, 0.16, 0.55, 0.36, 1.75, WHITE);
        for (const e of [-1, 1]) {
          box(mb, f, r + 0.37 * e, 1.15, 0.4, 0.02, 0.5, [0.06, 0.1, 0.12]);
          box(mb, f - 0.3, r + 0.4 * e, 0.6, 0.06, 0.05, 0.4, [0.9, 0.2, 0.1]);
          box(mb, f + 0.3, r + 0.4 * e, 0.6, 0.06, 0.05, 0.4, [0.08, 0.08, 0.08]);
        }
        box(mb, f, r, 1.9, 0.6, 0.4, 0.18, RED);
      });
  // the shop
  put(26, 0, m.built, (mb) => {
    const X = (r, y, f = 0) => yard(23 + f, r, y);
    for (let k = -3; k < 3; k++) {
      face(mb, X(k * 4.5, 0), X(k * 4.5 + 4.5, 0), X(k * 4.5 + 4.5, 3.6), X(k * 4.5, 3.6), back, "shop" + "ABC"[(k + 3) % 3], [1.25, 1.2, 1.1]); // prettier-ignore
      face(mb, X(k * 4.5, 3.6), X(k * 4.5 + 4.5, 3.6), X(k * 4.5 + 4.5, 4.9), X(k * 4.5, 4.9), back, "plain", RED);
    }
    box(mb, 28.6, 0, 0, 5.5, 13.5, 4.85, WHITE, "blank", [0.7, 0.7, 0.7]);
    const k = sign("אלונית|קפה ומאפה", "y");
    if (k) face(mb, X(-4, 3.2, -0.1), X(4, 3.2, -0.1), X(4, 6.2, -0.1), X(-4, 6.2, -0.1), back, k);
  });
  shade(m.dark, ...flat(yard(28, 0)), 9, 30, 6);
  // the tall post with the prices
  put(-28, 21, m.built, (mb) => {
    box(mb, -28, 21, 0, 0.3, 0.3, 11, STEEL);
    box(mb, -28, 21, 6.5, 0.35, 2.1, 5, RED);
    const k = sign("95: 7.42|סולר 7.98", "b");
    if (k) face(mb, yard(-28.4, 19, 7), yard(-28.4, 23, 7), yard(-28.4, 23, 9), yard(-28.4, 19, 9), back, k);
  });
  for (let i = 0; i < 5; i++) parked(m, ...flat(yard(17.5, -18 + i * 3.4 + (i > 2 ? 20 : 0))), E.th, i + 1);
  for (let i = 0; i < 9; i++) {
    const [x, , z] = yard(-34 + i * 7, 27 + rnd(i, 3) * 3);
    const S = KIND.palm * (0.8 + rnd(i, 4) * 0.3);
    tree(m.leaf, "palm", x, z, S, 1);
    shade(m.dark, x, z, S * 0.2, S * 0.4, S * 0.18);
  }
}
