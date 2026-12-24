// Names on things: shops, towns, road signs of one road. A picture of their own, because the sheet of walls has room for sixteen only.
import { canvas } from "../engine/pictures.js";
const [ROWS, WIDE, HIGH] = [16, 341, 128];
export const STYLE = {
  green: { bg: "#0d5c3a", fg: "#fff", edge: "#fff" },
  white: { bg: "#f4f2ea", fg: "#15181c", edge: "#15181c" },
  town: { bg: "#1f4f9c", fg: "#fff", edge: "#fff" },
  brown: { bg: "#6b4423", fg: "#fff", edge: "#fff" },
  juice: { bg: "#f28a12", fg: "#fff" },
};

/** panel(mesh, a, b, c, d, n, text, style): a board with low left, low right, high right, high left corner as its reader sees them, facing n. */
/** A road with very many names (big) has a picture twice as wide. */
export function makeBoards(big = false) {
  const [COLS, W] = big ? [6, 2048] : [3, 1024];
  const list = [];
  const cell = (text, style) => {
    const key = text + JSON.stringify(style);
    let i = list.findIndex((q) => q.key === key);
    if (i < 0 && list.length < COLS * ROWS) i = list.push({ key, text, style }) - 1;
    return i;
  };
  const panel = (mb, a, b, c, d, n, text, style = "green") => {
    const i = cell(text, STYLE[style] || style);
    if (i < 0) return false;
    const [x, y] = [(i % COLS) * WIDE, Math.floor(i / COLS) * HIGH];
    const S = STYLE[style] || style;
    const cut = S.square ? (WIDE - HIGH) / 2 : 2; // one large letter: only the middle of its picture
    const [u0, u1] = [(x + cut) / W, (x + WIDE - cut) / W];
    const [v0, v1] = [(y + 2) / 2048, (y + HIGH - 2) / 2048];
    const V = [
      [a, u0, v1],
      [b, u1, v1],
      [c, u1, v0],
      [d, u0, v0],
    ].map(([p, u, v]) => ({ p, n, c: [1, 1, 1], u: [u, v] }));
    const [e, f] = [b, c].map((q) => q.map((w, k) => w - a[k]));
    if (S.round) {
      // cut corners: eight points on the edge of the board, each with its place in the picture
      const at = (s, t) => ({
        p: a.map((w, k) => w + e[k] * s + (d[k] - w) * t),
        n,
        c: [1, 1, 1],
        u: [u0 + (u1 - u0) * s, v1 + (v0 - v1) * t],
      });
      const O = [[0.2, 0], [0.8, 0], [1, 0.28], [1, 0.72], [0.8, 1], [0.2, 1], [0, 0.72], [0, 0.28]].map((q) => at(...q)); // prettier-ignore
      const flip = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] < 0; // prettier-ignore
      for (let k = 1; k < 7; k++) mb.v.push(O[0], ...(flip ? [O[k + 1], O[k]] : [O[k], O[k + 1]]));
      return true;
    }
    const out = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2]; // prettier-ignore
    for (const k of out > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) mb.v.push(V[k]);
    return true;
  };
  const paint = () => {
    const [c, g] = canvas(W, 2048);
    g.textAlign = "center";
    g.textBaseline = "middle";
    list.forEach(({ text, style }, i) => {
      g.save();
      g.translate((i % COLS) * WIDE, Math.floor(i / COLS) * HIGH);
      g.fillStyle = style.bg;
      g.fillRect(0, 0, WIDE, HIGH);
      if (style.edge) {
        g.strokeStyle = style.edge;
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(7, 7, WIDE - 14, HIGH - 14, 12);
        g.stroke();
      }
      g.fillStyle = style.fg;
      const L = text.split("|");
      const room = HIGH - 26;
      L.forEach((t, n) => {
        let size = Math.min(86, (room / L.length) * 0.95);
        const font = () =>
          (g.font = `${style.weight || 800} ${size}px ${style.font || "Heebo, Rubik, Arial, sans-serif"}`);
        font();
        while (g.measureText(t).width > WIDE - (style.round ? 84 : 34) && size > 12) {
          size -= 2;
          font();
        }
        g.fillText(t, WIDE / 2, 13 + (room / L.length) * (n + 0.5) + size * 0.05);
      });
      g.restore();
    });
    return c;
  };
  return { panel, paint, list };
}
