import { rebuildCase, fakeDay, hint as findHint, hhmm, LEVELS } from "./logic.js";
import { createDiorama, carColor, personColor } from "./clay.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const WEEKDAY = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const dayLabel = (date) => { const d = new Date(date + "T12:00:00Z"); return `יום ${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()}.${d.getUTCMonth() + 1}`; };
const LEVEL_LABEL = { easy: ["קל", "4 רכבים"], normal: ["בינוני", "5 אנשים"], hard: ["קשה", "4 רכבים + 4 אנשים"] };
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
  link: svg('<circle cx="8" cy="8" r="3"/><path d="M3 20c0-3 2-6 5-6s5 3 5 6"/><path d="M14 13h7M17 10v6" transform="rotate(45 17.5 13)"/>'),
};
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("det." + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem("det." + k, JSON.stringify(v)) };

let data = { days: [], cars: [], home: null };
let level = store.get("level", "normal");
let cs = null, placed = {}, crossed = {}, used = new Set(), selected = null, hints = 0;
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
  const all = data.days.flatMap((d) => d.rides);
  const places = [...new Map(all.map((r) => [r.dest, r])).values()];
  const people = [...new Set(all.map((r) => r.who).filter(Boolean))];
  start(fakeDay(Math.floor(Math.random() * 1e9), data.cars.length ? data.cars : ["ברונו", "חושי", "טוסיה", "מישל", "מריסה", "סילביה"], places, people));
};
$("back").onclick = showMenu;
$("howBtn").onclick = () => { $("how").hidden = false; };
$("howOk").onclick = () => { $("how").hidden = true; store.set("seenHow", true); };
$("toMenu").onclick = () => { $("done").hidden = true; showMenu(); };
$("nextCase").onclick = () => { $("done").hidden = true; (cs?.fake ? $("fakeCase") : $("realCase")).onclick(); };

// cases are searched in a worker (a hard one takes seconds on a phone); the page rebuilds it from the seed
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
let pending = null;
worker.onmessage = (e) => {
  const { day, seed } = pending ?? {};
  pending = null; $("loading").hidden = true;
  if (!e.data || !day) { toast("את היום הזה אי אפשר לפתור — נסו אחר"); return showMenu(); }
  cs = { ...rebuildCase(day, data.home, data.cars, level, seed, e.data.k, e.data.idx), fake: !!day.fake };
  placed = {}; crossed = {}; used = new Set(); selected = null; hints = 0;
  lot.setCars(cs.rides.map((r) => r.car)); lot.setPeople(people()); lot.select(null); lot.mark([]);
  $("caseName").textContent = cs.fake ? "תיק מומצא" : `התיק של ${dayLabel(cs.date)}`;
  $("caseSub").textContent = `${LEVEL_LABEL[level][0]} · ${cs.rides.length} נסיעות · ${cs.clues.length} ראיות`;
  document.body.classList.toggle("pp", cs.lv.cars && cs.lv.people);
  render();
  if (!store.get("seenHow", false)) $("how").hidden = false;
};
function start(day) {
  $("menu").hidden = true; $("loading").hidden = false;
  const seed = day.date + ":" + Math.floor(Math.random() * 1e6);
  pending = { day, seed };
  worker.postMessage({ day, home: data.home, cars: data.cars, level, seed });
}

// ---------- the case
const cars = () => cs.agents.filter((a) => a.kind === "car").map((a) => a.name);
const people = () => cs.agents.filter((a) => a.kind === "person").map((a) => a.name);
const kindOf = (name) => cs.agents.find((a) => a.name === name)?.kind;
function chip(name) {
  const k = kindOf(name);
  if (k === "person") return `<b class="who" style="--c:${personColor(people().indexOf(name))}">${esc(name)}</b>`;
  return `<b class="car" style="background:${carColor(name, cs.rides.findIndex((r) => r.car === name))}">${esc(name)}</b>`;
}
function clueHtml(cl) {
  // names become chips only as whole words (with a ב/ל/מ prefix at most)
  let t = esc(cl.text);
  const names = cs.agents.map((a) => a.name).sort((a, b) => b.length - a.length);
  names.forEach((name, i) => { t = t.replace(new RegExp(`(^|[\\s(בלמ])${esc(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[\\s,.:—)])`, "g"), (m, pre) => `${pre}\u0000${i}\u0000`); });
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => chip(names[+i]));
}
function render() {
  $("clues").innerHTML = cs.clues.map((cl, i) => `<li class="clue ${used.has(i) ? "used" : ""}" data-i="${i}"><span class="ic">${ICON[cl.kind] ?? ICON.alibi}</span><span class="tx">${clueHtml(cl)}</span></li>`).join("");
  const at = (kind, rideId) => cs.agents.find((a) => a.kind === kind && placed[a.name] === rideId)?.name;
  const selKind = selected && kindOf(selected);
  $("page").innerHTML = cs.rides.map((r) => {
    const peopleTxt = r.kids ? `${r.adults} מבוגרים + ${r.kids} ${r.kids > 1 ? "ילדים" : "ילד/ה"}` : r.people === 1 ? "נוסע/ת אחד/ת" : `${r.people} נוסעים`;
    const slotFor = (kind) => {
      const who = at(kind, r.id);
      if (who) return kind === "car" ? `<button class="car-chip" data-unplace="${esc(who)}" style="background:${carColor(who, cs.rides.findIndex((x) => x.car === who))}">${esc(who)}</button>`
        : `<button class="who-chip" data-unplace="${esc(who)}" style="--c:${personColor(people().indexOf(who))}">${esc(who)}</button>`;
      const target = selKind === kind;
      return `<button class="empty ${kind} ${target ? "target" : ""}" data-place="${r.id}" data-kind="${kind}">${target ? "כאן?" : kind === "car" ? "רכב?" : "מי?"}</button>`;
    };
    const slots = (cs.lv.people ? slotFor("person") : "") + (cs.lv.cars ? slotFor("car") : "");
    const x = selected && !at(selKind, r.id) ? `<button class="x ${crossed[r.id]?.includes(selected) ? "on" : ""}" data-x="${r.id}" aria-label="לא הנסיעה הזאת">✗</button>` : "";
    const cross = (crossed[r.id] ?? []).map((n) => `<i>${esc(n)}</i>`).join("");
    const knownCar = !cs.lv.cars ? `<span class="known">${esc(r.car)}</span>` : "";
    return `<div class="ride" data-r="${r.id}"><div class="what"><div class="top"><span class="dest">${esc(r.dest)}</span><span class="hours">${hhmm(r.start)}–${hhmm(r.end)}</span></div>
      <div class="meta">${knownCar}${r.km ? `<span>${Math.round(r.km)} ק״מ</span>` : ""}<span>${peopleTxt}</span></div>
      ${cross ? `<div class="crossed">${cross}</div>` : ""}</div><div class="slot">${x}${slots}</div></div>`;
  }).join("");
  const left = cs.agents.filter((a) => placed[a.name] == null);
  $("solve").disabled = left.length > 0;
  const pick = cs.lv.cars && cs.lv.people ? "בחרו רכב או אדם" : cs.lv.people ? "בחרו אדם" : "בחרו רכב";
  $("stageNote").textContent = selected ? `${selected}: לאיזו נסיעה?` : left.length ? pick : "כולם במקום — סוגרים?";
  lot.select(selected);
  lot.mark(cs.agents.filter((a) => placed[a.name] != null).map((a) => a.name));
}

// choosing a car: in the lot, or a chip in a clue
$("lot").addEventListener("click", (e) => {
  const h = lot.carAt(e.clientX, e.clientY);
  if (h && !kindOf(h.id)) return toast(`הרכב ידוע — מחפשים את האנשים`);
  selectCar(h && h.id === selected ? null : h?.id ?? null);
});
function selectCar(id) { selected = id; render(); }
$("clues").addEventListener("click", (e) => {
  const li = e.target.closest(".clue"); if (!li) return;
  const c = e.target.closest("b.car, b.who");
  if (c) return selectCar(c.textContent === selected ? null : c.textContent);
  const i = +li.dataset.i; used.has(i) ? used.delete(i) : used.add(i); render();
});
$("page").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) { const row = e.target.closest(".ride"); if (row && selected && !cs.agents.some((a) => a.kind === kindOf(selected) && placed[a.name] === +row.dataset.r)) place(selected, +row.dataset.r); return; }
  if (b.dataset.place != null) {
    if (!selected || kindOf(selected) !== b.dataset.kind) {
      // tapping an empty slot with nothing (or the other kind) selected picks the next one of that kind
      selected = cs.agents.find((a) => a.kind === b.dataset.kind && placed[a.name] == null)?.name ?? null;
      return render();
    }
    place(selected, +b.dataset.place);
  }
  else if (b.dataset.unplace) { delete placed[b.dataset.unplace]; selected = b.dataset.unplace; render(); }
  else if (b.dataset.x != null) {
    const r = +b.dataset.x, list = crossed[r] ?? (crossed[r] = []);
    const k = list.indexOf(selected); k >= 0 ? list.splice(k, 1) : list.push(selected); render();
  }
});
function place(car, rideId) {
  placed[car] = rideId;
  // the next of the same kind still waiting, to keep the flow going
  const k = kindOf(car);
  selected = cs.agents.find((a) => a.kind === k && placed[a.name] == null)?.name ?? cs.agents.find((a) => placed[a.name] == null)?.name ?? null;
  render();
}

$("solve").onclick = () => { $("confirm").hidden = false; };
$("confirmNo").onclick = () => { $("confirm").hidden = true; };
$("confirmYes").onclick = () => {
  $("confirm").hidden = true;
  const wrong = cs.agents.map((a) => a.name).filter((c) => placed[c] !== cs.truth[c]);
  const ok = wrong.length === 0;
  const stars = ok ? Math.max(1, 3 - hints) : 0;
  // one chance: a real day is used up either way
  if (!cs.fake) { const s = store.get("solved", {}); s[`${cs.date}:${level}`] = ok ? stars : -1; store.set("solved", s); }
  selected = null; lot.select(null);
  $("stageNote").textContent = ok ? "יוצאים לדרך…" : "התיק נסגר";
  $("solve").disabled = true;
  if (ok) lot.depart(cs.rides.map((r) => r.car));
  setTimeout(() => { $("stamp").className = ok ? "stamp" : "stamp fail"; $("stampText").textContent = ok ? "נפתר!" : "לא נפתר"; $("stamp").hidden = false; }, ok ? 900 : 200);
  setTimeout(() => {
    $("stamp").hidden = true;
    $("doneTitle").textContent = ok ? "התיק נסגר!" : "התיק נסגר בלי פתרון";
    $("stars").innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? "" : "off"}">★</span>`).join("");
    $("doneText").textContent = ok ? (hints ? `${hints} ${hints > 1 ? "רמזים" : "רמז"}` : "בלי רמזים!") : `${wrong.length === 1 ? "שם אחד" : `${wrong.length} שמות`} לא היו במקום. היום הזה נסגר.`;
    $("realBox").innerHTML = (cs.fake ? `<b>תיק מומצא</b>` : `<b>כך זה היה באמת, ${esc(dayLabel(cs.date))}:</b>`) +
      [...cs.rides].map((r) => {
        const wrongHere = cs.agents.filter((a) => placed[a.name] === r.id && cs.truth[a.name] !== r.id).map((a) => a.name);
        const names = [cs.lv.people ? chip(r.who) : esc(r.who ?? ""), cs.lv.cars ? chip(r.car) : esc(r.car)].filter(Boolean).join(" ");
        return `<div><span>${names} ← ${esc(r.dest)}${wrongHere.length ? ` <span class="bad">(אצלכם: ${wrongHere.map(esc).join(", ")})</span>` : ""}</span><span class="hours">${hhmm(r.start)}–${hhmm(r.end)}</span></div>`;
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
  toast(`רמז: ${c} — ${cs.rides.find((r) => r.id === cs.truth[c]).dest}`, 2200);
  render();
};

let toastTimer = 0;
function toast(msg, ms = 1800) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms); }

window.__det = { get cs() { return cs; }, start, solveAll: () => { for (const a of cs.agents) placed[a.name] = cs.truth[a.name]; render(); } };
