// A TV that cannot draw the race itself (an older Chromecast: 1 picture a second) shows it as video from the phone that leads the room (film.js).
// Only this small page is loaded there: the waiting screen, the video, and the words over it.
import { connect } from "./net.js";
import { drawQr } from "./qr.js";
import { CARS } from "../race/sim.js";
import { showTable, callIt } from "./director.js";
const $ = (id) => document.getElementById(id),
  stage = $("stage"),
  Q = new URLSearchParams(location.search),
  kept = (() => {
    try {
      return sessionStorage.getItem("kart.tv");
    } catch {
      return null;
    }
  })(),
  code = /^\d{4}$/.test(Q.get("tv") || "") ? Q.get("tv") : kept || String(1000 + Math.floor(Math.random() * 9000));
try {
  sessionStorage.setItem("kart.tv", code);
} catch {
  /* inside another page */
}
const video = document.createElement("video");
Object.assign(video, { id: "film", muted: true, autoplay: true, playsInline: true });
$("gl").replaceWith(video);
$("map").remove();
stage.style.width = "100%";
stage.style.height = "100%";
drawQr($("qr"), new URL(`./?room=${code}`, location.href).href, 8);
$("tvCode").textContent = code;
$("msg").textContent = "";
let me = 0,
  phones = [],
  pc = null,
  asked = 0,
  tries = 0,
  mode = "",
  alone = 0,
  timer;
const show = (m) => {
  mode = m;
  stage.className = `tv film ${m === "wait" ? "menu wait" : m === "menu" ? "menu lobby" : m === "podium" ? "race end podium" : "race"}`;
};
show("wait");
const say = (text, ms, small) => {
  $("msg").textContent = text;
  $("msg").className = small ? "small" : "";
  clearTimeout(timer);
  timer = setTimeout(() => ($("msg").textContent = ""), ms);
};
const live = () => pc && /connected|completed/.test(pc.iceConnectionState),
  hangUp = () => {
    pc?.close();
    pc = null;
  };
const ask = () => {
  if (!phones.length || !me) return;
  asked = performance.now();
  tries++;
  hangUp();
  net.send({ k: "eyes", id: me }, "P");
};
const net = connect(code, "tv", async (m) => {
  if (m.k === "peers") {
    const lead = phones[0];
    me = m.you;
    phones = m.phones;
    if (phones.length) alone = 0;
    if (phones[0] !== lead) {
      tries = 0;
      ask();
    }
  } else if (m.k === "full") $("tvHint").textContent = "יש כבר הרבה מסכים בחדר הזה";
  else if (m.k === "menu") {
    show("menu");
    const all = m.all || [];
    $("tvName").style.fontSize = all.length > 1 ? "3vw" : "";
    $("tvName").textContent =
      all.length > 1 ? all.map(([c, , nick]) => callIt(CARS[c], nick)).join(" · ") : callIt(CARS[m.car], all[0]?.[2]);
  } else if (m.k === "race") {
    $("feed").textContent = "";
    showTable($, { way: "", rows: [] });
    show("race");
  } else if (m.k === "podium") {
    say("", 0);
    show("podium");
  } else if (m.k === "count") say(m.n > 0 ? String(m.n) : "סעו!", 900);
  else if (m.k === "title") say(m.text, 1900, true);
  else if (m.k === "table") showTable($, m);
  else if (m.k === "feed") {
    const d = document.createElement("div");
    d.textContent = m.text;
    $("feed").prepend(d);
    while ($("feed").children.length > 3) $("feed").lastChild.remove();
    setTimeout(() => d.remove(), 3200);
  } else if (m.k === "call" && m.to === me) {
    hangUp();
    const p = (pc = new RTCPeerConnection());
    p.ontrack = (e) => {
      video.srcObject = e.streams[0];
      if (e.receiver && "playoutDelayHint" in e.receiver) e.receiver.playoutDelayHint = 0.12;
      /* a little behind, but even: Wi-Fi does not deliver evenly */ video.play().catch(() => {});
    };
    try {
      await p.setRemoteDescription({ type: "offer", sdp: m.sdp });
      await p.setLocalDescription(await p.createAnswer());
      if (p.iceGatheringState !== "complete")
        await new Promise((done) => {
          p.onicegatheringstatechange = () => p.iceGatheringState === "complete" && done();
          setTimeout(done, 1500);
        });
      if (p === pc) net.send({ k: "answer", id: me, sdp: p.localDescription.sdp }, "P");
    } catch {
      /* asked again below */
    }
  }
});
setInterval(() => {
  const t = performance.now();
  if (!phones.length) {
    if (mode !== "wait" && t - (alone ||= t) > 12000) {
      hangUp();
      show("wait");
    }
    return;
  }
  if (live()) {
    tries = 0;
    if ($("tvName").dataset.lost) {
      delete $("tvName").dataset.lost;
      say("", 0);
    }
    return;
  }
  if (t - asked > 6000) ask();
  if (tries > 2) {
    $("tvName").dataset.lost = 1;
    say("התמונה לא מגיעה. הטלפון והטלוויזיה צריכים להיות באותה רשת Wi‑Fi", 8000, true);
  }
}, 1000);
// how well the pictures arrive: the phone sends smaller ones when this screen cannot follow
let was = null;
setInterval(async () => {
  if (!live() || !me) {
    was = null;
    return;
  }
  const s = [...(await pc.getStats()).values()].find(
    (q) => q.type === "inbound-rtp" && (q.kind || q.mediaType) === "video",
  );
  if (!s) return;
  const now = {
      t: s.timestamp,
      got: s.framesReceived || 0,
      out: s.framesDecoded || 0,
      drop: s.framesDropped || 0,
      stuck: s.freezeCount || 0,
      lost: s.packetsLost || 0,
    },
    a = was;
  was = now;
  if (!a || now.t <= a.t) return;
  const d = (now.t - a.t) / 1000;
  net.send(
    {
      k: "seen",
      id: me,
      sent: Math.round((now.got - a.got) / d),
      fps: Math.round((now.out - a.out - (now.drop - a.drop)) / d),
      stuck: now.stuck - a.stuck,
      lost: now.lost - a.lost,
      w: s.frameWidth || 0,
    },
    "P",
  );
}, 2000);
try {
  navigator.wakeLock?.request("screen").catch(() => {});
} catch {
  /* old browser */
}
window.__screen = {
  get pc() {
    return pc;
  },
  video,
  get mode() {
    return mode;
  },
};
