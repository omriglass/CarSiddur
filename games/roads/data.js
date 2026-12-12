// Data -> world. Real data comes from ../data/roads.json (tools/export-roads.mjs); a seeded fake set also exists.
// The world has HOMES (where trips start and end) and DESTINATIONS of four kinds. Every building is a rectangle that
// is entered only through a short driveway cell (a "port").
export const COLS = 16, ROWS = 30;
export const TYPES = [
  { id: "city", name: "עיר וים", color: "#2456b8" },
  { id: "health", name: "בריאות", color: "#e35d9c" },
  { id: "train", name: "רכבת", color: "#e9a11b" },
  { id: "other", name: "יישובים", color: "#1f8a5f" },
  { id: "sea", name: "חוף הים", color: "#74c4ee" },
];

export function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function loadReal() {
  const r = await fetch("../data/roads.json", { cache: "no-store" });
  if (!r.ok) throw new Error("roads.json " + r.status);
  return r.json();
}

// the fleet, as in the packing game
const CARS = ["ברונו", "חושי", "טוסיה", "מישל", "מריסה", "סילביה", "ריטה", "שרק", "נחמן", "סוזי", "דפני", "אוטויינר"];
const HOUSE_WT = 0.12; // how many trips a small house makes, next to the main home's 1
const PRE = ["כפר", "נחל", "עין", "תל", "גבעת", "רמת", "מעלה", "בית"];
const POST = ["זית", "תמר", "שקד", "אלון", "דקל", "רימון", "חרוב", "צאלון", "גפן", "אורן", "שיקמה", "דובדבן"];

// kind of each real destination; unique ones are named landmarks with a richer look
const KIND = { "חיפה": ["city", 1], "תל אביב": ["city", 1], "חדרה": ["sea"], "נתניה": ["sea"], "חוף הכרמל": ["sea"], "הרצליה": ["sea"], "רעננה": ["city"], "רמת גן": ["city"], "אשדוד": ["city"], "ירושלים": ["city"], "נהריה": ["city"], "חריש": ["other"], "בנימינה": ["other"], "פרדס חנה": ["other"], "כפר גליקסון": ["other"], "צומת כרכור": ["other"] };
const HOMES = ["גבעת חביבה", "עין שמר", "גן שמואל", "מענית", "להבות חביבה", "מצר", "ברקאי"];
const TOWN_TYPES = ["other", "sea", "train", "city", "health", "other"]; // the colour of each small town, in order of appearance
const USE = ["חריש", "בנימינה", "פרדס חנה", "כפר גליקסון", "חיפה", "תל אביב", "חדרה", "חוף הכרמל"]; // real places that become destinations

export function fakeData(seed) {
  const rnd = mulberry(seed * 7919 + 13);
  const used = new Set();
  const nm = () => { let n; do n = PRE[Math.floor(rnd() * PRE.length)] + " " + POST[Math.floor(rnd() * POST.length)]; while (used.has(n)); used.add(n); return n; };
  const mk = (name, kind, unique, km) => {
    const ang = rnd() * Math.PI * 2;
    const peaks = [7 + rnd() * 2, 12 + rnd() * 2, 16 + rnd() * 2].filter(() => rnd() < 0.7);
    if (!peaks.length) peaks.push(9);
    const hours = Array.from({ length: 24 }, (_, h) => Math.round(100 * peaks.reduce((s, p) => s + Math.exp(-((h - p) ** 2) / 4), 0)));
    const dows = [10, 9, 9, 9, 10, 5, 3].map((v) => Math.round(v * (0.7 + rnd() * 0.6)));
    return { name, kind, unique, lat: 32.45 + (Math.cos(ang) * km) / 111, lng: 35.02 + (Math.sin(ang) * km) / 94, requests: Math.round(20 + rnd() * 120), hours, dows };
  };
  const dests = [
    mk(nm(), "other", 0, 4 + rnd() * 6), mk(nm(), "other", 0, 6 + rnd() * 8), mk(nm(), "other", 0, 8 + rnd() * 10), mk(nm(), "other", 0, 10 + rnd() * 10),
    mk(nm(), "city", 0, 14 + rnd() * 10), mk(nm(), "sea", 0, 18 + rnd() * 20), mk("העיר הגדולה", "city", 1, 40 + rnd() * 30), mk("עיר החוף", "sea", 1, 30 + rnd() * 30),
    mk("מרפאה", "health", 0, 8 + rnd() * 8), mk("בית החולים", "health", 1, 20 + rnd() * 20),
    mk("תחנה", "train", 0, 8 + rnd() * 8), mk("תחנה מרכזית", "train", 1, 25 + rnd() * 20),
  ];
  return { fake: true, home: { name: "הקיבוץ", lat: 32.45, lng: 35.02 }, homes: [nm(), nm(), nm(), nm(), nm(), nm()], destinations: dests };
}

const norm = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length || 1; return a.map((v) => v / m); };
const smooth = (hf) => hf.map((v, h) => Math.max(0.04, 0.25 * hf[(h + 23) % 24] + 0.5 * v + 0.25 * hf[(h + 1) % 24]));

// the real list, with the landmarks real data lacks (a hospital, a station) invented next to real places
function realDestinations(raw) {
  const by = new Map(raw.destinations.map((d) => [d.name, d]));
  const out = USE.map((n) => by.get(n)).filter(Boolean).map((d) => ({ ...d, kind: KIND[d.name]?.[0] ?? "other", unique: !!KIND[d.name]?.[1] }));
  const mk = (base, name, kind, unique, dlat, dlng, share) => { const b = by.get(base); return b ? { ...b, name, kind, unique, lat: b.lat + dlat, lng: b.lng + dlng, requests: Math.round(b.requests * share), invented: true } : null; };
  return [...out, mk("בנימינה", "מרפאה", "health", 0, 0.01, 0.01, 0.4), mk("חיפה", "בית החולים", "health", 1, -0.3, -0.06, 0.5), mk("חיפה", "תחנת הרכבת", "train", 1, 0.004, 0.012, 0.6), mk("בנימינה", "תחנת בנימינה", "train", 0, 0.004, 0.004, 0.3)].filter(Boolean);
}

// where a cell is, in cell units. Keys from COLS * ROWS up are points of an overpass, placed by the simulation.
export const AIR = new Map();
export const cx = (k) => (k < COLS * ROWS ? k % COLS : AIR.get(k)?.x ?? 0), cy = (k) => (k < COLS * ROWS ? (k / COLS) | 0 : AIR.get(k)?.y ?? 0);

// Place everything on the cell grid. Distances are compressed with a sqrt so far cities still fit.
export function buildWorld(raw, seed = 1) {
  const rnd = mulberry(seed * 31 + 5);
  const dd = raw.fake ? raw.destinations : realDestinations(raw);
  const homeNames = raw.fake ? [raw.home.name, ...raw.homes] : HOMES;
  const globalH = norm(raw.hours ?? new Array(24).fill(1).map((_, h) => 1 + Math.exp(-((h - 9) ** 2) / 8) + Math.exp(-((h - 16) ** 2) / 8)));
  const globalD = norm(raw.dows ?? [10, 9, 9, 9, 10, 4, 3]);
  const ctr = { x: 8, y: 14 };
  // the wadi: a 4-connected meandering barrier south of the kibbutz
  const river = new Set(), ph = rnd() * 6, y0 = ctr.y + 3;
  let prevY = null;
  for (let x = 0; x < COLS; x++) {
    const y = Math.round(y0 + 1.5 * Math.sin(x * 0.6 + ph)), lo = prevY === null ? y : Math.min(prevY, y), hi = prevY === null ? y : Math.max(prevY, y);
    for (let yy = lo; yy <= hi; yy++) river.add(yy * COLS + x);
    prevY = y;
  }
  // the same wadi, going on beyond the playable map (only drawn)
  const yAt = (x) => Math.round(y0 + 1.5 * Math.sin(x * 0.6 + ph)), riverOut = new Set();
  for (const [from, step] of [[-1, -1], [COLS, 1]]) for (let n = 0, x = from; n < 60; n++, x += step) {
    const a = yAt(x), b = yAt(x - step);
    for (let y = Math.min(a, b); y <= Math.max(a, b); y++) riverOut.add((y + 200) * 1000 + x + 200);
  }
  const foot = new Set(), used = new Set(); // cells that are footprints / ports, for spacing
  const blocked = (x, y) => x < 0 || y < 0 || x >= COLS || y >= ROWS || river.has(y * COLS + x);
  const buildings = [];
  const fits = (x, y, w, h) => {
    if (x < 1 || y < 1 || x + w > COLS - 1 || y + h > ROWS - 1) return false;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (y + j) * COLS + x + i;
      if (river.has(k) || used.has(k) || foot.has(k) || [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => river.has(k + dy * COLS + dx)))) return false; // foot = every other footprint plus a one-cell ring
    }
    return true;
  };
  const pickPorts = (b, nPorts) => {
    const cands = [];
    for (let i = 0; i < b.w; i++) { cands.push({ x: b.x + i, y: b.y - 1, side: "n" }, { x: b.x + i, y: b.y + b.h, side: "s" }); }
    for (let j = 0; j < b.h; j++) { cands.push({ x: b.x - 1, y: b.y + j, side: "w" }, { x: b.x + b.w, y: b.y + j, side: "e" }); }
    const ports = [];
    for (let n = 0; n < nPorts; n++) {
      let pick = null;
      for (const c of cands) {
        const k = c.y * COLS + c.x;
        if (blocked(c.x, c.y) || used.has(k) || c.x < 1 || c.y < 1 || c.x > COLS - 2 || c.y > ROWS - 2) continue;
        if (ports.some((p) => p.k === k || (p.side === c.side && Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 2))) continue;
        // not touching another building's footprint
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const qx = c.x + dx, qy = c.y + dy; return used.has(qy * COLS + qx) && !(qx >= b.x && qx < b.x + b.w && qy >= b.y && qy < b.y + b.h); })) continue;
        let sc = Math.hypot(c.x - ctr.x, c.y - ctr.y) + rnd() * 0.05;
        if (n === 1) sc -= 2.5 * (ports[0].side !== c.side ? 1 : 0) + 0.8 * Math.hypot(c.x - ports[0].x, c.y - ports[0].y);
        if (!pick || sc < pick.sc) pick = { ...c, sc };
      }
      if (!pick) break;
      ports.push({ k: pick.y * COLS + pick.x, x: pick.x, y: pick.y, side: pick.side });
    }
    return ports;
  };
  const addBuilding = (b, tx, ty, nPorts) => {
    const spots = [];
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (fits(x, y, b.w, b.h)) spots.push({ x, y, d: Math.hypot(x + b.w / 2 - tx, y + b.h / 2 - ty) + rnd() * 0.02 });
    spots.sort((p, q) => p.d - q.d);
    for (const sp of spots) {
      b.x = sp.x; b.y = sp.y;
      const ports = pickPorts(b, nPorts);
      if (!ports.length) continue;
      b.ports = ports;
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) used.add((b.y + j) * COLS + b.x + i);
      ports.forEach((p) => used.add(p.k));
      for (let j = -1; j <= b.h; j++) for (let i = -1; i <= b.w; i++) foot.add((b.y + j) * COLS + b.x + i);
      b.id = buildings.length; buildings.push(b);
      return b;
    }
    return null; // a full map: this one is left out
  };
  // homes first (fixed spots), the main one in the middle
  const homeTargets = [[8, 14], [13, 10], [3, 10], [13, 22], [4, 22], [8, 7], [8, 27]];
  const typeTotals = TYPES.map(() => 0);
  dd.forEach((d) => { typeTotals[TYPES.findIndex((t) => t.id === d.kind)] += d.requests; });
  const shareTot = typeTotals.reduce((a, b) => a + b, 0) || 1;
  const mix = typeTotals.map((v) => (0.5 * v) / shareTot + 0.5 / TYPES.length).map((v) => v * (0.55 + rnd() * 0.9)), ms = mix.reduce((a, b) => a + b, 0);
  const main = addBuilding({ kind: "home", name: homeNames[0], type: -1, w: 2, h: 2, wt: 1, mix: mix.map((v) => v / ms) }, homeTargets[0][0], homeTargets[0][1], 2);
  // small towns: a block of 3 x 3 cells that fills with 4-7 one-cell houses of one colour, starting from one of them
  const towns = homeNames.slice(1).map((name, n) => {
    const type = TYPES.findIndex((t) => t.id === TOWN_TYPES[n]), [tx, ty] = homeTargets[n + 1], spots = [];
    for (let y = 1; y < ROWS - 3; y++) for (let x = 1; x < COLS - 3; x++) if (fits(x, y, 3, 3)) spots.push({ x, y, d: Math.hypot(x + 1.5 - tx, y + 1.5 - ty) });
    if (!spots.length) return null;
    const { x, y } = spots.sort((p, q) => p.d - q.d)[0], block = { x0: x, y0: y, x1: x + 3, y1: y + 3 };
    const cells = []; // the middle stays empty: that is the town's little square
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { used.add((y + j) * COLS + x + i); if (i !== 1 || j !== 1) cells.push({ x: x + i, y: y + j, r: rnd() }); }
    for (let j = -1; j <= 3; j++) for (let i = -1; i <= 3; i++) foot.add((y + j) * COLS + x + i);
    const at = cells.splice(Math.floor(rnd() * cells.length), 1)[0], count = 4 + Math.floor(rnd() * 4);
    cells.sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) + p.r - Math.hypot(q.x - at.x, q.y - at.y) - q.r);
    return [at, ...cells.slice(0, count - 1)].map((c, h) => {
      const b = { kind: "home", house: true, first: h === 0, town: n, name, type, block, x: c.x, y: c.y, w: 1, h: 1, wt: HOUSE_WT, mix: TYPES.map((_, t) => (t === type ? 1 : 0)), id: buildings.length };
      b.ports = [{ k: c.y * COLS + c.x, x: c.x, y: c.y, side: "c" }]; // the house cell itself is the entrance; its one road leaves in any of 8 directions
      buildings.push(b);
      return b;
    });
  }).filter(Boolean);
  // destinations in order of closeness, placed by direction x sqrt(distance)
  const rel = dd.map((d) => {
    const dy = -(d.lat - raw.home.lat) * 111, dx = (d.lng - raw.home.lng) * 111 * Math.cos((raw.home.lat * Math.PI) / 180);
    const km = Math.max(1, Math.hypot(dx, dy)), r = Math.sqrt(km);
    return { d, vx: (dx / km) * r, vy: (dy / km) * r, km };
  });
  const sx = 6.8 / Math.max(2, ...rel.map((v) => Math.abs(v.vx))), sy = 13.5 / Math.max(2, ...rel.map((v) => Math.abs(v.vy)));
  const placeOrder = [...rel].sort((a, b) => (b.d.unique ? 1 : 0) - (a.d.unique ? 1 : 0) || a.km - b.km); // landmarks get their spots first
  const T = (id) => TYPES.findIndex((t) => t.id === id);
  const globalMean = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const dests = placeOrder.map((o, i) => {
    const d = o.d;
    let vx = o.vx * sx, vy = o.vy * sy;
    const len = Math.hypot(vx, vy);
    if (len < 4.2) { const f = 4.2 / Math.max(0.01, len); vx *= f; vy *= f; }
    const big = !!d.unique;
    const b = { kind: "dest", name: d.name, type: T(d.kind), unique: big, w: big ? 3 : 2, h: 2, requests: d.requests, km: Math.round(o.km), slots: big ? 4 : 2 };
    const own = norm(d.hours.some((v) => v > 0) ? d.hours : globalH);
    b.hf = smooth(own.map((v, h) => 0.5 * v + 0.5 * globalH[h]));
    const ownD = norm(d.dows.some((v) => v > 0) ? d.dows : globalD);
    b.df = ownD.map((v, k) => Math.max(0.3, 0.5 * v + 0.5 * globalD[k]));
    return addBuilding(b, ctr.x + vx, ctr.y + vy, big || i % 3 === 0 ? 2 : 1);
  }).filter(Boolean);
  // demand shape per kind: the mean of its destinations' hourly / weekday profiles
  const typeHf = TYPES.map((_, t) => { const ds = dests.filter((d) => d.type === t); return ds.length ? norm(Array.from({ length: 24 }, (_, h) => globalMean(ds.map((d) => d.hf[h])))) : globalH; });
  const typeDf = TYPES.map((_, t) => { const ds = dests.filter((d) => d.type === t); return ds.length ? norm(Array.from({ length: 7 }, (_, k) => globalMean(ds.map((d) => d.df[k])))) : globalD; });
  // reveal order: first the kibbutz and its nearest ordinary place, then a rhythm of new kinds, homes and landmarks
  const ids = { H: towns.map((t) => t[0].id) };
  const pool = [...dests].sort((a, b) => a.km - b.km);
  const take = (type, unique) => { let i = pool.findIndex((d) => d.type === T(type) && !!d.unique === !!unique); if (i < 0) i = pool.findIndex((d) => d.type === T(type)); return i < 0 ? null : pool.splice(i, 1)[0].id; };
  const pattern = ["other", "health", "H", "sea", "other", "H", "train", "H", "city:u", "H", "health:u", "H", "sea", "train:u", "H", "city:u"];
  const order = [];
  pattern.forEach((t) => { const id = t === "H" ? ids.H.shift() : take(t.split(":")[0], t.endsWith(":u")); if (id != null) order.push(id); });
  pool.forEach((d) => order.push(d.id));
  const first = order.shift();
  return { cols: COLS, rows: ROWS, buildings, homes: [main.id, ...towns.flat().map((h) => h.id)], start: [main.id, first], order, fill: towns.map((t) => t.slice(1).map((h) => h.id)), river, riverOut, carNames: CARS, typeHf, typeDf, fake: !!raw.fake, totalRequests: raw.destinations.reduce((s, d) => s + (d.requests ?? 0), 0), home: { x: main.x, y: main.y, name: main.name } };
}
