// A city of towers (land.look = "dan": Givatayim, the diamond exchange of Ramat Gan): every high house has its real outline and height from the map; its front is one picture of four floors, laid
// over and over, in which the glass is a real mirror (MAT.paint with dirt −1: what is opaque in the picture is not glass). So a tower of sixty floors is a hundred triangles.
// Built by hand after free photographs on Wikimedia Commons (none is shipped): the Moshe Aviv tower, the towers of Azrieli on the horizon, the house of Schneiderman.
import { MB } from "../engine/gl.js";
import { ears, face, level } from "./land.js";
import { archWindow } from "./downtown.js";
import { easel } from "./haifa.js";
import { front } from "./hadarsights.js";
import { put, stick } from "./people.js";
const UP = [0, 1, 0];
const FLOOR = 3.4;
const WIDE = 12; // metres of a front in one picture, and four floors
const PX = 256;

/** The fronts. glass = the colour behind the mirror; paint draws what is not glass: x to the right in metres of 12, y upwards in floors of 4. */
const FRONTS = {
  // blue curtain walls: thin bars, a darker band at every floor
  glass: { glass: [0.05, 0.12, 0.21], paint(b) { for (let f = 0; f < 4; f++) b(0, f, 12, 0.22, "rgba(16,34,54,.75)"); for (let i = 0; i < 8; i++) b(i * 1.5, 0, 0.07, 4, "#18222c"); for (let f = 0; f < 4; f++) b(0, f + 0.22, 12, 0.03, "#8fa4b4"); } }, // prettier-ignore
  // nearly black, with fine silver lines
  dark: { glass: [0.025, 0.035, 0.05], paint(b) { for (let f = 0; f < 4; f++) b(0, f, 12, 0.05, "#5d6a74"); for (let i = 0; i < 8; i++) b(i * 1.5, 0, 0.05, 4, "#46525c"); for (let f = 0; f < 4; f++) for (let i = 0; i < 8; i++) if ((i * 7 + f * 5) % 6 === 0) b(i * 1.5 + 0.1, f + 0.08, 1.3, 0.3, "rgba(120,140,155,.5)"); } }, // prettier-ignore
  // homes: white slabs, balconies of glass, a wall now and then
  white: { glass: [0.1, 0.15, 0.2], paint(b) { b(0, 0, 1.3, 4, "#ecebe6"); b(6.2, 0, 0.9, 4, "#dcdad3"); for (let f = 0; f < 4; f++) { b(0, f, 12, 0.13, "#f2f1ec"); b(1.3, f + 0.13, 4.9, 0.05, "rgba(20,24,28,.6)"); b(1.3, f + 0.42, 4.9, 0.025, "#c8ccd0"); b(7.1, f + 0.13, 1.2, 0.3, "#e6e4dd"); b(9.9, f + 0.13, 0.35, 0.87, "#e6e4dd"); } } }, // prettier-ignore
  // stone or concrete with a net of windows
  grid: { glass: [0.05, 0.08, 0.11], paint(b) { b(0, 0, 12, 4, "#cfc2a8"); for (let f = 0; f < 4; f++) for (let i = 0; i < 6; i++) b(i * 2 + 0.42, f + 0.3, 1.16, 0.52, null); } }, // prettier-ignore
  // bands: a wall and a window all along, as offices were built in the eighties
  bands: { glass: [0.06, 0.09, 0.12], paint(b) { for (let f = 0; f < 4; f++) { b(0, f, 12, 0.5, "#c9c0ae"); b(0, f + 0.46, 12, 0.04, "#8d8676"); } for (let i = 0; i < 4; i++) b(i * 3, 0, 0.16, 4, "#b9b09e"); } }, // prettier-ignore
  // the brown towers of the eighties in the exchange: stone, and small windows two by two
  stone: { glass: [0.04, 0.05, 0.065], paint(b) { b(0, 0, 12, 4, "#b79f80"); for (let f = 0; f < 4; f++) { b(0, f + 0.94, 12, 0.06, "#94805f"); for (let i = 0; i < 6; i++) { b(i * 2 + 0.22, f + 0.24, 0.72, 0.58, null); b(i * 2 + 1.06, f + 0.24, 0.72, 0.58, null); } } } }, // prettier-ignore
  // pink granite with square windows, as over the park
  granite: { glass: [0.05, 0.06, 0.08], paint(b) { b(0, 0, 12, 4, "#b98f7c"); for (let f = 0; f < 4; f++) for (let i = 0; i < 5; i++) b(i * 2.4 + 0.62, f + 0.27, 1.16, 0.5, null); } }, // prettier-ignore
  // white ribbons round a dark tower
  rings: { glass: [0.05, 0.09, 0.14], paint(b) { for (let f = 0; f < 4; f++) { b(0, f, 12, 0.44, "#ecedea"); b(0, f + 0.42, 12, 0.03, "#a9adac"); } for (let i = 0; i < 6; i++) b(i * 2, 0, 0.05, 4, "#8d9294"); } }, // prettier-ignore
  // stone of the colour of sand, windows two by two, and strips of blue glass from top to bottom
  sand: { glass: [0.05, 0.11, 0.2], paint(b) { b(0, 0, 12, 4, "#d8c3a6"); for (let f = 0; f < 4; f++) { for (let i = 0; i < 4; i++) b(i * 2.2 + 0.3, f + 0.22, 1.5, 0.56, null); b(9.4, f + 0.06, 2.2, 0.88, null); b(9.4, f, 2.2, 0.06, "#6d8296"); } } }, // prettier-ignore
  // green glass, thin silver lines
  teal: { glass: [0.02, 0.17, 0.17], paint(b) { for (let f = 0; f < 4; f++) { b(0, f, 12, 0.05, "#7fa3a0"); b(0, f + 0.05, 12, 0.24, "rgba(10,60,58,.55)"); } for (let i = 0; i < 8; i++) b(i * 1.5, 0, 0.05, 4, "#5f8683"); } }, // prettier-ignore
  // Amot Atrium: panes in black and white, thrown about
  mosaic: { glass: [0.05, 0.08, 0.1], paint(b) { for (let f = 0; f < 4; f++) for (let i = 0; i < 12; i++) if ((i * 37 + f * 53 + ((i * f) % 5) * 11) % 7 < 3) b(i, f + 0.06, 0.94, 0.9, i % 3 ? "#dfe3e2" : "#8f9a9c"); for (let f = 0; f < 4; f++) b(0, f, 12, 0.05, "#2c3438"); } }, // prettier-ignore
  // white stripes from the ground to the roof, a dark window between two and two
  stripes: { glass: [0.05, 0.1, 0.15], paint(b) { b(0, 0, 12, 4, "#e4e5e2"); for (let i = 0; i < 6; i++) for (let f = 0; f < 4; f++) b(i * 2 + 0.55, f + 0.14, 0.95, 0.74, null); } }, // prettier-ignore
};
const KINDS = ["white", "grid", "stone", "white", "bands", "rings", "white", "granite", "glass"];

/** Everything that is mirrored, by its front: made while the houses are, drawn as one thing each (see done). */
const meshOf = (c, kind) => ((c.fronts ||= {})[kind] ||= new MB());

/** A front from A to B, between two heights. seed: each part of it hangs a little askew, and shows another piece of the sky. */
function wall(c, kind, A, B, y0, y1, along = 0, tint = 1) {
  const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (l < 0.2 || y1 - y0 < 0.5) return;
  const mesh = meshOf(c, kind);
  const T = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
  const N = [T[1], 0, -T[0]];
  const cols = Math.max(1, Math.round(l / 18));
  const rows = Math.max(1, Math.round((y1 - y0) / 24));
  const base = FRONTS[kind].glass;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const r = A[0] * 1.7 + A[1] + i * 5.1 + j * 2.3 + y0;
      const [p, q] = [(c.rnd(r, 501) - 0.5) * 0.05, (c.rnd(r, 502) - 0.5) * 0.035];
      const g = tint * (0.9 + c.rnd(r, 503) * 0.25);
      const V = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([a, b]) => {
        const s = ((i + a) / cols) * l;
        const y = y0 + ((y1 - y0) * (j + b)) / rows;
        return { p: [A[0] + T[0] * s, y, A[1] + T[1] * s], n: [N[0] + T[0] * p, q, N[2] + T[1] * p], c: base.map((v) => v * g), u: [(s + along) / WIDE, 1 - (y - y0) / (4 * FLOOR)] }; // prettier-ignore
      });
      mesh.v.push(V[0], V[1], V[2], V[0], V[2], V[3]);
    }
}
/** The outline a part k of the way towards its middle. */
const shrink = (L, k) => {
  const m = [0, 1].map((i) => L.reduce((s, p) => s + p[i], 0) / L.length);
  return L.map((p) => p.map((v, i) => m[i] + (v - m[i]) * k));
};
const lid = (mb, L, y, col) => {
  const T = ears(L);
  for (let i = 0; i < T.length; i += 3)
    mb.tri(...[0, 1, 2].map((k) => [L[T[i + k]][0], y, L[T[i + k]][1]]), col, null, UP);
};
/** A body of glass on an outline that runs the way houses do (their fronts look outwards). */
function body(c, m, x, z, kind, L, y0, y1, tint = 1) {
  const zero = c.R.groundAt(x, z);
  let s = 0;
  L.forEach((A, i) => {
    const B = L[(i + 1) % L.length];
    wall(c, kind, A, B, y0 + zero, y1 + zero, Math.round(s), tint);
    s += Math.hypot(B[0] - A[0], B[1] - A[1]);
  });
  level(m.solid, x, z, (mb) => lid(mb, L, y1, [0.42, 0.42, 0.41]));
}

/** The rim of a wheel on top of a round tower, on spokes: it stands out by 4.4 m. */
function rim(mb, X, Z, R1, high, night) {
  const N = 28;
  const P = (g, r, y) => [X + Math.sin(g) * r, y, Z + Math.cos(g) * r];
  for (let i = 0; i < N; i++) {
    const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
    stick(mb, P(a, R1 + 4.4, high + 1.6), P(b, R1 + 4.4, high + 1.6), 0.42, night ? [0.5, 2.6, 1.7] : [0.9, 0.91, 0.9], 5); // prettier-ignore
    if (i % 2 === 0) stick(mb, P(a, R1 - 1, high - 1.6), P(a, R1 + 4.4, high + 1.6), 0.2, [0.8, 0.81, 0.8], 4);
  }
}
/** What makes a tower known from far away. ring = the rim of a wheel, teeth = a fence of struts that leans outwards, pyramid = a pointed roof of pale stone. */
const CROWN = {
  ring: (mb, { x, z, size, high, night }) => rim(mb, x, z, size * 0.52, high, night),
  teeth(mb, { P, x, z, high }) {
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length];
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3));
      const on = (k, out, y) => { const [a, b] = [0, 1].map((j) => p[j] + ((q[j] - p[j]) * k) / n); const l = Math.hypot(a - x, b - z); return [a + ((a - x) / l) * out, high + y, b + ((b - z) / l) * out]; }; // prettier-ignore
      for (let k = 0; k < n; k++) {
        stick(mb, on(k, -0.6, 0), on(k, 1.9, 6), 0.2, [0.86, 0.87, 0.88], 4);
        stick(mb, on(k, 1.9, 6), on(k + 1, 1.9, 6), 0.3, [0.86, 0.87, 0.88], 4);
      }
    });
  },
  pyramid(mb, { x, z, size, high, th }) {
    put(mb, x, z, th, (t) => {
      t.box(0, high, 0, size * 0.34, 4.8, size * 0.34, [0.8, 0.7, 0.58]);
      t.box(0, high + 4.8, 0, size * 0.37, 9.2, size * 0.37, [0.93, 0.89, 0.8], 0.05, 0.05);
    });
    stick(mb, [x, high + 14, z], [x, high + 22, z], 0.22, [0.85, 0.85, 0.85], 5);
  },
};

/** A high house. L = its outline; look (from land.dress): kind = its front, high = metres, top = another front from this part of its height on, taper, crown (see CROWN), name. */
export function highrise(c, { L, cx, cz, floors, seed, m, area }, look = {}) {
  const high = look.high || floors * FLOOR;
  const kind = look.kind || KINDS[Math.floor(c.rnd(seed, 511) * KINDS.length)];
  const night = !!c.T.def.night;
  const lobby = look.flat ? 4.4 : Math.min(9, high * 0.12);
  const low = Math.min(...L.map((p) => c.R.groundAt(...p))) - c.R.groundAt(cx, cz) - 1;
  body(c, m, cx, cz, look.foot || "dark", shrink(L, 0.985), low, lobby);
  // its real steps: plan = [[from, to, x, z, x, z …] …] in metres, on a foot of the outline of the map that is pod metres high
  if (look.plan) {
    body(c, m, cx, cz, look.podium || "bands", L, lobby, look.pod);
    for (const [a, b, ...q] of look.plan) {
      const Q = outward(q.flatMap((v, i) => (i % 2 ? [] : [[v, q[i + 1]]])));
      body(c, m, cx, cz, kind, Q, a, b);
      if (b < high) continue;
      const [x, z] = [0, 1].map((i) => Q.reduce((t, p) => t + p[i], 0) / Q.length);
      const e = Q.map((p, i) => [Q[(i + 1) % Q.length][0] - p[0], Q[(i + 1) % Q.length][1] - p[1]]).sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0]; // prettier-ignore
      const size = Math.sqrt(Math.abs(Q.reduce((t, p, i) => t + p[0] * Q[(i + 1) % Q.length][1] - Q[(i + 1) % Q.length][0] * p[1], 0)) / 2); // prettier-ignore
      level(m.solid, cx, cz, (mb) => CROWN[look.crown]?.(mb, { P: Q, x, z, size, high, night, th: Math.atan2(...e) }));
    }
  }
  const parts = look.plan ? [] : look.top ? [[lobby, high * look.top[0], kind, 1], [high * look.top[0], high, look.top[1], 0.95]] : look.taper ? [[lobby, high * 0.78, kind, 1], [high * 0.78, high * 0.9, kind, 0.95], [high * 0.9, high * 0.97, kind, 0.85], [high * 0.97, high, kind, 0.68]] : [[lobby, high, kind, 1]]; // prettier-ignore
  for (const [a, b, k, size] of parts) body(c, m, cx, cz, k, size === 1 ? L : shrink(L, size), a, b);
  if (!look.plan)
    level(m.solid, cx, cz, (mb) => {
      const last = parts.at(-1)[3];
      // a parapet, the machines on the roof, a red light for aeroplanes
      const P = shrink(L, last);
      P.forEach((p, i) => { const q = P[(i + 1) % P.length]; const n = [q[1] - p[1], 0, p[0] - q[0]]; mb.quad([p[0], high, p[1]], [q[0], high, q[1]], [q[0], high + 1.6, q[1]], [p[0], high + 1.6, p[1]], kind === "white" ? [0.86, 0.85, 0.82] : [0.45, 0.48, 0.5], null, n); }); // prettier-ignore
      if (look.flat) return;
      CROWN[look.crown]?.(mb, { P, x: cx, z: cz, size: Math.sqrt(area) * last, high, night, th: Math.atan2(L[1][0] - L[0][0], L[1][1] - L[0][1]) }); // prettier-ignore
      if (look.crown === "pyramid") return;
      const r = Math.sqrt(area) * 0.24 * last;
      mb.box(cx, high, cz, r, 4.2, r, [0.55, 0.56, 0.56], r, r);
      stick(mb, [cx + r * 0.6, high + 4, cz], [cx + r * 0.6, high + 12, cz], 0.12, [0.7, 0.7, 0.7], 5);
      mb.sphere(cx + r * 0.6, high + 12, cz, 0.5, 0.5, 0.5, night ? [4, 0.3, 0.2] : [0.7, 0.12, 0.1], 6, 4);
    });
  if (look.name) {
    // its name over the entrance, on the side of the race
    const E = L.map((A, i) => [A, L[(i + 1) % L.length]]).map(([A, B]) => ({ A, B, l: Math.hypot(B[0] - A[0], B[1] - A[1]), M: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2] })); // prettier-ignore
    const q = c.nearest(cx, cz).p;
    const w = E.filter((e) => e.l > 6).sort((a, b) => Math.hypot(a.M[0] - q.x, a.M[1] - q.z) - Math.hypot(b.M[0] - q.x, b.M[1] - q.z))[0]; // prettier-ignore
    if (w) {
      const F = front(w.M, [w.M[0] + (w.B[1] - w.A[1]), w.M[1] - (w.B[0] - w.A[0])]);
      const h = Math.min(7, w.l * 0.42);
      level(m.board, cx, cz, (mb) => c.boards.panel(mb, F.Q(-h, 0.35, lobby - 2.6), F.Q(h, 0.35, lobby - 2.6), F.Q(h, 0.35, lobby - 0.2), F.Q(-h, 0.35, lobby - 0.2), F.n(0, 1), look.name, { bg: "#12161b", fg: "#ffffff", weight: 900 })); // prettier-ignore
    }
  }
  c.shade(m.dark, cx, cz, 24 + Math.sqrt(area) * 0.4, Math.sqrt(area) * 1.4, Math.sqrt(area) * 0.7);
}

/** After all the houses: the pictures of the fronts, and one thing to draw for each of them. */
export function done(c) {
  const { R, T } = c;
  const night = !!T.def.night;
  for (const [kind, mesh] of Object.entries(c.fronts || {})) {
    const F = FRONTS[kind];
    const S = document.createElement("canvas");
    S.width = S.height = PX;
    const g = S.getContext("2d");
    const b = (x, f, w, h, col) => {
      const box = [(x / WIDE) * PX, PX - ((f + h) / 4) * PX, (w / WIDE) * PX, (h / 4) * PX];
      if (col === null) return g.clearRect(...box);
      g.fillStyle = col;
      g.fillRect(...box);
    };
    F.paint(b);
    if (night) for (let f = 0; f < 4; f++) for (let i = 0; i < 6; i++) if (c.rnd(i * 5 + f, kind.length + 7) < 0.3) b(i * 2 + 0.4, f + 0.3, 1.3, 0.45, "#ffcf7a"); // prettier-ignore
    const [up, tex] = [R.upload(mesh), R.texture(S, true, true)];
    // nothing here is lifted by the ground: the heights are in it
    c.movers.push({ draw: () => R.draw(up, { x: 0, y: 0, z: 0, paint: tex, gloss: 1, dirt: night ? -2 : -1, loose: true, both: true, haze: 1500 }), free: () => (R.free(up), R.gl.deleteTexture(tex)) }); // prettier-ignore
  }
}

const circle = (x, z, r, n = 18, from = 0, to = 6.28318) => Array.from({ length: n }, (_, i) => { const a = from + ((to - from) * i) / (to - from > 6 ? n : n - 1); return [x + Math.sin(a) * r, z + Math.cos(a) * r]; }); // prettier-ignore
/** The way round in which the fronts look outwards. */
const outward = (L) => (L.reduce((s, p, i) => { const q = L[(i + 1) % L.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? L : [...L].reverse()); // prettier-ignore

/** Something so far away that only its fronts are seen. */
function far(c, L, zero, high, kind) {
  let s = 0;
  outward(L).forEach((A, i, Q) => { const B = Q[(i + 1) % Q.length]; wall(c, kind, A, B, zero, zero + high, Math.round(s)); s += Math.hypot(B[0] - A[0], B[1] - A[1]); }); // prettier-ignore
}

export const DAN = {
  /** The Moshe Aviv tower, the city gate: a round tower of glass of 235 m that looks down on Jabotinsky, leaning on a white slab, a crown like the rim of a wheel. */
  aviv(c, { at, face: f, high = 235 }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const [x, z] = at;
    const R1 = 14.6;
    const round = outward(circle(...F.P(0, 6), R1, 22));
    for (let y = 12, k = 0; y < high - 12; y += 27.2, k++) body(c, m, x, z, "glass", round, y, Math.min(high - 12, y + 27.2), k % 2 ? 1.25 : 1); // prettier-ignore
    body(c, m, x, z, "dark", outward(circle(...F.P(0, 6), R1 - 1.4, 22)), -1, 12);
    body(c, m, x, z, "dark", outward(circle(...F.P(0, 6), R1 - 0.6, 22)), high - 12, high - 2);
    const slab = outward([F.P(-15.5, 2), F.P(15.5, 2), F.P(15.5, -31), F.P(-15.5, -31)]);
    body(c, m, x, z, "stripes", slab, 10, high - 27);
    body(c, m, x, z, "dark", outward([F.P(-14.5, 2), F.P(14.5, 2), F.P(14.5, -30), F.P(-14.5, -30)]), -1, 10);
    level(m.solid, x, z, (mb) => {
      const [X, Z] = F.P(0, 6);
      for (const [y, r] of [
        [high - 12, R1 + 0.5],
        [high - 2.4, R1 + 0.8],
      ])
        mb.cyl(X, y, Z, r, 0.8, [0.86, 0.87, 0.86], "y", r, 22);
      rim(mb, X, Z, R1, high, night);
      mb.cyl(X, high + 3, Z, 6, 8, [0.6, 0.62, 0.63], "y", 6, 14);
      stick(mb, [X, high + 7, Z], [X, high + 24, Z], 0.25, [0.85, 0.85, 0.85], 6);
      mb.sphere(X, high + 24, Z, 0.7, 0.7, 0.7, night ? [4, 0.3, 0.2] : [0.7, 0.12, 0.1], 6, 4);
      // the canopy over the entrance, white
      for (let i = 0; i < 12; i++) {
        const [a, b] = [(i / 12 - 0.5) * 3.1416 + F.a, ((i + 1) / 12 - 0.5) * 3.1416 + F.a];
        const P = (g, r, y) => [X + Math.sin(g) * r, y, Z + Math.cos(g) * r];
        mb.quad(
          P(a, R1 - 1, 6.4),
          P(b, R1 - 1, 6.4),
          P(b, R1 + 6, 5.4),
          P(a, R1 + 6, 5.4),
          [0.92, 0.92, 0.9],
          null,
          UP,
        );
        mb.quad(P(a, R1 + 6, 4.9), P(b, R1 + 6, 4.9), P(b, R1 + 6, 5.4), P(a, R1 + 6, 5.4), [0.8, 0.8, 0.78], null, [Math.sin(a), 0, Math.cos(a)]); // prettier-ignore
        if (i % 3 === 1) mb.cyl(...P(a, R1 + 5, 2.4), 0.28, 5.4, [0.85, 0.85, 0.84], "y", 0.28, 8);
      }
    });
    level(m.board, x, z, (mb) => c.boards.panel(mb, F.Q(-7, 6 + R1 + 6.1, 5.6), F.Q(7, 6 + R1 + 6.1, 5.6), F.Q(7, 6 + R1 + 6.1, 8), F.Q(-7, 6 + R1 + 6.1, 8), F.n(0, 1), "מגדל משה אביב", { bg: "#12161b", fg: "#ffffff", weight: 900 })); // prettier-ignore
    c.T.solids.circle(...F.P(0, 6), R1 + 0.6);
    c.shade(m.dark, x, z, 40, 34, 20);
    for (let u = -18; u <= 18; u += 5) for (let t = -32; t <= 26; t += 5) c.mark(...F.P(u, t), 3);
  },

  /** The three of Azrieli and their young neighbour, far away over the roofs: a circle, a triangle, a square, and the twisted one. */
  azrieli(c, { pos: [x, z] }) {
    const m = c.home(x, z);
    const zero = c.R.groundAt(x, z);
    const at = (L, high, kind = "stripes") => far(c, L, zero, high, kind);
    at(circle(x + 20, z + 13, 21.5, 20), 187);
    at([[x - 9, z - 97], [x - 11, z - 38], [x + 40, z - 64]], 169); // prettier-ignore
    at([[x - 44, z - 19], [x - 77, z - 1], [x - 57, z + 36], [x - 24, z + 17]], 154); // prettier-ignore
    // the spiral: floors that turn on their way up
    for (let k = 0; k < 13; k++)
      at(circle(x - 64, z + 147, 32 - k * 0.6, 6, k * 0.09, 6.28318 + k * 0.09), 350 - (12 - k) * 27, "white");
    level(m.solid, x, z, (mb) => mb.box(x, 0, z - 40, 90, 14, 70, [0.7, 0.68, 0.64], 90, 70));
  },

  /** The towers on both banks of the Ayalon that stand beyond the map, each with its outline and height: towers = [[front, metres high, x, z, x, z …] …]. Between them, all round, the roofs of the towns. */
  skyline(c, { towers }) {
    const { M, R } = c;
    const [x0, x1, z0, z1] = M.box;
    const Z = (x, z) => R.groundAt(Math.max(x0, Math.min(x1, x)), Math.max(z0, Math.min(z1, z)));
    const L = towers.map(([kind, high, ...q]) => ({ kind, high, P: q.flatMap((v, i) => (i % 2 ? [] : [[v, q[i + 1]]])) })); // prettier-ignore
    for (const { kind, high, P } of L) {
      const zero = Z(...P[0]);
      far(c, P, zero, high, kind);
      far(c, shrink(P, 0.55), zero + high, 5, "dark");
    }
    const STEP = 105;
    for (let i = -14; i <= 16; i++)
      for (let j = -14; j <= 17; j++) {
        const k = i * 37 + j * 101;
        const [x, z] = [i * STEP + (c.rnd(k, 61) - 0.5) * 50, j * STEP + (c.rnd(k, 62) - 0.5) * 50];
        if (x > x0 - 30 && x < x1 + 30 && z > z0 - 30 && z < z1 + 30) continue;
        if (c.rnd(k, 63) < 0.16 || L.some(({ P }) => Math.hypot(P[0][0] - x, P[0][1] - z) < 55)) continue;
        const [w, d, g] = [11 + c.rnd(k, 64) * 17, 9 + c.rnd(k, 65) * 9, c.rnd(k, 66) * 3];
        const [s, q] = [Math.sin(g), Math.cos(g)];
        const P = [
          [-w, -d],
          [w, -d],
          [w, d],
          [-w, d],
        ].map(([u, t]) => [x + u * q + t * s, z - u * s + t * q]);
        far(c, P, Z(x, z), 13 + c.rnd(k, 67) ** 3 * 34, ["grid", "white", "bands", "grid", "rings"][Math.floor(c.rnd(k, 68) * 5)]); // prettier-ignore
      }
  },

  /** The house of David Schneiderman (1922), one of the first in the quarter: one room high, ochre plaster, red tiles, behind a wall of field stones with steps, between two very high palms. */
  schneiderman(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const OCHRE = [0.82, 0.66, 0.38];
    level(m.solid, ...at, (mb) => {
      for (const [k, half, deep] of [
        [0, 6, 4],
        [1, 4, 6],
        [2, 6, 4],
        [3, 4, 6],
      ]) {
        const g = F.a + (k * Math.PI) / 2;
        const O = front([at[0] + Math.sin(g) * deep, at[1] + Math.cos(g) * deep], [at[0] + Math.sin(g) * 40, at[1] + Math.cos(g) * 40]); // prettier-ignore
        const E = easel(mb, O, night);
        E.rect(0, 0, -0.5, half, 4.6, OCHRE);
        for (const u of half > 5 ? [-3.8, 0, 3.8] : [-1.8, 1.8]) {
          if (!k && !u) { E.rect(0, 0.04, 0.9, 0.62, 2.2, [0.25, 0.42, 0.3]); continue; } // prettier-ignore
          E.pane(u, 0.02, 1.9, 0.6, 1.4, { frame: [0.93, 0.9, 0.82], seed: k });
          for (const e of [-1, 1]) E.rect(u + e * 0.98, 0.06, 1.9, 0.3, 1.4, [0.25, 0.42, 0.3]);
        }
      }
      // the roof
      const y = 4.1;
      const TILE = [0.62, 0.25, 0.14];
      for (const e of [-1, 1]) {
        mb.quad(
          F.Q(-6.6, e * 4.6, y - 0.1),
          F.Q(6.6, e * 4.6, y - 0.1),
          F.Q(3, 0, y + 2.4),
          F.Q(-3, 0, y + 2.4),
          TILE,
          null,
          F.n(0, e, 1.6),
        );
        mb.tri(F.Q(e * 6.6, -4.6, y - 0.1), F.Q(e * 6.6, 4.6, y - 0.1), F.Q(e * 3, 0, y + 2.4), TILE.map((v) => v * 0.9), null, F.n(e, 0, 1.4)); // prettier-ignore
      }
      // steps between the walls, a rail, the blue sign
      for (let k = 0; k < 5; k++)
        mb.box(...F.Q(0, 11.2 - k * 0.45, k * 0.18), 1.3, 0.18, 0.24, [0.66, 0.62, 0.55], 1.3, 0.24);
      stick(mb, F.Q(3, 11.6, 0), F.Q(3, 11.6, 2.6), 0.05, [0.12, 0.22, 0.6], 5);
    });
    level(m.built, ...at, (mb) => { for (const e of [-1, 1]) { face(mb, F.Q(e * 1.4, 11.1, -0.6), F.Q(e * 11, 11.1, -0.6), F.Q(e * 11, 11.1, 1.35), F.Q(e * 1.4, 11.1, 1.35), F.n(0, 1), "ashlar", [1, 0.92, 0.78]); face(mb, F.Q(e * 1.4, 11.1, 1.35), F.Q(e * 11, 11.1, 1.35), F.Q(e * 11, 10.6, 1.35), F.Q(e * 1.4, 10.6, 1.35), UP, "concrete", [0.85, 0.8, 0.7]); } }); // prettier-ignore
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(2.3, 11.66, 1.5), F.Q(3.7, 11.66, 1.5), F.Q(3.7, 11.66, 2.7), F.Q(2.3, 11.66, 2.7), F.n(0, 1), "בית שניידרמן|1922", { bg: "#1f3f9c", fg: "#ffffff", weight: 900 })); // prettier-ignore
    for (const u of [-2.6, 5]) { const [X, Z] = F.P(u, 8); c.tree(c.home(X, Z).leaf, "palm", X, Z, 13.5, 1); c.shade(m.dark, X, Z, 2, 3, 1.6); } // prettier-ignore
    for (const [u, t] of [[-9, 7], [9, 6], [-8, -7], [8, -6]]) { const [X, Z] = F.P(u, t); c.tree(c.home(X, Z).leaf, "shady", X, Z, 8, 1); } // prettier-ignore
    for (let u = -10; u <= 10; u += 4) for (let t = -8; t <= 12; t += 4) c.mark(...F.P(u, t), 2.4);
  },

  /** The bridge of the diamond exchange: a closed passage of glass over the street, from tower to tower. from, to = its ends. */
  passage(c, { from, to, y = 9, high = 4.4 }) {
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const m = c.home(...mid);
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]) / 2;
    const F = front(mid, [mid[0] - (to[1] - from[1]), mid[1] + (to[0] - from[0])]);
    const zero = c.R.groundAt(...mid);
    const L = outward([F.P(-l, 2.2), F.P(l, 2.2), F.P(l, -2.2), F.P(-l, -2.2)]);
    L.forEach((A, i) => wall(c, "glass", A, L[(i + 1) % 4], zero + y, zero + y + high));
    level(m.solid, ...mid, (mb) => {
      for (const h of [y, y + high]) for (const e of [-1, 1]) mb.quad(F.Q(-l, -2.4, h + e * 0.25), F.Q(l, -2.4, h + e * 0.25), F.Q(l, 2.4, h + e * 0.25), F.Q(-l, 2.4, h + e * 0.25), [0.8, 0.8, 0.78], null, [0, e, 0]); // prettier-ignore
      for (const h of [y, y + high]) for (const e of [-1, 1]) mb.quad(F.Q(-l, e * 2.42, h - 0.3), F.Q(l, e * 2.42, h - 0.3), F.Q(l, e * 2.42, h + 0.3), F.Q(-l, e * 2.42, h + 0.3), [0.82, 0.82, 0.8], null, F.n(0, e)); // prettier-ignore
    });
  },
};
