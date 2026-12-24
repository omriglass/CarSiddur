// Walls of stone, as relief: a picture that repeats, whose red and green say how steep the stone is there and in which direction, and whose blue says how light it is. The shader (built) lays it over
// every wall that is marked as stone in the sheet of walls, in the true size of the stones, so that light falls on each of them; it costs one more look into a picture, and only where there is such a wall.
const S = 512; // points
export const STONE_TILE = 4.3; // metres that the picture is wide and high
const rng = (a) => () => {
  a = (a * 1664525 + 1013904223) >>> 0;
  return a / 4294967296;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Noise that repeats: n × n points over the whole picture, soft between them. */
function noise(n, r) {
  const v = Float32Array.from({ length: n * n }, () => r());
  const k = n / S;
  return (x, y) => {
    const [u, w] = [(((x * k) % n) + n) % n, (((y * k) % n) + n) % n];
    const [i, j] = [Math.floor(u), Math.floor(w)];
    const [a, b] = [u - i, w - j].map((t) => t * t * (3 - 2 * t));
    const at = (p, q) => v[(q % n) * n + (p % n)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
/** Stones in courses, no two alike: hewn with a point, so that each bulges out of its joints and has faces and edges of its own. */
let kept = null; // always the same one
export const stonePicture = () => (kept ||= carve());
function carve() {
  const r = rng(29);
  const H = new Float32Array(S * S);
  const tone = new Float32Array(S * S);
  const [soft, mid, fine, bend] = [noise(23, r), noise(58, r), noise(151, r), noise(37, r)];
  // the courses: 13 of them, between 25 and 40 cm high
  const rows = Array.from({ length: 13 }, () => 0.78 + r() * 0.5);
  const sum = rows.reduce((a, v) => a + v, 0);
  let y0 = 0;
  for (const q of rows) {
    const y1 = y0 + (q / sum) * S;
    const high = y1 - y0;
    // the stones of a course: from almost square to twice and a half as long as high
    const cuts = [];
    for (let x = r() * 50; x < S + 0.1; x += high * (0.95 + r() * 1.45)) cuts.push(x);
    if (S + cuts[0] - cuts.at(-1) < high * 0.7) cuts.pop();
    cuts.push(cuts[0] + S);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [x0, x1] = [cuts[k], cuts[k + 1]];
      const light = 0.74 + r() * 0.5;
      const out = 0.75 + r() * 0.5;
      const lean = [(r() - 0.5) * 0.7, (r() - 0.5) * 0.7]; // no face is quite parallel to the wall
      const crest = [0.3 + r() * 0.4, 0.3 + r() * 0.4];
      for (let y = Math.floor(y0); y < Math.ceil(y1); y++)
        for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
          const wob = (bend(x, y) - 0.5) * 3.4;
          const d = Math.min(x - x0, x1 - x, y - y0, y1 - y) - 1.9 + wob;
          const o = (((y % S) + S) % S) * S + (((x % S) + S) % S);
          if (d <= 0) {
            H[o] = 0;
            tone[o] = 1.02 - 0.12 * fine(x, y); // mortar
            continue;
          }
          const [u, v] = [(x - x0) / (x1 - x0), (y - y0) / high];
          const edge = Math.min(1, d / 6.5);
          const belly = 1 - 1.5 * ((u - crest[0]) ** 2 + (v - crest[1]) ** 2);
          const chips = Math.abs(mid(x, y) * 0.6 + mid(x * 1 + 137, y + 71) * 0.4 - 0.5) * 2;
          const h = Math.sqrt(edge) * (0.5 + 0.5 * belly * out + lean[0] * (u - 0.5) + lean[1] * (v - 0.5) + (soft(x, y) - 0.5) * 0.75 - chips * 0.3) + (fine(x, y) - 0.5) * 0.11 * edge; // prettier-ignore
          H[o] = Math.max(0.03, h);
          tone[o] =
            light * (0.7 + 0.3 * Math.sqrt(edge)) * (0.86 + 0.24 * soft(x + 200, y + 90)) * (0.9 + 0.2 * fine(x, y));
        }
    }
    y0 = y1;
  }
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const im = g.createImageData(S, S);
  const at = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      const [dx, dy] = [at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)];
      const hollow = clamp((at(x + 4, y) + at(x - 4, y) + at(x, y + 4) + at(x, y - 4)) / 4 - at(x, y), 0, 0.5); // less sky in the joints
      im.data[o] = 127.5 + clamp(dx * 1.5, -1, 1) * 127.5;
      im.data[o + 1] = 127.5 + clamp(dy * 1.5, -1, 1) * 127.5; // rows go down, and the picture is laid on with its top up
      im.data[o + 2] = clamp(tone[y * S + x] * (1 - hollow * 0.75) * 128, 0, 255);
      im.data[o + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  return c;
}
