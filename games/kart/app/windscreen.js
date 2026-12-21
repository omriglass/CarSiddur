import { RULES } from "../race/race.js";
import * as A from "../sound/audio.js";
import { $, clamp, lerp, S } from "./page.js";
import { G } from "./game.js";

/** Mud on the windscreen: thick blots that run down and thin out, painted once per hit, fading as it ends. */
let splats = [];
/** Painting the mud takes a moment, so two windscreens are painted before the race and only copied when it hits. */
export function readySplats() {
  const H = Math.round((960 * S.h) / S.w);
  if (splats[0]?.height !== H) splats = [paintSplat(H), paintSplat(H)];
}
export function splat() {
  readySplats();
  const c = $("mud"),
    g = c.getContext("2d"),
    q = splats[G.n % 2];
  c.width = 640;
  c.height = Math.round((q.height * 2) / 3);
  if (Math.random() < 0.5) {
    g.translate(640, 0);
    g.scale(-1, 1);
  }
  g.drawImage(q, 0, 0, 640, c.height);
  g.setTransform(1, 0, 0, 1, 0, 0);
  G.wipe = null;
}
function paintSplat(H) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    rn = Math.random,
    n = 18,
    blots = [];
  c.width = 960;
  c.height = H;
  for (let i = 0; i < n; i++) {
    const x = 90 + (i % 5) * 195 + (Math.floor(i / 5) % 2) * 95 + (rn() - 0.5) * 150,
      y = H * (0.1 + Math.floor(i / 5) * 0.27) + (rn() - 0.5) * 90,
      r = 19 + rn() * 42;
    blots.push([x, y, r]);
    for (let k = 0; k < 16; k++) {
      const a = rn() * 6.283,
        q = r * (0.75 + rn() * 0.6);
      blots.push([x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q, r * (0.12 + rn() * 0.3)]);
    }
    for (let k = 0; k < 16; k++) {
      const a = rn() * 6.283,
        q = r * (1.3 + rn() * rn() * 2.6);
      blots.push([x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q, 1.5 + rn() * rn() * 9]);
    }
    if (rn() < 0.75) {
      const w = 4 + rn() * 6,
        dx = (rn() - 0.5) * r,
        l = r * (1.2 + rn() * 1.8);
      for (let q = 0; q < l; q += 2)
        blots.push([x + dx + Math.sin(q * 0.05) * 2, y + q + r * 0.3, w * (1 - (q / l) * 0.55)]);
      blots.push([x + dx, y + l + r * 0.3, w * 1.1]);
    }
  }
  const pass = (dx, dy, dr, col) => {
    g.fillStyle = col;
    g.beginPath();
    for (const [x, y, r] of blots) {
      const q = r + dr;
      if (q <= 0) continue;
      g.moveTo(x + dx + q, y + dy);
      g.arc(x + dx, y + dy, q, 0, 6.2832);
    }
    g.fill();
  };
  g.filter = "blur(5px)";
  pass(3, 6, 0, "rgba(0,0,0,.5)");
  g.filter = "none";
  pass(0, 0, 0, "#2e2013");
  g.filter = "blur(3px)";
  g.save();
  g.globalCompositeOperation = "source-atop";
  pass(-1, -2, -4, "#4d3722");
  pass(-2, -4, -11, "#644a2e");
  pass(-4, -6, -22, "#75593a");
  g.filter = "none";
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rn() < 0.6 ? `rgba(25,15,6,${rn() * 0.4})` : `rgba(190,160,120,${rn() * 0.28})`;
    const q = 1 + rn() * 2.6;
    g.fillRect(rn() * 960, rn() * H, q, q);
  }
  g.restore();
  return c; // grit
}
/** Two wipers clean the windscreen: four strokes, the first leaves streaks. What they cannot reach fades at the end. */
const WIPE = {
    from: 1.05,
    stroke: 0.48,
    rest: 0.07,
    left: -1.42,
    right: 1.2,
    at: [0.2, 0.6],
    keep: [0.35, 0.5, 0.85, 1],
  },
  WIPERS = document.querySelectorAll(".wiper");
export function wipe(c) {
  const age = RULES.mud - c.mud,
    each = WIPE.stroke + WIPE.rest,
    n = Math.floor((age - WIPE.from) / each),
    on = G.mode === "race" && c.mud > 0 && n >= 0 && n < WIPE.keep.length;
  if (!on) {
    if (G.wipe) {
      G.wipe = null;
      WIPERS.forEach((w) => (w.style.display = "none"));
    }
    return;
  }
  const u = clamp((age - WIPE.from - n * each) / WIPE.stroke, 0, 1),
    e = u * u * (3 - 2 * u),
    a = lerp(WIPE.left, WIPE.right, n % 2 ? 1 - e : e),
    cv = $("mud"),
    W = cv.width,
    H = cv.height,
    len = H * 1.04,
    y0 = H + H * 0.03,
    k = S.w / W;
  if (!G.wipe)
    WIPERS.forEach((w) => {
      w.style.display = "block";
      w.style.height = `${len * k}px`;
    });
  if (G.wipe?.n !== n) {
    // one stroke: how clean each ring under the blade gets, as a gradient round the wiper's foot
    const g = cv.getContext("2d"),
      rub = Array.from({ length: 34 }, () =>
        clamp(WIPE.keep[n] + (Math.random() - 0.35) * 0.8 * (n < 2 ? 1 : 0), 0.05, 1),
      );
    G.wipe = {
      n,
      a: n % 2 ? WIPE.right : WIPE.left,
      g,
      fill: WIPE.at.map((x) => {
        const q = g.createRadialGradient(x * W, y0, len * 0.12, x * W, y0, len);
        rub.forEach((v, m) => q.addColorStop(m / 33, `rgba(0,0,0,${v.toFixed(2)})`));
        return q;
      }),
    };
    A.sfx.wipe();
  }
  const q = G.wipe,
    g = q.g,
    move = Math.abs(a - q.a) > 0.05 || u >= 1;
  if (move) {
    g.globalCompositeOperation = "destination-out";
    const from = Math.min(a, q.a) - Math.PI / 2,
      to = Math.max(a, q.a) - Math.PI / 2;
    WIPE.at.forEach((x, m) => {
      g.fillStyle = q.fill[m];
      g.beginPath();
      g.arc(x * W, y0, len, from, to);
      g.arc(x * W, y0, len * 0.12, to, from, true);
      g.fill();
    });
    g.globalCompositeOperation = "source-over";
    q.a = a;
  }
  WIPE.at.forEach(
    (x, m) => (WIPERS[m].style.transform = `translate3d(${x * S.w - 13}px,${(y0 - len) * k}px,0) rotate(${a}rad)`),
  );
}
