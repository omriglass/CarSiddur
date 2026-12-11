import { makeCase, fakeDay, hint as findHint, hhmm, LEVELS } from "./logic.js";
import { createDiorama, carColor } from "./clay.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const WEEKDAY = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const dayLabel = (date) => { const d = new Date(date + "T12:00:00Z"); return `יום ${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}`; };
const LEVEL_LABEL = { easy: ["קל", "4 רכבים"], normal: ["בינוני", "5 רכבים"], hard: ["קשה", "6 רכבים"] };
// small line icons (stroke = currentColor)
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  odometer: svg('<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>'),
  gate: svg('<path d="M4 20V8"/><path d="M4 9h17"/><path d="M8 9l3 0M14 9l3 0" stroke-width="3"/>'),
  photo: svg('<rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="3.5"/><path d="M9 7l1.5-2.5h3L15 7"/>'),
  seat: svg('<path d="M8 4h6a2 2 0 0 1 2 2v8H8z"/><path d="M6 14h12v3a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z"/>'),
  seats: svg('<path d="M6 4v9h7"/><path d="M6 13l-1 7M13 13l2 7"/><path d="M15 4v9h4"/>'),
  compass: svg('<circle cx="12" cy="12" r="9"/><path d="M15 9l-2 5-4 1 2-5z"/>'),
  alibi: svg('<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h3"/>'),
  order: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>'),
  further: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
};
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("det." + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem("det." + k, JSON.stringify(v)) };

let data = { days: [], cars: [], home: null };
let level = store.get("level", "normal");
let cs = null, placed = {}, crossed = {}, used = new Set(), selected = null, mistakes = 0, hints = 0;
const lot = createDiorama($("lot"));

fetch("../data/detective.json").then((r) => r.json()).then((d) => { data = d; showMenu(); }).catch(() => showMenu());

// ---------- menu
function showMenu() {
  $("levels").innerHTML = Object.keys(LEVELS).map((l) => `<button data-l="${l}" class="${l === level ? "on" : ""}">${LEVEL_LABEL[l][0]}<small>${LEVEL_LABEL[l][1]}</small></button>`).join("");
  const solved = store.get("solved", {});
  const won = data.days.filter((d) => solved[`${d.date}:${level}`] > 0).length;
  const lost = data.days.filter((d) => solved[`${d.date}:${level}`] === -1).length;
  const left = data.days.length - won - lost;
  $("progress").textContent = data.days.length ? `ברמה הזאת: ${won} נפתרו · ${lost} נכשלו · ${left} ימים נשארו` : "";
  $("realCase").disabled = !left;
  $("menu").hidden = false;
}
$("levels").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; level = b.dataset.l; store.set("level", level); showMenu(); });
$("realCase").onclick = () => {
  const solved = store.get("solved", {});
  const open = data.days.filter((d) => solved[`${d.date}:${level}`] == null);
  if (!open.length) return toast("כל הימים האמיתיים ברמה הזאת שוחקו — נסו רמה אחרת או תיק מומצא", 2600);
  start(open[Math.floor(Math.random() * open.length)]);
};
$("fakeCase").onclick = () => {
  const places = [...new Map(data.days.flatMap((d) => d.rides).map((r) => [r.dest, r])).values()];
  start(fakeDay(Math.floor(Math.random() * 1e9), data.cars.length ? data.cars : ["ברונו", "חושי", "טוסיה", "מישל", "מריסה", "סילביה"], places));
};
$("back").onclick = showMenu;
$("howBtn").onclick = () => { $("how").hidden = false; };
$("howOk").onclick = () => { $("how").hidden = true; store.set("seenHow", true); };
$("toMenu").onclick = () => { $("done").hidden = true; showMenu(); };
$("nextCase").onclick = () => { $("done").hidden = true; (cs?.fake ? $("fakeCase") : $("realCase")).onclick(); };

function start(day) {
  $("menu").hidden = true;
  toast("פותחים את התיק…", 900);
  setTimeout(() => {
    const c = makeCase(day, data.home, data.cars, level, day.date + ":" + Math.floor(Math.random() * 1e6));
    if (!c) { toast("את היום הזה אי אפשר לפתור — נסו אחר"); return showMenu(); }
    cs = { ...c, fake: !!day.fake };
    placed = {}; crossed = {}; used = new Set(); selected = null; mistakes = 0; hints = 0;
    lot.setCars(cs.cars); lot.select(null); lot.mark([]);
    $("caseName").textContent = cs.fake ? "תיק מומצא" : `התיק של ${dayLabel(cs.date)}`;
    $("caseSub").textContent = `${LEVEL_LABEL[level][0]} · ${cs.cars.length} רכבים · ${cs.clues.length} ראיות`;
    render();
    if (!store.get("seenHow", false)) $("how").hidden = false;
  }, 30);
}

// ---------- the case
function carChip(name) { return `<b class="car" style="background:${carColor(name, cs.cars.indexOf(name))}">${esc(name)}</b>`; }
function clueHtml(cl) {
  let t = esc(cl.text);
  for (const name of [...cs.cars].sort((a, b) => b.length - a.length)) t = t.split(esc(name)).join(`\u0000${cs.cars.indexOf(name)}\u0000`);
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => carChip(cs.cars[+i]));
}
function render() {
  $("clues").innerHTML = cs.clues.map((cl, i) => `<li class="clue ${used.has(i) ? "used" : ""}" data-i="${i}"><span class="ic">${ICON[cl.kind] ?? ICON.alibi}</span><span class="tx">${clueHtml(cl)}</span></li>`).join("");
  const rideCar = Object.fromEntries(Object.entries(placed).map(([c, r]) => [r, c]));
  $("page").innerHTML = cs.rides.map((r) => {
    const c = rideCar[r.id];
    const people = r.kids ? `${r.adults} מבוגרים + ${r.kids} ${r.kids > 1 ? "ילדים" : "ילד/ה"}` : r.people === 1 ? "נוסע/ת אחד/ת" : `${r.people} נוסעים`;
    const x = selected && !c ? `<button class="x ${crossed[r.id]?.includes(selected) ? "on" : ""}" data-x="${r.id}" aria-label="לא הנסיעה הזאת">✗</button>` : "";
    const slot = c ? `<button class="car-chip" data-unplace="${esc(c)}" style="background:${carColor(c, cs.cars.indexOf(c))}">${esc(c)}</button>`
      : `<button class="empty ${selected ? "target" : ""}" data-place="${r.id}">${selected ? "כאן?" : "?"}</button>`;
    const cross = (crossed[r.id] ?? []).filter((n) => n !== c).map((n) => `<i>${esc(n)}</i>`).join("");
    return `<div class="ride" data-r="${r.id}"><div class="what"><div class="top"><span class="dest">${esc(r.dest)}</span><span class="hours">${hhmm(r.start)}–${hhmm(r.end)}</span></div>
      <div class="meta">${r.km ? `<span>${Math.round(r.km)} ק״מ מהבית</span>` : ""}<span>${people}</span></div>
      ${cross ? `<div class="crossed">${cross}</div>` : ""}</div><div class="slot">${x}${slot}</div></div>`;
  }).join("");
  const left = cs.cars.filter((c) => placed[c] == null);
  $("solve").disabled = left.length > 0;
  $("stageNote").textContent = selected ? `${selected}: לאיזו נסיעה?` : left.length ? "בחרו רכב" : "כל הרכבים במקום — סוגרים?";
  lot.select(selected);
  lot.mark(cs.cars.filter((c) => placed[c] != null));
}

// choosing a car: in the lot, or a chip in a clue
$("lot").addEventListener("click", (e) => { const id = lot.carAt(e.clientX, e.clientY); selectCar(id && id === selected ? null : id); });
function selectCar(id) { selected = id; render(); }
$("clues").addEventListener("click", (e) => {
  const li = e.target.closest(".clue"); if (!li) return;
  const chip = e.target.closest("b.car");
  if (chip) return selectCar(chip.textContent === selected ? null : chip.textContent);
  const i = +li.dataset.i; used.has(i) ? used.delete(i) : used.add(i); render();
});
$("page").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) { const row = e.target.closest(".ride"); if (row && selected && !Object.values(placed).includes(+row.dataset.r)) place(selected, +row.dataset.r); return; }
  if (b.dataset.place != null) { if (!selected) return toast("קודם בוחרים רכב בחניה"); place(selected, +b.dataset.place); }
  else if (b.dataset.unplace) { delete placed[b.dataset.unplace]; selected = b.dataset.unplace; render(); }
  else if (b.dataset.x != null) {
    const r = +b.dataset.x, list = crossed[r] ?? (crossed[r] = []);
    const k = list.indexOf(selected); k >= 0 ? list.splice(k, 1) : list.push(selected); render();
  }
});
function place(car, rideId) {
  placed[car] = rideId;
  // the next car still waiting, to keep the flow going
  selected = cs.cars.find((c) => placed[c] == null) ?? null;
  render();
}

$("solve").onclick = () => { $("confirm").hidden = false; };
$("confirmNo").onclick = () => { $("confirm").hidden = true; };
$("confirmYes").onclick = () => {
  $("confirm").hidden = true;
  const wrong = cs.cars.filter((c) => placed[c] !== cs.truth[c]);
  const ok = wrong.length === 0;
  const stars = ok ? Math.max(1, 3 - hints) : 0;
  // one chance: a real day is used up either way
  if (!cs.fake) { const s = store.get("solved", {}); s[`${cs.date}:${level}`] = ok ? stars : -1; store.set("solved", s); }
  selected = null; lot.select(null);
  $("stageNote").textContent = ok ? "הרכבים יוצאים לדרך…" : "התיק נסגר";
  $("solve").disabled = true;
  if (ok) lot.depart(cs.cars);
  setTimeout(() => { $("stamp").className = ok ? "stamp" : "stamp fail"; $("stampText").textContent = ok ? "נפתר!" : "לא נפתר"; $("stamp").hidden = false; }, ok ? 900 : 200);
  setTimeout(() => {
    $("stamp").hidden = true;
    $("doneTitle").textContent = ok ? "התיק נסגר!" : "התיק נסגר בלי פתרון";
    $("stars").innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? "" : "off"}">★</span>`).join("");
    $("doneText").textContent = ok ? (hints ? `${hints} ${hints > 1 ? "רמזים" : "רמז"}` : "בלי רמזים!") : `${wrong.length === 1 ? "רכב אחד" : `${wrong.length} רכבים`} לא היו במקום. היום הזה נסגר.`;
    $("realBox").innerHTML = (cs.fake ? `<b>תיק מומצא</b>` : `<b>כך זה היה באמת, ${esc(dayLabel(cs.date))}:</b>`) +
      [...cs.rides].map((r) => {
        const c = cs.cars.find((n) => cs.truth[n] === r.id);
        const mine = cs.cars.find((n) => placed[n] === r.id);
        return `<div><span>${carChip(c)} ← ${esc(r.dest)}${mine && mine !== c ? ` <span class="bad">(אצלכם: ${esc(mine)})</span>` : ""}</span><span class="hours">${hhmm(r.start)}–${hhmm(r.end)}</span></div>`;
      }).join("") +
      (cs.rides.some((r) => r.fake) ? `<div><small>חלק מהנסיעות הומצאו כדי שיהיה תיק</small></div>` : "");
    $("done").hidden = false;
  }, ok ? 3600 : 1600);
};

$("hintBtn").onclick = () => {
  if (!cs) return;
  const c = findHint(cs, placed);
  if (!c) return;
  hints++;
  // free the ride if another car sits on it, then place the hinted car
  for (const [k, v] of Object.entries(placed)) if (v === cs.truth[c] && k !== c) delete placed[k];
  placed[c] = cs.truth[c]; selected = null;
  toast(`רמז: ${c} נסעה ל${cs.rides.find((r) => r.id === cs.truth[c]).dest}`, 2200);
  render();
};

let toastTimer = 0;
function toast(msg, ms = 1800) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms); }

window.__det = { get cs() { return cs; }, start, solveAll: () => { for (const c of cs.cars) placed[c] = cs.truth[c]; render(); } };
