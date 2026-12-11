// All the low-poly models, built in code. Models face -z (forward); the camera looks at their backs (+z).
import { MB, rgb } from "./gl.js";

const INK = rgb(0x1b1214);
export const PAL = {
  asphalt: rgb(0x7a6764), asphalt2: rgb(0x6f5d5b), shoulder: rgb(0xd9b98a), white: rgb(0xf6ecd8), yellow: rgb(0xf2b61c),
  olive: rgb(0x7d8a3c), oliveDark: rgb(0x5d6b2c), cyp: rgb(0x2f5b3a), ochre: rgb(0xd6a04a), ochre2: rgb(0xc58a3a), stubble: rgb(0xe0b866),
  plow: rgb(0xa8683a), grass: rgb(0x9aa043), trunk: rgb(0x6b4a34), red: rgb(0xd8452e), cream: rgb(0xfbf0d6), blue: rgb(0x2f6f8f), teal: rgb(0x2a8a86),
  wool: rgb(0xf7f1e3), sheepDark: rgb(0x3b3030), skin1: rgb(0xe8b48a), skin2: rgb(0xb97a52), skin3: rgb(0xf2c9a0), glass: rgb(0x34454f), tire: rgb(0x2a2224),
  orange: rgb(0xf08a24), rock: rgb(0xa49080), roof: rgb(0xc4553a), wall: rgb(0xf0dcb8), hill1: rgb(0xc9926a), hill2: rgb(0xb98466),
};
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const CAR_COLORS = [0xe0533a, 0x2f8f9d, 0xf0b429, 0x6b8f3a, 0x8f5fb0, 0x3f6fd0, 0xf06a9a, 0xf2f0e6];

export function buildMeshes(R) {
  const M = {};
  const up = (mb) => R.upload(mb);
  // ---- car (back view) ----
  M.car = {};
  const carMB = (hex) => {
    const c = rgb(hex), dark = mul(c, 0.78), mb = new MB();
    mb.box(0, 0.35, 0, 0.92, 0.5, 1.9, c, 0.92, 1.9);                       // lower body
    mb.box(0, 0.72, 0.25, 0.9, 0.3, 1.4, c, 0.86, 1.3, 0.1);                 // shoulder
    mb.box(0, 0.98, 0.35, 0.8, 0.66, 1.0, PAL.glass, 0.68, 0.84, -0.12);       // glass cabin
    mb.box(0, 1.62, 0.28, 0.78, 0.12, 1.0, c, 0.74, 0.92, -0.1);             // roof
    mb.box(0, 0.42, 1.87, 0.9, 0.2, 0.1, dark);                                  // rear bumper
    mb.box(-0.62, 0.78, 1.88, 0.2, 0.14, 0.05, rgb(0xe03c32)); mb.box(0.62, 0.78, 1.88, 0.2, 0.14, 0.05, rgb(0xe03c32)); // tail lights
    mb.box(0, 0.62, 1.93, 0.3, 0.14, 0.03, rgb(0xf5e6a0));                      // plate
    for (const sx of [-1, 1]) for (const z of [-1.1, 1.15]) mb.cyl(sx * 0.95, 0.36, z, 0.36, 0.28, PAL.tire, "x", 0.36, 8);
    for (const sx of [-1, 1]) for (const z of [-1.1, 1.15]) mb.cyl(sx * 1.0, 0.36, z, 0.17, 0.3, rgb(0xd8cdb8), "x", 0.17, 6);
    mb.box(0, 1.75, 0.25, 0.3, 0.06, 0.4, rgb(0x2a2224));                       // roof rack bar
    return mb;
  };
  M.carFor = (idx) => (M.car[idx] ??= up(carMB(CAR_COLORS[idx % CAR_COLORS.length])));
  // heads in the rear window (4 seats) + shadow blob
  const headMB = (skin, hair) => { const mb = new MB(); mb.sphere(0, 0, 0, 0.2, 0.22, 0.2, skin, 7, 5); mb.sphere(0, 0.07, -0.03, 0.22, 0.2, 0.22, hair, 7, 4); return mb; };
  M.heads = [[PAL.skin1, rgb(0x3a2a20)], [PAL.skin2, rgb(0x1d1512)], [PAL.skin3, rgb(0xb5742f)], [PAL.skin1, rgb(0xd9d2c4)]].map(([s, h]) => up(headMB(s, h)));
  M.blob = up(new MB().disc(0, 0.03, 0, 1, 1, rgb(0x2a1a1a), 10));
  // ---- person at the roadside ----
  const personMB = (shirt, skin, hair) => {
    const mb = new MB();
    mb.cyl(0, 0.6, 0, 0.32, 1.0, shirt, "y", 0.24, 8);                  // torso
    mb.cyl(-0.1, 0.1, 0, 0.12, 0.7, rgb(0x3a4a6a), "y", 0.11, 6); mb.cyl(0.1, 0.1, 0, 0.12, 0.7, rgb(0x3a4a6a), "y", 0.11, 6);
    mb.sphere(0, 1.38, 0, 0.26, 0.28, 0.26, skin, 8, 5);
    mb.sphere(0, 1.46, 0.02, 0.28, 0.22, 0.28, hair, 8, 4);
    mb.cyl(-0.36, 0.78, 0, 0.09, 0.55, shirt, "y", 0.09, 5);            // resting arm
    return mb;
  };
  const shirts = [0xe0533a, 0x2f8f9d, 0xf0b429, 0x8f5fb0, 0x6b8f3a, 0x3f6fd0];
  M.people = shirts.map((s, i) => up(personMB(rgb(s), [PAL.skin1, PAL.skin2, PAL.skin3][i % 3], [rgb(0x3a2a20), rgb(0x1d1512), rgb(0xb5742f), rgb(0xd9d2c4)][i % 4])));
  M.arm = shirts.map((s) => up(new MB().cyl(0, 0.3, 0, 0.09, 0.62, rgb(s), "y", 0.09, 5).sphere(0, 0.62, 0, 0.12, 0.12, 0.12, PAL.skin1, 6, 4)));
  M.stopSign = up(new MB().cyl(0, 1.3, 0, 0.05, 2.6, rgb(0x555555), "y", 0.05, 5).cyl(0, 2.7, 0, 0.42, 0.07, PAL.blue, "z", 0.42, 10).cyl(0, 2.7, 0.05, 0.28, 0.04, PAL.cream, "z", 0.28, 10).box(0, 2.6, 0.08, 0.06, 0.2, 0.02, PAL.blue));
  M.ring = up(new MB().ring(0, 0.04, 0, 1.0, 1.35, PAL.yellow, 18));
  M.arrow = up(new MB().cyl(0, 0.4, 0, 0.5, 0.8, PAL.yellow, "y", 0.0, 4).cyl(0, 1.05, 0, 0.17, 0.6, PAL.yellow, "y", 0.17, 4));
  // ---- obstacles ----
  M.tractor = up((() => {
    const mb = new MB(), g = rgb(0x4d9a4a), gd = rgb(0x356f36);
    mb.box(0, 0.7, -0.5, 0.55, 0.9, 1.3, g, 0.5, 1.2);                    // hood+body
    mb.box(0, 1.6, 0.9, 0.7, 1.1, 0.7, PAL.glass, 0.62, 0.62);              // cab glass
    mb.box(0, 2.7, 0.9, 0.75, 0.12, 0.8, g);
    mb.cyl(0.5, 2.0, -1.0, 0.07, 1.0, rgb(0x444444), "y", 0.07, 5);          // exhaust
    for (const sx of [-1, 1]) { mb.cyl(sx * 1.05, 0.95, 1.1, 0.95, 0.4, PAL.tire, "x", 0.95, 10); mb.cyl(sx * 1.08, 0.95, 1.1, 0.42, 0.42, rgb(0xe3c04a), "x", 0.42, 8); mb.cyl(sx * 0.82, 0.5, -1.4, 0.5, 0.36, PAL.tire, "x", 0.5, 8); mb.cyl(sx * 0.86, 0.5, -1.4, 0.25, 0.38, rgb(0xe3c04a), "x", 0.25, 6); }
    mb.box(0, 0.5, 2.2, 0.85, 0.5, 0.9, rgb(0xb0522f), 0.85, 0.9);        // trailer hitch box (hay trailer)
    mb.cyl(0, 1.5, 2.2, 0.5, 0.5, rgb(0xe3c04a), "x", 0.5, 8);                // a hay roll on it
    mb.box(0, 0.8, 1.75, 0.07, 0.1, 0.35, rgb(0x444444));
    return mb;
  })());
  M.pothole = up(new MB().disc(0, 0.035, 0, 1.0, 0.8, rgb(0x2a1e1e), 9).ring(0, 0.04, 0, 0.92, 1.14, rgb(0x504040), 9));
  M.cone = up((() => { const mb = new MB(); mb.box(0, 0, 0, 0.3, 0.05, 0.3, rgb(0xe9b01c)); mb.cyl(0, 0.4, 0, 0.26, 0.7, PAL.orange, "y", 0.07, 8); mb.cyl(0, 0.45, 0, 0.19, 0.12, PAL.cream, "y", 0.19, 8); return mb; })());
  M.barrier = up((() => {
    const mb = new MB();
    for (const sx of [-0.8, 0.8]) mb.box(sx, 0, 0, 0.07, 0.8, 0.3, rgb(0x555555));
    for (let i = 0; i < 6; i++) mb.box(-0.9 + i * 0.3 + 0.15, 0.55, 0, 0.15, 0.3, 0.06, i % 2 ? PAL.cream : PAL.red);
    mb.box(0, 0.85, 0, 0.95, 0.1, 0.06, PAL.yellow);
    return mb;
  })());
  M.sheep = up((() => {
    const mb = new MB();
    mb.sphere(0, 0.62, 0, 0.5, 0.42, 0.55, PAL.wool, 8, 5); mb.sphere(0.12, 0.8, -0.1, 0.34, 0.3, 0.34, PAL.wool, 6, 4);
    mb.sphere(0, 0.78, -0.62, 0.2, 0.22, 0.2, PAL.sheepDark, 6, 4);
    for (const [x, z] of [[-0.25, -0.3], [0.25, -0.3], [-0.25, 0.3], [0.25, 0.3]]) mb.cyl(x, 0.17, z, 0.06, 0.34, PAL.sheepDark, "y", 0.06, 4);
    return mb;
  })());
  M.can = up((() => { const mb = new MB(), r = rgb(0xd8352a); mb.box(0, 0.1, 0, 0.32, 0.8, 0.2, r); mb.box(0.12, 0.9, 0, 0.1, 0.18, 0.1, r); mb.box(0, 0.45, 0.21, 0.2, 0.14, 0.01, PAL.cream); mb.box(0, 0.55, 0.21, 0.04, 0.2, 0.01, rgb(0x222222)); return mb; })());
  M.glow = up(new MB().disc(0, 0.05, 0, 0.8, 0.8, PAL.yellow, 10));
  // ---- scenery ----
  M.cypress = up((() => { const mb = new MB(); mb.cyl(0, 0.3, 0, 0.1, 0.6, PAL.trunk, "y", 0.1, 5); mb.sphere(0, 2.4, 0, 0.55, 2.2, 0.55, PAL.cyp, 7, 6); return mb; })());
  M.olive = up((() => { const mb = new MB(); mb.cyl(0, 0.7, 0, 0.2, 1.4, PAL.trunk, "y", 0.14, 6); mb.sphere(0, 2.0, 0, 1.4, 0.9, 1.3, rgb(0x8a9a58), 7, 4); mb.sphere(0.7, 1.7, 0.3, 0.9, 0.6, 0.8, rgb(0x6f8545), 6, 4); mb.sphere(-0.7, 2.2, -0.2, 0.8, 0.55, 0.7, rgb(0x9aaa68), 6, 4); return mb; })());
  M.bush = up(new MB().sphere(0, 0.45, 0, 0.8, 0.5, 0.7, PAL.oliveDark, 6, 4).sphere(0.5, 0.35, 0.2, 0.5, 0.35, 0.45, PAL.olive, 6, 3));
  M.bale = up(new MB().cyl(0, 0.6, 0, 0.6, 1.0, rgb(0xe8c25a), "z", 0.6, 9).cyl(0, 0.6, 0, 0.3, 1.02, rgb(0xcfa23c), "z", 0.3, 7));
  M.house = up((() => { const mb = new MB(); mb.box(0, 0, 0, 2.2, 2.4, 1.8, PAL.wall); mb.box(0, 2.4, 0, 2.5, 1.1, 2.1, PAL.roof, 0.3, 2.1, 0); mb.box(-0.6, 0.2, 1.81, 0.4, 1.0, 0.03, rgb(0x6b4a34)); mb.box(0.9, 1.0, 1.81, 0.4, 0.6, 0.03, PAL.glass); return mb; })());
  M.pole = up((() => { const mb = new MB(); mb.cyl(0, 3, 0, 0.13, 6, PAL.trunk, "y", 0.11, 5); mb.box(0, 5.4, 0, 1.2, 0.14, 0.12, PAL.trunk); for (const x of [-1, 0, 1]) mb.cyl(x * 1.0, 5.65, 0, 0.1, 0.2, rgb(0xd9d2c4), "y", 0.1, 5); return mb; })());
  M.tower = up((() => { const mb = new MB(); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mb.cyl(x, 4, z, 0.14, 8, rgb(0x9a9084), "y", 0.14, 5); mb.cyl(0, 9.5, 0, 2.2, 3, rgb(0xd8d2c4), "y", 2.2, 10); mb.cyl(0, 11.6, 0, 2.2, 0.2, PAL.blue, "y", 2.2, 10); mb.cyl(0, 12.4, 0, 0, 0.0001, PAL.blue, "y", 0, 3).cyl(0, 12.6, 0, 2.3, 1.0, PAL.blue, "y", 0.2, 10); return mb; })());
  M.fence = up((() => { const mb = new MB(); mb.box(0, 0, 0, 0.07, 1.0, 0.07, PAL.trunk); mb.box(2, 0, 0, 0.07, 1.0, 0.07, PAL.trunk); mb.box(1, 0.55, 0, 1.05, 0.08, 0.04, rgb(0xb89a70)); mb.box(1, 0.85, 0, 1.05, 0.08, 0.04, rgb(0xb89a70)); return mb; })());
  M.rockS = up(new MB().sphere(0, 0.3, 0, 0.7, 0.4, 0.6, PAL.rock, 6, 3));
  M.sunflower = up((() => { const mb = new MB(); mb.cyl(0, 0.6, 0, 0.04, 1.2, PAL.oliveDark, "y", 0.04, 4); mb.cyl(0, 1.3, 0.06, 0.34, 0.08, PAL.yellow, "z", 0.34, 8); mb.cyl(0, 1.3, 0.1, 0.17, 0.08, rgb(0x5a3a22), "z", 0.17, 7); return mb; })());
  M.puff = up(new MB().sphere(0, 0, 0, 1, 0.8, 1, rgb(0xe8cfa6), 6, 3));
  M.gate = (() => {
    const mb = new MB();
    for (const sx of [-1, 1]) mb.box(sx * 4.6, 0, 0, 0.35, 4.6, 0.35, rgb(0xd7c8a8));
    mb.box(0, 4.4, 0, 5.1, 1.1, 0.3, rgb(0xfbf0d6));
    for (let i = 0; i < 12; i++) mb.box(-4.6 + i * 0.84, 5.5, 0, 0.42, 0.14, 0.31, i % 2 ? PAL.red : PAL.cream);
    return up(mb);
  })();
  M.signQuad = R.quadMesh(4.8, 0.52);
  M.checker = up((() => { const mb = new MB(); for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) mb.flat(-4.5 + i * 0.75 + 0.375, 0.05, -0.4 + j * 0.8 + 0.4, 0.375, 0.4, (i + j) % 2 ? INK : PAL.cream); return mb; })());
  // far hills: two jagged layers
  const hills = (seed, col, hmin, hmax, step) => {
    const mb = new MB(); let h0 = 0;
    for (let x = -260; x < 260; x += step) {
      const h = hmin + (Math.abs(Math.sin(x * 0.037 + seed) * Math.cos(x * 0.011 + seed * 2)) * (hmax - hmin));
      const x1 = x + step, h1 = hmin + (Math.abs(Math.sin(x1 * 0.037 + seed) * Math.cos(x1 * 0.011 + seed * 2)) * (hmax - hmin));
      mb.quad([x, 0, 0], [x1, 0, 0], [x1, h1, 0], [x, h, 0], col, null, [0, 0.35, 1]);
    }
    return up(mb);
  };
  M.hills1 = hills(1.3, PAL.hill1, 5, 34, 14); M.hills2 = hills(4.1, PAL.hill2, 3, 20, 10);
  return M;
}

/** road/ground tile 12 m long, 4 variants; vertices carry the patchwork field colours */
export function buildTiles(R) {
  const tiles = [], LEN = 12, W = 3.25;
  const fieldCols = [PAL.ochre, PAL.stubble, PAL.plow, PAL.olive, PAL.ochre2, rgb(0xb5a040), PAL.grass];
  for (let v = 0; v < 5; v++) {
    const mb = new MB(); let seed = v * 77 + 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const side of [-1, 1]) {
      let x = W + 1.3;
      const strips = [[W, W + 1.3, PAL.shoulder]];
      while (x < 70) { const w = 5 + rnd() * 12; strips.push([x, x + w, fieldCols[Math.floor(rnd() * fieldCols.length)]]); x += w; }
      for (const [a, b, col] of strips) {
        const z0 = -LEN / 2, split = rnd() > 0.6 ? z0 + 3 + rnd() * 6 : z0 + LEN;
        mb.quad([side * a, 0, z0], [side * b, 0, z0], [side * b, 0, split], [side * a, 0, split], col, null, [0, 1, 0]);
        if (split < z0 + LEN) { const c2 = fieldCols[Math.floor(rnd() * fieldCols.length)]; mb.quad([side * a, 0, split], [side * b, 0, split], [side * b, 0, z0 + LEN], [side * a, 0, z0 + LEN], c2, null, [0, 1, 0]); }
        if (a > W + 1) for (let k = 1; k < 4; k++) { const fx = a + (b - a) * (k / 4), zz = z0; mb.quad([side * (fx - 0.06), 0.01, zz], [side * (fx + 0.06), 0.01, zz], [side * (fx + 0.06), 0.01, zz + LEN], [side * (fx - 0.06), 0.01, zz + LEN], [col[0] * 0.8, col[1] * 0.78, col[2] * 0.7], null, [0, 1, 0]); }
      }
    }
    mb.quad([-W, 0.02, -LEN / 2], [W, 0.02, -LEN / 2], [W, 0.02, LEN / 2], [-W, 0.02, LEN / 2], PAL.asphalt, null, [0, 1, 0]);
    // ink edge lines + cream edge stripe
    for (const s of [-1, 1]) {
      mb.quad([s * (W - 0.02), 0.03, -LEN / 2], [s * (W + 0.18), 0.03, -LEN / 2], [s * (W + 0.18), 0.03, LEN / 2], [s * (W - 0.02), 0.03, LEN / 2], INK, null, [0, 1, 0]);
      mb.quad([s * (W - 0.55), 0.03, -LEN / 2], [s * (W - 0.38), 0.03, -LEN / 2], [s * (W - 0.38), 0.03, LEN / 2], [s * (W - 0.55), 0.03, LEN / 2], PAL.white, null, [0, 1, 0]);
    }
    for (const dx of [-1.15, 1.15]) for (let k = 0; k < 2; k++) { const z = -LEN / 2 + 0.6 + k * 6; mb.quad([dx - 0.09, 0.035, z], [dx + 0.09, 0.035, z], [dx + 0.09, 0.035, z + 3.2], [dx - 0.09, 0.035, z + 3.2], PAL.white, null, [0, 1, 0]); }
    // some asphalt patches for texture
    for (let k = 0; k < 3; k++) { const px = (rnd() - 0.5) * 6, pz = (rnd() - 0.5) * 10; mb.disc(px, 0.028, pz, 0.5 + rnd() * 0.8, 0.4 + rnd() * 0.6, PAL.asphalt2, 7); }
    // tree-shadow patches in the verge (dark side → halftone dots)
    for (let k = 0; k < 2; k++) { const side = rnd() > 0.5 ? 1 : -1, px = side * (W + 3 + rnd() * 6), pz = (rnd() - 0.5) * 10; mb.disc(px, 0.02, pz, 1.4 + rnd(), 1.6, rgb(0x806040), 8, -1); }
    tiles.push(R.upload(mb));
  }
  return { tiles, LEN };
}
