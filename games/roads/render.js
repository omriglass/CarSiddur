// Flat, minimal renderer: one canvas, solid colours, plain system sans-serif.
export const BG = "#f6f3ea", INK = "#23272e", SOFT = "#c9c5b8", ROAD = "#aab1ba", ACCENT = "#e63946";
export const PAL = ["#e4572e", "#2a9d8f", "#f2a541", "#3d5a98", "#8e5ea2", "#6aa84f", "#d1495b", "#00798c"];
export const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans Hebrew','Arial Hebrew',Arial,sans-serif";

let canvas, W = 0, H = 0, dpr = 1;
export let G;
export function init(cv) { canvas = cv; G = cv.getContext("2d"); }
export function resize(w, h, ratio) { W = w; H = h; dpr = ratio; canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
export const size = () => ({ W, H, dpr });
export function begin() {
  G.setTransform(dpr, 0, 0, dpr, 0, 0);
  G.fillStyle = BG; G.fillRect(0, 0, W, H);
  G.lineJoin = "round"; G.lineCap = "round";
}
export function end() {}

export function text(str, x, y, size, { align = "center", color = INK, weight = "700", halo = false, alpha = 1, dir = "rtl" } = {}) {
  G.save();
  G.globalAlpha = alpha; G.font = `${weight} ${size}px ${FONT}`; G.direction = dir; G.textAlign = align; G.textBaseline = "middle";
  if (halo) { G.lineWidth = 4; G.strokeStyle = BG; G.lineJoin = "round"; G.strokeText(str, x, y); }
  G.fillStyle = color; G.fillText(str, x, y);
  G.restore();
}
export function measure(str, size, weight = "700") { G.save(); G.font = `${weight} ${size}px ${FONT}`; const w = G.measureText(str).width; G.restore(); return w; }

export function shapePath(shape, x, y, r) {
  G.beginPath();
  const poly = (n, rot, inner) => {
    const m = n * (inner ? 2 : 1);
    for (let i = 0; i < m; i++) {
      const a = rot + (i * Math.PI * 2) / m, rr = inner && i % 2 ? r * inner : r;
      i ? G.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : G.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    G.closePath();
  };
  switch (shape % 7) {
    case 0: G.arc(x, y, r, 0, 6.2832); break;
    case 1: poly(4, Math.PI / 4); break;
    case 2: poly(3, -Math.PI / 2); break;
    case 3: poly(4, 0); break;
    case 4: poly(6, 0); break;
    case 5: poly(5, -Math.PI / 2, 0.5); break;
    default: poly(4, Math.PI / 4, 0.45); break;
  }
}
export function mark(shape, ci, x, y, r) { G.fillStyle = PAL[ci % PAL.length]; shapePath(shape, x, y, r); G.fill(); }
export function rrect(x, y, w, h, r, fill, stroke, lw = 1.5) {
  G.beginPath(); G.roundRect(x, y, w, h, r);
  if (fill) { G.fillStyle = fill; G.fill(); }
  if (stroke) { G.strokeStyle = stroke; G.lineWidth = lw; G.stroke(); }
}
