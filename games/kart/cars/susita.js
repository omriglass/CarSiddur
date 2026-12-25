// ההגשמה: a little Susita estate, the first car of the kibbutz. A body of glass fibre from Haifa, after photographs of the Susita 12 (none is shipped), a little shorter and rounder than it was.
// Everybody kept a part of it (story/data.js, EPILOGUE), so no two panels have one colour. The colours are painted half see-through, twice: so they stay lacquer (carparts.js: substance).
import { car, fill, line, smooth, dot, sheen, gaps, handle, lips, rim, screen, BLACK, CHROME, GAP } from "./shared.js";
const A = [62, 274];
const C = {
  orange: "rgba(232,116,44,.79)",
  teal: "rgba(38,150,146,.79)",
  mustard: "rgba(236,182,44,.79)",
  sky: "rgba(92,164,220,.79)",
  green: "rgba(64,140,70,.79)",
  plum: "rgba(126,78,160,.79)",
};
/** A panel in the colour of whoever kept it. */
const panel = (g, p, c) => {
  fill(g, p, c);
  fill(g, p, c);
  line(g, [...p, p[0]], GAP, 1.1);
};
const WHITE = [[0, 0], [0, 200], [360, 200], [360, 0]]; // prettier-ignore

export default car({
  id: "susita",
  length: 350,
  width: 146,
  height: 146,
  track: 1.25,
  axles: A,
  arch: { r: 0.33, y: 0.29 },
  wheel: { r: 0.285, w: 0.16 },
  tension: 0.3,
  beyond: 0.34, // how far its floor goes on before and behind the axles
  ends: { front: 0.17, frontLen: 40, rear: 0.12, rearLen: 34, frontZone: 0.34, rearZone: 0.42 },
  curves: {
    top: [[0, 52], [1.5, 70], [4, 79], [10, 84], [30, 88.5], [60, 92], [90, 94.5], [101, 96], [108, 102], [122, 120], [134, 134], [142, 140], [156, 143.6], [190, 146], [240, 146], [290, 144.4], [316, 142], [327, 138], [333, 130], [339, 112], [344, 94], [347, 76], [350, 48]], // prettier-ignore
    bottom: [[0, 30], [18, 27], [90, 24], [250, 24], [318, 28], [350, 37]], // prettier-ignore
    half: [[0, 61], [16, 68], [50, 71.5], [110, 73], [260, 73], [325, 71], [350, 65]], // prettier-ignore
    shoulderY: [[0, 48], [5, 70], [20, 80], [60, 85.5], [100, 89], [140, 90.5], [240, 91.5], [320, 92], [340, 88], [350, 46]], // prettier-ignore
    shoulder: [[0, 57], [20, 65.5], [60, 69], [110, 70.5], [240, 70.5], [320, 68.5], [350, 61]], // prettier-ignore
    rail: [[0, 45], [30, 57], [98, 63], [116, 60.5], [142, 57], [200, 56.5], [300, 56], [326, 55.5], [338, 58], [350, 57]], // prettier-ignore
    crown: [[0, 3], [50, 4.5], [98, 2], [142, 5], [200, 6.5], [300, 6], [328, 4], [350, 2]], // prettier-ignore
  },
  mirror: (z) => [0.79, 0.98, z(124)],
  plates: (z) => [
    [0.42, z(0) + 0.035, 0],
    [0.62, z(348) - 0.01, Math.PI],
  ],
  flag: (z) => [0.63, 1.12, z(286)],
  /** What stands on it, see carkit.js: a rack of thin tubes, luggage of ten people, the horn of Avner, and the hen of the first day. */
  load: true,
  paint: {
    side(g) {
      // the wing in front, the door, the side behind it
      panel(g, [[0, 28], [14, 27], [96, 24.5], [99, 60], [102, 93], [60, 90], [22, 84], [6, 79], [0, 74]], C.orange); // prettier-ignore
      panel(g, [[104, 27], [188, 25], [188, 92.5], [106, 91]], C.teal); // prettier-ignore
      panel(g, [[190, 25], [300, 27], [322, 30], [350, 34], [350, 92], [190, 92.5]], C.mustard); // prettier-ignore
      fill(g, [[0, 12], [0, 28], [18, 26], [90, 24.5], [250, 24.5], [318, 28], [350, 36], [350, 12]], "rgba(14,16,20,.92)"); // prettier-ignore
      // a strip of the old white under the windows, and one of chrome
      line(g, [[8, 74.5], [60, 78.5], [120, 80.5], [338, 80.5]], "rgba(250,248,240,.79)", 5); // prettier-ignore
      line(g, [[8, 74.5], [60, 78.5], [120, 80.5], [338, 80.5]], "rgba(250,248,240,.79)", 5); // prettier-ignore
      line(g, [[8, 71.6], [60, 75.6], [120, 77.6], [338, 77.6]], CHROME, 1.3); // prettier-ignore
      // glass: the door, and the long one behind
      smooth(g, [[113, 96], [127, 114], [143, 131], [152, 134.5], [170, 136], [182, 136], [182, 96.5], [150, 96]], sheen(g, 137, 95)); // prettier-ignore
      smooth(g, [[194, 96.5], [194, 136], [240, 136], [300, 133.5], [318, 131.5], [326, 114], [330, 97]], sheen(g, 137, 95)); // prettier-ignore
      line(g, [[252, 135.5], [252, 97]], "#d9dde0", 2); // prettier-ignore
      line(g, [[111, 94.6], [331, 95]], CHROME, 1.5); // prettier-ignore
      gaps(g, [[104, 93], [103, 60], [105, 27]], [[188, 138], [188, 26]], [[330, 95], [340, 60], [338, 40]]); // prettier-ignore
      handle(g, 163, 86.5, 17, CHROME);
      // the cap of the tank, screwed on by hand
      dot(g, 302, 69, 6, 6, CHROME);
      dot(g, 302, 69, 4, 4, "#8d959b");
      // a lamp that turns out of the corner, and the tail lamp
      dot(g, 7, 64, 2.6, 3.6, "#f0a03a");
      fill(g, [[341, 60], [350, 60], [350, 80], [342, 80]], "#7c0d17"); // prettier-ignore
      fill(g, [[343, 66], [350, 66], [350, 74], [343, 74]], "#e02a35"); // prettier-ignore
      // bumpers of thin chrome
      fill(g, [[0, 36], [15, 37], [15, 45], [0, 45]], CHROME); // prettier-ignore
      fill(g, [[350, 39], [330, 39], [330, 47], [350, 47]], CHROME); // prettier-ignore
      lips(g, A, 29, 34.5);
    },
    top(g) {
      fill(g, WHITE, "rgba(250,247,238,.6)");
      panel(
        g,
        [
          [9, -2],
          [9, 44],
          [30, 56],
          [98, 61],
          [98, -2],
        ],
        C.sky,
      ); // the bonnet
      panel(
        g,
        [
          [143, -2],
          [143, 57],
          [326, 55],
          [326, -2],
        ],
        C.plum,
      ); // the roof
      line(g, [[12, 0], [96, 0]], "rgba(255,255,255,.5)", 2); // prettier-ignore
      screen(g, [103, 116, 62], [139, 143, 53]);
      line(g, [[150, 48], [320, 47]], "rgba(0,0,0,.3)", 1.2); // prettier-ignore
    },
    front(g) {
      panel(g, [[74, 26], [74, 84], [46, 86], [42, 48], [42, 26]], C.orange); // prettier-ignore
      // a wide mouth with a net of chrome, between two round lamps
      smooth(g, [[-14, 53], [34, 53], [39, 60], [36, 74], [-14, 77]], BLACK); // prettier-ignore
      for (let y = 57; y < 75; y += 4.2) line(g, [[0, y], [36, y]], CHROME, 1.2); // prettier-ignore
      for (let x = 0; x < 36; x += 7) line(g, [[x, 54], [x, 76]], CHROME, 0.9); // prettier-ignore
      line(g, [[0, 77.5], [35, 75], [40, 61], [35, 52], [0, 52]], CHROME, 2); // prettier-ignore
      dot(g, 54, 67, 11.5, 11.5, CHROME);
      dot(g, 54, 67, 9.6, 9.6, "#39444d");
      dot(g, 54, 67, 8.4, 8.4, "#e4f0f6");
      dot(g, 51.5, 70, 3, 3, "#ffffff");
      dot(g, 56, 52, 4, 3, "#f0a03a");
      fill(g, [[0, 36.5], [73, 38], [73, 45], [0, 45.5]], CHROME); // prettier-ignore
      line(g, [[0, 43.5], [73, 43]], "#ffffff", 1); // prettier-ignore
      fill(g, [[24, 33], [30, 33], [30, 50], [24, 50]], CHROME); // prettier-ignore
      fill(g, [[0, 0], [80, 0], [80, 28], [0, 30]], "#15171a"); // prettier-ignore
    },
    rear(g) {
      panel(
        g,
        [
          [-2, 50],
          [54, 50],
          [57, 90],
          [53, 134],
          [46, 140],
          [-2, 141],
        ],
        C.green,
      ); // the door at the back
      panel(g, [[55, 30], [74, 30], [74, 92], [58, 92]], C.mustard); // prettier-ignore
      smooth(g, [[-16, 97], [50, 97], [49, 118], [44, 131], [-16, 132.5]], sheen(g, 133, 96)); // prettier-ignore
      line(g, [[0, 94], [52, 94]], CHROME, 1.4); // prettier-ignore
      fill(g, [[59, 58], [69, 58], [69, 82], [60, 82]], CHROME); // prettier-ignore
      fill(g, [[60.5, 59.5], [67.5, 59.5], [67.5, 73], [61, 73]], "#c21f2a"); // prettier-ignore
      fill(g, [[61, 74], [67.5, 74], [67.5, 80.5], [61.4, 80.5]], "#f0a03a"); // prettier-ignore
      handle(g, 8, 86, 16, CHROME);
      fill(g, [[0, 38.5], [73, 39.5], [73, 46.5], [0, 47]], CHROME); // prettier-ignore
      line(g, [[0, 45], [73, 44.7]], "#ffffff", 1); // prettier-ignore
      fill(g, [[0, 0], [80, 0], [80, 35], [0, 34]], "#15171a"); // prettier-ignore
    },
    /** A cap of chrome with a red heart, and a white ring round it. */
    wheel(g) {
      rim({ n: 10, spoke: [[0.1, 0.05], [0.74, 0.06]], bg: "#e9e6dc", col: "#dcd8cc", edge: "#f4f2ea" })(g); // prettier-ignore
      dot(g, 0, 0, 0.6, 0.6, "#cfd4d8");
      dot(g, 0, 0, 0.5, 0.5, "#e8ecee");
      dot(g, 0, 0, 0.2, 0.2, "#c21f2a");
      dot(g, 0, 0, 0.1, 0.1, "#ffffff");
    },
  },
});
