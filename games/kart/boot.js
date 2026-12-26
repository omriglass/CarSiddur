// Before the game: everything it needs is fetched once, with a bar that shows how far it is, and kept on the phone (sw.js). The next time only what has changed is fetched.
// A plain script, not a module, so that it runs before anything else is there. Without a place to keep things (an old TV, a plain http address in the home network) the game simply starts.
(function () {
  const splash = document.getElementById("splash");
  const bar = splash.querySelector(".bar i");
  const text = splash.querySelector("p");
  const q = new URLSearchParams(location.search);
  const show = (part, t) => {
    bar.style.transform = `scaleX(${part.toFixed(3)})`;
    if (t !== undefined) text.textContent = t;
  };
  /** Out of sight; the picture for the next time is fetched already. */
  const hide = () => {
    if (!splash.classList.contains("gone")) return;
    splash.style.display = "none";
    window.splashPicture?.();
  };
  const film = q.has("tv") && (q.has("film") || !document.createElement("canvas").getContext("webgl2")); // a TV without modern graphics only plays video (net/screen.js)
  const go = () => {
    show(1, "");
    const done = () => {
      splash.classList.add("gone");
      setTimeout(hide, 500);
    };
    import(film ? "./net/screen.js" : "./main.js").then(done, done);
  };
  /** Another picture while a road is being built: that takes a few seconds on a phone. */
  window.splash = {
    on(name) {
      window.splashPicture?.seen();
      splash.style.display = "";
      splash.classList.add("quick"); // there at once, not faded in: the page stands still in a moment
      splash.classList.remove("gone", "slow");
      show(0.05, name || "");
      splash.offsetWidth;
      splash.classList.add("slow"); // the bar goes on by itself while the road is being built
      show(0.92);
      return new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 60)));
    },
    off() {
      splash.classList.remove("quick", "slow");
      show(1);
      splash.classList.add("gone");
      setTimeout(hide, 500);
    },
  };
  if (film || !("serviceWorker" in navigator) || !("caches" in window)) return go();
  const base = new URL("./", location.href).href.split("?")[0];
  const key = ([f, h]) => base + f + "?h=" + h;
  /** Is this really the file of the list? In the minute after an update the network may still hand out the old content under the new name: kept once, it would stay wrong. */
  const right = async (r, [, h]) => {
    if (!crypto.subtle) return true;
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-1", await r.clone().arrayBuffer()));
    return [...sum].map((b) => b.toString(16).padStart(2, "0")).join("").startsWith(h); // prettier-ignore
  };
  const again = q.has("kept"); // the page that belongs to the files that are kept (see below): nothing is fetched now
  if (again) {
    q.delete("kept");
    history.replaceState(null, "", location.pathname + `?${q}`.replace(/\?$/, "") + location.hash);
  }
  (async () => {
    if (again) return;
    const box = await caches.open("kart");
    const old = await box.match(base + "files.json?kept").then((r) => (r ? r.json() : null));
    let list;
    try {
      const stop = new AbortController();
      const late = old && setTimeout(() => stop.abort(), 4000); // a bad network does not keep anybody from playing what is here already
      const r = await fetch("./files.json", { cache: "no-store", signal: stop.signal });
      clearTimeout(late);
      if (!r.ok) throw 0;
      list = await r.json();
      const pictures = list.map((f) => f[0].match(/^img\/splash\/(.+)$/)?.[1]).filter(Boolean);
      if (pictures.length) localStorage.setItem("kart.pictures", pictures.join(","));
    } catch {
      return void (old || 0);
    }
    const have = new Set((await box.keys()).map((r) => r.url));
    // what was kept before anybody looked is looked at once
    if (old && !localStorage.getItem("kart.looked"))
      await Promise.all(
        list.map(async (f) => {
          const r = have.has(key(f)) && (await box.match(key(f)));
          if (r && !(await right(r, f))) have.delete(key(f));
        }),
      );
    const missing = list.filter((f) => !have.has(key(f)));
    const all = missing.reduce((s, f) => s + f[2], 0) || 1;
    let got = 0;
    const first = !old;
    if (missing.length) show(0.02, first ? "טוענים את כל המסלולים. פעם אחת וזהו" : "מעדכנים");
    const next = missing.slice();
    const work = async () => {
      for (let f; (f = next.shift());) {
        for (let n = 0; ; n++) {
          try {
            const r = await fetch(key(f), { cache: "no-store" });
            if (!r.ok || !(await right(r, f))) throw 0;
            await box.put(key(f), r);
            break;
          } catch (e) {
            if (n > (first ? 12 : 2)) throw e; // who has a version already plays that one; who has none waits a little for the new one
            await new Promise((ok) => setTimeout(ok, Math.min(2500, 400 * (n + 1))));
          }
        }
        got += f[2];
        show(0.02 + 0.93 * (got / all));
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    // all of it is here: from now on this is the version that is played, and the files of the last one go
    await box.put(
      base + "files.json?kept",
      new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } }),
    );
    localStorage.setItem("kart.looked", "1");
    const keep = new Set(list.map(key));
    for (const r of await box.keys()) if (r.url.includes("?h=") && !keep.has(r.url)) box.delete(r);
  })()
    .catch(() => {}) // no room on the phone, or the network broke off: play from the network
    .then(async () => {
      const reg = await navigator.serviceWorker.register("./sw.js");
      reg.update().catch(() => {}); // by itself the browser looks for a newer one only some time later
      const wait = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms))]);
      if (!navigator.serviceWorker.controller) await wait(new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true })), 2500); // prettier-ignore
      const sw = navigator.serviceWorker.controller;
      if (sw) await wait(new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; sw.postMessage("new list", [c.port2]); }), 1500); // prettier-ignore
    })
    .then(async () => {
      // The page and the files must be of one version: the page is always the newest, but the files are the old ones when the network broke off half way; or the other way round, when the page was slow.
      const mine = document.documentElement.dataset.build;
      const r = mine && !again && (await (await caches.open("kart")).match(base + "files.json?kept"));
      const kept = r && (await r.json()).find((f) => f[0] === "build.txt")?.[1];
      if (!kept || kept === mine || !navigator.serviceWorker.controller) return;
      q.set("kept", "");
      location.replace(location.pathname + "?" + q + location.hash);
      return new Promise(() => {}); // the other page comes
    })
    .catch(() => {})
    .then(go);
})();
