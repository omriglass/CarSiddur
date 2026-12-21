// The phone films the race for a TV that cannot draw it (an older Chromecast). The director's picture is drawn beside the game's own, up to
// 30 times a second, and goes to the TV as video, straight over the home network. The words around it are sent as words (screen.js).
import { makeDirector, nameOf } from "./director.js";
const W = 960,
  H = 540,
  RATE = 3e6,
  AIM = 1 / 30; // an old Chromecast keeps up with 30 pictures of this size, but not with larger ones
/** draw(camera): the whole scene as that camera sees it. */
export function makeFilm({ G, T, R, ROOM, map, draw, hopY, highY, angDiff, fmt, POD }) {
  const eyes = new Map(),
    F = { shots: 0, seen: null },
    cv = document.createElement("canvas"),
    g = cv.getContext("2d", { alpha: false });
  cv.width = W;
  cv.height = H;
  let t = 0,
    n = 0,
    mean = 1 / 60,
    slim = 1,
    bad = 0,
    table = "",
    seed = null,
    stream = null;
  const tell = (m) => F.on && ROOM.tell(m),
    people = () => (ROOM.race ? ROOM.race.setup.owner.flatMap((p, i) => (p ? [i] : [])) : [G.race.me]),
    DIR = makeDirector({ G, T, R, hopY, highY, angDiff, fmt, title: (text) => tell({ k: "title", text }), people });
  Object.defineProperty(F, "on", { get: () => eyes.size > 0 });
  Object.defineProperty(F, "size", { get: () => eyes.size });
  F.dir = DIR;
  F.eyes = eyes;
  const drop = (id) => {
    const pc = eyes.get(id);
    eyes.delete(id);
    pc?.close();
    if (!eyes.size) {
      stream?.getTracks().forEach((q) => q.stop());
      stream = null;
    }
  };
  /** A TV asks for pictures. No server in between: both are at home, and their own addresses are enough. */
  async function call(id) {
    drop(id);
    if (!window.RTCPeerConnection || !cv.captureStream) return;
    const pc = new RTCPeerConnection();
    eyes.set(id, pc);
    table = "";
    stream ||= cv.captureStream(0);
    /* a picture goes out when it is finished, not when a clock says so */ const track = stream.getVideoTracks()[0];
    track.contentHint = "motion";
    pc.onconnectionstatechange = () => {
      if (/failed|closed/.test(pc.connectionState) && eyes.get(id) === pc) drop(id);
    };
    try {
      const out = pc.addTrack(track, stream),
        vp8 = RTCRtpSender.getCapabilities?.("video")?.codecs.filter((c) => /vp8|rtx/i.test(c.mimeType));
      if (vp8?.length)
        try {
          pc.getTransceivers()[0].setCodecPreferences(vp8);
        } catch {
          /* it chooses by itself */
        }
      await pc.setLocalDescription(await pc.createOffer());
      if (pc.iceGatheringState !== "complete")
        await new Promise((done) => {
          pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && done());
          setTimeout(done, 1500);
        });
      if (eyes.get(id) !== pc) return;
      ROOM.tell({ k: "call", to: id, sdp: pc.localDescription.sdp });
      pc.out = out;
    } catch {
      drop(id);
    }
  }
  async function answer(m) {
    const pc = eyes.get(m.id);
    if (!pc || pc.signalingState !== "have-local-offer") return;
    try {
      await pc.setRemoteDescription({
        type: "answer",
        sdp: m.sdp.replace(/a=rtpmap:(\d+) VP8\/90000\r\n/, "$&a=fmtp:$1 x-google-start-bitrate=2500\r\n"),
      });
      /* sharp from the start, not after ten seconds */ const p = pc.out.getParameters();
      p.degradationPreference = "maintain-framerate";
      for (const e of p.encodings) {
        e.maxBitrate = RATE / slim;
        e.maxFramerate = 30;
        e.scaleResolutionDownBy = slim;
      }
      await pc.out.setParameters(p);
    } catch {
      /* a little less sharp, or the TV asks again */
    }
  }
  /** What the TV says about the last two seconds. When it cannot follow, it gets smaller pictures: smooth comes before sharp. */
  async function seen(m) {
    F.seen = m;
    const pc = eyes.get(m.id);
    if (!pc?.out || m.sent < 12) return;
    bad = m.fps < m.sent * 0.82 || m.stuck > 0 ? bad + 1 : Math.max(0, bad - 0.25);
    if (bad < 2 || slim >= 1.9) return;
    bad = 0;
    slim *= 1.33;
    try {
      const p = pc.out.getParameters();
      for (const e of p.encodings) {
        e.scaleResolutionDownBy = slim;
        e.maxBitrate = RATE / slim;
      }
      await pc.out.setParameters(p);
    } catch {
      /* as it was */
    }
  }
  F.hear = (m, lead) => {
    if (m.k === "seen") seen(m);
    else if (m.k === "eyes") {
      if (lead) call(m.id);
    } else answer(m);
  };
  F.event = (e) => F.on && DIR.event(e);
  F.feed = (text) => tell({ k: "feed", text });
  /** A name on the picture: in the race over a car, after it over the winners. */
  F.label = (text, at, size, alpha, hot) => {
    g.globalAlpha = alpha;
    g.font = `700 ${size}px "Noto Sans Hebrew",system-ui,sans-serif`;
    g.direction = "rtl";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const w = g.measureText(text).width + size * 0.9,
      x = at[0] * W,
      y = at[1] * H - size;
    g.fillStyle = hot ? "#ffb534" : "#0b0f13c4";
    g.beginPath();
    g.roundRect(x - w / 2, y - size * 0.75, w, size * 1.5, 6);
    g.fill();
    g.fillStyle = hot ? "#2a1700" : "#f3f1ea";
    g.fillText(text, x, y);
    g.globalAlpha = 1;
  };
  /** After every step of time, before the game draws its own picture over this one. lead: does this phone still lead? */
  F.frame = (dt, lead) => {
    if (!eyes.size) return;
    if (!lead || !ROOM.tv) {
      for (const id of [...eyes.keys()]) drop(id);
      return;
    }
    t += dt;
    n++;
    mean += (dt - mean) * 0.04;
    if (n < Math.max(1, Math.round(AIM / mean - 0.15))) return;
    n = 0;
    /* every second picture of the phone, or every third, or each: always the same, so that it runs evenly */ const step =
        Math.min(0.1, t),
      race = G.mode === "race" || G.mode === "end";
    t = 0;
    F.shots++;
    if (race) {
      if (G.race !== seed) {
        seed = G.race;
        DIR.start(G.race.me);
        table = "";
      }
      DIR.cut.t += step;
      const q = DIR.table(G.solo),
        text = JSON.stringify(q);
      if (text !== table && F.shots % 6 === 0) {
        table = text;
        tell({ k: "table", ...q });
      }
    }
    const k = Math.min(1, R.canvas.width / W, R.canvas.height / H),
      w = Math.round(W * k),
      h = Math.round(H * k),
      { cold, rush, hole, fx } = R;
    R.fx = Math.min(fx, 1);
    /* the phone draws the race twice: for the TV without mirrors and glow */ R.aside(w, h);
    let names;
    try {
      names = draw({ focus: DIR.focus, camera: (_, cars) => DIR.camera(step, cars) }) || [];
    } finally {
      R.aside();
    }
    g.drawImage(R.canvas, 0, R.canvas.height - h, w, h, 0, 0, W, H);
    Object.assign(R, { cold, rush, hole, fx });
    for (const n of names) F.label(...n);
    if (race) {
      g.fillStyle = "#0b1a20b0";
      g.beginPath();
      g.roundRect(20, 20, 164, 130, 10);
      g.fill();
      g.drawImage(map, 22, 22, 160, 126);
    } else if (G.mode === "podium")
      POD.list.forEach((q, n) => POD.pos[n] && F.label(nameOf(q), POD.pos[n], 19, 1, n === 0));
    stream?.getVideoTracks()[0]?.requestFrame?.();
  };
  return F;
}
