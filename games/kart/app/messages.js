import { POWERS } from "../race/powers.js";
import { RULES } from "../race/rules.js";
import { nameOf } from "../net/director.js";
import * as A from "../sound/audio.js";
import { $, stage } from "./page.js";
import { T, G } from "./game.js";
import { FILM } from "./services.js";
import { finish, glide } from "./rounds.js";
import { burst, puff } from "./particles.js";
import { splat } from "./windscreen.js";

export function say(t, ms = 900, small = false) {
  $("msg").textContent = t;
  $("msg").className = small ? "small" : "";
  clearTimeout(say.t);
  say.t = setTimeout(() => ($("msg").textContent = ""), ms);
}
// what is written when something happens to you, and when something of yours happens to another car
const WHY = {
  hole: "נפלת לבור!",
  tractor: "נתקעת בפקק!",
  train: "הרכבת העיפה אותך!",
  rocket: "רקטה פגעה בך!",
  quake: "גל ההדף העיף אותך!",
  stomp: "נחתו עליך!",
  back: "חטפת בחזרה!",
  traffic: "תנועה רגילה לא זזה הצידה!",
  works: "עבודות בכביש!",
  herd: "פרה! היא בזכות קדימה",
  matkot: "פספסת את הכדור!",
  fish: "זזת! הדג ראה",
  drums: "סולו דרבוקות העיף אותך!",
};
/** What the passenger thinks of it. */
const RIDER = {
  bump: ["לאט! יש לי ביצים בתיק", "זה הכביש? בטוח?", "אמא שלי מחכה לי"],
  boost2: ["וואו! עוד פעם!", "אצלנו נוסעים אחרת"],
  close: ["אני יורד/ת. לא, ממשיכים!", "ראיתי את הלבן בעיניים שלו"],
  hop: ["הבטן שלי נשארה למטה"],
};
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const MINE = {
  mud: (n) => `בוץ על ${n}!`,
  hole: (n) => `${n} בבור שלך!`,
  tractor: (n) => `${n} בפקק שלך!`,
  train: (n) => `הרכבת פגעה: ${n}!`,
  rocket: (n) => `הרקטה פגעה: ${n}!`,
  quake: (n) => `${n} באוויר!`,
  stomp: (n) => `נחתת על ${n}!`,
  swarm: (n) => `ברונו קטן תפס את ${n}!`,
  eaten: (n) => `${n} יצא מתא המטען!`,
  back: (n) => `חזר אל ${n}!`,
  ticket: (n) => `דוח ל${n}!`,
  herd: (n) => `${n} פגש/ה פרה!`,
  wet: (n) => `${n} על הרטוב!`,
  sip: (n) => `דלק מ${n}, תודה!`,
  swap: (n) => `התחלפת עם ${n}`,
  matkot: (n) => `${n} פספס/ה! הנקודה שלך`,
  fish: (n) => `הדג תפס את ${n}!`,
  drums: (n) => `הסולו העיף את ${n}!`,
};
const TAG = {
  mud: "בוץ",
  hole: "בור",
  tractor: "פקק",
  train: "רכבת",
  rocket: "פגיעה",
  quake: "הדף",
  stomp: "נחיתה",
  swarm: "נתפס",
  eaten: "נשאב",
  back: "בומרנג",
  ticket: "דוח",
  herd: "פרה",
  wet: "מחליק",
  swap: "החלפה",
  matkot: "פספוס",
  fish: "סטירה",
  drums: "סולו",
};
/** A line at the top about something you did to somebody. */
function feed(t, good = true) {
  const d = document.createElement("div");
  d.textContent = t;
  d.className = good ? "" : "bad";
  $("feed").prepend(d);
  while ($("feed").children.length > 3) $("feed").lastChild.remove();
  setTimeout(() => d.remove(), 3200);
}
const tagOn = (i, text, good) => {
  G.vis[i].tag = { text, t: 2.4, good };
};
/** The hitch-hiker comments, now and then. */
function remark(race, e, me) {
  if (!(e.e in RIDER) || G.t - (remark.t || -9) < 4 || !race.tremps.some((h) => h.rider === me)) return;
  remark.t = G.t;
  setTimeout(() => say(`"${pickOne(RIDER[e.e])}"`, 1300, true), 350);
}
/** Sparks, sounds and words for what has just happened. On a TV nobody in the race is "me". */
export function react(ev) {
  const R0 = G.race,
    me = G.tv ? -1 : R0.me;
  for (const e of ev) {
    const c = R0.cars[e.c],
      mine = e.c === me,
      from = e.by >= 0 && e.by !== e.c ? R0.cars[e.by] : null,
      name = nameOf(c),
      kind = e.e === "hit" ? e.why : e.e;
    if (e.e.startsWith("boost") || e.e === "nitro")
      for (let i = 0; i < 8; i++) puff(c, 0.8, [1, 0.6, 0.24], 0.35, false, true);
    if (e.e === "wrong") for (let i = 0; i < 8; i++) puff(c, 1.3, [0.2, 0.2, 0.2], 0.9);
    if (e.e === "box") burst(e.x, 0.9, e.z, e.gold ? 40 : 9, e.gold ? [1, 0.8, 0.3] : [0.55, 0.4, 0.24], e.gold);
    if (e.e === "knock" && e.x !== undefined) burst(e.x, 0.6, e.z, Math.min(40, 8 + e.f * 2), [1, 0.75, 0.35], true);
    if (e.e === "bump")
      burst(
        c.x + Math.cos(c.th) * Math.sign(-c.d) * 0.9,
        0.6,
        c.z - Math.sin(c.th) * Math.sign(-c.d) * 0.9,
        34,
        [1, 0.75, 0.35],
        true,
      );
    if (e.e === "boom") {
      burst(
        e.x,
        1,
        e.z,
        e.kind === "rocket" ? 44 : 22,
        e.kind === "rocket" ? [1, 0.6, 0.2] : [0.27, 0.18, 0.1],
        e.kind === "rocket",
      );
      if (e.kind === "rocket")
        for (let i = 0; i < 9; i++)
          G.parts.push({
            x: e.x,
            y: 1,
            z: e.z,
            vx: (Math.random() - 0.5) * 6,
            vy: 1 + Math.random() * 4,
            vz: (Math.random() - 0.5) * 6,
            t: 1,
            life: 1,
            s: 1.9,
            tint: [0.16, 0.15, 0.15],
          });
    }
    if (e.e === "pin") burst(e.x, 0.9, e.z, 16, [0.85, 0.68, 0.32]);
    if (e.e === "drum") burst(e.x, 1, e.z, 12, [1, 0.8, 0.3], true);
    if (e.e === "solo") burst(c.x, 0.5, c.z, 50, [1, 0.7, 0.3], true);
    if (e.e === "bouquet") burst(c.x, 1.6, c.z, 40, [1, 0.55, 0.7]);
    if (e.e === "found" || e.e === "dropoff" || e.e === "pooled") burst(c.x, 1.2, c.z, 40, [0.5, 1, 0.7], true);
    if (e.e === "washed") burst(c.x, 1.2, c.z, 30, [0.8, 0.9, 1]);
    if (e.e === "pooled" && e.k === me) say("נסיעה משותפת! מיכל מלא לשניכם", 1300, true);
    if (e.e === "pickup" && e.by === me && !mine) feed(`${name} לקח/ה לך את הטרמפ!`, false);
    if (e.e === "hooked" && e.k === me) say("קשרו אליך חבל! שתי קפיצות מנתקות", 1500, true);
    if (e.e === "perfect") burst(c.x, 1, c.z, 44, [0.6, 0.9, 1], true);
    if (e.e === "use" && e.item === "slowmo")
      feed(e.c === me ? "כולם בהילוך איטי!" : `${name} האט/ה את הזמן`, e.c === me);
    if (e.e === "bush") burst(c.x, 0.7, c.z, 16, [0.2, 0.3, 0.12]);
    if (e.e === "start") for (let i = 0; i < 10; i++) puff(c, 1, [0.8, 0.8, 0.78], 0.7);
    if (e.e === "toll") burst(e.x, 5, e.z, 22, [0.9, 0.7, 1], true);
    if (e.e === "back") G.prev[e.c] = { ...c };
    if (e.e === "warp" || e.e === "eaten") {
      const gold = e.e === "warp" ? [1, 0.6, 0.2] : [0.65, 0.35, 1];
      G.prev[e.c] = { ...c };
      burst(e.from.x, 1.2, e.from.z, 46, gold, true);
      if (!c.inside) burst(c.x, 1.2, c.z, 46, gold, true);
      if (mine) {
        G.cam.a = c.th;
        G.flash = 0.5;
      }
    }
    if (e.e === "land") {
      burst(e.x, 0.3, e.z, 60, [0.5, 1, 0.35], true);
      burst(e.x, 0.3, e.z, 30, [0.3, 0.28, 0.25]);
      const q = Math.hypot(e.x - G.me.x, e.z - G.me.z);
      if (q < 70) G.shake = Math.max(G.shake, 0.7 * (1 - q / 80));
    }
    if (e.e === "down") burst(e.x, 0.3, e.z, 30, [0.75, 0.5, 1], true);
    if (e.e === "shaken") burst(c.x, 1, c.z, 14, [1, 0.95, 0.8], true);
    if (e.e === "out") burst(e.x, 0.5, e.z, 34, [0.65, 0.35, 1], true);
    if (e.e === "swap") {
      G.vis[e.c].glide = glide(G.prev[e.c], c, e.by === e.c ? 1 : -1);
      G.prev[e.c] = { ...c };
      burst(c.x, 1, c.z, 40, [0.55, 0.85, 1], true);
    }
    // who was hurt, by whom: over the car itself, and in words when it is yours
    if (kind in TAG && !(e.e === "swap" && e.by === e.c)) tagOn(e.c, TAG[kind], e.by === me);
    if (e.by === me && !mine) {
      if (kind in MINE) feed(MINE[kind](name));
      else if (e.e === "dodge") feed(`בקפיצה מעל: ${name}`, false);
      else if (e.e === "saved" || e.e === "perfect")
        feed(e.back ? `${name} החזיר/ה לך את זה!` : `נעצר במגן: ${name}`, false);
      if (kind in MINE) A.sfx.score();
    }
    if (e.e === "sling") for (let i = 0; i < 10; i++) puff(c, 1.1, [0.75, 0.9, 1], 0.4, false, true);
    if (e.e === "close" && mine) say("שנייה משם!", 600, true);
    if (mine && from && kind in TAG) feed(`${TAG[kind]} מאת ${nameOf(from)}`, false);
    if ((G.tv || FILM.on) && from && kind in TAG)
      (G.tv ? feed : FILM.feed)(`${name}: ${TAG[kind]} מאת ${nameOf(from)}`);
    if (G.tv && e.c === G.tv.focus()) A.sfx[e.e]?.(e);
    if (!mine) continue;
    A.sfx[e.e]?.(e);
    if (e.e === "lap") say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e.e === "finish") {
      say("סיום!", 1300);
      if (T.open) stage.classList.add("home");
      finish();
    }
    if (e.e === "bump" || (e.e === "knock" && e.f > 6)) {
      G.shake = Math.max(G.shake, 0.22);
      navigator.vibrate?.(20);
    }
    if (e.e === "hit") {
      G.shake = 0.45;
      navigator.vibrate?.(60);
      say(WHY[e.why], 1100, true);
    }
    if (e.e === "saved") say("המגן עצר את זה", 1000, true);
    if (e.e === "perfect") say("תזמון מושלם! חזר לשולח", 1200, true);
    if (e.e === "dodge") say("התחמקות יפה!", 800, true);
    remark(R0, e, me);
    if (e.e === "volley") say(e.n > 2 ? `${e.n} חבטות! מהר יותר…` : "החזרת!", 700, true);
    if (e.e === "froze") say("לא זזת. הדג עובר הלאה", 1100, true);
    if (e.e === "drum") say(["דום!", "טק!", "דום־טק!", "דום־טקה־טק!", "סולו!"][Math.min(4, e.n - 1)], 420, true);
    if (e.e === "offbeat") say("יצאת מהקצב", 700, true);
    if (e.e === "pickup") say("עלה/תה טרמפ! צמוד לשלט הירוק בצד השני", 1700, true);
    if (e.e === "dropoff") say("תודה על הטרמפ! מיכל מלא וכוח זהוב", 1500, true);
    if (e.e === "bail") say(e.hurt ? "הטרמפ קפץ מהרכב. מובן" : "עברת את התחנה של הטרמפ!", 1300, true);
    if (e.e === "hooked") say("תפסת! לחיצה נוספת כשהחבל זהוב", 1400, true);
    if (e.e === "slipped") say("החבל החליק", 800, true);
    if (e.e === "cut") say("ניתקת את החבל!", 900, true);
    if (e.e === "fling") say(e.good ? "קלע מושלם!" : "מוקדם מדי", 800, true);
    if (e.e === "pooled") say("נסיעה משותפת! מיכל מלא לשניכם", 1300, true);
    if (e.e === "parted") say("נפרדתם. לא נורא", 800, true);
    if (e.e === "judged")
      say(
        e.n >= RULES.judges.great
          ? `${e.n}! הפנסיונרים קמו על הרגליים`
          : e.n >= RULES.judges.good
            ? `${e.n}. "לא רע, לא רע"`
            : `${e.n}. "בזמננו ידעו להחליק"`,
        1300,
        true,
      );
    if (e.e === "bowled") say(e.n >= 10 ? "סטרייק!!! מיכל מלא" : `${e.n} בובות קש`, 1200, true);
    if (e.e === "washed") say("שטיפה חינם!", 900, true);
    if (e.e === "bouquet") say("תפסת את הזר! מזל טוב", 1500, true);
    if (e.e === "found") say("מצאת את הרכב שלא הוחזר לסידור!", 2200, true);
    if (e.e === "ticket") {
      G.flash = 1;
      say(`דוח! ${Math.round(e.v * 3.6)} קמ״ש`, 1300, true);
    }
    if (e.e === "escaped") say("ברחת מהניידת!", 1000, true);
    if (e.e === "wet") say("רטוב! לא לשבור את ההגה", 1000, true);
    if (e.e === "start") say("זינוק מושלם!", 1000, true);
    if (e.e === "toll") say("אגרה שולמה!", 500, true);
    if (e.e === "back") {
      G.flash = 0.7;
      G.cam.a = c.th;
      say("חזרה לכביש", 900, true);
    }
    if (e.e === "use" && e.item in POWERS) {
      say(POWERS[e.item], 900, true);
      A.sfx.power?.();
    }
    if (e.e === "swarm") say("ברונו קטן נתלה עליך: שתי קפיצות!", 1600, true);
    if (e.e === "slowed") say("הילוך איטי…", 1300, true);
    if (e.e === "eaten") say(e.home ? "יצאת מתא המטען של ריטה!" : "נשאבת!", 1400, true);
    if (e.e === "warp") say("קיצור דרך!", 900, true);
    if (e.e === "shaken") say("השתחררת!", 700, true);
    if (e.e === "wrong")
      say(c.spec.fuel === "diesel" ? "זה בנזין! הרכב על סולר" : "זה סולר! הרכב על בנזין", 1300, true);
    if (e.e === "smoke") say(e.level === 2 ? "נגמרה האוריאה" : "האוריאה עומדת להיגמר", 1300, true);
    if (e.e === "mud") splat();
    if (e.e === "swap") {
      if (e.by !== me) say("החליפו איתך!", 1000, true);
    }
  }
}
