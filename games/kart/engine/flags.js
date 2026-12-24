// Flags for the car window: plain colours and painted ones. color = what stands for the flag on the map.
const GOLD = "#f0c040";
const star = (g, x, y, r, c, w) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineJoin = "miter";
  for (const s of [1, -1]) {
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - (s * Math.PI) / 2;
      g[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath();
    g.stroke();
  }
};
const israel = (g, w, h) => {
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#0b4ea2";
  for (const y of [0.09, 0.755]) g.fillRect(0, y * h, w, 0.155 * h);
  star(g, w / 2, h / 2, 0.175 * h, "#0b4ea2", 0.032 * h);
};
const pride = (g, w, h) =>
  ["#e40303", "#ff8c00", "#ffed00", "#008026", "#24408e", "#732982"].forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, (i * h) / 6, w, h / 6 + 1);
  });
/** Red with the movement's emblem in gold: wreath, star, lily and ribbon. Bold, because it is small on screen. */
const shomer = (g, w, h) => {
  g.fillStyle = "#c8161d";
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h * 0.49);
  g.scale(h / 250, h / 250);
  g.fillStyle = g.strokeStyle = GOLD;
  for (const s of [-1, 1])
    for (let i = 0; i < 9; i++) {
      // wreath, open at the top
      const a = Math.PI / 2 - s * (0.42 + i * 0.295);
      for (const k of [-1, 1]) {
        g.save();
        g.translate(Math.cos(a) * (92 + k * 8), Math.sin(a) * (92 + k * 8));
        g.rotate(a - s * (Math.PI / 2 - k * s * s * 0.42 * s));
        g.beginPath();
        g.ellipse(0, 0, 16, 6.2, 0, 0, 7);
        g.fill();
        g.restore();
      }
    }
  star(g, 0, -4, 70, GOLD, 7);
  g.beginPath();
  g.moveTo(0, -36);
  g.bezierCurveTo(17, -14, 10, 2, 4, 14);
  g.lineTo(-4, 14);
  g.bezierCurveTo(-10, 2, -17, -14, 0, -36);
  g.fill(); // lily
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 6, 14);
    g.bezierCurveTo(s * 8, -14, s * 34, -22, s * 31, 4);
    g.bezierCurveTo(s * 24, -10, s * 16, 0, s * 13, 14);
    g.fill();
    g.beginPath();
    g.moveTo(0, 20);
    g.quadraticCurveTo(s * 10, 24, s * 13, 34);
    g.quadraticCurveTo(s * 5, 28, 0, 36);
    g.fill();
  }
  g.fillRect(-15, 13, 30, 6);
  g.lineWidth = 19;
  g.lineCap = "butt";
  g.beginPath();
  g.moveTo(-82, 116);
  g.quadraticCurveTo(-45, 98, 0, 103);
  g.quadraticCurveTo(45, 98, 82, 116);
  g.stroke();
  g.fillStyle = "#c8161d";
  g.font = '800 17px "Noto Sans Hebrew","Arial Hebrew",Arial,sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  for (const [t, x, r] of [
    ["חזק", 42, 0.12],
    ["ואמץ", -42, -0.12],
  ]) {
    g.save();
    g.translate(x, 104);
    g.rotate(r);
    g.fillText(t, 0, 0);
    g.restore();
  }
  g.restore();
};
/** own: only the computer drivers use it, so that every car keeps its own colour on the map. */
const plain = (id, name, color, own = false) => ({ id, name, color, own });
export const FLAGS = [
  { id: "israel", name: "דגל ישראל", color: 0x3f7fd0, paint: israel },
  { id: "shomer", name: "השומר הצעיר", color: 0xc8161d, paint: shomer, fringe: 0xf0c040 },
  { id: "pride", name: "דגל הגאווה", color: 0xff8c00, paint: pride },
  plain("blue", "כחול", 0x2f6fc4),
  plain("green", "ירוק", 0x57a639),
  plain("yellow", "צהוב", 0xf0b429, true),
  plain("red", "אדום", 0xd8433b),
  plain("purple", "סגול", 0x8a4fc0, true),
  plain("pink", "ורוד", 0xf06a9a, true),
  plain("orange", "כתום", 0xf07f2e, true),
  plain("teal", "טורקיז", 0x1fa39a, true),
  plain("pearl", "פנינה", 0xf3cfd6, true),
  plain("white", "לבן", 0xffffff),
  plain("black", "שחור", 0x23262b),
];
/** What a person can choose from. */
export const CHOICE = FLAGS.filter((f) => !f.own);
export function flagCanvas(f, w = 384, h = 256) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (f.paint) f.paint(g, w, h);
  else {
    g.fillStyle = "#" + f.color.toString(16).padStart(6, "0");
    g.fillRect(0, 0, w, h);
  }
  return c;
}
/** For painted flags, makes the texture the car model reads (tex). */
export const loadFlags = (R) =>
  FLAGS.forEach((f) => {
    if (!f.paint) return;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    c.getContext("2d").drawImage(flagCanvas(f, 768, 512), 0, 0, 512, 256);
    f.tex = R.texture(c, true);
  }); // WebGL wants powers of two
