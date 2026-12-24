// The sign for the next bend: which way, how sharp, and red when the car is too fast for it. At a roundabout it is
// blue and says only which way to leave it; arrows on the road itself lead through (duelview.js).
import { $ } from "./page.js";
import { T, G } from "./game.js";
import { angDiff } from "../race/track.js";

const SOON = 2.6; // seconds before the bend
let shown = "";

/** An arrow that turns by so many degrees (+ = right), as a path in a 48 × 48 box. */
function arrow(turn) {
  const a = (Math.max(-165, Math.min(165, turn)) * Math.PI) / 180;
  const at = (x, y) => `${(24 + x).toFixed(1)} ${(27 + y).toFixed(1)}`;
  const side = Math.sign(Math.round(turn)) * -5;
  const end = [Math.sin(a) * 16 + side, -Math.cos(a) * 16];
  const back = (w) => at(end[0] - Math.sin(a + w) * 9, end[1] + Math.cos(a + w) * 9);
  return `<path d="M${at(side, 17)}L${at(side, 1)}Q${at(side, 0)} ${at(end[0], end[1])}"/><path d="M${back(0.7)}L${at(...end)}L${back(-0.7)}"/>`;
}
const deg = (a) => Math.round((a * 57.3) / 15) * 15;

/** The roundabout that comes next or that the car is in. */
export const nextRing = (c, soon = SOON) =>
  c.i < T.N ? T.rings.find((g) => c.s < g.b + 4 && g.a - c.s < Math.max(45, c.v * soon)) : null;

export function paceSign() {
  const c = G.me;
  let sign = "";
  const lane = c.i >= T.N && T.cuts[T.at(c.s).cut - 1]?.bends; // in a short cut of its own
  if ((c.i < T.N || lane) && !c.done && !(c.skyway > 0)) {
    const g = nextRing(c);
    if (g) {
      // one plain arrow: which way one leaves it, seen from the road before it, and once inside from where the car points now
      const leave = T.on(g.b + 8).th;
      const from = c.s < g.a ? T.on(g.a - 12).th : c.th;
      const out = -angDiff(leave, from) * 57.3;
      sign = `${Math.abs(out) < 32 ? 0 : Math.round(out / 45) * 45}|ring`;
    } else {
      const near = (lane || T.bends).find((b) => b.to > c.s + 2 && b.from - c.s < Math.max(24, c.v * SOON));
      const sharp = near && (Math.abs(near.turn) > 0.9 || near.fast < 30 || lane); // gentle bends need no sign
      if (sharp) {
        const way = Math.max(1, near.from - c.s);
        const fast = Math.sqrt(near.fast ** 2 + 2 * 24 * way); // with the brake from here one would just make it
        sign = `${deg(near.turn)}|${c.v > fast * 1.02 ? "hot" : ""}`;
      }
    }
  }
  if (sign === shown) return;
  shown = sign;
  const el = $("pace");
  const [kind, heat] = sign.split("|");
  el.className = "hud " + (sign ? `on ${heat}` : "");
  if (!sign) return;
  el.innerHTML = `<svg viewBox="0 0 48 48">${arrow(+kind)}</svg>`;
}
