// The picture that everything of Givat Haviva and Nevo wears (world/giva.js): plaster, corrugated sheet, boards, windows, doors, fences, names.
const W = 2048;
const H = 1024;
/** Name → [x, y, w, h] in pixels. */
export const CELL = {
  plaster: [0, 0, 256, 256],
  sheet: [256, 0, 256, 256],
  tiles: [512, 0, 256, 256],
  flat: [768, 0, 256, 256],
  planks: [1024, 0, 256, 256],
  deck: [1280, 0, 256, 256],
  concrete: [1536, 0, 256, 256],
  stone: [1792, 0, 256, 256],
  slider: [0, 256, 256, 256],
  win: [256, 256, 256, 256],
  half: [512, 256, 256, 256], // a window with one shutter closed
  glass: [768, 256, 256, 256],
  mesh: [1024, 256, 256, 256],
  vine: [1280, 256, 256, 256],
  bamboo: [1536, 256, 256, 256],
  picket: [1792, 256, 256, 256],
  door: [0, 512, 128, 256],
  back: [128, 512, 128, 256],
  hedge: [1024, 512, 256, 256],
  strip: [256, 512, 256, 128],
  solar: [512, 512, 128, 128],
  plain: [640, 512, 128, 128],
  ac: [768, 512, 128, 128],
  shut: [896, 512, 128, 128],
  brick: [256, 640, 256, 128],
  tile: [512, 640, 128, 128],
  cloth: [640, 640, 128, 128],
  track: [768, 640, 128, 128],
  arrow: [896, 640, 128, 128],
  clay: [1280, 512, 384, 256],
  court: [1664, 512, 384, 256],
};
/** Names on walls, each on a strip of its own: [text, colour]. */
export const NAMES = {
  library: ["הספרייה", "#ffffff"],
  tower: ["השומר הצעיר", "#5c3324"],
  movement: ["בית התנועה הקיבוצית", "#33383f"],
  dining: ["חדר אוכל", "#26262a"],
  cafe: ["קפיטריה", "#274d8c"],
  art: ["המרכז המשותף לאמנות", "#262b40"],
  gallery: ["גלריה גבעת חביבה לאמנות", "#262b40"],
  golan: ["אולם גולן", "#403833"],
  moreshet: ["מורשת", "#333a4d"],
  kovner: ["מרכז אבא קובנר", "#333a4d"],
  yaari: ["יד יערי", "#f0ebe0"],
  mechina: ["מכינת חביבה רייק", "#2a4f8f"],
  toy: ["המרוץ הקטן של נבו", "#ffffff"],
};
Object.keys(NAMES).forEach((k, i) => (CELL["name:" + k] = [(i % 4) * 512, 768 + (i >> 2) * 64, 512, 64]));

/** Texture coordinates of a cell, a little inside its border. */
export const uvOf = (k) => {
  const [x, y, w, h] = CELL[k];
  return [(x + 2.5) / W, (y + 2.5) / H, (x + w - 2.5) / W, (y + h - 2.5) / H];
};

export function givaSheet(photos) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  let seed = 5;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const on = (k, f) => {
    const [x, y, w, h] = CELL[k];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    f(w, h);
    g.restore();
  };
  const base = (col, w, h, n = 500, amt = 0.05) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * amt})` : `rgba(255,255,255,${r() * amt})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 8);
    }
  };
  const grit = (w, h, a) => {
    g.save();
    g.globalAlpha = a;
    g.globalCompositeOperation = "soft-light";
    g.drawImage(photos.plaster, 0, 0, w, h);
    g.restore();
  };
  const fall = (x0, y0, x1, y1, ...stops) => {
    const q = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => q.addColorStop(i / (stops.length - 1), s));
    return q;
  };
  const pane = (x, y, w, h) => {
    g.fillStyle = fall(x, y, x + w, y + h, "#8fa9b8", "#425563", "#1c242b");
    g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(255,226,180,.16)";
    g.beginPath();
    g.moveTo(x + w * 0.1, y + h);
    g.lineTo(x + w * 0.45, y);
    g.lineTo(x + w * 0.68, y);
    g.lineTo(x + w * 0.33, y + h);
    g.fill();
  };
  const louvre = (x, y, w, h, n) => {
    g.fillStyle = "#d3d5d2";
    g.fillRect(x, y, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = "rgba(60,64,66,.42)";
      g.fillRect(x + 5, y + 6 + ((h - 10) * i) / n, w - 10, ((h - 10) / n) * 0.38);
    }
    g.strokeStyle = "rgba(90,92,92,.8)";
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  };
  on("plaster", (w, h) => {
    base("#f6f3ec", w, h, 500, 0.03);
    grit(w, h, 0.8);
    for (let i = 0; i < 7; i++) {
      const x = r() * w;
      g.fillStyle = fall(0, 0, 0, h * 0.5, "rgba(80,70,55,.06)", "rgba(80,70,55,0)");
      g.fillRect(x, 0, 3 + r() * 8, h * 0.5);
    }
    g.fillStyle = fall(0, h - 34, 0, h, "rgba(110,86,60,0)", "rgba(110,86,60,.26)");
    g.fillRect(0, h - 34, w, 34);
  });
  on("sheet", (w, h) => {
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = fall(x, 0, x + 16, 0, "#8d9395", "#d5d8d7", "#b0b5b6", "#7e8486");
      g.fillRect(x, 0, 16, h);
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(${r() < 0.4 ? "120,80,50" : "255,255,255"},${0.05 + r() * 0.1})`;
      g.fillRect(r() * w, r() * h, 8 + r() * 24, 20 + r() * 90);
    }
  });
  on("tiles", (w, h) => {
    g.drawImage(photos.roof, 0, 0, 512, 512, 0, 0, w, h);
    g.fillStyle = "rgba(150,78,46,.34)";
    g.fillRect(0, 0, w, h);
  });
  on("flat", (w, h) => {
    base("#e3e0d8", w, h, 900, 0.07);
    grit(w, h, 0.5);
  });
  const boards = (w, h, n, tones, gap) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = tones[Math.floor(r() * tones.length)];
      g.fillRect((i * w) / n, 0, w / n + 1, h);
      for (let k = 0; k < 9; k++) {
        g.fillStyle = `rgba(60,34,14,${0.05 + r() * 0.12})`;
        g.fillRect((i * w) / n + r() * (w / n), r() * h * 0.6, 1 + r() * 2, h * (0.2 + r() * 0.6));
      }
      g.fillStyle = gap;
      g.fillRect((i * w) / n, 0, 2.5, h);
    }
  };
  on("planks", (w, h) => boards(w, h, 14, ["#c58d55", "#b97f49", "#cf9a63", "#c08850"], "rgba(50,28,12,.75)"));
  on("deck", (w, h) => boards(w, h, 16, ["#8f6a49", "#846040", "#9a7552", "#7d5b3d"], "rgba(24,14,8,.85)"));
  on("concrete", (w, h) => {
    base("#c6c1b5", w, h, 800, 0.08);
    grit(w, h, 0.8);
  });
  on("stone", (w, h) => {
    base("#8f887b", w, h, 100);
    for (let y = 0, k = 0; y < h; y += 32, k++)
      for (let x = (k % 2) * -24; x < w; x += 48) {
        const v = 176 + r() * 44;
        g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.84})`;
        g.fillRect(x + 1.5, y + 1.5, 45, 29);
      }
    grit(w, h, 0.5);
  });
  on("slider", (w, h) => {
    g.fillStyle = "#e3e4e1";
    g.fillRect(0, 0, w, h);
    pane(12, 12, w / 2 - 18, h - 24);
    pane(w / 2 + 6, 12, w / 2 - 18, h - 24);
  });
  on("win", (w, h) => {
    g.fillStyle = "#e6e5e0";
    g.fillRect(0, 0, w, h);
    pane(14, 14, w / 2 - 20, h - 34);
    pane(w / 2 + 6, 14, w / 2 - 20, h - 34);
    g.fillStyle = "#cbc4b4";
    g.fillRect(0, h - 14, w, 14);
  });
  on("half", (w, h) => {
    g.fillStyle = "#e6e5e0";
    g.fillRect(0, 0, w, h);
    pane(14, 14, w / 2 - 20, h - 34);
    louvre(w / 2, 6, w / 2 - 6, h - 22, 17);
    g.fillStyle = "#cbc4b4";
    g.fillRect(0, h - 14, w, 14);
  });
  on("glass", (w, h) => {
    g.fillStyle = fall(0, 0, w, h, "#b9cdd6", "#5e7785", "#8fa8b3", "#40535f");
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,214,150,.2)";
    g.fillRect(0, h * 0.55, w, h * 0.1);
  });
  on("mesh", (w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#8d9698";
    g.lineWidth = 3.4;
    for (let x = -h; x < w + h; x += 21) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + h, h);
      g.moveTo(x + h, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    g.fillStyle = "#a4abac";
    g.fillRect(0, 0, w, 9);
  });
  const leaves = (w, h, n, thick) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const x = r() * w;
      const y = r() * h;
      if (r() > thick(x / w, y / h)) continue;
      const s = 7 + r() * 12;
      g.fillStyle = ["#3a5220", "#4a6428", "#2c4018", "#587234"][Math.floor(r() * 4)];
      g.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * 6.2832 + r() * 0.4;
        g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
        g.lineTo(x + Math.cos(a + 0.6) * s * 0.5, y + Math.sin(a + 0.6) * s * 0.5);
      }
      g.fill();
    }
  };
  on("vine", (w, h) => leaves(w, h, 420, () => 1));
  on("hedge", (w, h) =>
    leaves(
      w,
      h,
      900,
      (x, y) => Math.min(1, 6 * Math.min(x, 1 - x)) * Math.max(0, y * 1.5 - 0.15 - 0.3 * Math.sin(x * 9) ** 2),
    ),
  );
  on("bamboo", (w, h) => {
    for (let x = 0; x < w; x += 9) {
      const v = 150 + r() * 60;
      g.fillStyle = fall(
        x,
        0,
        x + 9,
        0,
        `rgb(${v * 0.6},${v * 0.5},${v * 0.3})`,
        `rgb(${v + 30},${v * 0.92},${v * 0.6})`,
        `rgb(${v * 0.6},${v * 0.5},${v * 0.3})`,
      );
      g.fillRect(x, r() * 12, 9, h);
    }
    g.fillStyle = "rgba(60,40,20,.7)";
    for (const y of [50, 205]) g.fillRect(0, y, w, 5);
  });
  on("picket", (w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#7c5a37";
    for (const y of [52, 186]) g.fillRect(0, y, w, 18);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = ["#b08253", "#a37546", "#bb8f60"][i % 3];
      const x = i * 32 + 3;
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x, 26 + r() * 6);
      g.lineTo(x + 12, 6 + r() * 6);
      g.lineTo(x + 24, 26 + r() * 6);
      g.lineTo(x + 24, h);
      g.fill();
    }
  });
  on("door", (w, h) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(0,0,0,.14)";
    for (const [y, t] of [
      [26, 86],
      [138, 92],
    ])
      g.fillRect(22, y, w - 44, t);
    g.strokeStyle = "rgba(0,0,0,.5)";
    g.lineWidth = 9;
    g.strokeRect(0, 0, w, h + 8);
    g.fillStyle = "#c9ccca";
    g.fillRect(w - 34, h * 0.53, 18, 6);
  });
  on("back", (w, h) => {
    louvre(4, 4, w - 8, h * 0.52, 15);
    louvre(4, h * 0.55, w - 8, h * 0.44, 12);
  });
  on("strip", (w, h) => {
    g.fillStyle = "#3a3f42";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) pane(6 + (i * (w - 6)) / 3, 6, (w - 6) / 3 - 6, h - 12);
  });
  on("solar", (w, h) => {
    g.fillStyle = "#c9ced0";
    g.fillRect(0, 0, w, h);
    g.fillStyle = fall(0, 0, w, h, "#33506e", "#101722");
    g.fillRect(5, 5, w - 10, h - 10);
    g.fillStyle = "rgba(255,255,255,.12)";
    for (let i = 1; i < 6; i++) {
      g.fillRect((i * w) / 6, 5, 2, h - 10);
      g.fillRect(5, (i * h) / 6, w - 10, 1.5);
    }
  });
  on("plain", (w, h) => base("#ffffff", w, h, 100, 0.03));
  on("ac", (w, h) => {
    g.fillStyle = "#ecebe6";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#33373a";
    g.beginPath();
    g.arc(w * 0.42, h / 2, h * 0.38, 0, 7);
    g.fill();
    g.strokeStyle = "#8a8f90";
    g.lineWidth = 3;
    for (let k = 1; k < 5; k++) {
      g.beginPath();
      g.arc(w * 0.42, h / 2, h * 0.08 * k, 0, 7);
      g.stroke();
    }
  });
  on("shut", (w, h) => louvre(0, 0, w, h, 12));
  on("brick", (w, h) => {
    base("#cbbf9f", w, h, 60);
    for (let y = 0, k = 0; y < h; y += 16, k++)
      for (let x = (k % 2) * -16; x < w; x += 32) {
        const v = 208 + r() * 30;
        g.fillStyle = `rgb(${v},${v * 0.93},${v * 0.76})`;
        g.fillRect(x + 1, y + 1, 30, 14);
      }
  });
  // inside the houses, and the orange track of the toy cars
  on("tile", (w, h) => {
    base("#ddd2bd", w, h, 160, 0.05);
    g.strokeStyle = "rgba(120,105,85,.5)";
    g.lineWidth = 2;
    for (const k of [0, w / 2, w]) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k, h);
      g.moveTo(0, k);
      g.lineTo(w, k);
      g.stroke();
    }
    g.fillStyle = "rgba(255,255,255,.16)";
    g.fillRect(4, 4, w / 2 - 8, h / 2 - 8);
  });
  on("cloth", (w, h) => {
    base("#f4f2ee", w, h, 300, 0.05);
    for (let i = 0; i < w; i += 4) {
      g.fillStyle = "rgba(0,0,0,.05)";
      g.fillRect(i, 0, 1.5, h);
      g.fillRect(0, i, w, 1.5);
    }
  });
  on("track", (w, h) => {
    g.fillStyle = fall(0, 0, w, 0, "#e86a10", "#ff8a22", "#ff9430", "#ff8a22", "#e86a10");
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,.22)";
    g.fillRect(w * 0.3, 0, 3, h);
    g.fillRect(w * 0.68, 0, 3, h);
    g.fillStyle = "rgba(120,40,0,.35)";
    g.fillRect(0, h - 3, w, 3);
  });
  on("arrow", (w, h) => {
    g.fillStyle = "#1d2a6b";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffe14a";
    for (const y of [0, h / 2]) {
      g.beginPath();
      g.moveTo(w * 0.12, y + h * 0.44);
      g.lineTo(w / 2, y + h * 0.08);
      g.lineTo(w * 0.88, y + h * 0.44);
      g.lineTo(w * 0.88, y + h * 0.26);
      g.lineTo(w / 2, y - h * 0.1);
      g.lineTo(w * 0.12, y + h * 0.26);
      g.fill();
    }
  });
  // the reliefs on the front of the Golan hall: people of clay shoulder to shoulder, and plates of red and black clay
  on("clay", (w, h) => {
    base("#f1efe8", w, h, 200, 0.03);
    for (let i = 0; i < 11; i++) {
      const m = Math.abs(i - 5) / 5;
      const t = h * (0.52 - 0.18 * m);
      const x = 10 + i * 15;
      g.fillStyle = ["#a0683c", "#94602f", "#a87243"][i % 3];
      g.beginPath();
      g.roundRect(x, h * 0.62 - t / 2, 14, t, 7);
      g.fill();
      g.beginPath();
      g.arc(x + 7, h * 0.62 - t / 2 - 7, 7, 0, 7);
      g.fill();
    }
    const plates = [
      [0.02, 0.44, 0.2, 0.32],
      [0, 0.28, 0.24, 0.12],
      [0.3, 0.2, 0.1, 0.28],
      [0.46, 0.14, 0.07, 0.1],
      [0.56, 0.12, 0.08, 0.08],
      [0.74, 0.14, 0.09, 0.3],
      [0.3, 0.52, 0.08, 0.1],
      [0.42, 0.52, 0.08, 0.1],
      [0.54, 0.52, 0.09, 0.1],
      [0.54, 0.7, 0.18, 0.24],
      [0.3, 0.7, 0.05, 0.06],
      [0.38, 0.7, 0.05, 0.06],
      [0.46, 0.8, 0.05, 0.06],
      [0.74, 0.5, 0.09, 0.1],
      [0.74, 0.66, 0.09, 0.1],
    ];
    plates.forEach(([x, y, a, b], i) => {
      g.fillStyle = i % 3 === 2 ? "#25282a" : "#70241f";
      g.fillRect(w * 0.52 + x * w * 0.5, y * h, a * w * 0.5, b * h);
    });
  });
  on("court", (w, h) => {
    g.fillStyle = "#7a312d";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#3f6350";
    g.fillRect(46, 30, w - 92, h - 60);
    g.strokeStyle = "#e4e4dc";
    g.lineWidth = 3;
    g.strokeRect(46, 30, w - 92, h - 60);
    g.beginPath();
    g.moveTo(w / 2, 30);
    g.lineTo(w / 2, h - 30);
    g.stroke();
    g.beginPath();
    g.arc(w / 2, h / 2, 30, 0, 7);
    g.stroke();
    for (const e of [0, 1]) {
      const x = e ? w - 46 : 46;
      const s = e ? -1 : 1;
      g.fillStyle = "#7a312d";
      g.fillRect(Math.min(x, x + s * 96), h / 2 - 40, 96, 80);
      g.strokeRect(Math.min(x, x + s * 96), h / 2 - 40, 96, 80);
      g.beginPath();
      g.arc(x + s * 26, h / 2, 90, e ? Math.PI / 2 : -Math.PI / 2, e ? (Math.PI * 3) / 2 : Math.PI / 2);
      g.stroke();
    }
  });
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  for (const [k, [text, col]] of Object.entries(NAMES))
    on("name:" + k, (w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = col;
      g.font = "bold 50px Arial, 'Noto Sans Hebrew', sans-serif";
      g.fillText(text, w / 2, h / 2 + 2, w - 12);
    });
  return c;
}
