// The great landmarks along the ring of Hadar, each built by hand after free photographs on Wikimedia Commons (none is shipped): the MadaTech (the first house of the Technion), the city hall, the
// market house of Talpiot, Beit HaKranot and the Ora cinema. The first three really stand a street or two away; here they stand where the road leads towards them, because whoever drives by has
// a second or two for each. Same workshop as hadarsights.js: u grows to the right of whoever looks at the front, t towards that person.
import { MB } from "../engine/gl.js";
import { block, face, level } from "./land.js";
import { arch, front, gate } from "./hadarsights.js";
import { person, put, stick } from "./people.js";
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const KURKAR = [1.42, 1.24, 0.94]; // its front looks north-east, away from the evening sun
const KURKAR2 = [0.56, 0.45, 0.29];
const SIGN = -20; // where the letters of the MadaTech stand on its lawn
const DARK = [0.07, 0.075, 0.09];
const LIT = [2.5, 1.9, 1.05];
const IRON = [0.13, 0.15, 0.17];

/** Painting with quads on the front of something: everything in its own metres. */
export function easel(mb, F, night = false) {
  const n = F.n(0, 1);
  const E = {
    /** A flat rectangle: its middle, its foot, half its width, its height. */
    rect: (u, t, y, w, h, col) => mb.quad(F.Q(u - w, t, y), F.Q(u + w, t, y), F.Q(u + w, t, y + h), F.Q(u - w, t, y + h), col, null, n), // prettier-ignore
    /** A box that sticks out of the wall by d. */
    slab(u, t, y, w, h, d, col) {
      E.rect(u, t + d, y, w, h, col);
      mb.quad(F.Q(u - w, t, y + h), F.Q(u + w, t, y + h), F.Q(u + w, t + d, y + h), F.Q(u - w, t + d, y + h), col, null, UP); // prettier-ignore
      mb.quad(F.Q(u - w, t, y), F.Q(u + w, t, y), F.Q(u + w, t + d, y), F.Q(u - w, t + d, y), col.map((v) => v * 0.6), null, DOWN); // prettier-ignore
      for (const e of [-1, 1]) mb.quad(F.Q(u + e * w, t, y), F.Q(u + e * w, t + d, y), F.Q(u + e * w, t + d, y + h), F.Q(u + e * w, t, y + h), col.map((v) => v * 0.85), null, F.n(e, 0)); // prettier-ignore
    },
    /** A window: a frame, glass that mirrors the sky in its upper half, bars; by night somebody is at home behind some of them. */
    pane(u, t, y, w, h, { frame = [0.8, 0.74, 0.62], bars = 1, rows = 1, seed = 0 } = {}) {
      const s = Math.sin(u * 12.9 + y * 78.2 + seed) * 43758.5;
      const lamp = night && s - Math.floor(s) < 0.42;
      E.slab(u, t, y - 0.14, w + 0.16, 0.12, 0.2, frame);
      E.rect(u, t + 0.03, y, w + 0.09, h + 0.09, frame);
      E.rect(u, t + 0.05, y, w, h * 0.55, lamp ? LIT : [0.05, 0.065, 0.085]);
      E.rect(u, t + 0.05, y + h * 0.55, w, h * 0.45, lamp ? LIT : [0.13, 0.19, 0.26]);
      for (let k = 1; k <= bars; k++) E.rect(u - w + (2 * w * k) / (bars + 1), t + 0.08, y, 0.045, h, frame);
      for (let k = 1; k <= rows; k++) E.rect(u, t + 0.08, y + (h * k) / (rows + 1) - 0.04, w, 0.08, frame);
    },
    /** A wall with an arched opening in it: from u0 to u1, y0 to y1; the arch stands in the middle on y0. Behind it the reveal, d deep. */
    opening(u0, u1, y0, y1, t, half, spring, rise, col, d, inner, pointed = false) {
      const mid = (u0 + u1) / 2;
      const A = arch(half, spring, rise, pointed, 16).map(([a, b]) => [mid + a, y0 + b]);
      const Q = (a, b, o = 0) => F.Q(a, t + o, b);
      for (const [a, b] of [[u0, mid - half], [mid + half, u1]]) mb.quad(Q(a, y0), Q(b, y0), Q(b, y1), Q(a, y1), col, null, n); // prettier-ignore
      for (let i = 1; i + 2 < A.length; i++) mb.quad(Q(...A[i]), Q(...A[i + 1]), Q(A[i + 1][0], y1), Q(A[i][0], y1), col, null, n); // prettier-ignore
      for (let i = 0; i + 1 < A.length; i++) {
        const [p, q] = [A[i], A[i + 1]];
        const m = [mid - (p[0] + q[0]) / 2, y0 + spring - (p[1] + q[1]) / 2];
        mb.quad(Q(...p), Q(...q), Q(...q, -d), Q(...p, -d), inner, null, F.n(m[0], 0, Math.min(0, m[1])));
      }
    },
  };
  return E;
}
/** The same quads, but of real stone: skin = "ashlar" (hewn) or "coop" (sawn). What an easel paints with it goes into the mesh of walls. */
const mason = (mb, skin) => ({ quad: (a, b, c, d, col, _, n) => face(mb, a, b, c, d, n, skin, col) });
/** A flag on a pole: Israel, or that of a city: the blue and white of Haifa (true), the blue with a green crest of Ramat Gan ("ramat"). size = 1: 2.7 m wide. */
export function flag(mb, F, u, t, y, high, city = false, size = 1) {
  stick(mb, F.Q(u, t, y), F.Q(u, t, y + high), 0.06, [0.82, 0.83, 0.84], 6);
  const [W, H] = [2.7 * size, 1.8 * size];
  const N = 6;
  const wave = (k) => Math.sin(k * 1.5) * 0.16 * size;
  const Q = (k, v) => F.Q(u + 0.06 + (W * k) / N, t + wave(k), y + high - 0.1 - H + v * H - k * 0.05);
  const bands = city === "ramat" ? [[0, 1, [0.08, 0.14, 0.48]]] : city ? [[0, 0.33, [0.12, 0.3, 0.68]], [0.33, 0.67, [0.93, 0.94, 0.96]], [0.67, 1, [0.12, 0.3, 0.68]]] : [[0, 0.12, null], [0.12, 0.27, 1], [0.27, 0.73, null], [0.73, 0.88, 1], [0.88, 1, null]]; // prettier-ignore
  for (let k = 0; k < N; k++) for (const [a, b, c] of bands) mb.quad(Q(k, a), Q(k + 1, a), Q(k + 1, b), Q(k, b), Array.isArray(c) ? c : c ? [0.1, 0.24, 0.72] : [0.94, 0.95, 0.97], null, F.n(0, 1)); // prettier-ignore
  if (city === "ramat") mb.quad(F.Q(u + W * 0.38, t + wave(3) + 0.03, y + high - 0.1 - H * 0.8), F.Q(u + W * 0.66, t + wave(3) + 0.03, y + high - 0.1 - H * 0.8), F.Q(u + W * 0.66, t + wave(3) + 0.03, y + high - 0.1 - H * 0.24), F.Q(u + W * 0.38, t + wave(3) + 0.03, y + high - 0.1 - H * 0.24), [0.2, 0.55, 0.28], null, F.n(0, 1)); // prettier-ignore
  if (city) return;
  // the star: two triangles, as outlines
  const mid = (a, b) =>
    F.Q(u + 0.06 + W * 0.5 + a * size, t + wave(3) + 0.03, y + high - 0.1 - H * 0.5 - 0.15 * size + b * size);
  for (const e of [1, -1])
    for (let i = 0; i < 3; i++) {
      const g = (i * 2 * Math.PI) / 3 + (e * Math.PI) / 2;
      const j = g + (2 * Math.PI) / 3;
      const P = (a, r) => mid(Math.cos(a) * r, Math.sin(a) * r);
      mb.quad(P(g, 0.36), P(j, 0.36), P(j, 0.27), P(g, 0.27), [0.1, 0.24, 0.72], null, F.n(0, 1));
    }
}
/** A long-necked one, painted all over by children. */
function dinosaur(mb, k) {
  const COL = [[[0.1, 0.42, 0.72], [0.9, 0.2, 0.15], [0.95, 0.75, 0.1], [0.92, 0.92, 0.9]], [[0.12, 0.55, 0.62], [0.55, 0.2, 0.6], [0.9, 0.45, 0.1], [0.3, 0.6, 0.2]]][k % 2]; // prettier-ignore
  const paint = (i) => COL[(i * 7 + 1) % 4];
  for (const [i, [x, z]] of [[-0.42, 0.75], [0.42, 0.75], [-0.42, -0.75], [0.42, -0.75]].entries()) mb.cyl(x, 0.55, z, 0.24, 1.2, paint(i), "y", 0.3, 9); // prettier-ignore
  mb.sphere(0, 1.65, 0, 0.78, 0.8, 1.45, COL[0], 14, 9);
  for (let i = 0; i < 12; i++) mb.sphere(Math.sin(i * 2.4) * 0.52, 1.65 + Math.cos(i * 2.4) * 0.5, -0.9 + i * 0.16, 0.3, 0.32, 0.3, paint(i + 2), 7, 5); // prettier-ignore
  const spine = (n, f, col) => { for (let i = 0; i < n; i++) stick(mb, f(i / n), f((i + 1) / n), 0.34 - (i / n) * 0.2, col(i), 8); }; // prettier-ignore
  spine(
    7,
    (u) => [0, 1.9 + u * 2.7 - u * u * 0.3, 1.1 + u * 1.1],
    (i) => paint(i + 1),
  );
  spine(
    6,
    (u) => [Math.sin(u * 2) * 0.3, 1.6 - u * 1.15, -1.2 - u * 2],
    (i) => paint(i),
  );
  mb.sphere(0, 4.35, 2.5, 0.24, 0.22, 0.42, COL[1], 9, 6);
  for (const e of [-1, 1]) mb.sphere(e * 0.17, 4.45, 2.6, 0.06, 0.06, 0.06, [0.03, 0.03, 0.03], 5, 4);
}
/** A lamp that lights a front from below, only by night. */
export const flood = (c, F, u, t, y = 1.2, r = 24, col = [2.6, 1.8, 0.85], pull = 0) => {
  if (!c.T.def.night) return;
  const [x, z] = F.P(u, t);
  c.lamps.push({ x, y: c.R.groundAt(x, z) + y, z, r, c: col, size: 0.5, pull });
};

export const HAIFA = {
  /** The first house of the Technion (Alexander Baerwald, 1912), today the MadaTech: a deep high arch with a white dome behind it, two wings with teeth on their walls, banners, a lawn with palms. */
  technion(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "ashlar", col = KURKAR) =>
        block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col);
      box(0, -9, -6, 46, 20.6, 8);
      box(0, -9.5, -6, 9.4, 27.4, 6);
      for (const e of [-1, 1]) box(e * 44.6, -8.6, -6, 1.8, 22.4, 8.4);
      // stones in their true size over both wings
      const stones = (u0, u1, t, y0, y1, col = KURKAR) => { for (let u = u0; u < u1 - 0.1; u += 4.4) for (let y = y0; y < y1 - 0.1; y += 2.9) face(mb, F.Q(u, t, y), F.Q(Math.min(u1, u + 4.4), t, y), F.Q(Math.min(u1, u + 4.4), t, Math.min(y1, y + 2.9)), F.Q(u, t, Math.min(y1, y + 2.9)), F.n(0, 1), "ashlar", col); }; // prettier-ignore
      stones(-42.8, -9.4, -0.9, -3, 14.6);
      stones(9.4, 42.8, -0.9, -3, 14.6);
      for (const e of [-1, 1]) stones(e * 44.6 - 1.8, e * 44.6 + 1.8, -0.1, -3, 16.4);
      // the gate house round its arch
      for (const e of [-1, 1]) stones(e * 7.85 - 1.55, e * 7.85 + 1.55, 2.02, -3, 21.4, [0.93, 0.81, 0.6]);
      // the great arch: a wall with a hole in it, the reveal, and the front of the hall far behind
      const S = easel(mason(mb, "ashlar"), F);
      S.opening(-6.3, 6.3, 0, 21.4, 2.05, 5.5, 10.4, 5.5, [0.93, 0.81, 0.6], 2.85, [0.72, 0.6, 0.42]);
      S.rect(0, -0.8, 0, 5.6, 16.2, [0.66, 0.54, 0.37]);
      // a wide stair with cheeks
      for (let k = 0; k < 9; k++) box(0, 7.4 - k * 0.55, -4, 4.4, 4.3 + k * 0.26, 0.6, "concrete", [0.9, 0.85, 0.74]);
      for (const e of [-1, 1]) box(e * 5, 5, -4, 0.55, 7.2, 3.4, "ashlar", KURKAR);
    });
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      const back = -0.8;
      const RIM = [0.74, 0.62, 0.42];
      const A = arch(5.5, 10.4, 5.5, false, 22);
      const B = arch(6.15, 10.4, 6.15, false, 22);
      for (let i = 0; i + 1 < A.length; i++) mb.quad(F.Q(A[i][0], 2.14, A[i][1]), F.Q(A[i + 1][0], 2.14, A[i + 1][1]), F.Q(B[i + 1][0], 2.14, B[i + 1][1]), F.Q(B[i][0], 2.14, B[i][1]), i % 2 ? RIM : [0.62, 0.5, 0.32], null, F.n(0, 1)); // prettier-ignore
      // three pointed doors with light behind them, three windows above, a round one on top
      for (const u of [-3.5, 0, 3.5]) {
        gate(mb, F, u, back + 0.1, 2.6, 1.25, 2.7, 1.8, night ? LIT : DARK, RIM, true, 0.24);
        E.rect(u, back + 0.16, 2.6, 0.05, 3.6, RIM);
        gate(mb, F, u, back + 0.1, 8.7, 0.95, 2.7, 0.8, night ? LIT : [0.09, 0.13, 0.19], RIM, true, 0.2);
        E.rect(u, back + 0.16, 8.7, 0.05, 3.2, RIM);
        E.rect(u, back + 0.16, 10.2, 0.95, 0.08, RIM);
      }
      E.slab(0, back, 7.6, 5.4, 0.35, 0.5, RIM);
      E.slab(0, 2.05, 20.7, 9.6, 0.5, 0.35, RIM);
      // wings: pairs of windows on two floors, a round hole over each pair, arches of the cellar below
      for (const e of [-1, 1])
        for (let k = 0; k < 6; k++) {
          const u = e * (13.6 + k * 5.25);
          for (const y of [3.1, 8.4])
            for (const d of [-0.98, 0.98]) E.pane(u + d, -0.86, y, 0.78, 3.3, { bars: 1, rows: 2, seed: k });
          for (const d of [-0.98, 0.98]) mb.cyl(...F.Q(u + d, -0.86, 13.2), 0.26, 0.1, DARK, Math.abs(Math.cos(F.a)) > 0.7 ? "z" : "x", 0.26, 10); // prettier-ignore
          gate(mb, F, u, -0.8, -0.7, 1.9, 0.9, 1.5, [0.05, 0.045, 0.04], RIM, true, 0.28);
        }
      for (const e of [-1, 1]) E.slab(e * 26, -0.9, 7.2, 16.7, 0.22, 0.18, RIM);
      // the teeth on its walls: sharp ones, two by two with a notch between them
      const tooth = (u, t, y, w = 0.62, h = 1.55) => {
        const P = [[-w, 0], [w, 0], [w, h * 0.35], [w * 0.72, h], [0, h * 0.42], [-w * 0.72, h], [-w, h * 0.35]]; // prettier-ignore
        for (const o of [0, -0.5]) for (let i = 1; i < P.length; i++) mb.tri(F.Q(u, t + o, y), F.Q(u + P[i - 1][0], t + o, y + P[i - 1][1]), F.Q(u + P[i][0], t + o, y + P[i][1]), KURKAR2.map((v) => v * 1.12), null, F.n(0, o ? -1 : 1)); // prettier-ignore
        for (let i = 2; i < P.length; i++) mb.quad(F.Q(u + P[i - 1][0], t, y + P[i - 1][1]), F.Q(u + P[i][0], t, y + P[i][1]), F.Q(u + P[i][0], t - 0.5, y + P[i][1]), F.Q(u + P[i - 1][0], t - 0.5, y + P[i - 1][1]), KURKAR2, null, UP); // prettier-ignore
      };
      for (const e of [-1, 1]) {
        for (let u = 10.6; u < 42.4; u += 1.62) tooth(e * u, -1, 14.6);
        for (const d of [-1.2, 0, 1.2]) tooth(e * 44.6 + d, -0.2, 16.4, 0.5, 1.3);
      }
      for (let u = -8.6; u < 8.7; u += 1.72) tooth(u, 2, 21.4, 0.62, 1.2);
      // the white dome on a drum with windows, ribs and a knob
      const [R, y0] = [7.2, 24.2];
      const at2 = (g, r, y) => F.Q(Math.cos(g) * r, -9.5 + Math.sin(g) * r, y);
      const N = 24;
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
        const g = (a + b) / 2;
        const out = F.n(Math.cos(g), Math.sin(g));
        mb.quad(at2(a, R, 21), at2(b, R, 21), at2(b, R, y0), at2(a, R, y0), i % 2 ? KURKAR2 : night ? LIT : [0.12, 0.17, 0.23], null, out); // prettier-ignore
        mb.quad(at2(a, R + 0.35, y0), at2(b, R + 0.35, y0), at2(b, R + 0.35, y0 + 0.4), at2(a, R + 0.35, y0 + 0.4), RIM, null, out); // prettier-ignore
        for (let j = 0; j < 7; j++) {
          const [v, w] = [(j / 7) * 1.5708, ((j + 1) / 7) * 1.5708];
          const D = (h, q) => at2(h, Math.cos(q) * R, y0 + 0.4 + Math.sin(q) * R * 0.72);
          const o = (v + w) / 2;
          mb.quad(D(a, v), D(b, v), D(b, w), D(a, w), i % 3 ? [0.72, 0.75, 0.77] : [0.55, 0.59, 0.62], null, F.n(Math.cos(g) * Math.cos(o), Math.sin(g) * Math.cos(o), Math.sin(o))); // prettier-ignore
        }
      }
      const top = y0 + 0.4 + R * 0.72;
      mb.sphere(...F.Q(0, -9.5, top + 0.3), 0.5, 0.5, 0.5, [0.9, 0.68, 0.2], 10, 7);
      stick(mb, F.Q(0, -9.5, top), F.Q(0, -9.5, top + 2.4), 0.07, [0.9, 0.68, 0.2], 6);
      flag(mb, F, -8.4, 1, 21.4, 7);
      flag(mb, F, 8.4, 1, 21.4, 7, true);
      // things to play with on the lawn: a globe on its axis, three gears, a pair of dishes that carry a whisper across
      {
        const [u, t] = [-36, 14];
        mb.cyl(...F.Q(u, t, 0.2), 1.5, 1.4, [0.75, 0.7, 0.6], "y", 1.2, 14);
        mb.sphere(...F.Q(u, t, 3.4), 2.3, 2.3, 2.3, [0.08, 0.32, 0.66], 18, 12);
        for (const [a, b, r] of [[0.5, 0.35, 0.95], [1.9, 0.55, 0.8], [1.2, -0.4, 0.7], [2.7, -0.1, 0.85], [0.1, -0.6, 0.6], [2.2, 0.9, 0.6]]) mb.sphere(...F.Q(u + Math.cos(a) * Math.cos(b) * 1.72, t + Math.sin(a) * Math.cos(b) * 1.72, 3.4 + Math.sin(b) * 1.72), r, r, r, [0.3, 0.56, 0.2], 9, 6); // prettier-ignore
        stick(mb, F.Q(u - 1.2, t, 0.9), F.Q(u + 1.2, t, 6), 0.09, [0.9, 0.68, 0.2], 6);
      }
      // two of the painted dinosaurs that stand in its yard
      for (const [u, t, turn, k, S2] of [
        [31, 21, 0.5, 0, 1.5],
        [38, 17, -0.4, 1, 1.15],
      ]) {
        const [x, z] = F.P(u, t);
        const y = c.R.groundAt(x, z) - c.R.groundAt(...at);
        put(mb, x, z, F.a + turn + 1.5708, (d) => dinosaur(d, k), S2, y);
      }
      const gear = (u, t, y, r, teeth, col, turn) => {
        const P = [];
        for (let i = 0; i < teeth * 4; i++) {
          const g = (i / (teeth * 4)) * 6.2832 + turn;
          const q = i % 4 < 2 ? r : r * 0.8;
          P.push([Math.cos(g) * q, Math.sin(g) * q]);
        }
        const Q = ([a, b], o, k = 1) => F.Q(u + a * k, t + o, y + b * k);
        P.forEach((p, i) => {
          const q = P[(i + 1) % P.length];
          for (const o of [0.25, -0.25])
            mb.quad(Q(p, o), Q(q, o), Q(q, o, 0.32), Q(p, o, 0.32), col, null, F.n(0, Math.sign(o)));
          mb.quad(Q(p, 0.25), Q(q, 0.25), Q(q, -0.25), Q(p, -0.25), col.map((v) => v * 0.7), null, F.n(p[0], 0, p[1])); // prettier-ignore
        });
        mb.cyl(...F.Q(u, t - 0.5, y - r - 0.2), 0.16, r * 2, IRON, "y", 0.16, 6);
      };
      gear(20, 15, 3.1, 2.4, 12, [0.86, 0.16, 0.12], 0);
      gear(24, 15, 4.2, 1.7, 9, [0.95, 0.66, 0.08], 0.2);
      gear(22.6, 15, 1.7, 1.15, 7, [0.1, 0.45, 0.72], 0.1);
    });
    // long banners on the wings, and the name in large letters on the lawn
    level(m.board, ...at, (mb) => {
      const n = F.n(0, 1);
      for (const [u, col, text] of [
        [-23.9, "#1a9a5b", "חלל"],
        [-34.6, "#d8322a", "רובוטים"],
        [23.9, "#f0a21a", "אש"],
        [34.6, "#1f5fc0", "חשמל"],
      ]) {
        // prettier-ignore
        c.boards.panel(mb, F.Q(u - 0.9, -0.55, 3), F.Q(u + 0.9, -0.55, 3), F.Q(u + 0.9, -0.55, 11.4), F.Q(u - 0.9, -0.55, 11.4), n, " ", { bg: col, fg: col }); // prettier-ignore
        c.boards.panel(mb, F.Q(u - 0.88, -0.5, 9.4), F.Q(u + 0.88, -0.5, 9.4), F.Q(u + 0.88, -0.5, 10.8), F.Q(u - 0.88, -0.5, 10.8), n, text, { bg: col, fg: "#ffffff", weight: 900 }); // prettier-ignore
      }
      const COL = ["#d8322a", "#f0a21a", "#1a9a5b", "#1f8fc0", "#5a3fb0", "#d2407e"];
      [..."המדעטק"].forEach((l, i) => {
        const u = SIGN + 9.4 - i * 3.76;
        c.boards.panel(mb, F.Q(u - 1.65, 24.06, 0.5), F.Q(u + 1.65, 24.06, 0.5), F.Q(u + 1.65, 24.06, 3.8), F.Q(u - 1.65, 24.06, 3.8), n, l, { bg: COL[i], fg: "#ffffff", weight: 900, square: true }); // prettier-ignore
      });
    });
    level(m.solid, ...at, (mb) => {
      const COL = [[0.7, 0.05, 0.03], [0.85, 0.35, 0.02], [0.02, 0.32, 0.1], [0.02, 0.27, 0.52], [0.1, 0.05, 0.42], [0.62, 0.06, 0.2]]; // prettier-ignore
      const E = easel(mb, F);
      COL.forEach((col, i) => E.slab(SIGN + 9.4 - i * 3.76, 22.7, 0.4, 1.7, 3.5, 1.3, col));
      E.slab(SIGN, 22.4, -1.5, 12, 1.9, 1.9, [0.62, 0.56, 0.46]);
    });
    // the way through the lawn, in pale stone; palms on both sides, the cypress beside the gate
    for (let t = 9; t < 58; t += 3)
      for (const u of [-2.4, 2.4]) {
        const [x, z] = F.P(u, t + 1.5);
        if (c.nearest(x, z).d < 10) continue;
        const y0 = c.R.groundAt(x, z);
        const Q = (a, b) => { const [X, Z] = F.P(a, b); return [X, c.R.groundAt(X, Z) - y0 + 0.1, Z]; }; // prettier-ignore
        level(c.home(x, z).flat, x, z, (mb) => face(mb, Q(u - 1.1, t), Q(u + 1.1, t), Q(u + 1.1, t + 3), Q(u - 1.1, t + 3), UP, "paving", [0.95, 0.88, 0.74])); // prettier-ignore
      }
    const plant = (kind, u, t, k) => c.grow(kind, ...F.P(u, t), c.KIND[kind] * k, 1);
    plant("cypress", 11.4, 3.4, 1.05);
    plant("cypress", -11.2, 3.2, 0.62);
    for (const [u, t] of [[-7.5, 12], [8, 20], [9, 38], [32, 13]]) if (c.nearest(...F.P(u, t)).d > 13) plant("palm", u, t, 1.25); // prettier-ignore
    for (const e of [-1, 1]) flood(c, F, e * 17, 17, 5, 48, [4.6, 3.2, 1.5], 95);
    flood(c, F, 0, 1, 9, 14, [2.6, 1.7, 0.7], 60);
    c.shade(m.dark, ...at, 26, 92, 20);
    for (let u = -48; u <= 48; u += 5) for (let t = -18; t < 12; t += 5) c.mark(...F.P(u, t), 3);
    for (let u = -14; u <= 14; u += 4) for (let t = 12; t < 58; t += 4) c.mark(...F.P(u, t), 3);
  },

  /** The city hall (Benjamin Haikin, 1942): a tall slab of pale stone with one great arch that goes in by steps, the arms of the city over it, plain wings with square windows, flags. */
  cityhall(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const PALE = [0.83, 0.79, 0.71];
    const JOINT = [0.68, 0.64, 0.56];
    const [W0, W1, WH] = [7.8, 18.2, 17.2]; // half the width of the slab, how far the wings reach, how high they are
    const [y0, spring] = [1.4, 11.6];
    const steps = [4.9, 4.35, 3.8, 3.2];
    level(m.built, ...at, (mb) => {
      const box = (u, t, y, w, h, d, skin = "coop", col = [1, 0.96, 0.88]) => block(mb, ...F.Q(u, t, y), w, h, d, F.a, skin, col); // prettier-ignore
      box(0, -10.6, -5, W0, 31.4, 7);
      for (const e of [-1, 1]) box((e * (W0 + W1)) / 2, -11.6, -5, (W1 - W0) / 2 + 0.2, WH + 5, 8.4);
      for (let k = 0; k < 5; k++) box(0, 4.6 - k * 0.7, -4, 8.6 - k * 0.3, 4.2 + k * 0.28, 0.7, "concrete", [0.95, 0.92, 0.85]); // prettier-ignore
      for (const e of [-1, 1]) box(e * 8.6, 3.6, -4, 1.6, 5.4, 2.4, "coop");
      // the front of the slab, and the arch that goes in by four steps
      const M = mason(mb, "coop");
      const S = easel(M, F);
      const tone = [1, 0.95, 0.86];
      S.rect(0, 0, -4, W0, y0 + 4, tone);
      S.opening(-W0, W0, y0, 26.4, 0, steps[0], spring, steps[0], tone, 0.7, [0.84, 0.79, 0.7]);
      for (const e of [-1, 1]) M.quad(F.Q(e * W0, 0, -4), F.Q(e * W0, -4, -4), F.Q(e * W0, -4, 26.4), F.Q(e * W0, 0, 26.4), tone, null, F.n(e, 0)); // prettier-ignore
      for (let i = 1; i < steps.length; i++) {
        const [a, b] = [steps[i - 1], steps[i]].map((q) => arch(q, spring, q, false, 20));
        const t = -0.7 * i;
        const Q = (p, o) => F.Q(p[0], o, y0 + p[1]);
        for (let k = 0; k + 1 < a.length; k++) {
          M.quad(Q(a[k], t), Q(a[k + 1], t), Q(b[k + 1], t), Q(b[k], t), [1, 0.92, 0.78], null, F.n(0, 1));
          M.quad(Q(b[k], t), Q(b[k + 1], t), Q(b[k + 1], t - 0.7), Q(b[k], t - 0.7), [0.84, 0.78, 0.67], null, F.n(-(b[k][0] + b[k + 1][0]) / 2, 0, spring - b[k][1])); // prettier-ignore
        }
      }
    });
    const lie = (u, t) => c.R.groundAt(...F.P(u, t)) - c.R.groundAt(...at) + 0.16;
    for (let k = -4; k < 5; k++) level(m.flat, ...at, (mb) => face(mb, F.Q(k * 1.9, 4.8, lie(k * 1.9, 4.8) + 0.03), F.Q(k * 1.9 + 1.9, 4.8, lie(k * 1.9 + 1.9, 4.8) + 0.03), F.Q(k * 1.9 + 1.9, 9.8, lie(k * 1.9 + 1.9, 9.8) + 0.03), F.Q(k * 1.9, 9.8, lie(k * 1.9, 9.8) + 0.03), UP, "paving", k % 2 ? [0.32, 0.31, 0.3] : [0.95, 0.9, 0.8])); // prettier-ignore
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      // the window as high as a house, the doors of black iron below it
      const back = -2.75;
      gate(
        mb,
        F,
        0,
        back,
        y0,
        3.2,
        spring,
        3.2,
        PALE.map((v) => v * 0.8),
        null,
      );
      gate(
        mb,
        F,
        0,
        back + 0.08,
        y0 + 4.4,
        2.2,
        8.4,
        2.2,
        night ? [2.3, 1.9, 1.2] : [0.06, 0.1, 0.16],
        [0.9, 0.87, 0.8],
        false,
        0.28,
      );
      for (const u of [-1.1, 0, 1.1]) E.rect(u, back + 0.14, y0 + 4.4, 0.06, 10, [0.2, 0.22, 0.25]);
      for (let y = y0 + 5.8; y < y0 + 14; y += 1.35) E.rect(0, back + 0.14, y, 2.1, 0.09, [0.2, 0.22, 0.25]);
      E.slab(0, back, y0 + 3.7, 2.5, 0.35, 0.5, [0.92, 0.89, 0.82]);
      E.rect(0, back + 0.1, y0, 1.7, 3.7, [0.05, 0.05, 0.055]);
      for (const u of [-0.85, 0.85]) for (let k = 0; k < 4; k++) E.rect(u, back + 0.14, y0 + 0.25 + k * 0.86, 0.66, 0.66, [0.16, 0.13, 0.08]); // prettier-ignore
      // the arms: a fortress on a shield
      const SHADE = JOINT.map((v) => v * 0.72);
      const S = [[-1.15, 1.5], [1.15, 1.5], [1.15, 0.1], [0, -1.15], [-1.15, 0.1]]; // prettier-ignore
      for (let i = 1; i + 1 < S.length; i++) mb.tri(F.Q(S[0][0], 0.14, 21.7 + S[0][1]), F.Q(S[i][0], 0.14, 21.7 + S[i][1]), F.Q(S[i + 1][0], 0.14, 21.7 + S[i + 1][1]), [0.13, 0.3, 0.62], null, F.n(0, 1)); // prettier-ignore
      E.rect(0, 0.2, 21.4, 0.72, 0.9, [0.93, 0.9, 0.82]);
      for (const u of [-0.55, 0, 0.55]) E.rect(u, 0.2, 22.3, 0.16, 0.4, [0.93, 0.9, 0.82]);
      E.rect(0, 0.25, 21.4, 0.2, 0.55, [0.13, 0.3, 0.62]);
      E.slab(0, 0, 26.1, W0 + 0.15, 0.6, 0.3, [0.9, 0.86, 0.78]);
      // the stones over the arch, laid like the rays of the sun
      for (let k = 0; k <= 16; k++) {
        const g = (k / 16) * Math.PI;
        const [a, b] = [Math.cos(g), Math.sin(g)];
        const P = (q, o) => F.Q(a * q - b * o, 0.05, y0 + spring + b * q + a * o);
        mb.quad(P(5, -0.035), P(5, 0.035), P(6.4, 0.035), P(6.4, -0.035), SHADE, null, F.n(0, 1));
      }
      // wings
      for (const e of [-1, 1]) {
        E.slab((e * (W0 + W1)) / 2, -3.15, WH - 0.2, (W1 - W0) / 2 + 0.3, 0.45, 0.3, [0.9, 0.86, 0.78]);
        for (let k = 0; k < 3; k++) for (const [n, y] of [1.6, 5.7, 9.8, 13.6].entries()) E.pane(e * (9.7 + k * 3.25), -3.12, y, 0.82, n < 2 ? 2.3 : 1.7, { frame: [0.92, 0.89, 0.82], bars: 1, rows: 1, seed: k + n }); // prettier-ignore
        // a pot with an agave beside the door, a lamp on the wall
        mb.cyl(...F.Q(e * 4.6, 1.8, 1.8), 0.55, 1, [0.8, 0.77, 0.7], "y", 0.75, 12);
        for (let k = 0; k < 9; k++) {
          const g = k * 0.698;
          mb.tri(F.Q(e * 4.6 + Math.cos(g) * 0.12, 1.8 + Math.sin(g) * 0.12, 2.2), F.Q(e * 4.6 - Math.sin(g) * 0.14, 1.8 + Math.cos(g) * 0.14, 2.2), F.Q(e * 4.6 + Math.cos(g) * 0.85, 1.8 + Math.sin(g) * 0.85, 3.3), [0.3, 0.46, 0.33], null, F.n(Math.cos(g), Math.sin(g), 0.6)); // prettier-ignore
        }
      }
      // its sides and its back, which one drives past on the way there
      for (const [u, t, uu, tt, half] of [
        [W1 + 0.2, -11.6, 60, -11.6, 8.4],
        [-W1 - 0.2, -11.6, -60, -11.6, 8.4],
        [0, -20.05, 0, -60, 17.5],
      ]) {
        const B = easel(mb, front(F.P(u, t), F.P(uu, tt)), night);
        for (let a = -half + 1.9; a < half - 1; a += 3.2) for (const [n, y] of [1.6, 5.7, 9.8, 13.6].entries()) B.pane(a, 0.08, y, 0.8, n < 2 ? 2.2 : 1.7, { frame: [0.92, 0.89, 0.82], seed: a + n }); // prettier-ignore
        B.slab(0, 0, WH - 0.2, half, 0.45, 0.3, [0.9, 0.86, 0.78]);
      }
      for (let u = -19; u <= 19; u += 2.6) mb.cyl(...F.Q(u, 9.6, lie(u, 9.6) + 0.45), 0.09, 0.9, DARK, "y", 0.09, 7);
      stick(mb, F.Q(0, -8, 26), F.Q(0, -8, 34), 0.12, [0.8, 0.8, 0.8], 6);
      flag(mb, F, -11.2, 4.4, -0.3, 9.5);
      flag(mb, F, -14.6, 4.6, -0.3, 9.5, true);
      // beds with red flowers on both sides of the stripes of the forecourt
      for (const e of [-1, 1])
        for (let k = 0; k < 9; k++) mb.sphere(...F.Q(e * (11.4 + k * 0.8), 6.4 + (k % 2) * 0.5, lie(e * 12, 6.4) + 0.3), 0.5, 0.36, 0.5, k % 3 ? [0.16, 0.38, 0.12] : [0.85, 0.12, 0.12], 7, 4); // prettier-ignore
      // somebody has come about a form
      for (const [u, t, turn, k] of [
        [2.6, 6.5, 3, 1],
        [3.4, 7.1, 2.4, 2],
        [-5, 7.8, 0.6, 3],
        [-15, 7.6, 1.2, 4],
        [16, 7.4, 4, 5],
      ]) {
        const [x, z] = F.P(u, t);
        person(mb, { x, z, y: c.R.groundAt(x, z) - c.R.groundAt(...at) + 0.05, yaw: F.a + turn, shirt: [[0.75, 0.15, 0.12], [0.1, 0.35, 0.6], [0.85, 0.7, 0.2], [0.2, 0.5, 0.3], [0.9, 0.9, 0.88]][k % 5], skin: k, hair: k }); // prettier-ignore
      }
    });
    level(m.board, ...at, (mb) => {
      const style = { bg: "#d9ccb0", fg: "#3a3428", weight: 900 };
      const back0 = -2.1;
      c.boards.panel(mb, F.Q(5.3, 0.06, 4.6), F.Q(7.5, 0.06, 4.6), F.Q(7.5, 0.06, 6), F.Q(5.3, 0.06, 6), F.n(0, 1), "היכל העירייה|دار البلدية|CITY HALL", style); // prettier-ignore
      c.boards.panel(mb, F.Q(-1.6, back0, 5.12), F.Q(1.6, back0, 5.12), F.Q(1.6, back0, 5.75), F.Q(-1.6, back0, 5.75), F.n(0, 1), "חיפה", { bg: "#ece6d6", fg: "#22252a", weight: 900 }); // prettier-ignore
    });
    for (const e of [-1, 1]) flood(c, F, e * 9, 9, 3, 40, [4.4, 3.4, 2], 95);
    c.shade(m.dark, ...at, 16, 60, 14);
    for (let u = -20; u <= 20; u += 4) for (let t = -18; t < 11; t += 4) c.mark(...F.P(u, t), 2.6);
  },

  /** The market house of Talpiot (Moshe Gerstel, 1940): bands of concrete that run round a corner, slats between them, a stair behind tall fins, and the market that runs out of its gates. */
  market(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const [OCHRE, SHADOW] = [
      [0.76, 0.6, 0.4],
      [0.2, 0.15, 0.1],
    ];
    const [L, S, R] = [-22, 13, 9]; // it begins at the left, runs straight to S, and goes round a corner of radius R
    const H = 16.4;
    /** The line of its front, o metres outside it. */
    const path = (o) => {
      const P = [[L, -o === 0 ? 0 : o]];
      for (let u = L + 5; u < S; u += 5) P.push([u, o]);
      for (let k = 0; k <= 9; k++) {
        const g = (k / 9) * 1.5708;
        P.push([S + Math.sin(g) * (R + o), -R + Math.cos(g) * (R + o)]);
      }
      P.push([S + R + o, -20]);
      return P;
    };
    level(m.built, ...at, (mb) => {
      block(mb, ...F.Q(-4.5, -12, -5), 17.4, H + 4.8, 8, F.a, "concrete", [0.8, 0.66, 0.46], "roof");
      block(mb, ...F.Q(13, -14, -5), 8.4, H + 4.8, 5.6, F.a, "concrete", [0.8, 0.66, 0.46], "roof");
      block(mb, ...F.Q(-4, -12, H), 6, 3.2, 4.4, F.a, "concrete", [0.85, 0.7, 0.5], "roof");
    });
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      /** A band along the whole front: from y0 to y1, o metres out. */
      const band = (y0, y1, o, col, lid = true) => {
        const P = path(o);
        const I = path(-0.6);
        for (let i = 0; i + 1 < P.length; i++) {
          const [p, q] = [P[i], P[i + 1]];
          const n = F.n(-(q[1] - p[1]), q[0] - p[0]);
          mb.quad(F.Q(...p, y0), F.Q(...q, y0), F.Q(...q, y1), F.Q(...p, y1), col, null, n);
          if (!lid) continue;
          mb.quad(
            F.Q(...p, y1),
            F.Q(...q, y1),
            F.Q(...I[i + 1], y1),
            F.Q(...I[i], y1),
            col.map((v) => v * 1.05),
            null,
            UP,
          );
          mb.quad(
            F.Q(...p, y0),
            F.Q(...q, y0),
            F.Q(...I[i + 1], y0),
            F.Q(...I[i], y0),
            col.map((v) => v * 0.45),
            null,
            DOWN,
          );
        }
      };
      band(4.2, H, 0, SHADOW, false);
      const floors = [4.2, 8.3, 12.4];
      for (const y of floors) {
        band(y, y + 1.5, 0.95, OCHRE);
        for (let k = 0; k < 3; k++)
          band(
            y + 2 + k * 0.62,
            y + 2.24 + k * 0.62,
            0.6,
            OCHRE.map((v) => v * 0.86),
          );
      }
      band(
        H - 0.7,
        H + 0.7,
        0.95,
        OCHRE.map((v) => v * 1.06),
      );
      if (night)
        for (const y of floors)
          for (let u = L + 2; u < S; u += 5.2) if (Math.sin(u * 7.7 + y) > 0.1) E.rect(u, 0.12, y + 1.6, 1.9, 2.3, LIT);
      // the stair: a tower with six tall fins
      E.slab(-14.2, 0, 3.4, 4.4, H + 0.4, 1.1, [0.5, 0.38, 0.24]);
      for (let k = 0; k < 6; k++) E.slab(-17.8 + k * 1.44, 1.1, 3.6, 0.24, H + 1, 1.7, [0.88, 0.72, 0.5]);
      E.slab(-14.2, 0, H + 3.8, 4.7, 0.5, 3, [0.88, 0.72, 0.5]);
      // the gates: one looks in, and it is bright in there
      E.rect(-4.5, 0.02, -2, 17.5, 6.2, [0.09, 0.07, 0.055]);
      const FRUIT = [[0.93, 0.45, 0.04], [0.8, 0.08, 0.06], [0.28, 0.56, 0.1], [0.96, 0.8, 0.12], [0.45, 0.1, 0.32], [0.66, 0.78, 0.2]]; // prettier-ignore
      for (let k = 0; k < 5; k++) {
        const u = -7 + k * 4.7;
        if (u > S) break;
        E.rect(u, 0.06, 0, 1.95, 3.5, night ? [2.4, 1.9, 1.1] : [0.5, 0.4, 0.24]);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 3; j++)
            E.rect(u - 1.6 + i * 0.64, 0.1 + j * 0.02, 0.5 + j * 0.62, 0.27, 0.5, FRUIT[(i * 5 + j * 2 + k) % 6]);
        E.slab(u - 2.35, 0, -2, 0.3, 6.2, 0.7, OCHRE);
      }
      // umbrellas and tables in front, people who feel the tomatoes
      const CLOTH = [
        [0.86, 0.14, 0.1],
        [0.95, 0.94, 0.9],
        [0.1, 0.45, 0.26],
        [0.98, 0.72, 0.08],
        [0.1, 0.36, 0.68],
      ];
      for (let k = 0; k < 6; k++) {
        const [u, t] = [-9 + k * 4.4 + (k % 2), 7 + (k % 2) * 3.4];
        const [x, z] = F.P(u, t);
        const g = c.R.groundAt(x, z) - c.R.groundAt(...at);
        const top = g + 3.1;
        mb.cyl(...F.Q(u, t, g + 1.5), 0.05, 3, [0.85, 0.85, 0.83], "y", 0.05, 6);
        for (let i = 0; i < 8; i++) {
          const [a, b] = [(i / 8) * 6.2832, ((i + 1) / 8) * 6.2832];
          const Q = (h, r, y) => F.Q(u + Math.cos(h) * r, t + Math.sin(h) * r, y);
          const col = i % 2 ? CLOTH[1] : CLOTH[(k * 2) % 5];
          mb.tri(
            Q(a, 0, top),
            Q(a, 1.9, top - 0.6),
            Q(b, 1.9, top - 0.6),
            col,
            null,
            F.n(Math.cos((a + b) / 2) * 0.4, Math.sin((a + b) / 2) * 0.4, 1),
          );
          mb.tri(
            Q(a, 0, top - 0.02),
            Q(a, 1.9, top - 0.62),
            Q(b, 1.9, top - 0.62),
            col.map((v) => v * 0.5),
            null,
            DOWN,
          );
        }
        for (let i = 0; i < 6; i++) {
          const [a, b] = [u - 1 + (i % 3), t - 0.45 + (i > 2 ? 0.9 : 0)];
          mb.box(...F.Q(a, b, g), 0.46, 0.75, 0.42, [0.5, 0.36, 0.2], 0.46, 0.42);
          for (let j = 0; j < 4; j++)
            mb.sphere(
              ...F.Q(a - 0.2 + (j % 2) * 0.4, b - 0.18 + (j >> 1) * 0.36, g + 0.82),
              0.23,
              0.2,
              0.23,
              FRUIT[(i + k) % 6],
              6,
              4,
            );
        }
        person(mb, { x: F.P(u + 1.9, t + 0.6)[0], z: F.P(u + 1.9, t + 0.6)[1], y: g, yaw: F.a + 2 + k, shirt: CLOTH[(k * 3 + 2) % 5], skin: k, hair: k * 2, pose: k === 2 ? "wave" : "stand", hat: k % 3 ? undefined : [0.95, 0.9, 0.75] }); // prettier-ignore
      }
      E.slab(1, 0.95, 4.35, 10.6, 3.6, 0.3, [0.05, 0.25, 0.14]);
    });
    level(m.board, ...at, (mb) => {
      const n = F.n(0, 1);
      c.boards.panel(mb, F.Q(-3.7, 1.3, 4.45), F.Q(5.7, 1.3, 4.45), F.Q(5.7, 1.3, 7.85), F.Q(-3.7, 1.3, 7.85), n, "שוק תלפיות", { bg: "#0f6b3c", fg: "#fff3c4", weight: 900 }); // prettier-ignore
      c.boards.panel(mb, F.Q(6.4, 1.3, 4.6), F.Q(11.2, 1.3, 4.6), F.Q(11.2, 1.3, 7.7), F.Q(6.4, 1.3, 7.7), n, "הכול טרי|הכול בזול", { bg: "#c8202c", fg: "#ffffff", weight: 900 }); // prettier-ignore
    });
    for (const u of [-12, 9]) flood(c, F, u, 11, 4, 36, [4.2, 3, 1.6], 90);
    c.shade(m.dark, ...at, 16, 48, 14);
    for (let u = -24; u <= 24; u += 4) for (let t = -20; t < 56; t += 4) c.mark(...F.P(u, t), 2.6);
  },

  /** Beit HaKranot (Joseph Klarwein, 1937), its high end at Herzl 16: four floors of sawn stone with small windows, and before its right end the round hall with its portal towards the junction. */
  kranot(c, { at, face: f, half }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const zero = c.R.groundAt(...at);
    const lie = (u, t) => c.R.groundAt(...F.P(u, t)) - zero;
    const [R, U, T0] = [8.4, half - 8.6, 4]; // the hall: its radius, and where its middle stands
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      const y = Math.max(...[-half, 0, half].map((u) => lie(u, 0))) + 3.7;
      // three rows of square windows, deep in the wall, many with their shutter half down
      for (let k = 0; k < 3; k++)
        for (let i = 0; i * 2.32 < 2 * half - 2; i++) {
          const u = -half + 1.35 + i * 2.32;
          const v = Math.sin(i * 5.1 + k * 9.7) * 43758.5;
          const r = v - Math.floor(v);
          const Y = y + 1.05 + k * 3.15;
          E.pane(u, 0.1, Y, 0.74, 1.4, { frame: [0.74, 0.65, 0.5], bars: 1, rows: 0, seed: i });
          if (k && r > 0.35) E.rect(u, 0.2, Y + 1.4 * (1 - r * 0.8), 0.74, 1.4 * r * 0.8, [0.86, 0.85, 0.8]);
          if (k && r < 0.07) mb.box(...F.Q(u, 0.42, Y - 0.6), 0.42, 0.55, 0.42, [0.9, 0.9, 0.88]);
        }
      E.slab(0, 0, y + 9.75, half, 0.4, 0.3, [0.8, 0.7, 0.53]);
      stick(mb, F.Q(3, 0.15, y), F.Q(3, 0.15, y + 10), 0.06, [0.7, 0.68, 0.62], 6);
    });
    const [X, Z] = F.P(U, T0);
    const g = c.R.groundAt(X, Z);
    const N = 30;
    const P = (a, r, h) => [X + Math.sin(a) * r, h, Z + Math.cos(a) * r];
    level(m.built, X, Z, (mb) => {
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
        for (const [y0, y1] of [[-1.5, 2], [2, 5.4]]) face(mb, P(a, R, y0), P(b, R, y0), P(b, R, y1), P(a, R, y1), [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)], "coop", [0.95, 0.93, 0.9]); // prettier-ignore
      }
    });
    const way = Math.atan2(f[0] - at[0], f[1] - at[1]);
    // u to the right of whoever stands before it is a smaller angle: the portal looks to the left, up Herzl
    const spot = (a) => front([X + Math.sin(a) * R, Z + Math.cos(a) * R], [X + Math.sin(a) * 30, Z + Math.cos(a) * 30]);
    level(m.solid, X, Z, (mb) => {
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
        const n = [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)];
        mb.quad(P(a, R + 0.3, 5.4), P(b, R + 0.3, 5.4), P(b, R + 0.3, 5.75), P(a, R + 0.3, 5.75), [0.84, 0.74, 0.57], null, n); // prettier-ignore
        mb.tri(P(a, 0, 5.75), P(a, R + 0.3, 5.75), P(b, R + 0.3, 5.75), [0.5, 0.46, 0.4], null, UP);
        mb.quad(P(a, R, 5.4), P(b, R, 5.4), P(b, R + 0.3, 5.4), P(a, R + 0.3, 5.4), [0.4, 0.34, 0.25], null, DOWN);
      }
      for (const [k, da] of [
        [0, 0.5],
        [1, 0],
        [2, -0.3],
        [3, -0.6],
        [4, -0.9],
        [5, 0.94],
        [6, 1.2],
        [7, 1.46],
      ]) {
        const E = easel(mb, spot(way + da), night);
        const door = !k;
        E.slab(
          0,
          -0.12,
          door ? 0 : 0.95,
          door ? 1.6 : 0.92,
          door ? 4.1 : 2.75,
          door ? 0.75 : 0.2,
          door ? [0.8, 0.71, 0.55] : [0.66, 0.57, 0.42],
        );
        E.rect(
          0,
          door ? 0.66 : 0.21,
          door ? 0.05 : 1.1,
          door ? 1.2 : 0.78,
          door ? 3.6 : 2.45,
          night ? LIT : [0.08, 0.11, 0.14],
        );
        E.rect(0, door ? 0.68 : 0.23, door ? 0.05 : 1.1, 0.05, door ? 3.6 : 2.45, [0.3, 0.27, 0.22]);
        if (!door && k < 5)
          E.rect(
            0,
            0.225,
            1.15,
            0.7,
            1.2,
            [
              [0.2, 0.55, 0.25],
              [0.85, 0.84, 0.8],
              [0.15, 0.45, 0.22],
            ][k % 3],
          );
      }
      // the bed of white roses before it, behind a low iron fence
      const rose = spot(way + 0.1);
      for (let k = 0; k < 16; k++) {
        const [x, z] = rose.P(-9 + k * 1.2, 5.6 + Math.sin(k * 0.4) * 0.5);
        if (c.nearest(x, z).d < c.T.def.half + 3.4) continue;
        const y = c.R.groundAt(x, z) - g;
        mb.sphere(x, y + 0.5, z, 0.8, 0.6, 0.75, [0.16, 0.32, 0.1], 7, 5);
        for (let j = 0; j < 4; j++) mb.sphere(x + Math.sin(k * 3 + j * 1.7) * 0.6, y + 0.85 + (j % 2) * 0.15, z + Math.cos(k * 3 + j * 1.7) * 0.6, 0.11, 0.1, 0.11, [0.95, 0.94, 0.88], 5, 4); // prettier-ignore
      }
    });
    level(m.board, X, Z, (mb) => {
      const O = spot(way + 0.5);
      c.boards.panel(mb, O.Q(-3.3, 0.55, 4.35), O.Q(3.3, 0.55, 4.35), O.Q(3.3, 0.55, 6.15), O.Q(-3.3, 0.55, 6.15), O.n(0, 1), "בית הקרנות", { bg: "#0f5c46", fg: "#ffffff", weight: 900 }); // prettier-ignore
    });
    for (const u of [-15, -4]) flood(c, F, u, 6, 1.4, 19);
    if (night)
      c.lamps.push({ x: spot(way).P(0, 7)[0], y: g + 3, z: spot(way).P(0, 7)[1], r: 17, c: [2.4, 1.8, 1], size: 0.5 });
    c.T.solids.circle(X, Z, R);
    c.shade(m.dark, X, Z, 9, 9, 2);
    for (let u = -10; u <= 10; u += 4) for (let t = -10; t <= 10; t += 4) c.mark(X + u, Z + t, 2.4);
    for (let u = -half; u <= half; u += 3) for (const t of [2, 5]) c.mark(...F.P(u, t), 2);
  },

  /** Its long low wing, askew to the street: shops, over them an open gallery behind pillars, offices; on the square before it ficus trees, palms, chairs under red sunshades, the old fountain. */
  arcade(c, { at, face: f, half }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const zero = c.R.groundAt(...at);
    const lie = (u, t) => c.R.groundAt(...F.P(u, t)) - zero;
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      const y = Math.max(...[-half, 0, half].map((u) => lie(u, 0))) + 3.65;
      const STONE = [0.8, 0.71, 0.55];
      const n = Math.round((2 * half) / 5.4);
      const step = (2 * half) / n;
      for (let i = 0; i < n; i++) {
        const u = -half + step * (i + 0.5);
        // the gallery: dark behind its pillars, a rail of iron
        E.rect(u, 0.1, y + 0.1, step / 2 - 0.35, 2.7, night && i % 3 ? [1.2, 0.85, 0.42] : [0.1, 0.095, 0.09]);
        for (const e of [-1, 0, 1]) E.rect(u + e * step * 0.27, 0.12, y + 0.9, 0.6, 1.5, [0.2, 0.26, 0.3]);
        for (let k = 0; k < 9; k++)
          E.rect(u - step / 2 + 0.5 + (k * (step - 1)) / 8, 0.34, y + 0.1, 0.025, 0.95, [0.16, 0.2, 0.3]);
        E.rect(u, 0.35, y + 1.02, step / 2 - 0.3, 0.06, [0.16, 0.2, 0.3]);
        for (const e of [-1, 1])
          E.pane(u + e * step * 0.24, 0.1, y + 3.95, 0.95, 1.35, { frame: STONE, bars: 1, rows: 0, seed: i });
      }
      for (let i = 0; i <= n; i++) {
        const u = -half + step * i + (i ? (i === n ? -0.35 : 0) : 0.35);
        E.slab(u, 0, y + 0.02, 0.35, 2.85, 0.45, STONE);
        mb.cyl(...F.Q(u, 2.6, (y + lie(u, 2.6)) / 2), 0.25, y - lie(u, 2.6), STONE, "y", 0.25, 10);
      }
      E.slab(0, 0, y - 0.25, half, 0.34, 3, STONE);
      E.slab(0, 0, y + 2.85, half, 0.28, 0.6, STONE);
      E.rect(0, 3.03, y - 0.18, half, 0.16, night ? LIT : [0.62, 0.52, 0.37]);
    });
    const Q0 = F.P(-6, 11);
    level(m.solid, ...Q0, (mb) => {
      const g = c.R.groundAt(...Q0);
      for (const [u, t, k] of [
        [-22, 8, 0],
        [-17, 9.5, 1],
        [-12.5, 7.6, 2],
        [6, 8.4, 3],
      ]) {
        const [x, z] = F.P(u, t);
        if (c.nearest(x, z).d < c.T.def.half + 5) continue;
        const y = c.R.groundAt(x, z) - g + 0.16;
        mb.cyl(x, y + 1.35, z, 0.05, 2.7, [0.9, 0.9, 0.88], "y", 0.05, 6);
        const Q = (i, r, h) => [x + Math.cos(i * 1.5708 + 0.785) * r, h, z + Math.sin(i * 1.5708 + 0.785) * r];
        for (let i = 0; i < 4; i++) {
          mb.tri([x, y + 3.05, z], Q(i, 2.3, y + 2.45), Q(i + 1, 2.3, y + 2.45), [0.85, 0.07, 0.07], null, [Math.cos(i * 1.57 + 1.57) * 0.3, 1, Math.sin(i * 1.57 + 1.57) * 0.3]); // prettier-ignore
          mb.tri([x, y + 3.03, z], Q(i, 2.3, y + 2.43), Q(i + 1, 2.3, y + 2.43), [0.4, 0.03, 0.03], null, DOWN);
          mb.box(...Q(i, 1.15, y), 0.24, 0.48, 0.24, [0.16, 0.17, 0.18]);
        }
        mb.cyl(x, y + 0.72, z, 0.5, 0.05, [0.92, 0.9, 0.86], "y", 0.5, 12);
        person(mb, { x: x + 1, z: z - 0.4, y, yaw: 4.6 + k, pose: "sit", shirt: [[0.9, 0.9, 0.86], [0.15, 0.4, 0.62], [0.3, 0.5, 0.25]][k % 3], skin: k, hair: k + 1 }); // prettier-ignore
      }
      const [x, z] = F.P(14, 9);
      const y = c.R.groundAt(x, z) - g + 0.16;
      for (let k = 0; k < 3; k++) mb.box(x + Math.sin(k * 2.1) * 0.7, y, z + Math.cos(k * 2.1) * 0.7, 0.24, 0.5, 0.24, [0.72, 0.64, 0.5]); // prettier-ignore
      mb.cyl(x, y + 0.78, z, 1.15, 0.6, [0.8, 0.71, 0.55], "y", 1.35, 16);
      mb.cyl(x, y + 1.09, z, 1.1, 0.04, [0.35, 0.6, 0.72], "y", 1.1, 16);
    });
    // three palms before the high end, big ficus trees along the shops
    for (const [u, t, tree, S] of [
      [half - 3, 8, "palm", 9.5],
      [half - 8, 11, "palm", 8.6],
      [half - 12, 7.4, "palm", 9],
      [half - 19, 9, "shady", 9.5],
      [half - 28, 8, "shady", 8.8],
    ]) {
      const [x, z] = F.P(u, t);
      if (c.nearest(x, z).d < c.T.def.half + 3.6) continue;
      c.tree(c.home(x, z).leaf, tree, x, z, S, 1);
      c.shade(c.home(x, z).dark, x, z, S * 0.24, S * 0.4, S * 0.18);
      c.mark(x, z, 2);
    }
    level(m.solid, ...at, (mb) => {
      for (const [u, city] of [
        [-half + 5, false],
        [-half + 9, true],
      ])
        flag(mb, F, u, 9.5, lie(u, 9.5), 9, city);
    });
    for (const u of [-26, -9, 9, 26]) flood(c, F, u, 6, 1.4, 19);
    for (let u = -half; u <= half; u += 3) for (const t of [2, 5, 8]) c.mark(...F.P(u, t), 2);
  },

  /** The Ora cinema: a salmon box with two long slits, and what the evening needs: a tower of neon, a roof with bulbs over the entrance, posters. */
  ora(c, { at, face: f, half }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const BULB = night ? [3, 2.4, 1.2] : [2.05, 1.8, 1.1];
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      for (const [y, h, w] of [
        [13.2, 1.1, 0.66],
        [7.6, 0.9, 0.8],
      ]) {
        E.rect(0.5, 0.14, y, half * w, h, [0.12, 0.1, 0.1]);
        for (let k = 0; k < 4; k++) E.slab(0.5, 0.14, y + (k * h) / 4 + 0.04, half * w, 0.09, 0.3, [0.78, 0.8, 0.8]);
        E.slab(0.5, 0.1, y - 0.18, half * w + 0.2, 0.16, 0.36, [0.86, 0.5, 0.4]);
      }
      E.slab(0, 0.05, 16.3, half, 0.7, 0.3, [0.92, 0.56, 0.44]);
      // the roof over the entrance, bulbs all round its edge
      E.slab(1.5, 0.1, 4.05, 6.6, 1.5, 2.6, [0.55, 0.06, 0.07]);
      for (let k = 0; k <= 22; k++) for (const y of [4.14, 5.46]) mb.sphere(...F.Q(-4.9 + k * 0.582, 2.76, y), 0.085, 0.085, 0.085, k % 2 ? BULB : [2.6, 1, 0.4], 6, 4); // prettier-ignore
      // the neon tower: it stands out from the wall, so that one reads it from far down the street
      const u = -half + 0.9;
      const Q = (t, y, o) => F.Q(u + o, t, y);
      for (const o of [-0.35, 0.35])
        mb.quad(
          Q(0.1, 6.6, o),
          Q(2.9, 6.6, o),
          Q(2.9, 19.6, o),
          Q(0.1, 19.6, o),
          [0.12, 0.05, 0.16],
          null,
          F.n(Math.sign(o), 0),
        );
      E.slab(u, 0.1, 6.6, 0.35, 13, 2.8, [0.12, 0.05, 0.16]);
      for (const o of [-0.38, 0.38])
        for (let k = 0; k <= 22; k++) for (const t of [0.24, 2.76]) mb.sphere(...Q(t, 6.8 + k * 0.572, o), 0.09, 0.09, 0.09, (k + (t > 1)) % 2 ? BULB : [2.8, 0.7, 0.9], 6, 4); // prettier-ignore
      for (let k = 0; k <= 22; k++)
        mb.sphere(...F.Q(u, 2.96, 6.8 + k * 0.572), 0.1, 0.1, 0.1, k % 2 ? BULB : [2.8, 0.7, 0.9], 6, 4);
      // a star on top
      for (let i = 0; i < 10; i++) {
        const S = (k) => { const r = k % 2 ? 0.5 : 1.15; const a = (k / 10) * 6.2832 + 1.5708; return [Math.cos(a) * r, Math.sin(a) * r]; }; // prettier-ignore
        const [p, q] = [S(i), S(i + 1)];
        for (const o of [-0.1, 0.1]) mb.tri(Q(1.5, 20.8, o), Q(1.5 + p[0], 20.8 + p[1], o), Q(1.5 + q[0], 20.8 + q[1], o), BULB, null, F.n(Math.sign(o), 0)); // prettier-ignore
      }
    });
    level(m.board, ...at, (mb) => {
      const n = F.n(0, 1);
      const red = { bg: "#f7efd6", fg: "#a3121a", weight: 900 };
      c.boards.panel(mb, F.Q(-1.9, 2.74, 4.26), F.Q(4.9, 2.74, 4.26), F.Q(4.9, 2.74, 5.36), F.Q(-1.9, 2.74, 5.36), n, "הערב: המרוץ להגשמה", red); // prettier-ignore
      // the letters of the tower, one over the other, on both of its sides
      const u = -half + 0.9;
      [..."אורה"].forEach((l, i) => {
        const y = 16.4 - i * 3.1;
        const style = { bg: "#1d0d2b", fg: "#ff5d8f", weight: 900, square: true };
        for (const e of [-1, 1]) {
          const Q = (t, h) => F.Q(u + e * 0.37, t, h);
          const [a, b] = e < 0 ? [0.3, 2.7] : [2.7, 0.3];
          c.boards.panel(mb, Q(a, y), Q(b, y), Q(b, y + 2.8), Q(a, y + 2.8), F.n(e, 0), l, style);
        }
      });
      // posters beside the door
      [
        ["רכב אחד", "#0f5c80", "#ffe9b0"],
        ["צביקה: הסרט", "#8f1f2a", "#fff3d8"],
        ["לילה בצינור", "#141a2e", "#8fe0ff"],
      ].forEach(([t, bg, fg], i) => {
        const a = -4.2 + i * 3.1;
        c.boards.panel(mb, F.Q(a, 0.24, 9.4), F.Q(a + 2.6, 0.24, 9.4), F.Q(a + 2.6, 0.24, 12.2), F.Q(a, 0.24, 12.2), n, t.replace(" ", "|"), { bg, fg, weight: 900 }); // prettier-ignore
      });
    });
    flood(c, F, 1.5, 3.5, 3.4, 16, [2.8, 1.5, 0.9]);
    if (night) {
      const [x, z] = F.P(-half + 0.9, 4.5);
      c.lamps.push({ x, y: c.R.groundAt(x, z) + 12, z, r: 18, c: [2.4, 0.7, 1.1], size: 0.4, pull: 60 });
    }
    for (let u = -half; u <= half; u += 3) for (const t of [2, 5]) c.mark(...F.P(u, t), 2);
  },

  /** The side of the great synagogue, which one sees long before its front: four high windows of coloured glass, and a round one with the star. */
  stained(c, { at, face: f, half }) {
    const F = front(at, f);
    const m = c.home(...at);
    const night = !!c.T.def.night;
    const k0 = night ? 2.6 : 1;
    const GLASS = [[0.1, 0.24, 0.72], [0.75, 0.1, 0.12], [0.95, 0.66, 0.1], [0.1, 0.5, 0.42], [0.42, 0.16, 0.6]].map((g) => g.map((v) => (night ? Math.max(0.05, v) * k0 + (v > 0.6 ? 0.9 : 0) : v))); // prettier-ignore
    const RIM = [0.86, 0.8, 0.67];
    level(m.solid, ...at, (mb) => {
      const E = easel(mb, F, night);
      for (const [n, u] of [-9.3, -5.2, 5.2, 9.3].entries()) {
        const [w, y, spring] = [1.05, 3.2, 5.6];
        gate(mb, F, u, 0.12, y, w, spring, w, [0.05, 0.05, 0.07], RIM, false, 0.26);
        // panes between lead: small diamonds, no two neighbours alike
        for (let j = 0; j < 9; j++)
          for (let i = 0; i < 3; i++) {
            const [a, b] = [u - 0.66 + i * 0.66, y + 0.42 + j * 0.64];
            const Q = (p, q) => F.Q(a + p * 0.29, 0.17, b + q * 0.29);
            mb.quad(Q(0, -1), Q(1, 0), Q(0, 1), Q(-1, 0), GLASS[(i * 2 + j * 3 + n) % 5], null, F.n(0, 1));
          }
        E.slab(u, 0.1, y - 0.3, w + 0.35, 0.22, 0.32, RIM);
      }
      // the round window
      const [R, h] = [2.5, 8.2];
      const P = (g, r) => F.Q(Math.cos(g) * r, 0.17, h + Math.sin(g) * r);
      for (let i = 0; i < 24; i++) {
        const [a, b] = [(i / 24) * 6.2832, ((i + 1) / 24) * 6.2832];
        mb.quad(P(a, R), P(b, R), P(b, R + 0.35), P(a, R + 0.35), RIM, null, F.n(0, 1));
        mb.tri(P(a, 0), P(a, R), P(b, R), GLASS[i % 2 ? 0 : 3], null, F.n(0, 1));
      }
      for (const e of [1, -1])
        for (let i = 0; i < 3; i++) {
          const g = (i * 2 * Math.PI) / 3 + (e * Math.PI) / 2;
          const j = g + (2 * Math.PI) / 3;
          const S = (a, r) => F.Q(Math.cos(a) * r, 0.22, h + Math.sin(a) * r);
          mb.quad(S(g, 2.2), S(j, 2.2), S(j, 1.65), S(g, 1.65), GLASS[2], null, F.n(0, 1));
        }
      // ledges and pilasters, so that so much wall is not all one
      for (const y of [2.1, 12.2]) E.slab(0, 0.05, y, half, 0.3, 0.28, RIM);
      for (const u of [-half + 0.4, -3.6, 3.6, half - 0.4])
        E.slab(
          u,
          0.05,
          -1,
          0.4,
          13.3,
          0.24,
          RIM.map((v) => v * 0.94),
        );
    });
    flood(c, F, 0, 9, 2, 26, [2.4, 1.8, 1], 60);
  },

  /** Memorial Garden: lawn, the pool with its blue rim and fountains, the dark stone of 1948, white walls to sit on. */
  garden(c, { at, face: f }) {
    const F = front(at, f);
    const m = c.home(...at);
    const zero = c.R.groundAt(...at);
    const lie = (u, t) => c.R.groundAt(...F.P(u, t)) - zero;
    // the rim of the pool: a kidney
    const N = 40;
    const rim = (g, out = 0) => {
      const q = 1 - 0.34 * Math.exp(-((Math.atan2(Math.sin(g - 1.35), Math.cos(g - 1.35)) / 0.55) ** 2));
      return [Math.cos(g) * (17 * q + out), Math.sin(g) * (9 * q + out)];
    };
    let y = -1e9;
    for (let i = 0; i < N; i++) y = Math.max(y, lie(...rim((i / N) * 6.2832)));
    level(m.solid, ...at, (mb) => {
      const BLUE = [0.08, 0.42, 0.72];
      const Q = (p, h) => F.Q(p[0], p[1], h);
      for (let i = 0; i < N; i++) {
        const [a, b] = [(i / N) * 6.2832, ((i + 1) / N) * 6.2832];
        const g = (a + b) / 2;
        mb.quad(Q(rim(a, 0.5), y - 2.5), Q(rim(b, 0.5), y - 2.5), Q(rim(b, 0.5), y + 0.55), Q(rim(a, 0.5), y + 0.55), BLUE, null, F.n(Math.cos(g), Math.sin(g))); // prettier-ignore
        mb.quad(Q(rim(a), y + 0.55), Q(rim(b), y + 0.55), Q(rim(b, 0.5), y + 0.55), Q(rim(a, 0.5), y + 0.55), BLUE.map((v) => v * 1.3), null, UP); // prettier-ignore
        mb.quad(Q(rim(a), y + 0.2), Q(rim(b), y + 0.2), Q(rim(b), y + 0.55), Q(rim(a), y + 0.55), BLUE.map((v) => v * 0.7), null, F.n(-Math.cos(g), -Math.sin(g))); // prettier-ignore
        mb.tri(F.Q(0, 0, y + 0.3), Q(rim(a), y + 0.3), Q(rim(b), y + 0.3), i % 2 ? [0.12, 0.56, 0.62] : [0.14, 0.6, 0.66], null, UP); // prettier-ignore
      }
      // fountains in a row, the middle one the highest
      for (let k = -4; k <= 4; k++) {
        const h = 1.6 + 3.4 * Math.exp(-(k * k) / 3);
        const [u, t] = [k * 2.9, -1.2 + Math.abs(k) * 0.2];
        for (let j = 0; j < 4; j++) mb.cyl(...F.Q(u, t, y + 0.3 + h * (0.125 + j * 0.25)), 0.16 - j * 0.03, h * 0.26, [0.85, 0.93, 0.97], "y", 0.14 - j * 0.03, 6); // prettier-ignore
        for (let j = 0; j < 6; j++) stick(mb, F.Q(u, t, y + 0.3 + h), F.Q(u + Math.cos(j * 1.047) * 0.55, t + Math.sin(j * 1.047) * 0.55, y + h * 0.55), 0.04, [0.85, 0.93, 0.97], 4); // prettier-ignore
      }
      // white walls to sit on, in a bow
      for (let k = 0; k < 12; k++) {
        const [a, b] = [2.2 + k * 0.14, 2.2 + (k + 1) * 0.14];
        const P = (g, r2, h) => { const [u, t] = [Math.cos(g) * r2 * 1.35, Math.sin(g) * r2]; return F.Q(u, t, lie(u, t) + h); }; // prettier-ignore
        const g = (a + b) / 2;
        mb.quad(
          P(a, 17, -0.4),
          P(b, 17, -0.4),
          P(b, 17, 0.7),
          P(a, 17, 0.7),
          [0.8, 0.76, 0.68],
          null,
          F.n(-Math.cos(g), -Math.sin(g)),
        );
        mb.quad(P(a, 17, 0.7), P(b, 17, 0.7), P(b, 18, 0.7), P(a, 18, 0.7), [0.88, 0.84, 0.76], null, UP);
        mb.quad(
          P(a, 18, -0.4),
          P(b, 18, -0.4),
          P(b, 18, 0.7),
          P(a, 18, 0.7),
          [0.7, 0.66, 0.58],
          null,
          F.n(Math.cos(g), Math.sin(g)),
        );
      }
      for (const [u, t, turn, k, pose] of [[-8, 13, 3.4, 0, "sit"], [-6.8, 13.4, 2.9, 1, "sit"], [9, 13.5, 3.3, 2, "stand"], [20, 6, 5, 3, "wave"]]) person(mb, { x: F.P(u, t)[0], z: F.P(u, t)[1], y: lie(u, t) + 0.05, yaw: F.a + turn, pose, shirt: [[0.85, 0.2, 0.2], [0.2, 0.5, 0.8], [0.95, 0.8, 0.2], [0.3, 0.6, 0.35]][k], skin: k, hair: k }); // prettier-ignore
      // the memorial: a block of black stone that lies beside the road
      const [u0, t0] = [4, 19];
      mb.box(...F.Q(u0, t0, lie(u0, t0) - 0.3), 2.6, 1.2, 1.3, [0.13, 0.15, 0.18], 2.5, 1.2);
    });
    level(m.board, ...at, (mb) => c.boards.panel(mb, F.Q(-9.6, 23, lie(-7, 23) + 0.7), F.Q(-4.4, 23, lie(-7, 23) + 0.7), F.Q(-4.4, 23, lie(-7, 23) + 2.5), F.Q(-9.6, 23, lie(-7, 23) + 2.5), F.n(0, 1), "גן הזיכרון|حديقة الذكرى", { bg: "#1f5f3c", fg: "#ffffff", weight: 900 })); // prettier-ignore
    level(m.solid, ...at, (mb) => { for (const u of [-9.4, -4.6]) stick(mb, F.Q(u, 22.9, lie(u, 22.9) - 0.2), F.Q(u, 22.9, lie(u, 22.9) + 2.5), 0.07, IRON, 6); }); // prettier-ignore
    if (c.T.def.night) for (const u of [-10, 10]) flood(c, F, u, 0, 1.4, 17, [0.5, 1.7, 2.4], 40);
    for (let u = -26; u <= 26; u += 4) for (let t = -18; t <= 24; t += 4) c.mark(...F.P(u, t), 2.6);
  },

  /** Trees along a stretch of the road: from, to = metres along it; side −1 left, 1 right; the old ficus of Hassan Shukri street close their crowns over it. */
  trees(c, { from, to, side, gap = 13, tree = "shady", size = 1, off = 5 }) {
    for (let s = from, i = 0; s <= to; s += gap, i++) {
      const p = c.T.on(s, side * (c.T.def.half + off + (i % 2) * 0.8));
      if (c.nearest(p.x, p.z).d < c.T.def.half + 2.6) continue;
      const S = c.KIND[tree] * size * (0.9 + c.rnd(i, from) * 0.25);
      c.tree(c.home(p.x, p.z).leaf, tree, p.x, p.z, S, 1);
      c.shade(c.home(p.x, p.z).dark, p.x, p.z, S * 0.24, S * 0.46, S * 0.2);
      c.mark(p.x, p.z, 2);
    }
  },

  /** A wall of hewn stone along the uphill side of a road, with bushes over its edge. */
  wall(c, { from, to, side, high = 3, off = 3.4 }) {
    const at = (s, d, y) => { const p = c.T.on(s, side * (c.T.def.half + d)); return [p.x, y, p.z]; }; // prettier-ignore
    for (let s = from; s < to; s += 4) {
      const e = Math.min(to, s + 4);
      const ends = (q) => high * Math.min(1, (q - from) / 14 + 0.2, (to - q) / 14 + 0.2);
      const [h0, h1] = [ends(s), ends(e)];
      const p = c.T.at((s + e) / 2);
      const n = [-p.rx * side, 0, -p.rz * side];
      const m = c.piece(p);
      face(
        m.built,
        at(s, off, -0.5),
        at(e, off, -0.5),
        at(e, off, h1),
        at(s, off, h0),
        n,
        "ashlar",
        [0.95, 0.88, 0.76],
      );
      face(m.built, at(s, off, h0), at(e, off, h1), at(e, off + 0.7, h1), at(s, off + 0.7, h0), UP, "concrete", [0.85, 0.8, 0.7]); // prettier-ignore
      face(m.built, at(s, off + 0.7, -0.5), at(e, off + 0.7, -0.5), at(e, off + 0.7, h1), at(s, off + 0.7, h0), n.map((v) => -v), "ashlar", [0.8, 0.74, 0.64]); // prettier-ignore
      const q = at(s + 2, off + 1.7);
      if (c.rnd(s, 3) < 0.75 && h0 > 1) level(m.solid, q[0], q[2], (mb) => { for (let k = 0; k < 4; k++) mb.sphere(q[0] + p.tx * (k - 1.5), h0 + 0.15 - (k % 2) * 0.25, q[2] + p.tz * (k - 1.5), 0.95, 0.75, 0.9, [[0.14, 0.3, 0.09], [0.2, 0.38, 0.12], [0.62, 0.12, 0.42]][k === 2 && c.rnd(s, 4) < 0.4 ? 2 : k % 2], 7, 5); }); // prettier-ignore
      c.mark(at(s, off, 0)[0], at(s, off, 0)[2], 2);
    }
  },

  /** The blue board where Hadar begins, with the ship of the city on top. */
  welcome(
    c,
    {
      from: s,
      side,
      text = "הדר|هدار|Hadar",
      style = { bg: "#1f4f9c", fg: "#ffffff", edge: "#ffffff", weight: 900 },
      ship = true,
    },
  ) {
    const p = c.T.on(s, side * (c.T.def.half + 3.6));
    const back = c.T.on(s - 30, 0);
    const F = front([p.x, p.z], [back.x, back.z]);
    const m = c.home(p.x, p.z);
    level(m.solid, p.x, p.z, (mb) => {
      for (const u of [-1.35, 1.35]) stick(mb, F.Q(u, 0, -0.3), F.Q(u, 0, 5), 0.08, [0.72, 0.74, 0.76], 6);
      if (!ship) return;
      const E = easel(mb, F);
      E.rect(0, 0.03, 5.05, 0.9, 0.16, [0.07, 0.15, 0.36]);
      for (const [u, h] of [[-0.45, 0.5], [0, 0.85], [0.45, 0.5]]) mb.tri(F.Q(u, 0.03, 5.2), F.Q(u + 0.42, 0.03, 5.25), F.Q(u, 0.03, 5.2 + h), [0.07, 0.15, 0.36], null, F.n(0, 1)); // prettier-ignore
    });
    level(m.board, p.x, p.z, (mb) => c.boards.panel(mb, F.Q(-1.5, 0.06, 2.5), F.Q(1.5, 0.06, 2.5), F.Q(1.5, 0.06, 4.95), F.Q(-1.5, 0.06, 4.95), F.n(0, 1), text, style)); // prettier-ignore
  },

  /** Brotherhood (Yosl Bergner, 2013), on the roundabout before the city hall: one carries the other. */
  brothers(c, { at }) {
    const m = c.home(...at);
    level(m.solid, ...at, (mb) => {
      const [x, z] = at;
      const BRONZE = [0.2, 0.17, 0.13];
      mb.cyl(x, 0.75, z, 1.5, 0.7, [0.55, 0.53, 0.5], "y", 1.35, 16);
      const y = 1.1;
      put(mb, x, z, 0.8, (d) => {
        for (const e of [-1, 1]) stick(d, [e * 0.32, 0, 0], [e * 0.26, 1.2, 0], 0.2, BRONZE, 7);
        d.sphere(0, 1.75, 0, 0.5, 0.75, 0.36, BRONZE, 10, 7);
        d.sphere(0, 2.75, 0.05, 0.3, 0.34, 0.3, BRONZE, 9, 6);
        for (const e of [-1, 1]) stick(d, [e * 0.42, 2.2, 0], [e * 0.52, 3.2, 0.1], 0.12, BRONZE, 6);
        d.sphere(0, 3.7, 0, 0.42, 0.6, 0.34, BRONZE, 10, 7);
        d.sphere(0, 4.6, 0.04, 0.27, 0.31, 0.27, BRONZE, 9, 6);
        for (const e of [-1, 1]) { stick(d, [e * 0.36, 4, 0], [e * 0.95, 4.7, 0.1], 0.1, BRONZE, 6); stick(d, [e * 0.25, 3.3, 0.1], [e * 0.4, 2.6, 0.35], 0.14, BRONZE, 6); } // prettier-ignore
        d.cyl(0, 4.95, 0, 0.42, 0.08, BRONZE, "y", 0.42, 10);
      }, 1.25, y); // prettier-ignore
    });
  },

  /** The Clock House (Gideon Kaminka, 1934): what one sees first at the corner of Bialik; two clocks high up on its corner. */
  clock(c, { at, face: f, foot = at, high = 13, name }) {
    const F = front(at, f);
    const m = c.home(...foot);
    const night = !!c.T.def.night;
    const up = Math.max(0, c.R.groundAt(...at) - c.R.groundAt(...foot)); // the house stands on the ground under its middle
    level(m.solid, ...foot, (mb) => {
      const P = (g, r2, t = 0.14) => F.Q(Math.cos(g) * r2 * 1.5, t, high + Math.sin(g) * r2 * 1.5);
      for (let k = 0; k < 12; k++) {
        const g = (k / 12) * 6.2832;
        const w = 0.055;
        mb.quad(P(g - w, 1.25), P(g + w, 1.25), P(g + w * 0.8, k % 3 ? 1.55 : 1.75), P(g - w * 0.8, k % 3 ? 1.55 : 1.75), night ? LIT : DARK, null, F.n(0, 1)); // prettier-ignore
      }
      const hand = (g, l, w) => mb.quad(F.Q(-Math.sin(g) * w, 0.17, high + Math.cos(g) * w), F.Q(Math.sin(g) * w, 0.17, high - Math.cos(g) * w), F.Q(Math.cos(g) * l + Math.sin(g) * w * 0.5, 0.17, high + Math.sin(g) * l - Math.cos(g) * w * 0.5), F.Q(Math.cos(g) * l - Math.sin(g) * w * 0.5, 0.17, high + Math.sin(g) * l + Math.cos(g) * w * 0.5), night ? LIT : DARK, null, F.n(0, 1)); // prettier-ignore
      hand(0.6, 1.25, 0.16);
      hand(1.9, 1.9, 0.11);
    });
    if (name) level(m.board, ...foot, (mb) => c.boards.panel(mb, F.Q(-2.6, 0.3, up + 3.8), F.Q(2.6, 0.3, up + 3.8), F.Q(2.6, 0.3, up + 5), F.Q(-2.6, 0.3, up + 5), F.n(0, 1), name, { bg: "#17191c", fg: "#f3d27a", weight: 900 })); // prettier-ignore
  },

  /** A tower of offices, for the skyline: glass between bands. */
  tower(c, { at, face: f, w, d, high, floors, glass = [0.2, 0.32, 0.42], band = [0.78, 0.76, 0.72] }) {
    const F = front(at, f);
    const night = !!c.T.def.night;
    level(c.home(...at).solid, ...at, (mb) => {
      const step = high / floors;
      for (const [u0, t0, n, half] of [
        [0, d, [0, 1], w],
        [0, -d, [0, -1], w],
        [w, 0, [1, 0], d],
        [-w, 0, [-1, 0], d],
      ]) {
        const N = F.n(...n);
        const Q = (a, y) => (n[0] ? F.Q(u0, a, y) : F.Q(a, t0, y));
        for (let k = 0; k < floors; k++) {
          mb.quad(Q(-half, k * step), Q(half, k * step), Q(half, k * step + step * 0.36), Q(-half, k * step + step * 0.36), band, null, N); // prettier-ignore
          for (let i = 0; i < 4; i++) {
            const [a, b] = [-half + (i * half) / 2, -half + ((i + 1) * half) / 2];
            const on = night && c.rnd(k * 7 + i, u0 + t0) < 0.4;
            mb.quad(Q(a, k * step + step * 0.36), Q(b, k * step + step * 0.36), Q(b, k * step + step), Q(a, k * step + step), on ? LIT : glass.map((v) => v * (0.8 + c.rnd(k + i, 9) * 0.5)), null, N); // prettier-ignore
          }
        }
      }
      mb.quad(F.Q(-w, -d, high), F.Q(w, -d, high), F.Q(w, d, high), F.Q(-w, d, high), [0.5, 0.5, 0.5], null, UP);
    });
  },

  /** The Sail Tower, down by the harbour: seen from the garden and from Ma'ale HaShichrur over the roofs. */
  sail(c, { pos: [x, z], high = 95 }) {
    const { R } = c;
    const y = R.groundAt(x, z);
    const mesh = new MB();
    const level2 = (k) => (k / 24) * high;
    const lit = !!c.T.def.night;
    for (let k = 0; k < 24; k++) {
      const [a, b] = [k, k + 1].map((q) => Math.sqrt(Math.max(0, 1 - (q / 25) ** 2.2))); // the sail bends to its tip
      for (let i = 0; i < 10; i++) {
        const [g, h] = [i, i + 1].map((q) => -1.5708 + (q / 10) * 3.1416);
        const P = (w, q, v) => [Math.sin(w) * 15 * q, v, Math.cos(w) * 20 * q - 6];
        const n = [Math.sin((g + h) / 2), 0.15, Math.cos((g + h) / 2)];
        const glass =
          lit && c.rnd(k, i) < 0.35 ? LIT : [0.3, 0.42, 0.52].map((v) => v * (0.85 + c.rnd(k + i, 2) * 0.4));
        mesh.quad(P(g, a, level2(k)), P(h, a, level2(k)), P(h, b, level2(k) + high / 34), P(g, b, level2(k) + high / 34), [0.86, 0.87, 0.88], null, n); // prettier-ignore
        mesh.quad(P(g, b, level2(k) + high / 34), P(h, b, level2(k) + high / 34), P(h, b, level2(k + 1)), P(g, b, level2(k + 1)), glass, null, n); // prettier-ignore
      }
      mesh.quad([-15 * a, level2(k), -6], [15 * a, level2(k), -6], [15 * b, level2(k + 1), -6], [-15 * b, level2(k + 1), -6], [0.8, 0.8, 0.8], null, [0, 0, -1]); // prettier-ignore
    }
    mesh.cyl(0, high * 0.42, -13, 9, high * 0.84, [0.7, 0.72, 0.74], "y", 9, 14);
    stick(mesh, [0, high - 4, -6], [0, high + 22, -6], 0.5, [0.9, 0.9, 0.9], 6);
    const up = R.upload(mesh);
    c.movers.push({
      draw: () => R.draw(up, { x, y: y, z, yaw: 2.6, gloss: 0.3, both: true, haze: 1150, loose: true }),
      free: () => R.free(up),
    });
  },
};
