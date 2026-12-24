// The walls of Hadar HaCarmel in Haifa, painted over the walls of a new town in the same cells of the sheet (pictures.js, TOWN): houses of the thirties in rough stone and old plaster, wooden
// shutters, iron balconies, blinds of plastic, shops with things hanging outside. One picture is one floor high and about 4.4 m wide. After photographs of Herzl street (none shipped).
export function paintHadar({ on, g, r, base, grit, streak }) {
  const pick = (L) => L[Math.floor(r() * L.length)];
  /** Rows of rough stone, no two alike. */
  const rough = (w, h, tone, rows = 9) => {
    base(tone, w, h, 200);
    const high = h / rows;
    for (let y = 0; y < rows; y++)
      for (let x = -r() * 40; x < w;) {
        const long = 30 + r() * 38;
        g.fillStyle = `rgba(${pick(["122,98,62", "255,246,222", "168,140,96", "96,82,62"])},${0.06 + r() * 0.2})`;
        g.fillRect(x, y * high, long - 2, high - 2);
        g.fillStyle = "rgba(255,250,232,.22)";
        g.fillRect(x, y * high, long - 2, 2);
        g.fillStyle = "rgba(70,56,36,.42)";
        g.fillRect(x, (y + 1) * high - 2, long, 2);
        g.fillRect(x + long - 2, y * high, 2, high);
        x += long;
      }
    grit(w, h, 0.6);
    streak(w, h, 5, 0.18);
  };
  const plaster = (w, h, tone) => {
    base(tone, w, h, 500, 0.05);
    grit(w, h, 0.7);
    streak(w, h, 9, 0.2);
    for (let i = 0; i < 2; i++) {
      // where it has come off
      g.fillStyle = "rgba(150,132,104,.5)";
      g.beginPath();
      g.ellipse(r() * w, h * (0.2 + r() * 0.7), 6 + r() * 16, 4 + r() * 8, r() * 3, 0, 7);
      g.fill();
    }
  };
  /** A wooden shutter, or a blind: slats. */
  const slats = (x, y, a, b, col, step = 7) => {
    g.fillStyle = col;
    g.fillRect(x, y, a, b);
    for (let k = 0; k < b; k += step) {
      g.fillStyle = "rgba(0,0,0,.28)";
      g.fillRect(x + 2, y + k, a - 4, 2);
      g.fillStyle = "rgba(255,255,255,.2)";
      g.fillRect(x + 2, y + k + 2, a - 4, 1.5);
    }
    g.strokeStyle = "rgba(0,0,0,.35)";
    g.lineWidth = 2;
    g.strokeRect(x, y, a, b);
  };
  const dark = (x, y, a, b) => {
    const q = g.createLinearGradient(x, y, x + a * 0.6, y + b);
    q.addColorStop(0, "#6d8290");
    q.addColorStop(0.5, "#2c363d");
    q.addColorStop(1, "#171c20");
    g.fillStyle = q;
    g.fillRect(x, y, a, b);
  };
  const cooler = (x, y) => {
    g.fillStyle = "rgba(40,34,26,.4)";
    g.fillRect(x + 4, y + 5, 50, 34);
    g.fillStyle = "#dfdcd3";
    g.fillRect(x, y, 50, 34);
    g.fillStyle = "#8c8f8d";
    g.beginPath();
    g.arc(x + 18, y + 17, 13, 0, 7);
    g.fill();
    g.fillStyle = "#54585a";
    g.beginPath();
    g.arc(x + 18, y + 17, 4, 0, 7);
    g.fill();
  };
  // a tall window with shutters folded back, in rough stone
  on("stone", (w, h) => {
    rough(w, h, "#cdc0a3");
    g.fillStyle = "#e3d6b8";
    g.fillRect(78, 46, 100, 146);
    dark(88, 56, 80, 128);
    g.fillStyle = "#efece2";
    g.fillRect(125, 56, 5, 128);
    g.fillRect(88, 98, 80, 4);
    slats(40, 54, 40, 132, "#56765a");
    slats(176, 54, 40, 132, "#56765a");
    g.fillStyle = "#b9a67e";
    g.fillRect(70, 190, 116, 9);
  });
  // a balcony: its door and window in the shade behind an iron rail, washing on the line, a cooler
  on("loggia", (w, h) => {
    plaster(w, h, "#d8cbae");
    g.fillStyle = "#4a443a";
    g.fillRect(16, 26, w - 32, h - 26);
    slats(34, 44, 66, h - 44, "#c9c2ae", 8);
    dark(100, 44, 46, h - 44);
    slats(168, 60, 62, 96, "#8c7a5c", 8);
    const q = g.createLinearGradient(0, 26, 0, 96);
    q.addColorStop(0, "rgba(10,8,6,.62)");
    q.addColorStop(1, "rgba(10,8,6,0)");
    g.fillStyle = q;
    g.fillRect(16, 26, w - 32, 70);
    for (let x = 34; x < 226; x += 15 + r() * 8) {
      g.fillStyle = `hsl(${r() * 360},${25 + r() * 45}%,${42 + r() * 40}%)`;
      g.fillRect(x, 132, 13, 22 + r() * 16);
    }
  });
  // a balcony that was closed long ago: a wide row of plastic blinds over a low wall
  on("salon", (w, h) => {
    plaster(w, h, "#cfc3a8");
    g.fillStyle = "#6d6555";
    g.fillRect(10, 40, w - 20, 112);
    ["#e6e2d6", "#d9d4c6", "#efece2", "#dcd7c9"].forEach((c, i) => {
      const shut = [112, 70, 112, 48][i];
      dark(14 + i * 58, 44, 54, 104);
      slats(14 + i * 58, 44, 54, shut - 8, c, 6);
    });
    g.fillStyle = "#b8ab8e";
    g.fillRect(4, 152, w - 8, 8);
    streak(w, h, 7, 0.3, 160);
    cooler(166, 182);
  });
  on("ashlar", (w, h) => rough(w, h, "#d0c3a6"));
  // offices of the forties: sawn stone, a pair of square windows with white blinds
  on("clad", (w, h) => {
    base("#cdb88f", w, h, 300);
    g.strokeStyle = "rgba(90,72,44,.28)";
    g.lineWidth = 1.5;
    for (let y = 0; y < 7; y++) g.strokeRect(-2, (y * h) / 7, w + 4, h / 7);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 4; x++) g.fillStyle = `rgba(90,72,44,${r() * 0.12})`, g.fillRect(x * 64 + (y % 2) * 32, (y * h) / 7, 63, h / 7 - 1); // prettier-ignore
    grit(w, h, 0.5);
    for (const x of [28, 146]) {
      g.fillStyle = "#e6dcc2";
      g.fillRect(x - 7, 66, 96, 112);
      dark(x, 73, 82, 98);
      slats(x, 73, 82, 30 + r() * 46, "#e9e6dc", 7);
    }
  });
  // plaster with two small windows, one of them the kitchen's
  on("white", (w, h) => {
    plaster(w, h, "#ddd3bd");
    for (const [x, y, a, b, c] of [[34, 62, 70, 92, "#e9e5da"], [168, 62, 46, 54, "#7f8d86"]]) { // prettier-ignore
      g.fillStyle = "#b3a78d";
      g.fillRect(x - 6, y - 6, a + 12, b + 14);
      dark(x, y, a, b);
      slats(x, y, a, b * 0.45, c, 6);
    }
    cooler(166, 146);
    g.fillStyle = "#8f8a80";
    g.fillRect(140, 0, 5, h);
  });
  // from far away: three floors, three windows across
  on("tower", (w, h) => {
    plaster(w, h, "#d2c6aa");
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 3; x++) {
        const [a, b] = [x * 85 + 12, y * 85 + 18];
        if ((x + y * 2) % 3 === 0) {
          g.fillStyle = "#4a443a";
          g.fillRect(a, b, 62, 52);
          g.fillStyle = "#8f897c";
          g.fillRect(a - 4, b + 32, 70, 22);
        } else {
          dark(a + 14, b + 4, 32, 40);
          g.fillStyle = "#6d8068";
          g.fillRect(a + 2, b + 4, 11, 40);
          g.fillRect(a + 47, b + 4, 11, 40);
        }
      }
  });
  // the iron rail of a balcony, with the shade behind it
  on("rail", (w, h) => {
    g.fillStyle = "#6a6151";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(${pick(["200,190,160", "60,52,42", "150,120,90"])},.28)`;
      g.fillRect(r() * w, 12, 10 + r() * 26, h - 24);
    }
    g.fillStyle = "#24282a";
    g.fillRect(0, 0, w, 10);
    g.fillRect(0, h - 14, w, 7);
    for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 5, h);
    g.strokeStyle = "#24282a";
    g.lineWidth = 4;
    for (let x = 24; x < w; x += 64) {
      g.beginPath();
      g.arc(x, h * 0.5, 15, 0, 7);
      g.stroke();
    }
  });
  // shops: clothes to the ceiling, a window with shelves, and one that is shut for good
  on("shopA", (w, h) => {
    g.fillStyle = "#2a2622";
    g.fillRect(0, 0, w, h);
    const q = g.createLinearGradient(0, 0, 0, h);
    q.addColorStop(0, "#fff0c8");
    q.addColorStop(0.5, "#b98d52");
    q.addColorStop(1, "#2b231b");
    g.fillStyle = q;
    g.fillRect(8, 14, w - 16, h - 20);
    // in the depth: rails of clothes, one behind the other, darker towards the floor
    for (const [y, l, s] of [[26, 58, 0.7], [96, 54, 0.85], [166, 66, 1]]) // prettier-ignore
      for (let x = 10; x < w - 16; x += 7 + r() * 5) {
        const hue = pick([210, 220, 0, 350, 30, 40, 280, 160, 200]);
        g.fillStyle = `hsl(${hue + r() * 14},${8 + r() * 42}%,${(16 + r() * 48) * s}%)`;
        g.fillRect(x, y, 9 + r() * 6, l - 6 + r() * 14);
        g.fillStyle = "rgba(0,0,0,.35)";
        g.fillRect(x, y, 2, l);
      }
    const deep = g.createLinearGradient(0, 0, 0, h);
    deep.addColorStop(0, "rgba(255,226,170,.28)");
    deep.addColorStop(0.35, "rgba(20,14,8,.12)");
    deep.addColorStop(1, "rgba(12,8,5,.62)");
    g.fillStyle = deep;
    g.fillRect(8, 14, w - 16, h - 20);
    g.fillStyle = "#120f0c";
    g.fillRect(104, 58, 52, h - 58);
    g.fillStyle = "rgba(255,220,150,.5)";
    g.fillRect(112, 64, 36, 10);
  });
  on("shopB", (w, h) => {
    g.fillStyle = "#ded8ca";
    g.fillRect(0, 0, w, h);
    for (const [x, a] of [[10, 116], [138, 108]]) { // prettier-ignore
      const q = g.createLinearGradient(0, 16, 0, h);
      q.addColorStop(0, "#e9dfb8");
      q.addColorStop(0.4, "#6f7f78");
      q.addColorStop(1, "#232c2d");
      g.fillStyle = q;
      g.fillRect(x, 16, a, h - 30);
      for (const y of [84, 130, 176, 222]) {
        g.fillStyle = "rgba(20,18,15,.7)";
        g.fillRect(x, y + 12, a, 4);
        for (let k = x + 4; k < x + a - 8; k += 7 + r() * 7) {
          g.fillStyle = `hsl(${pick([20, 30, 0, 200, 210, 45, 350])},${20 + r() * 35}%,${22 + r() * 42}%)`;
          const s = 9 + r() * 12;
          g.fillRect(k, y + 12 - s, 5 + r() * 6, s);
        }
      }
      // what the street throws back
      g.fillStyle = "rgba(255,255,255,.12)";
      g.beginPath();
      g.moveTo(x + a * 0.3, 16);
      g.lineTo(x + a * 0.62, 16);
      g.lineTo(x + a * 0.24, h - 14);
      g.lineTo(x, h - 14);
      g.lineTo(x, h * 0.62);
      g.fill();
    }
    g.fillStyle = "#c8202c";
    g.fillRect(24, 34, 62, 34);
    g.fillStyle = "#fff";
    g.font = "900 26px Heebo, Arial, sans-serif";
    g.textAlign = "center";
    g.fillText("1+1", 55, 60);
  });
  on("shopC", (w, h) => {
    slats(4, 8, w - 8, h - 8, "#a9aaa4", 11);
    g.lineWidth = 9;
    g.lineJoin = g.lineCap = "round";
    for (const [c, k] of [["#2f7fb4", 0], ["#15181c", 1]]) { // prettier-ignore
      g.strokeStyle = c;
      g.lineWidth = k ? 4 : 13;
      g.beginPath();
      g.moveTo(40, 170);
      g.bezierCurveTo(50, 80, 90, 90, 84, 150);
      g.bezierCurveTo(100, 90, 140, 90, 130, 160);
      g.bezierCurveTo(150, 80, 210, 100, 176, 146);
      g.bezierCurveTo(160, 176, 220, 180, 224, 130);
      g.stroke();
    }
    streak(w, h, 6, 0.25);
  });
}
