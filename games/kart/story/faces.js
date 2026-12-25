// Faces of the people in the story, drawn in code like a printed poster: a head, hair, what they wear, four moods, and a hard light from the left that leaves the other side in the
// shade. Every one is a small SVG, sharp at any size.
const shade = (hex, k) => {
  const n = parseInt(hex.length < 5 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1), 16);
  return `#${[16, 8, 0].map((s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))).toString(16).padStart(2, "0")).join("")}`; // prettier-ignore
};
/** A colour in this light: as it is up to one slanted line over the whole picture, darker behind it. */
let lit = null; // the gradients of the face that is being drawn
const two = (c, k = 0.66) => {
  if (!lit) return c;
  const id = `${lit.id}${c.slice(1)}${Math.round(k * 100)}`;
  lit.all[id] = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="200" y2="0"><stop offset=".555" stop-color="${c}"/><stop offset=".56" stop-color="${shade(c, k)}"/></linearGradient>`; // prettier-ignore
  return `url(#${id})`;
};
const HAIR = {
  none: () => "",
  short: (c) =>
    `<path d="M52 92C46 42 76 26 102 27c30 0 52 18 47 66-5-16-9-26-18-33-22 8-46 6-62-1-9 8-13 20-17 33z" fill="${two(c)}"/>`,
  spiky: (c) =>
    `<path d="M50 90 42 60l16 4-6-26 20 12 4-24 18 17 12-22 12 22 20-15 0 24 20-9-8 25 14-2-12 26c-6-18-14-28-24-34-20 7-40 6-54 0-10 8-18 18-24 32z" fill="${two(c)}"/>`,
  curly: (c) => `<g fill="${two(c)}">${[[56, 78, 17], [58, 54, 19], [76, 38, 19], [100, 31, 20], [124, 38, 19], [143, 54, 19], [146, 78, 17], [88, 50, 16], [113, 50, 16]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>`, // prettier-ignore
  long: (c) =>
    `<path d="M45 150C36 70 58 25 101 25s66 45 56 125c-6 4-14 5-20 3 6-30 4-66-7-88-18 8-42 8-60 0-10 24-12 58-6 88-6 2-14 1-19-3z" fill="${two(c)}"/>`,
  bun: (c) =>
    `<circle cx="100" cy="22" r="19" fill="${two(c)}"/><path d="M50 94C46 44 74 28 101 28s56 18 50 66c-6-18-12-28-20-34-20 6-42 6-60 0-10 8-16 18-21 34z" fill="${two(c)}"/>`,
  ring: (c) =>
    `<path d="M46 104c-4-22 0-34 7-42 0 16 2 26 4 40zM154 104c4-22 0-34-7-42 0 16-2 26-4 40z" fill="${two(c)}"/><path d="M62 44c8-6 16-9 24-10-8 5-13 9-17 15z" fill="${two(c)}" opacity=".5"/>`,
  tails: (c) =>
    `${HAIR.short(c)}<path d="M46 82c-26 0-30 40-16 62 12-6 20-34 24-54zM154 82c26 0 30 40 16 62-12-6-20-34-24-54z" fill="${two(c)}"/><circle cx="50" cy="84" r="6" fill="#e8542c"/><circle cx="150" cy="84" r="6" fill="#e8542c"/>`,
  wave: (c) =>
    `<path d="M48 96C40 40 80 14 124 26c30 6 38 30 28 68-4-14-8-22-14-30-20-2-40-10-52-22-4 18-20 30-34 34z" fill="${two(c)}"/>`,
};
const HATS = {
  tembel: (c) => `<path d="M58 58c2-32 24-44 43-44s40 13 42 44z" fill="${two(c)}"/><path d="M40 66c14-14 104-15 120 0-6 9-26 1-60 1s-54 8-60-1z" fill="${two(shade(c, 0.86))}"/><path d="M74 30c6-7 14-10 24-10" stroke="#fff6" stroke-width="4" fill="none" stroke-linecap="round"/>`, // prettier-ignore
  cap: (c) =>
    `<path d="M52 62c-2-30 22-46 48-46s50 14 49 46c-30-8-66-8-97 0z" fill="${two(c)}"/><path d="M52 60c34-12 82-10 116 6-4 8-20 6-40 2-26-5-52-5-76 1z" fill="${two(shade(c, 0.7))}"/><circle cx="101" cy="17" r="4" fill="${two(shade(c, 0.7))}"/>`,
  beanie: (c) =>
    `<path d="M50 66C46 26 74 12 101 12s54 14 50 54z" fill="${two(c)}"/><rect x="46" y="56" width="110" height="17" rx="8" fill="${two(shade(c, 0.75))}"/>`,
  crown: (c) =>
    `<path d="m58 54-6-38 24 18 25-28 25 28 24-18-6 38z" fill="${two(c)}"/><rect x="57" y="50" width="88" height="11" rx="4" fill="${two(shade(c, 0.8))}"/><circle cx="101" cy="55" r="4" fill="#c4161c"/>`,
  helmet: (c) =>
    `<path d="M46 74C40 28 72 10 101 10s62 18 56 64z" fill="${two(c)}"/><path d="M92 10h18v62H92z" fill="#fff9"/><rect x="44" y="64" width="114" height="11" rx="5" fill="${two(shade(c, 0.7))}"/>`,
};
const MOUTH = {
  smug: `<path d="M80 128c12 12 32 11 43-3" stroke="#5a2a22" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M121 121c4 1 6 4 6 7" stroke="#5a2a22" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  happy: `<path d="M76 122c8 24 42 24 50 0z" fill="#6a2420"/><path d="M80 123h42l-2 7H83z" fill="#fff"/>`,
  angry: `<path d="M80 134c10-10 32-10 42 0" stroke="#5a2a22" stroke-width="6" fill="none" stroke-linecap="round"/>`,
  shock: `<ellipse cx="101" cy="131" rx="11" ry="14" fill="#5a211d"/><ellipse cx="101" cy="138" rx="7" ry="5" fill="#c8605a"/>`,
};
const BROW = { smug: [2, 6], happy: [-3, -3], angry: [9, 9], shock: [-10, -10] };
const LID = { smug: 0.62, happy: 0.7, angry: 0.62, shock: 1.2 }; // how far the eyes are open

/** f = { skin, hair: [shape, colour], hat: [shape, colour], glasses, beard, shirt }; mood = smug, happy, angry, shock. */
export function face(f, mood = "smug", size = 200) {
  const skin = f.skin || "#e2a77d";
  const dark = shade(skin, 0.82);
  const brow = f.brow || (f.hair?.[1] ?? "#4a3426");
  const [l, r] = BROW[mood];
  const open = 10 * LID[mood];
  const id = `f${Math.random().toString(36).slice(2, 8)}`;
  lit = { id, all: {} };
  const eye = (x, d) => `<ellipse cx="${x}" cy="93" rx="11" ry="${open}" fill="#fff"/><circle cx="${x + d}" cy="93" r="${Math.min(5.8, open)}" fill="${f.eyes || "#21170f"}"/><circle cx="${x + d + 2}" cy="${93 - open * 0.3}" r="1.700" fill="#fff"/><path d="M${x - 12} 94C${x - 9} ${91 - open * 1.1} ${x + 9} ${91 - open * 1.1} ${x + 12} 94" stroke="#21170f" stroke-width="3.500" fill="none"/>`; // prettier-ignore
  const beard = {
    full: `<path d="M52 104c2 44 24 66 49 66s47-22 49-66c-8 10-16 12-24 9-16-5-34-5-50 0-8 3-16 1-24-9z" fill="${two(f.beardColor || brow)}"/>`,
    stubble: `<path d="M54 110c4 38 25 54 47 54s43-16 47-54c-10 8-20 9-28 6-12-4-26-4-38 0-8 3-18 2-28-6z" fill="${brow}" opacity=".28"/>`,
    tache: `<path d="M101 111c-10-7-26-6-34 9 12 3 26 1 34-3 8 4 22 6 34 3-8-15-24-16-34-9z" fill="${two(f.beardColor || brow)}"/>`,
    goatee: `<path d="M88 146c4 6 22 6 26 0 1 14-5 25-13 25s-14-11-13-25z" fill="${two(f.beardColor || brow)}"/>`,
  }[f.beard];
  const glasses = {
    round: `<g fill="#cfe6ff33" stroke="#22262b" stroke-width="4"><circle cx="79" cy="93" r="17"/><circle cx="123" cy="93" r="17"/></g><path d="M96 91c3-3 7-3 10 0" stroke="#22262b" stroke-width="4" fill="none"/>`,
    dark: `<path d="M57 82h40c1 20-6 28-19 28S58 102 57 82zM105 82h40c-1 20-8 28-21 28s-18-8-19-28z" fill="#14171b"/><path d="M95 84h12" stroke="#14171b" stroke-width="5"/><path d="m63 87 12 0-8 13zM111 87l12 0-8 13z" fill="#fff3"/>`,
    half: `<path d="M60 96h34c0 14-7 19-17 19s-17-6-17-19zM108 96h34c0 14-7 19-17 19s-17-6-17-19z" fill="#fff3" stroke="#7a2430" stroke-width="3.500"/><path d="M94 97h14" stroke="#7a2430" stroke-width="3"/>`,
  }[f.glasses];
  const back = f.hair && ["long", "tails"].includes(f.hair[0]) ? HAIR[f.hair[0]](f.hair[1]) : "";
  const front = f.hair && !back ? HAIR[f.hair[0]](f.hair[1]) : back ? HAIR.short(f.hair[1]) : "";
  const shirt = f.shirt || "#3a5f9a";
  const hat = f.hat ? HATS[f.hat[0]](f.hat[1]) : "";
  const body = `${back}<path d="M22 200c4-34 34-46 58-48h42c24 2 54 14 58 48z" fill="${two(shirt)}"/><path d="M78 152c4 18 42 18 46 0z" fill="${two(shade(shirt, 0.72))}"/><path d="M82 138h38v18c-8 10-30 10-38 0z" fill="${two(dark, 0.6)}"/><ellipse cx="50" cy="98" rx="9" ry="14" fill="${dark}"/><ellipse cx="152" cy="98" rx="9" ry="14" fill="${shade(skin, 0.6)}"/><path d="M52 84c0-34 22-50 49-50s49 16 49 50c0 42-20 72-49 72s-49-30-49-72z" fill="${two(skin, 0.72)}"/>${f.beard && f.beard !== "tache" ? beard : ""}${f.glasses === "dark" ? "" : eye(79, 1.5) + eye(123, 1.5)}<g stroke="${shade(brow, 0.85)}" stroke-width="7.500"><path d="M64 ${75 - l / 2}L93 ${75 + l}"/><path d="M109 ${75 + r * (mood === "smug" ? -1.2 : 1)}L138 ${75 - r / 2}"/></g><path d="M100 95 93 114l11 2" stroke="${shade(skin, 0.62)}" stroke-width="3.500" fill="none"/>${MOUTH[mood]}${f.beard === "tache" ? beard : ""}${glasses || ""}${front}${hat}${f.extra || ""}`; // prettier-ignore
  const defs = Object.values(lit.all).join("");
  lit = null;
  return `<svg viewBox="0 0 200 200" width="${size}" height="${size}" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
}
