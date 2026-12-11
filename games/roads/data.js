// Data -> world. Real data comes from ../data/roads.json (tools/export-roads.mjs); a seeded fake set also exists.
export const COLS = 13, ROWS = 22;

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

const PRE = ["כפר", "נחל", "עין", "תל", "גבעת", "רמת", "מעלה", "בית"];
const POST = ["זית", "תמר", "שקד", "אלון", "דקל", "רימון", "חרוב", "צאלון", "גפן", "אורן", "שיקמה", "דובדבן"];
const CARS = ["ברונו", "חושי", "טוסיה", "מישל", "מריסה", "סילביה", "ריטה", "שרק"];

export function fakeData(seed) {
  const rnd = mulberry(seed * 7919 + 13);
  const used = new Set();
  const dests = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    let name;
    do name = PRE[Math.floor(rnd() * PRE.length)] + " " + POST[Math.floor(rnd() * POST.length)]; while (used.has(name));
    used.add(name);
    const km = i < 3 ? 6 + rnd() * 28 : 4 + Math.pow(rnd(), 1.9) * 120, ang = rnd() * Math.PI * 2;
    const peaks = [7 + rnd() * 2, 12 + rnd() * 2, 16 + rnd() * 2].filter(() => rnd() < 0.7);
    if (!peaks.length) peaks.push(9);
    const hours = Array.from({ length: 24 }, (_, h) => Math.round(100 * peaks.reduce((s, p) => s + Math.exp(-((h - p) ** 2) / 4), 0)));
    const dows = [10, 9, 9, 9, 10, 5, 3].map((v) => Math.round(v * (0.7 + rnd() * 0.6)));
    dests.push({ name, lat: 32.45 + (Math.cos(ang) * km) / 111, lng: 35.02 + (Math.sin(ang) * km) / 94, requests: Math.round(8 + rnd() * rnd() * 200), avgPeople: 1.2, firstWeek: 1 + Math.floor(i / 2) + Math.floor(rnd() * 2), hours, dows });
  }
  dests.sort((a, b) => a.firstWeek - b.firstWeek);
  return { fake: true, home: { name: "הקיבוץ", lat: 32.45, lng: 35.02 }, cars: CARS, destinations: dests };
}

const norm = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length || 1; return a.map((v) => v / m); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 1; };

// Place everything on the cell grid. Distances are compressed with a sqrt so far cities still fit.
export function buildWorld(raw, seed = 1) {
  const rnd = mulberry(seed * 31 + 5);
  const home = { name: raw.home.name, x: 6, y: 11 };
  const globalH = norm(raw.hours ?? new Array(24).fill(1).map((_, h) => 1 + Math.exp(-((h - 9) ** 2) / 8) + Math.exp(-((h - 16) ** 2) / 8)));
  const globalD = norm(raw.dows ?? [10, 9, 9, 9, 10, 4, 3]);
  const med = median(raw.destinations.map((d) => d.requests));
  // appearance order: real order, tiny places later so the first three are worth driving to
  const list = [...raw.destinations].map((d, i) => ({ d, i, k: i + (d.requests < 10 ? 5 : 0) + (Math.hypot((d.lat - raw.home.lat) * 111, (d.lng - raw.home.lng) * 94) > 35 ? 6 : 0) })).sort((a, b) => a.k - b.k).map((o) => o.d);
  // a few invented places beside real ones, so rides between places make sense (train station by Haifa, ...)
  if (!raw.fake) {
    const at = list.findIndex((d) => d.name === "חיפה");
    if (at >= 0) {
      const h = list[at], mk = (name, dlat, dlng, share) => ({ ...h, name, lat: h.lat + dlat, lng: h.lng + dlng, requests: Math.round(h.requests * share), firstWeek: h.firstWeek, invented: true });
      list.splice(at + 1, 0, mk("תחנת הרכבת", 0.004, 0.012, 0.5), mk("האוניברסיטה", -0.032, 0.03, 0.35));
    }
  }
  list.splice(14);
  const taken = new Set([home.y * COLS + home.x]);
  const placed = [{ x: home.x, y: home.y }];
  // direction x sqrt(distance), then stretched (independently in x and y) so the farthest places reach the map edges
  const vec = list.map((d) => {
    const dy = -(d.lat - raw.home.lat) * 111, dx = (d.lng - raw.home.lng) * 111 * Math.cos((raw.home.lat * Math.PI) / 180);
    const km = Math.max(1, Math.hypot(dx, dy)), r = Math.sqrt(km);
    return { vx: (dx / km) * r, vy: (dy / km) * r, km };
  });
  const sx = 5.0 / Math.max(2, ...vec.map((v) => Math.abs(v.vx))), sy = 9.4 / Math.max(2, ...vec.map((v) => Math.abs(v.vy)));
  const dests = list.map((d, idx) => {
    const km = vec[idx].km;
    let vx = vec[idx].vx * sx, vy = vec[idx].vy * sy;
    const len = Math.hypot(vx, vy);
    if (len < 3.6) { const f = 3.6 / Math.max(0.01, len); vx *= f; vy *= f; }
    let x = Math.round(home.x + vx), y = Math.round(home.y + vy);
    // nearest free cell that is at least 2.4 cells from every other node
    let best = null;
    for (let ry = 1; ry < ROWS - 1; ry++) for (let rx = 1; rx < COLS - 1; rx++) {
      if (placed.some((p) => Math.hypot(p.x - rx, p.y - ry) < 2.8)) continue;
      const dd = Math.hypot(rx - x, ry - y) + rnd() * 0.01;
      if (!best || dd < best.dd) best = { rx, ry, dd };
    }
    x = best.rx; y = best.ry; placed.push({ x, y }); taken.add(y * COLS + x);
    const own = norm(d.hours.some((v) => v > 0) ? d.hours : globalH);
    let hf = own.map((v, h) => 0.5 * v + 0.5 * globalH[h]);
    hf = hf.map((v, h) => Math.max(0.04, 0.25 * hf[(h + 23) % 24] + 0.5 * v + 0.25 * hf[(h + 1) % 24]));
    const ownD = norm(d.dows.some((v) => v > 0) ? d.dows : globalD);
    const df = ownD.map((v, i) => Math.max(0.3, 0.5 * v + 0.5 * globalD[i]));
    return { idx, name: d.name, x, y, requests: d.requests, firstWeek: d.firstWeek, w: Math.min(1.7, Math.max(0.6, Math.sqrt(d.requests / med))) / (1 + km / 70), hf, df, ink: idx % 8, shape: (idx * 3 + Math.floor(idx / 8)) % 7, km: Math.round(km), lat: d.lat, lng: d.lng, partners: [] };
  });
  dests.forEach((a, i) => dests.forEach((b, j) => {
    if (i !== j && Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 94) <= 22) a.partners.push(j);
  }));
  // wadi: a 4-connected meandering barrier south of home, never on a node
  const river = new Set();
  const ph = rnd() * 6, y0 = home.y + 3;
  let prev = null;
  for (let x = 0; x < COLS; x++) {
    const y = Math.round(y0 + 1.5 * Math.sin(x * 0.6 + ph));
    const lo = prev === null ? y : Math.min(prev, y), hi = prev === null ? y : Math.max(prev, y);
    for (let yy = lo; yy <= hi; yy++) river.add(yy * COLS + x);
    prev = y;
  }
  for (const k of taken) river.delete(k);
  return { home, dests, river, cars: raw.cars, fake: !!raw.fake, totalRequests: raw.destinations.reduce((s, d) => s + d.requests, 0) };
}
