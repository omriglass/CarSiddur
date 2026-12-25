import { CARS, MAKES, SEATS } from "../race/sim.js";
import { LEVELS } from "../race/race.js";
import { BORROWED, INFO, ITEMS, POWERS, SPECIALS } from "../race/powers.js";
import { FLAGS, CHOICE, flagCanvas } from "../engine/flags.js";
import { randomCode, tidy } from "../net/mp.js";
import { drawQr } from "../net/qr.js";
import { callIt } from "../net/director.js";
import * as A from "../sound/audio.js";
import { $, clamp, GFX, LIGHT, stage, store, touch, toStage, hex, ui } from "./page.js";
import { LISTED, G, canNight, useTrack, flagBy } from "./game.js";
import { CAREER, PRIZE, modsOf, save } from "./career.js";
import { gains } from "../race/mods.js";
import { FLY, ROOM, CAST, LAB } from "./services.js";
import { keys, paintNames, STEERING, steerBy, steering } from "./input.js";
import { pad } from "./pad.js";
import { ACTIONS, bind, bound, mine, nameFor, unbind } from "./bindings.js";
import { leave, LESSON, startLesson } from "./school.js";
import { VERSION } from "./version.js";
import { startMark } from "./hud.js";
import { LIST } from "../story/data.js";
import { setMode, start } from "./rounds.js";
import { say } from "./messages.js";
import { DAMAGE, setDamage } from "./damage.js";
import { ICON, SHOW, n8 } from "./view.js";

Object.assign(ui, { menu, help, pick, take, go, roomUi, wide, choose });

// ---------- menu ----------
// Three places: home = the title and what one can do; lobby = a race of one's own, alone or with friends; choose = which car, right before a challenge of the story (G.pending).
/** Show one of them. */
function at(where) {
  G.at = where;
  $("menu").dataset.at = where;
  if (where !== "choose") G.pending = null;
  $("lobbyTitle").textContent = where === "choose" ? `הרכב שלך מול ${ui.against(G.pending)}` : "המרוץ שלך";
  roomUi();
}
/** Back to the menu: to the place one came from, or to the one named. */
export function menu(where) {
  if (LESSON.on) return leave();
  if (G.tale) return ui.openStory(); // back to the map of the story
  if (G.net) ROOM.quit();
  G.net = false;
  say("", 0);
  G.shown = {};
  setMode("menu");
  at(typeof where === "string" ? where : G.at === "lobby" ? "lobby" : "home");
  CAST.menu();
  muteUi();
}
const muteUi = () => {
  $("mute").classList.toggle("off", A.isMuted());
  $("mute").setAttribute("aria-label", A.isMuted() ? "הפעלת הסאונד" : "השתקה");
  $("mute").lastElementChild.textContent = A.isMuted() ? "כבוי" : "פועל";
};
/** Which car for challenge q? Its road is loaded meanwhile. */
export function choose(q) {
  G.pending = q;
  setMode("menu");
  at("choose");
  CAST.menu();
  useTrack(q.track, q.night, q.rain).catch(() => {});
}
const back = () => (G.at === "choose" ? ui.contract(G.pending) : at("home"));
$("menuX").onclick = back;
$("toStory").onclick = () => {
  A.unlock();
  ui.openStory();
};
$("toRace").onclick = () => {
  A.unlock();
  at("lobby");
  pickTrack(G.track);
  if (!ROOM.code && ROOMS) sheet("room", true);
};
$("toPrefs").onclick = () => {
  $("keysSet").style.display = touch && !pad.on ? "none" : "";
  sheet("prefs", true);
};
$("prefsX").onclick = () => sheet("prefs", false);
$("roomSolo").onclick = () => sheet("room", false);
const ROOMS = !location.pathname.startsWith("/extras/"); // the app's own address has no rooms
addEventListener("keydown", (e) => {
  if (e.code !== "Escape" || G.mode !== "menu" || e.repeat || choosing) return;
  e.stopImmediatePropagation();
  const open = [...document.querySelectorAll(".sheet.open, #help.open")].at(-1);
  if (open) open.classList.remove("open");
  else if (G.at !== "home") back();
}, true); // prettier-ignore
for (const [id, l] of Object.entries(LEVELS)) {
  const b = document.createElement("button");
  b.textContent = l.name;
  b.onclick = () => level(id);
  b.dataset.id = id;
  $("levels").append(b);
}
function level(id) {
  G.level = LEVELS[id] ? id : "mid";
  store.set("level", G.level);
  for (const b of $("levels").children) {
    b.classList.toggle("sel", b.dataset.id === G.level);
    b.setAttribute("aria-pressed", b.dataset.id === G.level);
  }
  if (G.roomReady) roomUi();
}
export function help(on) {
  $("help").classList.toggle("open", on);
  if (!on) return;
  const own = Object.fromEntries(CARS.map((c) => [SPECIALS[c.id], c.name])),
    row = (k) =>
      `<div><img src="${ICON[k]}" alt=""><p><b>${INFO[k].he}</b>${own[k] ? ` <i>${own[k]}</i>` : ""}<br>${INFO[k].how}</p></div>`;
  const [K, P] = ["keys", "pad"].map((kind) => (a) => `<kbd>${nameFor(kind, a)}</kbd>`);
  const tip = (t, what) => `<div><b>${t}</b>${what}</div>`;
  const ways = touch
    ? [
        tip("הגה", STEERING[steering.way].how),
        tip("קפיצה", "נגיעה קצרה בצד ימין"),
        tip("החלקה", "לחיצה ארוכה בפנייה. משחררים ומקבלים דחיפה"),
        tip("דלק", "החלקה מהירה למעלה, בצד שמאל"),
      ]
    : [
        tip("גז ובלם", `${K("gas")}${K("brake")}${P("gas")}${P("brake")}<br>הבלם אחרי עצירה הוא רוורס`),
        tip("הגה", `${K("left")}${K("right")}<br>או המקל השמאלי`),
        tip("קפיצה והחלקה", `${K("drift")}${P("drift")}<br>לחיצה ארוכה בפנייה, ואז דחיפה`),
        tip("פריט ודלק", `${K("item")}${P("item")} פריט<br>${K("fuel")}${P("fuel")} דלק`),
      ];
  const signs = [
    tip("חץ צהוב", "פנייה חדה. אדום: מהר מדי. כחול: היציאה מהכיכר"),
    tip("בנזין וסולר", "אדום וצהוב. הסוג הלא נכון מוחק מנה"),
    tip("פס האטה", "קופצים מעליו, וגם מעל מדרגות"),
    tip("זינוק", "לחיצה מיד אחרי ״סעו!״"),
  ];
  $("helpBody").innerHTML =
    `<div class="tips">${ways.join("")}${signs.join("")}</div><h3>ארגזים רגילים</h3><section>${Object.keys(ITEMS).map(row).join("")}</section><h3>הארגז הזהוב: הכוח של הרכב שלך</h3><section class="gold">${Object.keys(POWERS).map(row).join("")}</section>`; // prettier-ignore
}
$("howBtn").onclick = () => help(true);
$("helpX").onclick = () => help(false);
level(G.level);
const flagOf = (i) =>
  CHOICE.find((f) => f.id === store.get("flag", null)) ||
  CHOICE.find((f) => f.id === CARS[i].flag) ||
  CHOICE.find((f) => f.id === "red");
for (const f of CHOICE) {
  const b = document.createElement("button"),
    c = flagCanvas(f, 96, 64);
  b.setAttribute("aria-label", f.name);
  b.append(c);
  b.onclick = () => {
    store.set("flag", f.id);
    pick(0);
  };
  $("flags").append(b);
}
/** A bar: blue is the car itself, green what the garage added to it. */
const bar = (n, v, more = 0) => `<span data-more="${more ? `+${more.toFixed(1).replace(".0", "")}` : ""}">${n}<u style="--w:${(v / 8.2) * 100}%;--m:${(more / 8.2) * 100}%;--k:${v / (v + more)}"></u></span>`; // prettier-ignore
/** What it says on the back of the car, over the car for a moment, while one walks along them. */
const make = document.createElement("div");
make.id = "make";
make.dir = "ltr";
stage.append(make);
export function flash(text, ms = 1900) {
  make.textContent = text;
  for (const a of make.getAnimations()) a.cancel();
  make.animate([{ opacity: 0, transform: "translate(-50%, 0.6rem) scale(.94)" }, { opacity: 1, transform: "translate(-50%, 0)", offset: 0.1 }, { opacity: 1, transform: "translate(-50%, 0)", offset: 0.72 }, { opacity: 0, transform: "translate(-50%, -0.3rem)" }], { duration: ms, easing: "ease-out" }); // prettier-ignore
}
/** d: 1 = the car waiting on the left, -1 = the one on the right */
export function pick(d) {
  if (d) G.ready = false;
  SHOW.to += d;
  G.car = (((G.car + d) % n8()) + n8()) % n8();
  const c = CARS[G.car];
  G.flag = flagOf(G.car);
  store.set("car", G.car);
  const own = SPECIALS[c.id];
  $("name").innerHTML = `<img src="${ICON[own || "borrowed"]}" alt=""><b>${c.name}</b><small>${POWERS[own] || BORROWED.he} · ${c.fuel === "diesel" ? "סולר" : "בנזין"}</small>`; // prettier-ignore
  if (d) flash(MAKES[c.model]);
  const g = gains(modsOf(G.car));
  $("stats").innerHTML =
    bar("מהירות", c.speed, g.speed) + bar("תאוצה", c.accel, g.accel) + bar("פניות", c.handling, g.handling) + bar("משקל", c.weight) + bar("דחיפה", 3, g.push) + bar("מיכל", 3, g.tank); // prettier-ignore
  ROOM.pick();
  CAST.menu();
  [...$("flags").children].forEach((b, i) => b.classList.toggle("sel", CHOICE[i] === G.flag));
}
SHOW.at = SHOW.to = G.car;
pick(0);
/** Whoever had finished the story before there was a car at its end finds it at the door. */
export function greet() {
  if (!CAREER.fresh) return;
  CAREER.fresh = 0;
  save();
  take(PRIZE);
  flash("ההגשמה הגיעה", 6000);
}
/** The number of the car to take; without walking there. */
export function take(i) {
  G.car = SHOW.at = SHOW.to = i;
  G.ready = false;
  pick(0);
}
$("next").onclick = () => pick(1);
$("prev").onclick = () => pick(-1);
let swipe = null;
$("menu").addEventListener("pointerdown", (e) => {
  swipe = e.target.closest("button") ? null : toStage(e).x;
});
addEventListener("pointerup", (e) => {
  if (swipe === null) return;
  const d = toStage(e).x - swipe;
  swipe = null;
  if (G.mode === "menu" && !$("help").classList.contains("open") && Math.abs(d) > 40) pick(d > 0 ? 1 : -1);
});
$("go").onclick = go;
$("again").onclick = () => {
  wide();
  if (G.solo) start(true);
  else go();
};
$("back").onclick = menu;
$("quit").onclick = menu;
const damageUi = () => {
  $("damageBtn").classList.toggle("off", !DAMAGE.on);
  $("damageBtn").setAttribute("aria-pressed", DAMAGE.on);
  $("damageBtn").textContent = DAMAGE.on ? "פועלים" : "כבויים";
};
// how much the pictures cost, on every track: by itself, light for an old phone, or always everything
const GRAPHICS = { auto: LIGHT ? "אוטומטית · קלה" : "אוטומטית", light: "קלה", full: "מלאה" };
$("gfxBtn").textContent = GRAPHICS[GFX] || GRAPHICS.auto;
$("gfxBtn").onclick = () => {
  const L = Object.keys(GRAPHICS);
  store.set("gfx", L[(L.indexOf(GFX) + 1) % L.length]);
  store.set("weak", false);
  store.set("given", 0);
  store.set("prefs", true); // the page is loaded again, and goes on here
  location.reload();
};
if (store.get("prefs", false)) {
  store.set("prefs", false);
  $("prefs").classList.add("open");
}
$("damageBtn").onclick = () => {
  setDamage(!DAMAGE.on);
  damageUi();
};
damageUi();
$("mute").onclick = () => {
  A.unlock();
  A.setMuted(!A.isMuted());
  muteUi();
};
$("labBtn").onclick = async () => {
  sheet("prefs", false);
  await useTrack("mat1");
  LAB.start();
};
// ---------- how to steer, and the driving school ----------
$("version").textContent = VERSION;
function paintSteering(note = "") {
  $("steerBtn").textContent = STEERING[steering.way].he;
  $("steerState").textContent = note;
  $("steerWays").innerHTML = Object.entries(STEERING)
    .map(
      ([k, w]) =>
        `<button data-way="${k}" class="${k === steering.way ? "sel" : ""}"><b>${w.he}</b><small>${w.how}</small></button>`,
    )
    .join("");
}
paintSteering();
if (!touch) $("steerSet").style.display = "none"; // a keyboard has its own ways
$("steerBtn").onclick = () => {
  paintSteering();
  sheet("steer", true);
};
$("steerX").onclick = () => sheet("steer", false);
// ---------- which key does what ----------
let choosing = null; // { kind, a }: the next key, or the next button, is for this
function paintKeys() {
  const cell = (kind, a) => {
    if (!bound[kind][a]) return "<i>המקל השמאלי</i>";
    const now = choosing && choosing.kind === kind && choosing.a === a;
    return `<button data-kind="${kind}" data-a="${a}" class="alt ${now ? "wait" : ""}">${now ? "לחצו…" : nameFor(kind, a)}</button>`;
  };
  $("keysBody").innerHTML = `<div class="binds"><span></span><b>מקלדת</b><b>שלט</b>${Object.entries(ACTIONS)
    .map(([a, he]) => `<span>${he}</span>${cell("keys", a)}${cell("pad", a)}`)
    .join("")}</div>`;
  $("keysState").textContent = choosing
    ? choosing.kind === "pad"
      ? pad.on
        ? "לחצו על כפתור בשלט. Esc: ביטול"
        : "חברו שלט ולחצו על כפתור כלשהו בו. Esc: ביטול"
      : "לחצו על מקש. Esc: ביטול"
    : "";
  $("keysReset").style.visibility = mine("keys") || mine("pad") ? "" : "hidden";
}
function chooseKey(kind, a) {
  choosing = kind ? { kind, a } : null;
  pad.take =
    kind === "pad"
      ? (k) => {
          if (/^(left|right|view)$/.test(k)) return;
          bind("pad", a, k);
          chooseKey();
          paintNames();
        }
      : null;
  paintKeys();
}
addEventListener("keydown", (e) => {
  if (!choosing || !e.isTrusted) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (e.repeat || (choosing.kind === "pad" && e.code !== "Escape") || /^(Meta|F\d|ContextMenu)/.test(e.code) || !e.code) return; // prettier-ignore
  if (e.code !== "Escape") bind("keys", choosing.a, e.code);
  chooseKey();
  paintNames();
}, true); // prettier-ignore
$("keysBtn").onclick = () => {
  chooseKey();
  sheet("keymap", true);
};
$("keysX").onclick = () => {
  chooseKey();
  sheet("keymap", false);
};
$("keysReset").onclick = () => {
  unbind();
  chooseKey();
  paintNames();
};
$("keysBody").onclick = (e) => {
  const b = e.target.closest("[data-kind]");
  if (b) chooseKey(b.dataset.kind, b.dataset.a);
};
$("steerWays").onclick = async (e) => {
  const way = e.target.closest("[data-way]")?.dataset.way;
  if (way) paintSteering((await steerBy(way)) === way ? "" : "הטלפון לא נותן גישה לחיישן ההטיה");
};
$("lessonBtn").onclick = $("welcomeGo").onclick = () => {
  const then = $("welcome").classList.contains("open") ? G.then || go : null; // the race that waited
  G.then = null;
  A.unlock();
  wide();
  startLesson("basic", then);
};
$("welcomeX").onclick = () => {
  store.set("taught", 1);
  sheet("welcome", false);
  const then = G.then || go;
  G.then = null;
  then();
};
stage.addEventListener("click", (e) => {
  if (G.mode !== "race" && e.target.closest("button:not(:disabled)")) A.sfx.tap?.();
});
// ---------- which track ----------
/** The last part of a name is where a road goes; the ring is called by its first. */
const shortName = (id) => {
  const parts = trackOf(id).name.split("–");
  return (id === "loop" ? parts[0] : parts.pop()).trim();
};
ui.shortName = shortName;
/** A picture of the place, taken in the game (img/tracks/). */
const pictureOf = (id) => `url(./img/tracks/${id}.webp)`;
const longOf = (t) =>
  t.laps > 1 ? `${t.laps} הקפות · ${((t.length * t.laps) / 1000).toFixed(1)} ק״מ` : `${(t.length / 1000).toFixed(1)} ק״מ`; // prettier-ignore
const trackOf = (id) => LISTED.find((t) => t.id === id) || LISTED[0];
export function pickTrack(id) {
  G.track = trackOf(id).id;
  store.set("track", G.track);
  ROOM.pick();
  roomUi();
  if (G.mode === "menu") useTrack(G.track, G.night, G.rain).catch(() => {});
} // loaded while you choose a car
/** The way of a track as a small drawing: green where it starts, red where it ends. */
function outline(c, t) {
  const g = c.getContext("2d"),
    L = t.line;
  let a0 = 1e9,
    a1 = -1e9,
    b0 = 1e9,
    b1 = -1e9;
  for (let i = 0; i < L.length; i += 2) {
    a0 = Math.min(a0, L[i]);
    a1 = Math.max(a1, L[i]);
    b0 = Math.min(b0, L[i + 1]);
    b1 = Math.max(b1, L[i + 1]);
  }
  c.width = 260;
  c.height = 150;
  const k = Math.min(220 / (a1 - a0), 110 / (b1 - b0)),
    q = (i) => [130 - (L[i] - (a0 + a1) / 2) * k, 75 - (L[i + 1] - (b0 + b1) / 2) * k];
  g.beginPath();
  for (let i = 0; i < L.length; i += 2) g.lineTo(...q(i));
  if (t.laps > 1) g.closePath();
  g.lineJoin = g.lineCap = "round";
  for (const [w, s] of [
    [22, "#0a0e1a"],
    [9, "#ffffff"],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = s;
    g.stroke();
  }
  if (t.laps > 1) startMark(g, q(0), q(2), 1.1);
  for (const [i, s] of t.laps > 1
    ? []
    : [
        [0, "#74e052"],
        [L.length - 2, "#ff3d4d"],
      ]) {
    g.beginPath();
    g.arc(...q(i), 15, 0, 7);
    g.fillStyle = s;
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = "#0a0e1a";
    g.stroke();
  }
}
const KINDS = [
  ["כבישים אמיתיים", (t) => canNight(t.id)],
  ["מכוניות צעצוע", (t) => !canNight(t.id) && t.id !== "mat1"],
  ["אימונים", (t) => t.id === "mat1"],
];
for (const what of ["night", "rain"]) {
  const b = $(`${what}Btn`);
  const show = () => {
    b.classList.toggle("lit", G[what]);
    b.setAttribute("aria-pressed", G[what]);
  };
  b.onclick = () => {
    G[what] = !G[what];
    store.set(what, G[what]);
    show();
    pickTrack(G.track);
  };
  show();
}
/** "Harish, at night in the rain" */
const hourly = (id, o) =>
  canNight(id) && (o?.night || o?.rain)
    ? `${shortName(id)}, ${[o.night && "בלילה", o.rain && "בגשם"].filter(Boolean).join(" ")}`
    : shortName(id);
for (const [title, of] of KINDS) {
  const h = document.createElement("h3");
  h.textContent = title;
  $("trackList").append(h);
  LISTED.filter(of).forEach(addTrack);
}
function addTrack(t) {
  const b = document.createElement("button"),
    c = document.createElement("canvas");
  outline(c, t);
  const p = document.createElement("p");
  p.innerHTML = `<b></b><br>${longOf(t)}`;
  p.firstChild.textContent = shortName(t.id);
  b.title = t.name;
  b.style.backgroundImage = pictureOf(t.id);
  b.append(c, p);
  b.dataset.id = t.id;
  b.onclick = () => {
    pickTrack(t.id);
    sheet("tracks", false);
  };
  $("trackList").append(b);
}
// ---------- together, and on a TV ----------
/** With friends the one who came first starts for everybody. */
/** A phone held upright turns the picture by itself, but its own top edge is then at the side of the race, and a finger there pulls down the phone's menu.
 * So the race fills the whole screen and asks for a lying one. An iPhone has no such thing for pages: there everything stays as it is. */
function wide() {
  if (!touch || G.tv || !document.documentElement.requestFullscreen) return;
  const lie = () => screen.orientation?.lock?.("landscape").catch(() => {});
  if (document.fullscreenElement) lie();
  else
    document.documentElement
      .requestFullscreen({ navigationUI: "hide" })
      .then(lie)
      .catch(() => {});
}
if (touch)
  addEventListener(
    "pointerup",
    (e) => {
      if (G.mode === "race" && !document.fullscreenElement && !e.target.closest?.("button")) wide();
    },
    true,
  ); // a friend started the race, or the phone left the full screen
export function go() {
  if (G.mode === "menu" && G.at === "home") return ui.openStory();
  if (G.mode === "menu" && G.at === "choose") return ui.drive(G.pending);
  if (!store.get("taught", 0) && !G.auto && !G.tv && !ROOM.friends()) return sheet("welcome", true); // the first race with the new driving
  wide();
  if (!ROOM.friends()) return start(false);
  if (ROOM.lead()) {
    if (!ROOM.race) ROOM.start();
  } else if (!G.ready) {
    G.ready = true;
    ROOM.pick();
    roomUi();
  }
}
export function roomUi() {
  const { code, status: s } = ROOM,
    n = ROOM.others(),
    lead = ROOM.lead() || !n,
    run = !!ROOM.race,
    text = run ? "מרוץ באמצע…" : lead ? (n ? `למרוץ! (${n + 1})` : "למרוץ") : G.ready ? "מחכים למארח/ת" : "זה הרכב שלי";
  const story = G.at === "choose"; // the race of the story waits for a car
  for (const id of ["go", "again"]) {
    $(id).textContent = story ? "יוצאים!" : id === "again" && !n ? "שוב" : text;
    $(id).disabled = !!n && ((!lead && G.ready) || run) && !(id === "again" && G.solo);
  }
  {
    const id = lead ? G.track : ROOM.leader()?.track || "mat1";
    $("trackBtn").querySelector("b").textContent = hourly(id, lead ? G : ROOM.leader());
    if ($("trackBtn").dataset.id !== id) {
      $("trackBtn").dataset.id = id;
      $("trackBtn").querySelector("small").textContent = longOf(trackOf(id));
      $("trackBtn").style.backgroundImage = pictureOf(id);
      outline($("trackBtn").firstElementChild, trackOf(id));
    }
    $("trackBtn").classList.toggle("off", !lead);
    for (const b of $("trackList").children) b.classList.toggle("sel", b.dataset.id === id);
    if (!lead && G.mode === "menu" && !ROOM.race)
      useTrack(id, ROOM.leader()?.night, ROOM.leader()?.rain).catch(() => {});
  }
  $("castBtn").classList.toggle("on", ROOM.tv > 0);
  $("friends").classList.toggle("on", n > 0);
  $("toStory").style.display = n ? "none" : "";
  $("toRace").lastElementChild.textContent = code && n ? `חדר ${code}, ${n + 1} בחדר` : ROOMS ? "או לבד, נגד המחשב" : "נגד המחשב"; // prettier-ignore
  $("garageBtn").querySelector("b").textContent = CAREER.money.toLocaleString("he-IL");
  const won = Object.values(CAREER.done).reduce((s, o) => s + (o.stars & 1) + ((o.stars >> 1) & 1) + (o.stars >> 2), 0);
  $("toStory").lastElementChild.textContent = won
    ? `${won} מתוך ${LIST.length * 3} ★`
    : `${LIST.length} מרוצים, רכב אחד פנוי`;
  const who = ROOM.phones.map((p) => [p, ROOM.players.get(p)]).filter(([, q]) => q),
    wait = who.filter(([p, q]) => !q.ready && p !== ROOM.phones[0]).length,
    row = ([p, q]) =>
      `<span class="${p === ROOM.me ? "me" : ""}${q.out ? " out" : ""}${q.ready || p === ROOM.phones[0] ? " ok" : ""}"><i style="background:${hex((flagBy(q.flag) || FLAGS[0]).color)}"></i>${callIt(CARS[q.car] || CARS[0], q.nick)}<u></u></span>`;
  $("party").innerHTML =
    code && (n || ROOM.tv) ? `<b>חדר <bdi dir="ltr">${code}</bdi></b>` + (n ? who.map(row).join("") : "") : "";
  $("roomList").innerHTML = who.map(row).join("");
  for (const id of ["party", "roomList"]) $(id).classList.toggle("many", who.length > 4);
  const bots = code && n ? ROOM.bots() : Math.max(1, G.bots),
    most = SEATS - Math.max(1, ROOM.phones.length);
  $("botsN").textContent = bots;
  $("rivalsBtn").lastElementChild.textContent =
    `${LEVELS[G.level].name}, ${bots === 0 ? "בלי בוטים" : bots === 1 ? "בוט אחד" : `${bots} בוטים`}`;
  $("rivalsBtn").classList.toggle("off", !lead);
  $("botsLess").disabled = bots <= (n ? 0 : 1);
  $("botsMore").disabled = bots >= most;
  const state =
    s === "full"
      ? "החדר מלא: כבר יש בו שמונה"
      : s === "wait"
        ? "מתחברים…"
        : s === "on"
          ? n
            ? `${n + 1} בחדר, ${wait ? `${wait} עוד בוחרים רכב` : "כולם בחרו רכב"}`
            : "מחכים לחברים…"
          : "";
  $("roomState").textContent = state;
  $("castState").textContent =
    s === "on" && ROOM.tv
      ? `מחובר לטלוויזיה ${code}`
      : s === "wait"
        ? "מתחברים…"
        : s === "on" && $("castCode").value === code
          ? "אין טלוויזיה עם הקוד הזה"
          : "";
  $("roomIn").style.display = code ? "" : "none";
  $("roomNew").style.display = $("roomType").style.display = $("roomSolo").style.display = code ? "none" : "";
  $("castStop").style.display = code && ROOM.tv ? "" : "none";
  if (code && $("roomCode").textContent !== code) {
    $("roomCode").textContent = code;
    drawQr($("roomQr"), new URL(`./?room=${code}`, location.href).href, 6);
  }
}
const moreBots = (d) => {
  G.bots = clamp((ROOM.friends() ? ROOM.bots() : Math.max(1, G.bots)) + d, 0, SEATS - 1);
  store.set("bots", G.bots);
  ROOM.pick();
  roomUi();
};
$("botsLess").onclick = () => moreBots(-1);
$("botsMore").onclick = () => moreBots(1);
const NICKS = [$("nick"), $("nick2")]; // in the room, and in the preferences
for (const el of NICKS) {
  el.value = G.nick;
  el.oninput = () => {
    G.nick = tidy(el.value);
    for (const o of NICKS) if (o !== el) o.value = G.nick;
    store.set("nick", G.nick);
    ROOM.pick();
    roomUi();
  };
  el.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") el.blur();
  };
}
export const sheet = (id, on) => {
    $(id).classList.toggle("open", on);
    if (on) roomUi();
  },
  field = (id, then) => {
    $(id).oninput = (e) => {
      const v = e.target.value.replace(/\D/g, "").slice(0, 4);
      e.target.value = v;
      if (v.length === 4) {
        then(v);
        e.target.blur();
      }
    };
    $(id).onkeydown = (e) => e.stopPropagation();
  };
$("friends").onclick = () => sheet("room", true);
$("garageBtn").onclick = () => {
  const q = G.pending;
  ui.openGarage(q ? () => choose(q) : null);
};
$("roomX").onclick = () => sheet("room", false);
$("castBtn").onclick = () => {
  sheet("cast", true);
  CAST.ready().then((ok) => ($("castGo").style.display = ok ? "" : "none"));
};
$("castGo").onclick = () => {
  if (!ROOM.code) ROOM.join(randomCode(), true);
  CAST.show().catch((e) => {
    if ((e?.code ?? e) !== "cancel") $("castState").textContent = "השידור לא הצליח. לוחצים שוב";
  });
};
$("castX").onclick = () => sheet("cast", false);
$("roomNew").onclick = () => ROOM.join(randomCode(), true);
$("roomOut").onclick = $("castStop").onclick = () => {
  if (CAST.loading) CAST.hide();
  $("castCode").value = $("roomField").value = "";
  ROOM.leave();
};
$("castAddr").textContent = CAST.address;
field("roomField", (v) => ROOM.join(v));
field("castCode", (v) => ROOM.move(v));
$("roomShare").style.display = navigator.share ? "" : "none";
$("roomShare").onclick = () =>
  navigator
    .share({
      title: "המרוץ להגשמה",
      text: `בואו למרוץ! חדר ${ROOM.code}`,
      url: new URL(`./?room=${ROOM.code}`, location.href).href,
    })
    .catch(() => {});
if (!ROOMS) $("friends").style.display = $("castBtn").style.display = "none";
export const fly = async () => {
  sheet("tracks", false);
  await useTrack(G.track, G.night, G.rain);
  keys.clear();
  setMode("fly");
  FLY.start();
};
$("flyBtn").onclick = fly;
$("flyX").onclick = menu;
$("trackBtn").onclick = () => sheet("tracks", true);
$("rivalsBtn").onclick = () => sheet("rivals", true);
$("rivalsX").onclick = () => sheet("rivals", false);
$("tracksX").onclick = () => sheet("tracks", false);
