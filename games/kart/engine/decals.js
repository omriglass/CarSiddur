// Decals: what is painted on the bare lacquer before windows, lamps and gaps are painted over it. Most of them are a pattern in space: every point of the car asks for its colour by
// where it is in metres, so that nothing breaks where the side meets the bonnet or the bumper. A few are drawn on the side alone.
// at = { a: metres behind the nose, y: height, x: from the middle, H: height of the car there, W: half its width there, L: its length, view }

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.max(0, Math.min(1, v));
const step = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (i, j, k) => {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Soft noise, 0 … 1. */
function noise(x, y, z) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const q = (b, c) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(q(0, 0), q(1, 0), v), mix(q(0, 1), q(1, 1), v), w);
}
const rough = (x, y, z) => (noise(x, y, z) * 4 + noise(x * 2.1, y * 2.1, z * 2.1) * 2 + noise(x * 4.3, y * 4.3, z * 4.3)) / 7; // prettier-ignore
const FINE = 0.007; // how soft an edge is, in metres
const over = (d) => step(-FINE, FINE, d);
const shade = (c, k) => c.map((v) => Math.min(255, v * k));
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
/** Metres round the car from the ground up over the edge of the bonnet or roof to its middle. */
const girth = (p) => (p.view === "top" ? p.H + p.W - p.x : p.y);

/** Each: (p, c) → [colour, how much of it], c = the colour the owner chose. */
const FIELD = {
  stripes(p, c) {
    const d = Math.max(over(0.115 - Math.abs(p.x - 0.19)), over(0.012 - Math.abs(p.x - 0.345)));
    return [c, p.view === "side" ? 0 : d];
  },
  checks(p, c) {
    if (p.view === "front") return null;
    const S = 0.13;
    const [u, v] = p.view === "rear" ? [p.x, p.y] : [p.a, p.view === "top" ? p.x : p.y];
    const big = p.view === "rear" ? 1 : step(0.36, 0.72, p.a / p.L);
    const [i, j] = [Math.floor(u / S), Math.floor(v / S)];
    if ((i + j) & 1 || big < 0.05) return null;
    const d = (S / 2) * big - Math.max(Math.abs(u - (i + 0.5) * S), Math.abs(v - (j + 0.5) * S));
    return [c, big > 0.97 ? 1 : over(d)];
  },
  flames(p, c) {
    if (p.view === "rear") return null;
    const g = girth(p) - 0.16;
    const lane = 0.215;
    let best = -1;
    for (let q = -1; q <= 1; q++) {
      const i = Math.floor(g / lane) + q;
      const long = p.L * (0.27 + 0.24 * hash(i, 3, 7)) * (i % 2 ? 0.8 : 1.15);
      const t = p.a / long;
      if (t > 1) continue;
      // a tongue swings as it runs back and ends in a point
      const mid = (i + 0.5) * lane + Math.sin(p.a * 3.4 + i * 2.3) * 0.055 * t + t * t * 0.05;
      const fat = lane * 0.72 * (1 - t) ** 0.75 * (1 - 0.22 * Math.sin(t * 9 + i));
      best = Math.max(best, fat - Math.abs(g - mid));
    }
    if (best < -FINE) return null;
    const hot = clamp(best / 0.125) * (1 - step(0.1, 0.5, p.a / p.L) * 0.5);
    const col = hot < 0.42 ? c : blend([255, 150, 20], [255, 226, 90], step(0.55, 1, hot));
    return [blend(c, col, step(0.36, 0.46, hot)), over(best)];
  },
  drops(p, c) {
    // the patches of a cow: big, round, never quite touching
    const w = 0.35 * noise(p.a * 1.9, p.y * 1.9, p.x * 1.9);
    const n = noise(p.a * 2.7 + w, p.y * 3.1 + w + 5, p.x * 2.9);
    return [c, step(0.565, 0.58, n)];
  },
  camo(p, c) {
    const f = (s, k) => rough(p.a * 1.5 + s, p.y * 2.3 + s, p.x * 2 + s * 2) - k;
    const [d1, d2, d3] = [f(3, 0.47), f(19, 0.53), f(41, 0.6)];
    if (d3 > 0) return [shade(c, 0.22), 1];
    if (d2 > 0) return [shade(c, 0.55), 1];
    return [c, step(-0.004, 0.004, d1)];
  },
  tiger(p, c) {
    const back = p.view === "top" ? 1 : clamp(p.y / p.H);
    const w = noise(p.a * 2.2, p.y * 3.1, p.x * 3.1) * 1.5 + noise(p.a * 7, p.y * 7, p.x * 7) * 0.3;
    const s = Math.abs(((p.a * 4.3 + p.y * 0.7 + w) % 1) - 0.5);
    return [c, over(0.2 * back ** 1.3 * (1 - (p.x / 1.1) * (p.view === "top" ? 0.5 : 0)) - s * 0.62)];
  },
  hex(p, c) {
    if (p.view === "front") return null;
    // honeycomb that breaks up towards the front
    const S = 0.078;
    const [u, v] = p.view === "rear" ? [p.x, p.y] : [p.a, p.view === "top" ? p.x : p.y];
    const r3 = Math.sqrt(3);
    let near = null;
    for (const o of [0, 1]) {
      const [i, j] = [Math.round(u / (3 * S) - o / 2), Math.round(v / (r3 * S) - o / 2)];
      const [dx, dy] = [Math.abs(u - (i + o / 2) * 3 * S), Math.abs(v - (j + o / 2) * r3 * S)];
      const d = Math.max(dy, dx * 0.866 + dy * 0.5);
      if (!near || d < near.d) near = { d, i: i * 2 + o, j: j * 2 + o };
    }
    const big =
      p.view === "rear" ? 1 : step(0.3, 0.8, (near.i * 1.5 * S) / p.L + (hash(near.i, near.j, 2) - 0.5) * 0.5);
    if (big < 0.08) return null;
    return [shade(c, 0.55 + 0.6 * hash(near.i, near.j, 5)), over(S * 0.8 * big - near.d)];
  },
  rust(p) {
    // years of weather: it starts low and at the edges
    const n = rough(p.a * 2.1, p.y * 2.6, p.x * 2.4) + (1 - clamp(p.y / 1.1)) * 0.17 - 0.05 + noise(p.a * 19, p.y * 19, p.x * 19) * 0.06; // prettier-ignore
    if (n < 0.545) return null;
    const q = noise(p.a * 26, p.y * 9, p.x * 26);
    const deep = step(0.56, 0.68, n);
    const col = blend(blend([176, 104, 52], [122, 62, 28], deep), [64, 36, 22], q * 0.55 * deep);
    return [col, step(0.545, 0.556, n)];
  },
  split(p, c) {
    if (p.view === "rear") return null;
    // the front half, laid on with a broad brush
    const hair = noise(p.y * 34 + 3, p.x * 34, 1) * 0.16 + noise(p.y * 9, p.x * 9, 4) * 0.3 + noise(p.y * 90, p.x * 90, 7) * 0.05; // prettier-ignore
    const d = p.L * 0.41 + hair - p.a;
    return [
      c,
      step(-0.02, 0.01, d) * (d < 0.12 ? 0.45 + 0.55 * step(0.3, 0.5, noise(p.a * 5, p.y * 80, p.x * 80)) : 1),
    ];
  },
  galaxy(p, c) {
    const w = rough(p.a * 1.1, p.y * 1.3, p.x * 1.3);
    const n = rough(p.a * 1.2 + w * 2, p.y * 1.7 + w * 2 + 9, p.x * 1.5);
    const m = rough(p.a * 2.3 + 31, p.y * 2.9 + w, p.x * 2.6);
    let col = blend([10, 8, 34], [34, 24, 92], step(0.25, 0.55, n));
    col = blend(col, c, step(0.5, 0.68, n) * 0.95);
    col = blend(col, [255, 236, 214], step(0.62, 0.8, n) * step(0.45, 0.65, m) * 0.8);
    return [blend(col, [20, 120, 170], step(0.55, 0.72, m) * (1 - step(0.45, 0.6, n)) * 0.7), 1];
  },
  side(p, c) {
    if (p.view === "top" || p.view === "front") return null;
    // a blade of colour that rises towards the back, and a thin one under it
    const t = p.view === "rear" ? 1 : p.a / p.L;
    const mid = 0.46 + 0.32 * t * t;
    const half = 0.008 + 0.075 * t ** 0.8;
    const d = Math.max(half - Math.abs(p.y - mid), 0.009 - Math.abs(p.y - mid + half + 0.035));
    return [c, over(d) * step(0.02, 0.05, t)];
  },
};

/** Drawn on the side alone, in metres: x backwards from the nose, y up. */
const DRAWN = {
  bolt(g, c, L) {
    const P = [[0.03, 0.62], [0.4, 0.72], [0.365, 0.6], [0.69, 0.72], [0.655, 0.61], [0.985, 0.86], [0.63, 0.47], [0.665, 0.58], [0.33, 0.44], [0.365, 0.55]]; // prettier-ignore
    const shape = () => {
      g.beginPath();
      P.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x * L, y));
      g.closePath();
    };
    g.lineJoin = "miter";
    g.miterLimit = 6;
    for (const [w, col] of [[0.09, shade(c, 0.35)], [0.045, [16, 17, 20]]]) {
      g.lineWidth = w;
      g.strokeStyle = `rgb(${col.map(Math.round)})`;
      shape();
      g.stroke();
    } // prettier-ignore
    g.fillStyle = `rgb(${c.map(Math.round)})`;
    shape();
    g.fill();
  },
  wheat(g, c, L) {
    // a field at the back of the car, bent by the wind of driving
    const tone = (k) => `rgb(${shade(c, k).map(Math.round)})`;
    const n = 30;
    for (const row of [0, 1])
      for (let i = 0; i < n; i++) {
        const r = (k) => hash(i, k, row);
        const x = L * (0.36 + (0.66 * (i + r(1))) / n);
        const tall = (0.44 + 0.5 * step(0.36, 0.9, x / L)) * (0.82 + 0.3 * r(2)) * (row ? 0.82 : 1);
        const lean = tall * (0.3 + 0.18 * r(3));
        const k = row ? 1 : 0.6;
        const at = (t) => [x + lean * t * t, 0.12 + tall * t];
        g.strokeStyle = tone(k * 0.8);
        g.lineWidth = 0.009;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(...at(0));
        g.quadraticCurveTo(x, 0.12 + tall * 0.5, ...at(1));
        g.stroke();
        const turn = Math.atan2(tall, lean * 1.6);
        for (let q = 0; q < 8; q++) {
          const [ax, ay] = at(0.72 + q * 0.04);
          for (const e of [-1, 1]) {
            // a grain, and its beard
            const a = turn + e * 0.5;
            g.strokeStyle = tone(k * 0.9);
            g.lineWidth = 0.0035;
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(ax + Math.cos(turn + e * 0.22) * 0.13, ay + Math.sin(turn + e * 0.22) * 0.13);
            g.stroke();
            g.fillStyle = tone(k * (0.95 + 0.25 * ((q + (e > 0)) % 2)));
            g.beginPath();
            g.ellipse(ax + Math.cos(a) * 0.017, ay + Math.sin(a) * 0.017, 0.022, 0.0095, a, 0, 7);
            g.fill();
          }
        }
      }
  },
};

const STARS = 230;
/**
 * The painter of a decal for paintCar(), or null. c = [r, g, b]. It is called once for every view, with geo = { k: pixels in a metre, L, H(a), W(a), front, rear }:
 * how long the car is, how high and wide it is at a place, and how far its ends are rounded.
 */
export function painter(id, c) {
  if (DRAWN[id])
    return (g, view, w, h, geo) => {
      if (view !== "side") return;
      g.translate(0, h);
      g.scale(geo.k, -geo.k);
      DRAWN[id](g, c, geo.L);
    };
  const field = FIELD[id];
  if (!field) return null;
  const done = {};
  return (g, view, w, h, geo) => {
    done[view] ||= (() => {
      const [nx, ny] = { side: [680, 256], top: [680, 132], front: [150, 230], rear: [150, 230] }[view];
      const cv = document.createElement("canvas");
      [cv.width, cv.height] = [nx, ny];
      const q = cv.getContext("2d");
      const I = q.createImageData(nx, ny);
      const p = { L: geo.L, view };
      for (let i = 0; i < nx; i++) {
        const X = (((i + 0.5) / nx) * w) / geo.k;
        const flat = view === "side" || view === "top";
        if (flat) Object.assign(p, { a: X, H: geo.H(X), W: geo.W(X) });
        for (let j = 0; j < ny; j++) {
          const Y = ((j + 0.5) / ny) * h;
          if (view === "side") [p.y, p.x] = [(h - Y) / geo.k, p.W];
          else if (view === "top") [p.x, p.y] = [Y / geo.k, p.H];
          else {
            [p.x, p.y, p.W, p.H] = [X, (h - Y) / geo.k, geo.half, 0.9];
            const bend = Math.min(1, X / geo.half) ** 2.6;
            p.a = view === "front" ? geo.front * bend : geo.L - geo.rear * bend;
          }
          const o = field(p, c);
          if (!o || o[1] <= 0) continue;
          const n = (j * nx + i) * 4;
          [I.data[n], I.data[n + 1], I.data[n + 2], I.data[n + 3]] = [...o[0], o[1] * 255];
        }
      }
      q.putImageData(I, 0, 0);
      if (id === "galaxy")
        for (let i = 0; i < STARS * ((nx * ny) / 174080); i++) {
          const [x, y, b] = [hash(i, 1, view.length) * nx, hash(i, 2, view.length) * ny, hash(i, 3, 1)];
          q.fillStyle = `rgba(255,255,255,${0.4 + b * 0.6})`;
          q.beginPath();
          q.arc(x, y, 0.4 + b ** 6 * 1.5, 0, 7);
          q.fill();
        }
      return cv;
    })();
    g.imageSmoothingEnabled = true;
    g.drawImage(done[view], 0, 0, w, h);
  };
}
