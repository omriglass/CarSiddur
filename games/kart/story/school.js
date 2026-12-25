// Tzvika's driving school: a short licence before the story and one more lesson for every chapter, each of a few stations. Pure code: the page is in app/school.js, and
// school.test.mjs drives every station with every car.
// A station is driven twice. First on rails (show): the car steers itself, and at the moment that matters time stands still until the right button is pressed (a cue). Then the same
// again alone: the player drives, and it is done or not done, with one short reason.
import { RULES, ahead, highY, newRace } from "../race/race.js";
import { SPECIALS } from "../race/powers.js";
import { angDiff } from "../race/track.js";
import { CARS, DT, FLEET } from "../race/sim.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GRACE = 5; // steps between the moment and the standstill: time runs out, it does not hit a wall

/** Cues: b = drift, item, fuel or steer; how = tap, hold (until the next cue that says up), up; when(o) = is it time; word = what is written large. */
const tap = (when, word = "עכשיו!") => ({ b: "drift", how: "tap", word, when });
const hold = (when, word = "להחזיק") => ({ b: "drift", how: "hold", word, when });
const up = (when, word = "לשחרר!") => ({ b: "drift", how: "up", word, when });
const item = (when, word = "עכשיו!") => ({ b: "item", how: "tap", word, when });
const fuel = (when, word = "עכשיו!") => ({ b: "fuel", how: "tap", word, when });
const steer = (when, side, word) => ({ b: "steer", how: "tap", side, word, when });

/** Did it happen to the player, or was it done by them? */
const mine = (o, e, name) => e.e === name && e.c === o.R.me;
const byMe = (o, e, name) => e.e === name && e.by === o.R.me && e.c !== o.R.me;
const gone = (o) => o.c.prog - o.from;
const to = (o, s) => ahead(o.R.T, o.c.s, s);
/** Holes across the whole road: nobody drives round these. */
const ditch = (R, s) => {
  for (let d = -7; d <= 7; d += 2.8) R.hazards.push({ ...R.T.on(s, d), kind: "hole", id: ++R.id, life: 999, age: 2, by: -1, seen: [] }); // prettier-ignore
};
const LATE = "מאוחר מדי";
const EARLY = "מוקדם מדי";

/** A jump over what lies at s, in time? */
const leap = (at) => ({
  cues: [tap((o) => to(o, at(o)) < 0.2 * o.c.v + 2.2)],
  judge(o, e) {
    if (mine(o, e, "hop")) o.hopAt = to(o, at(o));
    if (mine(o, e, "dodge")) return true;
    if (mine(o, e, "hit")) return o.hopAt > 0 ? EARLY : LATE;
  },
});
/** A slide through a bend that turns that way (1 = right), long enough for the first or the second push. */
const slide = (side, level, enter, out) => ({
  lane: (o) => (o.c.s < enter ? -side * (level > 1 ? 5.5 : 2.5) : side * (level > 1 ? -4 : 1.5)), // a long slide begins far out
  turn: side,
  free: true,
  cues: [hold((o) => o.c.s > enter), up((o) => o.c.level >= level)],
  judge(o, e) {
    if (mine(o, e, level > 1 ? "boost2" : "boost1") || mine(o, e, "boost2")) return true;
    if (mine(o, e, "boost1")) return "עוד קצת, עד ורוד";
    if (mine(o, e, "bump")) return "נגענו בקיר";
  },
  late: "להחזיק בתוך הפנייה",
  out,
});

/** What each golden power asks for: say, and when it has been used well. aim = a second press when the ring is on somebody. */
const POWER = {
  swarm: { say: "חמישה קטנים שותים דלק ממי שלפניכם", ok: (o, e) => byMe(o, e, "swarm") },
  quake: { say: "לשמיים, ולנחות ליד כולם", ok: (o, e) => mine(o, e, "land") },
  slowmo: { say: "כולם לאט, רק לא אתם", ok: (o, e) => byMe(o, e, "slowed") },
  vortex: { say: "לחיצה שנייה: כשהטבעת על מישהו", aim: 6, ok: (o, e) => mine(o, e, "fire") && o.aimed },
  barrage: { say: "לחיצה שנייה: כשהטבעת על מישהו", aim: 0, ok: (o, e) => mine(o, e, "fire") && o.aimed },
  skyway: { say: "לעבור באמצע השער", ok: (o, e) => mine(o, e, "toll") },
  portal: { say: "להיכנס ישר לשער", ok: (o, e) => mine(o, e, "warp") },
  train: { say: "לחיצה שנייה משחררת אותם", again: 2.2, ok: (o, e) => mine(o, e, "loose") },
  pearls: { say: "כל פעם תרגיל אחר: קפיצה, החלקה, קפיצה", ok: (o, e) => mine(o, e, "pearl") && e.n >= 2 },
};
const own = (c) => SPECIALS[c.spec.id] || "quake"; // whoever borrows a power each time learns one of them
const power = (o) => POWER[own(o.c)];
/** Is the ring of an aimed power on somebody just now? */
const onSomebody = (o) => {
  const { aim } = o.c;
  if (!aim) return o.aimed;
  const lead = power(o).aim || 0;
  return aim.m > RULES.aim.from + 7 && o.R.cars.some((q) => q !== o.c && Math.abs(to(o, q.s) + lead - aim.m) < 5);
};

/** s = where it begins on the track, long = how many metres one has, v = how fast one comes; others = who else drives there: [metres ahead, across, how fast]. */
export const LESSONS = [
  {
    id: "basic",
    chapter: 0,
    name: "רישיון",
    icon: "flag",
    pay: 300,
    intro: [
      ["zvika", "רישיון נהיגה כבר יש לכם. רישיון לסידור עוד אין.", "happy"],
      ["zvika", "שתי דקות איתי, ואפשר להירשם לכל רכב בקיבוץ. גם לזה עם הריח."],
    ],
    stations: [
      {
        id: "wheel",
        title: "ההגה",
        say: "לעבור בין הקונוסים",
        alone: true, // nothing to show: one simply drives
        free: true,
        choose: true, // on a phone: which way of steering
        s: 1030,
        v: 17,
        long: 215,
        gates: [[62, 3.5], [112, -3.5], [162, 3.5]], // prettier-ignore
        lay(o) {
          // every gate is a short lane of cones that gets narrower
          const row = [[-8, 4.4], [-4, 3.7], [0, 3]]; // prettier-ignore
          o.R.cones = this.gates.flatMap(([m, d]) => row.flatMap(([a, w]) => [-w, w].map((e) => ({ s: o.c.s + m + a, d: d + e })))); // prettier-ignore
          o.gate = 0;
        },
        lane: (o) => LESSONS[0].stations[0].gates[Math.min(2, o.gate)][1],
        step(o) {
          const g = this.gates[o.gate];
          if (!g || gone(o) < g[0]) return;
          if (Math.abs(o.c.d - g[1]) > 3) return "לעבור בין הקונוסים";
          o.gate++;
          return o.gate === this.gates.length;
        },
        late: "עוד פעם",
      },
      {
        id: "hole",
        title: "קפיצה",
        say: "לחיצה קצרה, ממש לפני הבור",
        s: 560,
        v: 26,
        long: 130,
        lay(o) {
          o.at = o.R.T.wrap(o.c.s + 78);
          ditch(o.R, o.at);
        },
        ...leap((o) => o.at),
      },
      {
        id: "slide",
        title: "החלקה",
        say: "ללחוץ ולהחזיק בפנייה. כשהכפתור כתום, לשחרר",
        s: 418,
        v: 30,
        long: 150,
        ...slide(1, 1, 480),
      },
      {
        id: "start",
        glow: () => 1.8,
        title: "זינוק",
        say: "לחיצה מיד אחרי ״סעו!״",
        s: -14,
        v: 0,
        long: 60,
        grid: true, // it begins with the lights
        cues: [tap((o) => o.R.t > 0.03)],
        judge(o, e) {
          if (mine(o, e, "start")) return true;
        },
        step(o) {
          if (o.R.t > RULES.start + 0.1 && !o.good) return LATE;
        },
      },
      {
        id: "test",
        free: true,
        title: "המבחן",
        say: "זינוק, בור, החלקה. שניים משלושה, ויש רישיון",
        alone: true,
        s: -14,
        v: 0,
        long: 470,
        grid: true,
        marks: ["זינוק", "בור", "החלקה"],
        lay(o) {
          o.at = 160;
          ditch(o.R, o.at);
          o.got = [0, 0, 0];
        },
        lane: (o) => (o.c.s > 300 && o.c.s < 376 ? 2.5 : o.c.s > 376 && o.c.s < 1000 ? -1.5 : 0),
        // for the test alone: how a good pupil drives it
        cues: [
          tap((o) => o.R.t > 0.03),
          tap((o) => to(o, o.at) < 0.2 * o.c.v + 2.2),
          hold((o) => o.c.s > 376 && o.c.s < 1000),
          up((o) => o.c.level >= 1),
        ],
        turn: -1,
        judge(o, e) {
          if (mine(o, e, "start")) o.got[0] = 1;
          if (mine(o, e, "dodge")) o.got[1] = 1;
          if (mine(o, e, "boost1") || mine(o, e, "boost2")) o.got[2] = 1;
        },
        step(o) {
          const n = o.got[0] + o.got[1] + o.got[2];
          if (n === 3) return true;
          if (gone(o) > 462) return n > 1 || "רק אחד משלושה";
        },
      },
    ],
  },
  {
    id: "fuel",
    chapter: 1,
    name: "דלק",
    icon: "rain",
    pay: 200,
    intro: [["zvika", "דלק עולה כסף. דחיפה מהחלקה באה בחינם. היום גם וגם."]],
    stations: [
      {
        id: "cans",
        free: true,
        title: "הצבע שלכם",
        say: (c) =>
          c.spec.fuel === "diesel" ? "לאסוף סולר: צהוב. בנזין מוחק מנה" : "לאסוף בנזין: אדום. סולר מוחק מנה",
        s: 1030,
        v: 26,
        long: 260,
        rows: [[70, 4], [130, -4], [190, 4]], // prettier-ignore
        fuel: 0,
        lay(o) {
          const other = o.c.spec.fuel === "diesel" ? "petrol" : "diesel";
          for (const [m, d] of this.rows) {
            o.R.cans.push({ ...o.R.T.on(o.c.s + m, d), kind: o.c.spec.fuel, back: 0 });
            o.R.cans.push({ ...o.R.T.on(o.c.s + m, -d), kind: other, back: 0 });
          }
          o.n = 0;
        },
        lane: (o) => (o.R.show && !o.k ? 0 : [4, -4, 4][gone(o) < 73 ? 0 : gone(o) < 133 ? 1 : 2]),
        cues: [steer((o) => gone(o) > 26, 1), steer((o) => gone(o) > 78, -1)],
        judge(o, e) {
          if (mine(o, e, "wrong")) return "זה הדלק השני";
          if (mine(o, e, "fuel") && !e.own && ++o.n === (o.R.show ? 2 : 3)) return true;
        },
        late: "לאסוף את שלושת המיכלים",
      },
      {
        id: "burn",
        title: "לשרוף",
        say: "דלק הוא דחיפה. לעקוף את מי שלפניכם",
        s: 1010,
        v: 31,
        long: 300,
        fuel: 3,
        others: [[27, 2.5, 0.97]],
        lane: () => -3,
        cues: [fuel((o) => gone(o) > 24), fuel((o) => o.c.boost <= 0 && gone(o) > 60)],
        step(o) {
          if (o.R.cars[1].prog < o.c.prog - 2) return o.burnt ? true : undefined;
        },
        judge(o, e) {
          if (mine(o, e, "nitro")) o.burnt = true;
        },
        late: "לשרוף עוד",
      },
      {
        id: "long",
        title: "החלקה ארוכה",
        say: "להחזיק עד ורוד: דחיפה כפולה, וגם דלק",
        s: 418,
        v: 28,
        long: 170,
        ...slide(1, 2, 474),
      },
    ],
  },
  {
    id: "crates",
    chapter: 2,
    name: "ארגזים",
    icon: "box",
    pay: 200,
    intro: [["zvika", "בלילה זורקים. בעיקר בוץ. היום תלמדו לזרוק, ולהחזיר."]],
    stations: [
      {
        id: "mud",
        title: "כדור בוץ",
        say: "עף ישר. לעמוד מאחוריהם, ואז",
        s: 1010,
        v: 29,
        long: 330,
        others: [[62, 3.4, 0.86]],
        lay(o) {
          o.R.boxes = [-1.8, 1.8].map((d, col) => ({ ...o.R.T.on(o.c.s + 34, d), row: 0, col, back: 0 }));
          o.R.gold = [-1];
        },
        lane: (o) => (o.c.item || o.shot ? o.R.cars[1].d : 1.8),
        cues: [item((o) => o.c.item === "mud" && o.c.roll <= 0 && Math.abs(o.c.d - o.R.cars[1].d) < 0.5 && to(o, o.R.cars[1].s) < 38)], // prettier-ignore
        step(o) {
          if (o.c.item) o.c.item = "mud"; // whatever the crate thinks
          if (!o.c.item && o.shot && !o.R.shots.length) return "לכוון ישר אליהם";
        },
        judge(o, e) {
          if (mine(o, e, "use")) o.shot = true;
          if (byMe(o, e, "mud")) return true;
        },
        late: "לאסוף ארגז ולזרוק",
      },
      {
        id: "shield",
        title: "מגן",
        say: "כשכתוב ״קפיצה!״, להרים מגן. הבוץ חוזר לשולח",
        s: 1010,
        v: 30,
        long: 300,
        others: [[-36, 0, 1]],
        item: "shield",
        lane: () => 0,
        step(o) {
          if (!o.sent && gone(o) > 55) {
            o.sent = true;
            const q = o.R.cars[1];
            q.d = o.c.d;
            q.item = "mud";
            q.roll = 0;
            o.R.act.use(1);
          }
        },
        cues: [item((o) => o.R.shots.some((h) => -to(o, h.s) / Math.max(5, h.v - o.c.v) < 0.4))],
        judge(o, e) {
          if (mine(o, e, "perfect")) return true;
          if (mine(o, e, "saved")) return EARLY;
          if (mine(o, e, "mud")) return LATE;
          if (mine(o, e, "dodge")) return "הפעם עם המגן";
        },
        late: EARLY,
      },
      {
        id: "behind",
        title: "בור מאחור",
        say: "כשמישהו נצמד: להשאיר לו מתנה",
        s: 1010,
        v: 30,
        long: 300,
        others: [[-16, 0, 1.02]],
        item: "hole",
        lane: () => 0,
        cues: [item((o) => gone(o) > 45)],
        judge(o, e) {
          if (byMe(o, e, "hit")) return true;
        },
        late: "להישאר לפניו באותו נתיב",
      },
    ],
  },
  {
    id: "road",
    chapter: 3,
    name: "כביש פתוח",
    icon: "road",
    pay: 200,
    intro: [["zvika", "בכביש פתוח נוסעים בשיירה. ואז עוקפים אותה."]],
    stations: [
      {
        id: "wind",
        free: true,
        title: "רוח גבית",
        say: "שנייה צמוד מאחור, ואז לצאת הצידה",
        s: 1010,
        v: 31,
        long: 330,
        others: [[13, 0, 0.98]],
        lane: (o) => (o.out ? o.out * 5 : 0),
        cues: [steer((o) => (o.c.sling || 0) >= RULES.sling.charge, 0, "לצאת הצידה")],
        judge(o, e) {
          if (mine(o, e, "sling")) return true;
          if (mine(o, e, "knock")) return "קרוב, אבל לא נוגעים";
        },
        late: "להיצמד מאחור, ואז לצאת",
      },
      {
        id: "police",
        title: "ניידת",
        say: "כשכתוב ״דלק!״, לשרוף ולברוח",
        s: 1010,
        v: 30,
        long: 420,
        fuel: 2,
        others: [[-60, 3, 0.7]],
        lane: () => 0,
        step(o) {
          if (!o.sent && gone(o) > 20) {
            o.sent = true;
            const s = o.R.T.wrap(o.c.s - 25);
            o.R.patrols.push({ id: ++o.R.id, by: 1, k: o.R.me, s, d: 6, v: o.c.v + 6, life: 4.4, out: 0, ...o.R.act.place(s, 6) }); // prettier-ignore
          }
          const m = o.R.patrols[0];
          o.near = m ? -to(o, m.s) : 99;
        },
        cues: [fuel((o) => o.near < 15), fuel((o) => o.near < 13 && o.c.boost <= 0)],
        judge(o, e) {
          if (mine(o, e, "escaped")) return true;
          if (mine(o, e, "ticket")) return "דוח. לשרוף קודם";
        },
      },
    ],
  },
  {
    id: "city",
    chapter: 4,
    name: "עיר",
    icon: "stairs",
    track: "hadar",
    pay: 200,
    intro: [["zvika", "בחיפה יש מדרגות. לרכב אף אחד לא סיפר."]],
    stations: [
      {
        id: "stairs",
        title: "מדרגות",
        say: "לקפוץ לפני המדרגה הראשונה",
        s: 12252,
        v: 24,
        long: 175,
        lane: () => 0,
        lay: (o) => (o.n = 0),
        cues: [0, 1, 2, 3].map((k) => tap((o) => { const h = o.R.T.humps[k].s - o.c.s; return h > 0 && h < 0.13 * o.c.v + 1.4; })), // prettier-ignore
        judge(o, e) {
          if (mine(o, e, "stairs")) o.bad = (o.bad || 0) + 1;
          if (o.bad > 1) return LATE;
          if (mine(o, e, "hurdle") && ++o.n === 3) return true;
        },
        late: "לקפוץ לפני כל גרם",
      },
      {
        id: "hairpin",
        title: "פניית פרסה",
        say: "ברחוב צר ההחלקה מתחילה מוקדם",
        s: 2885,
        v: 25,
        long: 150,
        ...slide(-1, 1, 2946),
      },
    ],
  },
  {
    id: "power",
    chapter: 5,
    name: "הכוח שלכם",
    icon: "bolt",
    pay: 200,
    intro: [["zvika", "לכל רכב כאן יש שיגעון. הגיע הזמן להכיר את שלכם."]],
    stations: [
      {
        id: "own",
        glow: (o) => ({ barrage: 3.4, vortex: 3, quake: 1.6, train: 2.2 })[own(o.c)],
        title: (c) => c.name || "הכוח שלכם",
        say: (c) => POWER[own(c)].say,
        s: 1010,
        v: 29,
        long: 430,
        others: [[24, -2.5, 0.92], [36, 2.5, 0.92], [50, 0, 0.92]], // prettier-ignore
        lay(o) {
          o.c.item = own(o.c);
        },
        lane(o) {
          const { c, R } = o;
          if (c.skyway > 0)
            return Math.sin(Math.ceil((c.toll ?? c.s + 12) / RULES.skyway.every) * 1.1) * (R.T.def.half - 3);
          if (R.portals[0]) return R.portals[0].d;
          return 0;
        },
        cues: [
          item((o) => gone(o) > 24),
          { b: "item", how: "tap", word: "עכשיו!", when: (o) => (power(o).again ? o.c.train > 0 && o.used > power(o).again : onSomebody(o)), if: (o) => power(o).again || power(o).aim !== undefined }, // prettier-ignore
          { ...tap((o) => o.c.show > 0 && o.used > 0.5), if: (o) => o.c.show > 0 },
          { ...hold((o) => o.c.show > 0 && o.c.hop <= 0 && o.used > 1.1), if: (o) => o.c.show > 0, turn: 1 },
        ],
        step(o) {
          if (o.used !== undefined) o.used += DT;
          if (o.c.aim) o.aimed = onSomebody(o);
        },
        judge(o, e) {
          if (mine(o, e, "use")) o.used = 0;
          if (power(o).ok(o, e)) return true;
          if (mine(o, e, "fire")) return "לעצור את הטבעת על מישהו";
        },
        late: "עוד פעם",
      },
      {
        id: "rockets",
        free: true,
        title: "טבעת אדומה",
        say: "רקטות בדרך: לזוז הצידה",
        s: 1010,
        v: 29,
        long: 260,
        others: [[-30, 3, 0.9]],
        lane: (o) => (o.out ? o.out * 7.2 : 0),
        step(o) {
          if (!o.sent && gone(o) > 20) {
            o.sent = true;
            const { n, open, gap, first, spread } = RULES.barrage;
            for (let k = 0; k < n; k++) {
              const [along, side] = spread[k];
              const wait = open * 0.4 + k * gap;
              o.R.marks.push({ id: ++o.R.id, by: 1, n: k, k: -1, wait, t: first, s0: o.R.T.wrap(o.c.s + along + Math.max(33, o.c.v) * (wait + first)), d0: side * 0.8 }); // prettier-ignore
            }
          }
          if (o.sent && !o.R.marks.length) return true;
        },
        cues: [steer((o) => o.R.marks.some((m) => m.x !== undefined), 0, "הצידה!")],
        judge(o, e) {
          if (mine(o, e, "hit")) return "לזוז מוקדם יותר";
        },
      },
      {
        id: "cling",
        title: "ברונו קטן",
        say: "נתלה עליכם? שתי קפיצות",
        s: 1010,
        v: 29,
        long: 300,
        others: [[30, 3, 0.96]],
        fuel: 2,
        lane: () => 0,
        step(o) {
          if (!o.sent && gone(o) > 20) {
            o.sent = true;
            const id = ++o.R.id;
            o.c.cling = { id, t: RULES.swarm.cling, by: 1, shook: 0, side: 1, sip: RULES.swarm.steal };
            o.R.minis.push({ id, by: 1, k: o.R.me, s: o.c.s, d: o.c.d, v: 0, life: 1, on: true, x: o.c.x, z: o.c.z, th: o.c.th }); // prettier-ignore
          }
          if (o.sent && !o.c.cling && !o.good) return "שתי קפיצות מהירות";
        },
        cues: [
          tap((o) => !!o.c.cling && gone(o) > 30),
          tap((o) => !!o.c.cling && o.c.hop <= 0 && o.c.cling.shook > 0, "ועוד אחת!"),
        ],
        judge(o, e) {
          if (mine(o, e, "shaken")) return (o.good = true);
        },
      },
    ],
  },
];
export const lessonOf = (id) => LESSONS.find((l) => l.id === id);

/** Everything of a station set up on the track. car = its number in CARS; look = the mods of it. */
export function stage(T, st, car, show, look = null) {
  const others = st.others || [];
  const free = FLEET.filter((i) => i !== car);
  const R = newRace(T, { grid: [car, ...others.map((_, i) => free[(i * 3 + 2) % free.length])], slot: 0, people: [0], seed: 7, level: "easy", mods: [look] }); // prettier-ignore
  Object.assign(R, { boxes: [], cans: [], urea: null, calm: true, traffic: [], rounds: [], works: null, show });
  const c = R.cars[0];
  const put = (o, s, d, v) => {
    const at = T.wrap(s);
    R.act.seat(o, at, d, T.flat(at) - (s < 0 ? T.len : 0));
    Object.assign(o, { v, lap: Math.max(0, o.lap), fuel: 0, urea: null, off: !st.grid, lane: undefined });
  };
  put(c, st.s, st.lane && !st.others ? 0 : 0, st.v);
  c.fuel = st.fuel || 0;
  c.item = st.item || null;
  others.forEach(([m, d, k], i) => {
    const o = R.cars[i + 1];
    put(o, st.s + m, d, st.v);
    o.pace = k;
    o.want = d;
  });
  const o = { R, c, from: c.prog, k: 0 };
  st.lay?.(o);
  return o;
}

/** Steering that keeps to a lane d metres from the middle. */
export function rail(T, c, d) {
  const p = T.on(c.s + 6 + c.v * 0.34, d);
  const err = angDiff(Math.atan2(p.x - c.x, p.z - c.z), c.mv);
  return clamp(-err * (c.drift ? 5 : 3.2), -1, 1);
}
/** The others in a lesson drive in their lane at their own pace, and do nothing. */
export function others(o) {
  for (const q of o.R.cars.slice(1)) {
    q.mem.d = q.want;
    q.mem.want = null;
    q.mem.think = 9;
    q.rival = { skill: 0.3, top: q.pace, wait: 0, rush: 0 };
  }
}

/** The pupil on rails. input = what is really pressed { steer, drift, item, fuel }. Answers what the car gets, or null: time stands still, and o.cue says what is awaited. */
export function guide(st, o, input) {
  const { c, R } = o;
  let cue = st.cues?.[o.k];
  while (cue?.if && o.used !== undefined && !cue.if(o)) cue = st.cues[++o.k];
  const q = { steer: rail(R.T, c, st.lane ? st.lane(o) : 0), drift: false, item: false, fuel: false, brake: false };
  const fresh = input.drift && !o.down;
  o.down = !!input.drift;
  if (o.holding) {
    if (st.turn || o.turn) q.steer = c.drift ? q.steer : (o.turn || st.turn) * 0.7;
    q.drift = true;
  }
  const pressed = (k) => {
    if (k.b === "steer") return Math.abs(input.steer) > 0.35 && (!k.side || Math.sign(input.steer) === k.side);
    if (k.b !== "drift") return !!input[k.b];
    return k.how === "up" ? !input.drift : k.how === "hold" ? !!input.drift : fresh;
  };
  if (cue && (o.due || cue.when(o))) {
    o.due = (o.due || 0) + 1;
    o.cue = cue;
    if (!pressed(cue)) {
      if (o.due <= GRACE && !(cue.how === "up")) return q;
      return null;
    }
    o.due = 0;
    o.cue = null;
    o.k++;
    if (cue.how === "hold") {
      o.holding = true;
      o.turn = cue.turn;
      q.steer = (cue.turn || st.turn) * 0.8;
      q.drift = true;
    } else if (cue.how === "up") o.holding = q.drift = false;
    else if (cue.b === "steer") o.out = Math.sign(input.steer);
    else q[cue.b] = true;
    return q;
  }
  o.cue = null;
  if (o.holding && !input.drift) {
    o.cue = { b: "drift", how: "hold", word: "להחזיק" };
    return null;
  }
  return q;
}

const LONG = 16; // seconds: nobody is left alone in a field
/** What the car gets while one drives alone. Where the wheel is not what is learnt (st.free) the car keeps to its lane as long as nobody steers. */
export function alone(st, o, input) {
  if (st.free || Math.abs(input.steer) > 0.12) return { ...input };
  return { ...input, steer: rail(o.R.T, o.c, clamp(o.c.d, -5, 5)) };
}
/** A good pupil, who does alone what the cues say, at once: for ?auto=1 and for the tests. */
export function pupil(st, o) {
  for (let n = 0; n < 9; n++) {
    const k = o.cue;
    const drift = k?.b === "drift" ? k.how !== "up" : !!o.holding;
    const q = guide(st, o, {
      steer: k?.b === "steer" ? k.side || 1 : 0,
      drift,
      item: k?.b === "item",
      fuel: k?.b === "fuel",
    });
    if (q) return q;
  }
  return { steer: 0, drift: false };
}

/** After a step: true = done, a word = not this time, undefined = go on. */
export function verdict(st, o, events) {
  o.t = (o.t || 0) + DT;
  for (const e of events) {
    const r = st.judge?.(o, e);
    if (r) return r;
  }
  const r = st.step?.(o);
  if (r) return r;
  if (gone(o) > st.long || o.t > LONG) return st.late || LATE;
}
/** How well: 3 = hardly ever again, 2 = a few times, 1 = it took patience. */
export const starsFor = (missed) => (missed < 2 ? 3 : missed < 5 ? 2 : 1);
export { highY };
