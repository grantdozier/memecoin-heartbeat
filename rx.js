(() => {
  const cfg = window.HEARTBEAT_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  // ---- helpers ------------------------------------------------------------------
  // X's weighted length: most Latin text counts 1, emoji/other scripts count 2, URLs count 23.
  const LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
  function xlen(s) {
    s = s.replace(/https?:\/\/\S+/g, "x".repeat(23));
    let n = 0;
    for (const ch of s.replace(/️/g, "")) { const c = ch.codePointAt(0); n += LIGHT.some(([a, b]) => c >= a && c <= b) ? 1 : 2; }
    return n;
  }
  function parseMoney(v) {
    if (v == null) return NaN;
    const s = String(v).trim().toLowerCase().replace(/[$,\s]/g, "");
    const m = s.match(/^([\d.]+)([kmb]?)$/);
    if (!m) return NaN;
    return parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2]] || 1);
  }
  function fmt(n) {
    if (!isFinite(n)) return "—";
    const f = (x, u) => `$${(+x.toFixed(x < 10 ? 2 : 1)).toString()}${u}`;
    if (n >= 1e9) return f(n / 1e9, "B");
    if (n >= 1e6) return f(n / 1e6, "M");
    if (n >= 1e3) return f(n / 1e3, "K");
    return `$${Math.round(n)}`;
  }
  const mult = (a, b) => (isFinite(a) && isFinite(b) && a > 0 ? `${(b / a).toFixed(b / a < 10 ? 1 : 0)}x` : "");
  const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

  // ---- signature --------------------------------------------------------------------
  let sign = localStorage.getItem("rx:sign") || cfg.RX_SIGN || "The Doc";
  let handle = localStorage.getItem("rx:handle") || cfg.X_HANDLE || "";
  function applySign() {
    $("x-sign").textContent = sign; $("x-handle").textContent = handle;
    document.querySelectorAll(".sign2").forEach((e) => (e.textContent = sign));
    document.querySelectorAll(".handle2").forEach((e) => (e.textContent = handle));
  }
  $("sign").value = sign; $("handle").value = handle;
  $("sign").addEventListener("input", (e) => { sign = e.target.value; localStorage.setItem("rx:sign", sign); applySign(); render(); });
  $("handle").addEventListener("input", (e) => { handle = e.target.value; localStorage.setItem("rx:handle", handle); applySign(); render(); });
  applySign();

  // ---- form state ----------------------------------------------------------------------
  const F = ["ca", "chain", "ticker", "name", "mc", "target", "stop", "thesis", "thesis2", "ref", "share"];
  const draft = load("rx:draft", {});
  F.forEach((id) => { if (draft[id] != null) $(id).value = draft[id]; $(id).addEventListener("input", () => { persist(); render(); }); });
  let holding = draft.holding || "Y";
  document.querySelectorAll("#holding button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === holding);
    b.addEventListener("click", () => {
      holding = b.dataset.v;
      document.querySelectorAll("#holding button").forEach((x) => x.classList.toggle("on", x === b));
      persist(); render();
    });
  });
  let media = draft.media || "link";
  document.querySelectorAll("#media button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === media);
    b.addEventListener("click", () => {
      media = b.dataset.v;
      document.querySelectorAll("#media button").forEach((x) => x.classList.toggle("on", x === b));
      persist(); render();
    });
  });
  // A share link with a referral code gets labeled, so followers know.
  const isRef = (u) => { try { const p = new URL(u).searchParams; return ["r", "ref", "referral", "invite"].some((k) => p.get(k)); } catch { return false; } };
  const shareLine = (s) => (s.share ? `\n\n${s.share}${isRef(s.share) ? " (ref)" : ""}` : "");
  function persist() { const d = { holding, style, media }; F.forEach((id) => (d[id] = $(id).value)); save("rx:draft", d); }
  function state() {
    const v = Object.fromEntries(F.map((id) => [id, $(id).value.trim()]));
    let tk = v.ticker ? (v.ticker.startsWith("$") ? v.ticker : `$${v.ticker}`).toUpperCase() : "$TICKER";
    const display = v.name ? `${v.name} (${tk.slice(1)})` : tk;
    return { ...v, tk, display, mcN: parseMoney(v.mc), tgN: parseMoney(v.target), stN: parseMoney(v.stop), holding };
  }

  // ---- styles ------------------------------------------------------------------------------
  const HOLD = (s) => (s.holding === "Y" ? "Holding" : "Not holding");
  const L2 = (s) => (s.thesis2 ? `\n${s.thesis2}` : "");
  const STYLES = {
    clean: { name: "Clean", hint: "℞ + arrow, airy",
      text: (s) => `℞ ${s.display}\n\n${s.thesis || "Your one-line thesis"}${L2(s)}\n\n${fmt(s.mcN)} → ${fmt(s.tgN)}\nOut below ${fmt(s.stN)}\n\n${HOLD(s)} · NFA` },
    beat: { name: "The beat", hint: "doctor hook + multiple",
      text: (s) => `The doc found a beat 🫀\n\n${s.display} · ${fmt(s.mcN)}\n${s.thesis || "Your one-line thesis"}\n\nTarget ${fmt(s.tgN)}${mult(s.mcN, s.tgN) ? ` (${mult(s.mcN, s.tgN)})` : ""}\nStop ${fmt(s.stN)}\n\n${HOLD(s)} · NFA` },
    note: { name: "Doctor's note", hint: "patient / diagnosis / rx",
      text: (s) => `Doctor's note 🩺\n\nPatient: ${s.display}\nDiagnosis: ${s.thesis || "your thesis"}\nRx: ${fmt(s.mcN)} → ${fmt(s.tgN)}\nOut below ${fmt(s.stN)}\n\n${HOLD(s)} · NFA` },
    one: { name: "One-liner", hint: "shortest, conversational",
      text: (s) => `🩺 ${s.display} at ${fmt(s.mcN)}.\n\n${s.thesis || "Your thesis"}. ${s.holding === "Y" ? "Holding" : "Watching"} for ${fmt(s.tgN)}, out below ${fmt(s.stN)}.\n\nNFA` },
  };
  let style = draft.style && STYLES[draft.style] ? draft.style : "clean";
  for (const [k, st] of Object.entries(STYLES)) {
    const b = document.createElement("button");
    b.innerHTML = `<b>${st.name}</b><span>${st.hint}</span>`;
    b.classList.toggle("on", k === style);
    b.addEventListener("click", () => {
      style = k;
      document.querySelectorAll("#styles button").forEach((x) => x.classList.toggle("on", x === b));
      persist(); render();
    });
    $("styles").append(b);
  }
  const replyText = (s) => [s.ca ? `CA: ${s.ca}` : "", s.ref ? `${s.ref} (ref)` : ""].filter(Boolean).join("\n\n") || "Add the contract address above.";

  // ---- canvas cards ---------------------------------------------------------------------------
  const fontsReady = Promise.all([
    document.fonts.load("900 80px Inter"), document.fonts.load("600 40px Inter"),
    document.fonts.load("700 50px 'JetBrains Mono'"), document.fonts.load("900 120px Inter"),
  ]).catch(() => {});

  function base(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#070d1c"); g.addColorStop(1, "#111c3a");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.04)"; ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // faint EKG across the card
    ctx.save(); ctx.strokeStyle = "rgba(43,255,136,.16)"; ctx.lineWidth = 6; ctx.shadowColor = "#2bff88"; ctx.shadowBlur = 20;
    ctx.beginPath(); const y0 = H * 0.5;
    ctx.moveTo(0, y0); ctx.lineTo(W * .52, y0); ctx.lineTo(W * .55, y0 - 40); ctx.lineTo(W * .58, y0 + 60); ctx.lineTo(W * .62, y0 - 220);
    ctx.lineTo(W * .66, y0 + 160); ctx.lineTo(W * .69, y0 - 30); ctx.lineTo(W * .72, y0); ctx.lineTo(W, y0); ctx.stroke(); ctx.restore();
    // header
    const gold = ctx.createLinearGradient(0, 60, 0, 150);
    gold.addColorStop(0, "#ffe58a"); gold.addColorStop(1, "#d39a1c");
    ctx.fillStyle = gold; roundRect(ctx, 80, 64, 92, 92, 22); ctx.fill();
    ctx.fillStyle = "#3a1d00"; ctx.font = "900 64px Inter"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("℞", 126, 112);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f4f1e6"; ctx.font = "900 40px Inter"; ctx.fillText(sign.toUpperCase(), 196, 104);
    ctx.fillStyle = "#9aa6bf"; ctx.font = "600 26px Inter"; ctx.fillText("PRESCRIPTION", 196, 142);
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function goldText(ctx, text, x, y, size) {
    ctx.font = `900 ${size}px Inter`;
    const g = ctx.createLinearGradient(0, y - size, 0, y);
    g.addColorStop(0, "#fff6c2"); g.addColorStop(.5, "#f5c542"); g.addColorStop(1, "#c98d14");
    ctx.fillStyle = g; ctx.fillText(text, x, y);
  }
  function fit(ctx, text, max, size, weight = 900) { let s = size; do { ctx.font = `${weight} ${s}px Inter`; s -= 4; } while (ctx.measureText(text).width > max && s > 30); return s + 4; }
  function wrap(ctx, text, max) {
    const words = text.split(/\s+/); const lines = []; let cur = "";
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines.slice(0, 2);
  }
  function stat(ctx, x, y, w, label, value, accent) {
    ctx.fillStyle = "rgba(5,10,20,.85)"; roundRect(ctx, x, y, w, 150, 22); ctx.fill();
    ctx.strokeStyle = accent || "rgba(255,255,255,.12)"; ctx.lineWidth = accent ? 4 : 2; ctx.stroke();
    ctx.fillStyle = "#9aa6bf"; ctx.font = "800 24px Inter"; ctx.fillText(label, x + 30, y + 50);
    ctx.fillStyle = accent || "#f4f1e6"; ctx.font = "700 58px 'JetBrains Mono'"; ctx.fillText(value, x + 30, y + 118);
  }
  function footer(ctx, W, H, right) {
    ctx.fillStyle = "#9aa6bf"; ctx.font = "600 28px Inter";
    ctx.fillText(handle, 80, H - 60);
    ctx.textAlign = "right"; ctx.fillText(right, W - 80, H - 60); ctx.textAlign = "left";
  }

  async function drawCall(s) {
    await fontsReady;
    const c = $("card"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    base(ctx, W, H);
    ctx.textAlign = "right"; ctx.fillStyle = "#9aa6bf"; ctx.font = "600 28px Inter"; ctx.fillText(today().toUpperCase(), W - 80, 112); ctx.textAlign = "left";
    const size = fit(ctx, s.display, W - 160, 150);
    goldText(ctx, s.display, 80, 340, size);
    ctx.fillStyle = "#f4f1e6"; ctx.font = "600 44px Inter";
    wrap(ctx, s.thesis || "Your one-line thesis", W - 160).forEach((l, i) => ctx.fillText(l, 80, 420 + i * 58));
    const w = (W - 160 - 40) / 3;
    stat(ctx, 80, 560, w, "CALLED AT", fmt(s.mcN));
    stat(ctx, 80 + w + 20, 560, w, `TARGET ${mult(s.mcN, s.tgN)}`.trim(), fmt(s.tgN), "#2bff88");
    stat(ctx, 80 + 2 * (w + 20), 560, w, "OUT BELOW", fmt(s.stN), "#ff6b7a");
    footer(ctx, W, H, `${HOLD(s).toUpperCase()} · NFA`);
  }

  async function drawReceipt(entry, kind, nowN) {
    await fontsReady;
    const c = $("rcard"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    base(ctx, W, H);
    const filled = kind === "filled";
    const disp = entry.name ? `${entry.name} (${entry.ticker.slice(1)})` : entry.ticker;
    const size = fit(ctx, disp, W - 160, 130);
    goldText(ctx, disp, 80, 330, size);
    ctx.fillStyle = "#9aa6bf"; ctx.font = "600 34px Inter"; ctx.fillText(`Called ${entry.date} at ${fmt(entry.mc)}`, 80, 395);
    ctx.font = "700 92px 'JetBrains Mono'"; ctx.fillStyle = filled ? "#2bff88" : "#ff6b7a";
    ctx.fillText(filled ? `${fmt(entry.mc)} → ${fmt(nowN)}` : `Out at ${fmt(entry.stop)}`, 80, 560);
    if (filled && mult(entry.mc, nowN)) { ctx.font = "900 64px Inter"; ctx.fillStyle = "#f4f1e6"; ctx.fillText(mult(entry.mc, nowN), 80, 660); }
    // stamp
    ctx.save(); ctx.translate(W - 310, 610); ctx.rotate(-0.18);
    ctx.strokeStyle = filled ? "#2bff88" : "#ff4d5e"; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 10; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 18;
    roundRect(ctx, -230, -90, 460, 180, 26); ctx.stroke();
    ctx.font = "900 84px Inter"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(filled ? "FILLED" : "EXPIRED", 0, 4);
    ctx.restore(); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    footer(ctx, W, H, filled ? "PRESCRIPTION FILLED ✓" : "NOT EVERY PATIENT MAKES IT");
  }

  // ---- render composer -------------------------------------------------------------------------
  function meter(id, barId, text) {
    const n = xlen(text);
    $(id).textContent = n;
    $(barId).style.width = `${Math.min(100, (n / 280) * 100)}%`;
    $(id).parentElement.classList.toggle("over", n > 280);
  }
  function render() {
    const s = state();
    const text = STYLES[style].text(s) + shareLine(s);
    const useLink = Boolean(s.share) && media === "link";
    $("media-pick").hidden = !s.share;
    $("card").hidden = useLink;
    $("linkcard").hidden = !useLink;
    $("dl-card").hidden = useLink;
    if (s.share) { try { $("lc-domain").textContent = new URL(s.share).hostname; } catch { $("lc-domain").textContent = "link"; } $("lc-title").textContent = `${s.display} chart`; }
    $("order-note").textContent = useLink
      ? "Order: Post on X → wait for the chart card to appear in the composer → post → reply with the CA → paste your post's link into the ledger."
      : "Order: download the image → Post on X → attach the image → post → reply with the CA → paste your post's link into the ledger." + (s.share ? " (With an image attached, X hides the link's chart card.)" : "");
    // X displays links shortened (domain/path…), so mirror that in the preview only.
    $("post").textContent = text.replace(/https?:\/\/(\S+)/g, (m, rest) => (rest.length > 28 ? rest.slice(0, 27) + "…" : rest));
    meter("count", "count-bar", text);
    $("post-x").href = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
    $("reply").textContent = replyText(s);
    drawCall(s);
  }
  async function copy(text, btn) {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch { btn.textContent = "Copy failed"; }
    setTimeout(() => (btn.textContent = old), 1400);
  }
  function download(canvas, name) {
    canvas.toBlob((b) => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  }
  $("copy-post").addEventListener("click", (e) => copy($("post").textContent, e.target));
  $("copy-reply").addEventListener("click", (e) => copy($("reply").textContent, e.target));
  $("dl-card").addEventListener("click", () => download($("card"), `rx-${state().tk.slice(1).toLowerCase()}-${Date.now()}.png`));

  // ---- DexScreener lookup ----------------------------------------------------------------------
  async function dex(chain, ca) {
    const r = await fetch(`https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${encodeURIComponent(ca)}`);
    if (!r.ok) throw new Error(`DexScreener HTTP ${r.status}`);
    const pairs = await r.json();
    if (!Array.isArray(pairs) || !pairs.length) throw new Error("No pairs found on that chain. Check the CA and the chain");
    return pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
  }
  $("fetch").addEventListener("click", async () => {
    const ca = $("ca").value.trim(), chain = $("chain").value.trim() || "solana";
    if (!ca) { $("lookup").textContent = "Paste a contract address first."; return; }
    $("lookup").textContent = "Looking up…";
    try {
      const p = await dex(chain, ca);
      const mc = p.marketCap || p.fdv;
      $("ticker").value = `$${p.baseToken.symbol}`;
      if (mc) $("mc").value = fmt(mc).slice(1);
      $("lookup").textContent = `Found ${p.baseToken.name} ($${p.baseToken.symbol}) on ${p.dexId} · MC ${fmt(mc)} · 24h vol ${fmt(p.volume?.h24)} · liq ${fmt(p.liquidity?.usd)}`;
      persist(); render();
    } catch (err) {
      $("lookup").textContent = `Lookup failed: ${err.message}. You can type the details in by hand.`;
    }
  });

  // ---- ledger --------------------------------------------------------------------------------------
  let ledger = load("rx:ledger", []);
  const saveLedger = () => save("rx:ledger", ledger);
  $("save").addEventListener("click", () => {
    const s = state();
    if (!isFinite(s.mcN) || !isFinite(s.tgN) || !isFinite(s.stN)) { alertInline("Fill in Called at, Target and Out below first (e.g. 2.9M)."); return; }
    if (!s.thesis) { alertInline("Add the one-line thesis first."); return; }
    ledger.unshift({ id: Date.now(), ticker: s.tk, name: s.name, ca: s.ca, chain: s.chain || "solana",
      mc: s.mcN, target: s.tgN, stop: s.stN, thesis: s.thesis, holding: s.holding, date: today(),
      share: s.share, postUrl: "", status: "open", now: null });
    saveLedger(); renderLedger();
    alertInline("Saved. After posting, paste the post's link into the ledger row.");
  });
  function alertInline(msg) { const b = $("save"); const old = b.textContent; b.textContent = msg; setTimeout(() => (b.textContent = old), 2600); }

  function renderLedger() {
    const box = $("ledger");
    const f = ledger.filter((e) => e.status === "filled").length, x = ledger.filter((e) => e.status === "expired").length;
    $("record").textContent = ledger.length ? `${ledger.length} calls · ${f} ✅ · ${x} ❌ · ${ledger.length - f - x} open` : "";
    if (!ledger.length) { box.innerHTML = `<div class="empty">No calls yet. Write one above and hit “Save call to ledger.”</div>`; return; }
    box.innerHTML = "";
    for (const e of ledger) {
      const row = document.createElement("div");
      row.className = "lrow";
      const hint = e.now == null ? "" : e.now >= e.target ? `<span class="hint">Target hit · write the ✅</span>` : e.now <= e.stop ? `<span class="hint bad">Below stop · write the ❌</span>` : `<span class="hint" style="color:#9aa6bf">${mult(e.mc, e.now)} so far</span>`;
      row.innerHTML = `
        <div><span class="tk">${esc(e.name ? `${e.name} (${e.ticker.slice(1)})` : e.ticker)}</span><span class="k">${esc(e.date)} · ${e.holding === "Y" ? "holding" : "not holding"}</span></div>
        <div><span class="k">Called</span><span class="v">${fmt(e.mc)}</span></div>
        <div><span class="k">Target</span><span class="v">${fmt(e.target)}</span></div>
        <div><span class="k">Stop</span><span class="v">${fmt(e.stop)}</span></div>
        <div><span class="k">Now</span><span class="v">${e.now == null ? "–" : fmt(e.now)}</span>${hint}</div>
        <div><input placeholder="Paste your post's X link" value="${esc(e.postUrl)}" /></div>
        <div class="acts"><span class="status ${e.status}">${e.status}</span></div>`;
      row.querySelector("input").addEventListener("change", (ev) => { e.postUrl = ev.target.value.trim(); saveLedger(); });
      const acts = row.querySelector(".acts");
      const mk = (label, cls, fn) => { const b = Object.assign(document.createElement("button"), { className: `btn small ${cls}`, textContent: label }); b.addEventListener("click", fn); acts.append(b); };
      if (e.ca) mk("Check", "ghost", () => check(e));
      mk("✅ Filled", "", () => openReceipt(e, "filled"));
      mk("❌ Expired", "ghost", () => openReceipt(e, "expired"));
      mk("✕", "ghost", () => { if (row.dataset.confirm) { ledger = ledger.filter((x) => x !== e); saveLedger(); renderLedger(); } else { row.dataset.confirm = "1"; acts.lastChild.textContent = "Sure?"; } });
      box.append(row);
    }
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  async function check(e) {
    try { const p = await dex(e.chain, e.ca); e.now = p.marketCap || p.fdv || null; e.checkErr = ""; }
    catch (err) { e.checkErr = err.message; }
    saveLedger(); renderLedger();
  }
  $("check-all").addEventListener("click", async () => { for (const e of ledger.filter((x) => x.status === "open" && x.ca)) await check(e); });

  // ---- receipts ------------------------------------------------------------------------------------
  function openReceipt(e, kind) {
    e.status = kind; saveLedger(); renderLedger();
    const disp = e.name ? `${e.name} (${e.ticker.slice(1)})` : e.ticker;
    const nowN = kind === "filled" ? (e.now && e.now >= e.target ? e.now : e.target) : e.stop;
    const text = kind === "filled"
      ? `Prescription filled ✅\n\n${disp}\n${fmt(e.mc)} → ${fmt(nowN)}${mult(e.mc, nowN) ? ` (${mult(e.mc, nowN)})` : ""}\n\nCalled ${e.date} 🩺`
      : `Prescription expired ❌\n\n${disp} lost ${fmt(e.stop)}. I'm out.\nCalled at ${fmt(e.mc)} on ${e.date}.\n\nNot every patient makes it 🩺`;
    $("receipt-panel").hidden = false;
    $("receipt-title").textContent = kind === "filled" ? "Receipt · Prescription filled ✅" : "Receipt · Prescription expired ❌";
    $("receipt").textContent = text;
    meter("rcount", "rcount-bar", text + (e.postUrl ? " https://x.com/q" : ""));
    $("post-receipt").href = `https://x.com/intent/post?text=${encodeURIComponent(text)}${e.postUrl ? `&url=${encodeURIComponent(e.postUrl)}` : ""}`;
    $("receipt-note").textContent = e.postUrl
      ? "Your original post's link is attached, so X shows this as a quote of your call."
      : "Tip: paste your original post's link into the ledger row first, so the receipt quotes your call.";
    $("copy-receipt").onclick = (ev) => copy(text, ev.target);
    $("dl-rcard").onclick = () => download($("rcard"), `rx-${kind}-${e.ticker.slice(1).toLowerCase()}.png`);
    drawReceipt(e, kind, nowN);
    $("receipt-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  render();
  renderLedger();
  // rx.html#receipt reopens the latest ledger entry's receipt
  if (location.hash === "#receipt" && ledger[0]) openReceipt(ledger[0], ledger[0].status === "expired" ? "expired" : "filled");
})();
