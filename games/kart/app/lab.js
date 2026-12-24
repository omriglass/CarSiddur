// The test ground (?lab=1): every item and power on one straight, without driving. The computer steers, the rest stands ready.
import { RULES, threat } from "../race/race.js";
import { ITEMS, POWERS, SPECIALS, INFO } from "../race/powers.js";
import { CARS } from "../race/sim.js";
const OWNER = Object.fromEntries(Object.entries(SPECIALS).map(([c, p]) => [p, c]));
const VIEWS = { chase: "מאחור", drone: "מלמעלה", front: "מלפנים" },
  LONG = {
    tractor: 8,
    train: 11,
    slowmo: 5.5,
    portal: 5,
    shield: 5,
    mud: 5,
    swap: 4.5,
    quake: 5,
    skyway: 7,
    pearls: 10,
    tank: 4,
    police: 10,
    herd: 9,
    water: 7,
  };
/** Where the one who does it to you stands: [metres ahead of you, metres to the right of you]. */
const FROM = {
  hole: [13, 0],
  water: [24, 1],
  police: [-20, 3],
  train: [13, 2.5],
  skyway: [-9, 0],
  portal: [9, 0],
  pearls: [10, 0],
  quake: [12, 3],
  mud: [-14, 0],
  swarm: [-10, 3],
  barrage: [-12, 3],
  vortex: [-12, 3],
  slowmo: [-8, 3],
  swap: [-12, 2.5],
};
export function makeLab({ G, T, $, stage, ICON, newRace, press, say, pickCar, buildGauge, flagBy }) {
  const L = { on: false, power: "barrage", them: false, rate: 1, view: "chase", t: 0, fired: false, home: 0 };
  {
    // the longest straight
    let best = 0;
    for (let i = 0, from = 0; i < T.N * 2; i++) {
      if (Math.abs(T.pts[i % T.N].k) > 0.0065) from = i + 1;
      else if (i - from > best) {
        best = i - from;
        L.home = (from % T.N) * T.ds;
      }
    }
    L.home += 18;
  }
  const rivals = () => G.race.cars.map((_, i) => i).filter((i) => i !== G.race.me);
  function put(c, s, d) {
    const q = T.on(s, d);
    Object.assign(c, {
      x: q.x,
      z: q.z,
      th: q.th,
      mv: q.th,
      s: q.s,
      d,
      i: T.idx(q.s),
      prog: s - T.len,
      lap: 1,
      v: 29,
      roll: 0,
      item: null,
      fuel: 0,
      mem: { d, act: 1e9 },
    });
  }
  function run(power = L.power) {
    if (power !== L.power) L.view = ["train", "hole", "water"].includes(power) && !L.them ? "front" : "chase";
    L.power = power;
    L.t = 0;
    L.fired = false;
    L.shot = false;
    const R = (G.race = newRace(T, { me: G.car, seed: 5, level: "mid" }));
    for (const c of R.cars) c.flag = flagBy(c.spec.flag);
    R.calm = R.auto = true;
    R.boxes = [];
    R.cans = [];
    R.urea.back = 1e9;
    const me = (G.me = R.cars[R.me]),
      others = rivals();
    let by = R.me,
      spots = [
        [11, -2.6],
        [21, 2],
        [32, -1],
        [44, 3],
        [-9, 2.5],
        [-17, -2],
        [-28, 1],
      ];
    if (L.them) {
      const own = R.cars.findIndex((c) => c.spec.id === OWNER[power]);
      by = own >= 0 && own !== R.me ? own : others[0];
      others.splice(others.indexOf(by), 1);
      others.unshift(by);
      spots = [FROM[power] || [-12, 2], [30, -3], [-20, -3], [41, 3], [-30, 2], [52, 0], [-40, 0]];
      if (power === "tractor" || power === "herd")
        spots = [
          [-10, 2],
          [-16, -2],
          [-22, 2],
          [-28, -2],
          [-34, 2],
          [-40, -2],
          [-46, 0],
        ];
    }
    if (power === "shield")
      spots = [
        [-15, 0],
        [22, -2],
        [34, 2],
        [46, -1],
        [-30, 4],
        [-38, -4],
        [-46, 3],
      ]; // it needs an attack to stop
    put(me, L.home, 0);
    others.forEach((k, n) => put(R.cars[k], L.home + spots[n][0], spots[n][1]));
    L.by = by;
    L.foe = others[0];
    for (const c of R.cars) c.urea = c.urea === null ? null : 1;
    me.fuel = 3;
    if (power === "tank") me.fuel = 0;
    G.solo = false;
    G.ended = false;
    G.count = 0;
    G.acc = 0;
    G.n = 0;
    G.parts = [];
    G.was.clear();
    G.prev = R.cars.map((c) => ({ ...c }));
    G.vis = R.cars.map(() => ({ spin: 0 }));
    G.cam.a = me.th;
    G.cam.up = 0;
    G.warn = null;
    G.shake = 0;
    G.flash = 0;
    $("feed").textContent = "";
    say("", 0);
    buildGauge(me.spec.fuel);
    paint();
  }
  /** Before every step: start the power after a moment, and begin again when it is over. */
  function tick() {
    const R = G.race;
    L.t += 1 / 60;
    const shield = L.power === "shield",
      user = shield && L.them ? L.foe : L.by;
    if (!L.fired && L.t > 1) {
      L.fired = true;
      if (shield) {
        const [a, b] = L.them ? [R.me, L.foe] : [L.foe, R.me];
        if (L.them) {
          const x = R.cars[b],
            y = R.cars[a];
          put(x, y.prog + 14, y.d);
        }
        R.cars[a].item = "mud";
        R.force = a;
        L.shot = false;
      } else {
        R.cars[user].item = L.power;
        R.force = user;
      }
    }
    if (shield && L.fired && !L.shot) {
      const k = L.them ? L.foe : R.me,
        t = threat(R, k);
      if (t && t.t < 0.22) {
        L.shot = true;
        R.cars[k].item = "shield";
        R.force = k;
      }
    }
    if (press.item && !L.them && L.power === "train" && R.cars[R.me].train > 0) R.force = R.me; // press again = let the wagons go
    if (L.power === "train" && L.t > 6.5 && R.cars[L.by].train > 0 && !L.shot) {
      L.shot = true;
      R.force = L.by;
    }
    if (L.guard) {
      L.guard = false;
      R.cars[R.me].shield = RULES.shield;
    }
    if (L.t > (LONG[L.power] || 7) + 1) run();
  }
  const btn = (act, text, on) => `<button data-lab="${act}" class="${on ? "sel" : ""}">${text}</button>`;
  function paint() {
    const own = OWNER[L.power],
      tile = (k) =>
        `<button class="tile ${k in POWERS ? "gold" : ""} ${k === L.power ? "sel" : ""}" data-lab="p:${k}" style="background-image:url(${ICON[k]})"><span${INFO[k].he.length > 10 ? ' class="long"' : ""}>${INFO[k].he}</span></button>`;
    $("lab").innerHTML =
      `<div class="labTop"><button class="metal" data-lab="exit">יציאה</button><div class="seg"><button data-lab="car:-1" aria-label="הרכב הקודם">›</button><b>${CARS[G.car].name}</b><button data-lab="car:1" aria-label="הרכב הבא">‹</button></div><div class="seg">${btn("who:0", "אני מפעיל/ה", !L.them)}${btn("who:1", "מפעילים עליי", L.them)}</div></div>
      <div class="labGrid">${Object.keys(POWERS).map(tile).join("")}${Object.keys(ITEMS).map(tile).join("")}</div>
      <div class="labCard"><b>${INFO[L.power].he}</b>${own ? ` <i>${CARS.find((c) => c.id === own).name}</i>` : ""}<p>${INFO[L.power].how}</p><div class="row"><button class="metal" data-lab="again">שוב</button><div class="seg">${btn("rate:1", "×1", L.rate === 1)}${btn("rate:0.5", "½", L.rate === 0.5)}${btn("rate:0.2", "⅕", L.rate === 0.2)}</div><div class="seg">${Object.entries(
        VIEWS,
      )
        .map(([k, v]) => btn("view:" + k, v, L.view === k))
        .join("")}</div></div></div>
      <div class="labAct"><button class="round" data-lab="shield">מגן</button><button class="round big" id="labJump">קפיצה</button></div>`;
  }
  $("lab").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lab]");
    if (!b) return;
    const [k, v] = b.dataset.lab.split(":");
    if (k === "exit") {
      L.on = false;
      location.search = "";
    } else if (k === "p") run(v);
    else if (k === "car") {
      pickCar(+v);
      run();
    } else if (k === "who") {
      L.them = v === "1";
      run();
    } else if (k === "again") run();
    else if (k === "rate") {
      L.rate = +v;
      paint();
    } else if (k === "view") {
      L.view = v;
      paint();
    } else if (k === "shield") L.guard = true;
  });
  L.run = run;
  L.tick = tick;
  L.start = () => {
    L.on = true;
    stage.className = "race labOn";
    G.mode = "race";
    run();
  };
  return L;
}
