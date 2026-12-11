// Rides → playable chains. Real data from ../data/runner.json (see games/tools/export-runner.mjs), else made-up rides.
const WD = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
export const dayLabel = (date) => { const [y, m, d] = date.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return `יום ${WD[w]} ${d}.${m}`; };
export const hhmm = (min) => { min = Math.round(min); return String(Math.floor(min / 60) % 24).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); };

const COMMON = ["נועם", "דנה", "יובל", "מאיה", "איתי", "שירה", "עומר", "תמר", "גל", "רוני", "אורי", "ליאור", "נטע", "דור", "הילה", "אסף", "מיכל", "עידו", "רותם", "שקד"];
const STOPS = ["תחנת הדלק", "צומת מגידו", "הכניסה למושב", "הקניון", "התחנה המרכזית", "בית החולים"];
const hashStr = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** riders (first names, the driver excluded: that is the player) and the stops where some of them get off */
function planRide(r, i, key) {
  let seed = hashStr(key + r.dest) % 2147483647 || 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const real = (r.names || []).slice(1).filter(Boolean), driver = (r.names || [])[0] || null;
  const want = [2, 3, 5, 6, 7][Math.min(i, 4)], total = Math.max(1, Math.min(8, Math.max(real.length, want)));
  const riders = real.slice(0, 8);
  const pool = COMMON.filter((n) => !riders.includes(n) && n !== driver);
  while (riders.length < total) riders.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0] || "אורח");
  let m = total > 4 ? Math.ceil((total - 4) / 3) : 0;
  const realStops = [...new Set((r.stopNames || []).filter((x) => x && x !== "גבעת חביבה" && x !== r.dest))];
  m = Math.min(Math.max(m, Math.min(realStops.length, 2)), total - 1);
  const stations = realStops.slice(0, m); const sp = STOPS.filter((x) => !stations.includes(x));
  while (stations.length < m) stations.push(sp.splice(Math.floor(rnd() * sp.length), 1)[0]);
  return { riders, stations, driver };
}

function chainsFrom(days) {
  const out = [];
  for (const day of days) {
    const by = new Map();
    for (const r of day.rides) { if (!r.dest || !(r.mins >= 0)) continue; if (!by.has(r.car)) by.set(r.car, []); by.get(r.car).push(r); }
    let best = null;
    for (const [car, rides] of by) { rides.sort((a, b) => a.start - b.start); if (!best || rides.length > best.rides.length) best = { car, rides }; }
    if (!best) continue;
    const rides = best.rides.slice(0, 5).map((r, i, a) => ({
      dest: r.dest, km: r.km ?? Math.round((r.mins || 20) * 0.8), mins: r.mins || 20, start: r.start, end: r.end,
      nextStart: i + 1 < a.length ? a[i + 1].start : null, ...planRide(r, i, day.date + best.car),
    }));
    for (const rd of rides) rd.people = rd.riders.length;
    out.push({ key: `${day.date}|${best.car}`, date: day.date, car: best.car, carIdx: 0, rides });
  }
  return out;
}

function fake(cars) {
  const places = [["עפולה", 14, 18], ["חיפה", 42, 45], ["נצרת", 22, 28], ["בית שאן", 38, 40], ["תל אביב", 98, 95], ["טבריה", 44, 48], ["יקנעם", 30, 32], ["קריית אתא", 36, 42], ["מגדל העמק", 11, 14], ["חדרה", 62, 60]];
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days = [];
  for (let i = 0; i < 12; i++) {
    const car = cars[i % cars.length]; let t = 7 * 60 + Math.floor(rnd() * 90); const rides = [];
    for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) { const p = places[Math.floor(rnd() * places.length)]; const end = t + p[2] * 2 + 40; rides.push({ car, dest: p[0], km: p[1], mins: p[2], start: t, end, adults: 1 + Math.floor(rnd() * 3), kids: rnd() > 0.8 ? 1 : 0, stops: 0 }); t = end + 40 + Math.floor(rnd() * 90); }
    days.push({ date: `2026-11-${String(2 + i).padStart(2, "0")}`, rides });
  }
  return days;
}

export async function loadChains() {
  let cars = ["ברונו", "שרק", "טוסיה"], days = null, real = false;
  try {
    const r = await fetch("../data/runner.json", { cache: "no-cache" });
    if (r.ok) { const d = await r.json(); if (d.days?.length) { days = d.days; if (d.cars?.length) cars = d.cars; real = true; } }
  } catch (e) { /* made-up rides */ }
  if (!days) days = fake(cars);
  let chains = chainsFrom(days);
  const long = chains.filter((c) => c.rides.length >= 2);
  chains = (long.length >= 6 ? long : chains).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40);
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (const c of chains) c.carIdx = hash(c.car) % 8;
  return { chains, real };
}
