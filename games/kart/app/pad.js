// A game controller (Xbox, PlayStation or anything alike): what it says in a race, and going through the menus with it. A browser tells of it only after a button has been pressed.
import { stage, toStage } from "./page.js";

/** steer −1 … 1; value(name) = how far down a button is, 0 … 1; at = when it was last touched; take = who wants the next button for itself (choosing buttons). */
export const pad = { on: false, sony: false, steer: 0, at: -1e9, which: null, value: () => 0, take: null };
const B = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  view: 8,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  l3: 10,
  r3: 11,
};
/** How its buttons are called. */
export const padName = (k) =>
  (pad.sony ? { a: "✕", b: "○", x: "□", y: "△", rt: "R2", lt: "L2", rb: "R1", lb: "L1", l3: "L3", r3: "R3", start: "Options" } : { a: "A", b: "B", x: "X", y: "Y", rt: "RT", lt: "LT", rb: "RB", lb: "LB", l3: "LS", r3: "RS", start: "Menu" })[k] || { up: "↑", down: "↓" }[k] || k; // prettier-ignore
const DEAD = 0.17;
const soft = (v) => Math.sign(v) * Math.max(0, (Math.abs(v) - DEAD) / (1 - DEAD)) ** 1.35;

let was = new Set();
let hold = 0; // how long a direction has been kept down in a menu
let leave = 0; // how long the button that ends a race has been kept down

/** Once per picture. inRace: is somebody driving? act(name) hears of a button that has just gone down: a, b, x, y, lb, rb, start, or "leave". */
export function pollPad(dt, inRace, act) {
  const all = navigator.getGamepads?.() || [];
  let P = null;
  for (const g of all) if (g && g.connected && (!P || g.timestamp > P.timestamp)) P = g;
  pad.on = !!P;
  if (!P) {
    Object.assign(pad, { steer: 0, which: null, value: () => 0 });
    was.clear();
    return;
  }
  pad.which = P;
  pad.sony = /054c|playstation|dualsense|dualshock/i.test(P.id);
  const val = (k) => P.buttons[B[k]]?.value || 0;
  const down = new Set(Object.keys(B).filter((k) => P.buttons[B[k]]?.pressed || val(k) > 0.5));
  const [x, y] = [P.axes[0] || 0, P.axes[1] || 0];
  const cross = (down.has("right") ? 1 : 0) - (down.has("left") ? 1 : 0);
  Object.assign(pad, { steer: cross || soft(x), value: val });
  if (down.size || Math.abs(x) > 0.35 || Math.abs(y) > 0.35 || val("rt") > 0.06 || val("lt") > 0.12)
    pad.at = performance.now();
  if (pad.take) {
    for (const k of down) if (!was.has(k)) pad.take?.(k);
    was = down;
    return;
  }
  for (const k of down) if (!was.has(k) && !/^(left|right|view)$/.test(k) && (inRace || !/^(lt|rt|up|down)$/.test(k))) act(k); // prettier-ignore
  leave = down.has("view") ? leave + dt : 0;
  if (leave > 0.5) {
    leave = -1e9; // once, until it is let go
    act("leave");
  }
  if (!down.has("view")) leave = 0;
  if (!inRace) {
    const far = Math.abs(x) > 0.6 || Math.abs(y) > 0.6;
    const dir = down.has("up") ? [0, -1] : down.has("down") ? [0, 1] : cross ? [cross, 0] : !far ? null : Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)]; // prettier-ignore
    if (!dir) hold = 0;
    else {
      if (hold === 0 || hold > 0.38) {
        move(dir);
        if (hold) hold = 0.24;
      }
      hold += dt;
    }
  }
  was = down;
}

/** It shakes in one's hands. */
export function rumble(strong, ms) {
  if (!pad.on || performance.now() - pad.at > 20000) return;
  pad.which.vibrationActuator?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {}); // prettier-ignore
}

// ---------- the menus ----------
let at = null; // the button one stands on
const middle = (el) => {
  const r = el.getBoundingClientRect();
  return toStage({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
};
/** Everything that can be pressed now: seen, not covered by a window over it; what a window can be scrolled to counts too. */
function choices() {
  return [...stage.querySelectorAll("button, label.set, [data-way], [role=button]")].filter((el) => {
    if (el.disabled || el.closest(".hud") || !el.offsetParent) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || getComputedStyle(el).visibility === "hidden") return false;
    const spot = (q) => document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    const top = spot(r);
    if (top && (el === top || el.contains(top))) return true;
    for (let p = el.parentElement; p && p !== stage; p = p.parentElement) {
      if (p.scrollHeight <= p.clientHeight + 4 || !/auto|scroll/.test(getComputedStyle(p).overflowY)) continue;
      const b = p.getBoundingClientRect();
      const hidden = r.bottom > b.bottom || r.top < b.top || r.left < b.left || r.right > b.right;
      return hidden && p.contains(spot(b));
    }
    return false;
  });
}
function stand(el) {
  at?.classList.remove("onpad");
  at = el || null;
  if (!at) return;
  at.classList.add("onpad");
  at.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const first = (L) => L.find((el) => el.matches(".go")) || L.find((el) => el.matches(".sel, .now")) || L[0];
function move([dx, dy]) {
  const L = choices();
  if (!L.length) return;
  if (!at || !L.includes(at)) return stand(first(L));
  const o = middle(at);
  let best = null;
  for (const el of L) {
    if (el === at) continue;
    const p = middle(el);
    const [u, v] = [(p.x - o.x) * dx + (p.y - o.y) * dy, Math.abs((p.x - o.x) * dy) + Math.abs((p.y - o.y) * dx)];
    if (u < 6) continue;
    const far = u + v * 2.4;
    if (!best || far < best.far) best = { el, far };
  }
  if (best) stand(best.el);
}
/** Press the button one stands on. */
export function pressAt() {
  const L = choices();
  if (!at || !L.includes(at)) return stand(first(L));
  at.click();
}
/** A finger or the mouse again: the mark goes. */
export const leaveMenu = () => stand(null);
