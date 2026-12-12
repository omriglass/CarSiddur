// Plain shapes for the first version: the rug with its road, toy blocks beside it, and one stand-in toy car.
// The real cars come from the generator (docs/KART_DESIGN_2026-12.md §5.1).
import { MB, rgb } from "./gl.js";
const C = { rug: rgb(0x7fae62), verge: rgb(0x93be72), road: rgb(0x6d7078), edge: rgb(0xf4efe0), dash: rgb(0xf6d65b), red: rgb(0xd9503f), fringe: rgb(0xeadfc3), floor: rgb(0xc99e6c) };
const BLOCKS = [0xe2574c, 0x3f7fd0, 0xf2b632, 0x55a868, 0xf08a3c, 0x8c63b5].map(rgb);
const rnd = (i, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

export function buildWorld(R, T) {
  const P = T.pts, N = T.N, ground = new MB(), deco = new MB();
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const pad = 46, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (x1 - x0) / 2 + pad, hd = (z1 - z0) / 2 + pad;
  // tiled so that fog and distance are right per corner
  const tiles = 14; for (let a = 0; a < tiles; a++) for (let b = 0; b < tiles; b++) ground.flat(cx - hw + (a + 0.5) * hw * 2 / tiles, -0.06, cz - hd + (b + 0.5) * hd * 2 / tiles, hw / tiles, hd / tiles, C.rug);
  const at = (p, d, y) => [p.x + p.rx * d, y, p.z + p.rz * d], UP = [0, 1, 0];
  const strip = (mb, d0, d1, y, col, pick = () => true) => { for (let i = 0; i < N; i++) if (pick(i)) { const p = P[i], q = P[(i + 1) % N]; mb.quad(at(p, d0, y), at(p, d1, y), at(q, d1, y), at(q, d0, y), typeof col === "function" ? col(i) : col, null, UP); } };
  const h = T.def.half, v = h + T.verge;
  strip(ground, -v, v, -0.03, C.verge);
  strip(ground, -h, h, 0, C.road);
  const curb = (i) => (Math.floor(i / 2) % 2 ? C.red : C.edge), bendy = P.map((_, i) => { let m = 0; for (let k = -5; k <= 5; k++) m = Math.max(m, Math.abs(P[(i + k + N) % N].k)); return m > 0.02; });
  for (const s of [-1, 1]) { strip(ground, s * (h - 0.5), s * h, 0.02, C.edge, (i) => !bendy[i]); strip(ground, s * (h - 0.9), s * (h + 0.2), 0.02, curb, (i) => bendy[i]); }
  strip(ground, -0.2, 0.2, 0.02, C.dash, (i) => i % 5 < 2);
  // start line: a chequered band
  for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) { const p = P[b], q = P[b + 1], d = -h + a * h / 4; ground.quad(at(p, d, 0.04), at(p, d + h / 4, 0.04), at(q, d + h / 4, 0.04), at(q, d, 0.04), (a + b) % 2 ? rgb(0x24262b) : rgb(0xffffff), null, UP); }
  // rug fringe and the floor of the room
  const floor = new MB(); for (let a = -6; a < 6; a++) for (let b = -6; b < 6; b++) floor.flat(cx + (a + 0.5) * 90, -1, cz + (b + 0.5) * 90, 45, 45, [0, 1, 2].map((k) => C.floor[k] * ((a + b) & 1 ? 1 : 0.95)));
  for (let x = cx - hw; x < cx + hw; x += 5) for (const s of [-1, 1]) deco.flat(x + 1, -0.5, cz + s * (hd + 3), 0.8, 3, C.fringe);
  // the border the cars slide along: a low row of blocks on the outside of bends, pegs elsewhere
  for (let i = 0; i < N; i += 3) for (const s of [-1, 1]) {
    const p = P[i], [x, , z] = at(p, s * (v + 0.4), 0);
    if (Math.abs(p.k) > 0.018 && Math.sign(p.k) === s) deco.box(x, 0, z, 1.5, 1.7, 1.5, BLOCKS[(i / 3) % 2 ? 0 : 2], 1.4, 1.4);
    else if (i % 9 === 0) deco.cyl(x, 0.8, z, 0.32, 1.6, C.edge, "y", 0.26, 6);
  }
  // toy houses, blocks and trees on the free parts of the rug
  let put = 0; for (let i = 0; i < 900 && put < 150; i++) {
    const x = cx + (rnd(i) * 2 - 1) * (hw - 6), z = cz + (rnd(i, 1) * 2 - 1) * (hd - 6), q = T.locate(x, z);
    if (Math.abs(q.d) < v + 5 && Math.hypot(q.p.x - x, q.p.z - z) < v + 5) continue;
    put++; const k = rnd(i, 2), s = 1 + rnd(i, 3);
    if (k < 0.5) { deco.cyl(x, 1.2 * s, z, 0.5 * s, 2.4 * s, rgb(0xa97445), "y", 0.4 * s, 6); deco.sphere(x, 4 * s, z, 2.2 * s, 2.5 * s, 2.2 * s, rnd(i, 4) < 0.5 ? rgb(0x4f8f4a) : rgb(0x6aa84f), 8, 5); }
    else if (k < 0.8) { deco.box(x, 0, z, 3.4 * s, 4 * s, 3 * s, rgb(0xf3e6cb)); deco.box(x, 4 * s, z, 3.9 * s, 2.6 * s, 3.5 * s, BLOCKS[i % 6], 0.3, 3.5 * s); }
    else { deco.box(x, 0, z, 2.6 * s, 5.2 * s, 2.6 * s, BLOCKS[i % 6]); deco.box(x + 0.5, 5.2 * s, z, 2 * s, 4 * s, 2 * s, BLOCKS[(i + 3) % 6]); }
  }
  // gate over the start line
  const p0 = P[1]; for (const s of [-1, 1]) { const [x, , z] = at(p0, s * (h + 2), 0); deco.cyl(x, 5, z, 0.7, 10, s > 0 ? BLOCKS[0] : BLOCKS[1], "y", 0.7, 8); }
  const bar = new MB(); bar.box(0, 9.2, 0, h + 3, 2.4, 0.8, BLOCKS[2]);
  return { ground: R.upload(ground), deco: R.upload(deco), floor: R.upload(floor), bar: R.upload(bar), gate: p0, box: { x0, x1, z0, z1 } };
}

/** Stand-in: a wooden toy car, 4 long, facing +z. Body is white so a tint colours it. */
export function buildCar(R) {
  const b = new MB(), g = new MB(), w = new MB(), W = [1, 1, 1], glass = rgb(0x29343f);
  b.box(0, 0.42, 0, 0.98, 0.62, 2.02, W, 0.92, 1.95); // body
  b.box(0, 1.04, -0.25, 0.86, 0.62, 1.2, W, 0.68, 0.82, -0.05); // cabin
  g.box(0, 1.1, -0.25, 0.875, 0.42, 1.12, glass, 0.74, 0.88, -0.03); g.box(0, 1.1, -0.25, 0.8, 0.42, 1.235, glass, 0.68, 0.96, -0.03);
  for (const s of [-1, 1]) { g.box(s * 0.66, 0.68, 2, 0.2, 0.2, 0.05, rgb(0xfff3c4)); g.box(s * 0.68, 0.7, -2, 0.2, 0.18, 0.05, rgb(0xd8352c)); }
  g.box(0, 0.4, 0, 1.0, 0.14, 2.06, rgb(0x3a3d44));
  w.cyl(0, 0, 0, 0.44, 0.34, rgb(0x2a2b30), "x", 0.44, 12); w.cyl(0, 0, 0, 0.22, 0.38, rgb(0xd9d6cc), "x", 0.22, 8);
  // a flag on each rear window, as on the real models (carkit.js)
  const po = new MB(), fl = new MB(); po.cyl(0, 0.27, 0, 0.011, 0.54, rgb(0xf4f2ea), "y", 0.009, 6);
  for (let i = 0; i < 8; i++) for (const n of [1, -1]) fl.quad([0, 0.24, -i * 0.055], [0, 0.24, -(i + 1) * 0.055], [0, 0.53, -(i + 1) * 0.055], [0, 0.53, -i * 0.055], W, null, [n, 0, 0]);
  const sh = new MB(); sh.disc(0, 0, 0, 1.35, 2.5, [0.1, 0.12, 0.1], 14);
  const puff = new MB(); puff.sphere(0, 0, 0, 1, 1, 1, W, 6, 4);
  const spark = new MB(); spark.box(0, 0, 0, 0.12, 0.12, 0.5, W);
  return { body: R.upload(b), trim: R.upload(g), pole: R.upload(po), cloth: R.upload(fl), wheel: R.upload(w), shadow: R.upload(sh), puff: R.upload(puff), spark: R.upload(spark) };
}
