// What can be done to a car: five things under the bonnet and round the wheels that make it faster, and everything that only makes it look like yours. Pure data and pure
// functions: the rules read power(), the pictures read the rest, the garage reads names and prices, and friends in a room send clean() to each other.
// mods = { e: [motor, turbo, gears, tyres, tank] each 0…3, p: paint, f: finish, d: decal, c: its colour, s: spoiler, b: front, r: rear, k: skirts, w: rims, n: colour of the rims,
//          t: windows, l: light under the car, x: flame of the exhaust, o: on the roof }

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
      { ...paint("gold", "ההגשמה", 0xe2a81e, 2000), from: 5 }, // for whoever has finished the story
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
    he: "מדבקות",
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
      { id: "galaxy", he: "גלקסיה", price: 1200, from: 4 },
    ],
  },
  s: {
    he: "ספוילר",
    list: [
      { id: "", he: "בלי", price: 0 },
      { id: "lip", he: "שפה", price: 200 },
      { id: "wing", he: "כנף", price: 500, from: 1 },
      { id: "gt", he: "כנף GT", price: 1000, from: 2 },
      { id: "twin", he: "דו־כנפי", price: 1400, from: 3 },
    ],
  },
  b: {
    he: "פגוש קדמי",
    list: [
      { id: "", he: "מקורי", price: 0 },
      { id: "lip", he: "ספליטר", price: 300 },
      { id: "race", he: "מרוץ", price: 700, from: 2 },
      { id: "bull", he: "ברזלים לשטח", price: 600, from: 1 },
    ],
  },
  r: {
    he: "פגוש אחורי",
    list: [
      { id: "", he: "מקורי", price: 0 },
      { id: "fins", he: "דיפיוזר", price: 300 },
      { id: "twin", he: "אגזוז כפול", price: 450, from: 1 },
      { id: "quad", he: "ארבעה אגזוזים", price: 900, from: 3 },
    ],
  },
  k: {
    he: "חצאיות",
    list: [
      { id: "", he: "בלי", price: 0 },
      { id: "sport", he: "ספורט", price: 250 },
      { id: "wide", he: "גוף רחב", price: 900, from: 3 },
    ],
  },
  w: {
    he: "חישוקים",
    list: [
      { id: "", he: "מקוריים", price: 0 },
      { id: "five", he: "חמש חישורים", price: 300 },
      { id: "mesh", he: "רשת", price: 450, from: 1 },
      { id: "blade", he: "להבים", price: 600, from: 2 },
      { id: "dish", he: "צלחת", price: 700, from: 2 },
      { id: "star", he: "מגן כוכב", price: 900, from: 3 },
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
      { id: "", he: "כלום", price: 0 },
      { id: "melon", he: "אבטיחים", price: 250 },
      { id: "surf", he: "גלשן", price: 300 },
      { id: "lights", he: "פס אורות", price: 500, from: 1 },
      { id: "scoop", he: "כונס אוויר", price: 450, from: 2 },
      { id: "goat", he: "עז", price: 900, from: 3 },
    ],
  },
};
/** The colours a decal can have: those of the paints. */
export const DECAL_COLOURS = LOOKS.p.list.slice(1);
export const hexOf = (k, id) => LOOKS[k].list.find((o) => o.id === (id || ""))?.hex ?? null;

export const STOCK = Object.freeze({ e: Object.freeze([0, 0, 0, 0, 0]) });
/** Whatever comes from a room or from an older version: only what exists, nothing else. */
export function clean(m) {
  const out = { e: [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.min(3, Math.floor(+m?.e?.[i] || 0)))) };
  for (const k of Object.keys(LOOKS)) {
    const id = m?.[k];
    if (typeof id === "string" && id && LOOKS[k].list.some((o) => o.id === id)) out[k] = id;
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
    const { list } = LOOKS[k];
    if (r() < how) m[k] = list[1 + Math.floor(r() * (list.length - 1))].id;
  }
  if (m.d) m.c = DECAL_COLOURS[Math.floor(r() * DECAL_COLOURS.length)].id;
  return clean(m);
}
