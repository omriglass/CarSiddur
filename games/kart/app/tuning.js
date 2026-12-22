import { $, Q, store } from "./page.js";
import { CAM, F } from "./game.js";

// ---------- tuning panel (?tune=1) ----------
if (Q.has("tune")) {
  const box = $("tune"),
    RG = {
      top: [15, 50],
      accel: [5, 40],
      turn: [0.8, 3],
      steerIn: [3, 25],
      grip: [2, 20],
      driftGrip: [1, 9],
      driftTurn: [0.9, 2],
      driftHold: [0, 0.7],
      charge1: [0.3, 2],
      charge2: [0.8, 4],
      boost1: [0.2, 2],
      boost2: [0.4, 3],
      boostTop: [1, 1.8],
      boostPull: [15, 90],
      rug: [0.2, 1],
      knocked: [0.2, 1],
    },
    CG = { dist: [4, 16], height: [1.5, 10], ahead: [0, 20], lag: [2, 16], fov: [0.6, 1.4] };
  Object.assign(CAM, store.get("cam", {}));
  const rows = (o, rg, save) =>
    Object.entries(rg).forEach(([k, [a, b]]) => {
      const l = document.createElement("label");
      l.innerHTML = `<span>${k}</span><input type="range" min="${a}" max="${b}" step="${(b - a) / 200}" value="${o[k]}"><output>${(+o[k]).toFixed(2)}</output>`;
      l.querySelector("input").oninput = (e) => {
        o[k] = +e.target.value;
        l.querySelector("output").textContent = o[k].toFixed(2);
        save();
      };
      box.append(l);
    });
  rows(F, RG, () => store.set("feel", F));
  rows(CAM, CG, () => store.set("cam", CAM));
  const reset = document.createElement("button");
  reset.textContent = "reset all";
  reset.onclick = () => {
    localStorage.removeItem("kart.feel");
    localStorage.removeItem("kart.cam");
    location.reload();
  };
  const out = document.createElement("textarea");
  out.readOnly = true;
  out.style.cssText = "width:100%;height:90px;user-select:text;-webkit-user-select:text";
  const show = document.createElement("button");
  show.textContent = "show values";
  show.onclick = () => {
    out.value = JSON.stringify({ F, CAM }, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v));
    out.select();
  };
  box.append(reset, show, out);
  $("tuneBtn").style.display = "block";
  $("tuneBtn").onclick = () => box.classList.toggle("open");
}
