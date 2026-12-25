// What tells a driver from afar where the way is not: closed side roads (barriers, no-entry signs, arrows that point to the way of
// the race, amber lamps), railings along the pavements of a town, parapets. Everything here stands exactly where the rules stop a car.
import { rgb } from "../engine/mesh.js";

const UP = [0, 1, 0];
const RED = [0.74, 0.07, 0.05];
const WHITE = [0.9, 0.89, 0.86];
const BLACK = [0.035, 0.035, 0.04];
const YELLOW = [0.96, 0.72, 0.06];
const RAIL = [0.13, 0.24, 0.2];
const STEEL = rgb(0x777d81);

/** Places relative to a barrier: u along it, y up, t towards the road. */
function frame(b, T) {
  const across = [Math.cos(b.th), -Math.sin(b.th)];
  const p = T.at(b.s);
  let out = [Math.sin(b.th), Math.cos(b.th)];
  if ((p.x - b.x) * out[0] + (p.z - b.z) * out[1] < 0) out = [-out[0], -out[1]];
  const at = (u, y, t) => [b.x + across[0] * u + out[0] * t, y, b.z + across[1] * u + out[1] * t];
  // whoever looks at it from the road: does the race go to the right (1) or to the left (−1)? u grows to the viewer's …
  const right = [out[1], -out[0]];
  const go = p.tx * right[0] + p.tz * right[1] >= 0 ? 1 : -1;
  const toRight = across[0] * right[0] + across[1] * right[1] > 0 ? 1 : -1;
  return { at, normal: [out[0], 0, out[1]], arrow: go * toRight };
}

/** Red and white barriers of plastic, side by side along a line. at = the workshop's level(): each stands on its own piece of ground. */
export function barrierRow(mesh, line, level) {
  const cum = [0];
  for (let i = 1; i < line.length; i++)
    cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const n = Math.max(2, Math.round(cum.at(-1) / 1.55));
  const spot = (s) => {
    let i = 1;
    while (i < line.length - 1 && cum[i] < s) i++;
    const u = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [0, 1].map((c) => line[i - 1][c] + (line[i][c] - line[i - 1][c]) * u);
  };
  const profile = [
    [0.3, 0],
    [0.3, 0.16],
    [0.16, 0.42],
    [0.11, 0.98],
  ];
  for (let i = 0; i < n; i++) {
    const [a, b] = [spot((cum.at(-1) * (i + 0.02)) / n), spot((cum.at(-1) * (i + 0.98)) / n)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const out = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    const col = i % 2 ? WHITE : RED;
    const at = (p, y, t) => [p[0] + out[0] * t, y, p[1] + out[1] * t];
    level(mesh, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (mb) => {
      for (const e of [1, -1])
        for (let k = 0; k < 3; k++) {
          const [t0, y0] = profile[k];
          const [t1, y1] = profile[k + 1];
          mb.quad(at(a, y0, t0 * e), at(b, y0, t0 * e), at(b, y1, t1 * e), at(a, y1, t1 * e), col, null, [out[0] * e, k === 1 ? 0.5 : 0.08, out[1] * e]); // prettier-ignore
        }
      mb.quad(at(a, 0.98, -0.11), at(b, 0.98, -0.11), at(b, 0.98, 0.11), at(a, 0.98, 0.11), col, null, UP);
    });
  }
}

/** A black board with yellow arrows. */
function arrowBoard(mb, F, w, [y0, y1] = [1.2, 2.15]) {
  const t = 0.02;
  const big = (y1 - y0) / 0.95;
  const mid = (y0 + y1) / 2;
  const tall = (y1 - y0) / 2 - 0.1;
  const back = F.normal.map((v) => -v);
  mb.quad(F.at(-w, y0, t), F.at(w, y0, t), F.at(w, y1, t), F.at(-w, y1, t), BLACK, null, F.normal);
  mb.quad(F.at(-w, y0, -t), F.at(w, y0, -t), F.at(w, y1, -t), F.at(-w, y1, -t), STEEL, null, back);
  const n = Math.max(2, Math.round((w * 2) / (0.95 * big)));
  for (let i = 0; i < n; i++) {
    const c = (i - (n - 1) / 2) * ((w * 2) / n);
    for (const e of [-1, 1]) {
      const tip = (o) => F.at(c + F.arrow * (0.26 + o) * big, mid, 0.05);
      const end = (o) => F.at(c + F.arrow * (-0.18 + o) * big, mid + e * tall, 0.05);
      mb.quad(tip(-0.13), tip(0.13), end(0.13), end(-0.13), YELLOW, null, F.normal);
    }
  }
  for (const u of [-w * 0.8, w * 0.8])
    for (const e of [F.normal, back])
      mb.quad(
        F.at(u - 0.04, 0, -0.05),
        F.at(u + 0.04, 0, -0.05),
        F.at(u + 0.04, y1, -0.05),
        F.at(u - 0.04, y1, -0.05),
        STEEL,
        null,
        e,
      );
}

/** No entry: a red disc with a white bar, on a pole. */
function noEntry(mb, F, u) {
  const y = 2.75;
  const r = 0.46;
  const rim = (i, q) => F.at(u + Math.cos((i / 20) * 6.2832) * q, y + Math.sin((i / 20) * 6.2832) * q, 0.06);
  const back = F.normal.map((v) => -v);
  for (let i = 0; i < 20; i++) {
    mb.tri(F.at(u, y, 0.06), rim(i, r), rim(i + 1, r), RED, null, F.normal);
    mb.tri(F.at(u, y, 0.05), rim(i, r), rim(i + 1, r), STEEL, null, back);
  }
  mb.quad(
    F.at(u - 0.31, y - 0.08, 0.075),
    F.at(u + 0.31, y - 0.08, 0.075),
    F.at(u + 0.31, y + 0.08, 0.075),
    F.at(u - 0.31, y + 0.08, 0.075),
    WHITE,
    null,
    F.normal,
  );
  for (const e of [F.normal, back])
    mb.quad(F.at(u - 0.035, 0, 0), F.at(u + 0.035, 0, 0), F.at(u + 0.035, y, 0), F.at(u - 0.035, y, 0), STEEL, null, e);
}

/** Close the side roads. Also remembers where their lamps are (b.lamps). */
export function closeRoads({ T, home }, level, shade) {
  for (const b of T.closed) {
    const F = frame(b, T);
    const m = home(b.x, b.z);
    barrierRow(m.solid, b.line, level);
    level(m.solid, b.x, b.z, (mb) => {
      if (b.half > 1.6) arrowBoard(mb, F, Math.min(2.4, b.half - 0.5));
      for (const u of b.half > 2.6 ? [-b.half + 0.3, b.half - 0.3] : [b.half - 0.3]) noEntry(mb, F, u);
    });
    shade(m.dark, b.x, b.z, 1.1, b.half * 2, 0.5);
    b.lamps = [-b.half + 0.2, 0, b.half - 0.2].map((u) => F.at(u, 1.12, 0));
  }
}

/** How far a place is from the walls of houses and barriers. */
function roomAt(T, x, z) {
  let m = 9;
  for (const o of T.solids.near(x, z, 6)) {
    if (o.r !== undefined) continue;
    const u = Math.max(0, Math.min(o.l, (x - o.ax) * o.dx + (z - o.az) * o.dz));
    m = Math.min(m, Math.hypot(x - o.ax - o.dx * u, z - o.az - o.dz * u));
  }
  return m;
}
/** Is this place on a short cut (or less than more metres beside it)? Whoever comes out of one must see an open road. */
export function onShortCut(T, x, z, more) {
  for (const c of T.cuts || [])
    for (let s = c.s0; s < c.s0 + c.len; s += 2) {
      const p = T.at(s);
      if (Math.hypot(p.x - x, p.z - z) < p.half + more) return true;
    }
  return false;
}
/** A bend in a town, where one or more streets go on and only the race turns off. All of them look alike, so that one learns to read them: barriers along the outer edge, tall boards of arrows that one
 *  sees from far down the street, a green sign over the road with the name of the street one turns into, arrows on the asphalt. at = a point near the bend. ring = a roundabout: only the sign. */
export function markBend(c, { at, text, ring }, level) {
  const { T, home } = c;
  const near = T.locate(...at).s;
  const b = T.bends.reduce((a, q) => (Math.abs((q.from + q.to) / 2 - near) < Math.abs((a.from + a.to) / 2 - near) ? q : a)); // prettier-ignore
  const before = T.bends.filter((q) => q.to < b.from);
  const first = ring ? Math.min(b.from, ...before.filter((q) => q.to > b.from - 34).map((q) => q.from)) : b.from; // into a roundabout the road often bends already
  const last = Math.max(0, ...before.filter((q) => q.to < first).map((q) => q.to)); // where the bend before it ends
  const out = b.turn > 0 ? -1 : 1; // the outer side of it: 1 = to the right of the road
  const edge = (s, more) => {
    const p = T.at(s);
    const d = out * (Math.min(p.lim[out > 0 ? 1 : 0], p.half + 9) + more);
    return [p.x + p.rx * d, p.z + p.rz * d];
  };
  if (!ring) outerEdge(c, b, out, edge, level);
  // the name of the street one turns into hangs over the road before the bend, on an arm
  const s = Math.max(first - (ring ? 28 : 36), last + 7);
  if (!text || first - s < 12) return;
  const p = T.at(s);
  const Q = (u, y, t = 0) => [p.x + p.rx * u + p.tx * t, y, p.z + p.rz * u + p.tz * t];
  const e = -out; // the side to which one turns
  const post = e * (Math.min(p.lim[e > 0 ? 1 : 0], p.half + 4) + 0.9);
  const [u0, u1] = [e * 1.2 - 2.7, e * 1.2 + 2.7];
  const n = [-p.tx, 0, -p.tz];
  const [x, z] = [Q(post, 0)[0], Q(post, 0)[2]];
  level(home(p.x, p.z).solid, p.x, p.z, (mb) => {
    for (const w of [n, n.map((v) => -v)]) {
      mb.quad(Q(post - 0.12, -1), Q(post + 0.12, -1), Q(post + 0.12, 7.4), Q(post - 0.12, 7.4), STEEL, null, w);
      mb.quad(Q(post, 7.1), Q(e * -1.2, 7.1), Q(e * -1.2, 7.3), Q(post, 7.3), STEEL, null, w);
    }
    mb.quad(Q(u0, 5.2, 0.08), Q(u1, 5.2, 0.08), Q(u1, 7.05, 0.08), Q(u0, 7.05, 0.08), STEEL, null, [p.tx, 0, p.tz]);
  });
  level(home(p.x, p.z).board, p.x, p.z, (mb) => c.boards.panel(mb, Q(u0, 5.2, -0.04), Q(u1, 5.2, -0.04), Q(u1, 7.05, -0.04), Q(u0, 7.05, -0.04), n, e > 0 ? `${text} →` : `← ${text}`, "green")); // prettier-ignore
  c.shade(home(x, z).dark, x, z, 1, 1, 0.6);
  c.mark(x, z, 2);
}
function outerEdge(c, b, out, edge, level) {
  const { T, home } = c;
  const last = Math.max(0, ...T.bends.filter((q) => q.to < b.from).map((q) => q.to));
  const S = [];
  for (let s = b.from - 4; s <= b.to + 7; s += 2) S.push(s);
  // where the barrier of a closed street stands already there is none of its own
  const shut = T.closed.flatMap((q) => q.line);
  const row = [];
  for (const s of S) {
    const p = edge(s, 1.15);
    if (shut.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.9) || onShortCut(T, ...p, 1.6)) row.push([]);
    else (row.at(-1) || row[row.push([]) - 1]).push(p);
    c.mark(...edge(s, 1.6), 2.4);
  }
  const lines = row.filter((L) => L.length > 1);
  for (const L of lines) barrierRow(home(...L[L.length >> 1]).solid, L, level);
  T.lamps = [...(T.lamps || []), ...lines.flat().filter((_, i) => i % 3 === 0).map(([x, z]) => [x, 1.12, z])]; // prettier-ignore
  // the boards: as many as the bend is sharp, each turned to whoever comes, none in the mouth of a short cut
  const free = S.filter((s) => !onShortCut(T, ...edge(s, 1.7), 3.6));
  const many = Math.abs(b.turn) > 1.15 ? [0.2, 0.42, 0.64, 0.86] : [0.25, 0.5, 0.75];
  for (const u of many) {
    const s = free[Math.round(u * (free.length - 1))];
    if (s === undefined) break;
    const more = [2.3, 1.7, 1.3].find((m) => roomAt(T, ...edge(s, m)) > 0.35 || m === 1.3);
    const [x, z] = edge(s, more);
    const from = T.on(Math.max(b.from - 38, s - 40), 0);
    const th = Math.atan2(from.x - x, from.z - z);
    const see = [Math.sin(th), 0, Math.cos(th)];
    const go = T.at(b.to + 12);
    const F = { at: (a, y, t) => [x + Math.cos(th) * a + see[0] * t, y, z - Math.sin(th) * a + see[2] * t], normal: see, arrow: Math.sign(go.tx * Math.cos(th) - go.tz * Math.sin(th)) || 1 }; // prettier-ignore
    level(home(x, z).solid, x, z, (mb) => arrowBoard(mb, F, 2.5, [1.35, 3.25]));
    c.shade(home(x, z).dark, x, z, 1.2, 5, 0.6);
    c.mark(x, z, 3);
  }
  // arrows on the road, further and further apart from the bend, but not in the bend before it
  for (const m of [13, 27, 44]) {
    if (b.from - m < last + 5) break;
    const p = T.at(b.from - m);
    const Q = (u, t) => [p.x + p.rx * u + p.tx * t, 0.07, p.z + p.rz * u + p.tz * t];
    const e = -out;
    const mb = c.piece(p).solid;
    const quad = (...L) => mb.quad(...L.map((q) => Q(...q)), WHITE, null, UP);
    for (const lane of [-2.6, 2.6]) {
      quad([lane - 0.22, -2.6], [lane + 0.22, -2.6], [lane + 0.22, 0.9], [lane - 0.22, 0.9]);
      quad([lane - e * 0.22, 0.46], [lane + e * 0.9, 0.46], [lane + e * 0.9, 0.9], [lane - e * 0.22, 0.9]);
      mb.tri(Q(lane + e * 0.9, -0.12), Q(lane + e * 0.9, 1.48), Q(lane + e * 1.95, 0.68), WHITE, null, UP);
    }
  }
}

/** Along a town road: a steel railing where the pavement ends for cars. */
export function townRailing({ T, P, h, at, piece, taken, way, GOAL }, face) {
  for (let i = 0; i < P.length - 1; i++)
    for (const e of [-1, 1]) {
      const k = e > 0 ? 1 : 0;
      const p = P[i];
      const q = P[i + 1];
      if (!p.town || !q.town || p.s < T.start + 2 || (p.s > GOAL - 30 && p.s <= T.len)) continue;
      if (p.lim[k] > 16 || q.lim[k] > 16 || p.lim[k] < h + p.ex[k] + 0.4) continue;
      const a = at(p, e * (p.lim[k] + 1));
      const b = at(q, e * (q.lim[k] + 1));
      if (taken(a[0], a[2], 0.4, way.road) || taken(b[0], b[2], 0.4, way.road)) continue;
      if (way.C && e === way.e && way.inn[i] < 2 * p.lim[k] + 2.4) continue; // on a narrow strip one railing does for both halves
      if (T.rings.some((g) => Math.hypot(a[0] - g.x, a[2] - g.z) < g.r1 + 1)) continue;
      const n = [-p.rx * e, 0, -p.rz * e];
      const mb = piece(p).built;
      const bar = (y0, y1) =>
        face(mb, [a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], n, "plain", RAIL);
      bar(1.02, 1.1);
      bar(0.56, 0.61);
      bar(0.14, 0.19);
      for (const u of [0, 0.5]) {
        const [x, z] = [a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u];
        const w = u ? 0.02 : 0.045;
        face(
          mb,
          [x - p.tx * w, 0, z - p.tz * w],
          [x + p.tx * w, 0, z + p.tz * w],
          [x + p.tx * w, 1.06, z + p.tz * w],
          [x - p.tx * w, 1.06, z - p.tz * w],
          n,
          "plain",
          RAIL,
        );
      }
    }
}
