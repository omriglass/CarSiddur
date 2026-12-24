// The lesson: about a minute on the practice track, one thing at a time, each done once by the player. It also lets one try the
// three ways to steer. A lesson is an ordinary race with one patient rival, no traffic and no end.
import { ahead, newRace } from "../race/race.js";
import { CARS } from "../race/sim.js";
import { $, stage, store, ui } from "./page.js";
import { T, G, flagBy, useTrack } from "./game.js";
import { by, nameOfKey, STEERING, steerBy, steering } from "./input.js";
import { start } from "./rounds.js";
import { say } from "./messages.js";

const L = { on: false, step: 0, seen: {}, t: 0 };
export const LESSON = L;

/** Put something on the road, m metres before the car. */
const before = (m, d = 0) => T.on(G.me.s + m, d);
/** Which button, on what one plays with now. */
const right = () => (by.with === "touch" ? "בצד ימין" : `(${nameOfKey("drift")})`);

/** say = what to do; begin = what the lesson lays on the road; done = when it has been done; again = lay it once more when it was missed. */
const STEPS = [
  {
    title: "ההגה",
    say: () =>
      by.with === "touch"
        ? "בחרו איך לפנות ונסו: פעם ימינה, פעם שמאלה"
        : by.with === "pad"
          ? `${nameOfKey("gas")} גז, ${nameOfKey("brake")} בלם ורוורס, והמקל השמאלי הגה. נסו פעם ימינה, פעם שמאלה`
          : "W גז, S בלם ורוורס, A ו־D הגה. נסו פעם ימינה, פעם שמאלה",
    choose: true,
    done: ({ seen, me }) => {
      if (me.st > 0.55) seen.right = true;
      if (me.st < -0.55) seen.left = true;
      return seen.right && seen.left;
    },
    manual: true, // goes on when the player says so
  },
  {
    title: "קפיצה",
    say: () => `נגיעה קצרה ${right()}: קפיצה. לפניכם בור`,
    begin: () => hole(),
    done: ({ ev }) => ev.some((e) => e.e === "dodge" && e.why === "hole"),
    again: () => !G.race.hazards.some((h) => h.kind === "hole" && ahead(T, G.me.s, h.s) > -4) && hole(),
  },
  {
    title: "החלקה",
    say: () => `בפנייה: לחיצה ארוכה ${right()} ומחליקים. כשהכפתור נדלק משחררים, ומקבלים דחיפה`,
    done: ({ ev }) => ev.some((e) => e.e === "boost1" || e.e === "boost2"),
  },
  {
    title: "דלק",
    say: () =>
      by.with === "touch"
        ? "נגיעה במיכל הדלק: דחיפה חזקה. גם החלקות והתחמקויות ממלאות אותו"
        : `${nameOfKey("fuel")}: שורפים דלק. גם החלקות והתחמקויות ממלאות את המיכל`,
    begin: () => (G.me.fuel = 2),
    done: ({ ev }) => ev.some((e) => e.e === "nitro"),
    again: () => (G.me.fuel = Math.max(1, G.me.fuel)),
  },
  {
    title: "ארגזים",
    say: () =>
      by.with === "touch"
        ? "קיבלתם כדור בוץ. מכוונים אל הרכב שלפניכם ונוגעים בכפתור הפריט"
        : `קיבלתם כדור בוץ. מכוונים אל הרכב שלפניכם, ו־${nameOfKey("item")}`,
    begin: () => {
      G.me.item = "mud";
      G.me.roll = 0;
      rival(24);
    },
    done: ({ ev }) => ev.some((e) => e.e === "use"),
    again: () => (G.me.item ||= "mud"),
  },
  {
    title: "הדרך",
    say: () =>
      "חץ אדום: מהר מדי לפנייה. מחסום אדום־לבן: הכביש סגור. בשדה אפשר לנסוע, רק לאט. ובכיכר מותר משני הצדדים: החץ הכחול אומר לאן יוצאים",
    manual: true,
    done: () => true,
  },
];

const hole = () => {
  const at = before(38, Math.max(-5, Math.min(5, G.me.d))); // on the road, in the player's lane
  G.race.hazards.push({ ...at, kind: "hole", id: ++G.race.id, life: 20, age: 2, by: -1, seen: [] });
};
/** The rival drives a little ahead, at the player's pace. */
function rival(m) {
  const o = G.race.cars.find((c) => c !== G.me);
  if (!o) return;
  G.race.act.shift(o, ahead(T, o.s, G.me.s) + m, 0);
  o.v = G.me.v;
}

function paint() {
  const step = STEPS[L.step];
  const cards = Object.entries(STEERING)
    .map(
      ([k, w]) =>
        `<button data-way="${k}" class="${k === steering.way ? "sel" : ""}"><b>${w.he}</b><small>${w.how}</small></button>`,
    )
    .join("");
  const ready = step.manual && L.seen.ok;
  $("lesson").innerHTML =
    `<div class="card"><p><b>${L.step + 1}/${STEPS.length} · ${step.title}</b> ${step.say()}</p>` +
    (step.choose && by.with === "touch" ? `<div class="ways">${cards}</div>` : "") +
    `<div class="row"><button class="metal" data-go="skip">${L.step === STEPS.length - 1 ? "" : "דילוג על ההדרכה"}</button>` +
    `<button class="go" data-go="next" ${step.manual ? "" : 'style="display:none"'} ${ready ? "" : "disabled"}>${L.step === STEPS.length - 1 ? "למרוץ!" : "נוח לי, הלאה"}</button></div></div>`;
}

function go(n) {
  L.step = n;
  L.seen = {};
  L.t = 0;
  if (n >= STEPS.length) return leave(true);
  STEPS[n].begin?.();
  if (STEPS[n].done({ seen: L.seen, me: G.me, ev: [] })) L.seen.ok = true;
  paint();
}

/** After every step of the race. */
export function lesson(ev) {
  if (!L.on) return;
  const step = STEPS[L.step];
  const mine = ev.filter((e) => e.c === G.race.me);
  if (L.with !== by.with) {
    L.with = by.with; // another hand: other names of buttons
    paint();
  }
  L.t += 1 / 60;
  G.me.lap = Math.min(G.me.lap, 1); // it never ends
  if (G.me.prog > T.run * 0.98) for (const c of G.race.cars) c.prog -= T.run * 0.9;
  if (!L.seen.ok && step.done({ seen: L.seen, me: G.me, ev: mine })) {
    L.seen.ok = true;
    if (step.manual) return paint();
    say("יפה!", 900);
    L.next = 1.1;
  }
  if (L.next > 0 && (L.next -= 1 / 60) <= 0) return go(L.step + 1);
  if (!L.seen.ok && L.t > 3) step.again?.();
}

/** Begin the lesson; the practice track is always loaded. */
export async function startLesson() {
  ui.help(false);
  $("welcome").classList.remove("open");
  store.set("taught", 1);
  await useTrack("mat1");
  const rest = G.track;
  G.track = "mat1"; // start() would load the chosen one
  start(false);
  G.track = rest;
  const other = CARS.findIndex((c, i) => i !== G.car);
  G.race = newRace(T, { me: G.car, grid: [other, G.car], seed: 3, level: "easy" });
  G.race.boxes = [];
  G.race.cars.forEach((c) => {
    c.flag = c.bot ? flagBy(c.spec.flag) : G.flag;
    c.nick = c.bot ? "" : G.nick;
  });
  G.me = G.race.cars[G.race.me];
  G.me.fuel = 0;
  G.me.urea = null;
  G.prev = G.race.cars.map((c) => ({ ...c }));
  G.vis = G.race.cars.map(() => ({ spin: 0 }));
  G.count = 1.2;
  L.on = true;
  L.next = 0;
  stage.classList.add("lessonOn");
  go(0);
}
export function leave(race = false) {
  if (!L.on) return;
  L.on = false;
  stage.classList.remove("lessonOn");
  ui.menu();
  if (race) ui.go();
}
$("lesson").addEventListener("click", async (e) => {
  const way = e.target.closest("[data-way]")?.dataset.way;
  if (way) {
    const got = await steerBy(way);
    if (got !== way) say("הטלפון לא נותן גישה לחיישן ההטיה", 2500, true);
    L.seen = {};
    return paint();
  }
  const go2 = e.target.closest("[data-go]")?.dataset.go;
  if (go2 === "skip") leave();
  if (go2 === "next") go(L.step + 1);
});
