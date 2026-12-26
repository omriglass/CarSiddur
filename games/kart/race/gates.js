// A ski run for cars: gates stand right and left of the middle in turn, one slide apart, so that a straight road is driven in a zigzag of slides, each with its push.
// T.gates = [{ s, d, k, run, x, z }], in driving order; run = which stretch it belongs to. Pure code: the rules, and how a computer driver takes them.
import { angDiff } from "./track.js";
import { FEEL } from "./sim.js";

/** Measured with a driver who slides from gate to gate: at this distance a slide is just long enough for its push, and every gate can be reached. */
const APART = 44; // metres from one gate to the next
const ASIDE = 4.2; // of the middle of a gate from the middle of the road
export const OPEN = 3; // half the width of a gate
const LEAD = 26; // the line begins and ends so far before and after a run of gates
const CALM = 50; // and after the last gate it goes on in the middle, until the last slide has come to an end
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Gates on every stretch that is long and almost straight. shut = [[from, to] …]: none there. */
export function makeGates(T, shut) {
  const free = (s) => {
    const [a, b] = [T.at(s - APART / 2), T.at(s + APART / 2)];
    return Math.abs(angDiff(b.th, a.th)) < 0.42 && !shut.some(([u, v]) => s > u && s < v);
  };
  const L = [];
  let [side, run] = [1, 0];
  for (let s = APART; s < T.len - LEAD; s += L.at(-1)?.s === s ? APART : 4) {
    if (!free(s)) continue;
    if (L.length && s - L.at(-1).s > APART + 1) run++;
    L.push({ s, d: side * ASIDE, run });
    side = -side;
  }
  const many = L.map((g) => L.filter((o) => o.run === g.run).length); // one or two alone are not a slalom
  return L.filter((_, i) => many[i] > 2).map((g, k) => ({ ...T.on(g.s, g.d), ...g, k }));
}

/** Where on the road the line through the gates runs at s (metres to the right of the middle), or null where there is none. */
export function lineAt(T, s) {
  const q = T.wrap(s);
  const L = T.gates;
  const i = L.findIndex((g) => g.s >= q);
  const [a, b] = [L.at(i < 0 ? -1 : i - 1), L[i]];
  const soft = (u) => (1 - Math.cos(clamp(u, 0, 1) * Math.PI)) / 2;
  if (i > 0 && a.run === b.run) return a.d + (b.d - a.d) * soft((q - a.s) / (b.s - a.s));
  if (b && b.s - q < LEAD) return b.d * soft(1 - (b.s - q) / LEAD);
  if (i && q - a.s < LEAD) return a.d * soft(1 - (q - a.s) / LEAD);
  return i && q - a.s < LEAD + CALM ? 0 : null;
}

/** Who drives between the poles gets a little fuel, more when sliding or still pushed by the last slide. c.row = how many gates in a row. */
export function passGates(R, c, i) {
  for (const g of R.T.gates) {
    if (Math.abs(g.s - c.s) > 1.3 || c.gate === g.k) continue;
    c.gate = g.k;
    const through = Math.abs(c.d - g.d) < OPEN && !(c.air > 2);
    c.row = through ? (c.row || 0) + 1 : 0;
    if (!through) continue;
    R.act.style(i, c.drift || c.boost > 0 ? 0.08 : 0.04);
    R.act.say("gate", i, { k: g.k, n: c.row, own: true });
  }
}

/** The better computer drivers slide from gate to gate, as a good player does; the others go straight on. Answers { steer, hold }, or null where there are no gates. */
export function ski(R, c, m, skill) {
  const { T, r } = R;
  const look = 6 + c.v * 0.3;
  const d = lineAt(T, c.s + look);
  if (d === null || lineAt(T, c.s) === null) return null;
  const part = Math.floor(c.s / (APART * 5)) + c.lap * 100; // now and then somebody has had enough of it for a while
  if (m.part !== part) {
    m.part = part;
    m.skis = r() < (skill - 0.35) * 1.8;
  }
  if (!m.skis) return null;
  const q = T.on(c.s + look, d);
  const err = -angDiff(Math.atan2(q.x - c.x, q.z - c.z), c.mv); // + = the line is to the right
  if (!c.drift) {
    const turn = Math.abs(err) > 0.1 && Math.abs(c.st) > 0.24 && Math.sign(c.st) === Math.sign(err);
    return { steer: clamp(err * 5, -1, 1), hold: turn && c.hop <= 0 };
  }
  const inwards = err * c.drift;
  // it turns too far already: let go, a little later when the push is not there yet
  if (inwards < (c.level ? -0.02 : -0.16)) return { steer: -c.drift, hold: false };
  const full = FEEL.driftTurn * FEEL.turn * 0.86;
  return { steer: clamp((inwards * 5) / full - 1 + FEEL.driftHold, -FEEL.driftHold, FEEL.driftHold) * (c.drift / FEEL.driftHold), hold: true }; // prettier-ignore
}
