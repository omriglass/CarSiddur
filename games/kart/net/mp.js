// A room from a phone's point of view: who is here and with which car, who leads, one clock for all, and the messages of a race.
// Up to eight phones, each with the car of its choice as it stands in its garage (two may bring the same); the phone with the lowest number leads: it starts the race and drives the computer's cars.
// The rules of a shared race are in sync.js, the pictures in main.js.
import { connect } from "./net.js";
import { claim, state, news, hear, see, fade } from "../race/sync.js";
import { DT } from "../race/sim.js";
import { clean, dressUp } from "../race/mods.js";
import { SEATS } from "../race/sim.js";
/** A nickname as it may be shown: short, one line. */
export const tidy = (t) =>
  String(t ?? "")
    .replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069<>&"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14);
export const randomCode = () => String(1000 + Math.floor(Math.random() * 9000));
/** hooks: changed(), begin(setup), end(list), eyes(m): a TV that wants video — what the page does about it */
export function makeRoom({ G, CARS, F, hooks }) {
  const M = { code: null, me: 0, phones: [], tv: 0, players: new Map(), status: null, race: null, off: 0 },
    mail = [];
  let net = null,
    best = 1e9,
    n = 0,
    opening = false,
    beat = 0;
  const now = () => performance.now() + M.off,
    all = (m, skip) => net?.send(m, "P", skip);
  M.others = () => M.phones.filter((p) => p !== M.me).length;
  M.friends = () => M.others() > 0;
  M.lead = () => M.phones[0] === M.me;
  M.leader = () => M.players.get(M.phones[0]);
  /** What the others see of me. bots: how many computer drivers the leader wants. */
  const mine = () => ({
    car: G.car,
    flag: G.flag.id,
    nick: G.nick,
    ready: !!G.ready,
    bots: G.bots,
    track: G.track,
    night: !!G.night,
    rain: !!G.rain,
    mods: hooks.mods(),
    out: !!M.race?.out,
  });
  M.bots = () => Math.min(M.leader()?.bots ?? G.bots, SEATS - Math.max(1, M.phones.length));
  M.pick = () => {
    if (!net || !M.me) return;
    const p = mine();
    if (JSON.stringify(M.players.get(M.me)) === JSON.stringify(p)) return;
    M.players.set(M.me, p);
    all({ k: "me", id: M.me, ...p });
    hooks.changed();
  };
  M.join = (code, fresh = false) => {
    M.leave(true);
    opening = fresh;
    M.code = code;
    M.status = "wait";
    net = connect(code, "phone", take);
    hooks.changed();
  };
  /** To the room of a TV, with everybody who is here. */
  M.move = (code) => {
    if (code === M.code) return;
    all({ k: "move", code });
    setTimeout(() => M.join(code), 60);
  };
  M.leave = (quiet = false) => {
    net?.close();
    net = null;
    Object.assign(M, { code: null, me: 0, phones: [], tv: 0, status: null, race: null, off: 0 });
    M.players.clear();
    mail.length = 0;
    best = 1e9;
    if (!quiet) hooks.changed();
  };
  M.tell = (m) => net?.send(m, "T", m.k === "s");
  const busy = () => M.race && { k: "go", ...M.race.setup, late: true };
  function take(m) {
    if (m.k === "full") {
      const c = M.code;
      M.leave(true);
      M.status = "full";
      M.full = c;
      return hooks.changed();
    }
    if (m.k === "lost") {
      M.status = "wait";
      return hooks.changed();
    }
    if (m.k === "peers") {
      if (opening && m.phones.length + m.tv > 1) return M.join(randomCode(), true);
      opening = false; // somebody plays there already
      if (m.phones[0] !== M.phones[0]) best = 1e9;
      const came = m.phones.filter((p) => !M.phones.includes(p)),
        first = !M.me,
        tvs = M.tv;
      M.me = m.you;
      M.phones = m.phones;
      M.tv = m.tv;
      M.status = "on";
      for (const p of [...M.players.keys()]) if (!m.phones.includes(p)) M.players.delete(p);
      if (first || came.length) {
        const p = mine();
        M.players.set(M.me, p);
        all({ k: "me", id: M.me, ...p });
        if (M.race && M.boss()) all(busy());
        else if (!M.race && M.phones[0] === m.you) all({ k: "idle" });
      }
      if (first) {
        best = 1e9;
        sound();
      }
      owners();
      hooks.changed(tvs < m.tv);
      return;
    }
    if (m.k === "eyes" || m.k === "answer" || m.k === "seen") return hooks.eyes(m);
    if (m.k === "move") {
      if (!M.race) M.join(m.code);
      return;
    }
    if (m.k === "me") {
      M.players.set(m.id, {
        car: m.car,
        flag: m.flag,
        nick: tidy(m.nick),
        ready: !!m.ready,
        bots: +m.bots || 0,
        track: String(m.track || "mat1"),
        night: !!m.night,
        rain: !!m.rain,
        mods: clean(m.mods),
        out: !!m.out,
      });
      owners();
      return hooks.changed();
    }
    if (m.k === "ping") {
      if (m.to === M.me) all({ k: "pong", to: m.by, c: m.c, h: now() });
      return;
    }
    if (m.k === "pong") {
      if (m.to !== M.me || M.lead()) return;
      const rtt = performance.now() - m.c;
      if (rtt < best + 4) {
        best = Math.min(best, rtt);
        if (!M.race || M.race.left > 1) M.off = m.h + rtt / 2 - performance.now();
      }
      return;
    }
    if (m.k === "go") {
      if (M.race?.setup.seed === m.seed) return;
      return begin(m);
    }
    if (m.k === "idle") {
      const q = M.race;
      if (q) {
        M.race = null;
        if (!q.out) hooks.end(table());
        M.pick();
        hooks.changed();
      }
      return;
    } // I was gone while it ended
    if (m.k === "end") {
      if (M.race?.setup.seed === m.seed) {
        const out = M.race.out || !M.race.slot;
        M.race = null;
        if (!out) hooks.end(m.list);
        else M.pick();
        hooks.changed();
      }
      return;
    }
    if (M.race && !M.race.out) mail.push(m);
  }
  /** Is the time on this phone the leader's? Asked often at first, then now and then. */
  const sound = () => {
    let k = 0;
    clearInterval(beat);
    beat = setInterval(() => {
      if (!net) return clearInterval(beat);
      if (!M.lead() && (k++ < 8 || k % 12 === 0)) all({ k: "ping", by: M.me, to: M.phones[0], c: performance.now() });
    }, 350);
  };

  // ---------- a race ----------
  /** The leader: everybody who is here drives; the rest of the eight are the computer's. */
  M.start = () => {
    if (!M.lead() || M.race) return;
    const list = M.phones.filter((p) => M.players.has(p)),
      seed = Date.now() % 1e9,
      shuffle = (L) => L.sort(() => Math.random() - 0.5),
      taken = list.map((p) => M.players.get(p).car);
    // the computer takes the cars that nobody drives; when friends share a car, there are more of those than needed
    const bots = shuffle(CARS.map((_, i) => i).filter((k) => !taken.includes(k))).slice(0, M.bots());
    const how = { easy: 0.1, mid: 0.2, hard: 0.35, wild: 0.6 }[G.level];
    const rest = bots.map((car, i) => ({
      owner: 0,
      car,
      flag: CARS[car].flag,
      nick: "",
      mods: dressUp(seed + i * 31, how),
    }));
    const ours = shuffle(list.map((p) => ({ owner: p, ...M.players.get(p) })));
    const before = Math.floor(rest.length * 0.7); // people start in the middle, as alone
    const all8 = [...rest.slice(0, before), ...ours, ...rest.slice(before)];
    const m = {
      k: "go",
      seed,
      level: G.level,
      track: G.track,
      night: !!G.night,
      rain: !!G.rain,
      grid: all8.map((q) => q.car),
      owner: all8.map((q) => q.owner),
      flags: all8.map((q) => q.flag),
      names: all8.map((q) => q.nick),
      mods: all8.map((q) => q.mods),
      at: now() + (G.track === "mat1" ? 4300 : 6000),
    };
    all(m);
    begin(m);
  };
  function begin(m) {
    const slot = m.owner.indexOf(M.me),
      { late, k, ...setup } = m;
    mail.length = 0;
    n = 0;
    M.race = {
      setup,
      slot: slot >= 0 && !late,
      me: slot,
      out: slot < 0 || !!late,
      over: 0,
      left: 9,
      heard: {},
      away: new Set(),
    };
    if (!M.race.out) {
      hooks.begin(setup, slot);
      owners();
    }
    M.pick();
    hooks.changed();
  }
  /** The track was still loading when the race began: now the cars are there. */
  M.begun = () => {
    if (M.race) {
      M.race.host = undefined;
      owners();
    }
  };
  const here = (p) => M.phones.includes(p) && !M.players.get(p)?.out && !M.race?.away.has(p);
  /** The phone that also drives the computer's cars now: the first that is still in the race. */
  M.boss = () => M.race && M.phones.find((p) => M.race.setup.owner.includes(p) && here(p)) === M.me;
  /** Whose car is whose: a phone that left or went to sleep gives its car to the computer, and gets it back. */
  function owners() {
    const q = M.race,
      R = G.race;
    if (!q || q.out || !R || R.seed !== q.setup.seed || M.status !== "on") return;
    const host = M.phones.find((p) => q.setup.owner.includes(p) && here(p)) ?? M.me,
      was = q.host;
    q.host = host;
    claim(
      R,
      q.setup.owner.map((p) => (p && here(p) ? p : null)),
      M.me,
      host,
    );
    R.cars.forEach((c, i) => {
      const p = q.setup.owner[i];
      c.bot = !(p && here(p));
    });
    if (host === M.me && was !== host) hooks.boss();
  }
  M.left = () => (M.race ? (M.race.left = (M.race.setup.at - now()) / 1000) : 0);
  /** How much time to play in this picture, so that all phones are at the same moment of the race. */
  M.pace = (dt, at) => {
    const R = G.race,
      due = -M.left() - at,
      e = due - dt;
    if (due > 1.2) {
      R.t += due;
      return 0;
    }
    return e > 0.12 ? due : dt * (1 + Math.max(-0.6, Math.min(0.1, e * 2)));
  };
  M.before = () => {
    if (G.race?.seed !== M.race?.setup.seed) return;
    const L = mail.splice(0),
      last = new Map(L.filter((m) => m.k === "s").map((m) => [m.id, m]));
    for (const m of L) {
      if (m.k === "away") {
        if (m.on) M.race.away.add(m.id);
        else M.race.away.delete(m.id);
        owners();
      } else if (m.k === "s") {
        if (last.get(m.id) !== m) continue;
        M.race.heard[m.id] = performance.now();
        if (M.race.away.delete(m.id)) owners();
        see(G.race, m, F);
      } else if (m.k === "v") hear(G.race, m);
    }
  };
  M.after = (ev) => {
    const R = G.race,
      q = M.race;
    fade(R);
    if (!q) return;
    const v = news(R, ev);
    if (v && M.friends()) all(v);
    if (++n % 4 === 0 && M.friends()) all({ ...state(R), id: M.me }, true);
    for (const p of new Set(q.setup.owner))
      if (p && p !== M.me && here(p) && R.t > 4 && performance.now() - (q.heard[p] ??= performance.now()) > 3500) {
        q.away.add(p);
        owners();
      } // silent: the computer drives until it is back
    if (!M.boss()) return;
    const people = R.cars.filter((c, i) => q.setup.owner[i] && here(q.setup.owner[i]));
    if (
      !q.over &&
      (people.every((c) => c.doneAt !== undefined) || (R.done.length && R.t > R.cars[R.done[0]].doneAt + 75))
    )
      q.over = R.t + (R.T.open ? 7 : 2.6);
    if (q.over && R.t > q.over) {
      const list = table();
      all({ k: "end", seed: q.setup.seed, list });
      M.race = null;
      hooks.end(list);
      hooks.changed();
    }
  };
  const table = () =>
    G.race.cars
      .map((c, i) => [i, c.doneAt ?? null, c.prog])
      .sort((a, b) => (a[1] ?? 1e9) - (b[1] ?? 1e9) || b[2] - a[2]);
  /** I leave this race, but stay in the room. */
  M.quit = () => {
    if (M.race && !M.race.out) {
      M.race.out = true;
      M.pick();
      if (!M.phones.some((p) => M.race.setup.owner.includes(p) && here(p))) {
        all({ k: "end", seed: M.race.setup.seed, list: [] });
        M.race = null;
      }
      hooks.changed();
    }
  };
  document.addEventListener("visibilitychange", () => {
    const q = M.race;
    if (!q || q.out) return;
    const on = document.hidden;
    const tell = () => {
      if (M.race !== q) return;
      all({ k: "away", id: M.me, on });
      if (on) q.away.add(M.me);
      else q.away.delete(M.me);
      owners();
    };
    if (on) tell();
    else setTimeout(tell, 400);
  }); // first hear where my car is by now
  return M;
}
