// What the houses of Nevo are made of outside, from their plans: roofs, decks, pergolas, steps. V = the frame of a house's plan (x and z along its walls, y up).
import { COLOR, CREAM, STEEL, W, WOOD, ZINC } from "./kit.js";

export const skinOf = (m) =>
  m === "timber_clad"
    ? ["planks", W]
    : m === "sandlime_block"
      ? ["brick", W]
      : m === "roof_sheet"
        ? ["sheet", W]
        : ["plaster", COLOR[m] || CREAM];

export function roofs({ face, tiled, box }, V, h, F0) {
  const T0 = (r) => F0 + (r.h || h.high);
  for (const r of h.roofs) {
    const [x0, y0, x1, y1] = r.rect;
    const zt = T0(r);
    const over = r.overhang ?? 0.45;
    const [cell, col] = skinOf(r.outside || h.color || h.materials?.outside);
    if (r.type === "flat") {
      box(
        V,
        x0 - over,
        zt,
        y0 - over,
        x1 - x0 + 2 * over,
        0.22,
        y1 - y0 + 2 * over,
        "plain",
        [0.93, 0.92, 0.88],
        0,
        "flat",
      );
      continue;
    }
    // Q(along, height, down the slope): the frame of a roof, whichever way it runs
    const down = r.type === "mono" ? r.down : null;
    const alongX = down ? !!down[1] : r.ridge === "x";
    const Q = alongX ? (a, y, q) => V(a, y, q) : (a, y, q) => V(q, y, a);
    const N = alongX ? (a, y, q) => V.n(a, y, q) : (a, y, q) => V.n(q, y, a);
    const [a0, a1, c0, c1] = alongX ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
    const [A0, A1] = [a0 - over, a1 + over];
    const edge = [0.9, 0.89, 0.85];
    if (down) {
      const sg = down[0] + down[1];
      const [cu, cd] = sg > 0 ? [c0, c1] : [c1, c0];
      const low = F0 + r.low;
      const y = (q) => low + r.rise + (-r.rise * (q - cu)) / (cd - cu);
      const [U, D] = [cu - sg * (r.ov_up ?? over), cd + sg * (r.ov_down ?? over)];
      tiled(
        Q(A0, y(D) + 0.12, D),
        Q(A1, y(D) + 0.12, D),
        Q(A1, y(U) + 0.12, U),
        Q(A0, y(U) + 0.12, U),
        N(0, 1, sg * 0.12),
        "sheet",
        ZINC,
        2.4,
        0,
      );
      face(Q(A0, y(D), D), Q(A1, y(D), D), Q(A1, y(U), U), Q(A0, y(U), U), [0, -1, 0], "planks", [0.7, 0.68, 0.64]);
      for (const [q, s] of [
        [D, sg],
        [U, -sg],
      ])
        face(Q(A0, y(q), q), Q(A1, y(q), q), Q(A1, y(q) + 0.12, q), Q(A0, y(q) + 0.12, q), N(0, 0, s), "plain", edge);
      for (const [a, s] of [
        [A0, -1],
        [A1, 1],
      ])
        face(Q(a, y(U), U), Q(a, y(D), D), Q(a, y(D) + 0.12, D), Q(a, y(U) + 0.12, U), N(s, 0, 0), "plain", edge);
      const [k, t] = r.clad ? skinOf(r.clad) : [cell, col];
      for (const [q, s] of [
        [cu, -sg],
        [cd, sg],
      ])
        if (y(q) > zt + 0.02)
          tiled(
            Q(a0, zt, q),
            Q(a1, zt, q),
            Q(a1, y(q), q),
            Q(a0, y(q), q),
            N(0, 0, s),
            k,
            t,
            k === "planks" ? 2.4 : 0,
            0,
          );
      for (const [a, s] of [
        [a0, -1],
        [a1, 1],
      ]) {
        const [m, n] = !alongX && a === a0 && r.end_n ? skinOf(r.end_n) : [k, t];
        const top = (q) => Math.max(zt, y(q));
        if (top(cu) > zt + 0.02)
          face(Q(a, zt, cu), Q(a, zt, cd), Q(a, top(cd), cd), Q(a, top(cu), cu), N(s, 0, 0), m, n);
      }
    } else {
      const mid = (c0 + c1) / 2;
      const half = (c1 - c0) / 2;
      const t = r.type === "arc" ? 0 : Math.tan((r.pitch * Math.PI) / 180);
      const R0 = r.type === "arc" ? (half * half + r.rise * r.rise) / (2 * r.rise) : 0;
      const y = (q) =>
        R0 ? zt + r.rise - R0 + Math.sqrt(Math.max(0, R0 * R0 - (q - mid) ** 2)) : zt + (half - Math.abs(q - mid)) * t;
      const cuts = R0
        ? Array.from({ length: 9 }, (_, i) => c0 - over + ((c1 - c0 + 2 * over) * i) / 8)
        : [c0 - over, mid, c1 + over];
      for (let i = 1; i < cuts.length; i++) {
        const [m, n] = [cuts[i - 1], cuts[i]];
        const lean = (m + n) / 2 - mid;
        tiled(
          Q(A0, y(m) + 0.13, m),
          Q(A1, y(m) + 0.13, m),
          Q(A1, y(n) + 0.13, n),
          Q(A0, y(n) + 0.13, n),
          N(0, 1, (lean / half) * (R0 ? 0.6 : t)),
          "sheet",
          ZINC,
          2.4,
          0,
        );
        for (const [a, s] of [
          [A0, -1],
          [A1, 1],
        ])
          face(Q(a, y(m), m), Q(a, y(n), n), Q(a, y(n) + 0.13, n), Q(a, y(m) + 0.13, m), N(s, 0, 0), "plain", edge);
        const [p, q] = [Math.max(c0, m), Math.min(c1, n)];
        for (const [a, s] of [
          [a0, -1],
          [a1, 1],
        ])
          face(Q(a, zt, p), Q(a, zt, q), Q(a, y(q), q), Q(a, y(p), p), N(s, 0, 0), cell, col);
      }
      for (const [q, s] of [
        [c0 - over, -1],
        [c1 + over, 1],
      ])
        face(Q(A0, y(q), q), Q(A1, y(q), q), Q(A1, y(q) + 0.13, q), Q(A0, y(q) + 0.13, q), N(0, 0, s), "plain", edge);
    }
  }
}

/** Decks, pergolas, sheds, steps. */
export function extra({ face, tiled, box, bar }, V, e, F0) {
  const [x0, y0, x1, y1] = e.rect || [];
  const [w, d] = [x1 - x0, y1 - y0];
  if (e.kind === "deck") box(V, x0, -0.5, y0, w, e.height + 0.5, d, "deck", W, 2.4);
  if (e.kind === "frame" || e.kind === "pergola") {
    const H = e.height;
    for (const x of [x0 + 0.07, x1 - 0.07])
      for (const z of e.kind === "frame" ? [y0 + 0.07, y1 - 0.07] : [y1 - 0.15])
        box(V, x - 0.07, -0.1, z - 0.07, 0.14, H + 0.1, 0.14, "planks", WOOD);
    if (e.kind === "pergola")
      for (let i = 1; i < (e.posts || 4) - 1; i++)
        box(V, x0 + (w * i) / (e.posts - 1) - 0.06, 0, y1 - 0.21, 0.12, H, 0.12, "planks", WOOD);
    for (const z of [y0 + 0.03, y1 - 0.12]) box(V, x0 - 0.15, H, z, w + 0.3, 0.2, 0.09, "planks", WOOD);
    if (!e.rim) {
      const n = Math.max(2, Math.min(14, Math.round(w / Math.max(0.4, e.gap || e.beams || 0.6))));
      for (let i = 0; i <= n; i++)
        box(V, x0 + (w * i) / n - 0.03, H + 0.2, y0 - 0.2, 0.06, 0.12, d + 0.4, "planks", WOOD);
    }
    if (e.vines) {
      tiled(
        V(x0 - 0.2, H + 0.38, y1 + 0.2),
        V(x1 + 0.2, H + 0.38, y1 + 0.2),
        V(x1 + 0.2, H + 0.38, y0 - 0.2),
        V(x0 - 0.2, H + 0.38, y0 - 0.2),
        [0, 1, 0],
        "vine",
        W,
        2,
      );
      for (const [z, s] of [
        [y0 - 0.2, -1],
        [y1 + 0.2, 1],
      ])
        tiled(
          V(x0 - 0.2, H - 0.2, z),
          V(x1 + 0.2, H - 0.2, z),
          V(x1 + 0.2, H + 0.4, z),
          V(x0 - 0.2, H + 0.4, z),
          V.n(0, 0, s),
          "vine",
          W,
          2,
          0,
        );
    }
  }
  if (e.kind === "awning") {
    const [dx, dy] = e.dir;
    const near = dy ? (dy > 0 ? y0 : y1) : dx > 0 ? x0 : x1;
    const far = dy ? (dy > 0 ? y1 : y0) : dx > 0 ? x1 : x0;
    const q = dy
      ? [V(x0 + 0.4, 2.74, far), V(x1 - 0.4, 2.74, far), V(x1, 2.86, near), V(x0, 2.86, near)]
      : [V(far, 2.74, y0 + 0.4), V(far, 2.74, y1 - 0.4), V(near, 2.86, y1), V(near, 2.86, y0)];
    tiled(...q, [0, 1, 0], "sheet", [1.05, 1.04, 0.98], 1.6, 0);
  }
  if (e.kind === "lean_to") {
    const east = e.high === "e";
    const [hl, hr] = east ? [e.h_low, e.h_high] : [e.h_high, e.h_low];
    box(V, x0, -0.3, y0, w, 0.35, d, "concrete");
    const col = e.post ? WOOD : [0.3, 0.56, 0.68];
    const px = east ? x0 + 0.15 : x1 - 0.15;
    for (let i = 0; i < e.posts; i++)
      box(
        V,
        px - 0.04,
        0,
        y0 + 0.1 + ((d - 0.2) * i) / (e.posts - 1) - 0.04,
        0.08,
        Math.min(hl, hr),
        0.08,
        "plain",
        col,
      );
    tiled(
      V(x0 - 0.15, hl + 0.03, y1 + 0.15),
      V(x1 + 0.1, hr + 0.03, y1 + 0.15),
      V(x1 + 0.1, hr + 0.03, y0 - 0.15),
      V(x0 - 0.15, hl + 0.03, y0 - 0.15),
      [0, 1, 0],
      "sheet",
      W,
      2.4,
    );
  }
  if (e.kind === "shed") {
    box(V, x0, -0.35, y0, w, e.h + 0.35, d, "shut", [0.78, 0.74, 0.7]);
    const m = (x0 + x1) / 2;
    for (const [x, s] of [
      [x0 - 0.08, -1],
      [x1 + 0.08, 1],
    ])
      face(
        V(x, e.h, y0 - 0.08),
        V(x, e.h, y1 + 0.08),
        V(m, e.h + 0.36, y1 + 0.08),
        V(m, e.h + 0.36, y0 - 0.08),
        V.n(s * 0.3, 1, 0),
        "plain",
        [0.4, 0.4, 0.42],
      );
  }
  if (e.kind === "ladder") {
    const [ax, ay] = e.at;
    const [ox, oy] = e.out;
    const L = (u, y) => V(ax - oy * u + ox * 0.05, y, ay + ox * u + oy * 0.05);
    for (const u of [-0.22, 0.22]) bar(L(u, 0), L(u, e.h), 0.05, STEEL);
    for (let y = 0.28; y < e.h - 0.1; y += 0.28) bar(L(-0.2, y), L(0.2, y), 0.035, STEEL);
  }
  if (e.kind === "steps") {
    const [ax, ay] = e.at;
    const [dx, dy] = e.dir;
    const n = Math.max(1, Math.round(F0 / 0.17));
    for (let i = 0; i < n; i++) {
      const q = e.d * (1 - i / n);
      const y = (F0 * (i + 1)) / n;
      if (dx) box(V, Math.min(ax, ax + dx * q), -0.3, ay - e.w / 2, q, y + 0.3, e.w, "concrete");
      else box(V, ax - e.w / 2, -0.3, Math.min(ay, ay + dy * q), e.w, y + 0.3, q, "concrete");
    }
  }
}

/** Height of a roof of a house at a place of its plan. */
/** What a roof really covers, its overhangs counted: [x0, y0, x1, y1] in the plan of its house. */
export function roofSpan(r) {
  const [x0, y0, x1, y1] = r.rect;
  const over = r.overhang ?? 0.45;
  const [dx, dy] = r.down || [0, 0];
  const at = (d) => (d > 0 ? (r.ov_down ?? over) : d < 0 ? (r.ov_up ?? over) : over);
  return [x0 - at(-dx), y0 - at(-dy), x1 + at(dx), y1 + at(dy)];
}
export function roofTop(h, r, x, y) {
  const [x0, y0, x1, y1] = r.rect;
  const base = h.floor + (r.h || h.high);
  if (r.down) {
    const up = r.down[0]
      ? (r.down[0] > 0 ? x1 - x : x - x0) / (x1 - x0)
      : (r.down[1] > 0 ? y1 - y : y - y0) / (y1 - y0);
    return h.floor + r.low + r.rise * up + 0.12;
  }
  if (r.type === "gable") {
    const [q, a, b] = r.ridge === "x" ? [y, y0, y1] : [x, x0, x1];
    return base + ((b - a) / 2 - Math.abs(q - (a + b) / 2)) * Math.tan((r.pitch * Math.PI) / 180) + 0.13;
  }
  return base + (r.type === "arc" ? r.rise : 0.22);
}
/** A solar water heater, as on every roof here: a panel or two that lean to the south, and the white drum behind them. F: x = east, z = south. */
export function heater({ face, box, bar, disc }, F, two = false) {
  const n = two ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 1.05;
    const P = (u, v) => F(x + u * 0.48, 0.12 + v * 0.92, 0.75 - v * 1.15);
    face(P(-1, 0), P(1, 0), P(1, 1), P(-1, 1), F.n(0, 0.78, 0.62), "solar");
    face(P(-1, 0), P(1, 0), P(1, 1), P(-1, 1), F.n(0, -0.78, -0.62), "plain", STEEL);
  }
  const w = n * 0.52;
  for (const x of [-w, w]) {
    bar(F(x, -0.05, 0.75), F(x, 0.14, 0.75), 0.04, STEEL);
    bar(F(x, -0.05, -0.75), F(x, 1.05, -0.75), 0.04, STEEL);
    bar(F(x, 1.0, -0.4), F(x, 1.0, -0.95), 0.04, STEEL);
  }
  // the drum lies along the panels
  const [R, Y, Z, L] = [0.27, 1.3, -0.68, 0.62];
  const white = [0.96, 0.96, 0.94];
  for (let i = 0; i < 12; i++) {
    const [a, b] = [(i / 12) * 6.2832, ((i + 1) / 12) * 6.2832];
    const P = (x, t) => F(x, Y + Math.sin(t) * R, Z + Math.cos(t) * R);
    const m = (a + b) / 2;
    face(P(-L, a), P(L, a), P(L, b), P(-L, b), F.n(0, Math.sin(m), Math.cos(m)), "plain", white);
    for (const e of [-1, 1])
      face(P(e * L, a), P(e * L, b), F(e * L, Y, Z), F(e * L, Y, Z), F.n(e, 0, 0), "plain", [0.8, 0.8, 0.78]);
  }
  for (const x of [-0.4, 0.4]) bar(F(x, 1.05, -0.4), F(x, Y - 0.2, Z), 0.03, [0.5, 0.3, 0.2]);
}
/** The roofs of a house that carry one, and where: [x, y of the plan, height, two panels]. */
export const heaters = (h) =>
  h.roofs
    .filter((r) => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]) > 24 && r.type !== "arc")
    .map((r, i) => {
      const [x0, y0, x1, y1] = r.rect;
      const u = i % 2 ? 0.3 : 0.68;
      const [x, y] = x1 - x0 > y1 - y0 ? [x0 + (x1 - x0) * u, (y0 + y1) / 2] : [(x0 + x1) / 2, y0 + (y1 - y0) * u];
      return [x, y, roofTop(h, r, x, y), i % 2 === 0];
    });
