import { rumble } from "./pad.js";
import { damageBy } from "./damage.js";
import { POWERS } from "../race/powers.js";
import { RULES } from "../race/rules.js";
import { nameOf } from "../net/director.js";
import * as A from "../sound/audio.js";
import { $, stage, store } from "./page.js";
import { T, G } from "./game.js";
import { FILM } from "./services.js";
import { finish, glide } from "./rounds.js";
import { LESSON } from "./school.js";
import { burst, glitter, puff } from "./particles.js";
import { splat } from "./windscreen.js";

export function say(t, ms = 900, small = false) {
  const el = $("msg");
  const fresh = el.textContent !== t;
  el.textContent = el.dataset.t = t;
  el.className = small ? "small" : "";
  if (fresh && t)
    el.animate?.([{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: small ? 130 : 200, easing: "cubic-bezier(.16,.9,.25,1)" }); // prettier-ignore
  clearTimeout(say.t);
  say.t = setTimeout(() => ($("msg").textContent = ""), ms);
}
// Few words, because nobody reads while driving. NOW = what to do at this very moment, always shown. TEACH = how a thing works, shown the
// first two times on a phone and never again. JOY = the rare big moments. Everything else is told by sound, sparks and the tag over a car.
const NOW = {
  swarm: "קפיצה ×2!",
  hookedMe: "קפיצה ×2!",
  pickup: "לשלט הירוק!",
};
const TEACH = {
  hooked: "לחיצה שנייה כשהחבל זהוב",
  drum: "לעבור מעל כולן",
  poolStart: "להישאר צמודים",
  aim: "לחיצה שנייה כשהטבעת על מישהו",
  show: "כל תרגיל מוסיף פנינה: קפיצה, החלקה, עקיפה",
  rolled: "פנינים: קופצים מעליהן",
  trempStart: "לעבור צמוד לשול ולאסוף",
  fishStart: "מי שיזיז את ההגה יחטוף",
  matkotMe: "לקפוץ כשהכדור מגיע",
  wrong: "זה הדלק הלא נכון",
  wet: "רטוב",
  drop: "נזרק. היד פנויה לקופסה הבאה",
  hump: "פס האטה: קופצים מעליו",
  stairs: "מדרגות: קופצים לפני הראשונה",
};
const JOY = {
  dropoff: "תודה על הטרמפ!",
  pooled: "נסיעה משותפת!",
  solo: "סולו!",
  bouquet: "תפסת את הזר!",
  found: "הרכב האבוד!",
  perfect: "מושלם!",
  start: "זינוק!",
  filled: "מיכל מלא!",
  necklace: "מחרוזת שלמה!",
};
/** What is explained when it is used. */
const START = {
  pool: "poolStart",
  tremp: "trempStart",
  fish: "fishStart",
  vortex: "aim",
  barrage: "aim",
  pearls: "show",
};
const taught = store.get("words", {});
/** Something worth knowing, but only until it is known. */
function teach(key) {
  if ((taught[key] || 0) >= 2 || LESSON.on) return;
  taught[key] = (taught[key] || 0) + 1;
  store.set("words", taught);
  say(TEACH[key], 1500, true);
}
/** What the passenger thinks of it, once in a ride. */
const RIDER = {
  bump: ["לאט! יש לי ביצים בתיק", "זה הכביש? בטוח?"],
  boost2: ["וואו! עוד פעם!"],
  close: ["ראיתי את הלבן בעיניים שלו"],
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
  rolled: (n) => `${n} על הפנינים!`,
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
  rolled: "מחליק",
};
/** A line at the top about something you did to somebody. */
function feed(t, good = true) {
  const d = document.createElement("div");
  d.textContent = t;
  d.className = good ? "" : "bad";
  $("feed").prepend(d);
  while ($("feed").children.length > 1) $("feed").lastChild.remove();
  setTimeout(() => d.remove(), 1800);
}
const tagOn = (i, text, good) => {
  G.vis[i].tag = { text, t: 2.4, good };
};
/** The hitch-hiker has something to say about it. */
function remark(race, e, me) {
  const h = e.e in RIDER && race.tremps.find((o) => o.rider === me);
  if (!h || remark.id === h.id) return;
  remark.id = h.id;
  setTimeout(() => say(`"${pickOne(RIDER[e.e])}"`, 1200, true), 350);
}
/** Sparks, sounds and words for what has just happened. On a TV nobody in the race is "me". */
export function react(ev) {
  const R0 = G.race,
    me = G.tv || G.reel ? -1 : R0.me;
  for (const e of ev) {
    const c = R0.cars[e.c],
      mine = e.c === me,
      from = e.by >= 0 && e.by !== e.c ? R0.cars[e.by] : null,
      name = nameOf(c),
      kind = e.e === "hit" ? e.why : e.e;
    if (e.e.startsWith("boost") || e.e === "nitro")
      for (let i = 0; i < 8; i++) puff(c, 0.8, [1, 0.6, 0.24], 0.35, false, true);
    if (e.e === "star" && T.stars[e.k]) {
      const o = T.stars[e.k];
      glitter({ x: o.x, y: o.h, z: o.z }, mine ? 26 : 8, 2.6);
      if (mine) A.sfx.star();
    }
    if (e.e === "gate" && T.gates[e.k]) {
      const o = T.gates[e.k];
      glitter({ x: o.x, y: 1.3, z: o.z }, mine ? 18 : 5, 2.2);
      if (mine) A.sfx.gate(e.n);
    }
    if (e.e === "pad") {
      glitter(c, mine ? 14 : 4, 1.6);
      if (mine) A.sfx.boost1?.();
    }
    damageBy(e);
    if (e.e === "vault") {
      glitter(c, mine ? 50 : 12, 3);
      if (mine) {
        A.sfx.boost2();
        feed("בדיוק בזמן!");
      }
    }
    if (e.e === "hump" || e.e === "stairs") for (let i = 0; i < 6; i++) puff(c, 1, [0.6, 0.56, 0.5], 0.5);
    if (e.e === "hurdle") glitter(c, mine ? 18 : 5, 1.6);
    if (e.e === "touch") {
      burst(c.x, 0.4, c.z, 14, [1, 0.85, 0.4], true);
      glitter(c, mine ? 40 : 10, 3.4);
      if (mine) {
        G.shake = 0.28;
        A.sfx.land();
      }
    }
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
    if (e.e === "pooled" && e.k === me) say(JOY.pooled, 1000, true);
    if (e.e === "hooked" && e.k === me) say(NOW.hookedMe, 1200, true);
    if (e.e === "perfect") burst(c.x, 1, c.z, 44, [0.6, 0.9, 1], true);
    if (e.e === "bush") burst(c.x, 0.7, c.z, 16, [0.2, 0.3, 0.12]);
    if (e.e === "start") for (let i = 0; i < 10; i++) puff(c, 1, [0.8, 0.8, 0.78], 0.7);
    if (e.e === "pearl") burst(c.x, 1.7, c.z, mine ? 16 : 6, [1, 0.88, 0.92], true);
    if (e.e === "necklace") burst(c.x, 1.2, c.z, 60, [1, 0.85, 0.9], true);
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
    if (kind in TAG && !(e.e === "swap" && e.by === e.c)) {
      if (G.tv || FILM.on || e.by === me) tagOn(e.c, TAG[kind], e.by === me); // only what you did yourself
    }
    if (e.by === me && !mine) {
      if (kind in MINE) feed(MINE[kind](name));
      if (kind in MINE) A.sfx.score();
    }
    if (e.e === "sling") for (let i = 0; i < 6; i++) puff(c, 0.8, [0.45, 0.6, 0.75], 0.4, false, true);
    if ((G.tv || FILM.on) && from && kind in TAG)
      (G.tv ? feed : FILM.feed)(`${name}: ${TAG[kind]} מאת ${nameOf(from)}`);
    if (G.tv && e.c === G.tv.focus()) A.sfx[e.e]?.(e);
    if (!mine) continue;
    A.sfx[e.e]?.(e);
    if (/^(boost[12]|nitro|pad|sling)$/.test(e.e)) rumble(0.3, 220);
    if (e.e === "lap" && !LESSON.on) say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e.e === "finish") {
      say("סיום!", 1300);
      if (T.open) stage.classList.add("home");
      finish();
    }
    if (e.e === "hump" || e.e === "stairs") G.shake = Math.max(G.shake, 0.3);
    if (e.e === "bump" || (e.e === "knock" && e.f > 6)) {
      G.shake = Math.max(G.shake, 0.22);
      navigator.vibrate?.(20);
      rumble(0.45, 130);
    }
    if (e.e === "hit") {
      G.shake = e.soft ? 0.25 : 0.4;
      navigator.vibrate?.(e.soft ? 30 : 60);
      rumble(e.soft ? 0.5 : 1, e.soft ? 160 : 320);
    }
    if (e.e in NOW) say(NOW[e.e], 1200, true);
    else if (e.e in JOY) say(JOY[e.e], 1000, true);
    else if (e.e in TEACH) teach(e.e);
    if (e.e === "use" && e.item in START) teach(START[e.item]);
    remark(R0, e, me);
    if (e.e === "judged") say(e.n >= RULES.judges.great ? `${e.n}!` : String(e.n), 900, e.n < RULES.judges.great);
    if (e.e === "bowled") say(e.n >= 10 ? "סטרייק!" : `${e.n}`, 1000, e.n < 10);
    if (e.e === "ticket") G.flash = 1;
    if (e.e === "back") {
      G.flash = 0.7;
      G.cam.a = c.th;
    }
    if (e.e === "drop") {
      puff(c, 0.7, [0.8, 0.8, 0.78], 0.5);
      A.sfx.land();
    }
    if (e.e === "use" && e.item in POWERS) A.sfx.power?.();
    if (e.e === "mud") splat();
  }
}
