// Pictures painted in code: walls and roofs (over photographs of plaster and tiles), signs, cans and soft shadows.
import { paintHadar } from "./hadarsheet.js";
const rnd = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
export const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
};
const FONT = '"Noto Sans Hebrew","Arial Hebrew","Heebo",Arial,sans-serif';

/** Where each tree stands in img/trees.webp, in quarters: [column, row of the front-lit picture]; the back-lit one is a quarter lower. */
export const TREES = {
  euca: [0, 0],
  acacia: [1, 0],
  cypress: [2, 0],
  oak: [3, 0],
  bush: [0, 2],
  shady: [1, 2],
  pine: [2, 2],
  palm: [3, 2],
};

/** Walls, roofs and other surfaces on one 1024² sheet. Regions are [x, y, w, h] in pixels. */
export const SURF = {
  wall: [0, 0, 512, 256],
  tiles: [512, 0, 256, 256],
  metal: [768, 0, 256, 256],
  plain: [0, 256, 256, 256],
  crate: [256, 256, 256, 256],
  straw: [512, 256, 256, 256],
  concrete: [768, 256, 256, 256],
  banner: [0, 512, 1024, 128],
  petrol: [0, 640, 192, 256],
  diesel: [192, 640, 192, 256],
  urea: [384, 640, 192, 256],
  sign: [576, 640, 448, 192],
  rail: [576, 832, 448, 64],
  post: [0, 896, 64, 128],
  steel: [64, 896, 256, 128],
  gable: [320, 896, 256, 128],
  gold: [576, 896, 128, 128],
  rust: [704, 896, 320, 128],
};
export function surfaceSheet(photos) {
  const [c, g] = canvas(1024, 1024),
    r = rnd(99);
  g.lineJoin = "round";
  /** Lay a photograph over what is painted, as light and dark only, so that the colour stays. */
  const grit = (img, w, h, size, amt, mode = "soft-light") => {
    const [q, p] = canvas(size, size);
    p.drawImage(img, 0, 0, size, size);
    p.globalCompositeOperation = "saturation";
    p.fillStyle = "#808080";
    p.fillRect(0, 0, size, size);
    g.save();
    g.globalAlpha = amt;
    g.globalCompositeOperation = mode;
    for (let x = 0; x < w; x += size) for (let y = 0; y < h; y += size) g.drawImage(q, x, y);
    g.restore();
  };
  const on = (k, f) => {
    const [x, y, w, h] = SURF[k];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    f(w, h);
    g.restore();
  };
  const base = (col, w, h, n = 900, amt = 0.07) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * amt})` : `rgba(255,255,255,${r() * amt})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 16, 1 + r() * 8);
    }
  };
  const streaks = (w, h, n, col) => {
    for (let i = 0; i < n; i++) {
      const x = r() * w,
        l = h * (0.2 + r() * 0.6),
        q = g.createLinearGradient(0, 0, 0, l);
      q.addColorStop(0, col);
      q.addColorStop(1, "rgba(60,50,40,0)");
      g.fillStyle = q;
      g.fillRect(x, 0, 2 + r() * 8, l);
    }
  };
  on("wall", (w, h) => {
    base("#ded5c2", w, h);
    grit(photos.plaster, w, h, 256, 0.9, "overlay");
    streaks(w, h, 30, "rgba(80,70,55,.24)");
    g.fillStyle = "rgba(96,84,66,.35)";
    g.fillRect(0, h - 22, w, 22);
    const win = (x, y, a, b) => {
      g.fillStyle = "#b9b1a2";
      g.fillRect(x - 5, y - 5, a + 10, b + 12);
      const q = g.createLinearGradient(x, y, x + a, y + b);
      q.addColorStop(0, "#5d7486");
      q.addColorStop(0.5, "#2c3842");
      q.addColorStop(1, "#1d252c");
      g.fillStyle = q;
      g.fillRect(x, y, a, b);
      g.fillStyle = "#e9e6df";
      g.fillRect(x + a / 2 - 2, y, 4, b);
      g.fillStyle = "#cfc9bc";
      g.fillRect(x, y, a, b * 0.28);
      for (let i = 1; i < 5; i++) {
        g.fillStyle = "rgba(0,0,0,.22)";
        g.fillRect(x, y + (b * 0.28 * i) / 5, a, 1.5);
      }
      g.fillStyle = "rgba(0,0,0,.2)";
      g.fillRect(x - 5, y + b + 7, a + 10, 5);
    };
    win(40, 78, 88, 80);
    win(350, 78, 110, 80);
    g.fillStyle = "#8c8474";
    g.fillRect(204, 68, 78, 188);
    g.fillStyle = "#5c4836";
    g.fillRect(210, 74, 66, 182);
    g.fillStyle = "rgba(255,255,255,.08)";
    g.fillRect(218, 84, 50, 70);
    g.fillRect(218, 166, 50, 70);
    g.fillStyle = "#d8d3c6";
    g.fillRect(150, 92, 36, 24);
    g.fillStyle = "#4a4a48";
    g.fillRect(154, 96, 28, 16);
  });
  on("gable", (w, h) => {
    base("#dcd3c0", w, h);
    grit(photos.plaster, w, h, 256, 0.9, "overlay");
    streaks(w, h, 8, "rgba(80,70,55,.14)");
  });
  on("tiles", (w, h) => {
    g.drawImage(photos.roof, 0, 0, 512, 512, 0, 0, w, h);
    g.fillStyle = "rgba(120,74,52,.34)";
    g.fillRect(0, 0, w, h);
  });
  on("metal", (w, h) => {
    for (let x = 0; x < w; x += 8) {
      const q = g.createLinearGradient(x, 0, x + 8, 0);
      q.addColorStop(0, "#8f989c");
      q.addColorStop(0.5, "#c9d0d2");
      q.addColorStop(1, "#7f888c");
      g.fillStyle = q;
      g.fillRect(x, 0, 8, h);
    }
    streaks(w, h, 18, "rgba(120,70,35,.35)");
  });
  on("plain", (w, h) => base("#ffffff", w, h, 600, 0.05));
  on("steel", (w, h) => {
    base("#a9b0b4", w, h, 500, 0.08);
    g.strokeStyle = "rgba(0,0,0,.25)";
    g.lineWidth = 3;
    for (let x = 0; x < w; x += 32) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 32, h);
      g.moveTo(x + 32, 0);
      g.lineTo(x, h);
      g.stroke();
    }
  });
  on("concrete", (w, h) => {
    base("#b3aea3", w, h, 1600, 0.09);
    streaks(w, h, 16, "rgba(60,55,48,.25)");
    grit(photos.plaster, w, h, 128, 0.8, "overlay");
    g.fillStyle = "rgba(0,0,0,.12)";
    for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
  });
  // two boards across, a frame, and nails: the brace of a crate
  const brace = (w, h, col, edge, nail) => {
    const plank = (a, b, c, d, wide) => {
      for (const [q, k] of [
        [edge, wide + 5],
        [col, wide],
      ]) {
        g.strokeStyle = q;
        g.lineWidth = k;
        g.beginPath();
        g.moveTo(a, b);
        g.lineTo(c, d);
        g.stroke();
      }
    };
    plank(20, 20, w - 20, h - 20, 26);
    plank(w - 20, 20, 20, h - 20, 26);
    for (const [q, k] of [
      [edge, 39],
      [col, 34],
    ]) {
      g.strokeStyle = q;
      g.lineWidth = k;
      g.strokeRect(15, 15, w - 30, h - 30);
    }
    g.fillStyle = nail;
    for (const x of [16, w / 2, w - 16])
      for (const y of [16, h / 2, h - 16]) {
        g.beginPath();
        g.arc(x, y, 4.5, 0, 7);
        g.fill();
      }
  };
  on("crate", (w, h) => {
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `hsl(27,${42 + r() * 8}%,${27 + r() * 6}%)`;
      g.fillRect(0, (i * h) / 5, w, h / 5 - 3);
      for (let k = 0; k < 26; k++) {
        g.fillStyle = `rgba(30,14,4,${r() * 0.3})`;
        g.fillRect(r() * w, (i * h) / 5 + (r() * h) / 5, 30 + r() * 100, 1.4);
      }
    }
    brace(w, h, "#8a5a33", "#2b170a", "#23160c");
  });
  on("straw", (w, h) => {
    g.fillStyle = "#a9853f";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.strokeStyle = `hsl(${40 + r() * 8},${46 + r() * 14}%,${32 + r() * 36}%)`;
      g.lineWidth = 1 + r();
      const x = r() * w,
        y = r() * h,
        a = (r() - 0.5) * 1.1,
        l = 8 + r() * 24;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    g.fillStyle = "#d55b2b";
    g.fillRect(64, 0, 4, h);
    g.fillRect(188, 0, 4, h);
    g.fillStyle = "rgba(0,0,0,.22)";
    g.fillRect(0, h - 16, w, 16);
  });
  on("banner", (w, h) => {
    g.fillStyle = "#0c1120";
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < 160; x += 32)
      for (let y = 0; y < 128; y += 32) {
        g.fillStyle = (x + y) % 64 ? "#15181b" : "#f2f0ea";
        g.fillRect(x, y, 32, 32);
        g.fillRect(w - 32 - x, y, 32, 32);
      }
    g.fillStyle = "#f6f2e6";
    g.font = `italic 900 92px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.direction = "rtl";
    g.fillText("המרוץ להגשמה", w / 2, h / 2 + 5);
  });
  const label = (w, y, h, col, ink, t, size) => {
      g.fillStyle = col;
      g.fillRect(0, y, w, h);
      g.fillStyle = ink;
      g.font = `900 ${size}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.direction = "rtl";
      g.fillText(t, w / 2, y + h / 2 + 3, w - 20);
    },
    wear = (w, h, n) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? "20,16,12" : "190,180,165"},${r() * 0.3})`;
        g.fillRect(r() * w, r() * h, 2 + r() * 12, 1 + r() * 3);
      }
    };
  on("petrol", (w, h) => {
    base("#bd1f18", w, h, 300, 0.1);
    for (const [o, col] of [
      [3, "rgba(0,0,0,.45)"],
      [0, "rgba(255,170,150,.5)"],
    ]) {
      g.strokeStyle = col;
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(26, 26 + o);
      g.lineTo(w - 26, h - 26 + o);
      g.moveTo(w - 26, 26 + o);
      g.lineTo(26, h - 26 + o);
      g.stroke();
      g.strokeRect(17, 17 + o, w - 34, h - 34);
    }
    wear(w, h, 60);
    label(w, 92, 72, "#f4eee0", "#a81a14", "בנזין", 60);
  });
  on("diesel", (w, h) => {
    base("#1d2124", w, h, 300, 0.12);
    for (const y of [4, 78, 172, 246]) {
      const q = g.createLinearGradient(0, y - 7, 0, y + 9);
      q.addColorStop(0, "rgba(255,255,255,.35)");
      q.addColorStop(0.5, "rgba(255,255,255,.05)");
      q.addColorStop(1, "rgba(0,0,0,.7)");
      g.fillStyle = q;
      g.fillRect(0, y - 7, w, 16);
    }
    label(w, 88, 76, "#eda81c", "#15171a", "סולר", 54);
    wear(w, h, 90);
  });
  on("urea", (w, h) => {
    base("#1f63b4", w, h, 300, 0.1);
    wear(w, h, 30);
    label(w, 84, 88, "#eef4fa", "#164a8c", "אוריאה", 54);
  });
  on("gold", (w, h) => {
    const q = g.createLinearGradient(0, 0, w, h);
    [
      [0, "#8a5a10"],
      [0.25, "#ffd65c"],
      [0.45, "#c58a1e"],
      [0.6, "#fff0b0"],
      [0.8, "#c98f22"],
      [1, "#7c4e0c"],
    ].forEach(([a, k]) => q.addColorStop(a, k));
    g.fillStyle = q;
    g.fillRect(0, 0, w, h);
    brace(w, h, "#f0b32a", "#7a4c08", "#fff3c0");
  });
  on("rust", (w, h) => {
    base("#8d8f8c", w, h, 400, 0.12);
    streaks(w, h, 30, "rgba(125,64,28,.5)");
    wear(w, h, 80);
  });
  on("sign", (w, h) => {
    g.fillStyle = "#12603c";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#f4f4ee";
    g.lineWidth = 6;
    g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = "#f4f4ee";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.direction = "rtl";
    g.font = `700 66px ${FONT}`;
    g.fillText("גבעת חביבה", w / 2, 72);
    g.font = `600 40px ${FONT}`;
    g.fillText("Givat Haviva", w / 2, 138);
  });
  on("rail", (w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h);
    [
      [0, "#dfe3e4"],
      [0.2, "#b7bdc0"],
      [0.34, "#6f777b"],
      [0.5, "#d5dadc"],
      [0.66, "#6f777b"],
      [0.8, "#b7bdc0"],
      [1, "#868e92"],
    ].forEach(([a, k]) => q.addColorStop(a, k));
    g.fillStyle = q;
    g.fillRect(0, 0, w, h);
  });
  on("post", (w, h) => {
    g.fillStyle = "#eceae4";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#1c1d1f";
    g.fillRect(0, 26, w, 30);
    g.fillStyle = "#e2891c";
    g.fillRect(16, 32, w - 32, 18);
  });
  return c;
}

/** Soft dark shapes for the ground: a round one for trees and a rounded box for cars. */
export function softShadow(box) {
  const [c, g] = canvas(128, 128),
    im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const u = Math.abs(x - 63.5) / 63.5,
        v = Math.abs(y - 63.5) / 63.5,
        q = box ? Math.pow(u ** 5 + v ** 5, 1 / 5) : Math.hypot(u, v),
        t = Math.max(0, Math.min(1, (1 - q) / (box ? 0.36 : 0.45)));
      im.data[(y * 128 + x) * 4 + 3] = 255 * t * t * (3 - 2 * t);
    }
  g.putImageData(im, 0, 0);
  return c;
}

/** Walls, roofs and signs of a real place on a second 1024² sheet. signs = [[text, kind]], up to 16: they stand in four columns from y = 640. */
export const TOWN = {
  bay: [0, 0, 256, 256],
  balcony: [256, 0, 256, 256],
  flats: [512, 0, 256, 256],
  shop: [768, 0, 256, 256],
  tin: [0, 256, 256, 256],
  coop: [256, 256, 256, 256],
  roof: [512, 256, 256, 256],
  tiles: [768, 256, 256, 256],
  plain: [0, 512, 128, 128],
  solar: [128, 512, 128, 128],
  chevron: [256, 512, 128, 128],
  yellow: [384, 512, 128, 128],
  glass: [512, 512, 128, 128],
  blank: [640, 512, 128, 128],
  concrete: [768, 512, 256, 128],
  ...Object.fromEntries(
    Array.from({ length: 16 }, (_, i) => ["sign" + i, [(i % 4) * 256, 640 + (i >> 2) * 96, 256, 96]]),
  ),
};
const ROW = (y, ...k) => Object.fromEntries(k.map((n, i) => [n, [i * 256, y, 256, 256]]));
/** Only for places in a city: a second sheet below the first, so the picture is 2048 high. */
export const CITY = {
  ...ROW(1024, "stone", "loggia", "salon", "ashlar"),
  ...ROW(1280, "shopA", "shopB", "shopC", "tower"),
  ...ROW(1536, "clad", "white", "paving", "grass"),
  ...Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => ["name" + i, [(i % 4) * 256, 1792 + (i >> 2) * 64, 256, 64]]),
  ),
  rail: [0, 1920, 256, 128],
  hedge: [256, 1920, 256, 128],
};
export const SHOPS = [
  ["מאפייה", "#7a4a22", "#fff3dc"],
  ["בית קפה", "#2d2a28", "#f3d9a4"],
  ["פרחים", "#b03a6b", "#fff"],
  ["ספרים וצעצועים", "#1f5f8b", "#fff"],
  ["פיצה", "#b3261e", "#fff6e0"],
  ["ירקות ופירות", "#2f7a3a", "#fff"],
  ["גלידה", "#e8e2d6", "#b0407a"],
  ["אופניים", "#e0a21a", "#1c1c1c"],
];
Object.assign(TOWN, CITY);
export function townSheet(photos, signs, city = false, look = "") {
  const [c, g] = canvas(1024, city ? 2048 : 1024),
    r = rnd(41),
    on = (k, f) => {
      const [x, y, w, h] = TOWN[k];
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.translate(x, y);
      f(w, h);
      g.restore();
    };
  const base = (col, w, h, n = 700, amt = 0.06) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${r() * amt})` : `rgba(255,255,255,${r() * amt})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 8);
    }
  };
  const grit = (w, h, amt) => {
      g.save();
      g.globalAlpha = amt;
      g.globalCompositeOperation = "soft-light";
      g.drawImage(photos.plaster, 0, 0, w, h);
      g.restore();
    },
    streak = (w, h, n, a, y0 = 0) => {
      for (let i = 0; i < n; i++) {
        const x = r() * w,
          l = h * (0.15 + r() * 0.5),
          q = g.createLinearGradient(0, y0, 0, y0 + l);
        q.addColorStop(0, `rgba(80,70,55,${a})`);
        q.addColorStop(1, "rgba(80,70,55,0)");
        g.fillStyle = q;
        g.fillRect(x, y0, 2 + r() * 7, l);
      }
    };
  const win = (x, y, a, b, shut = 0.3) => {
    g.fillStyle = "#cfc8ba";
    g.fillRect(x - 5, y - 5, a + 10, b + 11);
    const q = g.createLinearGradient(x, y, x + a, y + b);
    q.addColorStop(0, "#71899a");
    q.addColorStop(0.45, "#33414c");
    q.addColorStop(1, "#1b2228");
    g.fillStyle = q;
    g.fillRect(x, y, a, b);
    g.fillStyle = "#e6e3dc";
    g.fillRect(x + a / 2 - 2, y, 4, b);
    g.fillStyle = "#d4cfc3";
    g.fillRect(x, y, a, b * shut);
    g.fillStyle = "rgba(0,0,0,.2)";
    for (let i = 1; i < 12 * shut; i++) g.fillRect(x, y + (i * b) / 12, a, 1.5);
    g.fillRect(x - 5, y + b + 6, a + 10, 4);
  };
  // one bay = one window wide (about 5 m) and one floor high; they stand side by side round a house
  on("bay", (w, h) => {
    base("#e9e2d3", w, h);
    grit(w, h, 0.9);
    streak(w, h, 7, 0.16, 160);
    win(66, 74, 124, 92, 0.25 + r() * 0.2);
  });
  on("balcony", (w, h) => {
    base("#e6dfcf", w, h);
    grit(w, h, 0.9);
    g.fillStyle = "rgba(20,24,28,.82)";
    g.fillRect(36, 46, 184, 196);
    g.fillStyle = "#5f7484";
    g.fillRect(60, 66, 62, 176);
    g.fillStyle = "#495a67";
    g.fillRect(130, 66, 66, 176);
    g.fillStyle = "#e9e5da";
    g.fillRect(24, 166, 208, 80);
    grit(w, h, 0.3);
    g.fillStyle = "rgba(0,0,0,.2)";
    g.fillRect(24, 246, 208, 6);
  });
  on("flats", (w, h) => {
    base("#d9cfbb", w, h);
    grit(w, h, 0.9);
    g.fillStyle = "rgba(0,0,0,.1)";
    g.fillRect(0, h - 10, w, 10);
    win(24, 70, 84, 90, 0.5);
    win(142, 70, 90, 120, 0.15);
    streak(w, h, 9, 0.2);
    g.fillStyle = "#e4e1d9";
    g.fillRect(30, 188, 52, 34);
    g.fillStyle = "#55585a";
    g.fillRect(36, 193, 40, 24);
  });
  on("shop", (w, h) => {
    base("#cfc9bd", w, h);
    g.fillStyle = "#26313a";
    g.fillRect(10, 70, w - 20, h - 70);
    const q = g.createLinearGradient(0, 70, w, h);
    q.addColorStop(0, "rgba(255,205,130,.75)");
    q.addColorStop(0.5, "rgba(90,110,125,.4)");
    q.addColorStop(1, "rgba(255,190,110,.55)");
    g.fillStyle = q;
    g.fillRect(16, 78, w - 32, h - 92);
    g.fillStyle = "#dfe2e2";
    for (const x of [10, 92, 174, 240]) g.fillRect(x, 70, 6, h);
    g.fillStyle = ["#a33a2c", "#2f6a5a", "#31577d"][Math.floor(r() * 3)];
    g.fillRect(0, 22, w, 44);
  });
  on("tin", (w, h) => {
    for (let x = 0; x < w; x += 8) {
      const q = g.createLinearGradient(x, 0, x + 8, 0);
      q.addColorStop(0, "#a9b0b0");
      q.addColorStop(0.5, "#dfe2df");
      q.addColorStop(1, "#989f9f");
      g.fillStyle = q;
      g.fillRect(x, 0, 8, h);
    }
    streak(w, h, 12, 0.3);
    g.fillStyle = "rgba(60,50,40,.22)";
    g.fillRect(0, h - 22, w, 22);
  });
  on("coop", (w, h) => {
    base("#b9b2a2", w, h);
    g.fillStyle = "#2b2c28";
    g.fillRect(0, 50, w, 130);
    g.strokeStyle = "rgba(190,185,165,.5)";
    g.lineWidth = 1;
    for (let x = -h; x < w; x += 9) {
      g.beginPath();
      g.moveTo(x, 50);
      g.lineTo(x + 130, 180);
      g.moveTo(x + 130, 50);
      g.lineTo(x, 180);
      g.stroke();
    }
    g.fillStyle = "#9c9688";
    for (const x of [0, 124, 248]) g.fillRect(x, 40, 8, 150);
    streak(w, h, 10, 0.25, 180);
  });
  on("roof", (w, h) => {
    base("#cfcac0", w, h, 1500, 0.08);
    g.strokeStyle = "rgba(90,85,75,.35)";
    g.lineWidth = 3;
    for (let x = 0; x <= w; x += 64) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 5, h);
      g.stroke();
    }
    streak(w, h, 12, 0.2);
  });
  on("tiles", (w, h) => {
    g.drawImage(photos.roof, 0, 0, 512, 512, 0, 0, w, h);
    g.fillStyle = "rgba(150,78,46,.34)";
    g.fillRect(0, 0, w, h);
  });
  on("plain", (w, h) => base("#ffffff", w, h, 200, 0.05));
  on("blank", (w, h) => {
    base("#e9e2d3", w, h);
    grit(w, h, 0.9);
  });
  on("yellow", (w, h) => base("#e0aa1d", w, h, 300, 0.1));
  on("concrete", (w, h) => {
    base("#b8b3a8", w, h, 900, 0.09);
    streak(w, h, 12, 0.25);
    grit(w, h, 0.8);
  });
  on("solar", (w, h) => {
    g.fillStyle = "#c9ced0";
    g.fillRect(0, 0, w, h);
    const q = g.createLinearGradient(0, 0, w, h);
    q.addColorStop(0, "#3a4d63");
    q.addColorStop(1, "#10161f");
    g.fillStyle = q;
    g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = "rgba(255,255,255,.1)";
    for (let x = 16; x < w; x += 14) g.fillRect(x, 6, 2, h - 12);
  });
  on("glass", (w, h) => {
    const q = g.createLinearGradient(0, 0, w, h);
    q.addColorStop(0, "#9fb4c0");
    q.addColorStop(0.5, "#5b707e");
    q.addColorStop(1, "#8ba0ac");
    g.fillStyle = q;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#e4e6e4";
    g.lineWidth = 7;
    g.strokeRect(3, 3, w - 6, h - 6);
  });
  on("chevron", (w, h) => {
    g.fillStyle = "#f2f1ec";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#c3261c";
    for (const x of [-20, 50]) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 34, 0);
      g.lineTo(x + 78, h / 2);
      g.lineTo(x + 34, h);
      g.lineTo(x, h);
      g.lineTo(x + 44, h / 2);
      g.fill();
    }
  });
  // signs: g = a green road sign, w = a white name board, b = a brown one for rivers and sights
  signs.slice(0, 16).forEach(([text, kind], i) =>
    on("sign" + i, (w, h) => {
      const [bg, ink] = {
        g: ["#13633f", "#f6f6f0"],
        w: ["#f3f1ea", "#1c2d4a"],
        b: ["#6d4424", "#f6f0e4"],
        y: ["#e9b21f", "#15181c"],
      }[kind] || ["#13633f", "#f6f6f0"];
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = ink;
      g.lineWidth = 4;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = ink;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.direction = "rtl";
      const L = text.split("|");
      L.forEach((t, n) => {
        let s = L.length > 1 ? 34 : 46;
        do g.font = `700 ${s--}px ${FONT}`;
        while (g.measureText(t).width > w - 30 && s > 14);
        g.fillText(t, w / 2, (h * (n + 0.5)) / L.length + 2 + (L.length > 1 ? (n ? -5 : 5) : 0));
      });
    }),
  );
  if (!city) return c;
  const stone = (w, h, tone = "#ddd0b6", n = 8) => {
    base(tone, w, h, 300);
    for (let y = 0; y < n; y++)
      for (let x = -1; x < 6; x++) {
        const a = (w / 5) * (x + (y % 2) / 2),
          b = (h / n) * y;
        g.fillStyle = `rgba(${r() < 0.5 ? "120,96,60" : "255,250,235"},${r() * 0.16})`;
        g.fillRect(a, b, w / 5 - 1, h / n - 1);
      }
    g.strokeStyle = "rgba(110,92,64,.32)";
    g.lineWidth = 1.5;
    for (let y = 0; y <= n; y++) {
      g.beginPath();
      g.moveTo(0, (h / n) * y);
      g.lineTo(w, (h / n) * y);
      g.stroke();
    }
    grit(w, h, 0.5);
  };
  const glass = (x, y, a, b, f = "#4b4f52", n = 2) => {
    g.fillStyle = f;
    g.fillRect(x - 4, y - 4, a + 8, b + 8);
    const q = g.createLinearGradient(x, y, x + a * 0.7, y + b);
    q.addColorStop(0, "#9db4c2");
    q.addColorStop(0.4, "#50626f");
    q.addColorStop(1, "#222b32");
    g.fillStyle = q;
    g.fillRect(x, y, a, b);
    g.fillStyle = f;
    for (let i = 1; i < n; i++) g.fillRect(x + (a * i) / n - 2, y, 4, b);
  };
  const railing = (w, y, b) => {
    const q = g.createLinearGradient(0, y, w, y + b);
    q.addColorStop(0, "rgba(186,196,196,.95)");
    q.addColorStop(0.5, "rgba(138,150,152,.95)");
    q.addColorStop(1, "rgba(172,184,184,.95)");
    g.fillStyle = q;
    g.fillRect(0, y, w, b);
    g.fillStyle = "#d9dcdb";
    g.fillRect(0, y, w, 6);
    g.fillStyle = "rgba(60,70,75,.6)";
    for (let x = 0; x <= w; x += 64) g.fillRect(x - 2, y, 4, b);
  };
  // flats: one picture is one floor high and about 4.6 m wide
  on("stone", (w, h) => {
    stone(w, h);
    glass(40, 74, 72, 92);
    glass(164, 74, 52, 60);
    g.fillStyle = "#b9ab90";
    g.fillRect(32, 172, 88, 6);
    g.fillRect(156, 140, 68, 6);
  });
  on("loggia", (w, h) => {
    stone(w, h, "#d6c8ac");
    g.fillStyle = "#3b3a38";
    g.fillRect(14, 30, w - 28, h - 42);
    glass(48, 58, 160, h - 70, "#c9cbc9", 3);
    g.fillStyle = "rgba(20,20,22,.45)";
    g.fillRect(14, 30, w - 28, 34);
    railing(w, 158, 78);
    g.fillStyle = "#cfc3a9";
    g.fillRect(0, 236, w, 20);
  });
  on("salon", (w, h) => {
    stone(w, h, "#cbb994");
    g.fillStyle = "#8a7f70";
    g.fillRect(20, 40, 216, 170);
    glass(34, 52, 188, 148, "#3c3f41", 3);
  });
  on("ashlar", (w, h) => stone(w, h));
  const SHOP = [
    ["#23282c", "#c99a52", 0],
    ["#e8e4da", "#8fae9c", 1],
    ["#5a3d28", "#d7b06e", 2],
  ];
  ["shopA", "shopB", "shopC"].forEach((k, i) =>
    on(k, (w, h) => {
      const [f, lamp, kind] = SHOP[i];
      g.fillStyle = f;
      g.fillRect(0, 0, w, h);
      const q = g.createLinearGradient(0, 30, 0, h);
      q.addColorStop(0, "#fff0c8");
      q.addColorStop(0.35, lamp);
      q.addColorStop(1, "#3a3129");
      for (const [x, a] of kind === 1
        ? [
            [10, 92],
            [112, 134],
          ]
        : [
            [10, 146],
            [168, 78],
          ]) {
        g.fillStyle = q;
        g.fillRect(x, 26, a, h - 40);
        for (let n = 0; n < 16; n++) {
          const y = [92, 140, 190][n % 3];
          g.fillStyle = `hsl(${r() * 360},${30 + r() * 40}%,${35 + r() * 35}%)`;
          g.fillRect(x + 6 + r() * (a - 22), y + 10 + r() * 8, 8 + r() * 8, 22 + r() * 10);
        }
        g.fillStyle = "rgba(40,30,20,.5)";
        for (const y of [128, 178, 226]) g.fillRect(x, y, a, 4);
        g.fillStyle = "rgba(255,255,255,.13)";
        g.beginPath();
        g.moveTo(x + a * 0.2, 26);
        g.lineTo(x + a * 0.5, 26);
        g.lineTo(x + a * 0.2, h - 14);
        g.lineTo(x, h - 14);
        g.lineTo(x, h * 0.6);
        g.fill();
      }
    }),
  );
  // the same wall from far away: three floors and three windows across on one picture
  on("tower", (w, h) => {
    stone(w, h, "#d8cbb0", 18);
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 3; x++) {
        const a = x * 85 + 12,
          b = y * 85 + 24;
        if ((x + y) % 2) {
          g.fillStyle = "#34383b";
          g.fillRect(a - 6, b - 8, 74, 60);
          g.fillStyle = "#9fb3ba";
          g.fillRect(a - 8, b + 28, 78, 24);
        } else {
          g.fillStyle = "#4c5c67";
          g.fillRect(a + 8, b, 44, 34);
        }
      }
  });
  // the school: white plaster and boards in browns and reds between wide windows
  on("clad", (w, h) => {
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = ["#8a5a36", "#a86f42", "#6f4329", "#b4542f", "#94633c", "#c08a56"][Math.floor(r() * 6)];
      g.fillRect(x, 0, 15, h);
      g.fillStyle = "rgba(0,0,0,.3)";
      g.fillRect(x + 15, 0, 1, h);
    }
    glass(36, 62, 184, 110, "#e9e9e6", 4);
  });
  on("white", (w, h) => {
    base("#e9e7e1", w, h);
    grit(w, h, 0.5);
    glass(22, 58, 212, 116, "#7b8084", 4);
    g.fillStyle = "#8d9194";
    g.fillRect(0, 246, w, 10);
  });
  on("paving", (w, h) => {
    base("#c2bbae", w, h, 500);
    for (let y = 0; y < 8; y++)
      for (let x = -1; x < 9; x++) {
        g.fillStyle = `rgba(${r() < 0.4 ? "140,110,92" : "245,240,228"},${r() * 0.24})`;
        g.fillRect((x + (y % 2) / 2) * 32, y * 32, 31, 31);
      }
    g.strokeStyle = "rgba(90,80,70,.3)";
    g.lineWidth = 1;
    for (let y = 0; y <= 8; y++) {
      g.beginPath();
      g.moveTo(0, y * 32);
      g.lineTo(w, y * 32);
      g.stroke();
    }
  });
  on("grass", (w, h) => {
    base("#64793a", w, h, 100);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `hsl(${72 + r() * 24},${26 + r() * 14}%,${28 + r() * 12}%)`;
      g.fillRect(r() * w, r() * h, 3, 2 + r() * 2);
    }
  });
  SHOPS.forEach(([t, bg, ink], i) =>
    on("name" + i, (w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,.12)";
      g.fillRect(0, 0, w, 5);
      g.fillStyle = ink;
      g.font = `800 ${t.length > 9 ? 32 : 40}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.direction = "rtl";
      g.fillText(t, w / 2, h / 2 + 2, w - 24);
    }),
  );
  on("rail", (w, h) => railing(w, 0, h));
  on("hedge", (w, h) => {
    base("#3c5426", w, h, 60);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `hsl(${80 + r() * 34},${30 + r() * 22}%,${14 + r() * 30}%)`;
      g.beginPath();
      g.arc(r() * w, r() * h, 1.5 + r() * 3.5, 0, 7);
      g.fill();
    }
  });
  if (look === "hadar") paintHadar({ on, g, r, base, grit, streak });
  return c;
}
