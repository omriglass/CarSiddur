// The fleet (mirrors the real cars), equipment shapes and a seeded rng. Shared by the game and the level generator.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const STD = [{ a: 5, c: 0, b: 0 }, { a: 3, c: 1, b: 0 }, { a: 3, c: 0, b: 1 }, { a: 2, c: 2, b: 0 }];
export const DEFAULT_FLEET = [
  { name: "ברונו", configs: [...STD, { a: 2, c: 0, b: 2 }] },
  { name: "שרק", configs: STD },
  { name: "סילביה", configs: STD },
  { name: "חושי", configs: STD },
  { name: "מריסה", largeTrunk: true, configs: STD },
  { name: "ריטה", largeTrunk: true, configs: STD },
  { name: "טוסיה", largeTrunk: true, towHitch: true, configs: [{ a: 5, c: 0, b: 0 }, { a: 4, c: 1, b: 0 }, { a: 4, c: 0, b: 1 }, { a: 3, c: 2, b: 0 }] },
  { name: "מישל", configs: [{ a: 7, c: 0, b: 0 }, { a: 3, c: 3, b: 0 }, { a: 3, c: 0, b: 3 }, { a: 4, c: 2, b: 1 }, { a: 4, c: 1, b: 2 }] },
];
export const SHAPES = {
  B1: [[0, 0]], S1: [[0, 0], [1, 0]], S2: [[0, 0], [1, 0], [0, 1], [1, 1]], L3: [[0, 0], [0, 1], [1, 1]], I3: [[0, 0], [1, 0], [2, 0]],
  L4: [[0, 0], [0, 1], [0, 2], [1, 2]], T4: [[0, 0], [1, 0], [2, 0], [1, 1]], I4: [[0, 0], [1, 0], [2, 0], [3, 0]], Z4: [[0, 0], [1, 0], [1, 1], [2, 1]],
  P5: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
};
