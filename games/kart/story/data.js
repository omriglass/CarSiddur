// The story: who races against you, where, for what, and what they have to say about it. Six chapters of three challenges, each a little harder than the one before; app/story.js, story/rules.js
// plays them. Nobody here is a real person.
// A challenge: who = the rival (or several), track, night, rain, bots = how many others drive along, level = of the others, rival = { skill, top, wait, rush } of the rival (race.js),
// goal = { kind, n } for the first star; second = the same for the second star, where that is not the first place; extra = { kind, n, text } for the third.
const G = (kind, n, text) => ({ kind, n, text });

export const PEOPLE = {
  // the mechanic drives a car that looks as it left the factory; all of it is under the bonnet
  zvika: { name: "צביקה", job: "המוסך", face: { hair: ["ring", "#9a9a98"], beard: "tache", beardColor: "#a8a8a4", shirt: "#2c4f8a", skin: "#d99a70", hat: ["cap", "#23303f"] }, car: "hushi", flag: "blue", mods: { e: [3, 3, 2, 3, 2] } }, // prettier-ignore
  noam: { name: "נועם", job: "כיתה ו׳, אלוף השלט", face: { hair: ["spiky", "#5b3a1e"], shirt: "#e8542c", skin: "#f0bb91" }, car: "bruno", flag: "yellow", mods: { g: ["tinok"], e: [0, 0, 0, 0, 0], p: "orange", d: "side", c: "white" } }, // prettier-ignore
  dalia: { name: "דליה", job: "המכבסה", face: { hair: ["bun", "#b8b4ae"], glasses: "half", shirt: "#8a4fa0", skin: "#eab48c" }, car: "rita", flag: "pink", mods: { g: ["toda", "beseder"], e: [1, 0, 0, 0, 0], p: "pink", f: "metal", d: "checks", c: "white" } }, // prettier-ignore
  shlomi: { name: "שלומי", job: "הרפת", face: { hair: ["short", "#2b211b"], beard: "full", shirt: "#3b7a3f", skin: "#c98a60", hat: ["tembel", "#3f64a8"] }, car: "tosia", flag: "green", mods: { g: ["tractor", "hayot"], e: [1, 1, 0, 0, 1], p: "white", d: "drops", c: "black", b: "bull", o: "melon" } }, // prettier-ignore
  geula: { name: "גאולה", job: "מדריכת טיולים", face: { hair: ["curly", "#c8c2b8"], shirt: "#5c7a34", skin: "#d8a47c", hat: ["tembel", "#d9c49a"] }, car: "shrek", flag: "green", mods: { g: ["yam", "hayot", "yeush"], e: [1, 0, 1, 2, 0], p: "green", d: "wheat", c: "sand", b: "bull", o: "goat", w: "five", n: "bronze" } }, // prettier-ignore
  liran: { name: "לירן", job: "משלוחים", face: { hair: ["wave", "#1f1a17"], beard: "stubble", shirt: "#c4161c", skin: "#d59a6c", hat: ["cap", "#c4161c"] }, car: "bruno", flag: "red", mods: { g: ["merchak"], e: [1, 2, 1, 1, 1], p: "red", d: "bolt", c: "yellow", s: "wing", w: "mesh", x: "purple" } }, // prettier-ignore
  yael: { name: "יעל", job: "התאומה הגדולה (בשש דקות)", face: { hair: ["tails", "#a8431f"], shirt: "#12a5a0", skin: "#f3c3a0" }, car: "silvia", flag: "teal", mods: { g: ["family"], e: [2, 1, 1, 1, 1], p: "teal", d: "split", c: "pink", s: "wing", l: "pink", w: "blade" } }, // prettier-ignore
  maayan: { name: "מעיין", job: "התאומה הקטנה (בשש דקות)", face: { hair: ["tails", "#a8431f"], shirt: "#f06aa8", skin: "#f3c3a0" }, car: "silvia", flag: "pink", mods: { g: ["family"], e: [2, 1, 1, 1, 1], p: "pink", d: "split", c: "teal", s: "wing", l: "blue", w: "blade" } }, // prettier-ignore
  zeevik: { name: "זאביק", job: "שומר הלילה", face: { hair: ["none"], hat: ["beanie", "#2d3942"], beard: "full", beardColor: "#8a8782", shirt: "#26313b", skin: "#c48d66" }, car: "michel", flag: "black", mods: { e: [2, 1, 1, 2, 1], p: "navy", f: "matte", b: "bull", o: "lights", t: "dark", l: "white" } }, // prettier-ignore
  avner: { name: "אבנר", job: "האינסטלטור", face: { hair: ["ring", "#5a4030"], beard: "tache", shirt: "#d8761c", skin: "#dba078", hat: ["cap", "#d8761c"] }, car: "tosia", flag: "orange", mods: { g: ["katan"], e: [2, 2, 1, 2, 2], p: "orange", d: "stripes", c: "blue", b: "lip", r: "twin", l: "green", w: "mesh" } }, // prettier-ignore
  safra: { name: "ד״ר ספרא", job: "הספרייה", face: { hair: ["bun", "#3a2a22"], glasses: "round", shirt: "#6d2430", skin: "#e6b48e" }, car: "marisa", flag: "purple", mods: { g: ["shomer"], e: [2, 1, 2, 3, 1], p: "choco", f: "pearl", d: "side", c: "sand", s: "lip", w: "dish", n: "gold" } }, // prettier-ignore
  roni: { name: "רוני", job: "המיצים", face: { hair: ["curly", "#e07a1c"], shirt: "#ffb31f", skin: "#f0b98e", cheeks: true }, car: "shrek", flag: "orange", mods: { g: ["yeush"], e: [2, 2, 2, 2, 3], p: "orange", f: "pearl", d: "flames", c: "lime", s: "twin", b: "race", r: "twin", k: "sport", w: "five", x: "green" } }, // prettier-ignore
  shira: { name: "שירה", job: "שידור חי, 41 צופים", face: { hair: ["long", "#e6c15a"], shirt: "#222", skin: "#f2c6a4", glasses: "dark" }, car: "silvia", flag: "pride", mods: { g: ["pagum"], e: [2, 3, 2, 2, 2], p: "purple", f: "pearl", d: "galaxy", c: "pink", s: "gt", k: "wide", w: "star", n: "white", l: "disco", x: "pink" } }, // prettier-ignore
  maxim: { name: "מקסים", job: "קוראים לי 300", face: { hair: ["short", "#d8cfae"], beard: "goatee", shirt: "#1b1d20", skin: "#eebb98", glasses: "dark" }, car: "marisa", flag: "black", mods: { g: ["hadash"], e: [3, 3, 3, 2, 3], p: "black", f: "chrome", s: "gt", b: "race", r: "quad", k: "wide", w: "blade", n: "red", t: "fire", l: "red", x: "blue" } }, // prettier-ignore
  // Haifa
  nabil: { name: "נביל", job: "פלאפל הנביאים", face: { hair: ["short", "#1d1815"], beard: "tache", shirt: "#2f7d3a", skin: "#cf9164", cheeks: true }, car: "bruno", flag: "green", mods: { g: ["achalti"], e: [2, 3, 3, 2, 2], p: "lime", f: "pearl", d: "stripes", c: "white", o: "falafel", s: "duck", w: "five", x: "green" } }, // prettier-ignore
  tamar: { name: "תמר", job: "נהגת הכרמלית", face: { hair: ["bun", "#17130f"], hat: ["cap", "#1c3f94"], shirt: "#d8590e", skin: "#a9714a" }, car: "silvia", flag: "orange", mods: { g: ["merchak"], e: [3, 2, 3, 3, 2], p: "orange", f: "metal", d: "side", c: "blue", o: "cable", b: "light", l: "amber", w: "disc" } }, // prettier-ignore
  dudu: { name: "דודו", job: "העירייה, אגף חזירי בר", face: { hair: ["none"], hat: ["beanie", "#4a5a34"], beard: "full", beardColor: "#6b4a30", shirt: "#6a6b3c", skin: "#d8a27a" }, car: "tosia", flag: "black", mods: { g: ["hayot"], e: [3, 3, 2, 3, 3], p: "green", f: "matte", d: "camo", c: "sand", b: "bull", o: "boar", r: "flaps", w: "gravel", l: "white" } }, // prettier-ignore
  sadran: { name: "הסדרן הגדול", job: "יש לך טופס?", face: { hair: ["ring", "#d6d3cc"], beard: "full", beardColor: "#dedbd4", glasses: "half", shirt: "#e9e4d6", skin: "#dba67e", hat: ["crown", "#e0a526"] }, car: "michel", flag: "israel", mods: { g: ["kulam", "delek", "shomer"], e: [3, 3, 3, 3, 3], p: "white", f: "chrome", d: "wheat", c: "yellow", s: "twin", b: "race", r: "quad", k: "wide", w: "star", n: "gold", l: "amber", o: "lights", t: "fire" } }, // prettier-ignore
};

export const CHAPTERS = [
  {
    title: "רכב פנוי",
    sub: "כל סיפור גדול מתחיל בחניה",
    items: [
      {
        id: "noam",
        who: ["noam"],
        track: "toy",
        bots: 3,
        level: "easy",
        rival: { skill: 0.35, top: 0.93, wait: 0.1, rush: 0.01 }, // prettier-ignore
        goal: G("beat"),
        extra: G("stars", 14, "לאסוף 14 כוכבים"),
        pay: 300,
        intro: [
          ["zvika", "בוקר טוב! לא יאומן: יש רכב פנוי. פנוי! אצלנו! לפני שמישהו רושם אותו, קחו מפתחות.", "happy"],
          [
            "zvika",
            "אומרים שלסדרן הגדול יש רכב אחד בלי תור, בלי טופס ובלי שבת. קוראים לו ההגשמה. מי שמנצח את כל השכונה, מקבל את המפתח.",
          ],
          ["zvika", "אבל לאט. מתחילים בקטן. ממש בקטן: עשרים סנטימטר.", "smug"],
          ["noam", "אני נועם, כיתה ו׳. את המסלול הזה בניתי אני. אף אחד לא ניצח אותי בו, גם לא אבא, וגם לא בכוונה."],
        ],
        ahead: ["ביי ביי! תזכרו לסמן פנייה!", "אני עוד לא ישנתי אפילו!"],
        behind: ["רגע, השלט שלי נתקע!", "זה לא הוגן, אתם גדולים!"],
        win: "טוב, אתם פשוט זקנים עם הרבה ניסיון. קחו את החיסכון שלי. רוב הכסף בעשר אגורות.",
        lose: "אמרתי! עכשיו תורי ללכת לישון. מחר בשמונה שוב?",
      },
      {
        id: "dalia",
        who: ["dalia"],
        track: "karkur",
        bots: 4,
        level: "easy",
        rival: { skill: 0.45, top: 0.95, wait: 0.09, rush: 0.015 }, // prettier-ignore
        goal: G("beat"),
        extra: G("clean", 6, "עד שש מכות בדרך"),
        pay: 400,
        gift: ["o", "melon"],
        intro: [
          ["dalia", "ארבעים שנה אני מקפלת לקיבוץ הזה גרביים. אתם יודעים כמה גרביים בלי זוג יש לי באוטו? כולן."],
          [
            "dalia",
            "אני צריכה להיות בצומת כרכור לפני שהכביסה מתקררת. אם אתם לפניי שם, הכביסה של כל השבוע עליי.",
            "happy",
          ],
        ],
        ahead: ["מי שנוסע לאט, הכביסה שלו מתכווצת!", "ארבעים מעלות וסחיטה, חמודים!"],
        behind: ["אל תשפריצו לי על הסדינים!", "חכו, חכו, אני בהילוך עדין!"],
        win: "ניצחתם יפה, ובלי קמטים. קחו אבטיחים לגג. את המצבר הישן שליד הגרביים לא לגעת, אני שומרת אותו למישהי.",
        lose: "אוי, מתוקים. חצי מהחולצות כבר מגוהצות. עוד סיבוב?",
      },
      {
        id: "shlomi",
        who: ["shlomi"],
        track: "maanit",
        bots: 5,
        level: "mid",
        rival: { skill: 0.5, top: 0.97, wait: 0.08, rush: 0.02 }, // prettier-ignore
        goal: G("beat"),
        extra: G("drift", 12, "12 שניות של החלקות"),
        pay: 550,
        gift: ["d", "drops"],
        intro: [
          ["shlomi", "שמעתם את זה? שלוש מאות ליטר חלב מאחורה. כל סיבוב חד הוא גבינה."],
          ["shlomi", "דרך הכורכר למענית היא שלי. הפרות מכירות אותי, הבורות מכירים אותי. אתכם אף אחד לא מכיר.", "angry"],
        ],
        ahead: ["מוּוּ! זה היה בשבילכם!", "תיזהרו מהבור. גם מהבא."],
        behind: ["הלך השמנת!", "טוסיה! תזוזי, טוסיה!"],
        win: "כל החלב נהיה חמאה. אבל נהיגה כזאת לא ראיתי מאז הטרקטור של סבא. קחו כתמים של פרה. ואם תמצאו פעם אוטו בלי גלגלים, יש ארבעה ברפת.",
        lose: "חלב ודבש, חברים. חלב לי, ודבש בפעם אחרת.",
      },
    ],
  },
  {
    title: "השמועה מתפשטת",
    sub: "בחדר האוכל כבר מדברים רק על זה",
    items: [
      {
        id: "geula",
        who: ["geula"],
        track: "metzer",
        bots: 5,
        level: "mid",
        rival: { skill: 0.6, top: 0.98, wait: 0.07, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("nofuel", 0, "בלי לשרוף דלק בכלל"),
        pay: 700,
        gift: ["o", "goat"],
        intro: [
          ["geula", "עשרה קילומטרים של שדות, ואדי, ופריחה של כלנית מאוחרת. ואתם באתם לעשות פה רעש."],
          ["geula", "מי שמכיר את השביל לא צריך את הדלק. מי שלא מכיר, אני אחכה לו בסוף עם תה.", "smug"],
        ],
        ahead: ["מצד ימין: קידה שעירה!", "לא קוטפים, רק עוקפים!"],
        behind: ["לדרוך על הגז, לא על הרקפות!", "אני בעצירה בוטנית!"],
        win: "אתם יודעים להקשיב לדרך. קחו את העז. היא אוהבת גגות, אל תשאלו.",
        lose: "התה מוכן. גם העוגיות. גם אני, כבר עשר דקות.",
      },
      {
        id: "liran",
        who: ["liran"],
        track: "harish",
        bots: 6,
        level: "mid",
        rival: { skill: 0.65, top: 0.985, wait: 0.06, rush: 0.025 }, // prettier-ignore
        goal: G("time", 200, "להגיע לבית הספר תוך 3:20"),
        extra: G("beat", 0, "לנצח את לירן"),
        pay: 850,
        intro: [
          ["liran", "אחי, יש לי שש פיצות, ארבע כתובות, ואפס דקות. אם זה מגיע קר, זה עליכם.", "shock"],
          ["liran", "חריש, בית הספר, שלוש דקות ועשרים. קחו את המשולש הזה ותוכיחו לי שאני לא היחיד שיודע לנהוג פה."],
        ],
        ahead: ["הפיצה מתקררת!", "אני מכיר כל כיכר בעיר הזאת בשם!"],
        behind: ["לא על הבצק!", "מה זה, טיול שנתי? אה, אני מאחור. סליחה."],
        win: "חם! חם! עוד מעלה אדים! אתם רוצים עבודה? שמונה בערב, בלי שישי.",
        lose: "קר כמו קרח. מה אני אומר עכשיו לגברת בקומה שבע?",
      },
      {
        id: "twins",
        who: ["yael", "maayan"],
        track: "loop",
        bots: 4,
        level: "mid",
        rival: { skill: 0.7, top: 0.99, wait: 0.06, rush: 0.025 }, // prettier-ignore
        goal: G("beat", 0, "לעבור את שתיהן"),
        extra: G("clean", 9, "עד תשע מכות בדרך"),
        pay: 1000,
        gift: ["d", "split"],
        intro: [
          ["yael", "אנחנו נוסעות סיבובים סביב חריש מגיל שבע־עשרה."],
          ["maayan", "ושש דקות."],
          ["yael", "אף אחד לא עבר את שתינו. הכי רחוק שהגיעו זה באמצע.", "happy"],
          ["maayan", "באמצע זה המקום הכי פחות נעים.", "smug"],
        ],
        ahead: ["עכשיו אתם באמצע!", "ראית, מעיין? ראיתי, יעל."],
        behind: ["זה אשמתך!", "לא, שלך!"],
        win: "טוב. פעם ראשונה שאנחנו מסכימות על משהו: אתם טובים.",
        lose: "חצי ניצחון לי וחצי לה. לכם נשאר השאר, שזה כלום.",
      },
    ],
  },
  {
    title: "לילה בקיבוץ",
    sub: "אחרי עשר בערב הכללים אחרים",
    items: [
      {
        id: "zeevik",
        who: ["zeevik"],
        track: "karkur",
        night: true,
        bots: 5,
        level: "hard",
        rival: { skill: 0.75, top: 0.995, wait: 0.05, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("clean", 7, "עד שבע מכות, בחושך"),
        pay: 1200,
        gift: ["b", "bull"],
        intro: [
          ["zeevik", "מי שם? …אה, אתם. עשרים שנה אני שומר על השער הזה. בלילה הכביש שלי."],
          ["zeevik", "בלי ירח, בלי פנסי רחוב. רק האורות של האוטו ומה שהלב זוכר. קדימה, לפני שהקפה נגמר.", "smug"],
        ],
        ahead: ["אני רואה אתכם. אתם אותי, לא.", "תנים. סתם. …אולי."],
        behind: ["מי כיבה את האור?!", "תעצרו להזדהות!"],
        win: "עברתם אותי בחושך. אף אחד לא עבר אותי בחושך. השער פתוח בשבילכם, בכל שעה.",
        lose: "לילה טוב. לסגור אחריכם את השער.",
      },
      {
        id: "avner",
        who: ["avner"],
        track: "night",
        bots: 5,
        level: "hard",
        rival: { skill: 0.8, top: 1, wait: 0.05, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("stars", 30, "לאסוף 30 כוכבים, גם בצינור"),
        pay: 1300,
        gift: ["l", "green"],
        intro: [
          ["avner", "סתימה. סתימה רצינית. מישהו השאיר מסלול מכוניות בתוך הצינור הראשי."],
          [
            "avner",
            "אתם יודעים מה זה מתחת לדשא? שישים שנה של קיבוץ. כתום זה חדש, אפור זה מהקמה, וירוק… עדיף לא לשאול.",
            "shock",
          ],
          ["avner", "אני מכיר שם כל ברז. נראה אתכם."],
        ],
        ahead: ["פה ימינה זה הדוד של נבו!", "לא להוריד מים עכשיו!"],
        behind: ["יש לי דליפה! דליפה!", "מי סגר את הברז?!"],
        win: "ניקיתם לי את הקו. החשבון עליי, הפעם. קחו לד ירוק. מצאתי שם גם צופר של אוטו ישן, אין לי מושג של מי.",
        lose: "קריאת לילה זה פי שניים. ככה זה באיגוד.",
      },
      {
        id: "safra",
        who: ["safra"],
        track: "campus",
        bots: 5,
        level: "hard",
        rival: { skill: 0.82, top: 0.97, wait: 0.05, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        second: G("clean", 10, "עד עשר מכות בדרך. ששש."),
        extra: G("time", 290, "לסיים תוך 4:50"),
        pay: 1500,
        gift: ["d", "wheat"],
        intro: [
          ["safra", "ששש. זו ספרייה."],
          ["safra", "אתם מתכוונים לנסוע סביבה, מעליה, ומתחתיה. בסדר. אבל בשקט. כל חבטה אני רושמת.", "angry"],
          ["safra", "ויש לכם ספר באיחור משנת אלפיים ושבע."],
        ],
        ahead: ["עמוד ראשון. אתם עוד בהקדמה.", "ששש!"],
        behind: ["סימנייה! איבדתי את הסימנייה!", "זה לא היה בתקציר!"],
        win: "הגעתם לפניי. הקנס נמחק. ויש פה ספר רכב אחד, משנת הקמת הקיבוץ, שאף אחד עוד לא בא לקחת.",
        lose: "רעש. אי־סדר. וגם אוזן של חמור בעמוד שלושים.",
      },
    ],
  },
  {
    title: "כביש פתוח",
    sub: "עכשיו כבר מדברים עליכם מחוץ לקיבוץ",
    items: [
      {
        id: "roni",
        who: ["roni"],
        track: "shmuel",
        bots: 6,
        level: "hard",
        rival: { skill: 0.86, top: 1.01, wait: 0.04, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("drift", 8, "8 שניות של החלקות"),
        pay: 1800,
        gift: ["x", "green"],
        intro: [
          ["roni", "ויטמין! סי! אתם נראים חיוורים, מתי שתיתם משהו כתום?", "happy"],
          ["roni", "גן שמואל, עשרה קילומטרים, דרך צומת מג״ב. אני שותה תוך כדי. בלי ידיים."],
        ],
        ahead: ["סחוט טרי!", "קליפה! שימו לב לקליפה!"],
        behind: ["נגמר לי המיץ!", "סחטתם אותי!"],
        win: "סחטתם ממני הכול. קחו, זה על חשבון המפעל. להבה ירוקה, זה מהליים.",
        lose: "כוס קטנה או גדולה? אה, גדולה. בשביל הדמעות.",
      },
      {
        id: "shira",
        who: ["shira"],
        track: "harish",
        night: true,
        bots: 6,
        level: "hard",
        rival: { skill: 0.88, top: 1.01, wait: 0.04, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        second: G("first", 0, "מקום ראשון בשידור חי"),
        extra: G("drift", 8, "8 שניות של החלקות"),
        pay: 2100,
        gift: ["l", "pink"],
        intro: [
          ["shira", "היי לכולם! אנחנו בשידור! ארבעים ואחד צופים, אימא, תפסיקי להיכנס משני טלפונים."],
          ["shira", "הערב: אני מול… איך קוראים לכם בכלל? לא משנה. תחליקו יפה, זה מה שמביא לייקים.", "smug"],
        ],
        ahead: ["לייק ועוקב!", "זום על המראה, הם שם מאחורה!"],
        behind: ["תחתכו! תחתכו את זה!", "נפל לי האינטרנט!"],
        win: "אתם ויראליים. ארבעים ושלושה צופים! שניים חדשים!",
        lose: "וזה היה הסוף שלהם, חברים. קישור בביו.",
      },
      {
        id: "maxim",
        who: ["maxim"],
        track: "six",
        bots: 1,
        level: "hard",
        rival: { skill: 0.95, top: 0.97, wait: 0.03, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        second: G("clean", 7, "עד שבע מכות בדרך"),
        extra: G("time", 157, "לסיים תוך 2:37"),
        pay: 2600,
        gift: ["f", "chrome"],
        intro: [
          ["maxim", "כביש שש. שלושה נתיבים. אחד בשבילי, אחד בשביל האגו שלי, ואחד בשביל מי שמאחור."],
          ["maxim", "קוראים לי שלוש מאות. לא בגלל הגיל.", "smug"],
          ["zvika", "לא להתרגש. להישאר בזרם האוויר שלו, לשמור דלק לסוף, ולא לשלם את האגרה.", "happy"],
        ],
        ahead: ["שלוש מאות!", "אתם חונים שם?"],
        behind: ["זה לא יכול להיות. בדקתי את המנוע!", "רוח. זו הייתה רוח."],
        win: "מאתיים תשעים ותשע. מעכשיו תקראו לי מאתיים תשעים ותשע. קחו את הכרום. לי כבר לא מגיע לראות את עצמי.",
        lose: "נתראה בתחנה. אני כבר שתיתי שני קפה.",
      },
    ],
  },
  {
    title: "העיר על ההר",
    sub: "נסיעה ראשונה לחיפה. לקחת מעיל",
    items: [
      {
        id: "nabil",
        who: ["nabil"],
        track: "hadar",
        bots: 5,
        level: "hard",
        rival: { skill: 0.84, top: 0.962, wait: 0.05, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("leaps", 5, "לקפוץ מעל חמישה גרמי מדרגות"),
        pay: 2700,
        gift: ["o", "falafel"],
        intro: [
          ["zvika", "רשמתי אתכם על חיפה. שתי הקפות בהדר, ולחזור לפני שהבאים בתור מחכים בחניה.", "happy"],
          [
            "nabil",
            "מהרצל עד שדרות המגינים, ובחזרה דרך ח׳ורי. שמונה כדורים בפיתה, והטחינה לא נשפכת. ככה נוסעים בחיפה.",
          ],
          ["nabil", "ויש את המדרגות של הלל יפה. מי שמכיר, קופץ. מי שלא מכיר, סופר אותן עם הגלגלים.", "smug"],
        ],
        ahead: ["עם חריף או בלי?", "הפיתה עוד חמה, ואתם עוד בהרצל!"],
        behind: ["נשפכה לי הטחינה!", "רגע, יש לי פה תור!"],
        win: "קחו פלאפל לגג. ותגידו בקיבוץ שהתור אצלי קצר יותר מהתור לרכב.",
        lose: "תאכלו משהו ותחזרו. על קיבה ריקה לא יורדים במדרגות.",
      },
      {
        id: "tamar",
        who: ["tamar"],
        track: "hadar",
        rain: true,
        bots: 5,
        level: "hard",
        rival: { skill: 0.85, top: 0.962, wait: 0.05, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("drift", 10, "10 שניות של החלקות בגשם"),
        pay: 2800,
        gift: ["o", "cable"],
        intro: [
          ["tamar", "שש תחנות, מסילה אחת, אחת־עשרה שנה. אף פעם לא פניתי ימינה. גם לא שמאלה."],
          ["tamar", "היום יורד גשם והרכבת בטיפול, אז לקחתי אוטו. אל תדאגו, למדתי לפנות בדרך לפה.", "smug"],
          ["zvika", "בגשם הצמיגים מחזיקים פחות, אבל החלקה נטענת מהר יותר. לנצל את זה!", "happy"],
        ],
        ahead: ["הדלתות נסגרות!", "התחנה הבאה: הסוף!"],
        behind: ["מי משך בבלם החירום?!", "זו לא התחנה שלי!"],
        win: "קחו רכבל לגג. יש אצלי במחסן גם שני פנסים שמישהו שלח מהקיבוץ לתיקון, לפני שנולדתי. אף אחד לא בא לקחת.",
        lose: "נא להתרחק מהרציף. הרכבת הבאה בעוד עשר דקות.",
      },
      {
        id: "dudu",
        who: ["dudu"],
        track: "hadar",
        night: true,
        rain: true,
        bots: 6,
        level: "hard",
        rival: { skill: 0.88, top: 0.978, wait: 0.04, rush: 0.025 }, // prettier-ignore
        goal: G("beat"),
        extra: G("clean", 14, "עד ארבע־עשרה מכות, בחושך ובגשם"),
        pay: 2900,
        gift: ["o", "boar"],
        intro: [
          ["dudu", "ששש. הם יורדים מהוואדי אחרי עשר. שבעה. לגדול קוראים משה.", "shock"],
          ["dudu", "כל לילה אני רודף אחריהם בין הפחים, בגשם, בחושך. אתם רוצים לעבור אותי? משה עוד לא הצליח.", "smug"],
        ],
        ahead: ["תזוזו, משה מאחוריי!", "פח הפוך בסיבוב, זהירות!"],
        behind: ["מי השאיר פה שקית?!", "הם אכלו לי את המפה!"],
        win: "אפילו משה עצר להסתכל. קחו אחד לגג, קטן ומחונך. ועכשיו הביתה: מחר בשש הרכב רשום על מישהו אחר.",
        lose: "לא נורא. גם אותי הם מנצחים. כל לילה, עד הבוקר.",
      },
    ],
  },
  {
    title: "ההגשמה",
    sub: "נשאר מפתח אחד",
    items: [
      {
        id: "zvika",
        who: ["zvika"],
        track: "loop",
        night: true,
        bots: 4,
        level: "hard",
        rival: { skill: 0.95, top: 1.02, wait: 0.03, rush: 0.0275 }, // prettier-ignore
        goal: G("beat"),
        extra: G("clean", 8, "עד שמונה מכות בדרך"),
        pay: 3000,
        gift: ["s", "twin"],
        intro: [
          ["zvika", "לפני הסדרן, אני. סליחה. ככה זה כתוב בתקנון.", "angry"],
          ["zvika", "כל בורג באוטו שלכם אני הידקתי. לימדתי אתכם הכול. כמעט הכול."],
          ["zvika", "מה אתם מסתכלים על האוטו שלי? מקורי לגמרי. בלי כנף, בלי מדבקה. מבחוץ.", "smug"],
          ["zvika", "עכשיו תראו לי שהבנתם. ואם יש רעש מהגלגל הקדמי, זה לא אני.", "smug"],
        ],
        ahead: ["הילוך שלישי! שלישי!", "את זה לא לימדתי!"],
        behind: ["ככה! בדיוק ככה!", "גאווה. וגם קצת מיגרנה."],
        win: "חיכיתי לזה מהיום הראשון. לכו אליו. ואם ישאלו על מנוע ישן שאני משמן פה כל שבוע, לא ראיתם.",
        lose: "עוד לא. עוד קצת מוסך, עוד קצת כביש. אני פה.",
      },
      {
        id: "all",
        who: ["maxim", "shira", "roni", "zeevik", "safra", "liran", "geula"],
        track: "metzer",
        bots: 0,
        level: "wild",
        rival: { skill: 0.9, top: 1.005, wait: 0.03, rush: 0.025 }, // prettier-ignore
        goal: G("top", 2, "לסיים בשני המקומות הראשונים"),
        second: G("clean", 14, "עד ארבע־עשרה מכות בדרך"),
        extra: G("first", 0, "מקום ראשון. מול כולם."),
        pay: 3500,
        gift: ["l", "disco"],
        intro: [
          ["shira", "כולם פה! מאה ושניים צופים! כל מי שהפסיד רוצה עוד סיבוב.", "happy"],
          ["maxim", "הפעם בלי רוח."],
          ["geula", "והפעם בלי תה."],
          ["safra", "ששש."],
        ],
        ahead: ["עכשיו זה אישי!", "כולנו פה בשבילכם!"],
        behind: ["שוב?!", "תשאירו משהו גם לאחרים!"],
        win: "בסדר, בסדר. כולנו חותמים לכם על הטופס. לכו להביא את המפתח. ותספרו לנו איך זה, רכב רק שלכם.",
        lose: "יש פה תור. סוף התור שם, מאחורי העז.",
      },
      {
        id: "sadran",
        who: ["sadran"],
        track: "harish",
        bots: 6,
        level: "wild",
        rival: { skill: 1, top: 1.025, wait: 0.02, rush: 0.0275 }, // prettier-ignore
        goal: G("win", 1, "מקום ראשון. אין שני."),
        second: G("clean", 9, "עד תשע מכות. הוא סופר."),
        extra: G("time", 168, "לסיים תוך 2:48"),
        pay: 6000,
        gift: ["d", "galaxy"],
        intro: [
          ["sadran", "שלום. יש לכם טופס?"],
          [
            "sadran",
            "ארבעים ושתיים בקשות ליום ראשון, שמונה רכבים, ואתם רוצים רכב שלם רק לעצמכם. כולם רוצים את ההגשמה לעצמם.",
            "angry",
          ],
          [
            "sadran",
            "אני קבעתי מי נוסע ומתי עוד לפני שהיה כביש. מגבעת חביבה עד אתגרי העתיד. מי שמגיע ראשון, מקבל את המפתח.",
          ],
          ["zvika", "…לא היה טופס. לכו!", "shock"],
        ],
        ahead: ["הבקשה שלכם נדחתה.", "רשימת המתנה!"],
        behind: ["זה לא מופיע בסידור!", "מי אישר את זה?!"],
        win: "ניצחתם. הנה המפתח. עכשיו השאלה הקשה באמת: מה עושים איתו?",
        lose: "אפשר להגיש שוב ביום שלישי. עד עשר. בבוקר.",
      },
    ],
  },
];
export const LIST = CHAPTERS.flatMap((c, i) => c.items.map((o) => ({ ...o, chapter: i })));

/** After the last race. The rumour of the first chapter was wrong: the car is not a prize for one. Everybody has kept a part of it (see what they say when they lose), and it only drives
 *  when all of them come. */
export const EPILOGUE = {
  key: [
    ["sadran", "זהו. המפתח בידיים שלכם. בלי תור, בלי טופס, בלי שבת. ככה סיפרו לכם, נכון?", "smug"],
    ["sadran", "ההגשמה היא הרכב הראשון של הקיבוץ. פעם נסעו בה עשרה אנשים ותרנגולת.", "happy"],
    ["sadran", "אז מה עושים איתה?"],
  ],
  /** Keeping it: nothing happens. */
  keep: [
    ["sadran", "בבקשה. היא כולה שלכם. תתניעו.", "smug"],
    ["zvika", "…לא יקרה. המנוע שלה אצלי במוסך.", "shock"],
    ["dalia", "המצבר אצלי, ליד הגרביים."],
    ["shlomi", "והגלגלים ברפת. כל אחד שמר חתיכה, שלא תלך לאיבוד."],
    ["sadran", "רכב של אדם אחד, רוב הזמן, חונה. ארבעים שנה אני מנסה להסביר את זה.", "smug"],
  ],
  share: [
    ["sadran", "ארבעים שנה אני מחכה שמישהו יגיד את זה.", "shock"],
    ["zvika", "רגע, המנוע אצלי. משומן, כל שבוע!", "happy"],
    ["dalia", "המצבר אצלי. ליד הגרביים.", "happy"],
    ["shlomi", "ארבעה גלגלים מהרפת. עם קצת ריח.", "happy"],
    ["avner", "הצופר! ידעתי שהוא שייך למשהו!", "shock"],
    ["tamar", "הפנסים! הבאתי אותם מחיפה לבד. פניתי ימינה. פעמיים!", "happy"],
    ["safra", "וספר הרכב. הוא היה מושאל. לכולם.", "happy"],
    ["maxim", "אני… יכול לנסוע תשעים. אם מישהו צריך להגיע.", "happy"],
    ["noam", "היא מניעה! היא מניעה!! מי ראשון?", "happy"],
    ["sadran", "מי שצריך. בשביל זה יש סידור.", "happy"],
  ],
};
/** The first week of the car, as it hangs on the board: [day, who, where to]. me = the person who won. */
export const WEEK = [
  ["ראשון", "דליה", "רופא שיניים, 16:00"],
  ["שני", "שלומי ונועם", "חוג, דרך הרפת"],
  ["שלישי", "יעל ומעיין", "יחד. שוב"],
  ["רביעי", "ד״ר ספרא", "להחזיר ספר"],
  ["חמישי", "me", "כמו כולם, בתור"],
  ["שבת", "כולם", "לים"],
];
