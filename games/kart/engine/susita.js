// What stands on the roof of ההגשמה (cars/susita.js): a rack of thin tubes with the luggage of ten people, the horn that somebody kept for forty years, and a hen, who was there on the first day: she stands on the upper suitcase, where one sees her while driving.
import { MB, rgb } from "./mesh.js";
import { tube } from "./shapes.js";

const TUBE = rgb(0xd9dde0);
const [LEATHER, STRAP, CLOTH, WOOD, BRASS] = [0x8a4f2a, 0x3b2416, 0x2f6fb0, 0xb98a4e, 0xe0b040].map(rgb);

export function buildLoad(R, spec, zOf, F) {
  const mb = new MB();
  const roof = (x) => F.top(x);
  const [x0, x1] = [168, 300];
  const w = 0.5;
  const y = Math.max(roof(x0), roof(x1), roof(235)) + 0.075;
  const rail = (a, b, r = 0.011) => tube(mb, a, b, r, TUBE, 6);
  for (const e of [-1, 1]) {
    for (const h of [0, 0.09]) rail([e * w, y + h, zOf(x0)], [e * w, y + h, zOf(x1)]);
    for (const x of [x0, 212, 256, x1]) {
      rail([e * w, y + 0.09, zOf(x)], [e * w, y, zOf(x)]);
      rail([e * w, y, zOf(x)], [e * (w + 0.03), roof(x) - F.crown(x) * 0.9, zOf(x)]);
    }
  }
  for (let x = x0; x <= x1; x += 22) rail([-w, y, zOf(x)], [w, y, zOf(x)], 0.008);
  for (const x of [x0, x1]) rail([-w, y + 0.09, zOf(x)], [w, y + 0.09, zOf(x)]);
  // two suitcases, one on the other
  const chest = (x, z, base, a, b, h, col, turn = 0) => {
    const at = (u, v, q) => [x + u * Math.cos(turn) + q * Math.sin(turn), base + v, z - u * Math.sin(turn) + q * Math.cos(turn)]; // prettier-ignore
    const c = at(0, h / 2, 0);
    const box = (p, q, lo, hi, tone) => {
      const P = [[-p, -q], [p, -q], [p, q], [-p, q]]; // prettier-ignore
      mb.quad(...P.map(([u, t]) => at(u, hi, t)), tone, c);
      P.forEach((s, i) => { const n = P[(i + 1) % 4]; mb.quad(at(s[0], lo, s[1]), at(n[0], lo, n[1]), at(n[0], hi, n[1]), at(s[0], hi, s[1]), tone, c); }); // prettier-ignore
    };
    box(a, b, 0, h, col);
    for (const u of [-a * 0.55, a * 0.55]) {
      const P = [at(u - 0.02, 0, b + 0.004), at(u + 0.02, 0, b + 0.004), at(u + 0.02, h + 0.004, b + 0.004), at(u - 0.02, h + 0.004, b + 0.004)]; // prettier-ignore
      mb.quad(...P, STRAP, c);
      mb.quad(P[3], P[2], at(u + 0.02, h + 0.004, -b), at(u - 0.02, h + 0.004, -b), STRAP, c);
    }
  };
  chest(-0.2, zOf(276), y + 0.012, 0.25, 0.2, 0.17, LEATHER, 0.1);
  chest(-0.17, zOf(278), y + 0.184, 0.2, 0.16, 0.12, CLOTH, -0.16);
  // a crate of oranges beside them
  chest(0.28, zOf(280), y + 0.012, 0.17, 0.17, 0.12, WOOD, 0);
  for (let i = 0; i < 9; i++) mb.sphere(0.17 + (i % 3) * 0.11, y + 0.15, zOf(280) - 0.11 + Math.floor(i / 3) * 0.11, 0.055, 0.055, 0.055, rgb(0xf08a1c), 7, 5); // prettier-ignore
  // a rolled mattress across the front, tied
  mb.cyl(0, y + 0.09, zOf(182), 0.085, 0.82, rgb(0xe9dcc0), "x", 0.085, 14);
  for (const u of [-0.24, 0.24]) mb.cyl(u, y + 0.09, zOf(182), 0.089, 0.03, STRAP, "x", 0.089, 14);
  // the horn: a brass trumpet with a rubber ball, on the left wing before the windscreen
  const [hx, hy, hz] = [spec.halfW * 0.8, roof(92) + 0.045, zOf(88)];
  tube(mb, [hx, hy, hz - 0.12], [hx, hy, hz + 0.08], 0.012, BRASS, 8, 0.018);
  tube(mb, [hx, hy, hz + 0.08], [hx, hy, hz + 0.2], 0.018, BRASS, 10, 0.06);
  mb.sphere(hx, hy, hz - 0.15, 0.038, 0.038, 0.045, rgb(0x1a1b1e), 9, 6);
  tube(mb, [hx, hy - 0.08, hz], [hx, hy, hz], 0.01, TUBE, 6);
  return { mesh: R.upload(mb), perch: [-0.17, y + 0.308, zOf(277)] };
}

/** The hen; her feet are the origin, she looks along +z. The wings are apart, so that they can beat. */
export function buildHen(R) {
  const mb = new MB();
  const [WHITE, COMB, BEAK, EYE] = [0xf6f1e4, 0xd0242a, 0xf0a820, 0x121214].map(rgb);
  for (const e of [-1, 1]) {
    tube(mb, [e * 0.04, 0, 0.01], [e * 0.045, 0.09, 0], 0.008, BEAK, 5);
    tube(mb, [e * 0.04, 0.004, -0.02], [e * 0.05, 0.004, 0.05], 0.006, BEAK, 5);
  }
  mb.sphere(0, 0.17, 0, 0.1, 0.1, 0.145, WHITE, 12, 8);
  mb.sphere(0, 0.22, 0.09, 0.062, 0.09, 0.062, WHITE, 10, 7);
  mb.sphere(0, 0.315, 0.12, 0.048, 0.05, 0.052, WHITE, 10, 7);
  for (let i = 0; i < 5; i++) mb.sphere((i - 2) * 0.022, 0.25 + (i % 2) * 0.03, -0.15, 0.018, 0.075, 0.035, i % 2 ? WHITE : rgb(0xd8cfba), 7, 5); // prettier-ignore
  for (let i = 0; i < 4; i++) mb.sphere(0, 0.37 - Math.abs(i - 1.3) * 0.009, 0.155 - i * 0.026, 0.011, 0.022, 0.016, COMB, 6, 5); // prettier-ignore
  mb.sphere(0, 0.272, 0.163, 0.014, 0.024, 0.012, COMB, 6, 5);
  tube(mb, [0, 0.312, 0.16], [0, 0.305, 0.205], 0.018, BEAK, 6, 0.002);
  for (const e of [-1, 1]) mb.sphere(e * 0.041, 0.326, 0.145, 0.009, 0.01, 0.009, EYE, 6, 5);
  const wing = [-1, 1].map((e) => {
    const m = new MB();
    m.sphere(e * 0.098, 0.18, -0.015, 0.022, 0.066, 0.105, rgb(0xe6dcc6), 9, 6);
    return R.upload(m);
  });
  return { body: R.upload(mb), wing };
}
