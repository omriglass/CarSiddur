// The TV's side: the same world and the same cars, but nothing is simulated here. It receives the race from the phone, 20 times a
// second, plays it a moment later so that it is smooth, and films it: a director picks whom to follow and from where.
import { newRace } from "./race.js";
import { connect } from "./net.js";
import { drawQr } from "./qr.js";
import { INFO, POWERS } from "./powers.js";
import { CARS } from "./sim.js";
/** A car and who drives it: מריסה (נדב המלך) */
export const callIt = (spec, nick) => (nick ? `${spec.name} (${nick})` : spec.name), nameOf = (c) => callIt(c.spec, c.nick);
const TICK = 1 / 20, SOFT = ["hop", "hit", "leap", "toss", "mud", "shield", "safe", "slowmo", "skyway", "st"];
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pickOne = (L) => L[Math.floor(Math.random() * L.length)];
/** Seconds each kind of shot lasts. */
const SHOTS = { chase: 7, side: 4.5, front: 4.5, crane: 6, heli: 5 };
export function makeTv({ useTrack, G, T, $, Q, stage, R, before, react, after, setMode, flagBy, SHOW, POD, say, hopY, highY, angDiff, drawMap, fmt }) {
  const V = { tick: TICK }, queue = [], code = /^\d{4}$/.test(Q.get("tv") || "") ? Q.get("tv") : sessionStorage.getItem("kart.tv") || String(1000 + Math.floor(Math.random() * 9000)); sessionStorage.setItem("kart.tv", code); let base = null, started = false, alone = 0;
  const cut = { kind: "chase", i: 0, t: 0, a: 0, side: 1 };
  // ---------- waiting ----------
  const link = new URL(`./?room=${code}`, location.href).href; drawQr($("qr"), link, 8); $("tvCode").textContent = code;
  const wait = (on) => { stage.classList.toggle("wait", on); };
  const net = connect(code, "tv", (m) => {
    if (m.k === "peers") { V.phone = m.phones.length > 0; if (V.phone) alone = 0; } else if (m.k === "full") $("tvHint").textContent = "יש כבר הרבה מסכים בחדר הזה";
    else if (m.k === "menu") { queue.length = 0; SHOW.to += ((((m.car - G.car + CARS.length / 2) % CARS.length) + CARS.length) % CARS.length) - CARS.length / 2; G.car = m.car; G.flag = flagBy(m.flag); if (V.mode !== "menu") { SHOW.at = SHOW.to = m.car; mode("menu"); } const all = m.all || []; $("tvName").style.fontSize = all.length > 1 ? "3cqw" : ""; $("tvName").textContent = all.length > 1 ? all.map(([c, , nick]) => callIt(CARS[c], nick)).join(" · ") : callIt(CARS[m.car], all[0]?.[2]); }
    else if (m.k === "lost") V.phone = false; else if (m.k === "race") { queue.length = 0; base = null; const n = (V.turn = (V.turn || 0) + 1); useTrack(m.track || "mat1").then(() => { if (n === V.turn) begin(m); }); } else if (m.k === "count") { if (V.mode === "race") say(m.n > 0 ? String(m.n) : "סעו!", 900); }
    else if (m.k === "s") { if (base || V.turn) queue.push(m); if (queue.length > 40) queue.splice(0, queue.length - 4); } // after a pause: straight to the present
    else if (m.k === "podium") { queue.length = 0; POD.start(m.list.map((q) => ({ spec: CARS.find((c) => c.id === q.id), flag: flagBy(q.flag), nick: q.nick }))); say("", 0); mode("podium"); }
  });
  function mode(m) { V.mode = m; setMode(m === "podium" ? "podium" : m === "race" ? "race" : "menu"); stage.classList.add("tv"); wait(false); stage.classList.toggle("lobby", m === "menu"); }
  function begin(m) {
    G.car = m.car; base = newRace(T, { me: m.car, grid: m.grid, solo: m.solo, seed: m.seed }); base.cars.forEach((c, i) => { c.flag = flagBy(m.flags[i]); c.nick = m.names[i]; c.bot = !m.people.includes(i); }); V.people = m.people; G.solo = false; V.one = m.solo; started = false; V.mode = null; G.race = base; G.me = base.cars[base.me]; G.vis = base.cars.map(() => ({ spin: 0 })); G.prev = base.cars.map((c) => ({ ...c })); G.was.clear(); G.parts = []; G.n = 0; G.acc = 0; G.count = 0; G.flash = G.shake = 0; G.warn = null; $("feed").textContent = "";
    G.dt = TICK; cut.i = base.me; cut.kind = "front"; cut.t = 0; cut.a = G.me.th; mode("race"); shown = ""; board(); drawMap();
  }
  /** One message of the phone becomes the race as it is now. */
  function take(m) {
    const was = G.race; before(was, TICK); const R0 = { ...base, t: m.t, gold: m.g, hazards: m.hazards || [], shots: m.shots || [], waves: m.waves || [], marks: m.marks || [], minis: m.minis || [], portals: m.portals || [], urea: m.u || null };
    R0.cars = base.cars.map((c, i) => ({ ...c, x: 0, z: 0, th: 0, mv: 0, s: 0, d: 0, st: 0, v: 0, lap: 0, prog: 0, ...m.c[i] })); R0.boxes = base.boxes.map((b, i) => ({ ...b, back: +m.b[i] })); R0.cans = base.cans.map((b, i) => ({ ...b, back: +m.j[i] }));
    for (const k of R0.marks) k.t1 = k.t; for (const w of R0.waves) w.r1 = w.r; G.race = R0; G.me = R0.cars[cut.i]; react(m.e); m.e.forEach(direct); for (let k = 0; k < 3; k++) { G.n++; after(); } board();
  }
  /** Before every picture. Plays a little faster or slower to stay about three messages behind. */
  V.frame = (dt) => {
    if (V.mode && !V.phone && performance.now() - (alone ||= performance.now()) > 12000) { V.mode = null; base = null; G.mode = "menu"; wait(true); stage.classList.remove("lobby"); } if (V.mode !== "race" || !base) return;
    if (!started) { if (queue.length < 2) return; started = true; take(queue.shift()); } G.acc += dt * (queue.length > 5 ? 1.35 : queue.length > 3 ? 1.06 : queue.length < 2 ? 0.94 : 1);
    while (G.acc >= TICK) { if (!queue.length) { G.acc = TICK; break; } G.acc -= TICK; take(queue.shift()); } const u = clamp(G.acc / TICK, 0, 1);
    for (const m of G.race.marks) if (m.x !== undefined) m.t = m.t1 + (1 - u) * TICK; for (const w of G.race.waves) w.r = Math.max(0, w.r1 - (1 - u) * TICK * w.v); drawMap(); cut.t += dt;
  };
  /** What the phone sends 20 times a second would stutter; timers are drawn between two messages too. */
  V.soften = (o, a, u) => { for (const k of SOFT) if (a[k] && o[k] !== undefined && Math.abs(a[k] - o[k]) < 0.5) o[k] = lerp(a[k], o[k], u); if (o.inside && a.inside) o.inside = { ...o.inside, t: lerp(a.inside.t, o.inside.t, u) }; return o; };
  // ---------- the director ----------
  const go = (i, kind) => { cut.i = i; cut.kind = kind; cut.t = 0; cut.side = Math.random() < 0.5 ? -1 : 1; cut.at = null; const c = G.race.cars[i]; cut.a = c.th; G.me = c; };
  const ON_USE = { swarm: "front", quake: "crane", slowmo: "side", vortex: "chase", skyway: "side", portal: "chase", train: "heli", barrage: "side" };
  function direct(e) {
    const me = V.people.includes(e.c) ? e.c : -1; if (e.e === "use" && e.item in POWERS && ((e.c === me && cut.t > 1) || cut.t > 2.5)) { go(e.c, ON_USE[e.item]); title(`${nameOf(G.race.cars[e.c])}: ${INFO[e.item].he}`); }
    else if (e.c === me && cut.t > 2.5 && (e.e === "hit" || e.e === "swap" || e.e === "eaten")) go(me, e.e === "hit" ? "front" : "chase"); else if (e.e === "finish") { title(`${nameOf(G.race.cars[e.c])} בסיום, מקום ${G.race.cars[e.c].place}`); if (e.c === me || cut.t > 2) go(e.c, "front"); }
    else if (e.e === "lap" && e.c === me && L0(me)) title(T.open ? "סעו!" : G.race.cars[me].lap === T.laps ? "הקפה אחרונה!" : `הקפה ${G.race.cars[me].lap}`);
  }
  const L0 = (i) => V.people.every((k) => G.race.cars[k].prog <= G.race.cars[i].prog); // the first of the people
  const title = (t) => say(t, 1900, true);
  function next() { // mostly the player; sometimes the leader, or the closest fight
    const L = G.race.cars, run = L.map((c, i) => i).filter((i) => !L[i].done), me = pickOne(V.people.filter((i) => !L[i].done)) ?? G.race.me, sorted = run.slice().sort((a, b) => L[b].prog - L[a].prog); if (!run.length) return go(me, "heli"); let i = L[me].done ? sorted[0] : me;
    if (V.people.includes(cut.i) && sorted.length > 2 && Math.random() < (V.people.length > 1 ? 0.3 : 0.45)) { let best = 1e9; i = sorted[0]; sorted.forEach((k, n) => { if (n) { const q = L[sorted[n - 1]].prog - L[k].prog; if (q < best) { best = q; if (Math.random() < 0.6) i = k; } } }); } go(i, pickOne(Object.keys(SHOTS).filter((k) => k !== cut.kind)));
  }
  V.focus = () => cut.i;
  V.camera = (dt, cars) => {
    if (cut.t > SHOTS[cut.kind]) next(); const c = cars[cut.i], up = highY(c) - hopY(c); cut.a += angDiff(c.mv, cut.a) * (1 - Math.exp(-5 * dt)); R.cold += ((c.slowmo > 0 || c.slowed > 0 ? 1 : 0) - R.cold) * Math.min(1, dt * 6); G.shake = Math.max(0, (G.shake || 0) - dt); const sh = (G.shake || 0) * 0.5, j = () => (Math.random() - 0.5) * sh;
    const a = cut.a, S = Math.sin(a), K = Math.cos(a), e = cut.side, tow = c.cars ? 4 : 0, at = (f, r, h) => [c.x + S * f - K * r + j(), h + up * 0.8 + j(), c.z + K * f + S * r + j()], k = cut.t;
    if (cut.kind === "chase") return { pos: at(-9.5 - tow, e * 0.8, 3.6 + tow * 0.6), target: at(7, 0, 1.2), fov: 0.82 };
    if (cut.kind === "side") return { pos: at(2.5 - k * 1.1 - tow * 0.6, e * (6.2 + tow * 0.6), 1.5), target: at(0.6 - tow * 0.6, 0, 0.9), fov: 0.82 };
    if (cut.kind === "front") return { pos: at(10.5 - k * 0.5, e * 2.4, 1.9), target: at(-2, 0, 1), fov: 0.72 };
    if (cut.kind === "heli") return { pos: at(-15 - tow, e * 7, 15), target: at(7, 0, 0), fov: 0.78 };
    if (!cut.at || Math.hypot(cut.at[0] - c.x, cut.at[2] - c.z) > 75) { const q = T.on(c.s + 42, e * (T.def.half + 2.6)); cut.at = [q.x, 2.6, q.z]; } const far = Math.hypot(cut.at[0] - c.x, cut.at[2] - c.z); return { pos: cut.at, target: [c.x, 0.9 + up, c.z], fov: clamp(9 / Math.max(8, far), 0.16, 0.95) }; // a camera beside the road that follows with its lens
  };
  // ---------- the table ----------
  const dots = new Map(); let shown = "";
  function board() {
    const L = G.race.cars, order = L.map((c, i) => i).sort((a, b) => L[a].place - L[b].place), me = G.race.me, lead = L[order.find((i) => !L[i].done) ?? order[0]], way = T.open ? `עוד ${(clamp(T.run - lead.prog, 0, T.run) / 1000).toFixed(1)} ק״מ` : `הקפה ${clamp(L[me].lap, 1, T.laps)} מתוך ${T.laps}`, text = order.map((i) => `${i}${L[i].done ? "f" : ""}${i === cut.i ? "c" : ""}${L[i].item in POWERS ? "g" : ""}`).join() + way; if (text === shown) return; shown = text;
    $("board").innerHTML = V.one ? "" : order.map((i, n) => `<div class="${V.people.includes(i) ? "me " : ""}${i === cut.i ? "cam" : ""}"><b>${n + 1}</b><i style="background:#${L[i].flag.color.toString(16).padStart(6, "0")}"></i><span>${nameOf(L[i])}</span>${L[i].done ? `<bdi dir="ltr">${fmt(L[i].doneAt)}</bdi>` : ""}</div>`).join(""); $("tvLap").textContent = way;
  }
  G.dt = TICK; stage.className = "menu tv wait"; try { navigator.wakeLock?.request("screen").catch(() => {}); } catch { /* old browser */ } V.queue = queue; V.code = code; V.net = net; V.cut = cut; V.go = go; return V;
}
