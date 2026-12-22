// Givat Haviva and Kibbutz Nevo as they are: every building, fence, walk and tree at its place, from places/giva.js. The looks of the known buildings
// (Moreshet, the dining hall, the library, the water tower …) follow the owner's photos and descriptions, by way of the haviva-world project.
// Everything is written in the metres of the place (x = east, z = south, y = up from the ground there); emit() turns it into the kart's.
import { rgb } from "../engine/gl.js";
import { cornersOf, placeFrame, planOf, within } from "../race/place.js";
import { uvOf } from "./givasheet.js";

const W = [1, 1, 1];
const CREAM = [0.97, 0.9, 0.76];
const COLOR = {
  plaster_cream: CREAM,
  plaster_yellow: [0.97, 0.87, 0.58],
  plaster_pink: [0.9, 0.61, 0.55],
  plaster_green: [0.63, 0.68, 0.35],
  plaster_tan: [0.92, 0.76, 0.56],
  plaster_ext: [0.95, 0.9, 0.8],
};
const DARK = [0.08, 0.09, 0.1];
const STEEL = [0.62, 0.65, 0.66];
const WOOD = [0.5, 0.36, 0.23];
const SUNLIT = 0.9; // the evening sun is strong: white paint is not to burn out
const ZINC = [0.7, 0.73, 0.75];
const RED = [0.42, 0.17, 0.13];
const hyp = Math.hypot;
const dice = (i, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function buildGiva(c, G) {
  const { R, T, home, nearest, grow, level, shade } = c;
  const { to } = placeFrame(G);
  let mb = null; // the mesh that is being written

  // ---------- drawing ----------
  const emit = (p, n, col, u, v) => {
    const [x, z] = to([p[0], p[2]]);
    mb.v.push({ p: [x, p[1], z], n: [-n[0], n[1], -n[2]], c: col === W ? W : col.map((q) => q * SUNLIT), u: [u, v] });
  };
  /** A face with corners a (low left), b (low right), c (high right), d (high left) as one looks at it, wearing a cell of the sheet. */
  const face = (a, b, e, d, n, cell, col = W) => {
    const [u0, v0, u1, v1] = uvOf(cell);
    const V = [
      [a, u0, v1],
      [b, u1, v1],
      [e, u1, v0],
      [a, u0, v1],
      [e, u1, v0],
      [d, u0, v0],
    ];
    for (const [p, u, v] of V) emit(p, n, col, u, v);
  };
  /** The same, repeated so that one picture is about `size` metres wide and high (0 = never repeated that way). */
  const tiled = (a, b, e, d, n, cell, col, size, high = size) => {
    const l = hyp(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = hyp(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const [nu, nv] = [size ? Math.max(1, Math.round(l / size)) : 1, high ? Math.max(1, Math.round(h / high)) : 1];
    const at = (u, v) => a.map((_, k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + e[k] * u) * v);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++)
        face(
          at(i / nu, j / nv),
          at((i + 1) / nu, j / nv),
          at((i + 1) / nu, (j + 1) / nv),
          at(i / nu, (j + 1) / nv),
          n,
          cell,
          col,
        );
  };
  const tri = (a, b, e, n, cell, col = W) => {
    const [u0, v0, u1, v1] = uvOf(cell);
    emit(a, n, col, u0, v1);
    emit(b, n, col, u1, v1);
    emit(e, n, col, (u0 + u1) / 2, v0);
  };
  /** A frame of its own: x along a wall from its left end, y up, z out of it. */
  const frame = (p, q, y = 0) => {
    const l = hyp(q[0] - p[0], q[1] - p[1]) || 1;
    const d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const F = (x, h, z) => [p[0] + d[0] * x - d[1] * z, y + h, p[1] + d[1] * x + d[0] * z];
    F.l = l;
    F.n = (x, h, z) => [d[0] * x - d[1] * z, h, d[1] * x + d[0] * z];
    return F;
  };
  /** A frame at a middle, turned: x and z along its sides. */
  const spin = (at, rot = 0, y = 0) => {
    const P = planOf({ at, rot });
    const F = (x, h, z) => {
      const [a, b] = P(x, z);
      return [a, y + h, b];
    };
    const o = P(0, 0);
    F.n = (x, h, z) => {
      const [a, b] = P(x, z);
      return [a - o[0], h, b - o[1]];
    };
    return F;
  };
  /** A box from its least corner. Its underside only where one can see it. */
  const box = (F, x, y, z, w, h, d, cell = "plain", col = W, size = 0, top = cell) => {
    const [X, Y, Z] = [x + w, y + h, z + d];
    tiled(F(x, y, Z), F(X, y, Z), F(X, Y, Z), F(x, Y, Z), F.n(0, 0, 1), cell, col, size);
    tiled(F(X, y, z), F(x, y, z), F(x, Y, z), F(X, Y, z), F.n(0, 0, -1), cell, col, size);
    tiled(F(X, y, Z), F(X, y, z), F(X, Y, z), F(X, Y, Z), F.n(1, 0, 0), cell, col, size);
    tiled(F(x, y, z), F(x, y, Z), F(x, Y, Z), F(x, Y, z), F.n(-1, 0, 0), cell, col, size);
    tiled(F(x, Y, Z), F(X, Y, Z), F(X, Y, z), F(x, Y, z), [0, 1, 0], top, col, size);
    if (y > 1.4)
      face(
        F(x, y, z),
        F(X, y, z),
        F(X, y, Z),
        F(x, y, Z),
        [0, -1, 0],
        cell,
        col.map((v) => v * 0.8),
      );
  };
  /** A flat thing on a wall. */
  const on = (F, x, y, w, h, cell, col = W, z = 0.04) =>
    face(F(x, y, z), F(x + w, y, z), F(x + w, y + h, z), F(x, y + h, z), F.n(0, 0, 1), cell, col);
  const text = (F, name, x, y, high, z = 0.06, wide = high * 6) =>
    on(F, x - wide / 2, y - high * 0.7, wide, high * 1.4, "name:" + name, W, z);
  /** A thin bar between two points. */
  const bar = (a, b, w, col, cell = "plain") => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = hyp(...d) || 1;
    const flat = hyp(d[0], d[2]);
    const s = flat > 0.01 * l ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0];
    const u = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l];
    const P = (p, i, j) => p.map((v, k) => v + (s[k] * i + u[k] * j) * (w / 2));
    for (const [i, j, I, J, n] of [
      [-1, -1, 1, -1, u.map((v) => -v)],
      [1, 1, -1, 1, u],
      [1, -1, 1, 1, s],
      [-1, 1, -1, -1, s.map((v) => -v)],
    ])
      face(P(a, i, j), P(b, i, j), P(b, I, J), P(a, I, J), n, cell, col);
  };
  /** A round wall: from angle a0 to a1, r outside. */
  const arc = (at, r, y0, y1, n, cell, col = W, a0 = 0, a1 = 6.28319, r1 = r) => {
    for (let i = 0; i < n; i++) {
      const [A, B] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const P = (a, y, q) => [at[0] + Math.cos(a) * q, y, at[1] + Math.sin(a) * q];
      const m = (A + B) / 2;
      face(
        P(B, y0, r),
        P(A, y0, r),
        P(A, y1, r1),
        P(B, y1, r1),
        [Math.cos(m), (r - r1) / Math.max(0.1, y1 - y0) / 2, Math.sin(m)],
        cell,
        col,
      );
    }
  };
  const disc = (at, r, y, n, cell, col = W, up = 1, r0 = 0, a0 = 0, a1 = 6.28319) => {
    for (let i = 0; i < n; i++) {
      const [A, B] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const P = (a, q) => [at[0] + Math.cos(a) * q, y, at[1] + Math.sin(a) * q];
      face(P(A, r), P(B, r), P(B, r0), P(A, r0), [0, up, 0], cell, col);
    }
  };
  const mean = (L) => [0, 1].map((k) => L.reduce((s, p) => s + p[k], 0) / L.length);
  /** What f draws stands level on the ground of one place; sink = how far the ground falls away under it. */
  const stand = (at, r, f, pts = []) => {
    const [x, z] = to(at);
    const m = home(x, z);
    mb = m.giva;
    const here = R.groundAt(x, z);
    const low = Math.min(here, ...pts.map((p) => R.groundAt(...to(p))));
    level(mb, x, z, () => f(here - low + 0.35));
    if (r && nearest(x, z).d < 200) shade(m.dark, x, z, r * 1.5, r * 1.25, r * 0.7);
  };

  // ---------- plain buildings of the campus ----------
  // colour, one window every …, its width, height and sill, its picture
  const LOOKS = {
    white: [[0.98, 0.97, 0.93], 3.8, 1.7, 1.3, 1, "win"],
    cream: [CREAM, 4.4, 2.6, 2.3, 0.15, "slider"],
    strip: [COLOR.plaster_tan, 6, 5.2, 0.9, 1.7, "strip"],
    upper: [[0.98, 0.97, 0.93], 3.4, 0.9, 0.75, 1.35, "win"],
    small: [[0.95, 0.93, 0.88], 3, 0.7, 0.8, 1.5, "strip"],
  };
  const PLAIN = [
    [0.96, 0.9, 0.79],
    [0.97, 0.95, 0.88],
    [0.94, 0.84, 0.69],
    [0.96, 0.89, 0.8],
  ];
  const sizeOf = (L) =>
    L.reduce((s, p, i) => s + p[0] * L[(i + 1) % L.length][1] - L[(i + 1) % L.length][0] * p[1], 0) / 2;
  /** The walls of an outline as frames, each seen from outside. */
  const wallsOf = (pts) => {
    const L = sizeOf(pts) > 0 ? [...pts].reverse() : pts; // so that z points out of the house
    return L.map((p, i) => frame(p, L[(i + 1) % L.length])).filter((F) => F.l > 0.2);
  };
  /** The smallest rectangle round an outline: middle, long axis, length, width, and how much of it is filled. */
  const boxOf = (L) => {
    let best = null;
    for (let i = 0; i < L.length; i++) {
      const [p, q] = [L[i], L[(i + 1) % L.length]];
      const l = hyp(q[0] - p[0], q[1] - p[1]);
      if (l < 0.3) continue;
      const a = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const U = L.map((v) => v[0] * a[0] + v[1] * a[1]);
      const V = L.map((v) => v[1] * a[0] - v[0] * a[1]);
      const [u0, u1, v0, v1] = [Math.min(...U), Math.max(...U), Math.min(...V), Math.max(...V)];
      const s = (u1 - u0) * (v1 - v0);
      if (!best || s < best.s) best = { s, a, l: u1 - u0, w: v1 - v0, u: (u0 + u1) / 2, v: (v0 + v1) / 2 };
    }
    const { a, u, v } = best;
    const at = [a[0] * u - a[1] * v, a[1] * u + a[0] * v];
    const o = best.w > best.l ? { a: [-a[1], a[0]], l: best.w, w: best.l } : { a, l: best.l, w: best.w };
    return { at, ...o, fill: Math.abs(sizeOf(L)) / best.s };
  };
  /** A pitched roof: ridge along a, eaves at height y; hip = its ends slope too. */
  const pitched = ({ at, a, l, w }, y, deg, cell, wall, hip = false, over = 0.5) => {
    const t = Math.tan((deg * Math.PI) / 180);
    const F = (u, h, v) => [at[0] + a[0] * u - a[1] * v, y + h, at[1] + a[1] * u + a[0] * v];
    const n = (u, h, v) => [a[0] * u - a[1] * v, h, a[1] * u + a[0] * v];
    const [L, B, rise] = [l / 2 + over, w / 2 + over, (w / 2) * t];
    const cut = hip ? B : 0;
    for (const e of [1, -1]) {
      const q = [
        F(-L * e, -over * t, B * e),
        F(L * e, -over * t, B * e),
        F((L - cut) * e, rise, 0),
        F(-(L - cut) * e, rise, 0),
      ];
      tiled(...q, n(0, 0.9, 0.4 * e), cell, cell === "tiles" ? [0.86, 0.76, 0.72] : ZINC, 5, 4);
      if (hip)
        tri(
          F(L * e, -over * t, B * e),
          F(L * e, -over * t, -B * e),
          F((L - cut) * e, rise, 0),
          n(0.4 * e, 0.9, 0),
          cell,
          [0.86, 0.76, 0.72],
        );
      else
        tri(
          F((l / 2) * e, 0, (w / 2) * e),
          F((l / 2) * e, 0, (-w / 2) * e),
          F((l / 2) * e, rise, 0),
          n(e, 0, 0),
          "plaster",
          wall,
        );
    }
    return rise;
  };
  const cap = (pts, y, cell, col = W) => {
    const L = sizeOf(pts) > 0 ? pts : [...pts].reverse();
    const I = c.ears(L);
    const B = boxOf(pts);
    const [u0, v0, u1, v1] = uvOf(cell);
    const uv = (p) => {
      const d = [p[0] - B.at[0], p[1] - B.at[1]];
      return [0.5 + (d[0] * B.a[0] + d[1] * B.a[1]) / B.l, 0.5 + (d[1] * B.a[0] - d[0] * B.a[1]) / B.w].map((v) =>
        Math.max(0, Math.min(1, v)),
      );
    };
    for (const i of I) {
      const [u, v] = uv(L[i]);
      emit([L[i][0], y, L[i][1]], [0, 1, 0], col, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v);
    }
  };
  /** Rows of solar panels leaning south, all over a roof. */
  const panels = (pts, heightAt) => {
    const B = boxOf(pts);
    let ax = Math.abs(B.a[0]) > Math.abs(B.a[1]) ? B.a : [-B.a[1], B.a[0]];
    if (ax[0] < 0) ax = ax.map((v) => -v);
    const ay = [-ax[1], ax[0]];
    const reach = Math.max(B.l, B.w) / 2;
    // side by side they are drawn as one long table
    for (let v = -reach + 2; v < reach; v += 3.4) {
      let from = null;
      const end = (u) => {
        if (from === null || u - from < 2) return void (from = null);
        const P = (s, o, h) => {
          const p = [B.at[0] + ax[0] * s + ay[0] * o, B.at[1] + ax[1] * s + ay[1] * o];
          return [p[0], heightAt(B.at[0] + ay[0] * v, B.at[1] + ay[1] * v, p) + h, p[1]];
        };
        tiled(
          P(from, v + 1, 0.65),
          P(u, v + 1, 0.65),
          P(u, v - 1, 1.2),
          P(from, v - 1, 1.2),
          [ay[0] * 0.25, 0.97, ay[1] * 0.25],
          "solar",
          W,
          2.1,
          0,
        );
        for (const s of [from + 0.3, u - 0.3]) bar(P(s, v - 0.9, 0), P(s, v - 0.9, 1.15), 0.06, STEEL);
        from = null;
      };
      for (let u = -reach; u <= reach; u += 2.1) {
        const ok = [-1.2, 1.2].every((o) =>
          within([B.at[0] + ax[0] * u + ay[0] * (v + o), B.at[1] + ax[1] * u + ay[1] * (v + o)], pts),
        );
        if (ok && from === null) from = u;
        else if (!ok) end(u - 2.1);
      }
      end(reach);
    }
  };
  const facade = (F, sink, high, col, opt) => {
    tiled(
      F(0, -sink, 0),
      F(F.l, -sink, 0),
      F(F.l, high, 0),
      F(0, high, 0),
      F.n(0, 0, 1),
      opt?.skin || "plaster",
      col,
      9,
      0,
    );
    if (!opt || F.l < 2.2) return;
    const { look, storey, floors, seed } = opt;
    const [, every, w, h, sill, cell] = look;
    const n = Math.max(1, Math.round(F.l / every));
    for (let f = 0; f < floors; f++)
      for (let i = 0; i < n; i++) {
        const r = dice(seed + i * 5, f + Math.round(F.l));
        if (r < 0.12 && cell === "win") continue;
        const wide = Math.min(w, (F.l / n) * 0.86);
        const x = ((i + 0.5) * F.l) / n - wide / 2;
        const y = f * storey + sill;
        on(F, x, y, wide, Math.min(h, storey - sill - 0.25), cell === "win" && r < 0.4 ? "half" : cell);
        if (cell === "win" && r > 0.86) box(F, x + wide + 0.15, y - 0.1, 0, 0.8, 0.55, 0.32, "ac");
      }
  };
  const FRONT = {}; // by map number: what stands before a building that people know
  function building(b) {
    const area = Math.abs(sizeOf(b.pts));
    const at = mean(b.pts);
    const seed = b.id % 9973;
    const floors = b.levels || (area > 700 ? 2 : 1);
    const storey = b.annex ? 2.9 : b.storey || (area < 150 ? 3.3 : 3.8);
    const high = b.annex ? 3.05 : floors * storey + 0.3;
    const look = LOOKS[b.look] || [PLAIN[seed % 4], storey > 3.5 ? 3.8 : 3.3, 1.7, 1.3, 1, "win"];
    const col = look[0];
    stand(
      at,
      Math.sqrt(area) * 0.8,
      (sink) => {
        const walls = wallsOf(b.pts);
        walls.forEach((F, i) => facade(F, sink, high, col, { look, storey, floors, seed: seed + i * 31 }));
        const B = boxOf(b.pts);
        const flat = !(b.roof === "tiles" && !b.gables);
        if (!flat) pitched(B, high, 21, "tiles", col);
        else {
          cap(b.pts, high, "flat");
          if (!b.gables)
            for (const F of walls)
              box(
                F,
                0,
                high,
                -0.22,
                F.l,
                0.5,
                0.22,
                "plaster",
                col.map((v) => v * 0.98),
              );
          for (const g of b.gables || [])
            pitched(
              { at: [g[0], g[1]], a: [g[2], g[3]], l: g[4], w: g[5] },
              high,
              g[6],
              g[7] === "roof_tiles" ? "tiles" : "sheet",
              col,
            );
        }
        if (b.solar) panels(b.pts, () => high);
        else if (flat && !b.gables && !b.annex) {
          // drums and boxes, as on every flat roof here
          for (let k = 0; k < Math.min(3, Math.ceil(area / 260)); k++) {
            const S = spin(
              [at[0] + (dice(seed, k) - 0.5) * B.w * 0.5, at[1] + (dice(seed, k + 9) - 0.5) * B.w * 0.5],
              8,
            );
            face(
              S(-1.1, high + 0.2, 1),
              S(1.1, high + 0.2, 1),
              S(1.1, high + 1, -0.3),
              S(-1.1, high + 1, -0.3),
              S.n(0, 0.8, 0.5),
              "solar",
            );
            box(S, -0.8, high + 1, -0.85, 1.6, 0.55, 0.55, "plain", [0.95, 0.95, 0.93]);
            box(S, -0.05, high, -0.6, 0.1, 1, 0.1, "plain", STEEL);
          }
        }
        if (b.door !== undefined) {
          const [p, q] = [b.pts[b.door], b.pts[(b.door + 1) % b.pts.length]];
          let F = frame(p, q);
          const o = F(F.l / 2, 0, 1);
          if (within([o[0], o[2]], b.pts)) F = frame(q, p);
          on(F, F.l / 2 - 0.5, 0, 1, 2.1, "door", [0.27, 0.38, 0.45], 0.06);
          box(F, F.l / 2 - 0.75, -0.3, 0, 1.5, 0.35, 1, "concrete");
        }
        FRONT[b.id]?.(b, sink, high);
      },
      b.pts,
    );
  }

  // ---------- pieces that the fronts share ----------
  const WHITE = [0.95, 0.94, 0.9];
  const doors = (F, x, w, h, n, y = 0) => {
    on(F, x, y, w, h, "glass", [0.55, 0.6, 0.62], 0.05);
    for (let i = 0; i <= n; i++) box(F, x + (w * i) / n - 0.04, y, 0.05, 0.08, h, 0.06, "plain", [0.85, 0.86, 0.85]);
    box(F, x, y + h * 0.78, 0.05, w, 0.07, 0.06, "plain", [0.85, 0.86, 0.85]);
  };
  const column = (F, x, z, h, w, col, plaque = -1) => {
    box(F, x - w / 2, -0.4, z - w / 2, w, h + 0.4, w, "plaster", col);
    box(F, x - w / 2 - 0.08, -0.4, z - w / 2 - 0.08, w + 0.16, 0.75, w + 0.16, "plaster", col);
    if (plaque >= 0)
      on(
        F,
        x - 0.21,
        1.35,
        0.42,
        0.62,
        "plain",
        [
          [0.35, 0.52, 0.68],
          [0.68, 0.62, 0.76],
          [0.55, 0.72, 0.65],
          [0.66, 0.64, 0.6],
        ][plaque % 4],
        z + w / 2 + 0.02,
      );
  };
  const statue = (F, x, z, k) => {
    box(F, x - 0.35, 0, z - 0.35, 0.7, 0.75, 0.7, "stone", [0.7, 0.68, 0.64]);
    box(F, x - 0.16, 0.75, z - 0.12, 0.3 + (k % 3) * 0.08, 0.75, 0.24, "plain", [0.14, 0.14, 0.13]);
  };
  const porch = (F, deep, n, steps) => {
    box(F, 0, -0.4, 0, F.l, 0.76, deep, "concrete");
    box(F, 0, 2.95, 0, F.l, 0.38, deep + 0.15, "plaster", WHITE);
    for (let i = 0; i < n; i++)
      box(F, 0.1 + ((F.l - 0.7) * i) / (n - 1), 0, deep - 0.7, 0.5, 3, 0.55, "plaster", WHITE);
    if (steps)
      for (let k = 0; k < 3; k++)
        box(F, 0, -0.4, deep + k * 0.38, F.l, 0.74 - k * 0.12, 0.39, "plain", [0.17, 0.16, 0.16]);
  };
  const moved = (b, p, q) => frame([p[0] + b.shift[0], p[1] + b.shift[1]], [q[0] + b.shift[0], q[1] + b.shift[1]]);

  // ---------- fronts that people know ----------
  // Moreshet on its court: an arcade of square columns with a gallery over it, the stairs up to it, sculptures between the columns
  FRONT[1514732394] = (b) => {
    const F = moved(b, [293.44, -69.42], [321.26, -72.54]);
    const L = F.l;
    const D = 2.7;
    box(F, 0, -0.4, 0, L, 0.45, D, "concrete");
    box(F, 0, 3.35, 0, L, 0.3, D, "plaster", CREAM);
    box(F, 6.4, 3.65, D - 0.22, L - 6.4, 0.95, 0.22, "plaster", CREAM);
    box(F, 0, 7, 0, L, 0.45, D + 0.1, "plaster", CREAM);
    for (let i = 0; i < 8; i++) column(F, 0.4 + ((L - 0.8) * i) / 7, D - 0.35, 7, 0.62, CREAM, i);
    for (let i = 0; i < 7; i++) if (i % 2 === 1 || i === 4) statue(F, 0.4 + ((L - 0.8) * (i + 0.5)) / 7, 1.5, i);
    for (let k = 0; k < 9; k++)
      box(F, 0.8 + (5.6 * k) / 9, 0, D, 5.6 / 9 + 0.02, (3.65 * (k + 1)) / 9, 1.3, "concrete");
  };
  FRONT[1514732396] = (b) => {
    const F = moved(b, [317.01, -52.74], [298.87, -48.7]);
    const L = F.l;
    box(F, 0, -0.4, 0, L, 0.45, 2.4, "concrete");
    box(F, 0, 3.05, 0, L, 1.5, 2.4, "plaster", CREAM);
    for (let i = 0; i < 6; i++) column(F, 0.45 + ((L - 0.9) * i) / 5, 1.95, 3.1, 0.85, CREAM, i + 1);
    // a street painted on the wall behind
    for (let x = 2, k = 0; x < 11; k++) {
      const w = Math.min(1.3 + dice(k, 5) * 0.9, 11.2 - x);
      on(
        F,
        x,
        0.25,
        w - 0.05,
        2.6,
        "plain",
        [
          [0.5, 0.26, 0.19],
          [0.6, 0.55, 0.46],
          [0.45, 0.42, 0.41],
        ][k % 3],
        0.05,
      );
      for (let r = 0; r < 3; r++)
        for (const u of [0.2, 0.6]) on(F, x + w * u, 0.45 + r * 0.8, w * 0.2, 0.5, "plain", DARK, 0.07);
      x += w;
    }
    doors(F, 13.3, 2.4, 2.4, 2);
  };
  // the Abba Kovner centre: three bays between square piers under a deep band with the name
  FRONT[1514732395] = (b) => {
    const F = moved(b, [273.95, -52.67], [276.76, -41.19]);
    const L = F.l;
    const D = 2.2;
    box(F, 0, -0.4, 0, L, 0.45, D + 0.5, "concrete");
    box(F, 0, 2.95, 0, L, 1.85, D, "plaster", CREAM);
    for (let i = 0; i < 4; i++) column(F, 0.55 + ((L - 1.1) * i) / 3, D - 0.5, 3, 1, CREAM);
    const bay = (L - 1.1) / 3;
    doors(F, 0.55 + bay + 0.5, bay - 1, 2.6, 4);
    on(F, 0.55 + bay * 2 + 0.5, 0.05, bay - 1, 2.8, "plain", DARK);
    text(F, "moreshet", L - 2.4, 4.25, 0.62, D + 0.05);
    text(F, "kovner", L - 2.9, 3.55, 0.5, D + 0.05, 4.6);
    box(F, L * 0.5 - 1.2, -0.42, D + 0.5, 2.4, 0.45, 9, "concrete");
  };
  // the cafeteria's porch, on its east side
  FRONT[1514732329] = (b) => {
    const e = [...b.pts]
      .sort((m, n) => n[0] - m[0])
      .slice(0, 2)
      .sort((m, n) => n[1] - m[1]);
    const F = frame(e[0], e[1]);
    porch(F, 3, 5, true);
    on(F, 0.2, 0.36, F.l - 0.4, 2.6, "plaster", WHITE, 0.05);
    for (const x of [1.2, 4.2, 12.6]) if (x + 1.5 < F.l) on(F, x, 1.25, 1.5, 1.2, "win", W, 0.08);
    doors(F, F.l * 0.55, 1.8, 2.4, 2, 0.36);
    box(F, F.l * 0.4, 3.25, 3.1, 4, 0.75, 0.06, "plain", [0.88, 0.91, 0.94]);
    text(F, "cafe", F.l * 0.4 + 2, 3.62, 0.5, 3.2, 3.4);
  };
  FRONT[1514732373] = (b) => {
    const F = frame(b.pts[2], b.pts[3]);
    box(F, F.l - 5.6, 7, 0.02, 4.8, 1.75, 0.06, "plain", WHITE);
    text(F, "mechina", F.l - 3.2, 7.9, 0.8, 0.12, 4.4);
  };
  // the first row of the northern houses: a corrugated porch on thin posts, a black door, a white double door
  FRONT[1514732383] =
    FRONT[1514732384] =
    FRONT[1514732385] =
      (b) => {
        const F = frame(b.pts[2], b.pts[3]);
        const L = F.l;
        on(F, 0.02, -0.3, L - 0.04, 3.2, "plaster", WHITE);
        box(F, 0, -0.5, 0, L, 0.54, 3.1, "concrete");
        const n = Math.max(2, Math.round(L / 3.1));
        for (let i = 0; i <= n; i++) box(F, 0.1 + ((L - 0.28) * i) / n, 0, 2.75, 0.08, 2.5, 0.08, "plain", WHITE);
        tiled(
          F(-0.15, 2.5, 3.2),
          F(L + 0.15, 2.5, 3.2),
          F(L + 0.15, 2.86, 0),
          F(-0.15, 2.86, 0),
          F.n(0, 1, 0.1),
          "sheet",
          ZINC,
          3,
          0,
        );
        on(F, L * 0.2, 0.04, 0.95, 2.1, "door", [0.12, 0.12, 0.13], 0.07);
        if (b.id === 1514732383)
          for (let k = 0; k < 6; k++)
            on(
              F,
              L * 0.47 - 1.5 + k * 0.5,
              0.4,
              0.5,
              1.4 + dice(k, 3) * 0.6,
              "plain",
              [
                [0.85, 0.4, 0.2],
                [0.2, 0.5, 0.6],
                [0.9, 0.75, 0.2],
                [0.45, 0.6, 0.25],
              ][k % 4],
              0.08,
            );
        else on(F, L * 0.4, 1, 1.2, 1.1, "win", W, 0.07);
        for (const k of [0, 1]) on(F, L * 0.68 + k * 0.86, 0.04, 0.84, 2.15, "door", [0.92, 0.92, 0.9], 0.07);
        for (const [x, y] of [
          [L * 0.33, 3.6],
          [L * 0.62, 3.6],
          [L * 0.9, 0.9],
        ])
          box(F, x, y, 0, 0.85, 0.6, 0.32, "ac");
      };

  // ---------- buildings that are no plain block ----------
  const wall = (F, l, y1, col, holes = [], sink = 0.6) => {
    F.l = l;
    tiled(F(0, -sink, 0), F(l, -sink, 0), F(l, y1, 0), F(0, y1, 0), F.n(0, 0, 1), "plaster", col, 9, 0);
    for (const [x, w, a, b, cell, tint] of holes)
      cell === "doors" ? doors(F, x, w, b - a, Math.max(2, Math.round(w / 0.9)), a) : on(F, x, a, w, b - a, cell, tint);
  };
  /** The four walls of a hall in its own frame: front along x, the house behind it. */
  const sides = (p, q, D) => {
    const F = frame(p, q);
    const P = (x, z) => {
      const v = F(x, 0, z);
      return [v[0], v[2]];
    };
    const L = F.l;
    return {
      F,
      L,
      front: F,
      right: frame(P(L, 0), P(L, -D)),
      back: frame(P(L, -D), P(0, -D)),
      left: frame(P(0, -D), P(0, 0)),
      roof: { at: P(L / 2, -D / 2), a: [(q[0] - p[0]) / L, (q[1] - p[1]) / L], l: L, w: D },
    };
  };
  const HALL = {
    // the dining hall: a tiled roof, solar panels on its southern side, a porch on the square north of it
    900010(b, s) {
      const [p, q] = b.pts;
      const S = sides(p, q, 15.3);
      const dark = (list) => list.map(([x, w, a, e]) => [x, w, a, e, "strip"]);
      wall(
        S.front,
        S.L,
        3.33,
        WHITE,
        [
          ...dark([
            [2, 3.3, 1.1, 2.7],
            [6.2, 3.3, 1.1, 2.7],
          ]),
          [12.2, 2.8, 0.36, 2.86, "doors"],
        ],
        s,
      );
      wall(
        S.left,
        15.3,
        3.33,
        WHITE,
        dark([
          [1.2, 3.4, 1.2, 2.5],
          [5.95, 3.4, 1.2, 2.5],
          [10.7, 3.4, 1.2, 2.5],
        ]),
        s,
      );
      wall(S.right, 15.3, 3.33, WHITE, [[2.6, 1, 0.36, 2.5, "door", [0.7, 0.72, 0.72]]], s);
      wall(
        S.back,
        S.L,
        3.33,
        WHITE,
        dark([
          [2.2, 3.4, 1.2, 2.6],
          [6.8, 3.4, 1.2, 2.6],
          [15.4, 3.4, 1.2, 2.6],
        ]),
        s,
      );
      pitched({ ...S.roof }, 3.33, 22, "tiles", WHITE);
      porch(S.F, 3.4, 6, true);
      text(S.F, "dining", 13.6, 3.12, 0.3, 3.6, 2.2);
    },
    // the shared art centre: a white gable towards the road, a glazed door behind white grilles, a yard of pale stones with citrus in blue tubs
    900011(b, s) {
      const [p, q] = b.pts;
      const S = sides(p, q, 37.9);
      const { F, L } = S;
      const M = L / 2;
      wall(
        S.front,
        L,
        4.7,
        WHITE,
        [
          [2.2, 1.7, 1.1, 2.45, "win"],
          [M - 1.7, 3.4, 0.06, 2.86, "doors"],
          [L - 4, 1.7, 1.1, 2.45, "win"],
        ],
        s,
      );
      const high = Array.from({ length: 8 }, (_, k) => [2.6 + k * 4.3, 2.2, 2.6, 3.6, "win"]);
      wall(S.left, 37.9, 4.7, WHITE, high, s);
      wall(S.right, 37.9, 4.7, WHITE, high, s);
      wall(S.back, L, 4.7, WHITE, [[4, 1.1, 0.06, 2.3, "door", STEEL]], s);
      pitched({ at: S.roof.at, a: [-S.roof.a[1], S.roof.a[0]], l: 37.9, w: L }, 4.7, 9, "sheet", WHITE);
      for (const x of [M - 3.7, M + 1.75])
        for (let i = 0; i < 9; i++) box(F, x + i * 0.23, 0.15, 0.12, 0.04, 2.75, 0.04, "plain", [0.95, 0.94, 0.9]);
      box(F, M - 2.2, 3.2, 0.07, 4.4, 1.35, 0.05, "plain", [0.88, 0.9, 0.93]);
      text(F, "art", M + 0.3, 4.15, 0.34, 0.16, 3.4);
      text(F, "gallery", M + 0.3, 3.65, 0.3, 0.16, 3.4);
      for (const [x, y, col] of [
        [-1.95, 0.1, [0.85, 0.68, 0.34]],
        [-1.6, 0.45, [0.78, 0.24, 0.2]],
      ])
        on(F, M + x, 3.35 + y, 0.32, 0.4, "plain", col, 0.16);
      box(F, M - 1.3, -0.35, 0.1, 2.6, 0.39, 10.5, "concrete");
      for (const [x0, x1] of [
        [0.4, M - 1.7],
        [M + 1.7, L - 0.4],
      ])
        box(F, x0, -0.35, 0.8, x1 - x0, 0.37, 9, "stone", [1.05, 1, 0.92], 2.5);
      for (const [x, z] of [
        [2, 3],
        [4.4, 2.6],
        [2.6, 5.8],
        [5.4, 5.2],
        [1.8, 8.4],
        [4.6, 8.2],
      ]) {
        const v = F(x, 0, z);
        arc([v[0], v[2]], 0.55, 0, 0.6, 9, "plain", [0.12, 0.4, 0.62], 0, 6.28319, 0.62);
        TUB.push([v[0], v[2]]);
      }
      box(F, L - 7, 0, 0.3, 5.6, 0.45, 0.45, "concrete");
    },
    // the hall beside the library
    900012(b, s) {
      for (const F of wallsOf(b.pts)) {
        const l = F.l;
        const [m] = [F(l / 2, 0, 0)];
        const front = Math.abs(m[0] - 193.5 - b.shift[0]) < 4 && m[2] > -56;
        wall(
          F,
          l,
          4.75,
          WHITE,
          front ? [[l / 2 - 1.3, 2.6, 0.05, 2.6, "doors"]] : l > 3.5 ? [[0.7, l - 1.4, 2.3, 3.2, "strip"]] : [],
          s,
        );
      }
      cap(b.pts, 4.4, "flat");
    },
    // Yad Yaari: rough ochre plaster, long low windows, the top storey standing out over a slit of glass
    1514732370(b, s) {
      const [x, z] = b.shift;
      const S = sides([252.04 + x, -125.27 + z], [258.35 + x, -78.8 + z], 19.65);
      const TAN = COLOR.plaster_tan;
      const row = (n, step, w) => Array.from({ length: n }, (_, k) => [1.6 + k * step, w, 3.9, 4.9, "strip"]);
      wall(S.front, S.L, 6.3, TAN, [...row(13, 3.45, 2.4), [22.8, 2.4, 0.02, 2.4, "doors"]], s);
      wall(S.back, S.L, 6.3, TAN, row(12, 3.8, 2.6), s);
      for (const F of [S.left, S.right])
        wall(
          F,
          19.65,
          9.6,
          TAN,
          [
            [2, 2.6, 3.9, 4.9, "strip"],
            [8.4, 2.6, 3.9, 4.9, "strip"],
            [14.8, 2.6, 3.9, 4.9, "strip"],
          ],
          s,
        );
      for (const F of [S.front, S.back]) {
        tiled(F(0, 6.55, 0.2), F(S.L, 6.55, 0.2), F(S.L, 7.3, 0.2), F(0, 7.3, 0.2), F.n(0, 0, 1), "strip", W, 5, 0);
        box(F, 0, 6.3, 0, S.L, 0.25, 0.6, "plaster", TAN, 9);
        box(F, 0, 7.3, 0, S.L, 2.3, 0.6, "plaster", TAN, 9);
      }
      cap(b.pts, 9.55, "flat");
      panels(b.pts, () => 9.5);
      box(S.F, 22.4, 2.55, 0, 3.2, 0.75, 0.55, "plain", [0.15, 0.15, 0.17]);
      text(S.F, "yaari", 24, 2.95, 0.5, 0.6, 2.6);
      for (const [u, v, r] of [
        [18.6, 5.2, 1.5],
        [16.2, 6.6, 1],
      ]) {
        const o = S.F(u, 0, v);
        arc([o[0], o[2]], r, -0.2, r * 1.25, 4, "concrete", W, 0.8, 7.08, 0.01);
      }
    },
    // the Golan hall: people of clay and plates of red and black clay on its front, concrete fins under the roof along the sides
    1514732357(b, s) {
      const [x, z] = b.shift;
      const at = ([p, q]) => [p + x, q + z];
      const E = 2.4;
      const F = frame(at([171.23, -26.76]), at([175.71, -41.91]));
      const L = F.l;
      for (const V of wallsOf(b.pts)) wall(V, V.l, 6.6, WHITE, [], s);
      cap(b.pts, 6.7, "flat");
      const bandOf = [
        [
          [134.88, -37.52],
          [171.23, -26.76],
        ],
        [
          [175.71, -41.91],
          [139.36, -52.65],
        ],
      ];
      for (const [p, q] of bandOf) {
        const V = frame(at(p), at(q));
        const [x0, x1] = p[0] < 150 ? [0, V.l - 8] : [8, V.l];
        tiled(
          V(x0, 5.85, 0.05),
          V(x1, 5.85, 0.05),
          V(x1, 6.6, 0.05),
          V(x0, 6.6, 0.05),
          V.n(0, 0, 1),
          "strip",
          W,
          4.6,
          0,
        );
        box(V, x0, 6.6, 0, x1 - x0, 0.33, 0.75, "plaster", WHITE);
        const n = Math.round((x1 - x0) / 2.3);
        for (let i = 0; i <= n; i++)
          box(V, x0 + ((x1 - x0 - 0.28) * i) / n, 5.45, 0, 0.28, 1.15, 0.62, "plaster", WHITE);
      }
      box(F, 0, E - 0.4, 0, 6, 4.9, 0.6, "plaster", WHITE);
      box(F, L - 6, E - 0.4, 0, 6, 4.9, 0.6, "plaster", WHITE);
      box(F, 6, E + 2.9, 0, L - 12, 1.6, 0.5, "plaster", WHITE);
      doors(F, 6, L - 12, 2.65, 4, E);
      // half of the picture on each side of the way in
      const [u0, v0, u1, v1] = uvOf("clay");
      const m = (u0 + u1) / 2;
      for (const [X, a, c2] of [
        [0.1, u0, m],
        [L - 5.9, m, u1],
      ]) {
        const q = [
          [X, 0, a, v1],
          [X + 5.8, 0, c2, v1],
          [X + 5.8, 4.3, c2, v0],
          [X, 0, a, v1],
          [X + 5.8, 4.3, c2, v0],
          [X, 4.3, a, v0],
        ];
        for (const [h, y, u, v] of q) emit(F(h, E - 0.2 + y, 0.63), F.n(0, 0, 1), W, u, v);
      }
      text(F, "golan", L / 2, E + 3.65, 0.55, 0.56, 3);
    },
  };
  const TUB = [];
  /** A hostel of the northern row: cream, a coloured band round its foot and over the door, folding shutters, a hipped roof of tiles. */
  function dorm(b, sink) {
    const n = b.pts.length;
    const [p, q] = [b.pts[2 % n], b.pts[3 % n]];
    const D = hyp(b.pts[2][0] - b.pts[1][0], b.pts[2][1] - b.pts[1][1]);
    const S = sides(p, q, D);
    const { F, L } = S;
    const col = rgb(parseInt(b.color.slice(1), 16));
    const k = L / 14.5;
    const X = (x, w) => (b.mirror ? L - x * k - w : x * k);
    const two = 5.8;
    const windows = (list, y) => list.flatMap((x) => [0, 2.9].map((h) => [x, 1.2, h + 1, h + y, "win"]));
    wall(
      S.front,
      L,
      two,
      CREAM,
      windows(
        [2.2, 5.1, 10.7, 13.1].map((x) => X(x - 0.6 / k, 1.2)),
        2.15,
      ),
      sink,
    );
    wall(
      S.back,
      L,
      two,
      CREAM,
      windows(
        [1.6, 5, 9.9, 13].map((x) => x * k - 0.5),
        2.15,
      ),
      sink,
    );
    wall(S.left, D, two, CREAM, [], sink);
    wall(S.right, D, two, CREAM, [], sink);
    for (const V of [S.front, S.back, S.left, S.right]) box(V, 0, -0.6, 0, V.l, 1.35, 0.03, "plaster", col);
    const e = X(7, 1.95);
    on(F, e, 0, 1.95, 2.3, "glass", [0.4, 0.43, 0.45], 0.05);
    box(F, e, 2.3, 0, 1.95, two - 2.3, 0.05, "plaster", col);
    for (const x of [2.2, 5.1, 10.7, 13.1])
      for (const y of [0, 2.9])
        for (const o of [-0.56, 1.22]) on(F, X(x - 0.6 / k, 1.2) + o, y + 0.96, 0.54, 1.23, "shut", W, 0.06);
    box(F, 0, -0.5, 0, L, 0.5, 3.2, "concrete");
    pitched({ ...S.roof }, two + 0.14, 24, "tiles", CREAM, true, 0.6);
  }
  /** White concrete: a round tank on four square legs tied by beams, the movement's name round its northern side. */
  function tower(b) {
    const F = spin(b.at, b.rot || 0);
    const r = b.r;
    const g = r * 0.64;
    for (const x of [-1, 1])
      for (const z of [-1, 1]) box(F, x * g - 0.31, -0.6, z * g - 0.31, 0.62, 5, 0.62, "plaster", WHITE);
    for (const h of [1.7, 4])
      for (const z of [-1, 1]) {
        box(F, -g, h, z * g - 0.21, g * 2, 0.38, 0.42, "plaster", WHITE);
        box(F, z * g - 0.21, h, -g, 0.42, 0.38, g * 2, "plaster", WHITE);
      }
    disc(b.at, r, 4.35, 28, "plaster", [0.7, 0.68, 0.64], -1);
    arc(b.at, r, 4.35, 9, 28, "plaster", WHITE);
    arc(b.at, r + 0.1, 8.95, 9.15, 28, "plaster", WHITE);
    disc(b.at, r + 0.1, 9.15, 28, "flat");
    // the name bends with the tank
    const [u0, v0, u1, v1] = uvOf("name:tower");
    const half = 0.72;
    for (let i = 0; i < 8; i++) {
      const A = [i, i + 1].map((k) => -Math.PI / 2 + half - (2 * half * k) / 8);
      const U = [i, i + 1].map((k) => u0 + ((u1 - u0) * k) / 8);
      const P = (a, y) => [b.at[0] + Math.cos(a) * (r + 0.04), y, b.at[1] + Math.sin(a) * (r + 0.04)];
      const n = [Math.cos((A[0] + A[1]) / 2), 0, Math.sin((A[0] + A[1]) / 2)];
      for (const [k, y, v] of [
        [0, 6.75, v1],
        [1, 6.75, v1],
        [1, 7.45, v0],
        [0, 6.75, v1],
        [1, 7.45, v0],
        [0, 7.45, v0],
      ])
        emit(P(A[k], y), n, W, U[k], v);
    }
    const E = [b.at[0], 7.95, b.at[1] - r - 0.05];
    for (let k = 0; k < 14; k++) {
      const [a, e] = [(k / 14) * 6.2832, ((k + 1) / 14) * 6.2832];
      tri(
        [E[0] + Math.cos(a) * 0.56, E[1] + Math.sin(a) * 0.56, E[2]],
        [E[0] + Math.cos(e) * 0.56, E[1] + Math.sin(e) * 0.56, E[2]],
        E,
        [0, 0, -1],
        "plain",
        [0.8, 0.5, 0.36],
      );
    }
  }
  /** The library: twelve-sided, white bands between strips of dark glass, a low ring round its southern half. */
  function library(b) {
    const c0 = b.at;
    const GL = [0.5, 0.56, 0.6];
    arc(c0, 6.65, 2.75, 10.2, 12, "glass", GL);
    for (const [y0, y1] of [
      [-0.6, 2.75],
      [3.35, 6.15],
      [6.6, 9.45],
      [9.8, 10.4],
    ])
      arc(c0, 6.9, y0, y1, 12, "plaster", WHITE);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.28319;
      bar(
        [c0[0] + Math.cos(a) * 6.8, 0, c0[1] + Math.sin(a) * 6.8],
        [c0[0] + Math.cos(a) * 6.8, 10.2, c0[1] + Math.sin(a) * 6.8],
        0.4,
        WHITE,
        "plaster",
      );
    }
    arc(c0, 7.25, 10.1, 10.45, 12, "plaster", WHITE);
    disc(c0, 7.25, 10.45, 12, "flat");
    for (const i of [6, 10]) {
      const a = ((i + 0.5) / 12) * 6.28319;
      const o = [c0[0] + Math.cos(a) * 6.72, c0[1] + Math.sin(a) * 6.72];
      const F = frame(
        [o[0] + Math.sin(a) * 1.7, o[1] - Math.cos(a) * 1.7],
        [o[0] - Math.sin(a) * 1.7, o[1] + Math.cos(a) * 1.7],
      );
      const V =
        F.n(0, 0, 1)[0] * Math.cos(a) > 0 || F.n(0, 0, 1)[2] * Math.sin(a) > 0
          ? F
          : frame(
              [o[0] - Math.sin(a) * 1.7, o[1] + Math.cos(a) * 1.7],
              [o[0] + Math.sin(a) * 1.7, o[1] - Math.cos(a) * 1.7],
            );
      doors(V, 0, 3.4, 2.4, 4);
      if (i === 10) text(V, "library", 1.7, 3, 0.5, 0.12, 2.4);
    }
    const [a0, a1] = [0.262, 2.88];
    arc(c0, 10.2, -0.6, 2.75, 20, "plaster", WHITE, a0, a1);
    disc(c0, 10.35, 2.95, 20, "flat", W, 1, 6.8, a0, a1);
    arc(c0, 10.35, 2.7, 2.95, 20, "plaster", WHITE, a0, a1);
    for (let i = 0; i < 14; i++) {
      const a = a0 + ((a1 - a0) * (i + 0.5)) / 14;
      const P = (w, y) => [
        c0[0] + Math.cos(a) * 10.24 - Math.sin(a) * w,
        y,
        c0[1] + Math.sin(a) * 10.24 + Math.cos(a) * w,
      ];
      face(P(0.34, 1.55), P(-0.34, 1.55), P(-0.34, 2.25), P(0.34, 2.25), [Math.cos(a), 0, Math.sin(a)], "win");
    }
  }
  /** The house of the Kibbutz Movement: a tube of glass of two high storeys round an open court. */
  function glassRing(b) {
    const { r, height: H } = b;
    arc(b.at, r + 0.06, -0.8, 0.12, 40, "plaster", WHITE);
    arc(b.at, r, 0.1, H - 0.45, 40, "glass", [0.72, 0.8, 0.84]);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 6.28319;
      const P = (y) => [b.at[0] + Math.cos(a) * (r + 0.04), y, b.at[1] + Math.sin(a) * (r + 0.04)];
      bar(P(0), P(H - 0.4), 0.12, [0.85, 0.86, 0.85]);
    }
    arc(b.at, r + 0.12, H / 2, H / 2 + 0.4, 40, "plaster", WHITE);
    arc(b.at, r + 0.45, H - 0.45, H + 0.1, 40, "plaster", WHITE);
    disc(b.at, r + 0.45, H + 0.1, 40, "flat", W, 1, b.court * 0.55);
    arc(b.at, b.court * 0.55, H - 3, H + 0.1, 24, "glass", [0.5, 0.56, 0.6]);
    const F = frame([b.at[0] + 3.5, b.at[1] - r - 0.5], [b.at[0] - 3.5, b.at[1] - r - 0.5]);
    text(F, "movement", 3.5, H - 0.18, 0.55, 0.05, 6);
  }
  const RINGS = [
    [1, 0],
    [0.92, 0.38],
    [0.71, 0.71],
    [0.38, 0.92],
    [0.02, 1],
  ];
  function dome(at, r, open) {
    for (let k = 0; k < 4; k++) {
      const [[a, y], [b2, z]] = [RINGS[k], RINGS[k + 1]];
      if (open) {
        for (let i = 0; i < 10; i++) {
          const P = (t, q, h) => [at[0] + Math.cos(t) * q * r, h * r, at[1] + Math.sin(t) * q * r];
          const [t, s] = [((i + (k % 2) / 2) / 10) * 6.28319, ((i + 0.5 + (k % 2) / 2) / 10) * 6.28319];
          for (const [m, n] of [
            [P(t, a, y), P(s, b2, z)],
            [P(t, a, y), P(s - 0.62832, b2, z)],
            [P(t, a, y), P(t + 0.62832, a, y)],
          ])
            bar(m, n, 0.06, [0.6, 0.82, 0.93]);
        }
      } else
        arc(at, a * r, y * r + 0.3, z * r + 0.3, 14, "plaster", k % 2 ? [0.95, 0.95, 0.92] : W, 0, 6.28319, b2 * r);
    }
  }
  for (const b of G.buildings) {
    const at = b.at || mean(b.pts);
    const r = Math.sqrt(Math.abs(sizeOf(b.pts))) * 0.8;
    const own = { library, water_tower: tower, glass_ring: glassRing, dorm }[b.kind] || HALL[b.id];
    if (b.kind === "dome") stand(at, r, () => dome(b.at, b.r, false), b.pts);
    else if (own) stand(at, r, (sink) => own(b, sink), b.pts);
    else building(b);
  }
  stand(G.dome.at, 0, () => dome(G.dome.at, G.dome.r, true));

  // ---------- the houses of Nevo, from their plans ----------
  function house(h) {
    const P = planOf(h);
    const V = (x, y, z) => {
      const [a, b] = P(x, z);
      return [a, y, b];
    };
    const o = P(0, 0);
    V.n = (x, y, z) => {
      const [a, b] = P(x, z);
      return [a - o[0], y, b - o[1]];
    };
    const F0 = h.floor;
    const id = [...h.id].reduce((s, q) => s * 31 + q.charCodeAt(0), 7);
    const skinOf = (m) =>
      m === "timber_clad"
        ? ["planks", W]
        : m === "sandlime_block"
          ? ["brick", W]
          : m === "roof_sheet"
            ? ["sheet", W]
            : ["plaster", COLOR[m] || CREAM];
    const plain = (V0) => Object.assign((x, y, z) => V0(x, y, z), { n: V0.n });
    stand(
      h.mid,
      7,
      (sink) => {
        h.walls.forEach(([x0, z0, x1, z1, high, skin, holes], i) => {
          const [a, b] = [P(x0, z0), P(x1, z1)];
          const F = frame(a, b, F0);
          const [cell, col] = skinOf(skin);
          if (!h.stilts)
            face(
              F(0, -F0 - sink, 0),
              F(F.l, -F0 - sink, 0),
              F(F.l, 0, 0),
              F(0, 0, 0),
              F.n(0, 0, 1),
              "concrete",
              [0.92, 0.9, 0.86],
            );
          tiled(
            F(0, 0, 0),
            F(F.l, 0, 0),
            F(F.l, high, 0),
            F(0, high, 0),
            F.n(0, 0, 1),
            cell,
            col,
            cell === "plaster" ? 0 : 2.4,
            0,
          );
          for (const [k, u, v, sill, head, back] of holes) {
            const r = dice(id + i * 7, Math.round(u * 10));
            if (k === "w")
              on(
                F,
                u - 0.06,
                sill - 0.08,
                v - u + 0.12,
                head - sill + 0.12,
                v - u < 0.75 ? "win" : r < 0.55 ? "half" : "win",
              );
            if (k === "s") on(F, u, 0, v - u, head, "slider", W, 0.05);
            if (k === "d")
              on(
                F,
                u,
                0,
                v - u,
                head,
                back ? "back" : "door",
                back
                  ? W
                  : [
                      [0.42, 0.3, 0.21],
                      [0.5, 0.37, 0.25],
                      [0.36, 0.24, 0.17],
                    ][id % 3],
                0.05,
              );
            if (k === "p") on(F, u, 0, v - u, head, "plain", [0.2, 0.18, 0.16], 0.03);
            // a small roof over a door, and now and then the box of an air conditioner
            if (k === "d" || k === "s")
              tiled(
                F(u - 0.25, head + 0.12, 0.85),
                F(v + 0.25, head + 0.12, 0.85),
                F(v + 0.25, head + 0.34, 0),
                F(u - 0.25, head + 0.34, 0),
                F.n(0, 1, 0.2),
                "sheet",
                W,
                0,
                0,
              );
            if (k === "w" && r > 0.8 && v + 1 < F.l) box(F, v + 0.12, sill, 0, 0.8, 0.55, 0.3, "ac");
          }
        });
        const T0 = (r) => F0 + (r.h || h.high);
        for (const r of h.roofs) {
          const [x0, y0, x1, y1] = r.rect;
          const zt = T0(r);
          const over = r.overhang ?? 0.45;
          const [cell, col] = skinOf(r.outside || h.color);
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
            face(
              Q(A0, y(D), D),
              Q(A1, y(D), D),
              Q(A1, y(U), U),
              Q(A0, y(U), U),
              [0, -1, 0],
              "planks",
              [0.7, 0.68, 0.64],
            );
            for (const [q, s] of [
              [D, sg],
              [U, -sg],
            ])
              face(
                Q(A0, y(q), q),
                Q(A1, y(q), q),
                Q(A1, y(q) + 0.12, q),
                Q(A0, y(q) + 0.12, q),
                N(0, 0, s),
                "plain",
                edge,
              );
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
              R0
                ? zt + r.rise - R0 + Math.sqrt(Math.max(0, R0 * R0 - (q - mid) ** 2))
                : zt + (half - Math.abs(q - mid)) * t;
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
                face(
                  Q(a, y(m), m),
                  Q(a, y(n), n),
                  Q(a, y(n) + 0.13, n),
                  Q(a, y(m) + 0.13, m),
                  N(s, 0, 0),
                  "plain",
                  edge,
                );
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
              face(
                Q(A0, y(q), q),
                Q(A1, y(q), q),
                Q(A1, y(q) + 0.13, q),
                Q(A0, y(q) + 0.13, q),
                N(0, 0, s),
                "plain",
                edge,
              );
          }
        }
        for (const e of h.extras) extra(plain(V), e, F0);
      },
      h.floors.map((r) => P(r[0], r[1])).concat(h.floors.map((r) => P(r[2], r[3]))),
    );
  }
  function extra(V, e, F0) {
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
  G.nevo.forEach(house);

  // ---------- on the ground: walks, squares, the court; they follow it ----------
  /** A strip or a polygon that lies on the ground, cut small enough to bend with it. */
  const lie = (a, b, e, d, cell, col, y) => {
    const [x, z] = to([a[0], a[1]]);
    mb = home(x, z).wire; // what lies flat throws no shadow
    const at = ([p, q]) => [p, y, q];
    face(at(a), at(b), at(e), at(d), [0, 1, 0], cell, col);
  };
  for (const [hard, w, ...L] of G.walks) {
    const n = L.length / 2;
    const side = (i) => {
      const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      const d = [L[b * 2] - L[a * 2], L[b * 2 + 1] - L[a * 2 + 1]];
      const l = hyp(...d) || 1;
      return [
        [-d[1] / l, d[0] / l],
        [L[i * 2], L[i * 2 + 1]],
      ];
    };
    for (let i = 0; i + 1 < n; i++) {
      const [[s, p], [t, q]] = [side(i), side(i + 1)];
      const h = w / 2;
      lie(
        [p[0] + s[0] * h, p[1] + s[1] * h],
        [q[0] + t[0] * h, q[1] + t[1] * h],
        [q[0] - t[0] * h, q[1] - t[1] * h],
        [p[0] - s[0] * h, p[1] - s[1] * h],
        hard ? "concrete" : "flat",
        hard ? [0.94, 0.9, 0.82] : [0.8, 0.68, 0.5],
        0.05,
      );
    }
  }
  const ground = (pts, cell, col, y, step = 4) => {
    // squares over the outline: whole ones inside, and a fan of its corners for the rest
    const L = sizeOf(pts) > 0 ? pts : [...pts].reverse();
    const cut = (a, b, e) => {
      const l = [hyp(a[0] - b[0], a[1] - b[1]), hyp(b[0] - e[0], b[1] - e[1]), hyp(e[0] - a[0], e[1] - a[1])];
      const m = Math.max(...l);
      if (m > step) {
        const [p, q, r] = m === l[0] ? [a, b, e] : m === l[1] ? [b, e, a] : [e, a, b];
        const o = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        cut(p, o, r);
        cut(o, q, r);
        return;
      }
      const [x, z] = to(a);
      mb = home(x, z).wire;
      const [u0, v0, u1, v1] = uvOf(cell);
      const uv = (p) => [
        u0 + (u1 - u0) * Math.abs(((((p[0] / step) % 2) + 2) % 2) - 1),
        v0 + (v1 - v0) * Math.abs(((((p[1] / step) % 2) + 2) % 2) - 1),
      ];
      for (const p of [a, b, e]) emit([p[0], y, p[1]], [0, 1, 0], col, ...uv(p));
    };
    const I = c.ears(L);
    for (let i = 0; i < I.length; i += 3) cut(L[I[i]], L[I[i + 1]], L[I[i + 2]]);
  };
  for (const p of G.plazas) {
    const red = p.color === "#74392f";
    if (p.color === "#3b3c3e") ground(p.pts, "plain", [0.32, 0.33, 0.34], 0.06);
    else ground(p.pts, "stone", red ? [0.75, 0.42, 0.34] : [1, 0.95, 0.86], 0.06);
    const m = mean(p.pts);
    if (p.name === "amphitheatre")
      stand(m, 0, () => {
        for (const r of [5, 7.4, 9.8]) {
          arc(m, r + 0.45, 0, 0.42, 20, "stone", W, 0.3, 2.9);
          disc(m, r + 0.45, 0.42, 20, "stone", W, 1, r, 0.3, 2.9);
          arc(m, r, 0, 0.42, 20, "stone", [0.8, 0.8, 0.8], 0.3, 2.9);
        }
      });
    if (p.name === "outdoor kitchen")
      stand(m, 4, () => {
        arc(m, 4.35, 2.45, 4.2, 20, "sheet", [0.4, 0.43, 0.48], 0, 6.28319, 0.05);
        disc(m, 4.35, 2.44, 20, "planks", [0.75, 0.75, 0.75], -1);
        for (let k = 0; k < 8; k++) {
          const a = ((k + 0.5) / 8) * 6.28319;
          bar(
            [m[0] + Math.cos(a) * 3.7, 0, m[1] + Math.sin(a) * 3.7],
            [m[0] + Math.cos(a) * 3.7, 2.5, m[1] + Math.sin(a) * 3.7],
            0.14,
            WOOD,
          );
        }
        arc(m, 3.55, 0, 0.9, 18, "plaster", COLOR.plaster_ext, -1.25, 4.39);
        disc(m, 3.6, 0.92, 18, "stone", W, 1, 2.9, -1.25, 4.39);
      });
  }
  for (const L of G.court) {
    const long =
      hyp(L[1][0] - L[0][0], L[1][1] - L[0][1]) > hyp(L[2][0] - L[1][0], L[2][1] - L[1][1])
        ? L
        : [L[1], L[2], L[3], L[0]];
    const F = frame(long[0], long[1]);
    const B = hyp(long[2][0] - long[1][0], long[2][1] - long[1][1]);
    const s = within([F(1, 0, 1)[0], F(1, 0, 1)[2]], L) ? 1 : -1;
    stand(mean(L), 0, () => {
      face(F(0, 0.08, B * s), F(F.l, 0.08, B * s), F(F.l, 0.08, 0), F(0, 0.08, 0), [0, 1, 0], "court");
      for (const [x, e] of [
        [0.6, 1],
        [F.l - 0.6, -1],
      ]) {
        const z = (B / 2) * s;
        bar(F(x, 0, z), F(x, 3.7, z), 0.16, [0.3, 0.36, 0.44]);
        bar(F(x, 3.5, z), F(x + e * 1.4, 3.5, z), 0.12, [0.3, 0.36, 0.44]);
        box(F, x + e * 1.4 - 0.03, 2.95, z - 0.9, 0.06, 1.05, 1.8, "plain", WHITE);
        for (let k = 0; k < 8; k++)
          bar(
            F(x + e * (1.85 + Math.cos(k * 0.785) * 0.23), 3.05, z + Math.sin(k * 0.785) * 0.23),
            F(x + e * (1.85 + Math.cos(k * 0.785 + 0.785) * 0.23), 3.05, z + Math.sin(k * 0.785 + 0.785) * 0.23),
            0.03,
            [0.9, 0.35, 0.12],
          );
      }
    });
  }

  // ---------- fences ----------
  for (const [kind, high, ...L] of G.fences)
    for (let i = 0; i + 3 < L.length; i += 2) {
      const [p, q] = [
        [L[i], L[i + 1]],
        [L[i + 2], L[i + 3]],
      ];
      const [x, z] = to(p);
      const m = home(x, z);
      mb = m.wire; // no shadow: it would be that of a solid wall
      const F = frame(p, q);
      const cell = { mesh: "mesh", picket: "picket", bamboo: "bamboo" }[kind];
      tiled(
        F(0, -0.1, 0),
        F(F.l, -0.1, 0),
        F(F.l, high, 0),
        F(0, high, 0),
        F.n(0, 0, 1),
        cell,
        W,
        kind === "mesh" ? 2.6 : 1.7,
        0,
      );
      bar(F(0, -0.2, 0), F(0, high + 0.06, 0), kind === "mesh" ? 0.07 : 0.1, kind === "mesh" ? STEEL : WOOD);
      if (kind === "mesh" && dice(i, L.length) < 0.2)
        face(
          F(-0.3, -0.1, 0.06),
          F(F.l + 0.3, -0.1, 0.06),
          F(F.l + 0.3, high + 0.3, 0.06),
          F(-0.3, high + 0.3, 0.06),
          F.n(0, 0.6, 0.6),
          "hedge",
          [0.8, 0.8, 0.75],
        );
    }

  // ---------- things that stand about ----------
  for (const u of G.utility) {
    const [w, d, h = 0.2] = u.size;
    const F = spin(u.at, u.rot);
    stand(
      u.at,
      u.kind === "pad" ? 0 : 3.5,
      () => {
        const at = [-w / 2, -d / 2];
        if (u.kind === "container") {
          const col = { rust: [0.6, 0.29, 0.2], ochre: [0.85, 0.64, 0.28], blue: [0.24, 0.42, 0.62] }[u.color];
          box(
            F,
            at[0],
            0,
            at[1],
            w,
            h,
            d,
            "sheet",
            col.map((v) => v * 1.25),
            2.4,
          );
        } else if (u.kind === "canopy") {
          for (const x of [at[0] + 0.1, -at[0] - 0.2])
            for (const z of [at[1] + 0.1, -at[1] - 0.2]) box(F, x, -0.2, z, 0.1, h, 0.1, "plain", STEEL);
          box(F, at[0], h - 0.1, at[1], w, 0.12, d, "sheet", W, 2.4);
          if (u.generator) {
            box(F, -1, 0, -1.8, 2, 1.7, 3.6, "plain", [0.85, 0.72, 0.25]);
            for (const [x, s] of [
              [at[0], 1],
              [-at[0], -1],
            ])
              tiled(F(x, 0, at[1]), F(x, 0, -at[1]), F(x, h, -at[1]), F(x, h, at[1]), F.n(-s, 0, 0), "mesh", W, 2.6, 0);
          }
        } else if (u.kind === "pad") box(F, at[0], -0.2, at[1], w, h + 0.2, d, "concrete");
        else {
          box(
            F,
            at[0],
            -0.5,
            at[1],
            w,
            h + 0.5,
            d,
            u.kind === "shelter" ? "concrete" : "plaster",
            u.kind === "shelter" ? [0.95, 0.93, 0.88] : COLOR.plaster_ext,
            6,
            "flat",
          );
          for (const s of [-1, 1])
            face(
              F(s * 0.5, 0, (d / 2 + 0.03) * s),
              F(-s * 0.5, 0, (d / 2 + 0.03) * s),
              F(-s * 0.5, 2.1, (d / 2 + 0.03) * s),
              F(s * 0.5, 2.1, (d / 2 + 0.03) * s),
              F.n(0, 0, s),
              "door",
              [0.45, 0.52, 0.55],
            );
        }
      },
      u.kind === "pad" ? [] : cornersOf(u),
    );
  }
  for (let i = 0; i + 1 < G.lamps.length; i += 2) {
    const at = [G.lamps[i], G.lamps[i + 1]];
    stand(at, 0, () => {
      bar([at[0], -0.2, at[1]], [at[0], 5, at[1]], 0.12, [0.42, 0.45, 0.46]);
      box(spin(at, i * 40), -0.14, 5, -0.2, 0.28, 0.1, 0.8, "plain", [0.86, 0.86, 0.82]);
    });
  }
  // walks under a roof on thin red posts, round the library
  for (const [a, b] of G.covered)
    stand(mean([a, b]), 0, () => {
      const F = frame(a, b);
      box(F, 0, 2.7, -1.25, F.l, 0.2, 2.5, "plaster", WHITE);
      const n = Math.max(2, Math.round(F.l / 3.2));
      for (let i = 0; i < n; i++)
        for (const s of [-1, 1]) bar(F((F.l * (i + 0.5)) / n, -0.5, s), F((F.l * (i + 0.5)) / n, 2.75, s), 0.1, RED);
    });
  const cloth = (pts, y, col, dip = 0.5) =>
    stand(mean(pts), 0, () => {
      const m = mean(pts);
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const h = [y + (i % 2 ? -0.35 : 0.35), y + (((i + 1) % pts.length) % 2 ? -0.35 : 0.35)];
        for (const s of [1, -1])
          tri(
            [p[0], h[0] + s * 0.01, p[1]],
            [q[0], h[1] + s * 0.01, q[1]],
            [m[0], y - dip + s * 0.01, m[1]],
            [0, s, 0],
            "plain",
            col.map((v) => v * (s > 0 ? 1 : 0.75)),
          );
        bar([p[0], -0.3, p[1]], [p[0], h[0], p[1]], 0.12, STEEL);
      });
    });
  for (const s of G.sails) cloth(s.pts, 4.6, s.c === "green" ? [0.42, 0.62, 0.42] : [0.86, 0.77, 0.6]);
  for (const [kind, color, pts] of G.sheds) {
    const col = color ? rgb(parseInt(color.slice(1), 16)) : W;
    const m = mean(pts);
    if (kind === "sail") cloth(pts, 3.8, col);
    if (kind === "turf")
      ground(
        pts,
        "plain",
        col.map((v) => v * 1.3),
        0.06,
      );
    if (kind === "net" || kind === "awning")
      stand(m, 3, () => {
        const y = kind === "net" ? 3 : 2.75;
        cap(pts, y, kind === "net" ? "plain" : "sheet", kind === "net" ? [0.12, 0.15, 0.2] : col.map((v) => v * 1.5));
        for (const p of pts) bar([p[0], -0.3, p[1]], [p[0], y, p[1]], 0.1, STEEL);
      });
    if (kind === "tunnel") {
      // a greenhouse: hoops from side to side, milky film over them
      const F = frame(pts[0], pts[1]);
      const B = hyp(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
      const s = within([F(1, 0, 1)[0], F(1, 0, 1)[2]], pts) ? 1 : -1;
      stand(m, 4, () => {
        const P = (x, a) => F(x, Math.sin(a) ** 0.6 * Math.min(B / 2, 2.9), (0.5 - Math.cos(a) / 2) * B * s);
        for (let i = 0; i < 8; i++) {
          const [a, e] = [(i / 8) * Math.PI, ((i + 1) / 8) * Math.PI];
          tiled(
            P(0, a),
            P(F.l, a),
            P(F.l, e),
            P(0, e),
            F.n(0, 1, -Math.cos((a + e) / 2) * s),
            "glass",
            [1.15, 1.15, 1.1],
            5,
            0,
          );
          for (const x of [0, F.l])
            tri(P(x, a), P(x, e), F(x, 0, (B / 2) * s), F.n(x ? 1 : -1, 0, 0), "plain", [0.8, 0.84, 0.84]);
        }
      });
    }
    if (kind === "beds") {
      const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k < 15; k++) {
        const [a, b] = [lerp(pts[0], pts[1], (k + 0.5) / 15), lerp(pts[3], pts[2], (k + 0.5) / 15)];
        stand(lerp(a, b, 0.5), 0, () => {
          const F = frame(a, b);
          box(F, 0, -0.2, -0.38, F.l, 0.32, 0.76, "plain", [0.55, 0.32, 0.22]);
          if (!(k > 4 && (k % 5 === 2 || k % 5 === 3)))
            face(F(0, 0.12, 0), F(F.l, 0.12, 0), F(F.l, 0.62, 0), F(0, 0.62, 0), F.n(0, 0, 1), "vine");
        });
      }
    }
  }
  // the bicycle shed on the wall of house 2
  stand(G.bikes.at, 0, () => {
    const [ox, oz] = G.bikes.out;
    const [w, d] = G.bikes.size;
    const p = [G.bikes.at[0] + (oz * w) / 2, G.bikes.at[1] - (ox * w) / 2];
    const q = [G.bikes.at[0] - (oz * w) / 2, G.bikes.at[1] + (ox * w) / 2];
    let F = frame(p, q);
    const n = F.n(0, 0, 1);
    if (n[0] * ox + n[2] * oz < 0) F = frame(q, p);
    for (const x of [0.05, w - 0.13]) box(F, x, -0.1, d - 0.1, 0.08, 2.05, 0.08, "plain", WOOD);
    tiled(
      F(-0.1, 2, d + 0.1),
      F(w + 0.1, 2, d + 0.1),
      F(w + 0.1, 2.35, 0),
      F(-0.1, 2.35, 0),
      F.n(0, 1, 0.1),
      "sheet",
      ZINC,
      2.4,
      0,
    );
    for (let k = 0; k < 4; k++) {
      const x = 0.45 + k * 0.62;
      const col = [
        [0.75, 0.2, 0.16],
        [0.16, 0.4, 0.62],
        [0.2, 0.5, 0.3],
        [0.85, 0.6, 0.15],
      ][k];
      for (const z of [0.45, 1.5])
        for (let i = 0; i < 8; i++)
          bar(
            F(x, 0.34 + Math.sin(i * 0.785) * 0.32, z + Math.cos(i * 0.785) * 0.32),
            F(x, 0.34 + Math.sin(i * 0.785 + 0.785) * 0.32, z + Math.cos(i * 0.785 + 0.785) * 0.32),
            0.04,
            DARK,
          );
      bar(F(x, 0.34, 0.45), F(x, 0.85, 0.75), 0.05, col);
      bar(F(x, 0.85, 0.75), F(x, 0.8, 1.35), 0.05, col);
      bar(F(x, 0.34, 1.5), F(x, 1, 1.32), 0.05, col);
      bar(F(x - 0.25, 1, 1.3), F(x + 0.25, 1, 1.3), 0.04, DARK);
    }
  });

  // ---------- trees: each where it stands, as high as it is ----------
  // which picture: [name, how much larger than the tree itself the picture is, thickness]
  const PICTURE = {
    p: ["pine", 1.03],
    o: ["oak", 1.05],
    v: ["acacia", 1.7],
    e: ["euca", 1.03],
    c: ["cypress", 1.03],
    b: ["bush", 1.1],
    j: ["shady", 1.35],
    i: ["shady", 1.4],
    d: ["palm", 1.04],
  };
  let trees = 0;
  for (const [k, L] of Object.entries(G.trees))
    for (let i = 0; i + 2 < L.length; i += 3) {
      const [x, z] = to([L[i] / 10, L[i + 1] / 10]);
      let [name, s] = PICTURE[k];
      if (k === "o" && dice(i, 2) < 0.45) [name, s] = ["shady", 1.3]; // two kinds of broad crowns, not one and the same
      if (c.sites.some((q) => hyp(q.x - x, q.z - z) < q.r)) continue;
      grow(name, x, z, (L[i + 2] / 10) * s);
      trees++;
    }
  for (const p of TUB) grow("shady", ...to(p), 2.3, 0.45);
  return { trees };
}
