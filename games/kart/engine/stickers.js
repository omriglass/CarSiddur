// Stickers on the back window: up to three, laid on the glass itself, so that they follow its curve. The pictures come from one sheet (stickersheet.js), loaded when it is first wanted.
import { SHEET, SIZE } from "./stickersheet.js";

const picture = { img: null, ready: false };
export const SHEET_URL = new URL("../img/stickers.webp", import.meta.url).href;
function load() {
  if (picture.img) return picture.ready;
  picture.img = new Image();
  picture.img.onload = () => (picture.ready = true);
  picture.img.src = SHEET_URL;
  return false;
}
export { SHEET, SIZE };
/** A sticker alone, as a canvas; null until the sheet is there. */
export function single(id) {
  if (!load()) return null;
  const [x, y, w, h] = SHEET[id];
  const c = document.createElement("canvas");
  [c.width, c.height] = [w, h];
  c.getContext("2d").drawImage(picture.img, x, y, w, h, 0, 0, w, h);
  return c;
}

const [NX, NY] = [56, 28];
/**
 * The back window of a body. v = its vertices, bits = what every triangle touches (bit 0 = glass), matter = the picture that says where glass is, size = its width, hinge = where the tailgate
 * turns (or null). Returns null for a body without one.
 */
export function buildBack(R, MB, v, bits, matter, size, hinge) {
  const T3 = [];
  const [xs, ys] = [[], []];
  const glass = [];
  for (let i = 0; i < v.length; i += 3) {
    if (!(bits[i / 3] & 1)) continue;
    const t = [v[i], v[i + 1], v[i + 2]];
    const [a, b] = [t[0].u[0], t[0].u[1]];
    if (b < 0.386 || (b < 0.588 && a < 0.5)) continue; // the side, and the windscreen
    if (t[0].p[2] > 0) continue;
    T3.push(t);
    for (let p = 0; p <= 5; p++)
      for (let q = 0; p + q <= 5; q++) {
        const w = [p / 5, q / 5, (5 - p - q) / 5];
        const at = (f) => t.reduce((s, o, k) => s + f(o) * w[k], 0);
        const [x, y] = [(at((o) => o.u[0]) * size) | 0, (at((o) => o.u[1]) * size) | 0];
        if (matter[(y * size + x) * 4] < 100) continue;
        glass.push([at((o) => o.p[0]), at((o) => o.p[1]), at((o) => o.p[2])]);
        xs.push(glass.at(-1)[0]);
        ys.push(glass.at(-1)[1]);
      }
  }
  if (!glass.length) return null;
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [W, H] = [x1 - x0, y1 - y0];
  // A window that leans looks flatter than it is, so a round sticker would look like an egg. R.eye = from how high above it one looks at it here, in radians: pictures are drawn longer by
  // just as much as that view shortens them.
  const zAt = (y) => near0(glass, y);
  const lean = Math.abs(zAt(y0 + H * 0.85) - zAt(y0 + H * 0.15)) / (H * 0.7);
  const slant = Math.hypot(1, lean);
  const longer = () => Math.cos(R.eye || 0) + lean * Math.sin(R.eye || 0);
  const grid = new Uint8Array(NX * NY);
  const cell = (x, y) => [Math.floor(((x1 - x) / W) * NX), Math.floor(((y1 - y) / H) * NY)];
  for (const [x, y] of glass) {
    const [i, j] = cell(x, y);
    grid[Math.min(NY - 1, j) * NX + Math.min(NX - 1, i)] = 1;
  }
  // a triangle may be larger than a cell: whatever has glass on both sides of it is glass
  for (let j = 0; j < NY; j++) {
    const row = [...grid.subarray(j * NX, (j + 1) * NX)];
    const [a, b] = [row.indexOf(1), row.lastIndexOf(1)];
    if (a >= 0) grid.fill(1, j * NX + a, j * NX + b + 1);
  }
  const mesh = (off) => {
    const mb = new MB();
    mb.v = T3.flat().map((o) => ({ p: o.p.map((c, k) => c + o.n[k] * 0.007 - off[k]), n: o.n, c: [1, 1, 1], u: [(x1 - o.p[0]) / W, (y1 - o.p[1]) / H] })); // prettier-ignore
    return R.upload(mb);
  };
  /** Does the rectangle (parts of the window, from its top left as one sees it from behind) lie on glass? */
  const free = (x, y, w, h) => {
    for (let j = Math.floor(y * NY); j <= Math.min(NY - 1, Math.floor((y + h) * NY)); j++)
      for (const q of [x, x + w / 2, x + w]) if (!grid[j * NX + Math.max(0, Math.min(NX - 1, Math.floor(q * NX)))]) return false; // prettier-ignore
    return true;
  };
  /** The largest place round the middle cx, between top and bottom, for a picture w : h = shape. low = as far down as it goes. */
  const fit = (shape, cx, most, top, bottom) => {
    const k = (shape * H * longer()) / W; // width as a part of the window for a height of the whole window
    for (let h = bottom - top; h > 0.05; h -= 0.02) {
      const w = h * k;
      if (w > most) continue;
      for (let y = bottom - h; y >= top - 1e-6; y -= 0.03) if (free(cx - w / 2, y, w, h)) return [cx - w / 2, y, w, h];
    }
    return [cx - 0.1, (top + bottom) / 2 - 0.05, 0.2, (0.2 / k) * 1];
  };
  const shapeOf = (id) => SHEET[id][2] / SHEET[id][3];
  /** Where up to three stickers go: one in the middle, two side by side, or two below and one above. */
  const places = (ids) => {
    const s = ids.map(shapeOf);
    if (ids.length === 1) return [fit(s[0], 0.5, 0.56, 0.14, 0.9)];
    if (ids.length === 2) return [fit(s[0], 0.29, 0.36, 0.16, 0.92), fit(s[1], 0.71, 0.36, 0.16, 0.92)];
    // the tallest one gets the middle
    const m = s.indexOf(Math.min(...s));
    if (s[m] < 1.4) {
      const out = [];
      const side = [0.215, 0.785];
      ids.forEach((_, i) => (out[i] = i === m ? fit(s[i], 0.5, 0.26, 0.14, 0.9) : fit(s[i], side.shift(), 0.28, 0.3, 0.92))); // prettier-ignore
      return out;
    }
    return [fit(s[0], 0.285, 0.38, 0.54, 0.93), fit(s[1], 0.715, 0.38, 0.54, 0.93), fit(s[2], 0.5, 0.42, 0.1, 0.5)];
  };
  const made = new Map();
  const deep = Math.round((768 * H * 1.4) / W);
  return {
    whole: mesh([0, 0, 0]),
    lid: hinge && mesh(hinge),
    /** The picture of the whole window with these stickers on it; null until the sheet has come. */
    texture(ids) {
      if (!load()) return null;
      const key = `${ids} ${Math.round((R.eye || 0) * 100)}`;
      if (!made.has(key)) {
        if (made.size > 5) {
          const [old, tex] = made.entries().next().value;
          R.gl.deleteTexture(tex);
          made.delete(old);
        }
        const c = document.createElement("canvas");
        [c.width, c.height] = [768, deep];
        const g = c.getContext("2d");
        g.imageSmoothingQuality = "high";
        places(ids).forEach(([x, y, w, h], i) => g.drawImage(picture.img, ...SHEET[ids[i]], x * 768, y * deep, w * 768, h * deep)); // prettier-ignore
        made.set(key, R.texture(c, true));
      }
      return made.get(key);
    },
    /** Where sticker i of these lies, in metres of the car: its middle, half its width and height, and how far the glass leans. */
    spot(ids, i) {
      const [x, y, w, h] = places(ids)[i];
      const [px, py] = [x1 - (x + w / 2) * W, y1 - (y + h / 2) * H];
      const near = (yy) => glass.reduce((a, b) => (Math.hypot(b[0] - px, b[1] - yy) < Math.hypot(a[0] - px, a[1] - yy) ? b : a)); // prettier-ignore
      const [up, down] = [near(py + h * H * 0.4), near(py - h * H * 0.4)];
      return { x: px, y: py, z: near(py)[2], w: (w * W) / 2, h: (h * H * slant) / 2, flat: ((w * W) / 2 / shapeOf(ids[i])), lean: Math.atan2(up[2] - down[2], Math.max(0.02, up[1] - down[1])) }; // prettier-ignore
    },
    middle: [0, (y0 + y1) / 2, near0(glass, (y0 + y1) / 2)],
  };
}
const near0 = (glass, y) =>
  glass.reduce((a, b) => (Math.hypot(b[0], b[1] - y) < Math.hypot(a[0], a[1] - y) ? b : a))[2];
