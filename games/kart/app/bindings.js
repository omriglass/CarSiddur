// Which key and which button of a controller does what. Everybody may choose; what was chosen stays on the computer. The first one of a list is the one that is shown and that one chooses, the others work too.
import { store } from "./page.js";
import { padName } from "./pad.js";

export const ACTIONS = { gas: "גז", brake: "בלם ורוורס", left: "שמאלה", right: "ימינה", drift: "קפיצה והחלקה", item: "פריט", fuel: "דלק" }; // prettier-ignore
const FIRST = {
  keys: { gas: ["KeyW", "ArrowUp"], brake: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], drift: ["Space"], item: ["KeyE", "KeyX", "Enter"], fuel: ["ShiftLeft", "ShiftRight", "KeyQ"] }, // prettier-ignore
  pad: { gas: ["rt"], brake: ["lt"], drift: ["a", "rb"], item: ["x", "lb"], fuel: ["b", "y"] }, // it steers with its stick
};
const copy = (o) => JSON.parse(JSON.stringify(o));
/** What somebody kept is only used where it is whole: every action has something, nothing does two things. */
const whole = (kind, o) => {
  const all = Object.keys(FIRST[kind]);
  if (!o || !all.every((a) => Array.isArray(o[a]) && o[a].length && o[a].every((c) => typeof c === "string"))) return copy(FIRST[kind]); // prettier-ignore
  const L = all.flatMap((a) => o[a]);
  return new Set(L).size === L.length ? Object.fromEntries(all.map((a) => [a, o[a]])) : copy(FIRST[kind]);
};
export const bound = {
  keys: whole("keys", store.get("bind.keys", null)),
  pad: whole("pad", store.get("bind.pad", null)),
};
/** What does this key do? */
export const doing = (kind, code) => Object.keys(bound[kind]).find((a) => bound[kind][a].includes(code)) || null;
export const mine = (kind) => JSON.stringify(bound[kind]) !== JSON.stringify(FIRST[kind]);

/** From now on code does this. If it did something else, that gets what this one had. */
export function bind(kind, action, code) {
  const B = bound[kind];
  const old = B[action][0];
  if (old === code) return;
  const other = doing(kind, code);
  if (other === action) B[action] = [code, ...B[action].filter((c) => c !== code)];
  else {
    if (other) {
      const L = B[other].map((c) => (c === code ? old : c));
      B[other] = L;
    }
    B[action] = [code, ...B[action].slice(1)];
  }
  store.set("bind." + kind, B);
}
export function unbind() {
  for (const kind of ["keys", "pad"]) {
    bound[kind] = copy(FIRST[kind]);
    store.set("bind." + kind, null);
  }
}
const NAME = { Space: "רווח", Enter: "Enter", ShiftLeft: "Shift", ShiftRight: "Shift ימני", ControlLeft: "Ctrl", ControlRight: "Ctrl ימני", AltLeft: "Alt", AltRight: "Alt ימני", Tab: "Tab", Backspace: "Backspace", CapsLock: "Caps Lock", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=", Backquote: "`" }; // prettier-ignore
export const keyName = (code) => NAME[code] || code.replace(/^Key|^Digit/, "").replace(/^Numpad(.+)$/, "$1 (מספרים)");
/** What the key, or the button, for an action is called. */
export const nameFor = (kind, action) => {
  const code = bound[kind][action]?.[0];
  return !code ? "" : kind === "keys" ? keyName(code) : padName(code);
};
