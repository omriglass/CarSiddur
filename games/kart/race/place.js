// A place that somebody knows by heart, laid over the ordinary map: its own houses, fences and walks replace what the map has there. Pure data in, data out,
// so that the rules (what stops a car) and the picture (world/giva.js) see the same thing. Places: places/<name>.js, in metres east and south of their own origin.

export const within = ([x, z], L) => {
  let c = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++)
    if (L[i][1] > z !== L[j][1] > z && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0])
      c = !c;
  return c;
};
/** Its metres → the kart's, and back. */
export const placeFrame = ({ shift }) => ({
  to: ([x, z]) => [-x - shift[0], shift[1] - z],
  from: ([x, z]) => [-x - shift[0], shift[1] - z],
});

/** A point of a house's own plan → metres of the place. */
export function planOf({ at, rot }) {
  const c = Math.cos((rot * Math.PI) / 180);
  const s = Math.sin((rot * Math.PI) / 180);
  return (x, y) => [at[0] + c * x + s * y, at[1] - s * x + c * y];
}
/** The four corners of a thing with a middle, a turn and a size. */
export function cornersOf({ at, rot = 0, size }) {
  const P = planOf({ at, rot });
  const [w, d] = [size[0] / 2, size[1] / 2];
  return [P(-w, -d), P(w, -d), P(w, d), P(-w, d)];
}

/** The definition of a track with def.place laid over its map. */
export function withPlace(def) {
  const G = def.place;
  const land = def.land;
  if (!G || !land || land.placed) return def;
  const { to, from } = placeFrame(G);
  const mine = (x, z) => within(from([x, z]), G.edge);
  const mean = (a, o) => {
    let x = 0;
    let z = 0;
    for (let i = o; i + 1 < a.length; i += 2) {
      x += a[i];
      z += a[i + 1];
    }
    const n = (a.length - o) / 2;
    return [x / n / 10, z / n / 10];
  };
  const houses = land.houses.filter((h) => !mine(...mean(h, 2)));
  const add = (L) => houses.push(["place", 0, ...L.flatMap((p) => to(p).map((v) => Math.round(v * 10)))]);
  for (const b of G.buildings) add(b.pts);
  for (const h of G.nevo) {
    const P = planOf(h);
    for (const [x0, y0, x1, y1] of h.floors) add([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]);
  }
  for (const u of G.utility) if (u.kind !== "pad" && u.kind !== "canopy") add(cornersOf(u));
  // footpaths and field tracks of the map give way to the real walks
  const keep = land.roads.map((w) => w[0] > 0 || !mine(...mean(w, 1)));
  const rails = [];
  for (const [, , ...L] of G.fences)
    for (let i = 0; i + 3 < L.length; i += 2) rails.push([...to([L[i], L[i + 1]]), ...to([L[i + 2], L[i + 3]])]);
  return {
    ...def,
    land: {
      ...land,
      placed: true,
      houses,
      rails,
      roads: land.roads.filter((_, i) => keep[i]),
      bits: land.bits.filter((_, i) => keep[i]),
      high: land.high.filter((h) => !mine(h[1], h[2])),
      begin: { ...land.begin, homes: 0 },
    },
  };
}
