// The stickers for the back window (kart garage): drawn as small web pages, so that they get real lettering, and put on one sheet. node draw.mjs, in this folder.
// The letters: SecularOne, SuezOne, Karantina, AmaticSC, VarelaRound, Rubik, Heebo, GveretLevin, RubikDirt, BonaNova (all OFL, from github.com/google/fonts/ofl) as f/<name>.ttf; not kept here.
// The emblems belong to their owners: golani.png (Wikimedia, CC BY-SA 3.0), shomer2.png (Wikipedia), nahal.png (Wikipedia, CC BY-SA 3.0), n2.jpg (bateynoar.com), merkazim.svg (merkazim.org).
import { createRequire } from "module"; import fs from "fs"; const { chromium } = createRequire(import.meta.url)("playwright");
const T = (text, font, size, x, y, extra = "") => `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" text-anchor="middle" direction="rtl" ${extra}>${text}</text>`;
const img = (f, x, y, w, h) => `<image href="${f}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const strip = (w, h, bg, body, r = 14, edge = "#fff") => [w, h, `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="${r}" fill="${bg}" stroke="${edge}" stroke-width="6"/>${body}`];
// one small person of the "family" sticker: h = how tall, kind
const P = (x, h, dress, hair) => { const y = 208 - h; const r = h * 0.17; return `<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><circle cx="${x}" cy="${y + r}" r="${r}"/>${hair ? `<path d="M${x - r} ${y + r}q-${r * 0.7} ${r * 0.8} -${r * 0.4} ${r * 1.5}M${x + r} ${y + r}q${r * 0.7} ${r * 0.8} ${r * 0.4} ${r * 1.5}"/>` : ""}<circle cx="${x - r * 0.35}" cy="${y + r * 0.85}" r="1"/><circle cx="${x + r * 0.35}" cy="${y + r * 0.85}" r="1"/><path d="M${x - r * 0.4} ${y + r * 1.3}q${r * 0.4} ${r * 0.4} ${r * 0.8} 0"/><path d="M${x} ${y + 2 * r}V${y + h * 0.66}M${x - h * 0.2} ${y + h * 0.56}L${x} ${y + h * 0.42}L${x + h * 0.2} ${y + h * 0.56}"/>${dress ? `<path d="M${x} ${y + h * 0.45}L${x - h * 0.17} ${y + h * 0.78}H${x + h * 0.17}zM${x - h * 0.07} ${y + h * 0.78}V${y + h}M${x + h * 0.07} ${y + h * 0.78}V${y + h}"/>` : `<path d="M${x - h * 0.12} ${y + h}L${x} ${y + h * 0.66}L${x + h * 0.12} ${y + h}"/>`}</g>`; };
const goat = (x) => `<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M${x} 150h64l16-26 26 4-4 16-16 4-8 24v36M${x + 62} 208v-34M${x + 16} 208v-34M${x} 208v-50q-8-8-14-20M${x + 84} 124q-6-22-22-26M${x + 92} 124q0-18-8-28M${x + 98} 146v14"/></g>`;
export const S = {
  toda: strip(560, 190, "#ffffff", T("אבא תודה", "Suez", 128, 280, 132, 'fill="#1647a0"'), 14, "#1647a0"),
  pagum: strip(560, 190, "#111", T("אבא פגום", "Dirt", 122, 280, 132, 'fill="#fff"'), 8),
  achalti: strip(600, 200, "#4d5b32", T("למה אכלתי, אמא?", "Secular", 70, 300, 102, 'fill="#fff6dc"') + `<g stroke="#fff6dc" stroke-width="7" stroke-linecap="round" fill="none"><path d="M196 152h208"/><path d="M262 152a38 26 0 0 0 76 0"/><path d="M170 130v44M158 130v14q0 8 12 8t12-8v-14M430 174v-44q16 10 0 26"/></g>`, 12, "#fff6dc"),
  golani: [400, 400, `<rect width="400" height="400" rx="24" fill="#fff"/><rect x="12" y="12" width="376" height="376" rx="15" fill="#ec910e"/><g clip-path="inset(12px round 15px)">${img("golani.png", 72, 20, 256, 355.5)}</g>`],
  nahal: [440, 532, img("nahal.png", 0, 0, 440, 532)],
  shomer: [420, 420, `<circle cx="210" cy="210" r="209" fill="#fff"/>${img("shomer2.png", 38, 24, 344, 365)}`],
  nachshon: [560, 330, `<rect width="560" height="330" rx="20" fill="#fff"/><g clip-path="inset(8px round 14px)">${img("n2.jpg", -10, -11, 580, 364)}</g>`],
  merkazim: [340, 450, `<rect width="340" height="450" rx="20" fill="#fff"/>${img("merkazim.svg", 25, 20, 290, 410)}`],
  nanach: strip(760, 170, "#fff", T("נ נח נחמ נחמן מאומן", "Bona", 82, 380, 112, 'fill="#1b2f8f"'), 10, "#1b2f8f"),
  noshem: strip(660, 170, "#0d6b5c", T("ברוך השם אני נושם", "Secular", 76, 330, 112, 'fill="#fff"'), 40),
  yeush: strip(660, 180, "#ffd21f", T("אין שום ייאוש בעולם", "Suez", 72, 330, 114, 'fill="#1a1a1a"'), 40, "#1a1a1a"),
  krav: strip(620, 170, "#3d4a2a", T("קרבי זה הכי אחי", "Karantina", 122, 310, 122, 'fill="#fff"'), 8),
  hayot: [460, 440, `<circle cx="230" cy="220" r="214" fill="#2f8f3e" stroke="#fff" stroke-width="10"/><g fill="#fff"><ellipse cx="230" cy="172" rx="50" ry="42"/><ellipse cx="160" cy="124" rx="22" ry="30" transform="rotate(-24 160 124)"/><ellipse cx="206" cy="92" rx="22" ry="31"/><ellipse cx="254" cy="92" rx="22" ry="31"/><ellipse cx="300" cy="124" rx="22" ry="30" transform="rotate(24 300 124)"/></g>${T("תנו לחיות", "Rubik", 64, 230, 288, 'fill="#fff" font-weight="800"')}${T("לחיות", "Rubik", 64, 230, 352, 'fill="#fff" font-weight="800"')}`],
  hadash: [380, 380, `<rect x="6" y="6" width="368" height="368" rx="18" fill="#ffd400" stroke="#111" stroke-width="12"/>${T("נהג", "Rubik", 148, 190, 176, 'fill="#111" font-weight="900"')}${T("חדש", "Rubik", 148, 190, 316, 'fill="#111" font-weight="900"')}`],
  tinok: [420, 420, `<rect x="70" y="70" width="280" height="280" rx="22" transform="rotate(45 210 210)" fill="#ffd400" stroke="#111" stroke-width="10"/><g fill="none" stroke="#111" stroke-width="8" stroke-linecap="round"><circle cx="210" cy="128" r="36"/><path d="M196 138q14 12 28 0M210 92q14-14 6-24"/></g><circle cx="198" cy="122" r="5"/><circle cx="222" cy="122" r="5"/>${T("תינוק ברכב", "Rubik", 56, 210, 230, 'fill="#111" font-weight="900"')}${T("והוא נוהג", "Rubik", 42, 210, 284, 'fill="#111" font-weight="800"')}`],
  merchak: strip(620, 180, "#d21f26", T("שמור מרחק", "Rubik", 86, 310, 92, 'fill="#fff" font-weight="900"') + T("יש פה עז על הגג", "Rubik", 44, 310, 148, 'fill="#ffe9a8" font-weight="700"'), 12),
  eich: strip(680, 210, "#fff", T("איך הנהיגה שלי?", "Rubik", 78, 340, 92, 'fill="#c8161d" font-weight="900"') + T("ספרו לסדרן. כולם עושים את זה גם ככה", "Rubik", 33, 340, 156, 'fill="#222" font-weight="700"'), 12, "#c8161d"),
  kulam: strip(660, 200, "#1f4fbf", T("הרכב הזה לא שלי", "Secular", 74, 330, 90, 'fill="#fff"') + T("הוא של כולנו", "Secular", 66, 330, 158, 'fill="#ffd21f"'), 14),
  delek: strip(560, 200, "#f47a12", T("להחזיר עם דלק", "Karantina", 118, 280, 108, 'fill="#fff"') + T("(תודה, הסידור)", "Varela", 40, 280, 164, 'fill="#fff"'), 14),
  yam: [560, 260, `<rect x="4" y="4" width="552" height="252" rx="24" fill="#29b0dd" stroke="#fff" stroke-width="7"/><circle cx="440" cy="84" r="42" fill="#ffd21f"/><path d="M8 200q46-34 92 0t92 0t92 0t92 0t92 0t88 0v34q0 18-18 18H28q-20 0-20-18z" fill="#fff"/>${T("נוסעים לים", "Gveret", 122, 236, 146, 'fill="#fff"')}`],
  beseder: strip(520, 190, "#fff", T("יהיה בסדר", "Amatic", 158, 260, 142, 'fill="#e0457b"'), 60, "#e0457b"),
  katan: strip(540, 180, "#6a2bb0", T("קטן עלינו", "Suez", 112, 270, 126, 'fill="#fff"'), 60),
  tractor: strip(700, 190, "#1c7a35", T("הרכב השני שלי הוא טרקטור", "Secular", 52, 350, 86, 'fill="#fff"') + `<g fill="#ffd21f"><circle cx="300" cy="138" r="26"/><circle cx="392" cy="146" r="17"/><path d="M286 102h44v26h66v18h-90z"/></g><circle cx="300" cy="138" r="10" fill="#1c7a35"/><circle cx="392" cy="146" r="6" fill="#1c7a35"/>`, 12),
  family: [720, 224, `${P(70, 190, false, false)}${P(180, 178, true, true)}${P(280, 130, false, false)}${P(364, 108, true, true)}${P(436, 72, false, false)}${goat(540)}`],
  hipus: strip(600, 180, "#fff", T("מחפשים טרמפ לכרכור", "Heebo", 50, 300, 78, 'fill="#111" font-weight="900"') + T("גם אנחנו", "Gveret", 62, 300, 146, 'fill="#e8542c"'), 12, "#111"),
};
const FONTS = { Secular: "SecularOne", Suez: "SuezOne", Karantina: "Karantina", Amatic: "AmaticSC", Varela: "VarelaRound", Rubik: "Rubik", Heebo: "Heebo", Gveret: "GveretLevin", Dirt: "RubikDirt", Bona: "BonaNova" };
const css = Object.entries(FONTS).map(([n, f]) => `@font-face{font-family:${n};src:url(f/${f}.ttf);font-weight:100 900}`).join("");
const svg = ([w, h, body], k = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * k}" height="${h * k}">${body}</svg>`;
fs.mkdirSync("out", { recursive: true });
fs.writeFileSync("s.html", `<meta charset="utf8"><style>${css}body{margin:0;background:transparent}</style>${Object.entries(S).map(([id, s]) => `<div id="${id}" style="width:${s[0]}px;height:${s[1]}px;overflow:hidden">${svg(s)}</div>`).join("")}`);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 800, height: 800 } }); await p.goto("file://" + process.cwd() + "/s.html"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
for (const id of Object.keys(S)) await (await p.$("#" + id)).screenshot({ path: `out/${id}.png`, omitBackground: true });
await p.close();
// all of them on one sheet, row by row, each at a size that suits how much there is to read; and where each lies on it
const WIDE = 1536, GAP = 6;
const small = Object.entries(S).map(([id, [w, h]]) => { const k = Math.min(470 / w, 330 / h) * (w / h > 2.5 ? 1 : 0.86); return { id, w: Math.round(w * k), h: Math.round(h * k) }; }).sort((a, b) => b.h - a.h);
let [x, y, row] = [0, 0, 0]; for (const o of small) { if (x + o.w > WIDE) { x = 0; y += row + GAP; row = 0; } Object.assign(o, { x, y }); x += o.w + GAP; row = Math.max(row, o.h); }
const high = y + row; const q = await b.newPage({ viewport: { width: 100, height: 100 } });
const url = await q.evaluate(async ([L, w, h]) => { const c = document.createElement("canvas"); [c.width, c.height] = [w, h]; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; for (const o of L) { const i = new Image(); i.src = o.src; await i.decode(); g.drawImage(i, o.x, o.y, o.w, o.h); } return c.toDataURL("image/webp", 0.86); }, [small.map((o) => ({ ...o, src: "data:image/png;base64," + fs.readFileSync(`out/${o.id}.png`).toString("base64") })), WIDE, high]);
fs.writeFileSync("../../kart/img/stickers.webp", Buffer.from(url.split(",")[1], "base64"));
fs.writeFileSync("../../kart/engine/stickersheet.js", `// Made by games/tools/stickers/draw.mjs: where every sticker lies in img/stickers.webp: [x, y, width, height], and the size of the sheet.\nexport const SIZE = [${WIDE}, ${high}];\nexport const SHEET = ${JSON.stringify(Object.fromEntries(Object.keys(S).map((id) => { const o = small.find((r) => r.id === id); return [id, [o.x, o.y, o.w, o.h]]; })))};\n`);
await b.close(); console.log("ok", WIDE, high);
