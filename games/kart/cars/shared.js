// Shared by the car specs: drawing helpers for the painted views, and `car()`, which lets a spec be written in centimetres:
// side view x = distance behind the nose, y = height; front and rear x = distance from the middle, y = height; top view
// x = distance behind the nose, y = distance from the middle. The numbers are traced from drawings and photos with a ruler grid.
export const GLASS = "#161b21",
  GAP = "rgba(10,12,16,.55)",
  BLACK = "#15171a",
  CLAD = "#26292c",
  CHROME = "#d9dde0",
  SILVER = "#aeb4b9",
  RED = "#b3121d";
export const poly = (g, p, close = true) => {
  g.beginPath();
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
};
export const fill = (g, p, c) => {
  poly(g, p);
  g.fillStyle = c;
  g.fill();
};
export const line = (g, p, c, w) => {
  poly(g, p, false);
  g.strokeStyle = c;
  g.lineWidth = w;
  g.stroke();
};
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Closed shape with rounded corners. */
export const smooth = (g, p, c) => {
  g.beginPath();
  const n = p.length;
  g.moveTo(...mid(p[n - 1], p[0]));
  p.forEach((q, i) => g.quadraticCurveTo(...q, ...mid(q, p[(i + 1) % n])));
  g.closePath();
  if (c) {
    g.fillStyle = c;
    g.fill();
  }
};
export const dot = (g, x, y, rx, ry, c) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  g.fillStyle = c;
  g.fill();
};
/** Window glass: lighter at the top, like a reflected sky. */
export const sheen = (g, top, low) => {
  const q = g.createLinearGradient(0, top, 0, low);
  q.addColorStop(0, "#39454f");
  q.addColorStop(0.5, "#1d242b");
  q.addColorStop(1, "#12161b");
  return q;
};
export const gaps = (g, ...L) => L.forEach((p) => line(g, p, GAP, 0.95));
/** Door handle from x to x+w at height y. */
export const handle = (g, x, y, w = 21, c = "rgba(255,255,255,.6)") => {
  line(
    g,
    [
      [x, y - 0.8],
      [x + w, y - 0.2],
    ],
    "rgba(0,0,0,.35)",
    3.6,
  );
  line(
    g,
    [
      [x, y],
      [x + w, y + 0.6],
    ],
    c,
    1.6,
  );
};
/** Plastic round a wheel arch. */
export const arches = (g, ax, y, r, c = CLAD) => {
  for (const a of ax) {
    g.beginPath();
    g.arc(a, y, r, 0, Math.PI);
    g.lineTo(a - r * 0.97, 14);
    g.lineTo(a + r * 0.97, 14);
    g.closePath();
    g.fillStyle = c;
    g.fill();
  }
};
export const lips = (g, ax, y, r) => {
  for (const a of ax) {
    g.beginPath();
    g.arc(a, y, r, 0.1, Math.PI - 0.1);
    g.strokeStyle = "rgba(0,0,0,.3)";
    g.lineWidth = 1.6;
    g.stroke();
  }
};
/** Light and shade along a crease. */
export const crease = (g, p, s = 1) => {
  line(
    g,
    p.map(([x, y]) => [x, y - 1.2]),
    `rgba(0,0,0,${0.17 * s})`,
    1.8,
  );
  line(
    g,
    p.map(([x, y]) => [x, y + 0.4]),
    `rgba(255,255,255,${0.28 * s})`,
    1.2,
  );
};
/** Windscreen seen from above: low = [x in the middle, x at the side, half width], high = the same for its upper edge. */
export const screen = (g, low, high, front = true) => {
  const s = g.createLinearGradient(low[0], 0, high[0], 0);
  s.addColorStop(0, "#12161b");
  s.addColorStop(0.55, "#25303a");
  s.addColorStop(1, "#3a4853");
  g.beginPath();
  g.moveTo(low[0], 0);
  g.quadraticCurveTo(low[0] + (front ? 2 : -2), low[2] * 0.62, low[1], low[2]);
  g.lineTo(high[1], high[2]);
  g.quadraticCurveTo(high[0], high[2] * 0.55, high[0], 0);
  g.closePath();
  g.fillStyle = s;
  g.fill();
  if (front) {
    g.beginPath();
    g.moveTo(low[0] - 1.5, 0);
    g.quadraticCurveTo(low[0] + 0.5, low[2] * 0.62, low[1] - 2, low[2] + 1);
    g.strokeStyle = BLACK;
    g.lineWidth = 3;
    g.stroke();
  }
};
/** Rim: n spokes, each [radius, half-width] list; pair = splits every spoke in two, twist leans them. */
export const rim =
  ({
    n = 5,
    spoke = [
      [0.1, 0.1],
      [0.74, 0.15],
    ],
    bg = "#1c2024",
    col = "#dfe3e6",
    edge = "#c4c9cd",
    pair = 0,
    twist = 0,
    accent,
  }) =>
  (g) => {
    g.fillStyle = "#1b1c1f";
    g.fillRect(-1, -1, 2, 2);
    dot(g, 0, 0, 0.77, 0.77, edge);
    dot(g, 0, 0, 0.725, 0.725, bg);
    for (let i = 0; i < n; i++)
      for (const s of pair ? [-1, 1] : [0]) {
        g.save();
        g.rotate((i / n) * Math.PI * 2 - Math.PI / 2);
        const at = (r) => s * pair * r + twist * r * r;
        fill(
          g,
          [
            ...spoke.map(([r, w]) => [r, at(r) - w]),
            ...spoke
              .slice()
              .reverse()
              .map(([r, w]) => [r, at(r) + w]),
          ],
          accent && s > 0 ? accent : col,
        );
        g.restore();
      }
    dot(g, 0, 0, 0.15, 0.15, col);
    dot(g, 0, 0, 0.085, 0.085, "#4b5259");
  };
/** A spec in centimetres → the metres and views that carkit.js reads. */
export function car(s) {
  const H = s.height + 6,
    m = (p) => p.map(([x, v]) => [x, v / 100]),
    top = s.curves.top,
    knots = [];
  top.forEach(([x, y], i) => {
    knots.push(x);
    const q = top[i + 1];
    if (q && Math.abs(q[1] - y) > 1.2 * (q[0] - x)) for (let k = 1; k < 4; k++) knots.push(x + ((q[0] - x) * k) / 4);
  });
  return {
    ...s,
    halfW: s.width / 200,
    k: 100,
    views: {
      side: { x0: 0, w: s.length, ground: 0, h: H, k: 100, up: true },
      front: { cx: 0, ground: 0, h: H, k: 100, up: true },
      rear: { cx: 0, ground: 0, h: H, k: 100, up: true },
    },
    stations: [...knots.map((x) => Math.min(s.length - 0.3, Math.max(0.3, x))), ...(s.stations || [])],
    curves: Object.fromEntries(Object.entries(s.curves).map(([k, p]) => [k, m(p)])),
  };
}
