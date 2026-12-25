// The driving school on the page: Tzvika says a word, then every station is driven on rails (time stands still until the right button is pressed) and once more alone; at the end there is
// a licence, with a stamp for every lesson. What the stations are and when they are passed: story/school.js. It is never needed for anything: the story goes on without it.
import { CARS } from "../race/sim.js";
import {
  LESSONS,
  alone,
  guide,
  lessonOf,
  others,
  pupil,
  rail,
  stage as setStage,
  starsFor,
  verdict,
} from "../story/school.js";
import { PEOPLE } from "../story/data.js";
import { face } from "../story/faces.js";
import * as A from "../sound/audio.js";
import { $, pic, stage, store, touch, ui } from "./page.js";
import { G, T, WORLDS, flagBy, trackId, useTrack } from "./game.js";
import { by, nameOfKey, press, readInput, STEERING, steerBy, steering, wakeTilt } from "./input.js";
import { CAREER, earn, modsOf, save } from "./career.js";
import { clearDamage } from "./damage.js";
import { clearMarks } from "./particles.js";
import { forget } from "./replay.js";
import { buildGauge, hud } from "./hud.js";
import { setMode, sweep } from "./rounds.js";
import { say } from "./messages.js";

const L = { on: false, rate: 1, still: false, phase: "", k: 0, mode: "show", missed: 0, fails: 0, clock: 0 };
export const LESSON = L;
const done = () => (CAREER.school ||= {});
const PRAISE = ["יפה!", "בדיוק!", "ככה!", "מצוין!"];

/** then = where to go afterwards (a race that waited); without it, to the map of the story. */
export function startLesson(id = "basic", then = null) {
  store.set("taught", 1);
  document.querySelectorAll(".sheet.open").forEach((e) => e.classList.remove("open"));
  Object.assign(L, { les: lessonOf(id), then, missed: 0, on: false });
  const road = L.les.track || "mat1";
  useTrack(road).catch(() => {}); // while he talks
  setMode("story");
  ui.speak(L.les.intro, async () => {
    const wait = road !== trackId && !WORLDS.has(road);
    if (wait) await window.splash?.on(ui.shortName?.(road));
    try {
      await useTrack(road, false, false, true);
    } catch {
      say("המסלול לא נטען. כדאי לרענן", 4000, true);
    } finally {
      window.splash?.off();
    }
    if (trackId !== road) return ui.openStory();
    $("talk").classList.remove("open");
    L.on = true;
    run(0, "show");
  });
}

/** One station, on rails or alone. */
function run(k, mode) {
  const st = L.les.stations[k];
  if (k !== L.k || !L.st) L.fails = 0;
  if (st.alone) mode = "alone";
  const o = setStage(T, st, G.car, mode === "show", modsOf(G.car));
  Object.assign(L, {
    k,
    st,
    o,
    mode,
    phase: "run",
    still: false,
    why: "",
    got: "",
    rate: 1,
    clock: 0,
    calm: st.grid ? 0 : 1.5,
  });
  if (st.choose && touch && !L.fails) L.phase = "choose";
  Object.assign(G, { solo: false, net: false, tale: null, race: o.R, me: o.c, ghost: null });
  for (const c of o.R.cars) {
    c.flag = c === o.c ? G.flag : flagBy(c.spec.flag);
    c.nick = c === o.c ? G.nick : "";
  }
  G.vis = o.R.cars.map(() => ({ spin: 0 }));
  G.prev = o.R.cars.map((c) => ({ ...c }));
  clearDamage();
  forget();
  clearMarks();
  G.was.clear();
  const fresh = { rec: [], n: 0, acc: 0, parts: [], smoke: 0, flash: 0, shake: 0, ended: false, warn: null };
  Object.assign(G, fresh, st.grid ? { count: 3.2, lastCount: 4 } : { count: 0, lastCount: 0 });
  G.cam.a = o.c.th;
  o.c.held = true; // a button that is still down from before is no new press
  o.down = true;
  press.item = press.fuel = false;
  buildGauge(o.c.spec.fuel);
  if (G.mode !== "race") setMode("race");
  else sweep();
  wakeTilt();
  $("feed").textContent = "";
  say("", 0);
  G.shown = {};
  paint();
  hud();
}

/** Before every step: does time stand still? If not, L.q is what the car gets. */
export function stands() {
  if (L.phase === "choose") return true;
  const { o, st } = L;
  const input = readInput();
  press.item = press.fuel = false;
  others(o);
  if (L.phase !== "run")
    L.q = { steer: rail(T, o.c, st.lane ? st.lane(o) : 0), drift: false }; // it is over: the car goes on by itself
  else if (L.mode === "alone") L.q = G.auto ? pupil(st, o) : alone(st, o, input);
  else L.q = guide(st, o, input);
  return !L.q;
}
/** After every step. */
export function lesson(ev) {
  if (!L.on || L.phase !== "run") return;
  const r = verdict(L.st, L.o, ev);
  const got = String(L.o.got || L.o.gate || "");
  if (got !== L.got) {
    L.got = got;
    A.sfx.star?.();
    paint();
  }
  if (r === undefined) return;
  if (r === true) {
    L.phase = "good";
    L.clock = L.st.glow?.(L.o) || 1.25;
    A.sfx.score?.();
    say(L.mode === "show" ? "ועכשיו לבד" : PRAISE[(L.k + L.missed) % PRAISE.length], L.clock * 1000, L.mode === "show");
  } else {
    L.phase = "bad";
    L.clock = 1.7;
    L.why = r;
    if (L.mode === "alone") {
      L.missed++;
      L.fails++;
    }
    A.sfx.no?.();
  }
  paint();
}
function next() {
  const { k, mode, phase, fails, les } = L;
  if (phase === "bad") return run(k, mode === "show" || fails % 3 === 0 ? "show" : "alone"); // after three times he shows it again
  if (mode === "show") return run(k, "alone");
  onward();
}
const onward = () => (L.k + 1 < L.les.stations.length ? run(L.k + 1, "show") : finish());

/** Once per picture. */
export function schoolFrame(dt) {
  const { o } = L;
  const slow = L.phase === "run" && L.mode === "show" && o.due > 0;
  if (L.phase === "run") L.calm = Math.max(0, L.calm - dt); // a slow beginning, to read what it is about
  L.rate = slow ? 0.22 : L.phase === "bad" ? 0.4 : 1 - 0.75 * Math.min(1, L.calm * 2);
  L.still = L.phase === "run" && L.mode === "show" && !!o.cue;
  if (L.clock > 0 && (L.clock -= dt) <= 0) return next();
  const cue = L.still ? o.cue : null;
  const key = cue ? `${cue.b}|${cue.how}|${cue.side || 0}|${cue.word}|${by.with}` : "";
  if (key === L.shown) return;
  L.shown = key;
  stage.dataset.cue = cue?.b || "";
  stage.dataset.how = cue?.how || "";
  const word = cue && (cue.word || (cue.side > 0 ? "ימינה" : "שמאלה"));
  const arrow = cue?.b === "steer" ? (cue.side ? (cue.side > 0 ? "→" : "←") : "↔") : "";
  const name = cue && by.with !== "touch" && (cue.b === "steer" ? "" : nameOfKey(cue.b));
  $("cue").innerHTML = cue ? `<b>${word}</b>${arrow ? `<i>${arrow}</i>` : name ? `<kbd>${name}</kbd>` : ""}` : "";
}

const text = (v) => (typeof v === "function" ? v(L.o.c) : v);
function paint() {
  const { les, st, k, mode, phase, o } = L;
  const mood = phase === "bad" ? "shock" : phase === "good" ? "happy" : "smug";
  const ways = Object.entries(STEERING).map(([id, w]) => `<button data-way="${id}" class="${id === steering.way ? "sel" : ""}"><b>${w.he}</b><small>${w.how}</small></button>`); // prettier-ignore
  const marks = st.marks?.map((t, i) => `<span class="${o.got?.[i] ? "on" : ""}">${t}</span>`).join("");
  $("lesson").innerHTML =
    `<div class="card"><i class="coach">${face(PEOPLE.zvika.face, mood, 62)}</i><div class="words"><h3>${text(st.title)}<small>${mode === "show" ? "ביחד" : st.alone ? "" : "לבד"}</small></h3><p class="${L.why ? "why" : ""}">${L.why || text(st.say)}</p>${marks ? `<div class="marks">${marks}</div>` : ""}</div><div class="dots">${les.stations.map((_, i) => `<i class="${i < k ? "on" : i === k ? "now" : ""}"></i>`).join("")}</div>` +
    (L.fails > 3 ? `<button class="alt" data-go="on">הלאה</button>` : "") +
    `</div>${phase === "choose" ? `<div class="pickway"><div class="ways">${ways.join("")}</div><button class="go" data-go="ready">קדימה</button></div>` : ""}<div id="cue"></div>`; // prettier-ignore
  L.shown = "";
  stage.dataset.cue = "";
  stage.dataset.pick = phase === "choose" ? 1 : "";
}
$("lesson").addEventListener("click", async (e) => {
  const way = e.target.closest("[data-way]")?.dataset.way;
  if (way) {
    if ((await steerBy(way)) !== way) say("הטלפון לא נותן גישה לחיישן ההטיה", 2500, true);
    return paint();
  }
  const act = e.target.closest("[data-go]")?.dataset.go;
  if (act === "ready") {
    L.phase = "run";
    paint();
  }
  if (act === "on") {
    L.missed += 2;
    onward();
  }
});

function close() {
  L.on = false;
  L.st = null;
  L.clock = 0;
  stage.dataset.cue = stage.dataset.pick = "";
  stage.classList.remove("lessonOn");
  $("lesson").innerHTML = "";
}
/** Out of a lesson before it is over: nothing is lost. */
export function leave() {
  if (!L.on) return;
  close();
  ui.openStory();
}
function finish() {
  const { les, missed } = L;
  const stars = starsFor(missed);
  const first = !done()[les.id];
  close();
  done()[les.id] = Math.max(stars, done()[les.id] || 0);
  save();
  if (first) earn(les.pay);
  licence({ les, stars, pay: first ? les.pay : 0 });
}

// ---------- the licence ----------
const STAR = '<svg viewBox="0 0 24 24"><path d="m12 1.800 3.100 6.700 7.300.900-5.400 5 1.400 7.200L12 18l-6.400 3.600 1.400-7.200-5.400-5 7.300-.900z"/></svg>'; // prettier-ignore
/** A number that is always the same for the same name. */
const numberOf = (nick) => String([...(nick || "פפו")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9e6, 71) + 1e6).replace(/(\d{2})(\d{3})/, "$1-$2-"); // prettier-ignore
export function licence(now = null) {
  setMode("story");
  ui.table(1.25);
  const has = done();
  const all = LESSONS.every((l) => has[l.id]);
  const best = Math.min(3, ...LESSONS.filter((l) => has[l.id]).map((l) => has[l.id]));
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  const talk = $("talk");
  talk.classList.add("open");
  talk.innerHTML = `<div class="licence ${all ? "gold" : ""}"><header><b>${has.basic ? "רישיון לסידור" : "רישיון זמני"}</b><small>מוסך צביקה</small></header><dl>${row("שם", "<em></em>")}${row("רכב", CARS[G.car].name)}${row("מספר", `<bdi dir="ltr">${numberOf(G.nick)}</bdi>`)}${row("דרגה", `<span class="stars">${[1, 2, 3].map((n) => `<i class="${n <= best ? "on" : ""}">${STAR}</i>`).join("")}</span>`)}</dl><div class="stamps">${LESSONS.map((l) => `<span class="${has[l.id] ? "on" : ""} ${now?.les === l ? "new" : ""}">${pic(l.icon)}<small>${l.name}</small></span>`).join("")}</div><p>בתוקף עד שמישהו אחר צריך את הרכב</p></div><div class="licAct">${now?.pay ? `<span class="money"><i>₪</i><b>+${now.pay}</b></span>` : ""}${now ? `<button class="alt" data-lic="again">שוב</button>` : ""}<button class="go" data-lic="on">${L.then ? "למרוץ!" : "המשך"}</button></div>`; // prettier-ignore
  talk.querySelector("dd em").textContent = G.nick || "בלי שם";
  if (now) A.sfx.fanfare?.();
}
$("talk").addEventListener("click", (e) => {
  const act = e.target.closest("[data-lic]")?.dataset.lic;
  if (!act) return;
  if (act === "again") return startLesson(L.les.id, L.then);
  const { then } = L;
  L.then = null;
  if (then) then();
  else ui.openStory();
});
Object.assign(ui, { school: startLesson, licence, schooled: () => done() });
