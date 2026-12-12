// The landscape round the track (a valley in the Sharon: fields, trees, kibbutz houses, hills far away) and the things on the road.
import { MB, MAT, SUN, rgb } from "./gl.js";
import { SURF, TREES, surfaceSheet, softShadow } from "./pictures.js";
const W = [1, 1, 1], UP = [0, 1, 0];
const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const cor = (k) => { const [x, y, w, h] = SURF[k]; return [(x + 2) / 1024, (y + 2) / 1024, (x + w - 2) / 1024, (y + h - 2) / 1024]; };
/** Quad a (low left), b (low right), c (high right), d (high left), facing n, showing one region of the surface sheet. */
function face(mb, a, b, c, d, n, k, col = W) {
  const [u0, v0, u1, v1] = cor(k), V = [[a, u0, v1], [b, u1, v1], [c, u1, v0], [d, u0, v0]].map(([p, u, v]) => ({ p, n, c: col, u: [u, v] }));
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], x = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
  for (const i of x > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) mb.v.push(V[i]);
}
/** Box on the ground turned by th. sides, top = regions. Half sizes w (across), d (along). */
function block(mb, x, y, z, w, h, d, th, sides, top, col = W) {
  const c = Math.cos(th), s = Math.sin(th), P = (u, v, t) => [x + u * c + t * s, y + v, z - u * s + t * c], N = (u, t) => [u * c + t * s, 0, -u * s + t * c];
  face(mb, P(-w, 0, d), P(w, 0, d), P(w, h, d), P(-w, h, d), N(0, 1), sides, col); face(mb, P(w, 0, -d), P(-w, 0, -d), P(-w, h, -d), P(w, h, -d), N(0, -1), sides, col);
  face(mb, P(w, 0, d), P(w, 0, -d), P(w, h, -d), P(w, h, d), N(1, 0), sides, col); face(mb, P(-w, 0, -d), P(-w, 0, d), P(-w, h, d), P(-w, h, -d), N(-1, 0), sides, col);
  if (top) face(mb, P(-w, h, d), P(w, h, d), P(w, h, -d), P(-w, h, -d), UP, top, col);
}
/** A house with a tiled gable roof. */
function house(mb, x, z, w, d, h, th, col) {
  block(mb, x, 0, z, w, h, d, th, "wall", null, col); const c = Math.cos(th), s = Math.sin(th), P = (u, v, t) => [x + u * c + t * s, v, z - u * s + t * c], N = (u, v, t) => [u * c + t * s, v, -u * s + t * c], o = 0.55, r = h + d * 0.58;
  for (const e of [1, -1]) { face(mb, P(-(w + o) * e, h - 0.3, (d + o) * e), P((w + o) * e, h - 0.3, (d + o) * e), P((w + o) * e, r, 0), P(-(w + o) * e, r, 0), N(0, 0.86, 0.5 * e), "tiles"); const a = P(w * e, h, d * e), b = P(w * e, h, -d * e), t = P(w * e, r - 0.15, 0); face(mb, a, b, t, t, N(e, 0, 0), "gable", col); face(mb, P(-(w + o) * e, h - 0.32, (d + o) * e), P((w + o) * e, h - 0.32, (d + o) * e), P((w + o) * e, h - 0.32, 0), P(-(w + o) * e, h - 0.32, 0), [0, -1, 0], "gable", [0.5, 0.48, 0.45]); }
}
/** A tree stands in a square cell of the sheet, s metres wide and high. */
const tree = (mb, kind, x, z, s, t = 1) => { const [i, j] = TREES[kind], u0 = (i + 0.004) / 4, u1 = (i + 0.996) / 4, v0 = (j + 0.004) / 4, v1 = (j + 0.994) / 4, flip = rnd(x, z) < 0.5, c = [t, t, t * 0.97], q = (sx, y, u, v) => ({ p: [x, -0.1, z], n: UP, o: [sx * s, y * s, 0], c, u: [flip ? u0 + u1 - u : u, v] }), V = [q(-0.5, 0, u0, v1), q(0.5, 0, u1, v1), q(0.5, 1, u1, v0), q(-0.5, 1, u0, v0)]; for (const k of [0, 1, 2, 0, 2, 3]) mb.v.push(V[k]); };
const DIR = [-SUN[0], -SUN[2]], DL = Math.hypot(...DIR), REACH = DL / SUN[1]; DIR[0] /= DL; DIR[1] /= DL; // where shadows fall, and how long they are for each metre of height
const lay = (mb, x, z, long, wide, back, [u0, v0, u1, v1], y = 0.035) => { const [a, b] = DIR, P = (l, s) => [x + a * l - b * s, y, z + b * l + a * s], V = [[P(-back, -wide / 2), u0, v0], [P(-back, wide / 2), u1, v0], [P(long, wide / 2), u1, v1], [P(long, -wide / 2), u0, v1]].map(([p, u, v]) => ({ p, n: UP, c: W, u: [u, v] })); for (const k of [0, 2, 1, 0, 3, 2]) mb.v.push(V[k]); };
/** Soft shadow on the ground: from a point, long and wide. */
const shade = (mb, x, z, long, wide, back = wide * 0.35) => lay(mb, x, z, long, wide, back, [0, 0, 1, 1]);
/** The shadow of a tree is its own picture, lying on the ground. */
const treeShade = (mb, kind, x, z, s) => { const [i, j] = TREES[kind]; lay(mb, x, z, s * REACH, s, 0, [(i + 0.01) / 4, (j + 0.994) / 4, (i + 0.99) / 4, (j + 0.01) / 4], 0.03); };
const homesAt = [];
const KIND = { euca: 14, acacia: 12, cypress: 13, oak: 11, bush: 3.4, shady: 14 };

export function buildWorld(R, T, photos) {
  const P = T.pts, N = T.N, h = T.def.half, v = h + T.verge, road = new MB(), field = new MB(), leaf = new MB(), built = new MB(), dark = new MB(), cast = new MB(), solid = new MB();
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, at = (p, d, y = 0) => [p.x + p.rx * d, y, p.z + p.rz * d], free = (x, z, r) => { const q = T.locate(x, z); return Math.hypot(q.p.x - x, q.p.z - z) > v + r; };
  const plant = (kind, x, z, s = 1) => { const S = KIND[kind] * s; tree(leaf, kind, x, z, S, 0.86 + rnd(x, z + 3) * 0.24); if (free(x - SUN[0] * S, z - SUN[2] * S, -T.verge - 40)) treeShade(cast, kind, x, z, S); shade(dark, x, z, S * 0.16, S * 0.3, S * 0.14); };
  // the road with its shoulders, one strip; the shader draws asphalt, paint, gravel and grass
  for (let i = 0; i < N; i++) { const p = P[i], q = P[(i + 1) % N], s0 = p.s, s1 = p.s + T.ds, V = [[at(p, -v - 3), -v - 3, s0], [at(p, 0), 0, s0], [at(q, 0), 0, s1], [at(q, -v - 3), -v - 3, s1], [at(p, v + 3), v + 3, s0], [at(q, v + 3), v + 3, s1]].map(([a, d, s]) => ({ p: a, n: UP, c: W, u: [d, s] })); for (const k of [0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2]) road.v.push(V[k]); }
  // fields: big patches of different crops, rows along one side
  const CROPS = [[0.66, 0.57, 0.31, 0.7], [0.37, 0.43, 0.19, 1], [0.45, 0.34, 0.23, 1], [0.50, 0.52, 0.24, 0.5], [0.31, 0.38, 0.18, 1], [0.60, 0.54, 0.34, 0.25]], S = 46;
  for (let a = -20; a < 20; a++) for (let b = -20; b < 20; b++) { const k = Math.floor(a / 2) * 31 + Math.floor(b / 3) * 17, c = CROPS[Math.floor(rnd(k, 5) * CROPS.length)], x = cx + a * S, z = cz + b * S, t = rnd(k, 6) < 0.5, V = [[x, z], [x + S, z], [x + S, z + S], [x, z + S]].map(([X, Z]) => ({ p: [X, -0.12, Z], n: UP, c: c.slice(0, 3), u: [t ? X : Z, c[3]] })); for (const i of [0, 2, 1, 0, 3, 2]) field.v.push(V[i]); }
  // hills on the horizon
  const ring = 96, hill = (i, k) => 16 + 46 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.21 + k) * Math.cos(i * 0.093 + k * 2.1), 1.4) + 7 * Math.sin(i * 0.7 + k * 3);
  for (const [rad, k, c, m] of [[760, 1, [0.40, 0.46, 0.38], 1.5], [600, 4, [0.36, 0.42, 0.28], 0.75]]) for (let i = 0; i < ring; i++) { const a = (i / ring) * 6.2832, b = ((i + 1) / ring) * 6.2832, H = (j) => hill(j % ring, k) * m, p = (t, r, y) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]; for (const [r0, f0, r1, f1] of [[rad - 130, 0, rad - 60, 0.62], [rad - 60, 0.62, rad, 1]]) solid.quad(p(a, r0, H(i) * f0 - 2), p(b, r0, H(i + 1) * f0 - 2), p(b, r1, H(i + 1) * f1), p(a, r1, H(i) * f1), c.map((q) => q * (0.9 + rnd(i, k) * 0.16)), null, [-Math.cos(a) * 0.5, 0.8, -Math.sin(a) * 0.5]); }
  // the edge the cars slide along: steel rails with straw bales on the outside of bends, marker posts elsewhere
  const curved = (i, s) => { for (let k = -4; k <= 4; k++) { const q = P[(i + k + N) % N]; if (Math.abs(q.k) > 0.016 && Math.sign(q.k) === s) return true; } return false; };
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
    const p = P[i], q = P[(i + 1) % N], d = s * (v + 0.5), n = [-p.rx * s, 0.15, -p.rz * s];
    if (curved(i, s)) {
      const a = at(p, d, 0.42), b = at(q, d, 0.42), up = (w) => [w[0], 0.82, w[2]]; face(built, a, b, up(b), up(a), n, "rail"); face(built, b, a, up(a), up(b), n.map((w) => -w), "rail"); if (i % 2 === 0) block(built, ...at(p, d + s * 0.12), 0.07, 0.78, 0.1, p.th, "concrete", "concrete");
      if (Math.abs(p.k) > 0.026 && i % 2 === 0) { const [x, , z] = at(p, s * (v - 0.5)); block(built, x, 0, z, 0.5, 0.95, 0.95, p.th + (rnd(i, s) - 0.5) * 0.16, "straw", "straw"); if (i % 4 === 0) block(built, x, 0.95, z, 0.48, 0.85, 0.9, p.th + (rnd(i, s + 3) - 0.5) * 0.3, "straw", "straw", [0.95, 0.95, 0.95]); }
    } else if (i % 10 === 0) block(built, ...at(p, d), 0.07, 1, 0.05, p.th, "post", "plain");
  }
  // trees near the road: a cypress avenue, eucalyptus rows, oaks and acacias in between, bushes along the rails
  for (let i = 0; i < N; i += 3) for (const s of [-1, 1]) { const f = i / N, kind = f < 0.1 && s > 0 ? "cypress" : f > 0.3 && f < 0.42 ? "euca" : f > 0.9 && i % 6 === 0 ? "shady" : rnd(i, s) < 0.26 ? ["oak", "euca", "acacia", "shady"][Math.floor(rnd(i, s + 7) * 4)] : null; if (!kind) continue; const [x, , z] = at(P[i], s * (v + 4.5 + (kind === "cypress" ? 0 : rnd(i, s + 1) * 9))); if (free(x, z, 3)) plant(kind, x, z, 0.75 + rnd(i, s + 2) * 0.45); }
  for (let i = 0; i < N; i += 2) for (const s of [-1, 1]) if (rnd(i, s + 31) < 0.3) { const [x, , z] = at(P[i], s * (v + 1.8 + rnd(i, s + 32) * 5)); if (free(x, z, 1.2)) plant("bush", x, z, 0.6 + rnd(i, s + 33) * 0.7); }
  for (let i = 0, put = 0; i < 1800 && put < 300; i++) { const x = cx + (rnd(i, 11) * 2 - 1) * 420, z = cz + (rnd(i, 12) * 2 - 1) * 380, grove = rnd(Math.floor(x / 60) * 13 + Math.floor(z / 60), 4); if (grove > 0.48 || !free(x, z, 8)) continue; put++; plant(grove < 0.12 ? "oak" : grove < 0.24 ? "acacia" : grove < 0.36 ? "euca" : grove < 0.42 ? "cypress" : "shady", x, z, 0.7 + rnd(i, 13) * 0.6); }
  // the kibbutz: houses in clusters, a water tower, a cowshed
  const tint = [W, [1, 0.96, 0.88], [0.95, 0.97, 1], [1, 0.93, 0.84]]; let homes = 0;
  for (let i = 0; i < 400 && homes < 26; i++) { const near = i < 220, a = P[Math.floor(rnd(i, 21) * N)], s = rnd(i, 22) < 0.5 ? -1 : 1, [x, , z] = near ? at(a, s * (v + 11 + rnd(i, 23) * 16)) : [cx + (rnd(i, 24) - 0.5) * 460, 0, cz + (rnd(i, 25) - 0.5) * 400], zone = rnd(Math.floor(x / 90) + Math.floor(z / 90) * 7, 9); if (zone > 0.42 || !free(x, z, 9)) continue; if (homesAt.some((q) => Math.hypot(q[0] - x, q[1] - z) < 17)) continue; homesAt.push([x, z]); homes++; house(built, x, z, 5.2 + rnd(i, 26) * 2, 3.6 + rnd(i, 27), 3, (near ? a.th + Math.PI / 2 : 0) + (rnd(i, 28) - 0.5) * 0.2 + (rnd(i, 29) < 0.5 ? Math.PI : 0), tint[i % 4]); shade(dark, x, z, 12, 13, 5); if (free(x + 8, z + 5, 3)) plant(rnd(i, 30) < 0.5 ? "shady" : "oak", x + 8, z + 5, 0.7); }
  homesAt.length = 0;
  const open = (from, r) => { for (let i = 0; i < 300; i++) { const x = cx + (rnd(i + from, 41) - 0.5) * 300, z = cz + (rnd(i + from, 42) - 0.5) * 230; if (free(x, z, r) && !free(x, z, r + 14)) return [x, z]; } return [cx, cz]; };
  { const [x, z] = open(0, 8), c = rgb(0xd9d4c6); for (const [a, b] of [[-2, -2], [2, -2], [2, 2], [-2, 2]]) solid.cyl(x + a, 7, z + b, 0.35, 14, c, "y", 0.3, 8); solid.cyl(x, 16.4, z, 4.2, 5, c, "y", 4.2, 24); solid.cyl(x, 19.7, z, 4.4, 1.6, rgb(0xc4bfb0), "y", 0.6, 24); solid.cyl(x, 7, z, 0.6, 14, c, "y", 0.6, 8); shade(dark, x, z, 22, 9, 4); }
  { const [x, z] = open(150, 18); block(built, x, 0, z, 16, 4.4, 8, 0.3, "metal", null, [0.9, 0.92, 0.92]); const c = Math.cos(0.3), s = Math.sin(0.3), Q = (u, y, t) => [x + u * c + t * s, y, z - u * s + t * c]; for (const e of [1, -1]) face(built, Q(-17 * e, 4.2, 9 * e), Q(17 * e, 4.2, 9 * e), Q(17 * e, 6.6, 0), Q(-17 * e, 6.6, 0), [0, 0.97, 0.25 * e], "metal"); shade(dark, x, z, 18, 30, 8); }
  // electricity poles along one stretch, with sagging wires
  let last = null; for (let i = Math.floor(N * 0.44); i < N * 0.8; i += 15) { const [x, , z] = at(P[i], -(v + 2.5)); if (!free(x, z, 1)) { last = null; continue; } solid.cyl(x, 4.6, z, 0.17, 9.2, rgb(0x6f5a44), "y", 0.12, 7); const c = Math.cos(P[i].th), s = Math.sin(P[i].th); solid.box(x, 8.5, z, 0.9 * Math.abs(c) + 0.08, 0.14, 0.9 * Math.abs(s) + 0.08, rgb(0x5f4c39)); const tip = [[x + c * 0.8, 8.75, z - s * 0.8], [x - c * 0.8, 8.75, z + s * 0.8]]; if (last) tip.forEach((t, k) => { for (let j = 0; j < 6; j++) { const pt = (u) => [last[k][0] + (t[0] - last[k][0]) * u, 8.75 - 3.2 * u * (1 - u), last[k][2] + (t[2] - last[k][2]) * u], a = pt(j / 6), b = pt((j + 1) / 6), g = (q) => [q[0], q[1] + 0.045, q[2]]; solid.quad(a, b, g(b), g(a), [0.1, 0.1, 0.1], null, [c, 0, -s]); solid.quad(a, b, g(b), g(a), [0.1, 0.1, 0.1], null, [-c, 0, s]); } }); last = tip; }
  // start: painted chequers, a steel gantry with the name of the race, a road sign
  for (let a = 0; a < 16; a++) for (let b = 0; b < 4; b++) { const p = P[0], d = (q) => -h + 0.6 + (q * (2 * h - 1.2)) / 16, g = (q, l) => { const [x, , z] = at(p, d(q)); return [x + p.tx * l * 0.7, 0.03, z + p.tz * l * 0.7]; }; solid.quad(g(a, b), g(a + 1, b), g(a + 1, b + 1), g(a, b + 1), (a + b) % 2 ? [0.12, 0.12, 0.13] : [0.88, 0.87, 0.84], null, UP); }
  { const p = P[1], c = Math.cos(p.th), s = Math.sin(p.th), Q = (u, y, t) => [p.x + u * c + t * s, y, p.z - u * s + t * c]; for (const e of [-1, 1]) block(built, ...Q(e * (h + 1.6), 0, 0), 0.35, 7.6, 0.35, p.th, "steel", "steel"); for (const e of [1, -1]) face(built, Q(-(h + 2) * e, 5.6, 0.4 * e), Q((h + 2) * e, 5.6, 0.4 * e), Q((h + 2) * e, 7.8, 0.4 * e), Q(-(h + 2) * e, 7.8, 0.4 * e), [s * e, 0, c * e], "banner"); face(built, Q(-h - 2, 5.6, 0.4), Q(h + 2, 5.6, 0.4), Q(h + 2, 5.6, -0.4), Q(-h - 2, 5.6, -0.4), [0, -1, 0], "steel"); }
  { const p = T.at(T.len * 0.06), c = Math.cos(p.th), s = Math.sin(p.th), [x, , z] = at(p, v + 1.6), Q = (u, y, t) => [x + u * c + t * s, y, z - u * s + t * c]; for (const u of [-1.5, 1.5]) block(built, ...Q(u, 0, 0.1), 0.06, 2.4, 0.06, p.th, "concrete", "concrete"); for (const e of [1, -1]) face(built, Q(-2.3 * e, 1.9, -0.02 * e * -1), Q(2.3 * e, 1.9, 0.02 * e), Q(2.3 * e, 3.9, 0.02 * e), Q(-2.3 * e, 3.9, 0.02 * e), [s * e, 0, c * e], e > 0 ? "concrete" : "sign"); }
  const tex = { tree: R.texture(photos.trees, true), surf: R.texture(surfaceSheet(photos), true), round: R.texture(softShadow(false), true), car: R.texture(softShadow(true), true) };
  const up = (m) => R.upload(m), M = { road: up(road), field: up(field), leaf: up(leaf), built: up(built), dark: up(dark), cast: up(cast), solid: up(solid) };
  // the yard of the car picker: asphalt, a steel turntable, houses and trees behind
  const yard = new MB(), yb = new MB(), yl = new MB(), ys = new MB(), yd = new MB(); for (const [a, b, d0, d1] of [[-60, 60, -6.5, 14]]) { const V = [[a, d0], [b, d0], [b, d1], [a, d1]].map(([x, z]) => ({ p: [x, 0, z], n: UP, c: W, u: [Math.max(0, z > 0 ? 3.9 : 3.9), x] })); for (const i of [0, 2, 1, 0, 3, 2]) yard.v.push(V[i]); const G = [[a, -60], [b, -60], [b, d0], [a, d0]].map(([x, z]) => ({ p: [x, 0, z], n: UP, c: W, u: [z < -7 ? 30 : 8.2, x] })); for (const i of [0, 2, 1, 0, 3, 2]) yard.v.push(G[i]); }
  house(yb, -13, -24, 6, 4, 3, 0.15, W); house(yb, 12, -27, 6.4, 4, 3, -0.2, tint[3]); house(yb, 33, -33, 6, 4, 3, 0.3, W); house(yb, -36, -34, 6, 4, 3, 0.1, tint[1]);
  for (const [k, x, z, s] of [["euca", -3, -46, 1.1], ["shady", -22, -20, 0.8], ["acacia", 4, -19, 0.6], ["cypress", 21, -22, 0.8], ["cypress", 24, -23, 0.9], ["oak", -30, -22, 0.9], ["euca", 38, -28, 1], ["euca", -46, -36, 1.1], ["oak", -8, -40, 1.2], ["bush", -6, -9.5, 0.8], ["bush", 9, -9.2, 0.7], ["bush", 16, -10, 1], ["bush", -17, -9.4, 0.9]]) { const S = KIND[k] * s; tree(yl, k, x, z, S); shade(yd, x, z, S * 0.2, S * 0.34); }
  for (let x = -30; x < 30; x += 4) { block(yb, x, 0, -7.4, 0.06, 1, 0.06, 0, "steel", "steel"); } for (const y of [0.45, 0.9]) face(yb, [-30, y, -7.4], [30, y, -7.4], [30, y + 0.08, -7.4], [-30, y + 0.08, -7.4], [0, 0.3, 1], "concrete");
  const table = new MB(); table.cyl(0, 0.1, 0, 2.95, 0.2, rgb(0x3b4146), "y", 2.95, 64); table.disc(0, 0.205, 0, 2.95, 2.95, rgb(0x9aa2a7), 64); table.ring(0, 0.21, 0, 2.6, 2.68, rgb(0x565d62), 64); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, p = (r, o) => [Math.cos(a) * r - Math.sin(a) * o, 0.211, Math.sin(a) * r + Math.cos(a) * o]; table.quad(p(0.4, -0.012), p(0.4, 0.012), p(2.6, 0.012), p(2.6, -0.012), rgb(0x7b8388), null, UP); }
  const Y = { yard: up(yard), built: up(yb), leaf: up(yl), dark: up(yd), table: up(table), solid: up(ys) };
  return {
    tex, box: { x0, x1, z0, z1 },
    /** What a damp road mirrors. */
    drawTall() { R.draw(M.built, { mat: MAT.built, tex: tex.surf, gloss: 0, both: true }); R.draw(M.leaf, { mat: MAT.leaf, tex: tex.tree }); },
    /** The road comes first: it is laid over the mirrored picture. */
    draw() { R.draw(M.road, { mat: MAT.road, gloss: 0 }); R.draw(M.field, { mat: MAT.field, gloss: 0 }); R.draw(M.solid, { gloss: 0 }); R.draw(M.dark, { mat: MAT.shade, tex: tex.round, alpha: 0.62 }); R.draw(M.cast, { mat: MAT.shade, tex: tex.tree, alpha: 0.62 }); this.drawTall(); },
    drawYard(yaw) { R.draw(Y.yard, { mat: MAT.road, gloss: 0 }); R.draw(M.field, { mat: MAT.field, gloss: 0, x: -cx, z: -cz, y: -0.1 }); R.draw(Y.dark, { mat: MAT.shade, tex: tex.round, alpha: 0.6 }); this.yardTall(); R.draw(Y.table, { yaw, gloss: 0.25 }); },
    yardTall() { R.draw(Y.built, { mat: MAT.built, tex: tex.surf, gloss: 0, both: true }); R.draw(Y.leaf, { mat: MAT.leaf, tex: tex.tree }); },
  };
}


/** Things on the road, smoke and the ring of the seat belt. */
export function buildBits(R) {
  const mk = (f) => { const m = new MB(); f(m); return R.upload(m); };
  const plain = [0.1, 0.1, 0.11], tub = (m, r, h, k, seg = 24) => { const [u0, v0, u1, v1] = cor(k), at = (i, f, y) => { const a = (i / seg) * 6.28319 - 1.0472; return { p: [Math.sin(a) * r, y * h, Math.cos(a) * r], n: [Math.sin(a), 0, Math.cos(a)], c: W, u: [u0 + (u1 - u0) * f, v1 + (v0 - v1) * y] }; }, half = seg / 3; for (let i = 0; i < seg; i++) { const f = (i % half) / half, g = f + 1 / half, a = at(i, f, 0), b = at(i + 1, g, 0), c = at(i + 1, g, 1), d = at(i, f, 1); m.v.push(a, b, c, a, c, d); } };
  return {
    crate: mk((m) => block(m, 0, 0, 0, 0.72, 1.44, 0.72, 0, "crate", "crate")), gold: mk((m) => block(m, 0, 0, 0, 0.78, 1.56, 0.78, 0, "gold", "gold")),
    // petrol = a jerrycan with a handle and a spout; diesel = a steel barrel; urea = a blue drum with a neck
    petrol: mk((m) => { const red = [0.62, 0.12, 0.09]; block(m, 0, 0, 0, 0.62, 1.3, 0.27, 0, "petrol", "plain", W); m.v.forEach((q) => { if (q.n[1] > 0.5) q.c = red; }); for (const u of [-0.42, -0.05]) block(m, u, 1.3, 0, 0.05, 0.22, 0.07, 0, "plain", "plain", red); block(m, -0.235, 1.48, 0, 0.24, 0.08, 0.08, 0, "plain", "plain", red); block(m, 0.4, 1.3, 0, 0.13, 0.26, 0.13, 0, "plain", "plain", plain); }),
    diesel: mk((m) => { tub(m, 0.58, 1.5, "diesel"); for (const y of [0.02, 0.46, 1.0, 1.46]) m.cyl(0, y + 0.02, 0, 0.615, 0.05, [0.16, 0.17, 0.18], "y", 0.615, 20); m.disc(0, 1.49, 0, 0.57, 0.57, [0.2, 0.21, 0.22], 20); m.cyl(0.25, 1.53, 0.1, 0.09, 0.07, [0.75, 0.6, 0.2], "y", 0.09, 8); const [u, v] = cor("plain"); m.v.forEach((q) => { if (!q.u) q.u = [u + 0.05, v + 0.05]; }); }),
    urea: mk((m) => { block(m, 0, 0, 0, 0.5, 1.15, 0.42, 0, "urea", "plain", W); m.v.forEach((q) => { if (q.n[1] > 0.5) q.c = [0.14, 0.4, 0.72]; }); block(m, 0, 1.15, 0, 0.3, 0.16, 0.26, 0, "plain", "plain", [0.14, 0.4, 0.72]); block(m, 0, 1.31, 0, 0.13, 0.16, 0.13, 0, "plain", "plain", W); }),
    ball: mk((m) => m.sphere(0, 0, 0, 1, 1, 1, W, 20, 14)), lump: mk((m) => { m.sphere(0, 0, 0, 0.5, 0.46, 0.52, rgb(0x4b3520), 9, 6); for (let i = 0; i < 6; i++) m.sphere(Math.sin(i * 2.4) * 0.34, Math.cos(i * 1.7) * 0.3, Math.cos(i * 2.4) * 0.34, 0.24, 0.22, 0.24, rgb(i % 2 ? 0x3c2a18 : 0x5b4229), 7, 5); }),
    rocket: mk((m) => { m.cyl(0, 0, 0, 0.19, 1.5, rgb(0xe9e7e0), "z", 0.19, 14); m.cyl(0, 0, 1.0, 0.19, 0.5, rgb(0xc9281e), "z", 0, 14); m.cyl(0, 0, -0.3, 0.2, 0.14, rgb(0xc9281e), "z", 0.2, 14); m.cyl(0, 0, -0.85, 0.16, 0.22, rgb(0x2a2b2e), "z", 0.12, 12); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m.box(x * 0.3, y * 0.3 - (x ? 0.02 : 0.15), -0.6, x ? 0.14 : 0.02, x ? 0.04 : 0.3, 0.2, rgb(0xc9281e)); }),
    bale: mk((m) => block(m, 0, 0, 0, 0.62, 0.95, 0.95, 0, "straw", "straw")),
    trailer: mk((m) => { block(m, 0, 0.55, 0, 0.82, 0.1, 1.35, 0, "rust", "rust"); for (const s of [-1, 1]) { block(m, s * 0.82, 0.62, 0, 0.03, 0.42, 1.35, 0, "rust", "rust"); m.cyl(s * 0.93, 0.33, -0.15, 0.33, 0.18, rgb(0x1b1c1e), "x", 0.33, 16); m.cyl(s * 0.97, 0.33, -0.15, 0.17, 0.14, rgb(0xb4babd), "x", 0.17, 10); m.box(s * 0.6, 0.5, -1.38, 0.1, 0.12, 0.03, rgb(0xc01c14)); } m.box(0, 0.45, 1.75, 0.05, 0.08, 0.5, rgb(0x6d7478)); block(m, -0.36, 0.65, -0.3, 0.34, 0.6, 0.8, 0, "straw", "straw"); block(m, 0.38, 0.65, 0.2, 0.34, 0.6, 0.8, 0, "straw", "straw"); const [u, v] = cor("plain"); m.v.forEach((q) => { if (!q.u) q.u = [u + 0.05, v + 0.05]; }); }),
    hole: mk((m) => { const ring = (r, i) => r * (0.86 + 0.28 * rnd(i % 14, 77)); for (let i = 0; i < 14; i++) { const p = (j, r, y) => { const a = (j / 14) * 6.2832; return [Math.cos(a) * ring(r, j), y, Math.sin(a) * ring(r, j)]; }; m.quad(p(i, 1.75, 0.04), p(i + 1, 1.75, 0.04), p(i + 1, 1.3, 0.05), p(i, 1.3, 0.05), [0.36, 0.35, 0.34], null, UP); m.quad(p(i, 1.3, 0.05), p(i + 1, 1.3, 0.05), p(i + 1, 0.9, 0.052), p(i, 0.9, 0.052), [0.14, 0.12, 0.1], null, UP); m.tri([0, 0.053, 0], p(i, 0.9, 0.053), p(i + 1, 0.9, 0.053), [0.05, 0.045, 0.04], null, UP); } }),
    cam: mk((m) => { m.cyl(0, 1.7, 0, 0.12, 3.4, rgb(0xb8bec2), "y", 0.1, 8); m.box(0, 3.2, 0, 0.42, 0.95, 0.4, rgb(0xd9dcdc)); m.box(0, 3.35, -0.4, 0.3, 0.6, 0.06, rgb(0x15181c)); m.box(0, 4.15, 0, 0.45, 0.08, 0.45, rgb(0xe0a11b)); }),
    line: mk((m) => { for (let i = 0; i < 12; i++) m.flat(-7.2 + i * 1.31, 0.04, 0, 0.36, 0.5, [0.95, 0.75, 0.15]); }),
    tractor: mk((m) => { const red = rgb(0xb5301f), k = rgb(0x1c1d1f), y = rgb(0xd8b24a); m.box(0, 0.9, 1.1, 0.55, 0.85, 1.3, red, 0.5, 1.25); m.box(0, 0.75, -0.9, 0.75, 0.9, 0.9, red); m.box(0, 1.65, -0.8, 0.75, 1.1, 0.75, rgb(0x27323a), 0.68, 0.66); m.box(0, 2.75, -0.8, 0.85, 0.12, 0.9, red); m.cyl(0.35, 2.1, 1.4, 0.07, 1, k, "y", 0.07, 8); for (const s of [-1, 1]) { m.cyl(s * 1.05, 0.95, -1, 0.95, 0.5, k, "x", 0.95, 18); m.cyl(s * 1.08, 0.95, -1, 0.5, 0.52, y, "x", 0.5, 12); m.cyl(s * 0.85, 0.55, 1.7, 0.55, 0.32, k, "x", 0.55, 14); m.cyl(s * 0.87, 0.55, 1.7, 0.28, 0.34, y, "x", 0.28, 10); } m.box(0, 1.1, 2.42, 0.4, 0.5, 0.04, k); }),
    puff: mk((m) => { const q = (x, y, u, v) => ({ p: [x, y, 0], n: UP, c: W, u: [u, v] }); m.v.push(q(-1, -1, 0, 0), q(1, -1, 1, 0), q(1, 1, 1, 1), q(-1, -1, 0, 0), q(1, 1, 1, 1), q(-1, 1, 0, 1)); }),
    shadow: mk((m) => { const q = (x, z) => ({ p: [x, 0, z], n: UP, c: W, u: [(x + 1) / 2, (z + 1) / 2] }); m.v.push(q(-1, -1), q(1, 1), q(1, -1), q(-1, -1), q(-1, 1), q(1, 1)); }),
  };
}
