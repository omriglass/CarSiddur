// The train behind Granot: a red engine with double-deck coaches that goes by on its bank, now and then, while one drives towards Gan Shmuel. It really runs 200 m further away, where one would hardly see it. Where it is follows from the clock alone.
import { MB, rgb } from "../engine/gl.js";
import { stick } from "./people.js";
const UP = [0, 1, 0];
const [WHITE, BLUE, RED, GREY, DARK] = [0xe8e9ea, 0x1d4f9c, 0xc4201f, 0x8b9197, 0x17191c].map(rgb);
const LONG = 25; // a coach, with the gap behind it
const COACHES = 6;
const SPEED = 31;
const FAR = 1000; // it is seen through the mist better than the fields are
const PAUSE = 6; // seconds between the end of one train and the next

function coach(night) {
  const m = new MB();
  const [L, w] = [LONG / 2 - 0.5, 1.45];
  const pane = night ? [2.6, 2.2, 1.4] : rgb(0x26313a);
  m.box(0, 0.5, 0, w * 0.8, 0.6, L - 1, DARK);
  m.box(0, 1.05, 0, w, 0.5, L, BLUE);
  m.box(0, 1.55, 0, w, 2.45, L, WHITE);
  m.box(0, 4, 0, w, 0.35, L, GREY, w * 0.75, L - 0.1);
  for (const e of [-1, 1]) {
    for (const y of [1.65, 2.95])
      for (let i = 0; i < 9; i++) m.box(e * w, y, -L + 2 + i * 2.55, 0.03, 0.75, 0.95, pane);
    m.box(e * w, 2.6, 0, 0.025, 0.16, L, RED);
    for (const z of [-L + 3.4, L - 3.4]) m.box(e * (w + 0.01), 1.1, z, 0.03, 2.3, 0.6, RED);
  }
  for (const z of [-L + 3, L - 3]) m.box(0, 0.12, z, w * 0.85, 0.6, 1.7, DARK);
  return m;
}
function engine() {
  const m = new MB();
  const [L, w] = [LONG / 2 - 0.5, 1.45];
  m.box(0, 0.5, 0, w * 0.85, 0.6, L - 1, DARK);
  m.box(0, 1.05, 0, w, 2.7, L, RED, w, L - 1.1);
  m.box(0, 3.75, 0, w * 0.96, 0.4, L - 1.1, GREY, w * 0.7, L - 1.6);
  for (const e of [-1, 1]) {
    m.box(0, 2.45, e * (L - 0.6), w * 0.85, 0.85, 0.12, rgb(0x1c2329), w * 0.8, 0.12, e * -0.25);
    m.box(e * w, 1.9, 0, 0.03, 0.4, L - 2, WHITE);
    for (const u of [-1, 1]) m.box(u * 0.95, 1.45, e * (L + 0.02), 0.16, 0.2, 0.05, [2.8, 2.6, 2]);
    m.box(0, 0.12, e * (L - 3.2), w * 0.85, 0.6, 2, DARK);
  }
  return m;
}

/** The engine and one coach, for a train that stands somewhere. */
export const wagons = (night) => [engine(), coach(night)];

/** line = where it goes. pin = [z from, z to, y]: there it runs at this height, as through a station. flat = no bank; speed in metres a second. */
export function train(c, { line, pin, flat, speed = SPEED }) {
  const { R, T } = c;
  // the way it goes, in even steps
  const P = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
    for (let k = 0; k < n; k++) P.push([0, 1].map((j) => a[j] + ((b[j] - a[j]) * k) / n));
  }
  for (let r = 0; r < 14; r++) for (let i = 1; i + 1 < P.length; i++) P[i] = [0, 1].map((j) => (P[i - 1][j] + P[i + 1][j] + 2 * P[i][j]) / 4); // prettier-ignore
  const at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  // its height is even too: a bank levels the ground
  let Y = P.map((p) => R.groundAt(...p) + 1);
  const pinned = P.map((p) => pin && p[1] > pin[0] && p[1] < pin[1]);
  for (let r = 0; r < 200; r++) Y = Y.map((v, i) => (pinned[i] ? pin[2] : (Y[Math.max(0, i - 1)] + v + Y[Math.min(Y.length - 1, i + 1)]) / 3)); // prettier-ignore
  const long = at.at(-1);
  const on = (s) => {
    let i = Math.min(P.length - 2, Math.max(0, Math.floor((s / long) * P.length)));
    while (i > 0 && at[i] > s) i--;
    while (i < P.length - 2 && at[i + 1] < s) i++;
    const u = (s - at[i]) / (at[i + 1] - at[i]);
    const [a, b] = [P[i], P[i + 1]];
    return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, y: Y[i] + (Y[i + 1] - Y[i]) * u, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }; // prettier-ignore
  };
  const bank = new MB();
  const [STONE, STEEL, GRASS] = [rgb(0x8f8a82), rgb(0x6e6a66), rgb(0x6d6b3e)];
  P.forEach((p, i) => {
    if (!i) return;
    const q = P[i - 1];
    const l = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const n = [(p[1] - q[1]) / l, -(p[0] - q[0]) / l];
    const V = (o, j, d, up) => {
      const [x, z] = [o[0] + n[0] * d, o[1] + n[1] * d];
      return [x, up === null ? -0.5 : Y[j] + up - R.groundAt(x, z), z];
    };
    if (!flat) for (const e of [-1, 1]) bank.quad(V(q, i - 1, e * 6, null), V(p, i, e * 6, null), V(p, i, e * 2.4, -0.05), V(q, i - 1, e * 2.4, -0.05), GRASS, null, [n[0] * e * 0.6, 0.8, n[1] * e * 0.6]); // prettier-ignore
    bank.quad(
      V(q, i - 1, -2.4, -0.05),
      V(p, i, -2.4, -0.05),
      V(p, i, 2.4, -0.05),
      V(q, i - 1, 2.4, -0.05),
      STONE,
      null,
      UP,
    );
    for (const e of [-0.72, 0.72]) stick(bank, V(q, i - 1, e, 0.08), V(p, i, e, 0.08), 0.06, STEEL, 4);
  });
  const M = [engine(), coach(!!T.def.night)].map((m) => R.upload(m));
  const track = R.upload(bank);
  const whole = long + (COACHES + 1) * LONG;
  /** How far its nose has come; it runs in and out of nothing at both ends, which are far away in the mist. */
  const nose = () => ((R.time || 0) % (whole / speed + PAUSE)) * speed;
  c.movers.push({
    draw() {
      R.draw(track, { gloss: 0, both: true, haze: FAR });
      const s0 = nose();
      for (let k = 0; k <= COACHES; k++) {
        const s = s0 - LONG * (k + 0.5);
        if (s < 1 || s > long - 1) continue;
        const o = on(s);
        if (!R.sees(o.x, o.z, 14)) continue;
        R.draw(M[k ? 1 : 0], {
          x: o.x,
          y: o.y - R.groundAt(o.x, o.z),
          z: o.z,
          yaw: o.yaw,
          gloss: 0.2,
          both: true,
          haze: FAR,
        });
      }
    },
    /** Where one hears it: its middle, or null while there is none. */
    train() {
      const s = nose() - (LONG * COACHES) / 2;
      return s > 0 && s < long ? on(s) : null;
    },
    free() {
      for (const m of [...M, track]) R.free(m);
    },
  });
}
