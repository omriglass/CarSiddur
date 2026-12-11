// The bot coordinator: best fit (least gap), prefers merges and back-to-back rides, makes mistakes.
export const LEVELS = {
  easy:   { label: "קל",   delay: [4.5, 8],   mistake: 0.3,  flex: false, timer: 1.35 },
  normal: { label: "רגיל", delay: [3, 5.5],   mistake: 0.12, flex: false, timer: 1 },
  hard:   { label: "קשה",  delay: [1.5, 3.2], mistake: 0.03, flex: true,  timer: 0.85 },
};
export function botChoose(board, p, lvl, r) {
  const opts = [];
  const shifts = lvl.flex ? [0, 30, -30, 60, -60] : [0];
  for (const sh of shifts) {
    for (let c = 0; c < board.cars.length; c++) {
      const ev = board.evaluate(c, p, sh);
      if (!ev.ok) continue;
      let gapBefore = ev.dep - 360, gapAfter = 1320 - ev.ret;
      for (const x of board.rides[c]) { if (x.ret <= ev.dep) gapBefore = Math.min(gapBefore, ev.dep - x.ret); if (x.dep >= ev.ret) gapAfter = Math.min(gapAfter, x.dep - ev.ret); }
      const used = board.rides[c].length ? 8 : 0;
      const score = (ev.kind === "merge" ? 100 : 0) + (ev.adj ? 40 : 0) - Math.min(gapBefore, 240) / 30 - Math.min(gapAfter, 240) / 30 + used + r() * 6 - Math.abs(sh) / 6;
      opts.push({ c, sh, score });
    }
    if (opts.length) break;
  }
  if (r() < lvl.mistake) { // slip: wrong car (may not even fit) or give up
    const k = r();
    if (k < 0.35) return null;
    return { c: Math.floor(r() * board.cars.length), sh: 0 };
  }
  if (!opts.length) return null;
  opts.sort((a, b) => b.score - a.score);
  return opts[0];
}
