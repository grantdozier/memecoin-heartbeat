(() => {
  const cfg = window.HEARTBEAT_CONFIG || {};
  const L = cfg.LINKS || {};
  const $ = (id) => document.getElementById(id);

  // ---- hero ---------------------------------------------------------------
  if (cfg.TICKER) $("ticker").textContent = cfg.TICKER;
  if (cfg.NAME) $("name").textContent = cfg.NAME;
  if (cfg.TAGLINE) $("tagline").textContent = cfg.TAGLINE;
  if (cfg.LOGO) $("logo").src = cfg.LOGO;

  const buy = $("buy");
  const pumpUrl = L.pumpfun || (cfg.MINT ? `https://pump.fun/coin/${cfg.MINT}` : "");
  if (pumpUrl) { buy.href = pumpUrl; buy.textContent = "Buy on pump.fun"; }
  else { buy.removeAttribute("href"); buy.setAttribute("aria-disabled", "true"); }
  if (L.x) Object.assign($("xlink"), { href: L.x, hidden: false });
  if (L.telegram) Object.assign($("tglink"), { href: L.telegram, hidden: false });

  if (cfg.MINT) {
    $("ca").textContent = cfg.MINT;
    const btn = $("copy");
    btn.hidden = false;
    btn.onclick = async () => {
      try { await navigator.clipboard.writeText(cfg.MINT); btn.textContent = "Copied"; }
      catch { btn.textContent = "Copy failed"; }
      setTimeout(() => (btn.textContent = "Copy"), 1500);
    };
  }

  // ---- snow -----------------------------------------------------------------
  const snow = $("snow"), sctx = snow.getContext("2d");
  let flakes = [];
  function sizeSnow() {
    snow.width = innerWidth; snow.height = innerHeight;
    flakes = Array.from({ length: Math.min(140, Math.floor(innerWidth / 9)) }, () => ({
      x: Math.random() * snow.width, y: Math.random() * snow.height,
      r: Math.random() * 2.2 + 0.6, s: Math.random() * 0.7 + 0.3, d: Math.random() * 1.5,
    }));
  }
  sizeSnow(); addEventListener("resize", sizeSnow);
  function drawSnow(t) {
    sctx.clearRect(0, 0, snow.width, snow.height);
    sctx.fillStyle = "rgba(255,255,255,.85)";
    for (const f of flakes) {
      f.y += f.s; f.x += Math.sin(t / 1500 + f.d) * 0.3;
      if (f.y > snow.height) { f.y = -5; f.x = Math.random() * snow.width; }
      sctx.beginPath(); sctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); sctx.fill();
    }
  }

  // ---- status ---------------------------------------------------------------
  function setStatus(state, bannerText, bannerClass = "") {
    const pill = $("status");
    pill.textContent = state;
    pill.className = `pill ${state}`;
    const b = $("banner");
    b.hidden = !bannerText;
    b.textContent = bannerText || "";
    b.className = `banner ${bannerClass}`;
  }

  // ---- EKG ------------------------------------------------------------------
  const canvas = $("ekg"), ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, MID = H * 0.6;
  const trace = new Array(W).fill(0);
  const SPEED = 3;
  const BEAT = [0,-4,-8,-6,-2,0,0,0,6,-110,40,0,0,0,-6,-14,-18,-14,-6,0];
  const pending = [];
  const waveQueue = [];
  let flat = false;

  function frame(now) {
    while (pending.length && pending[0] <= now) { pending.shift(); waveQueue.push(...BEAT.flatMap((v) => [v, v])); }
    for (let i = 0; i < SPEED; i++) { trace.shift(); trace.push(waveQueue.length ? waveQueue.shift() : 0); }

    ctx.fillStyle = "#050a14"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#0f1a33"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const color = flat ? "#ff4d5e" : "#f5c542";
    ctx.strokeStyle = color; ctx.lineWidth = 3.5; ctx.shadowColor = color; ctx.shadowBlur = 14;
    ctx.beginPath();
    trace.forEach((v, x) => (x ? ctx.lineTo(x, MID + v) : ctx.moveTo(x, MID + v)));
    ctx.stroke(); ctx.shadowBlur = 0;

    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) drawSnow(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function scheduleBeats(n, windowMs) {
    const start = performance.now();
    n = Math.min(n, 20);
    for (let i = 0; i < n; i++) pending.push(start + (windowMs / n) * i);
  }
  const ago = (s) => (s == null ? "–" : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`);

  // ---- pre-launch preview (no API yet) ------------------------------------
  if (!cfg.API_URL) {
    setStatus("preview", "Pre-launch preview: this heartbeat is simulated, not real trades. It goes live at launch.");
    setInterval(() => scheduleBeats(1, 0), 1000);
    return;
  }

  // ---- live -------------------------------------------------------------------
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
        setStatus("preview", "The heartbeat monitor is online and waiting for launch.");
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
      for (const r of data.recent.slice(0, 10)) {
        const li = document.createElement("li");
        li.append(
          Object.assign(document.createElement("a"), {
            href: `https://solscan.io/tx/${r.sig}`, target: "_blank", rel: "noopener",
            textContent: `${r.sig.slice(0, 10)}…${r.sig.slice(-6)}`,
          }),
          Object.assign(document.createElement("span"), { textContent: new Date(r.t * 1000).toLocaleTimeString() }),
        );
        $("recent").append(li);
      }
    } catch (err) {
      flat = true;
      setStatus("error", `Can't reach the heartbeat monitor: ${err.message}`, "error");
      console.error(err);
    } finally {
      setTimeout(poll, POLL);
    }
  }
  poll();
})();
