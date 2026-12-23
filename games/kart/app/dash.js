// The speedometer: a real instrument, painted once, with a needle that turns.
const TAU = Math.PI * 2,
  A0 = Math.PI * 0.75,
  SWEEP = Math.PI * 1.5;
/** MAX = the last number on it: a motorway needs another one. */
export function buildDash(el, MAX = 180) {
  const at = (v) => A0 + (Math.min(MAX, v) / MAX) * SWEEP;
  el.innerHTML = '<canvas width="336" height="336"></canvas><u></u><s></s><b></b><small>קמ״ש</small><em></em>';
  const g = el.querySelector("canvas").getContext("2d"),
    R = 168,
    disc = (r, f) => {
      g.beginPath();
      g.arc(R, R, r, 0, TAU);
      g.fillStyle = f;
      g.fill();
    };
  const rim = g.createConicGradient(0.6, R, R);
  ["#f4f6f7", "#7c858b", "#2b3034", "#aeb6bb", "#ffffff", "#5d666c", "#23282c", "#98a1a6", "#f4f6f7"].forEach((c, i) =>
    rim.addColorStop(i / 8, c),
  );
  disc(166, "#0b0d0f");
  disc(163, rim);
  const inner = g.createLinearGradient(0, 10, 0, 326);
  inner.addColorStop(0, "#15181b");
  inner.addColorStop(1, "#9aa3a8");
  disc(148, inner);
  const face = g.createRadialGradient(R, R * 0.7, 10, R, R, 146);
  face.addColorStop(0, "#2a3036");
  face.addColorStop(0.6, "#14181b");
  face.addColorStop(1, "#050607");
  disc(144, face);
  g.save();
  g.beginPath();
  g.arc(R, R, 144, 0, TAU);
  g.clip();
  for (let r = 4; r < 92; r += 2) {
    g.strokeStyle = `rgba(255,255,255,${0.012 + (r % 4) * 0.006})`;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(R, R, r, 0, TAU);
    g.stroke();
  }
  g.restore(); // turned metal in the middle
  g.lineCap = "butt";
  g.lineWidth = 7;
  g.strokeStyle = "#e2361f";
  g.shadowColor = "#ff3a1c";
  g.shadowBlur = 12;
  g.beginPath();
  g.arc(R, R, 136, at(120), at(MAX));
  g.stroke(); // over 120 the cameras catch you
  g.shadowColor = "#ffb54a";
  g.shadowBlur = 7;
  for (let v = 0; v <= MAX; v += 5) {
    const a = at(v),
      big = v % (MAX > 200 ? 40 : 20) === 0;
    g.strokeStyle = big ? "#fff4df" : "#b7a98f";
    g.lineWidth = big ? 4 : 1.8;
    g.beginPath();
    g.moveTo(R + Math.cos(a) * 139, R + Math.sin(a) * 139);
    g.lineTo(R + Math.cos(a) * (big ? 120 : 130), R + Math.sin(a) * (big ? 120 : 130));
    g.stroke();
    if (v === (MAX > 200 ? 100 : 60) || v === (MAX > 200 ? 200 : 120)) {
      g.fillStyle = "#fff4df";
      g.font = "700 38px Arial,sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(v, R + Math.cos(a) * 88, R + Math.sin(a) * 88);
    }
  }
  const needle = el.querySelector("u"),
    num = el.querySelector("b");
  let shown = -1,
    pos = 0;
  return {
    speed(v, hot) {
      pos += (v - pos) * 0.25;
      needle.style.transform = `rotate(${at(pos) - Math.PI / 2}rad)`;
      const n = Math.round(v);
      if (n !== shown) {
        shown = n;
        num.textContent = n;
      }
      el.classList.toggle("hot", hot);
    },
  };
}
