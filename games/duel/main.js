import { load, days, buildDay, dayLabel } from "./data.js";
import { Game } from "./game.js";
import { LEVELS } from "./bot.js";
import { BoardView } from "./view.js";
import { flip } from "./flap.js";
import * as snd from "./sound.js";

const $ = (id) => document.getElementById(id);
const rv = (x) => [...String(x)].reverse().join("");
let level = localStorage.getItem("duel.level") || "normal";
let game = null, lastSpec = null;
const store = () => JSON.parse(localStorage.getItem("duel.best") || "{}");
const bestKey = (id) => id + ":" + level;

function show(id) { for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== id); }

function renderLevels() {
  const box = $("levels"); box.innerHTML = "";
  for (const [k, v] of Object.entries(LEVELS)) {
    const b = document.createElement("button"); b.className = "key lvl" + (k === level ? " on" : ""); b.textContent = v.label;
    b.onclick = () => { snd.unlock(); level = k; localStorage.setItem("duel.level", k); renderLevels(); renderDays(); snd.click(); };
    box.append(b);
  }
}
function row(left, mid, right, spec) {
  const b = document.createElement("button"); b.className = "row";
  const a = document.createElement("span"); const m = document.createElement("span"); const c = document.createElement("span");
  b.append(a, m, c);
  a.className = "r-day" + (spec.fake ? " plain" : ""); m.className = "r-n plain"; c.className = "r-best";
  flip(a, left, { instant: true }); flip(m, mid, { instant: true }); flip(c, right, { instant: true, dir: "ltr" });
  b.onclick = () => { snd.unlock(); start(spec); };
  return b;
}
function renderDays() {
  const box = $("days"); box.innerHTML = ""; const best = store();
  const fb = row("יום מומצא", "אחר בכל פעם", "", { fake: true }); fb.classList.add("fake"); box.append(fb);
  fb.onclick = () => { snd.unlock(); start({ fake: true, seed: 1 + Math.floor(Math.random() * 9999) }); };
  for (const d of days()) {
    const { wd, dm } = dayLabel(d.date);
    const bst = best[bestKey(d.date)];
    box.append(row(`${wd} ${rv(dm)}`, `${d.requests.length} בקשות`, bst ? `${bst.people}${bst.won ? "*" : ""}` : "", { date: d.date }));
  }
}
function start(spec) {
  lastSpec = spec; if (game) game.destroy();
  show("s-game");
  const day = buildDay(spec);
  const first = !localStorage.getItem("duel.seen");
  game = new Game(day, level, onEnd, first);
  if (first) howto(game);
  if (spec.fake) { $("g-day").classList.add("plain"); flip($("g-day"), "יום מומצא"); }
  else { const l = dayLabel(spec.date); $("g-day").classList.remove("plain"); flip($("g-day"), `${l.wd} ${rv(l.dm)}`); }
}
function howto(g) {
  const o = $("howto"); o.classList.remove("hidden");
  flip($("h-title"), "איך משחקים", { delay: 500 });
  const L = ["לחצו על עמודת רכב כדי לשבץ את הבקשה. השעות קבועות.", "איחוד (אותו יעד, אותן שעות, באותו רכב) או שיבוץ צמוד — שולחים לבוט בקשה דחופה או מוסך.", "יותר מ-5 בהמתנה — מפסידים. בסוף היום מי שהסיע יותר נוסעים מנצח."];
  L.forEach((s, i) => { $("h-" + (i + 1)).textContent = s; });
  flip($("h-go"), "לחצו כדי להתחיל");
  const go = () => { o.classList.add("hidden"); localStorage.setItem("duel.seen", "1"); g.paused = false; g.last = performance.now(); o.removeEventListener("pointerdown", go); };
  setTimeout(() => o.addEventListener("pointerdown", go), 400);
}
function onEnd(r) {
  game = null;
  const id = r.day.id, best = store(), k = bestKey(id), prev = best[k];
  if (!prev || r.me.people > prev.people || (r.result === "win" && !prev.won)) best[k] = { people: Math.max(r.me.people, prev ? prev.people : 0), won: r.result === "win" || (prev && prev.won) };
  if (!r.day.title.fake) localStorage.setItem("duel.best", JSON.stringify(best));
  show("s-result");
  const head = { win: "ניצחתם!", lose: "הבוט ניצח", draw: "תיקו" }[r.result];
  const sub = r.how === "overflow" ? (r.result === "win" ? "רשימת ההמתנה של הבוט עלתה על גדותיה" : "רשימת ההמתנה שלכם עלתה על גדותיה") : "הסידור של היום הושלם";
  flip($("r-head"), head); flip($("r-sub"), sub);
  const t = $("r-table"); t.innerHTML = "";
  const rows = [["", "אתם", "בוט"], ["נסיעות", r.me.rides, r.bot.rides], ["נוסעים", r.me.people, r.bot.people], ["איחודים", r.me.merges, r.bot.merges], ["התקפות", r.me.sent, r.bot.sent], ["בהמתנה", r.me.wait, r.bot.wait]];
  rows.forEach((x, i) => {
    const d = document.createElement("div"); d.className = "rrow" + (i === 0 ? " hd" : "");
    x.forEach((v, j) => { const s = document.createElement("span"); d.append(s); if (i === 0 || j === 0) s.classList.add("plain"); if (r.result !== "draw" && j === (r.result === "win" ? 1 : 2)) s.classList.add("winner"); flip(s, String(v), { dir: j ? "ltr" : "rtl", delay: 600 + i * 120 }); });
    t.append(d);
  });
  for (const [id, side] of [["rb-me", r.me], ["rb-bot", r.bot]]) { const v = new BoardView($(id), side.board, { mini: true }); v.sync(); v.root.querySelectorAll(".land").forEach((el) => el.classList.remove("land")); }
  const rl = r.day.real;
  flip($("r-real"), rl ? `בסידור האמיתי: ${rl.placed} מתוך ${rl.total} בקשות שובצו` : "", { delay: 1200 });
}
$("r-again").onclick = () => { snd.unlock(); start(lastSpec.fake ? { fake: true, seed: 1 + Math.floor(Math.random() * 9999) } : lastSpec); };
$("r-days").onclick = () => { show("s-title"); renderDays(); };
$("g-quit").onclick = () => { if (game) { game.destroy(); game = null; } show("s-title"); renderDays(); };
const mute = $("g-mute"); const upd = () => { mute.textContent = snd.isMuted() ? "מושתק" : "קול"; mute.classList.toggle("on", !snd.isMuted()); };
mute.onclick = () => { snd.unlock(); snd.setMuted(!snd.isMuted()); upd(); snd.click(); }; upd();
const bind = (id, f) => { $(id).addEventListener("pointerdown", (e) => { e.preventDefault(); snd.unlock(); game && f(game); }); };
bind("b-left", (g) => g.moveSel(-1)); bind("b-right", (g) => g.moveSel(1)); bind("b-drop", (g) => g.drop());
bind("b-m30", (g) => g.setShift(-30)); bind("b-p30", (g) => g.setShift(30)); bind("b-wait", (g) => g.toWait(g.me));
addEventListener("pointerdown", () => snd.unlock(), { once: true });

(async function init() {
  flip($("t-name"), "דו-קרב סדרנים", { delay: 900 });
  flip($("t-sub"), "אתם נגד הבוט", { delay: 900 });
  try { await load(); } catch (e) { $("days").textContent = "חסר קובץ הנתונים — הריצו את export-duel.mjs"; return; }
  renderLevels(); renderDays();
})();
