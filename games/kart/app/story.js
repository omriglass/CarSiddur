// The story mode: a map of six chapters, people who come and say that you cannot beat them, the race against them with a strip that counts towards the stars, and what it was worth.
// The rules are in story/rules.js, the words in story/data.js, the faces in story/faces.js; money and progress in career.js.
import { CARS, DT } from "../race/sim.js";
import { LOOKS, PRISM, clean } from "../race/mods.js";
import { drawCarModel, glowOf } from "../engine/carkit.js";
import {
  CHAPTERS,
  LIST,
  PEOPLE,
  chaptersDone,
  count,
  goalsOf,
  judge,
  open,
  setup,
  standing,
  tally,
} from "../story/rules.js";
import { EPILOGUE, WEEK } from "../story/data.js";
import { face } from "../story/faces.js";
import * as A from "../sound/audio.js";
import { pic, $, S, clamp, fmt, lerp, stage, store, ui } from "./page.js";
import { G, LISTED, R, WORLDS, env, flagBy, models, useTrack } from "./game.js";
import { CAREER, LEVEL_PAY, PRIZE, earn, gift, hangKey, has, modsOf, prize, save } from "./career.js";
import { SHOP, openGarage, pull } from "./garage.js";
import { LESSONS } from "../story/school.js";
import { setMode, start } from "./rounds.js";
import { say } from "./messages.js";

const [map, talk, card] = [$("story"), $("talk"), $("prize")];
const shekel = (n) => n.toLocaleString("he-IL");
const starsOf = (id) => CAREER.done[id]?.stars || 0;
const STAR = '<svg viewBox="0 0 24 24"><path d="m12 1.800 3.100 6.700 7.300.900-5.400 5 1.400 7.200L12 18l-6.400 3.600 1.400-7.200-5.400-5 7.300-.900z"/></svg>'; // prettier-ignore
const stars = (bits) => `<span class="stars">${[1, 2, 4].map((b) => `<i class="${bits & b ? "on" : ""}">${STAR}</i>`).join("")}</span>`; // prettier-ignore
const MOON = '<svg class="moon" viewBox="0 0 24 24" aria-label="בלילה"><path d="M20 14.500A9 9 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/></svg>'; // prettier-ignore

const RAIN = '<svg class="moon rainy" viewBox="0 0 24 24" aria-label="בגשם"><path d="M12 2.500c4 5.500 6.500 8.700 6.500 12.200a6.500 6.500 0 0 1-13 0C5.500 11.200 8 8 12 2.500z"/></svg>'; // prettier-ignore

// ---------- the map ----------
map.innerHTML = `<div class="gTop"><button class="alt back" data-act="back" aria-label="חזרה">${pic("back")}</button><h2>הדרך להגשמה</h2><div class="row"><button class="alt withi" data-act="licence">${pic("card")}רישיון</button><button class="alt withi" data-act="shop">${pic("tool")}מוסך</button><div class="money"><i>₪</i><b></b></div></div></div><div class="way"></div>`;
const way = map.querySelector(".way");
pull(way);
const V = { car: null, x: 0, a: 0.6, t: 0 }; // who stands on the table behind the words
const onTable = (who) => {
  const p = who && PEOPLE[who];
  const next = p
    ? { id: p.car, mods: clean(p.mods), flag: flagBy(p.flag), side: 1 }
    : { id: CARS[G.car].id, mods: modsOf(G.car), flag: G.flag, side: 0 };
  if (V.car?.id !== next.id || V.car?.flag !== next.flag) V.a = 0.9;
  V.car = next;
};
/** Only the player's own car, a little aside for what stands beside it. */
ui.table = (side) => {
  TALK.lines = [];
  onTable(null);
  V.car.side = side;
};
/** The road of the challenge that waits, and of the one after it: built before anybody asks. */
export const waiting = () => LIST.slice(Math.max(0, open(CAREER.done) - 1)).slice(0, 2).map((q) => [q.track, !!q.night, !!q.rain]); // prettier-ignore
let asked = false;
export function openStory() {
  G.tale = null;
  // everything is won, but nobody has said yet what becomes of the key
  if (!CAREER.prize && !asked && LIST.every((q) => starsOf(q.id) & 1)) {
    asked = true;
    return ending();
  }
  WORLDS.soon(waiting());
  talk.classList.remove("open");
  card.classList.remove("open");
  onTable(null);
  setMode("story");
  map.querySelector(".money b").textContent = shekel(CAREER.money);
  map.querySelector("[data-act=licence]").style.display = Object.keys(ui.schooled()).length ? "" : "none";
  const till = open(CAREER.done);
  let k = 0;
  way.innerHTML = CHAPTERS.map((c, n) => {
    const items = c.items.map((q) => {
      const at = k++;
      const locked = at >= till && !(starsOf(q.id) & 1);
      const p = PEOPLE[q.who[0]];
      const more = q.who.length > 1 ? `<u>${face(PEOPLE[q.who[1]].face, "smug", 58)}</u>` : "";
      const name = against(q);
      return `<button data-id="${q.id}" class="${locked ? "locked" : at === till - 1 ? "now" : ""}" ${locked ? "disabled" : ""}><span class="pic" style="--c:${p.face.shirt}">${face(p.face, starsOf(q.id) & 1 ? "happy" : "smug", 104)}${more}</span><b>${locked ? "???" : name}</b><small>${locked ? "" : (q.night ? MOON : "") + (q.rain ? RAIN : "") + ui.shortName(q.track)}</small>${stars(starsOf(q.id))}</button>`;
    });
    const l = LESSONS.find((o) => o.chapter === n);
    const shut = n > chaptersDone(CAREER.done);
    const got = ui.schooled()[l.id] || 0;
    items.unshift(
      `<button data-lesson="${l.id}" class="lesson ${shut ? "locked" : ""}" ${shut ? "disabled" : ""}><span class="pic" style="--c:${PEOPLE.zvika.face.shirt}">${pic(l.icon)}</span><b>${l.name}</b><small>${got ? "" : "שיעור · לא חובה"}</small>${stars((1 << got) - 1)}</button>`,
    );
    return `<section class="${n > chaptersDone(CAREER.done) ? "far" : ""}"><h3><i>${n + 1}</i>${c.title}<small>${c.sub}</small></h3><div>${items.join("")}</div></section>`;
  }).join("");
  const now = way.querySelector(".now") || way.querySelector("button:last-child");
  if (now) requestAnimationFrame(() => now.scrollIntoView({ block: "nearest", inline: "center" }));
}
map.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  A.unlock();
  if (b.dataset.act === "back") ui.menu("home");
  else if (b.dataset.act === "shop") openGarage(openStory);
  else if (b.dataset.act === "licence") ui.licence();
  else if (b.dataset.lesson) ui.school(b.dataset.lesson);
  else if (b.dataset.id) challenge(b.dataset.id);
});

// ---------- somebody speaks ----------
const TALK = { lines: [], i: 0, typed: 0, then: null, clock: 0 };
/** Lines of [who, text, mood], one after the other; then = what comes after the last. */
function speak(lines, then) {
  Object.assign(TALK, { lines, i: -1, then });
  talk.classList.add("open");
  next();
}
/** Whom a challenge is against, in words. */
const against = (q) => (q.who.length > 2 ? "כולם" : q.who.map((w) => PEOPLE[w].name).join(" ו"));
const VOICE = Object.fromEntries(Object.keys(PEOPLE).map((id, i) => [id, 150 + ((i * 67) % 190)]));
function next() {
  const old = TALK.lines[TALK.i];
  if (old && TALK.typed < old[1].length) {
    TALK.typed = old[1].length; // first the rest of what is being said
    return void (talk.querySelector(".says p").textContent = old[1]);
  }
  const line = TALK.lines[++TALK.i];
  if (!line) {
    clearInterval(TALK.clock);
    TALK.lines = []; // all is said: a touch or Enter on what comes next is for that
    return TALK.then?.();
  }
  const [who, text, mood = "smug"] = line;
  const p = PEOPLE[who];
  onTable(who);
  const same = old?.[0] === who;
  talk.innerHTML = `<div class="who ${same ? "" : "in"}">${face(p.face, mood, 230)}</div><div class="says"><h3>${p.name}<small>${p.job}</small></h3><p></p><span>${TALK.i + 1 < TALK.lines.length ? "‹" : "✓"}</span></div><button class="alt skip" data-act="skip">דילוג</button>`;
  TALK.typed = 0;
  const box = talk.querySelector(".says p");
  clearInterval(TALK.clock);
  TALK.clock = setInterval(() => {
    if (TALK.typed >= text.length) return clearInterval(TALK.clock);
    TALK.typed++;
    box.textContent = text.slice(0, TALK.typed);
    if (TALK.typed % 3 === 1 && /\S/.test(text[TALK.typed - 1]))
      A.sfx.voice?.(VOICE[who] * (0.92 + Math.random() * 0.2));
  }, 26);
}

// ---------- a challenge, and what it is about ----------
export function challenge(id) {
  const q = LIST.find((o) => o.id === id);
  useTrack(q.track, q.night, q.rain).catch(() => {}); // while they talk
  if (CAREER.seen[id]) return contract(q);
  speak(q.intro, () => {
    CAREER.seen[id] = 1;
    save();
    contract(q);
  });
}
const giftName = ([k, id]) => `${LOOKS[k].he}: ${LOOKS[k].list.find((o) => o.id === id).he}`;
function contract(q) {
  onTable(q.who[0]);
  const bits = starsOf(q.id);
  const t = LISTED.find((o) => o.id === q.track);
  const long = `${t.laps > 1 ? `${t.laps} הקפות, ` : ""}${((t.length * t.laps) / 1000).toFixed(1)} ק״מ`;
  const names = against(q);
  talk.classList.add("open");
  talk.innerHTML = `<div class="who still">${face(PEOPLE[q.who[0]].face, "smug", 200)}</div><div class="deal"><h3>${names} <em>נגד</em> ${G.nick ? G.nick : "אתם"}</h3><small>${q.night ? MOON : ""}${q.rain ? RAIN : ""}${t.name} · ${long}</small><ul>${goalsOf(
    q,
  )
    .map((g, i) => `<li class="${bits & (1 << i) ? "on" : ""}"><i>${STAR}</i>${g}</li>`)
    .join(
      "",
    )}</ul><div class="pays"><span class="money"><i>₪</i><b>${bits & 1 ? "" : "עד "}${shekel(bits & 1 ? replay(q, 1) : q.pay * 1.7)}</b></span>${q.gift && !(bits & 1) ? `<span class="gift">מתנה · ${giftName(q.gift)}</span>` : ""}</div><div class="row"><button class="alt back" data-act="map" aria-label="חזרה">${pic("back")}</button><button class="alt withi" data-act="shop">${pic("tool")}מוסך</button><button class="go" data-act="drive">לבחור רכב</button></div></div>`;
  TALK.lines = [];
  TALK.deal = q;
  refit();
}
const replay = (q, place) => {
  const t = LISTED.find((o) => o.id === q.track);
  return prize(place, q.bots + 1, t.length * t.laps, LEVEL_PAY[q.level]);
};
talk.addEventListener("click", (e) => {
  A.unlock();
  const act = e.target.closest("button")?.dataset.act;
  const q = TALK.deal;
  const key = e.target.closest("button")?.dataset.key;
  if (key) return ending.answer(key);
  if (act === "take") {
    talk.classList.remove("open");
    return ui.menu("lobby");
  }
  if (act === "skip") {
    clearInterval(TALK.clock);
    TALK.i = TALK.lines.length;
    TALK.lines = [];
    return TALK.then?.();
  }
  if (act === "map") return openStory();
  if (act === "shop") return openGarage(() => (setMode("story"), contract(q)));
  if (act === "drive") {
    talk.classList.remove("open");
    return ui.choose(q);
  }
  if (!act && TALK.lines.length) next();
});

// ---------- driving ----------
const strip = document.createElement("div");
const bubble = document.createElement("div");
strip.id = "goal";
strip.className = "hud";
bubble.id = "taunt";
bubble.className = "hud";
stage.append(strip, bubble);
/** Off we go. G.tale = the challenge that is driven now. */
export function drive(q) {
  if (!store.get("taught", 0) && !G.auto) {
    G.then = () => drive(q); // first how to drive; menu.js goes on from there
    return void $("welcome").classList.add("open");
  }
  ui.wide();
  talk.classList.remove("open");
  card.classList.remove("open");
  const seed = Date.now() % 1e9;
  const tries = CAREER.done[q.id]?.tries || 0;
  const g = setup(q, { car: G.car, mods: modsOf(G.car), flag: G.flag.id, nick: G.nick }, seed, tries);
  G.tale = { q, g, n: tally(), lead: {}, said: -6, shown: "" };
  strip.innerHTML = "";
  bubble.className = "hud";
  start(false, g, g.slot);
}
const pickOne = (L) => L[Math.floor(Math.random() * L.length)];
function taunt(id, text, mood) {
  const T0 = G.tale;
  T0.said = G.me.t;
  bubble.innerHTML = `${face(PEOPLE[id].face, mood, 62)}<p></p>`;
  bubble.lastElementChild.textContent = text;
  bubble.className = "hud on";
  A.sfx.voice?.(VOICE[id]);
  setTimeout(() => A.sfx.voice?.(VOICE[id] * 1.15), 90);
  clearTimeout(taunt.t);
  taunt.t = setTimeout(() => (bubble.className = "hud"), 2900);
}
/** After every step of the race: count, and let the rival have a word when one of us goes past the other. */
export function taleStep(events) {
  const o = G.tale;
  const { q, g, n } = o;
  const me = G.me;
  count(n, me, g.slot, events, DT);
  for (const i of Object.keys(g.rivals)) {
    const c = G.race.cars[i];
    const gap = c.prog - me.prog;
    const was = o.lead[i];
    if (Math.abs(gap) > 5) o.lead[i] = gap > 0;
    if (was === undefined || was === o.lead[i] || me.done || c.done || me.t < 5 || me.t - o.said < 9) continue;
    const who = g.who[i];
    const lines = PEOPLE[who].says?.[gap > 0 ? "ahead" : "behind"] || (q.who[0] === who ? (gap > 0 ? q.ahead : q.behind) : null) || pickOne([q.ahead, q.behind]); // prettier-ignore
    taunt(who, pickOne(lines), gap > 0 ? "happy" : pickOne(["angry", "shock"]));
  }
  if (G.n % 12) return;
  const parts = [q.goal, q.second, q.extra].map((k) => k && standing(k, n, me.t)).filter(Boolean);
  if (q.goal.kind !== "win" && q.goal.kind !== "time" && q.goal.kind !== "top") {
    const lead = Object.values(o.lead).filter(Boolean).length;
    parts.unshift(q.who.length > 1 ? [`לפניכם ${lead} מתוך ${q.who.length}`, !lead] : [`${lead ? "לפניכם" : "מאחוריכם"}: ${PEOPLE[q.who[0]].name}`, !lead]); // prettier-ignore
  }
  const html = parts.map(([t, good]) => `<span class="${good ? "good" : "bad"}">${t}</span>`).join("");
  if (html !== o.shown) strip.innerHTML = o.shown = html;
}

// ---------- afterwards ----------
/** order = the cars as they came in. Called when the podium begins. */
export function taleEnd(order) {
  const { q, g, n } = G.tale;
  const me = G.me;
  const at = (c) => order.indexOf(c);
  const f = {
    ...n,
    place: at(me) + 1,
    time: me.doneAt ?? 1e9,
    beaten: Object.keys(g.rivals).every((i) => at(G.race.cars[i]) > at(me)),
  };
  const got = judge(q, f);
  const old = CAREER.done[q.id] || { stars: 0, tries: 0 };
  const fresh = got.map((v, i) => v && !(old.stars & (1 << i)));
  const before = chaptersDone(CAREER.done);
  let money = replay(q, f.place);
  if (!got[0]) money = Math.round(money / 20) * 10;
  if (fresh[0]) money = q.pay;
  money += Math.round((fresh[1] + fresh[2]) * q.pay * 0.035) * 10;
  CAREER.done[q.id] = {
    stars: old.stars | got.reduce((s, v, i) => s | (v << i), 0),
    tries: got[0] ? 0 : (old.tries || 0) + 1,
    best: Math.min(old.best || 1e9, f.time),
  };
  const present = fresh[0] && q.gift && !has(CARS[G.car].id, ...q.gift) ? q.gift : null;
  if (fresh[0] && q.gift) gift(...q.gift);
  CAREER.chapter = chaptersDone(CAREER.done);
  earn(money);
  const risen = CAREER.chapter > before ? CAREER.chapter : 0;
  G.tale.after = { got, money, present, risen, f, first: fresh[0] };
  setTimeout(() => G.mode === "podium" && G.tale?.after && result(), 3600);
}
/** A few of a long list, spread over it. */
const pickSome = (L, n) =>
  Array.from({ length: Math.min(n, L.length) }, (_, i) => L[Math.floor(((i + 0.5) * L.length) / n)]);
/** So many hundredths of the picture as it was drawn (844 wide), on this screen. */
const rem = (n) => (n / 16) * parseFloat(document.documentElement.style.fontSize || 16);
/** A card must fit on the smallest phone: first it gets wider, and what is still too high is drawn smaller. */
function fit(el, wide) {
  el.style.width = el.style.scale = "";
  const room = S.h - 24;
  if (el.offsetHeight > room) el.style.width = `${Math.min(rem(wide), S.w * 0.62)}px`;
  if (el.offsetHeight > room) el.style.scale = (room / el.offsetHeight).toFixed(3);
}
addEventListener("resize", () => refit());
const refit = () => {
  if (G.mode === "podium" && !G.tale) fit($("end").firstElementChild, 296);
  if (card.classList.contains("open")) fit(card.firstElementChild, 460);
  const deal = talk.classList.contains("open") && talk.querySelector(".deal, .week");
  if (deal) fit(deal, 520);
};
function result() {
  const { q, after } = G.tale;
  const { got, money, present, risen, f } = after;
  const p = PEOPLE[q.who[0]];
  const last = risen === CHAPTERS.length;
  const news = risen && !last ? Object.values(LOOKS).flatMap((l) => l.list.filter((o) => o.from === risen).map((o) => o.he)) : []; // prettier-ignore
  card.innerHTML = `<div><div class="say">${face(p.face, got[0] ? (q.id === "sadran" ? "happy" : "shock") : "happy", 92)}<p>${got[0] ? q.win : q.lose}</p></div><h2>${got[0] ? "ניצחון!" : "הפעם לא"}</h2><small>מקום ${f.place} · <bdi dir="ltr">${f.time < 1e9 ? fmt(f.time) : "–"}</bdi></small><ul>${goalsOf(q).map((t, i) => `<li class="${got[i] ? "on" : ""}" style="--d:${0.3 + i * 0.35}s"><i>${STAR}</i>${t}</li>`).join("")}</ul><div class="pays"><span class="money"><i>₪</i><b>+${shekel(money)}</b></span>${present ? `<span class="gift">מתנה · ${giftName(present)}</span>` : ""}</div>${news.length ? `<p class="news"><b>פרק ${risen + 1} נפתח.</b> ${news.length} דברים חדשים במוסך: ${pickSome(news, 3).join(", ")}${news.length > 3 ? " ועוד" : ""}</p>` : ""}<div class="row"><button class="alt" data-act="again">שוב</button><button class="alt" data-act="other">רכב אחר</button><button class="alt" data-act="shop">מוסך</button><button class="go" data-act="on">${last ? "למפתח!" : "המשך"}</button></div></div>`; // prettier-ignore
  card.classList.add("open");
  refit();
  got.forEach((v, i) => v && setTimeout(() => card.classList.contains("open") && A.sfx.star(), 300 + i * 350));
  // the money is counted into the hand
  const box = card.querySelector(".money b");
  box.style.minWidth = `${box.offsetWidth}px`; // the card was measured with the whole sum
  const t0 = performance.now();
  const tick = () => {
    const u = clamp((performance.now() - t0 - 500) / 900, 0, 1);
    box.textContent = `+${shekel(Math.round(money * u))}`;
    if (u < 1 && card.classList.contains("open")) requestAnimationFrame(tick);
  };
  tick();
}
card.addEventListener("click", (e) => {
  const act = e.target.closest("button")?.dataset.act;
  if (!act) return;
  const { q, after } = G.tale;
  card.classList.remove("open");
  if (act === "again") return drive(q);
  if (act === "other") {
    G.tale = null;
    return ui.choose(q);
  }
  if (act === "shop") return openGarage(openStory);
  if (after.risen === CHAPTERS.length) return ending();
  openStory();
});
/** The key, and what one does with it. Keeping it leads nowhere, and back to the question. */
function ending() {
  G.tale = null;
  setMode("story");
  const ask = (again) => {
    TALK.lines = [];
    onTable("sadran");
    talk.classList.add("open");
    talk.innerHTML = `<div class="who still">${face(PEOPLE.sadran.face, "smug", 200)}</div><div class="deal"><h3>מה עושים עם המפתח?</h3><div class="choice"><button class="${again ? "alt" : "go"}" data-key="keep">לשמור אותו לעצמי</button><button class="go" data-key="share">לתלות אותו על לוח הסידור</button></div></div>`;
    refit();
  };
  speak(EPILOGUE.key, () => ask(false));
  ending.answer = (key) => (key === "keep" ? speak(EPILOGUE.keep, () => ask(true)) : speak(EPILOGUE.share, board));
}
/** The car hangs on the board like every other, and everybody has a day in it. */
function board() {
  TALK.lines = [];
  gift("p", PRISM);
  hangKey();
  ui.take(PRIZE); // it is the next one anybody drives
  V.car = { id: CARS[PRIZE].id, mods: modsOf(PRIZE), flag: flagBy("shomer"), side: -0.9 };
  const me = G.nick || "אתם";
  const rows = WEEK.map(
    ([day, who, what]) =>
      `<li class="${who === "me" ? "me" : ""}"><b>${day}</b><em>${who === "me" ? me : who}</em><span>${what}</span></li>`,
  ).join("");
  const all = Object.values(PEOPLE)
    .map((p) => `<i>${face(p.face, "happy", 54)}</i>`)
    .join("");
  talk.innerHTML = `<div class="theEnd"><div class="week"><h1>ההגשמה</h1><small>רכב מספר ${CARS.length} בסידור</small><ul>${rows}</ul></div><div class="last"><div class="crowd">${all}</div><p>סוסיתא אחת. כל אחד הביא חלק.<br>עכשיו מותר לקחת, וצריך להחזיר.</p><small>היא מחכה ברשימת הרכבים, עם כוח אחר בכל פעם.</small><div class="row"><button class="alt" data-act="map">המפה</button><button class="go" data-act="take">לוקחים סיבוב</button></div></div></div>`;
  refit();
  A.sfx.fanfare?.();
}

// ---------- behind the words: the workshop, with the car of whoever speaks ----------
export function drawStory(dt) {
  V.t += dt;
  V.a += dt * 0.12;
  const { id, mods, flag, side } = V.car;
  const M = models[id];
  V.x += (side - V.x) * Math.min(1, dt * 3);
  R.cold = 0;
  R.hole = null;
  R.tilt = 0;
  R.rush = 0;
  env.land = false;
  const glow = glowOf(mods, V.t);
  SHOP.light(V.t, glow);
  const far = 7.6;
  const a = 0.55 + Math.sin(V.t * 0.12) * 0.12;
  // the car stands left of the one who speaks, and above the words
  const shift = lerp(0, 1.5, V.x);
  const cam = {
    pos: [Math.sin(a) * far, 1.7, Math.cos(a) * far],
    target: [-shift * Math.cos(a), 0.15, shift * Math.sin(a)],
    fov: 0.6,
  };
  cam.pos[0] -= shift * Math.cos(a);
  cam.pos[2] += shift * Math.sin(a);
  R.begin(cam, { ...env, ...SHOP.air });
  const o = { x: 0, y: 0.15, z: 0, yaw: V.a, color: CARS.find((c) => c.id === id).color, t: V.t, wind: 0.15, mods };
  SHOP.draw(V.a, (mirrored) => drawCarModel(R, M, { ...o, flag: mirrored ? null : flag }), glow || undefined);
  R.end();
  R.day = [1, 1, 1];
  R.lampCount = 0;
}
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const go = /^(Enter|Space)$/.test(e.code);
  if (card.classList.contains("open")) return void (go && (e.stopImmediatePropagation(), card.querySelector(".go").click()));
  if (G.mode !== "story") return;
  if (go) {
    e.stopImmediatePropagation();
    if (talk.classList.contains("open")) (TALK.lines.length ? next : () => (talk.querySelector("[data-key=share]") || talk.querySelector(".go"))?.click())();
    else map.querySelector(".now")?.click();
  } else if (e.code === "Escape") {
    e.stopImmediatePropagation();
    if (talk.classList.contains("open")) openStory();
    else ui.menu("home");
  }
}, true); // prettier-ignore
Object.assign(ui, { speak, openStory, drawStory, taleStep, taleEnd, challenge, refit, drive, against, contract: (q) => (setMode("story"), contract(q)) }); // prettier-ignore
