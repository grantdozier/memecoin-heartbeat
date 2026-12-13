// Rx Desk UI. All parsing, lookup and text logic lives in rx-core.js (unit-tested in tests/).
(() => {
  const R = window.RxCore;
  const cfg = window.HEARTBEAT_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const chainName = (id) => (R.CHAINS.find(([k]) => k === id) || [id, id])[1];

  // ---- your links (settings) ---------------------------------------------------------------
  const me = load("rx:me", {});
  const set = {
    sign: me.sign ?? cfg.RX_SIGN ?? "The Doc",
    handle: me.handle ?? cfg.X_HANDLE ?? "",
    ref: me.ref ?? cfg.FOMO_REF ?? "",
    replylink: me.replylink ?? "",
  };
  // migrate the old separate keys
  if (localStorage.getItem("rx:sign")) set.sign = localStorage.getItem("rx:sign");
  if (localStorage.getItem("rx:handle")) set.handle = localStorage.getItem("rx:handle");
  function applyLinks() {
    document.querySelectorAll(".sign").forEach((e) => (e.textContent = set.sign));
    document.querySelectorAll(".handle").forEach((e) => (e.textContent = set.handle));
    const h = set.handle.replace(/^@/, "").trim();
    if (h) $("link-x").href = `https://x.com/${h}`; else $("link-x").removeAttribute("href");
    $("link-fomo").href = set.ref ? `https://fomo.family/?r=${encodeURIComponent(set.ref)}` : "https://fomo.family/";
  }
  for (const k of Object.keys(set)) {
    const el = $(`set-${k}`);
    el.value = set[k];
    el.addEventListener("input", () => { set[k] = el.value.trim(); save("rx:me", set); localStorage.removeItem("rx:sign"); localStorage.removeItem("rx:handle"); applyLinks(); render(); });
  }

  // ---- chain dropdown ----------------------------------------------------------------------
  for (const [id, label] of R.CHAINS) $("chain").append(new Option(label, id));

  // ---- form state -----------------------------------------------------------------------------
  const F = ["coin", "chain", "ticker", "name", "mc", "target", "stop", "thesis", "thesis2", "linkmode", "custom"];
  const draft = load("rx:draft", {});
  let holding = draft.holding || "Y";
  let style = R.STYLES[draft.style] ? draft.style : "clean";
  let chainManual = Boolean(draft.chainManual); // a chain you picked yourself sticks; one the lookup picked doesn't
  let found = draft.found || null; // last successful lookup: { ca, chain, symbol, mc, og, ... }
  F.forEach((id) => { if (draft[id] != null && draft[id] !== "") $(id).value = draft[id]; });
  if (!$("chain").value) $("chain").value = "auto";
  if (!$("linkmode").value) $("linkmode").value = "fomo";

  function persist() { const d = { holding, style, found, chainManual }; F.forEach((id) => (d[id] = $(id).value)); save("rx:draft", d); }
  function state() {
    const v = Object.fromEntries(F.map((id) => [id, $(id).value.trim()]));
    const parsed = R.parseInput(v.coin);
    const ca = found?.ca || parsed.ca || "";
    const chain = v.chain !== "auto" ? v.chain : found?.chain || (parsed.chain !== "auto" ? parsed.chain : "") || "";
    const s = { ...v, ca, chain, holding, ref: set.replylink };
    s.link = R.postLink(v.linkmode, s, set.ref);
    return s;
  }

  // segmented + styles
  document.querySelectorAll("#holding button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === holding);
    b.addEventListener("click", () => { holding = b.dataset.v; document.querySelectorAll("#holding button").forEach((x) => x.classList.toggle("on", x === b)); persist(); render(); });
  });
  for (const [k, st] of Object.entries(R.STYLES)) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.style = k;
    b.innerHTML = `<b>${st.name}</b><span>${st.hint}</span>`;
    b.classList.toggle("on", k === style);
    b.addEventListener("click", () => { style = k; document.querySelectorAll("#styles button").forEach((x) => x.classList.toggle("on", x === b)); persist(); render(); });
    $("styles").append(b);
  }
  // 2x/3x target and -20%/-30% stop shortcuts, based on "Called at"
  document.querySelectorAll(".chips button").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault();
    const mc = R.parseMoney($("mc").value);
    if (!isFinite(mc)) { $("mc").focus(); return; }
    $(b.parentElement.dataset.for).value = R.fmt(mc * Number(b.dataset.x)).slice(1);
    persist(); render();
  }));

  ["ticker", "name", "mc", "target", "stop", "thesis", "thesis2", "custom"].forEach((id) => $(id).addEventListener("input", () => { persist(); render(); }));
  $("linkmode").addEventListener("change", () => { persist(); render(); });

  // ---- lookup ------------------------------------------------------------------------------------
  let seq = 0;
  function setFound(state, html) { $("found").dataset.state = state; $("found").innerHTML = html; }
  async function lookup() {
    const raw = $("coin").value.trim();
    const parsed = R.parseInput(raw);
    if (!parsed.ca && !parsed.pair) {
      found = null; persist(); render();
      setFound(raw ? "error" : "idle", raw ? "That isn't a contract address or a coin link I can read." : "Paste anything: the chain is detected automatically.");
      return;
    }
    // A link or a Solana address tells us the chain: move the dropdown to match.
    const picked = $("chain").value;
    if (parsed.chain && parsed.chain !== "auto" && R.CHAINS.some(([k]) => k === parsed.chain)) $("chain").value = parsed.chain;
    const asked = $("chain").value;
    const my = ++seq;
    setFound("busy", "Looking up on DexScreener…");
    try {
      const r = await R.lookup(fetch, { ...parsed, chain: asked });
      if (my !== seq) return;
      found = r;
      chainManual = false;
      if (R.CHAINS.some(([k]) => k === r.chain)) $("chain").value = r.chain;
      else { $("chain").append(new Option(r.chain, r.chain)); $("chain").value = r.chain; }
      $("ticker").value = `$${r.symbol}`;
      $("mc").value = R.fmt(r.mc).slice(1);
      const moved = asked !== "auto" && asked !== r.chain ? `<span class="warn">Found on ${esc(chainName(r.chain))}, not ${esc(chainName(asked))}. Switched the chain for you.</span>` : "";
      const moved2 = picked !== "auto" && picked !== asked && !moved ? `<span class="warn">Chain set from your link: ${esc(chainName(asked))}.</span>` : "";
      setFound("ok", `✓ <b>$${esc(r.symbol)}</b> ${esc(r.name !== r.symbol ? r.name : "")}<span class="tag">${esc(chainName(r.chain))}</span>
        <br>MC <b>${R.fmt(r.mc)}</b> · liquidity ${R.fmt(r.liq)} · 24h vol ${R.fmt(r.vol24)} · paired with ${esc(r.quote.symbol || "?")}${r.pairCount > 1 ? ` (${r.pairCount} pools)` : ""}${moved}${moved2}`);
    } catch (err) {
      if (my !== seq) return;
      found = null;
      setFound("error", `${esc(err.message)}. You can still type the details in by hand.`);
    }
    persist(); render();
  }
  // A chain the lookup picked is only kept for that coin. A chain you pick yourself sticks.
  let t;
  $("coin").addEventListener("input", () => {
    found = null; seq++;
    if (!chainManual) $("chain").value = "auto";
    const has = $("coin").value.trim();
    setFound(has ? "busy" : "idle", has ? "Reading…" : "Paste anything: the chain is detected automatically.");
    clearTimeout(t); t = setTimeout(lookup, 350);
  });
  $("chain").addEventListener("change", () => {
    chainManual = $("chain").value !== "auto"; found = null; persist();
    if ($("coin").value.trim()) lookup(); else render();
  });
  $("lookup").addEventListener("click", lookup);

  // ---- canvas card (used when there's no link card) -------------------------------------------------
  const fontsReady = Promise.all(["800 80px Inter", "600 40px Inter", "700 50px 'JetBrains Mono'", "900 120px Inter"].map((f) => document.fonts.load(f))).catch(() => {});
  const MINT = "#3ee6a8", RED = "#ff5d6c", INK = "#f1f2f4", MUTED = "#8b8e98";
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function base(ctx, W, H) {
    ctx.fillStyle = "#08090b"; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.7);
    glow.addColorStop(0, "rgba(62,230,168,.14)"); glow.addColorStop(1, "rgba(62,230,168,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.strokeStyle = "rgba(62,230,168,.22)"; ctx.lineWidth = 5; ctx.beginPath(); const y0 = H * 0.5;
    ctx.moveTo(0, y0); ctx.lineTo(W * .55, y0); ctx.lineTo(W * .58, y0 - 40); ctx.lineTo(W * .61, y0 + 50); ctx.lineTo(W * .645, y0 - 200);
    ctx.lineTo(W * .68, y0 + 140); ctx.lineTo(W * .71, y0 - 20); ctx.lineTo(W * .73, y0); ctx.lineTo(W, y0); ctx.stroke(); ctx.restore();
    ctx.fillStyle = MINT; rr(ctx, 80, 70, 84, 84, 22); ctx.fill();
    ctx.fillStyle = "#03140d"; ctx.font = "900 56px Inter"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("℞", 122, 114);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK; ctx.font = "800 38px Inter"; ctx.fillText(set.sign, 188, 106);
    ctx.fillStyle = MUTED; ctx.font = "600 26px Inter"; ctx.fillText(set.handle || "Prescription", 188, 144);
  }
  function fit(ctx, text, max, size, weight = 800) { let s = size; do { ctx.font = `${weight} ${s}px Inter`; s -= 4; } while (ctx.measureText(text).width > max && s > 30); return s + 4; }
  function wrap(ctx, text, max) {
    const lines = []; let cur = "";
    for (const w of text.split(/\s+/)) { const t2 = cur ? `${cur} ${w}` : w; if (ctx.measureText(t2).width > max && cur) { lines.push(cur); cur = w; } else cur = t2; }
    if (cur) lines.push(cur); return lines.slice(0, 2);
  }
  function stat(ctx, x, y, w, label, value, color) {
    ctx.fillStyle = "#121317"; rr(ctx, x, y, w, 150, 22); ctx.fill();
    ctx.strokeStyle = color ? color : "#2e3038"; ctx.lineWidth = color ? 3 : 2; ctx.stroke();
    ctx.fillStyle = MUTED; ctx.font = "700 24px Inter"; ctx.fillText(label, x + 30, y + 52);
    ctx.fillStyle = color || INK; ctx.font = "700 58px 'JetBrains Mono'"; ctx.fillText(value, x + 30, y + 120);
  }
  function foot(ctx, W, H, right) {
    ctx.fillStyle = MUTED; ctx.font = "600 26px Inter"; ctx.textAlign = "right"; ctx.fillText(right, W - 80, H - 64); ctx.textAlign = "left";
    ctx.fillText(today().toUpperCase(), 80, H - 64);
  }
  async function drawCall(s, v) {
    await fontsReady;
    const c = $("card"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    base(ctx, W, H);
    ctx.fillStyle = INK; fit(ctx, v.display, W - 160, 140, 900); ctx.fillText(v.display, 80, 330);
    ctx.fillStyle = "#c9ccd3"; ctx.font = "500 42px Inter";
    wrap(ctx, s.thesis || "Your one-line thesis", W - 160).forEach((l, i) => ctx.fillText(l, 80, 410 + i * 56));
    const w = (W - 160 - 40) / 3;
    stat(ctx, 80, 560, w, "CALLED AT", R.fmt(v.mcN));
    stat(ctx, 80 + w + 20, 560, w, `TARGET ${R.mult(v.mcN, v.tgN)}`.trim(), R.fmt(v.tgN), MINT);
    stat(ctx, 80 + 2 * (w + 20), 560, w, "OUT BELOW", R.fmt(v.stN), RED);
    foot(ctx, W, H, `${v.hold.toUpperCase()} · NFA`);
  }
  async function drawReceipt(e, kind, nowN) {
    await fontsReady;
    const c = $("rcard"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    base(ctx, W, H);
    const filled = kind === "filled", col = filled ? MINT : RED;
    const disp = e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker;
    ctx.fillStyle = INK; fit(ctx, disp, W - 600, 120, 900); ctx.fillText(disp, 80, 320);
    ctx.fillStyle = MUTED; ctx.font = "600 34px Inter"; ctx.fillText(`Called ${e.date} at ${R.fmt(e.mc)}`, 80, 385);
    ctx.font = "700 92px 'JetBrains Mono'"; ctx.fillStyle = col;
    ctx.fillText(filled ? `${R.fmt(e.mc)} → ${R.fmt(nowN)}` : `Out at ${R.fmt(e.stop)}`, 80, 560);
    if (filled && R.mult(e.mc, nowN)) { ctx.font = "900 64px Inter"; ctx.fillStyle = INK; ctx.fillText(R.mult(e.mc, nowN), 80, 660); }
    ctx.save(); ctx.translate(W - 300, 300); ctx.rotate(-0.16);
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 9; rr(ctx, -220, -80, 440, 160, 24); ctx.stroke();
    ctx.font = "900 78px Inter"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(filled ? "FILLED" : "EXPIRED", 0, 4);
    ctx.restore(); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    foot(ctx, W, H, filled ? "PRESCRIPTION FILLED" : "NOT EVERY PATIENT MAKES IT");
  }

  // ---- render --------------------------------------------------------------------------------------
  function meter(boxId, countId, barId, text) {
    const n = R.xlen(text);
    $(countId).textContent = n;
    $(barId).style.width = `${Math.min(100, (n / 280) * 100)}%`;
    document.getElementById(countId).closest(".meter").classList.toggle("over", n > 280);
    return n;
  }
  // X shows links shortened to ~23 visible chars: mirror that in the preview.
  const preview = (text) => esc(text).replace(/https?:\/\/(\S+)/g, (m, rest) => `<span class="u">${rest.length > 26 ? rest.slice(0, 25) + "…" : rest}</span>`);
  let lastCard = "";
  function render() {
    const s = state();
    const v = R.view(s);
    const text = R.postText(style, s);
    const mode = $("linkmode").value;
    $("custom").hidden = mode !== "custom";
    $("linkline").innerHTML = s.link ? `In the post: <b>${esc(s.link)}</b>` : mode === "none" ? "" : "Look up a coin to build the link.";

    // media: the card X will actually show
    const cardUrl = mode === "fomo" && s.ca && s.chain ? R.fomoCardUrl(s.chain, s.ca) : "";
    $("fomo-card").hidden = !cardUrl;
    if (cardUrl && cardUrl !== lastCard) { lastCard = cardUrl; $("fomo-card").dataset.state = "loading"; $("fomo-card").src = cardUrl; }
    $("dex-card").hidden = mode !== "dex" || !s.link;
    if (mode === "dex") {
      $("dex-card").href = s.link || "#";
      $("dex-img").hidden = !found?.og; if (found?.og) $("dex-img").src = found.og;
    }
    let domain = ""; try { domain = new URL(s.link).hostname; } catch {}
    $("custom-card").hidden = mode !== "custom" || !s.link; $("custom-domain").textContent = domain;
    $("card").hidden = mode !== "none";
    $("dl-card").hidden = mode !== "none";
    cardNote(mode, s);

    $("post").innerHTML = preview(text);
    meter("meter", "count", "bar", text);
    $("post-x").href = R.intent(text);
    $("reply").textContent = R.replyText(s) || "Look up a coin and the CA goes here.";
    $("steps").textContent = mode === "none"
      ? "Download image → Post on X → attach the image → post → copy reply → reply to yourself with the CA → save to ledger, then paste your post's link into the ledger row."
      : "Post on X → wait for the card to appear in X's composer → post → copy reply → reply to yourself with the CA → save to ledger, then paste your post's link into the ledger row.";
    if (mode === "none") drawCall(s, v);
  }
  function cardNote(mode, s) {
    const n = $("card-note"); n.className = "note";
    if (mode === "fomo") {
      if (!s.ca || !s.chain) { n.textContent = "The FOMO chart card shows here after a lookup."; return; }
      const st = $("fomo-card").dataset.state;
      if (st === "generic") { n.className = "note warn"; n.textContent = `FOMO has no chart card for ${chainName(s.chain)} coins, so X would show FOMO's ad. Pick DexScreener or your Rx image instead.`; }
      else if (st === "error") { n.className = "note warn"; n.textContent = "FOMO's card didn't load. Check your connection, or pick another link."; }
      else n.textContent = "This is FOMO's live card, the one X will show. If you attach an image on X, the card disappears.";
    } else if (mode === "dex") n.textContent = found?.og ? "DexScreener's card for this coin." : "X will show DexScreener's preview for this page.";
    else if (mode === "custom") n.textContent = "X shows whatever preview that site provides.";
    else n.textContent = "Download this image and attach it on X.";
  }
  $("fomo-card").addEventListener("load", (e) => { e.target.dataset.state = e.target.naturalHeight === R.FOMO_CARD_H ? "ok" : "generic"; cardNote($("linkmode").value, state()); });
  $("fomo-card").addEventListener("error", (e) => { e.target.dataset.state = "error"; cardNote($("linkmode").value, state()); });

  async function copy(text, btn) {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = "Copied ✓"; } catch { btn.textContent = "Copy blocked: select and copy by hand"; }
    setTimeout(() => (btn.textContent = old), 1600);
  }
  function download(canvas, name) {
    canvas.toBlob((b) => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  }
  $("copy-post").addEventListener("click", (e) => copy(R.postText(style, state()), e.currentTarget));
  $("copy-reply").addEventListener("click", (e) => copy(R.replyText(state()), e.currentTarget));
  $("dl-card").addEventListener("click", () => download($("card"), `rx-${R.view(state()).tk.slice(1).toLowerCase()}.png`));

  // ---- ledger ------------------------------------------------------------------------------------------
  let ledger = load("rx:ledger", []);
  const saveLedger = () => save("rx:ledger", ledger);
  function flash(btn, msg) { const old = btn.textContent; btn.textContent = msg; setTimeout(() => (btn.textContent = old), 2600); }
  let freshId = null;
  // Adds the call in the composer. Returns a message; never adds the same open call twice.
  function addCurrent() {
    const s = state(), v = R.view(s);
    if (!isFinite(v.mcN) || !isFinite(v.tgN) || !isFinite(v.stN)) return { ok: false, msg: "Not saved: fill in Called at, Target and Out below" };
    if (!s.ticker) return { ok: false, msg: "Not saved: add the ticker" };
    const dup = ledger.find((e) => e.status === "open" && e.ticker === v.tk && (e.ca || "") === (s.ca || "") && e.mc === v.mcN && e.target === v.tgN && e.stop === v.stN);
    if (dup) { freshId = dup.id; renderLedger(); return { ok: true, msg: "Already in the ledger ✓" }; }
    const e = { id: Date.now(), ticker: v.tk, name: s.name, ca: s.ca, chain: s.chain, mc: v.mcN, target: v.tgN, stop: v.stN,
      thesis: s.thesis, holding, date: today(), link: s.link, postUrl: "", status: "open", now: null };
    ledger.unshift(e); freshId = e.id; saveLedger(); renderLedger();
    return { ok: true, msg: "Saved to the ledger ✓ Paste your post's link into its row" };
  }
  $("save").addEventListener("click", (ev) => flash(ev.currentTarget, addCurrent().msg));
  // Posting = saving. The link still opens X; the ledger row is waiting when you come back.
  const onPost = () => { const r = addCurrent(); $("post-note").textContent = r.msg; $("post-note").className = r.ok ? "note" : "note warn"; };
  $("post-x").addEventListener("click", onPost);
  $("post-x").addEventListener("auxclick", (e) => { if (e.button === 1) onPost(); });

  // ---- add a call you already posted -----------------------------------------------------------
  const isoToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const pastFields = ["ticker", "mc", "target", "stop", "ca", "url"];
  $("add-past").addEventListener("click", () => { $("past").hidden = !$("past").hidden; if (!$("past").hidden) { $("past-date").value ||= isoToday(); $("past-text").focus(); } });
  $("past-cancel").addEventListener("click", () => { $("past").hidden = true; });
  $("past-text").addEventListener("input", () => {
    const p = R.parseCall($("past-text").value);
    if (p.ticker) $("past-ticker").value = p.name ? `${p.ticker} (${p.name})` : p.ticker;
    for (const k of ["mc", "target", "stop"]) if (isFinite(p[k])) $(`past-${k}`).value = R.fmt(p[k]).slice(1);
    if (p.ca) $("past-ca").value = p.ca;
    $("past").dataset.holding = p.holding;
    $("past-msg").textContent = "Check the numbers, then add.";
  });
  $("past-add").addEventListener("click", async () => {
    const tkRaw = $("past-ticker").value.trim();
    const m = tkRaw.match(/^\$?([A-Za-z0-9]+)\s*(?:\((.+)\))?$/);
    const mc = R.parseMoney($("past-mc").value), target = R.parseMoney($("past-target").value), stop = R.parseMoney($("past-stop").value);
    if (!m) { $("past-msg").textContent = "Add the ticker."; return; }
    if (!isFinite(mc) || !isFinite(target)) { $("past-msg").textContent = "Called at and Target are needed (e.g. 2.9M and 4M)."; return; }
    const parsed = R.parseInput($("past-ca").value.trim());
    let ca = parsed.ca || "", chain = parsed.chain || "";
    $("past-msg").textContent = "Adding…";
    if (ca || parsed.pair) {
      try { const r = await R.lookup(fetch, { ...parsed, chain: chain || "auto" }); ca = r.ca; chain = r.chain; }
      catch (err) { $("past-msg").textContent = `Couldn't find that coin (${err.message}). Added without live checks.`; }
    }
    const d = $("past-date").value ? new Date(`${$("past-date").value}T12:00`) : new Date();
    const e = { id: Date.now(), ticker: "$" + m[1].toUpperCase(), name: m[2] || "", ca, chain: chain === "auto" ? "" : chain, mc, target,
      stop: isFinite(stop) ? stop : null, thesis: "", holding: $("past").dataset.holding || "Y",
      date: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), link: "", postUrl: $("past-url").value.trim(), status: "open", now: null };
    ledger.unshift(e); freshId = e.id; saveLedger();
    if (e.ca) await check(e); else renderLedger();
    ["text", ...pastFields].forEach((k) => ($(`past-${k}`).value = ""));
    $("past").hidden = true;
  });
  function renderLedger() {
    const box = $("ledger");
    const f = ledger.filter((e) => e.status === "filled").length, x = ledger.filter((e) => e.status === "expired").length;
    $("record").textContent = ledger.length ? `${ledger.length} calls · ${f} filled · ${x} expired · ${ledger.length - f - x} open` : "";
    if (!ledger.length) { box.innerHTML = `<div class="empty">No calls yet. Write one above and save it.</div>`; return; }
    box.innerHTML = "";
    for (const e of ledger) {
      const row = document.createElement("div");
      row.className = e.id === freshId ? "lrow fresh" : "lrow"; row.dataset.id = e.id;
      const hint = e.checkErr ? `<span class="hint bad">${esc(e.checkErr)}</span>`
        : e.now == null ? "" : e.now >= e.target ? `<span class="hint">Target hit: post the ✅</span>`
        : e.now <= e.stop ? `<span class="hint bad">Below your exit: post the ❌</span>` : `<span class="hint mid">${R.mult(e.mc, e.now)} so far</span>`;
      const disp = e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker;
      row.innerHTML = `
        <div><span class="tk">${esc(disp)}</span><span class="k">${esc(e.date)} · ${esc(chainName(e.chain || "?"))} · ${e.holding === "Y" ? "holding" : "not holding"}</span></div>
        <div><span class="k">Called</span><span class="v">${R.fmt(e.mc)}</span></div>
        <div><span class="k">Target</span><span class="v">${R.fmt(e.target)}</span></div>
        <div><span class="k">Exit</span><span class="v">${R.fmt(e.stop)}</span></div>
        <div><span class="k">Now</span><span class="v">${e.now == null ? "–" : R.fmt(e.now)}</span>${hint}</div>
        <div><input placeholder="Paste your post's X link" value="${esc(e.postUrl)}" spellcheck="false" /></div>
        <div class="acts"><span class="status ${e.status}">${e.status}</span></div>`;
      row.querySelector("input").addEventListener("change", (ev) => { e.postUrl = ev.target.value.trim(); saveLedger(); });
      const acts = row.querySelector(".acts");
      const mk = (label, cls, fn) => { const b = Object.assign(document.createElement("button"), { className: `btn small ${cls}`, textContent: label, type: "button" }); b.addEventListener("click", fn); acts.append(b); return b; };
      if (e.ca) mk("Check", "", () => check(e));
      mk("✅ Filled", "", () => openReceipt(e, "filled"));
      mk("❌ Expired", "", () => openReceipt(e, "expired"));
      const del = mk("✕", "bad", () => { if (del.dataset.sure) { ledger = ledger.filter((y) => y !== e); saveLedger(); renderLedger(); } else { del.dataset.sure = "1"; del.textContent = "Delete?"; } });
      box.append(row);
    }
  }
  async function check(e) {
    try { const r = await R.lookup(fetch, { ca: e.ca, chain: e.chain || "auto" }); e.now = r.mc || null; e.checkErr = ""; }
    catch (err) { e.checkErr = err.message; }
    saveLedger(); renderLedger();
  }
  $("check-all").addEventListener("click", async (ev) => {
    const open = ledger.filter((y) => y.status === "open" && y.ca);
    if (!open.length) return flash(ev.currentTarget, "Nothing open to check");
    for (const e of open) await check(e);
  });

  // ---- receipts ------------------------------------------------------------------------------------------
  function openReceipt(e, kind) {
    e.status = kind; saveLedger(); renderLedger();
    const nowN = kind === "filled" ? (e.now && e.now >= e.target ? e.now : e.target) : e.stop;
    const text = R.receiptText(kind, e, nowN);
    $("receipt-panel").hidden = false;
    $("receipt-title").textContent = kind === "filled" ? "Receipt: Prescription filled ✅" : "Receipt: Prescription expired ❌";
    $("receipt").textContent = text;
    meter(null, "rcount", "rbar", text + (e.postUrl ? " https://x.com/q" : ""));
    $("post-receipt").href = R.intent(text, e.postUrl);
    $("receipt-note").textContent = e.postUrl
      ? "Your original post is attached, so X shows this as a quote of your call."
      : "Paste your original post's link into the ledger row first, so this quotes your call.";
    $("copy-receipt").onclick = (ev) => copy(text, ev.currentTarget);
    $("dl-rcard").onclick = () => download($("rcard"), `rx-${kind}-${e.ticker.replace(/^\$/, "").toLowerCase()}.png`);
    drawReceipt(e, kind, nowN);
    // only move the page if the receipt is off-screen, and without the smooth-scroll tug
    const top = $("receipt-panel").getBoundingClientRect().top;
    if (top > innerHeight - 120 || top < 0) $("receipt-panel").scrollIntoView({ block: "start" });
  }

  applyLinks();
  render();
  renderLedger();
  if (found) setFound("ok", `✓ <b>$${esc(found.symbol)}</b><span class="tag">${esc(chainName(found.chain))}</span> · MC ${R.fmt(found.mc)} when looked up. Hit Look up to refresh.`);
  if (location.hash === "#receipt" && ledger[0]) openReceipt(ledger[0], ledger[0].status === "expired" ? "expired" : "filled");
})();
