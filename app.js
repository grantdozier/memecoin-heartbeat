(() => {
  const cfg = window.HEARTBEAT_CONFIG || {};
  const $ = (id) => document.getElementById(id);

  // ---- header & links -------------------------------------------------------
  $("name").textContent = cfg.NAME || "Heartbeat";
  $("ticker").textContent = cfg.TICKER || "";
  document.title = `${cfg.TICKER || ""} Heartbeat`.trim();
  if (cfg.LOGO) {
    Object.assign($("logo"), { src: cfg.LOGO, alt: cfg.NAME || "", hidden: false });
    document.head.append(Object.assign(document.createElement("link"), { rel: "icon", href: cfg.LOGO }));
  }
  const labels = { pumpfun: "pump.fun", x: "X", telegram: "Telegram" };
  for (const [k, href] of Object.entries(cfg.LINKS || {})) {
    if (!href) continue;
    const a = Object.assign(document.createElement("a"), { href, target: "_blank", rel: "noopener", textContent: labels[k] || k });
    $("links").append(a);
  }

  function setStatus(state, bannerText, bannerClass = "") {
    const pill = $("status");
    pill.textContent = state;
    pill.className = `pill ${state}`;
    const b = $("banner");
    b.hidden = !bannerText;
    b.textContent = bannerText || "";
    b.className = `banner ${bannerClass}`;
  }

  // ---- EKG renderer ---------------------------------------------------------
  const canvas = $("ekg");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, MID = H * 0.6;
  const trace = new Array(W).fill(0); // y offsets, scrolls left
  const SPEED = 3;                    // px per frame
  // One beat: P wave, QRS spike, T wave (offsets in px, negative = up)
  const BEAT = [0,-4,-8,-6,-2,0,0,0,6,-110,40,0,0,0,-6,-14,-18,-14,-6,0];
  let pending = [];   // timestamps (ms) at which to fire a beat
  let waveQueue = []; // samples still to be drawn
  let flat = false;

  function fireBeat() { waveQueue.push(...BEAT.flatMap((v) => Array(2).fill(v))); }

  function frame(now) {
    while (pending.length && pending[0] <= now) { pending.shift(); fireBeat(); }
    for (let i = 0; i < SPEED; i++) { trace.shift(); trace.push(waveQueue.length ? waveQueue.shift() : 0); }

    ctx.fillStyle = "#040605"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#0d1813"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const color = flat ? "#ff4d5e" : "#2bff88";
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.beginPath();
    trace.forEach((v, x) => (x ? ctx.lineTo(x, MID + v) : ctx.moveTo(x, MID + v)));
    ctx.stroke(); ctx.shadowBlur = 0;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Spread n new beats evenly over the next poll window so they read as a rhythm.
  function scheduleBeats(n, windowMs) {
    const start = performance.now();
    n = Math.min(n, 20);
    for (let i = 0; i < n; i++) pending.push(start + (windowMs / n) * i);
  }

  const ago = (s) => (s == null ? "–" : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`);

  // ---- Demo mode (no API configured) ---------------------------------------
  if (!cfg.API_URL) {
    setStatus("demo", "DEMO: no API_URL set in config.js. These beats are simulated, not live data.");
    setInterval(() => scheduleBeats(1, 0), 1000);
    return;
  }

  // ---- Live mode -------------------------------------------------------------
  const POLL = cfg.POLL_MS || 3000;
  const seen = new Set();
  let first = true;

  async function poll() {
    try {
      const res = await fetch(`${cfg.API_URL.replace(/\/$/, "")}/api/pulse`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status === "error") throw new Error(data.error || `HTTP ${res.status}`);

      if (data.status === "unconfigured") {
        flat = true;
        setStatus("flatline", "Monitor is up, but no WATCH_ADDRESS is set on the Worker yet.");
        return;
      }

      const fresh = data.recent.filter((r) => !seen.has(r.sig));
      fresh.forEach((r) => seen.add(r.sig));
      if (!first) scheduleBeats(fresh.length, POLL);
      first = false;

      flat = data.status !== "live";
      setStatus(data.status, flat ? `Flatline: no trades in ${ago(data.secondsSinceLastBeat)}.` : "", "error");
      $("tpm").textContent = data.tradesLastMinute;
      $("since").textContent = ago(data.secondsSinceLastBeat);
      $("recent").innerHTML = "";
      for (const r of data.recent.slice(0, 15)) {
        const li = document.createElement("li");
        const a = Object.assign(document.createElement("a"), {
          href: `https://solscan.io/tx/${r.sig}`, target: "_blank", rel: "noopener",
          textContent: `${r.sig.slice(0, 10)}…${r.sig.slice(-6)}`,
        });
        li.append(a, Object.assign(document.createElement("span"), { textContent: new Date(r.t * 1000).toLocaleTimeString() }));
        $("recent").append(li);
      }
    } catch (err) {
      flat = true;
      setStatus("error", `Can't reach the heartbeat API: ${err.message}`, "error");
      console.error(err);
    } finally {
      setTimeout(poll, POLL);
    }
  }
  poll();
})();
