// What makes a real day worth choosing (the busiest, the earliest, one car's big day…), from the rides themselves.
const nice = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const isSat = (d) => new Date(d.date + "T12:00:00Z").getUTCDay() === 6;
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

/** @returns [{ day, title, why }] — each day at most once, the most striking first */
export function specialDays(days, carName) {
  const pool = days.filter((d) => d.rides.length >= 6), out = [], used = new Set();
  const pick = (title, score, why, from = pool) => {
    let best = null, top = -Infinity;
    for (const d of from) { if (used.has(d.date)) continue; const s = score(d); if (s != null && s > top) { top = s; best = d; } }
    if (!best) return;
    used.add(best.date);
    out.push({ day: best, title: typeof title === "function" ? title(best) : title, why: why(best) });
  };
  const riders = (d) => d.rides.reduce((n, r) => n + (r.people || 1), 0);
  const merged = (d) => d.rides.filter((r) => r.merged).length;
  const topCar = (d) => { const n = new Map(); for (const r of d.rides) n.set(r.car, (n.get(r.car) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]; };
  const early = (d) => Math.min(...d.rides.map((r) => r.start).filter((m) => m >= 180), 1440), late = (d) => Math.max(...d.rides.map((r) => r.end));

  pick("היום הכי עמוס", (d) => d.rides.length, (d) => `${d.rides.length} נסיעות`);
  pick("יום האיחודים", (d) => merged(d) || null, (d) => nice(merged(d), "איחוד אחד", "איחודים"));
  pick((d) => `היום של ${carName(topCar(d)[0])}`, (d) => topCar(d)[1] + topCar(d)[1] / d.rides.length, (d) => `${topCar(d)[1]} יציאות`);
  pick("קמים מוקדם", (d) => -early(d), (d) => `מ-${clock(early(d))}`);
  pick("כולם בדרכים", riders, (d) => `${riders(d)} נוסעים`);
  pick("לילה ארוך", (d) => (late(d) >= 1200 ? Math.min(late(d), 1439) + d.rides.filter((r) => r.end >= 1260).length * 60 : null), (d) => `${d.rides.filter((r) => r.end >= 1200).length} חזרות בלילה`);
  pick("שבת שקטה", (d) => -d.rides.length, (d) => `${d.rides.length} נסיעות`, days.filter((d) => isSat(d) && d.rides.length >= 3));
  return out;
}
