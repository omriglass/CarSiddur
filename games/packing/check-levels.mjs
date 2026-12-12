// Plays every level and 40 endless ones with real pointer input only (clicks, drags, the rotate and fold buttons). Needs the games server on :8097 and @playwright/test (repo root): node games/packing/check-levels.mjs [all|endless|N]  (VW=360 VH=640 for a small phone)
import { chromium } from "@playwright/test";
const url = "http://127.0.0.1:8097/packing/index.html";
const args = process.argv.slice(2); const mode = args[0] || "all"; // all | endless | N
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: Number(process.env.VW || 390), height: Number(process.env.VH || 844) }, hasTouch: false, deviceScaleFactor: 1 });
const p = await ctx.newPage(); const errs = [];
p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); p.on("pageerror", (e) => errs.push(String(e)));
await p.goto(url); await p.waitForFunction(() => window.__packing && window.__packing.levels.length > 0, null, { timeout: 60000 });
const pos = (k, a, c) => p.evaluate(([k, a, c]) => window.__packing.pos(k, a, c), [k, a, c]);
const click = async (q) => { await p.mouse.click(q.x, q.y); await p.waitForTimeout(25); };
async function playCurrent(drag) {
  const info = await p.evaluate(() => { const c = window.__packing.cur; return { n: c.level.cars.length }; });
  let solvedCar = -1;
  for (let ci = 0; ci < info.n; ci++) {
    if (info.n > 1) await p.locator(`#chips button[data-c="${ci}"]`).click();
    const plan = await p.evaluate(() => window.__packing.plan());
    if (!plan) continue;
    solvedCar = ci;
    const ib = await p.evaluate(() => Object.fromEntries(window.__packing.cur.items.map((i) => [i.id, { type: i.type, cells: i.cells }])));
    let k = 0;
    for (const m of plan.moves) {
      if (m.k === "toggle") { await click(await pos("foldseat", m.g)); await p.waitForTimeout(30); await click(await pos("menu", m.g)); await p.waitForTimeout(40); continue; }
      const t = m.target; k++;
      let to;
      if (t.t === "seat") to = await pos("seat", t.seat);
      else {
        await click(await pos("token", m.id));
        for (let r = 0; r < t.rot; r++) await p.locator("#a-rot").click();
        const dims = await p.evaluate(([id, rot]) => { let c = window.__packing.cur.ib[id].cells.map((q) => [...q]); for (let i = 0; i < rot; i++) c = c.map(([x, y]) => [-y, x]); const mx = Math.min(...c.map((q) => q[0])), my = Math.min(...c.map((q) => q[1])); c = c.map(([x, y]) => [x - mx, y - my]); return [Math.max(...c.map((q) => q[0])) + 1, Math.max(...c.map((q) => q[1])) + 1]; }, [m.id, t.rot]);
        to = await pos("cell", t.ax + Math.floor((dims[0] - 1) / 2), t.ay + Math.floor((dims[1] - 1) / 2));
        await click(to); continue;
      }
      const from = await pos("token", m.id);
      if (drag && k % 2 === 0) { await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await p.mouse.move(to.x, to.y, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(25); }
      else { await click(from); await click(to); }
    }
    break;
  }
  await p.waitForTimeout(80);
  const st = await p.evaluate(() => ({ state: window.__packing.cur.state, placed: Object.keys(window.__packing.cur.pl).length, n: window.__packing.cur.items.length, wrong: window.__packing.cur.wrong, msg: document.getElementById("msg").textContent }));
  return { solvedCar, ...st };
}
let bad = 0, total = 0;
if (mode === "all" || /^\d+$/.test(mode)) {
  const n = await p.evaluate(() => window.__packing.levels.length);
  for (let i = 1; i <= n; i++) {
    if (/^\d+$/.test(mode) && Number(mode) !== i) continue;
    await p.evaluate((i) => window.__packing.open(i), i);
    const r = await playCurrent(i % 2 === 0); total++;
    const ok = r.placed === r.n && r.state === "done";
    if (!ok || r.wrong) { bad++; console.log("LEVEL", i, JSON.stringify(r)); }
  }
}
if (mode === "all" || mode === "endless") {
  for (let i = 1; i <= 40; i++) {
    await p.evaluate((i) => window.__packing.endless(i), i);
    const r = await playCurrent(i % 2 === 0); total++;
    const ok = r.placed === r.n && r.state === "done";
    if (!ok || r.wrong) { bad++; console.log("ENDLESS", i, JSON.stringify(r)); }
  }
}
console.log(`played ${total}, problems ${bad}, console errors`, errs);
await b.close();
