// What can be done to a car: five things under the bonnet and round the wheels that make it faster, and everything that only makes it look like yours. Pure data and pure
// functions: the rules read power(), the pictures read the rest, the garage reads names and prices, and friends in a room send clean() to each other.
// mods = { e: [motor, turbo, gears, tyres, tank] each 0…3, p: paint, f: finish, d: decal, c: its colour, s: spoiler, b: front, r: rear, k: skirts, w: rims, n: colour of the rims,
//          t: windows, g: up to three stickers on the back window, l: light under the car, x: flame of the exhaust, o: on the roof }

/** The five upgrades, in the order of mods.e. zone = what lights up under the bonnet or on the car. */
export const TUNE = [
  {
    id: "motor",
    zone: "motor",
    he: "מנוע",
    what: "מהירות מרבית",
    levels: ["מקורי", "ראש משופץ", "בוכנות מחושלות", "מפלצת"],
    price: [0, 400, 1100, 2600],
  },
  {
    id: "turbo",
    zone: "turbo",
    he: "טורבו",
    what: "דחיפה חזקה יותר",
    levels: ["מקורי", "טורבו כפול", "אינטרקולר", "שריקה של מטוס"],
    price: [0, 350, 950, 2300],
  },
  {
    id: "gears",
    zone: "gears",
    he: "גיר",
    what: "תאוצה",
    levels: ["מקורי", "יחס קצר", "גיר ראלי", "החלפה בהינף"],
    price: [0, 300, 850, 2000],
  },
  {
    id: "tyres",
    zone: "tyres",
    he: "צמיגים",
    what: "אחיזה ופניות",
    levels: ["מקוריים", "ספורט", "חצי סליק", "סליק"],
    price: [0, 300, 800, 1900],
  },
  {
    id: "tank",
    zone: "tank",
    he: "מיכל ניטרו",
    what: "הדלק מספיק לזמן ארוך",
    levels: ["מקורי", "בקבוק אחד", "שני בקבוקים", "מעבדה"],
    price: [0, 300, 900, 2100],
  },
];

/** The seven styles of bodywork; every slot has one to three of each. */
export const STYLES = {
  clean: "נקי",
  sport: "ספורט",
  rally: "ראלי",
  track: "מסלול",
  heavy: "כבד",
  future: "עתיד",
  mad: "סוף העולם",
};
/** The paint that shifts its colour (engine/shaders.js: prism); no finish goes over it. */
export const PRISM = "prism";
const part = (id, he, price, style, from) => ({ id, he, price, ...(style && { style }), ...(from && { from }) });
const paint = (id, he, hex, price = 150) => ({ id, he, hex, price });
/** Everything for the eye, by the letter it has in mods. The first of each is how the car came; from = the chapter of the story from which it is sold. */
export const LOOKS = {
  p: {
    he: "צבע",
    list: [
      paint("", "מקורי", null, 0),
      paint("red", "אדום קיבוץ", 0xc4161c),
      paint("orange", "תפוז גן שמואל", 0xf47a12),
      paint("yellow", "חמנייה", 0xf5c211),
      paint("lime", "ליים", 0x86c81e),
      paint("green", "ירוק טרקטור", 0x1c7a35),
      paint("teal", "טורקיז בריכה", 0x12a5a0),
      paint("sky", "תכלת", 0x5fb4e8),
      paint("blue", "כחול עבודה", 0x1f4fbf),
      paint("navy", "כחול לילה", 0x101f4a),
      paint("purple", "סגול", 0x6a2bb0),
      paint("pink", "ורוד מסטיק", 0xf06aa8),
      paint("sand", "חול", 0xc9a877),
      paint("choco", "שוקו", 0x5a3623),
      paint("white", "לבן", 0xf6f5f1),
      paint("black", "שחור", 0x101114),
      { ...paint(PRISM, "ההגשמה", 0xc7cdea, 2000), from: 6 }, // for whoever has finished the story: a mirror of many colours, and none of them yellow (the owner's wish)
    ],
  },
  f: {
    he: "גימור",
    list: [
      { id: "", he: "לכה", price: 0 },
      { id: "matte", he: "מט", price: 300 },
      { id: "metal", he: "מטאלי", price: 350 },
      { id: "pearl", he: "פנינה", price: 700, from: 2 },
      { id: "chrome", he: "כרום", price: 1500, from: 4 },
    ],
  },
  d: {
    he: "ציור על הרכב",
    list: [
      { id: "", he: "בלי", price: 0 },
      { id: "stripes", he: "פסי מרוץ", price: 200 },
      { id: "side", he: "פס צד", price: 200 },
      { id: "checks", he: "דגל משבצות", price: 300 },
      { id: "flames", he: "להבות", price: 450, from: 1 },
      { id: "drops", he: "כתמים של פרה", price: 350, from: 1 },
      { id: "camo", he: "הסוואה", price: 400, from: 2 },
      { id: "bolt", he: "ברק", price: 450, from: 2 },
      { id: "wheat", he: "שיבולים", price: 500, from: 3 },
      { id: "split", he: "חצי־חצי", price: 600, from: 3 },
      { id: "tiger", he: "טיגריס", price: 500, from: 2 },
      { id: "rust", he: "חלודה", price: 300, from: 1 },
      { id: "hex", he: "כוורת", price: 700, from: 3 },
      { id: "galaxy", he: "גלקסיה", price: 1200, from: 4 },
    ],
  },
  s: {
    he: "ספוילר",
    list: [
      part("", "בלי", 0, ""),
      part("lip", "שפה", 200, "clean"),
      part("duck", "זנב ברווז", 350, "clean"),
      part("wing", "כנף", 500, "sport", 1),
      part("twin", "דו־כנפי", 900, "sport", 2),
      part("rally", "כנף ראלי", 800, "rally", 1),
      part("bridge", "גשר", 700, "rally", 2),
      part("gt", "כנף GT", 1000, "track", 2),
      part("swan", "צוואר ברבור", 1400, "track", 3),
      part("beam", "קורת פלדה", 600, "heavy", 1),
      part("roll", "קשת גלגול", 900, "heavy", 2),
      part("halo", "טבעת", 1300, "future", 3),
      part("blades", "סנפירי אור", 1500, "future", 4),
      part("scrap", "גרוטאות", 750, "mad", 2),
      part("saws", "מסורים", 1300, "mad", 4),
    ],
  },

  b: {
    he: "פגוש קדמי",
    list: [
      part("", "מקורי", 0, ""),
      part("lip", "ספליטר", 300, "clean"),
      part("chin", "סנטר", 300, "clean"),
      part("race", "מרוץ", 700, "sport", 2),
      part("vents", "פתחי אוויר", 600, "sport", 1),
      part("rally", "ארבעה פנסים", 800, "rally", 1),
      part("canard", "קנארדים", 1100, "track", 3),
      part("bull", "ברזלים לשטח", 600, "heavy", 1),
      part("winch", "כננת", 900, "heavy", 2),
      part("light", "קו אור", 1000, "future", 3),
      part("shark", "לסתות", 1300, "future", 4),
      part("plow", "מפלסת", 900, "mad", 2),
      part("spikes", "קוצים וצמיגים", 1200, "mad", 3),
    ],
  },

  r: {
    he: "פגוש אחורי",
    list: [
      part("", "מקורי", 0, ""),
      part("tip", "אגזוז נסתר", 250, "clean"),
      part("fins", "דיפיוזר", 300, "sport"),
      part("twin", "אגזוז כפול", 450, "sport", 1),
      part("triple", "שלושה באמצע", 800, "sport", 2),
      part("flaps", "מגיני בוץ", 400, "rally", 1),
      part("tunnel", "דיפיוזר מרוץ", 1000, "track", 3),
      part("quad", "ארבעה אגזוזים", 900, "track", 3),
      part("step", "מדרגת פלדה", 600, "heavy", 1),
      part("spare", "גלגל רזרבי", 700, "heavy", 2),
      part("strip", "פס אור", 1000, "future", 3),
      part("jets", "סילונים", 1500, "future", 4),
      part("stacks", "ארובות", 900, "mad", 2),
      part("cage", "קוצים", 1100, "mad", 3),
    ],
  },

  k: {
    he: "חצאיות",
    list: [
      part("", "בלי", 0, ""),
      part("line", "קו דק", 150, "clean"),
      part("sport", "ספורט", 250, "sport"),
      part("wide", "גוף רחב", 900, "sport", 3),
      part("guards", "מגיני אבנים", 450, "rally", 1),
      part("board", "מדף קרבון", 900, "track", 2),
      part("steps", "מדרגות צינור", 500, "heavy", 1),
      part("boxy", "כנפיים מרובעות", 1000, "heavy", 3),
      part("edge", "להב אור", 900, "future", 3),
      part("gills", "זימים", 1200, "future", 4),
      part("plates", "לוחות פח", 800, "mad", 2),
      part("sidepipes", "אגזוז בצד", 950, "mad", 3),
    ],
  },

  w: {
    he: "חישוקים",
    list: [
      part("", "מקוריים", 0, ""),
      part("disc", "דיסק חלק", 350, "clean"),
      part("five", "חמש חישורים", 300, "clean"),
      part("wire", "חישורי תיל", 650, "clean", 1),
      part("pairs", "חמישה זוגות", 500, "sport", 1),
      part("blade", "להבים", 600, "sport", 2),
      part("star", "מגן דוד", 900, "sport", 3),
      part("gravel", "ראלי", 500, "rally", 1),
      part("mesh", "רשת", 450, "track", 1),
      part("dish", "צלחת", 700, "track", 2),
      part("steel", "פלדה", 300, "heavy", 1),
      part("lock", "טבעת ברגים", 800, "heavy", 2),
      part("tri", "שלוש זרועות", 1100, "future", 3),
      part("spikes", "קוצים", 900, "mad", 2),
      part("saw", "להב מסור", 1100, "mad", 4),
    ],
  },

  n: {
    he: "צבע החישוקים",
    list: [
      paint("", "כסף", 0xd4d9dd, 0),
      paint("black", "שחור", 0x17181b, 100),
      paint("gold", "זהב", 0xe0a526, 250),
      paint("bronze", "ברונזה", 0x9a6236, 200),
      paint("white", "לבן", 0xf4f4f1, 100),
      paint("red", "אדום", 0xc4161c, 150),
      paint("neon", "ליים", 0x9be51f, 200),
      paint("blue", "כחול", 0x2a66e0, 150),
    ],
  },
  t: {
    he: "חלונות",
    list: [
      { id: "", he: "שקופים", price: 0 },
      { id: "dark", he: "כהים", price: 200 },
      { id: "blue", he: "מראה כחולה", price: 400, from: 2 },
      { id: "fire", he: "מראה זהובה", price: 500, from: 3 },
    ],
  },
  l: {
    he: "לדים",
    list: [
      paint("", "בלי", null, 0),
      paint("blue", "כחול", 0x2f7bff, 400),
      paint("green", "ירוק", 0x33ff66, 400),
      paint("red", "אדום", 0xff2a22, 400),
      paint("pink", "ורוד", 0xff3fb4, 500),
      paint("white", "לבן", 0xdfe9ff, 400),
      paint("amber", "ענבר", 0xffa21f, 400),
      { ...paint("disco", "דיסקו", 0xffffff, 1200), from: 3 },
    ],
  },
  x: {
    he: "להבה",
    list: [
      paint("", "כתומה", 0xffa040, 0),
      paint("blue", "כחולה", 0x4a90ff, 250),
      paint("green", "ירוקה", 0x4dff7a, 250),
      paint("pink", "ורודה", 0xff5fc0, 300),
      paint("purple", "סגולה", 0xa35cff, 300),
    ],
  },
  o: {
    he: "על הגג",
    list: [
      part("", "כלום", 0, ""),
      part("melon", "אבטיחים", 250, ""),
      part("surf", "גלשן", 300, ""),
      part("bags", "מזוודות", 250, ""),
      part("bike", "אופניים", 300, ""),
      part("mattress", "מזרן קשור", 200, ""),
      part("taxi", "מונית", 350, ""),
      part("lights", "פס אורות", 500, "", 1),
      part("hens", "לול", 450, "", 1),
      part("tyres", "צמיגים וג׳ריקנים", 450, "", 1),
      part("tent", "אוהל גג", 600, "", 1),
      part("scoop", "כונס אוויר", 450, "", 2),
      part("boiler", "דוד שמש", 650, "", 2),
      part("falafel", "פלאפל", 700, "", 2),
      part("sukka", "סוכה", 800, "", 3),
      part("goat", "עז", 900, "", 3),
      part("dish", "צלחת לוויין", 550, "", 3),
      part("disco", "כדור דיסקו", 1100, "", 4),
      part("crown", "כתר", 1500, "", 4),
      part("cable", "רכבל", 900, "", 5),
      part("boar", "חזיר בר", 950, "", 5),
    ],
  },
};
/** Stickers for the back window: free, up to MOST of them. How they look: games/tools/stickers. */
export const MOST = 3;
export const STICKERS = [
  ["toda", "אבא תודה"],
  ["pagum", "אבא פגום"],
  ["achalti", "למה אכלתי אמא"],
  ["golani", "גולני"],
  ["nahal", "נח״ל"],
  ["shomer", "השומר הצעיר"],
  ["nachshon", "נחשונים"],
  ["merkazim", "מרכזים לצדק חברתי"],
  ["nanach", "נ נח"],
  ["noshem", "אני נושם"],
  ["yeush", "אין שום ייאוש"],
  ["krav", "קרבי זה הכי אחי"],
  ["hayot", "תנו לחיות לחיות"],
  ["hadash", "נהג חדש"],
  ["tinok", "תינוק ברכב"],
  ["merchak", "שמור מרחק"],
  ["eich", "איך הנהיגה שלי"],
  ["kulam", "של כולנו"],
  ["delek", "להחזיר עם דלק"],
  ["yam", "נוסעים לים"],
  ["beseder", "יהיה בסדר"],
  ["katan", "קטן עלינו"],
  ["tractor", "הרכב השני"],
  ["family", "המשפחה והעז"],
  ["hipus", "טרמפ לכרכור"],
].map(([id, he]) => ({ id, he }));
/** The colours a decal can have: those of the paints. */
export const DECAL_COLOURS = LOOKS.p.list.filter((o) => o.id && o.id !== PRISM);
export const hexOf = (k, id) => LOOKS[k].list.find((o) => o.id === (id || ""))?.hex ?? null;

export const STOCK = Object.freeze({ e: Object.freeze([0, 0, 0, 0, 0]) });
/** Whatever comes from a room or from an older version: only what exists, nothing else. */
export function clean(m) {
  const out = { e: [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.min(3, Math.floor(+m?.e?.[i] || 0)))) };
  for (const k of Object.keys(LOOKS)) {
    const id = k === "p" && m?.p === "gold" ? PRISM : m?.[k]; // what it was called for a day
    if (typeof id === "string" && id && LOOKS[k].list.some((o) => o.id === id)) out[k] = id;
  }
  if (Array.isArray(m?.g)) {
    const g = [...new Set(m.g)].filter((id) => STICKERS.some((o) => o.id === id)).slice(0, MOST);
    if (g.length) out.g = g;
  }
  if (typeof m?.c === "string" && DECAL_COLOURS.some((o) => o.id === m.c)) out.c = m.c;
  return out;
}
export const isStock = (m) => !m || (m.e.every((v) => !v) && Object.keys(m).length === 1);

/** What the upgrades do, as factors. All of it together is worth about as much as a good driver: enough to feel, not enough to win alone. */
export function power(m) {
  const [motor, turbo, gears, tyres, tank] = m?.e || STOCK.e;
  return {
    top: 1 + motor * 0.011,
    pull: 1 + gears * 0.09 + motor * 0.02,
    push: 1 + turbo * 0.016, // how fast a push is …
    last: 1 + turbo * 0.05, // … and how long one out of a slide lasts
    grip: 1 + tyres * 0.05,
    turn: 1 + tyres * 0.022,
    field: tyres * 0.015,
    burn: 1 + tank * 0.09, // how long a portion of fuel lasts
  };
}
/** The five upgrades as points on the scale of the cars themselves (speed, accel, handling: 1 … 5), and of the two things that all cars have alike: the push and the tank. */
export function gains(m) {
  const P = power(m);
  return {
    speed: (P.top - 1) / 0.011,
    accel: (P.pull - 1) / 0.14,
    handling: ((P.grip - 1) / 0.06 + (P.turn - 1) / 0.05) / 2,
    push: (m?.e || STOCK.e)[1],
    tank: (m?.e || STOCK.e)[4],
  };
}
/** Everything that this look and tuning would cost, new. */
export function worth(m) {
  let sum = 0;
  (m?.e || []).forEach((v, i) => {
    for (let k = 1; k <= v; k++) sum += TUNE[i].price[k];
  });
  for (const k of Object.keys(LOOKS)) sum += LOOKS[k].list.find((o) => o.id === (m?.[k] || ""))?.price || 0;
  return sum;
}

/** A look for a computer driver, always the same for the same number: how = 0 (plain) … 1 (everything). */
export function dressUp(seed, how) {
  let a = (seed * 7919 + 13) | 0;
  const r = () => {
    a = (a * 1103515245 + 12345) & 0x7fffffff;
    return a / 0x7fffffff;
  };
  const m = { e: [0, 0, 0, 0, 0] };
  for (const k of Object.keys(LOOKS)) {
    const list = LOOKS[k].list.filter((o) => o.id !== PRISM); // that one has to be won
    if (r() < how) m[k] = list[1 + Math.floor(r() * (list.length - 1))].id;
  }
  if (r() < how + 0.15) m.g = [STICKERS[Math.floor(r() * STICKERS.length)].id];
  if (m.d) m.c = DECAL_COLOURS[Math.floor(r() * DECAL_COLOURS.length)].id;
  return clean(m);
}
