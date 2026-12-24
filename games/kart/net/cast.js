// The phone's side of the TV: whoever leads the room sends the screens what happens, 20 times a second. The game itself does not change.
/** What a screen needs to know about a car; what is zero, false or null is left out. */
export const CAR_KEYS = [
    "x",
    "z",
    "th",
    "mv",
    "v",
    "st",
    "s",
    "d",
    "i",
    "prog",
    "lap",
    "place",
    "t",
    "drift",
    "level",
    "hop",
    "hit",
    "safe",
    "boost",
    "nitro",
    "mud",
    "shield",
    "draft",
    "sling",
    "leap",
    "toss",
    "alt",
    "slowmo",
    "slowed",
    "skyway",
    "show",
    "pearls",
    "tempo",
    "cast",
    "cars",
    "inside",
    "smoke",
    "rug",
    "item",
    "roll",
    "doneAt",
    "done",
  ],
  THINGS = ["hazards", "shots", "waves", "marks", "minis", "portals"],
  EVERY = 3;
const DASHCAST = { app: "84912283", ns: "urn:x-cast:com.madmod.dashcast" };
export function makeCast({ G, ROOM, film, mods, dark, wet }) {
  let ev = [],
    n = 0;
  const C = {
      get on() {
        return ROOM.tv > 0 && (ROOM.race && !ROOM.race.out ? !!ROOM.boss() : ROOM.lead());
      },
    },
    send = (m) => ROOM.tell(m);
  const slim = (c) => {
      const o = Object.fromEntries(CAR_KEYS.filter((k) => c[k]).map((k) => [k, c[k]]));
      if (c.err) {
        o.x += c.err.x;
        o.z += c.err.z;
        o.th = c.th + c.err.th;
      }
      return o;
    },
    backs = (L) => L.map((b) => (b.back > 0 ? 1 : 0)).join("");
  const head = () => ({
    k: "race",
    seed: G.race.seed,
    track: ROOM.race?.setup.track || (G.tale ? G.tale.q.track : G.track),
    night: dark(),
    rain: wet(),
    slot: G.race.me,
    mods: G.race.cars.map((c) => c.mods),
    grid: G.race.cars.map((c) => c.k),
    car: G.car,
    solo: G.solo,
    flags: G.race.cars.map((c) => c.flag.id),
    names: G.race.cars.map((c) => c.nick || ""),
    people: ROOM.race ? ROOM.race.setup.owner.flatMap((p, i) => (p ? [i] : [])) : [G.race.me],
  });
  const state = () => {
    const R = G.race,
      o = { k: "s", t: R.t, c: R.cars.map(slim), b: backs(R.boxes), j: backs(R.cans), g: R.gold, e: ev };
    for (const k of THINGS) if (R[k].length) o[k] = R[k];
    if (R.urea) o.u = R.urea;
    ev = [];
    return o;
  };
  /** Everything from the beginning, for a screen that has just joined, or when this phone has just begun to lead. */
  C.hello = () => {
    if (!C.on) return;
    if (G.mode === "menu") C.menu();
    else if (G.mode === "podium" && C.last) send(C.last);
    else if (G.race) {
      send(head());
      send(state());
    }
  };
  C.menu = () =>
    C.on &&
    !ROOM.race &&
    send({
      k: "menu",
      car: G.car,
      flag: G.flag.id,
      mods: mods(),
      all: ROOM.phones
        .map((p) => ROOM.players.get(p))
        .filter(Boolean)
        .map((p) => [p.car, p.flag, p.nick]),
    });
  C.race = () => {
    ev = [];
    n = 0;
    if (C.on) {
      send(head());
      send(state());
    }
  };
  C.count = (v) => C.on && send({ k: "count", n: v });
  C.step = (list) => {
    if (!C.on || ROOM.tv <= film()) {
      ev = [];
      return;
    } // a TV that gets video needs no numbers
    ev.push(...list);
    if (++n % EVERY === 0) send(state());
  };
  C.podium = (list) => {
    C.last = {
      k: "podium",
      list: list.map((q) => ({ i: q.i, id: q.spec.id, flag: q.flag.id, nick: q.nick, mods: q.mods })),
    };
    if (C.on) send(C.last);
  };
  /** The address that is typed into a TV's own browser. */
  C.address = new URL("../tv", location.href).href.replace(/^https?:\/\//, "");
  /** A cast button on the phone (Chrome on Android or a computer, https only; an iPhone has none). Google's own script opens the list of
   * TVs; what runs on the TV is DashCast, a free public receiver that opens any address, so nothing has to be registered with Google. */
  C.ready = () =>
    (C.loading ||= new Promise((done) => {
      if (location.protocol !== "https:" || !window.chrome) return done(false);
      window.__onGCastApiAvailable = (ok) => {
        if (!ok) return done(false);
        const c = cast.framework.CastContext.getInstance();
        c.setOptions({ receiverApplicationId: DASHCAST.app, autoJoinPolicy: chrome.cast.AutoJoinPolicy.PAGE_SCOPED });
        done(true);
      };
      const s = document.createElement("script");
      s.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      s.onerror = () => done(false);
      document.head.append(s);
    }));
  C.show = async () => {
    const c = cast.framework.CastContext.getInstance();
    if (c.getCurrentSession()) {
      c.endCurrentSession(true);
      await new Promise((r) => setTimeout(r, 1500));
    }
    const tvs = ROOM.tv;
    await c.requestSession();
    for (let k = 0; k < 50 && ROOM.status !== "on"; k++) await new Promise((r) => setTimeout(r, 100));
    await c.getCurrentSession().sendMessage(DASHCAST.ns, {
      url: new URL(`./?tv=${ROOM.code}`, location.href).href,
      force: false,
      reload: false,
      reload_time: 0,
    }); // not forced: inside DashCast's own page, which then still listens when the next show comes
    for (let k = 0; k < 25 && ROOM.tv <= tvs; k++) await new Promise((r) => setTimeout(r, 1000));
    if (ROOM.tv <= tvs) {
      C.hide();
      throw new Error("no tv");
    } // an earlier show still stood there and did not listen: next time it will
  };
  C.hide = () => {
    try {
      cast.framework.CastContext.getInstance().endCurrentSession(true);
    } catch {
      /* nothing is shown */
    }
  };
  return C;
}
