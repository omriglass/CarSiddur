// The TV's side: the same world and the same cars, but nothing is simulated here. It receives the race from the phone, 20 times a
// second, plays it a moment later so that it is smooth, and films it: a director picks whom to follow and from where.
import { newRace } from "../race/race.js";
import { connect } from "./net.js";
import { drawQr } from "./qr.js";
import { CARS } from "../race/sim.js";
import { clean } from "../race/mods.js";
import { makeDirector, showTable, callIt } from "./director.js";
const TICK = 1 / 20,
  SOFT = ["hop", "hit", "leap", "toss", "mud", "shield", "safe", "slowmo", "skyway", "st"];
const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const keep = (v) => {
  try {
    return v ? sessionStorage.setItem("kart.tv", v) : sessionStorage.getItem("kart.tv");
  } catch {
    return null;
  }
}; // inside another page it may be forbidden
export function makeTv({
  useTrack,
  G,
  T,
  $,
  Q,
  stage,
  R,
  before,
  react,
  after,
  setMode,
  flagBy,
  SHOW,
  POD,
  say,
  hopY,
  highY,
  angDiff,
  drawMap,
  fmt,
}) {
  const V = { tick: TICK },
    queue = [],
    code = /^\d{4}$/.test(Q.get("tv") || "") ? Q.get("tv") : keep() || String(1000 + Math.floor(Math.random() * 9000));
  keep(code);
  let base = null,
    started = false,
    alone = 0;
  const DIR = makeDirector({
      G,
      T,
      R,
      hopY,
      highY,
      angDiff,
      fmt,
      title: (t) => say(t, 1900, true),
      people: () => V.people,
      turned: (c) => (G.me = c),
    }),
    cut = DIR.cut;
  V.focus = DIR.focus;
  V.camera = DIR.camera;
  // ---------- waiting ----------
  const link = new URL(`./?room=${code}`, location.href).href;
  drawQr($("qr"), link, 8);
  $("tvCode").textContent = code;
  const wait = (on) => {
    stage.classList.toggle("wait", on);
  };
  const net = connect(code, "tv", (m) => {
    if (m.k === "peers") {
      V.phone = m.phones.length > 0;
      if (V.phone) alone = 0;
    } else if (m.k === "full") $("tvHint").textContent = "יש כבר הרבה מסכים בחדר הזה";
    else if (m.k === "menu") {
      queue.length = 0;
      SHOW.to += ((((m.car - G.car + CARS.length / 2) % CARS.length) + CARS.length) % CARS.length) - CARS.length / 2;
      G.car = m.car;
      G.flag = flagBy(m.flag);
      G.guest = m.mods && clean(m.mods);
      if (V.mode !== "menu") {
        SHOW.at = SHOW.to = m.car;
        mode("menu");
      }
      const all = m.all || [];
      $("tvName").style.fontSize = all.length > 1 ? (CSS.supports("width", "1cqw") ? "3cqw" : "3vw") : "";
      $("tvName").textContent =
        all.length > 1 ? all.map(([c, , nick]) => callIt(CARS[c], nick)).join(" · ") : callIt(CARS[m.car], all[0]?.[2]);
    } else if (m.k === "lost") V.phone = false;
    else if (m.k === "race") {
      queue.length = 0;
      base = null;
      const n = (V.turn = (V.turn || 0) + 1);
      useTrack(m.track || "mat1", !!m.night, !!m.rain, true).then(() => {
        if (n === V.turn) begin(m);
      });
    } else if (m.k === "count") {
      if (V.mode === "race") say(m.n > 0 ? String(m.n) : "סעו!", 900);
    } else if (m.k === "s") {
      if (base || V.turn) queue.push(m);
      if (queue.length > 40) queue.splice(0, queue.length - 4);
    } // after a pause: straight to the present
    else if (m.k === "podium") {
      queue.length = 0;
      POD.start(
        m.list.map((q) => {
          return {
            spec: CARS.find((c) => c.id === q.id),
            flag: flagBy(q.flag),
            nick: q.nick,
            mods: q.mods && clean(q.mods),
            dmg: base ? G.vis?.[q.i]?.dmg : undefined,
          };
        }),
      );
      say("", 0);
      mode("podium");
    }
  });
  function mode(m) {
    V.mode = m;
    setMode(m === "podium" ? "podium" : m === "race" ? "race" : "menu");
    stage.classList.add("tv");
    wait(false);
    stage.classList.toggle("lobby", m === "menu");
  }
  function begin(m) {
    G.car = m.car;
    base = newRace(T, {
      me: m.car,
      slot: m.slot ?? -1,
      people: m.people,
      mods: m.mods || [],
      grid: m.grid,
      solo: m.solo,
      seed: m.seed,
    });
    base.cars.forEach((c, i) => {
      c.flag = flagBy(m.flags[i]);
      c.nick = m.names[i];
      c.bot = !m.people.includes(i);
    });
    V.people = m.people;
    G.solo = false;
    V.one = m.solo;
    started = false;
    V.mode = null;
    G.race = base;
    G.me = base.cars[base.me];
    G.vis = base.cars.map(() => ({ spin: 0 }));
    G.prev = base.cars.map((c) => ({ ...c }));
    G.was.clear();
    G.parts = [];
    G.n = 0;
    G.acc = 0;
    G.count = 0;
    G.flash = G.shake = 0;
    G.warn = null;
    $("feed").textContent = "";
    G.dt = TICK;
    DIR.start(base.me);
    mode("race");
    shown = "";
    board();
    drawMap();
  }
  /** One message of the phone becomes the race as it is now. */
  function take(m) {
    const was = G.race;
    before(was, TICK);
    const R0 = {
      ...base,
      t: m.t,
      gold: m.g,
      hazards: m.hazards || [],
      shots: m.shots || [],
      waves: m.waves || [],
      marks: m.marks || [],
      minis: m.minis || [],
      portals: m.portals || [],
      urea: m.u || null,
    };
    R0.cars = base.cars.map((c, i) => ({
      ...c,
      x: 0,
      z: 0,
      th: 0,
      mv: 0,
      s: 0,
      d: 0,
      st: 0,
      v: 0,
      lap: 0,
      prog: 0,
      ...m.c[i],
    }));
    R0.boxes = base.boxes.map((b, i) => ({ ...b, back: +m.b[i] }));
    R0.cans = base.cans.map((b, i) => ({ ...b, back: +m.j[i] }));
    for (const k of R0.marks) k.t1 = k.t;
    for (const w of R0.waves) w.r1 = w.r;
    G.race = R0;
    G.me = R0.cars[cut.i];
    react(m.e);
    m.e.forEach(DIR.event);
    for (let k = 0; k < 3; k++) {
      G.n++;
      after();
    }
    board();
  }
  /** Before every picture. Plays a little faster or slower to stay about three messages behind. */
  V.frame = (dt) => {
    if (V.mode && !V.phone && performance.now() - (alone ||= performance.now()) > 12000) {
      V.mode = null;
      base = null;
      G.mode = "menu";
      wait(true);
      stage.classList.remove("lobby");
    }
    if (V.mode !== "race" || !base) return;
    if (!started) {
      if (queue.length < 2) return;
      started = true;
      take(queue.shift());
    }
    G.acc += dt * (queue.length > 5 ? 1.35 : queue.length > 3 ? 1.06 : queue.length < 2 ? 0.94 : 1);
    while (G.acc >= TICK) {
      if (!queue.length) {
        G.acc = TICK;
        break;
      }
      G.acc -= TICK;
      take(queue.shift());
    }
    const u = clamp(G.acc / TICK, 0, 1);
    for (const m of G.race.marks) if (m.x !== undefined) m.t = m.t1 + (1 - u) * TICK;
    for (const w of G.race.waves) w.r = Math.max(0, w.r1 - (1 - u) * TICK * w.v);
    drawMap();
    cut.t += dt;
    G.shake = Math.max(0, (G.shake || 0) - dt);
  };
  /** What the phone sends 20 times a second would stutter; timers are drawn between two messages too. */
  V.soften = (o, a, u) => {
    for (const k of SOFT) if (a[k] && o[k] !== undefined && Math.abs(a[k] - o[k]) < 0.5) o[k] = lerp(a[k], o[k], u);
    if (o.inside && a.inside) o.inside = { ...o.inside, t: lerp(a.inside.t, o.inside.t, u) };
    return o;
  };
  // ---------- the table ----------
  let shown = "";
  function board() {
    const q = DIR.table(V.one),
      text = JSON.stringify(q);
    if (text !== shown) {
      shown = text;
      showTable($, q);
    }
  }
  G.dt = TICK;
  stage.className = "menu tv wait";
  try {
    navigator.wakeLock?.request("screen").catch(() => {});
  } catch {
    /* old browser */
  }
  V.queue = queue;
  V.code = code;
  V.net = net;
  V.cut = cut;
  V.go = DIR.go;
  return V;
}
