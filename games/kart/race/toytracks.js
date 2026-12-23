// The ways of the toy cars, one after the other: where each runs, on what, and how high (metres of the place). race/toy.js turns such a list into a track.
// [house or "", x, y, height, what the road is from here on, mark]: g = grass, e = earth and walks, f = a floor, d = a deck, o = the orange track, v = glass,
// t = a trench that leads down or up, p = a pipe under the ground, r = a flat roof. Marks: start, edge (the road ends in the air), launch, dig, pipe, out, up …
import NEVO from "../places/nevo.js";
import GIVA from "../places/giva.js";

const FLOOR = 0.37;
const w = (x, z, y, kind, mark) => ["", x, z, y, kind, ...(mark ? [mark] : [])];

/** Nevo by night: through the living rooms of 5 and 7, down into the pipes of the kibbutz, up between the mobile homes, and a leap. */
const NIGHT = [
  w(291.7, -2.5, 0.05, "e", "start"),
  w(291.45, 0, 0.05, "e"),
  w(290.75, 2.6, 0.05, "e"),
  w(289.75, 4.7, 0.07, "e"),
  w(288.95, 6.2, 0.22, "o"),
  w(288.65, 7.63, FLOOR, "f"),
  w(288.5, 9.5, FLOOR, "f"),
  w(288.2, 11.6, FLOOR, "f"),
  w(287.75, 13.6, FLOOR, "f"),
  w(287.56, 15.05, FLOOR, "o"),
  w(287.65, 16.7, 0.14, "o"),
  w(288.35, 18.4, 0.08, "e"),
  w(289.05, 20.1, 0.22, "o"),
  w(289.31, 21.62, FLOOR, "f"),
  w(289.15, 23.4, FLOOR, "f"),
  w(288.7, 25.4, FLOOR, "f"),
  w(288.22, 27.4, FLOOR, "f"),
  w(288.06, 28.96, FLOOR, "o"),
  w(287.85, 30.45, 0.14, "o"),
  w(286.95, 31.9, 0.05, "e"),
  w(285.4, 32.4, 0.05, "e"),
  w(283.85, 31.6, 0.05, "e"),
  w(283.05, 30, 0.03, "t", "dig"),
  w(282.55, 27, -0.56, "t"),
  w(282.05, 24, -1.15, "p", "pipe"),
  w(281.5, 20.5, -1.22, "p"),
  w(280.3, 16, -1.3, "p"),
  w(279.2, 11.5, -1.36, "p"),
  w(279.4, 7, -1.36, "p"),
  w(281, 3.2, -1.36, "p"),
  w(283.3, 0, -1.36, "p"),
  w(284.7, -4, -1.36, "p"),
  w(286.4, -7.6, -1.3, "p"),
  w(287.7, -10.2, -1.2, "p"),
  w(288, -12.6, -1.15, "t", "out"),
  w(287.6, -15.6, -0.56, "t"),
  w(287.2, -18.6, 0.03, "e", "up"),
  w(287.35, -20.8, 0.05, "e"),
  w(288.6, -22.5, 0.05, "e"),
  w(290.4, -22.8, 0.05, "e"),
  w(292, -21.7, 0.1, "o", "launch"),
  w(293.05, -19.9, 0.62, "o"),
  w(293.75, -18.3, 1.25, "o", "edge"),
  w(294.75, -15.5, 0.5, "o"),
  w(295.2, -13.4, 0.12, "o"),
  w(295, -11.2, 0.05, "e"),
  w(293.9, -9.2, 0.05, "e"),
  w(292.7, -7.3, 0.05, "e"),
  w(292, -5, 0.05, "e"),
];

const ROOF = 4.16; // of the Peace Library, over the ground
/** The Giva: round the round library, over the roof of the Peace Library, a leap down, past the water tower and home through a drain. */
const CAMPUS = [
  w(221.3, -26.3, 0.04, "e", "start"),
  w(217.4, -26.5, 0.04, "e"),
  w(213.4, -25.9, 0.04, "e"),
  w(209.7, -23.9, 0.04, "e"),
  w(206.6, -20.6, 0.04, "e"),
  w(204, -16.7, 0.04, "g"),
  w(200.6, -14.2, 0.04, "g"),
  w(196.6, -13.2, 0.04, "g"),
  w(192, -13.4, 0.04, "g"),
  w(187.4, -15.2, 0.04, "g"),
  w(183.8, -18.4, 0.04, "g"),
  w(181.8, -22.8, 0.04, "g"),
  w(181.2, -27.6, 0.04, "g"),
  w(181.2, -32.4, 0.05, "o", "climb"),
  w(182, -36.8, 0.5, "o"),
  w(184.2, -40.6, 1.24, "o"),
  w(187.8, -43, 2.08, "o"),
  w(192.2, -43.9, 2.98, "o"),
  w(196.8, -43.7, 3.92, "o"),
  w(200.8, -43.5, 4.7, "o"), // over the wall round the roof,
  w(203.6, -44.4, 4.62, "o"),
  w(205.7, -46.6, 4.4, "o"),
  w(206.6, -50.4, ROOF + 0.04, "r"),
  w(207.4, -54.6, ROOF + 0.04, "r"),
  w(209.2, -58.8, ROOF + 0.04, "r"),
  w(212.6, -62.2, ROOF + 0.04, "r"),
  w(216.8, -64.6, ROOF + 0.04, "r"),
  w(220.8, -67.4, ROOF + 0.04, "r"),
  w(224.4, -71, ROOF + 0.04, "r"),
  w(229.4, -73.8, ROOF + 0.06, "o", "launch"),
  w(233.6, -74.6, ROOF + 0.18, "o"),
  w(236, -74.8, ROOF + 0.5, "o"),
  w(238, -75, ROOF + 0.92, "o", "edge"),
  w(241.8, -75.1, 2.75, "o"),
  w(244.7, -74.4, 1.95, "o"),
  w(247, -72.4, 1.15, "o"),
  w(248.3, -69.7, 0.42, "o"),
  w(248.8, -66.4, 0.05, "g"),
  w(248.7, -62.5, 0.04, "g"),
  w(248, -58, 0.04, "g"),
  w(246.9, -53.6, 0.04, "g"),
  w(245.6, -49.6, 0.04, "g"),
  w(244, -45.4, 0.02, "t", "dig"),
  w(242.9, -42.55, -0.56, "t"),
  w(241.8, -39.7, -1.15, "p", "pipe"),
  w(240.8, -36.4, -1.2, "p"),
  w(241.3, -32.4, -1.3, "p"),
  w(243.3, -29, -1.36, "p"),
  w(243.6, -25, -1.36, "p"),
  w(240.6, -21.9, -1.36, "p"),
  w(236.4, -21, -1.3, "p"),
  w(233.4, -21.8, -1.2, "p"),
  w(230.8, -23.2, -1.15, "t", "out"),
  w(228.2, -24.6, -0.56, "t"),
  w(225.6, -26, 0.02, "e", "up"),
];

/** Trees of the campus near the way: [x, z, kind, height]. */
const KIND = { p: "pine", o: "oak", j: "jacaranda", v: "olive", c: "cypress", b: "shrub", d: "palm", e: "eucalyptus" };
export const CAMPUS_BOX = [160, 268, -98, 6];
const campusTrees = Object.entries(GIVA.trees).flatMap(
  ([k, L]) =>
  Array.from({ length: L.length / 3 }, (_, i) => [L[i * 3] / 10, L[i * 3 + 1] / 10, KIND[k] || "oak", L[i * 3 + 2] / 10]), // prettier-ignore
);
const [X0, X1, Z0, Z1] = CAMPUS_BOX;
export const inCampusBox = ([x, z]) => x > X0 && x < X1 && z > Z0 && z < Z1;

export const WAYS = {
  night: {
    id: "night",
    name: "נבו בלילה – בתוך הצינורות",
    way: NIGHT,
    middle: [288, 5],
    laps: 2,
    night: true,
    through: ["5", "7"],
    trees: NEVO.trees,
    stand: [297.2, -19.5, 200],
  },
  campus: {
    id: "campus",
    name: "הגבעה – מכוניות צעצוע",
    way: CAMPUS,
    middle: [216, -44],
    laps: 2,
    scene: "campus",
    through: [],
    trees: campusTrees.filter(inCampusBox),
    stand: [231.5, -29.5, 150],
    roofs: [{ id: 1514732358, high: ROOF - 0.06 }],
  },
};
