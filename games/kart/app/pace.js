// The sign for the next bend: which way, how sharp, and red when the car is too fast for it. A roundabout has a sign of its own.
import { $ } from "./page.js";
import { T, G } from "./game.js";

const SOON = 2.6; // seconds before the bend
let shown = "";

/** An arrow that turns by so many degrees (+ = right), as a path in a 48 × 48 box. */
function arrow(turn) {
  const a = (Math.max(-165, Math.min(165, turn)) * Math.PI) / 180;
  const at = (x, y) => `${(24 + x).toFixed(1)} ${(27 + y).toFixed(1)}`;
  const side = Math.sign(a) * -5;
  const end = [Math.sin(a) * 16 + side, -Math.cos(a) * 16];
  const back = (w) => at(end[0] - Math.sin(a + w) * 9, end[1] + Math.cos(a + w) * 9);
  return `<path d="M${at(side, 17)}L${at(side, 1)}Q${at(side, 0)} ${at(end[0], end[1])}"/><path d="M${back(0.7)}L${at(...end)}L${back(-0.7)}"/>`;
}
const RING =
  '<circle cx="24" cy="24" r="5" fill="#17130a" stroke="none"/><path d="M20 39a15 15 0 1 0 2-30"/><path d="M28 3l-7 6 7 6"/>';

export function paceSign() {
  const c = G.me;
  let sign = "";
  if (c.i < T.N && !c.done && !(c.skyway > 0)) {
    const near = T.bends.find((b) => b.to > c.s + 2 && b.from - c.s < Math.max(24, c.v * SOON));
    if (near) {
      const ring = T.rings.some((g) => near.from < g.b && near.to > g.a);
      const way = Math.max(1, near.from - c.s);
      const fast = Math.sqrt(near.fast ** 2 + 2 * 18 * way); // with the brake from here one would just make it
      const heat = c.v > fast * 0.99 ? "hot" : c.v > near.fast * 1.05 ? "warm" : "";
      sign = `${ring ? "ring" : Math.round((near.turn * 57.3) / 15) * 15}|${heat}`;
    }
  }
  if (sign === shown) return;
  shown = sign;
  const el = $("pace");
  const [kind, heat] = sign.split("|");
  el.className = "hud " + (sign ? `on ${heat}` : "");
  if (sign) el.innerHTML = `<svg viewBox="0 0 48 48">${kind === "ring" ? RING : arrow(+kind)}</svg>`;
}
