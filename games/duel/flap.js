// Split-flap text: every char is a tile that flips through random chars before settling.
import { click } from "./sound.js";
const SET = "אבגדהוזחטיכלמנסעפצקרשת0123456789:-.׳";
let active = 0;
function half(cls, ch) {
  const d = document.createElement("div"); d.className = "h " + cls;
  const s = document.createElement("span"); s.textContent = ch; d.appendChild(s); return d;
}
function makeTile(ch) {
  const t = document.createElement("span"); t.className = "tile"; t.dataset.c = ch; t.setAttribute("aria-hidden", "true");
  if (ch === " ") t.classList.add("sp");
  t.append(half("top", ch), half("bot", ch)); return t;
}
function setNow(t, ch) {
  t.dataset.c = ch; t.classList.toggle("sp", ch === " ");
  for (const s of t.querySelectorAll(":scope > .top > span, :scope > .bot > span")) s.textContent = ch;
}
function step(t, ch, done) {
  const o = t.dataset.c;
  if (o === ch || document.hidden) { setNow(t, ch); done && done(); return; }
  const top = t.querySelector(":scope > .top"), bot = t.querySelector(":scope > .bot");
  const ft = half("top ft", o);
  top.firstChild.textContent = ch;
  t.append(ft); click();
  ft.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(-90deg)" }], { duration: 35, easing: "ease-in", fill: "forwards" }).onfinish = () => {
    ft.remove();
    const fb = half("bot fb", ch); t.append(fb);
    fb.animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(0)" }], { duration: 45, easing: "ease-out", fill: "forwards" }).onfinish = () => {
      bot.firstChild.textContent = ch; fb.remove(); t.dataset.c = ch; t.classList.toggle("sp", ch === " "); done && done();
    };
  };
}
export function flip(el, text, opt = {}) {
  text = String(text);
  if (el.classList.contains("plain")) { if (el._text !== text) { el._text = text; el.textContent = text; } return; }
  const tiles = el._tiles || (el._tiles = []);
  el.classList.add("flap");
  if (opt.dir) el.dir = opt.dir; else if (!el.dir) el.dir = "rtl";
  if (el._text === text) return;
  el._text = text; el.setAttribute("role", "text"); el.setAttribute("aria-label", text);
  while (tiles.length < text.length) { const t = makeTile(" "); el.appendChild(t); tiles.push(t); }
  while (tiles.length > text.length) tiles.pop().remove();
  const instant = opt.instant || active > 90;
  const maxDelay = Math.min(opt.delay ?? 80, 100);
  [...text].forEach((ch, i) => {
    const t = tiles[i];
    if (t.dataset.c === ch) return;
    if (instant) { setNow(t, ch); return; }
    const token = (t._tok = (t._tok || 0) + 1);
    const cycles = opt.cycles ?? Math.floor(Math.random() * 2);
    let n = 0; active++;
    const next = () => {
      if (t._tok !== token) { active--; return; }
      if (n++ < cycles) step(t, SET[Math.floor(Math.random() * SET.length)], () => setTimeout(next, 18));
      else step(t, ch, () => { active--; });
    };
    setTimeout(next, Math.random() * maxDelay);
  });
}
export const flapEl = (cls, text, opt) => { const e = document.createElement("span"); e.className = cls || ""; flip(e, text, { instant: true, ...opt }); return e; };
