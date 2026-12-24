// The director films a race for people who watch it on a screen: whom to follow, from where, and what to write about it. It works on the
// TV that draws the race itself (tv.js) and on the phone that films it for a TV that cannot (film.js).
import { INFO, POWERS } from "../race/powers.js";
/** A car and who drives it: מריסה (פפו המלך) */
export const callIt = (spec, nick) => (nick ? `${spec.name} (${nick})` : spec.name),
  nameOf = (c) => callIt(c.spec, c.nick);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  pickOne = (L) => L[Math.floor(Math.random() * L.length)];
/** Seconds each kind of shot lasts. */
const SHOTS = { chase: 7, side: 4.5, front: 4.5, crane: 6, heli: 5 },
  ON_USE = {
    swarm: "front",
    quake: "crane",
    slowmo: "side",
    vortex: "chase",
    skyway: "side",
    portal: "chase",
    train: "heli",
    barrage: "side",
    pearls: "front",
  };
/** people(): the cars that people drive. title(text): what is written over the picture. turned(car): the camera is now on another car. */
export function makeDirector({ G, T, R, hopY, highY, angDiff, fmt, title, people, turned = () => {} }) {
  const V = { cut: { kind: "chase", i: 0, t: 0, a: 0, side: 1 }, cold: 0 },
    cut = V.cut;
  const go = (i, kind) => {
    cut.i = i;
    cut.kind = kind;
    cut.t = 0;
    cut.side = Math.random() < 0.5 ? -1 : 1;
    cut.at = null;
    const c = G.race.cars[i];
    cut.a = c.th;
    turned(c);
  };
  V.go = go;
  V.event = (e) => {
    const me = people().includes(e.c) ? e.c : -1;
    if (e.e === "use" && e.item in POWERS && ((e.c === me && cut.t > 1) || cut.t > 2.5)) {
      go(e.c, ON_USE[e.item]);
      title(`${nameOf(G.race.cars[e.c])}: ${INFO[e.item].he}`);
    } else if (e.c === me && cut.t > 2.5 && (e.e === "hit" || e.e === "swap" || e.e === "eaten"))
      go(me, e.e === "hit" ? "front" : "chase");
    else if (e.e === "finish") {
      title(`${nameOf(G.race.cars[e.c])} בסיום, מקום ${G.race.cars[e.c].place}`);
      if (e.c === me || cut.t > 2) go(e.c, "front");
    } else if (e.e === "lap" && e.c === me && L0(me))
      title(T.open ? "סעו!" : G.race.cars[me].lap === T.laps ? "הקפה אחרונה!" : `הקפה ${G.race.cars[me].lap}`);
  };
  const L0 = (i) => people().every((k) => G.race.cars[k].prog <= G.race.cars[i].prog); // the first of the people
  function next() {
    // mostly the player; sometimes the leader, or the closest fight
    const L = G.race.cars,
      run = L.map((c, i) => i).filter((i) => !L[i].done),
      me = pickOne(people().filter((i) => !L[i].done)) ?? G.race.me,
      sorted = run.slice().sort((a, b) => L[b].prog - L[a].prog);
    if (!run.length) return go(me, "heli");
    let i = L[me].done ? sorted[0] : me;
    if (people().includes(cut.i) && sorted.length > 2 && Math.random() < (people().length > 1 ? 0.3 : 0.45)) {
      let best = 1e9;
      i = sorted[0];
      sorted.forEach((k, n) => {
        if (n) {
          const q = L[sorted[n - 1]].prog - L[k].prog;
          if (q < best) {
            best = q;
            if (Math.random() < 0.6) i = k;
          }
        }
      });
    }
    go(i, pickOne(Object.keys(SHOTS).filter((k) => k !== cut.kind)));
  }
  V.focus = () => cut.i;
  V.camera = (dt, cars) => {
    if (cut.t > SHOTS[cut.kind]) next();
    const c = cars[cut.i],
      up = highY(c) - hopY(c);
    cut.a += angDiff(c.back ? c.th : c.mv, cut.a) * (1 - Math.exp(-5 * dt));
    V.cold += ((c.slowmo > 0 || c.slowed > 0 ? 1 : 0) - V.cold) * Math.min(1, dt * 6);
    R.cold = V.cold;
    const sh = (G.shake || 0) * 0.5,
      j = () => (Math.random() - 0.5) * sh;
    const a = cut.a,
      S = Math.sin(a),
      K = Math.cos(a),
      e = cut.side,
      tow = c.cars ? 4 : 0,
      at = (f, r, h) => [c.x + S * f - K * r + j(), h + up * 0.8 + j(), c.z + K * f + S * r + j()],
      k = cut.t;
    if (cut.kind === "chase")
      return { pos: at(-9.5 - tow, e * 0.8, 3.6 + tow * 0.6), target: at(7, 0, 1.2), fov: 0.82 };
    if (cut.kind === "side")
      return {
        pos: at(2.5 - k * 1.1 - tow * 0.6, e * (6.2 + tow * 0.6), 1.5),
        target: at(0.6 - tow * 0.6, 0, 0.9),
        fov: 0.82,
      };
    if (cut.kind === "front") return { pos: at(10.5 - k * 0.5, e * 2.4, 1.9), target: at(-2, 0, 1), fov: 0.72 };
    if (cut.kind === "heli") return { pos: at(-15 - tow, e * 7, 15), target: at(7, 0, 0), fov: 0.78 };
    if (!cut.at || Math.hypot(cut.at[0] - c.x, cut.at[2] - c.z) > 75) {
      const w = T.at(c.s + 42),
        q = T.on(c.s + 42, e * (w.cut ? w.half : T.def.half + 2.6));
      cut.at = [q.x, 2.6, q.z];
    }
    const far = Math.hypot(cut.at[0] - c.x, cut.at[2] - c.z);
    return { pos: cut.at, target: [c.x, 0.9 + up, c.z], fov: clamp(9 / Math.max(8, far), 0.16, 0.95) }; // a camera beside the road that follows with its lens
  };
  V.start = (i) => {
    cut.i = i;
    cut.kind = "front";
    cut.t = 0;
    cut.at = null;
    cut.a = G.race.cars[i].th;
    V.cold = 0;
  };
  /** The table beside the picture: [colour, name, a person drives it, filmed now, time at the finish], in order, and how far it still is. */
  V.table = (solo) => {
    const L = G.race.cars,
      P = people(),
      order = L.map((c, i) => i).sort((a, b) => L[a].place - L[b].place),
      lead = L[order.find((i) => !L[i].done) ?? order[0]],
      lap = P.length ? Math.max(...P.map((i) => L[i].lap)) : lead.lap;
    return {
      way: T.open
        ? `עוד ${(clamp(T.run - lead.prog, 0, T.run) / 1000).toFixed(1)} ק״מ`
        : `הקפה ${clamp(lap, 1, T.laps)} מתוך ${T.laps}`,
      rows: solo
        ? []
        : order.map((i) => [
            "#" + L[i].flag.color.toString(16).padStart(6, "0"),
            nameOf(L[i]),
            P.includes(i),
            i === cut.i,
            L[i].done ? fmt(L[i].doneAt) : "",
          ]),
    };
  };
  return V;
}
/** Writes the table on the screen. */
export function showTable($, { way, rows }) {
  $("tvLap").textContent = way;
  const el = (k, text, css) => {
    const e = document.createElement(k);
    e.textContent = text;
    if (css) e.style.background = css;
    return e;
  };
  $("board").replaceChildren(
    ...rows.map(([color, name, mine, filmed, time], n) => {
      const d = document.createElement("div");
      d.className = `${mine ? "me " : ""}${filmed ? "cam" : ""}`;
      d.append(el("b", n + 1), el("i", "", color), el("span", name));
      if (time) {
        const q = el("bdi", time);
        q.dir = "ltr";
        d.append(q);
      }
      return d;
    }),
  );
}
