// The phone's side of the TV: it joins the TV's room and sends what happens, 20 times a second. The game itself does not change.
import { connect } from "./net.js";
/** What a screen needs to know about a car; what is zero, false or null is left out. */
export const CAR_KEYS = ["x", "z", "th", "mv", "v", "st", "s", "d", "i", "prog", "lap", "place", "t", "drift", "level", "hop", "hit", "safe", "boost", "nitro", "mud", "shield", "leap", "toss", "alt", "slowmo", "slowed", "skyway", "tempo", "cast", "cars", "inside", "smoke", "rug", "item", "roll", "doneAt", "done"], THINGS = ["hazards", "shots", "waves", "marks", "minis", "portals"], EVERY = 3;
export function makeCast({ G, $, CARS }) {
  const C = { on: false, code: null }; let net = null, ev = [], n = 0;
  const slim = (c) => Object.fromEntries(CAR_KEYS.filter((k) => c[k]).map((k) => [k, c[k]])), backs = (L) => L.map((b) => (b.back > 0 ? 1 : 0)).join("");
  const head = () => G.race && { k: "race", grid: G.race.cars.map((c) => c.k), car: G.car, flag: G.flag.id, solo: G.solo };
  const state = () => { const R = G.race, o = { k: "s", t: R.t, c: R.cars.map(slim), b: backs(R.boxes), j: backs(R.cans), g: R.gold, e: ev }; for (const k of THINGS) if (R[k].length) o[k] = R[k]; if (R.urea) o.u = R.urea; ev = []; return o; };
  /** Everything from the beginning, for a screen that has just joined. */
  function hello() { if (G.mode === "menu") C.menu(); else if (G.mode === "podium" && C.last) net.send(C.last); else if (G.race) { net.send(head()); net.send(state()); } }
  C.join = (code) => { net?.close(); C.code = code; C.status = "wait"; net = connect(code, "phone", (m) => { if (m.k === "replaced" || m.k === "full") { C.status = m.k; C.on = false; } else if (m.k === "peers") { const was = C.on; C.on = m.tv > 0; C.status = C.on ? "on" : "wait"; if (C.on && (!was || m.tv !== C.tvs)) hello(); C.tvs = m.tv; } C.changed?.(); }); C.changed?.(); };
  C.stop = () => { net?.close(); net = null; C.on = false; C.code = null; C.status = null; C.changed?.(); };
  C.menu = () => C.on && net.send({ k: "menu", car: G.car, flag: G.flag.id });
  C.race = () => { ev = []; n = 0; if (C.on) { net.send(head()); net.send(state()); } };
  C.count = (v) => C.on && net.send({ k: "count", n: v });
  C.step = (list) => { if (!C.on) return; ev.push(...list); if (++n % EVERY === 0) net.send(state()); };
  C.podium = (list) => { C.last = { k: "podium", list: list.map((q) => ({ id: q.spec.id, flag: q.flag.id })) }; if (C.on) net.send(C.last); };
  /** Chrome on a computer can send a page to a Chromecast by itself; a phone needs a receiver that is registered with Google. */
  const url = (q) => new URL(`./?${q}`, location.href).href;
  C.offer = async (show) => { try { if (!window.PresentationRequest) return; const a = await new PresentationRequest([url("tv=0000")]).getAvailability(); show(a.value); a.onchange = () => show(a.value); } catch { /* not here */ } };
  C.present = () => { const code = String(1000 + Math.floor(Math.random() * 9000)); return new PresentationRequest([url(`tv=${code}`)]).start().then(() => C.join(code)); };
  /** The address that is typed into a TV. */
  C.address = new URL("../tv", location.href).href.replace(/^https?:\/\//, "");
  return C;
}
