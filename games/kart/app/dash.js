// The speedometer: a round face with a ring of strokes that fills, like a rev counter,, and the number in the middle.
/** MAX = where the ring is full: a motorway needs another one. */
export function buildDash(el, MAX = 180) {
  const arc = 'd="M21.7 78.300a40 40 0 1 1 56.600 0" fill="none" pathLength="100"';
  el.innerHTML = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" class="face"/><path ${arc} class="rest"/><path ${arc} class="red" stroke-dasharray="0 84 16"/><path ${arc} class="full" stroke-dasharray="100 200" stroke-dashoffset="100"/><path ${arc} class="cuts" stroke-dasharray="1.1 2.9"/></svg><b>0</b><small>קמ״ש</small>`;
  const ring = el.querySelector(".full");
  const num = el.querySelector("b");
  let shown = -1;
  let pos = 0;
  let drawn = -1;
  return {
    speed(v, hot) {
      pos += (v - pos) * 0.25;
      const at = Math.round((Math.min(MAX, pos) / MAX) * 200) / 2;
      if (at !== drawn) ring.style.strokeDashoffset = 100 - (drawn = at);
      const n = Math.round(v);
      if (n !== shown) num.textContent = shown = n;
      el.classList.toggle("hot", hot);
    },
  };
}
