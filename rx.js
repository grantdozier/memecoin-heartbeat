// Rx Desk UI. Parsing, lookup and post text live in rx-core.js (unit-tested in tests/).
(() => {
  const R = window.RxCore;
  const cfg = window.HEARTBEAT_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const chainName = (id) => (R.CHAINS.find(([k]) => k === id) || [id, id])[1];
  const seg = (id, value, onPick) => {
    const btns = document.querySelectorAll(`#${id} button`);
    btns.forEach((b) => {
      b.type = "button";
      b.classList.toggle("on", b.dataset.v === value);
      b.addEventListener("click", () => { btns.forEach((x) => x.classList.toggle("on", x === b)); onPick(b.dataset.v); });
    });
  };
  const setSeg = (id, value) => document.querySelectorAll(`#${id} button`).forEach((b) => b.classList.toggle("on", b.dataset.v === value));

  // ---- your links (settings) ---------------------------------------------------------------
  const me = load("rx:me", {});
  const set = { sign: me.sign ?? cfg.RX_SIGN ?? "The Doc", handle: me.handle ?? cfg.X_HANDLE ?? "", ref: me.ref ?? cfg.FOMO_REF ?? "", replylink: me.replylink ?? "" };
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
    el.addEventListener("input", () => { set[k] = el.value.trim(); save("rx:me", set); localStorage.removeItem("rx:sign"); localStorage.removeItem("rx:handle"); applyLinks(); render(); renderTech(); });
  }

  // ---- tabs -----------------------------------------------------------------------------------
  let tab = ["tech", "engage"].includes(localStorage.getItem("rx:tab")) ? localStorage.getItem("rx:tab") : "coin";
  function showTab(t) {
    tab = t; localStorage.setItem("rx:tab", t);
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    document.querySelectorAll("main [data-tab]").forEach((s) => {
      if (s.id === "receipt-panel") s.hidden = t !== "coin" || !receiptOpen;
      else s.hidden = s.dataset.tab !== t;
    });
    if (t === "tech") renderTech(); else if (t === "engage") renderEngage(); else render();
  }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

  // ---- undo (covers the ledger and the tech log) -----------------------------------------------
  let ledger = load("rx:ledger", []);
  let techLog = load("rx:tech-log", []);
  const undoStack = [];
  let toastTimer;
  function persistAll() { save("rx:ledger", ledger); save("rx:tech-log", techLog); }
  function mutate(label, fn) {
    undoStack.push({ ledger: JSON.stringify(ledger), tech: JSON.stringify(techLog), label });
    if (undoStack.length > 30) undoStack.shift();
    fn(); persistAll(); renderLedger(); renderTechLog(); toast(label);
  }
  function undo() {
    const s = undoStack.pop();
    if (!s) return;
    ledger = JSON.parse(s.ledger); techLog = JSON.parse(s.tech);
    persistAll(); renderLedger(); renderTechLog();
    receiptOpen = false; $("receipt-panel").hidden = true;
    toast(`Undid: ${s.label}`, false);
  }
  function toast(msg, canUndo = true) {
    $("toast-msg").textContent = msg; $("toast-undo").hidden = !canUndo; $("toast").hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => ($("toast").hidden = true), canUndo ? 9000 : 2500);
  }
  $("toast-undo").addEventListener("click", undo);
  $("undo").addEventListener("click", undo);
  $("t-undo").addEventListener("click", undo);
  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing && undoStack.length) { e.preventDefault(); undo(); }
  });

  // ---- chain dropdown ----------------------------------------------------------------------
  for (const [id, label] of R.CHAINS) $("chain").append(new Option(label, id));

  // ---- coin composer state --------------------------------------------------------------------
  const F = ["coin", "chain", "ticker", "name", "xhandle", "mc", "target", "stop", "thesis", "thesis2", "linkmode", "custom"];
  const draft = load("rx:draft", {});
  let holding = draft.holding || "Y";
  let style = R.STYLES[draft.style] ? draft.style : "clean";
  let off = Array.isArray(draft.off) ? draft.off : [];
  let media = draft.media === "image" ? "image" : "card";
  let chainManual = Boolean(draft.chainManual); // a chain you picked yourself sticks; one the lookup picked doesn't
  let found = draft.found || null;
  F.forEach((id) => { if (draft[id] != null && draft[id] !== "") $(id).value = draft[id]; });
  if (!$("chain").value) $("chain").value = "auto";
  $("xhandle").dataset.auto = draft.xAuto || ""; $("xhandle").dataset.for = draft.xFor || "";
  if (!$("linkmode").value) $("linkmode").value = "fomo";

  function persist() { const d = { holding, style, off, media, found, chainManual, xAuto: $("xhandle").dataset.auto || "", xFor: $("xhandle").dataset.for || "" }; F.forEach((id) => (d[id] = $(id).value)); save("rx:draft", d); }
  function state() {
    const v = Object.fromEntries(F.map((id) => [id, $(id).value.trim()]));
    const parsed = R.parseInput(v.coin);
    const ca = found?.ca || parsed.ca || "";
    const chain = v.chain !== "auto" ? v.chain : found?.chain || (parsed.chain !== "auto" ? parsed.chain : "") || "";
    const s = { ...v, xhandle: R.xHandleFrom(v.xhandle), ca, chain, holding, off, ref: set.replylink };
    s.link = R.postLink(v.linkmode, s, set.ref);
    return s;
  }
  seg("holding", holding, (v) => { holding = v; persist(); render(); });
  seg("media", media, (v) => { media = v; persist(); render(); });
  for (const [k, st] of Object.entries(R.STYLES)) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.style = k;
    b.innerHTML = `<b>${st.name}</b><span>${st.hint}</span>`;
    b.classList.toggle("on", k === style);
    b.addEventListener("click", () => { style = k; document.querySelectorAll("#styles button").forEach((x) => x.classList.toggle("on", x === b)); persist(); render(); });
    $("styles").append(b);
  }
  function drawToggles(boxId, keys, offList, onChange) {
    const box = $(boxId);
    if (box.dataset.keys === keys.join() && box.dataset.off === offList.join()) return;
    box.dataset.keys = keys.join(); box.dataset.off = offList.join();
    box.innerHTML = "";
    for (const k of keys) {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: R.SECTIONS[k] || k });
      b.dataset.key = k;
      b.classList.toggle("off", offList.includes(k));
      b.addEventListener("click", () => onChange(k));
      box.append(b);
    }
  }
  document.querySelectorAll(".chips button").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault();
    const mc = R.parseMoney($("mc").value);
    if (!isFinite(mc)) { $("mc").focus(); return; }
    $(b.parentElement.dataset.for).value = R.fmt(mc * Number(b.dataset.x)).slice(1);
    persist(); render();
  }));
  ["ticker", "name", "xhandle", "mc", "target", "stop", "thesis", "thesis2", "custom"].forEach((id) => $(id).addEventListener("input", () => { if (id === "xhandle") $("xhandle").dataset.auto = "0"; persist(); render(); }));
  $("linkmode").addEventListener("change", () => { persist(); render(); });

  // ---- lookup ------------------------------------------------------------------------------------
  let seq = 0;
  function setFound(st, html) { $("found").dataset.state = st; $("found").innerHTML = html; }
  async function lookup() {
    const raw = $("coin").value.trim();
    const parsed = R.parseInput(raw);
    if (!parsed.ca && !parsed.pair) {
      found = null; persist(); render();
      setFound(raw ? "error" : "idle", raw ? "That isn't a contract address or a coin link I can read." : "Paste anything: the chain is detected automatically.");
      return;
    }
    const picked = $("chain").value;
    if (parsed.chain && parsed.chain !== "auto" && R.CHAINS.some(([k]) => k === parsed.chain)) $("chain").value = parsed.chain;
    const asked = $("chain").value;
    const my = ++seq;
    setFound("busy", "Looking up on DexScreener…");
    try {
      const r = await R.lookup(fetch, { ...parsed, chain: asked });
      if (my !== seq) return;
      // fill the project's X from DexScreener unless you typed your own
      // A handle belongs to one coin: a new coin gets its own (or none), a handle you typed for this coin stays.
      const sameCoin = $("xhandle").dataset.for === r.ca && $("xhandle").dataset.auto !== "1";
      if (!sameCoin) { $("xhandle").value = r.x ? "@" + r.x : ""; $("xhandle").dataset.auto = "1"; }
      $("xhandle").dataset.for = r.ca;
      found = r; chainManual = false;
      if (!R.CHAINS.some(([k]) => k === r.chain)) $("chain").append(new Option(r.chain, r.chain));
      $("chain").value = r.chain;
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

  // ---- neon canvas cards -------------------------------------------------------------------------
  const fontsReady = Promise.all(["800 80px Inter", "600 40px Inter", "700 50px 'JetBrains Mono'", "900 120px Inter"].map((f) => document.fonts.load(f))).catch(() => {});
  const MINT = "#3ee6a8", RED = "#ff5d6c", INK = "#f1f2f4", MUTED = "#8b8e98", CYAN = "#4cc9ff", AMBER = "#ffb547", VIOLET = "#b69cff";
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function base(ctx, W, H, accent = MINT) {
    ctx.fillStyle = "#07080a"; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.7);
    glow.addColorStop(0, accent + "26"); glow.addColorStop(1, accent + "00");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.035)"; ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.save(); ctx.strokeStyle = accent + "55"; ctx.lineWidth = 5; ctx.shadowColor = accent; ctx.shadowBlur = 22; ctx.beginPath(); const y0 = H * 0.5;
    ctx.moveTo(0, y0); ctx.lineTo(W * .55, y0); ctx.lineTo(W * .58, y0 - 40); ctx.lineTo(W * .61, y0 + 50); ctx.lineTo(W * .645, y0 - 200);
    ctx.lineTo(W * .68, y0 + 140); ctx.lineTo(W * .71, y0 - 20); ctx.lineTo(W * .73, y0); ctx.lineTo(W, y0); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.fillStyle = MINT; ctx.shadowColor = MINT; ctx.shadowBlur = 24; rr(ctx, 80, 70, 84, 84, 22); ctx.fill(); ctx.restore();
    ctx.fillStyle = "#03140d"; ctx.font = "900 56px Inter"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("℞", 122, 114);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK; ctx.font = "800 38px Inter"; ctx.fillText(set.sign, 188, 106);
    ctx.fillStyle = MUTED; ctx.font = "600 26px Inter"; ctx.fillText(set.handle || "Prescription", 188, 144);
  }
  // Glowing rubber stamp: outer glow pass, then a crisp pass.
  function stamp(ctx, x, y, text, color, { rot = -0.16, size = 78 } = {}) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.font = `900 ${size}px Inter`;
    const w = ctx.measureText(text).width + size * 1.1, h = size * 1.9;
    for (const [blur, alpha] of [[40, 0.9], [14, 1], [0, 1]]) {
      ctx.globalAlpha = alpha; ctx.shadowColor = color; ctx.shadowBlur = blur;
      ctx.strokeStyle = color; ctx.lineWidth = 9; rr(ctx, -w / 2, -h / 2, w, h, 24); ctx.stroke();
      ctx.fillStyle = blur ? color : "#eafff6"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 4);
    }
    ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.shadowBlur = 0; ctx.fillText(text, 0, 4);
    ctx.restore(); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }
  function fit(ctx, text, max, size, weight = 800) { let s = size; do { ctx.font = `${weight} ${s}px Inter`; s -= 4; } while (ctx.measureText(text).width > max && s > 30); return s + 4; }
  function wrap(ctx, text, max, n = 2) {
    const lines = []; let cur = "";
    for (const w of String(text).split(/\s+/)) { const t2 = cur ? `${cur} ${w}` : w; if (ctx.measureText(t2).width > max && cur) { lines.push(cur); cur = w; } else cur = t2; }
    if (cur) lines.push(cur); return lines.slice(0, n);
  }
  function stat(ctx, x, y, w, label, value, color) {
    ctx.save(); ctx.fillStyle = "#111216"; rr(ctx, x, y, w, 150, 22); ctx.fill();
    if (color) { ctx.shadowColor = color; ctx.shadowBlur = 18; }
    ctx.strokeStyle = color || "#2e3038"; ctx.lineWidth = color ? 3 : 2; ctx.stroke(); ctx.restore();
    ctx.fillStyle = MUTED; ctx.font = "700 24px Inter"; ctx.fillText(label, x + 30, y + 52);
    ctx.save(); if (color) { ctx.shadowColor = color; ctx.shadowBlur = 12; }
    ctx.fillStyle = color || INK; ctx.font = "700 58px 'JetBrains Mono'"; ctx.fillText(value, x + 30, y + 120); ctx.restore();
  }
  function foot(ctx, W, H, right) {
    ctx.fillStyle = MUTED; ctx.font = "600 26px Inter"; ctx.textAlign = "right"; ctx.fillText(right, W - 80, H - 64); ctx.textAlign = "left";
    ctx.fillText(today().toUpperCase(), 80, H - 64);
  }
  // Keep a ready PNG of each card, so "Copy image" can write to the clipboard instantly on click.
  const blobs = {};
  function cache(canvas) { canvas.toBlob((b) => (blobs[canvas.id] = b), "image/png"); }

  async function drawCall(s, v) {
    await fontsReady;
    const c = $("card"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    base(ctx, W, H);
    stamp(ctx, W - 330, 175, "PRESCRIBED", MINT, { rot: -0.12, size: 60 });
    ctx.fillStyle = INK; fit(ctx, v.display, W - 160, 140, 900); ctx.fillText(v.display, 80, 340);
    ctx.fillStyle = "#c9ccd3"; ctx.font = "500 42px Inter";
    if (!off.includes("thesis")) wrap(ctx, s.thesis || "Your one-line thesis", W - 160).forEach((l, i) => ctx.fillText(l, 80, 415 + i * 56));
    const w = (W - 160 - 40) / 3;
    stat(ctx, 80, 560, w, "CALLED AT", R.fmt(v.mcN));
    stat(ctx, 80 + w + 20, 560, w, `TARGET ${R.mult(v.mcN, v.tgN)}`.trim(), R.fmt(v.tgN), MINT);
    if (!off.includes("exit")) stat(ctx, 80 + 2 * (w + 20), 560, w, "OUT BELOW", R.fmt(v.stN), RED);
    foot(ctx, W, H, off.includes("hold") ? "℞" : `${v.hold.toUpperCase()} · NFA`);
    cache(c);
  }
  async function drawReceipt(e, kind, nowN) {
    await fontsReady;
    const c = $("rcard"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    const filled = kind === "filled", col = filled ? MINT : RED;
    base(ctx, W, H, col);
    const disp = e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker;
    ctx.fillStyle = INK; fit(ctx, disp, W - 640, 120, 900); ctx.fillText(disp, 80, 320);
    ctx.fillStyle = MUTED; ctx.font = "600 34px Inter"; ctx.fillText(`Called ${e.date} at ${R.fmt(e.mc)}`, 80, 385);
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 24;
    ctx.font = "700 92px 'JetBrains Mono'"; ctx.fillStyle = col;
    ctx.fillText(filled ? `${R.fmt(e.mc)} → ${R.fmt(nowN)}` : `Out at ${R.fmt(e.stop)}`, 80, 560); ctx.restore();
    if (filled && R.mult(e.mc, nowN)) { ctx.font = "900 64px Inter"; ctx.fillStyle = INK; ctx.fillText(R.mult(e.mc, nowN), 80, 660); }
    stamp(ctx, W - 300, 300, filled ? "FILLED" : "EXPIRED", col);
    foot(ctx, W, H, filled ? "PRESCRIPTION FILLED" : "NOT EVERY PATIENT MAKES IT");
    cache(c);
  }

  // ---- copying images -------------------------------------------------------------------------------
  // Must run straight from a click. Uses the PNG cached after the last draw.
  function copyImage(canvasId, noteEl) {
    const say = (m, warn) => { if (noteEl) { noteEl.textContent = m; noteEl.className = warn ? "note warn" : "note"; } };
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("no clipboard");
      const blob = blobs[canvasId] || new Promise((res) => $(canvasId).toBlob(res, "image/png"));
      navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])
        .then(() => say("Image copied ✓ In X's composer press Ctrl+V (⌘V on Mac) to attach it."))
        .catch(() => say("Your browser blocked copying the image. Use Download image and attach it on X.", true));
    } catch { say("This browser can't copy images. Use Download image and attach it on X.", true); }
  }
  function download(canvas, name) {
    canvas.toBlob((b) => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(b), download: name });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  }
  async function copy(text, btn) {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = "Copied ✓"; } catch { btn.textContent = "Copy blocked: select and copy by hand"; }
    setTimeout(() => (btn.textContent = old), 1600);
  }

  // ---- render coin post -------------------------------------------------------------------------------
  function meter(countId, barId, text) {
    const n = R.xlen(text);
    $(countId).textContent = n;
    $(barId).style.width = `${Math.min(100, (n / 280) * 100)}%`;
    $(countId).closest(".meter").classList.toggle("over", n > 280);
    return n;
  }
  const preview = (text) => esc(text).replace(/https?:\/\/(\S+)/g, (m, rest) => `<span class="u">${rest.length > 26 ? rest.slice(0, 25) + "…" : rest}</span>`);
  const useImage = (s) => media === "image" || !s.link || off.includes("link");
  let lastCard = "";
  function render() {
    const s = state();
    const v = R.view(s);
    drawToggles("toggles", R.postSections(style, s), off, (k) => { off = off.includes(k) ? off.filter((x) => x !== k) : [...off, k]; persist(); render(); });
    const text = R.postText(style, s);
    const mode = $("linkmode").value;
    const img = useImage(s);
    $("custom").hidden = mode !== "custom";
    $("linkline").innerHTML = s.link ? (off.includes("link") ? "Link is switched off below." : `In the post: <b>${esc(s.link)}</b>`) : mode === "none" ? "" : "Look up a coin to build the link.";

    const cardUrl = !img && mode === "fomo" && s.ca && s.chain ? R.fomoCardUrl(s.chain, s.ca) : "";
    $("fomo-card").hidden = !cardUrl;
    if (cardUrl && cardUrl !== lastCard) { lastCard = cardUrl; $("fomo-card").dataset.state = "loading"; $("fomo-card").src = cardUrl; }
    $("dex-card").hidden = img || mode !== "dex";
    if (mode === "dex") { $("dex-card").href = s.link || "#"; $("dex-img").hidden = !found?.og; if (found?.og) $("dex-img").src = found.og; }
    let domain = ""; try { domain = new URL(s.link).hostname; } catch {}
    $("custom-card").hidden = img || mode !== "custom" || !s.link; $("custom-domain").textContent = domain;
    $("card").hidden = !img;
    $("copy-card").hidden = !img; $("dl-card").hidden = !img;
    cardNote(mode, s, img);

    $("post").innerHTML = preview(text);
    meter("count", "bar", text);
    $("post-x").href = R.intent(text);
    $("reply").textContent = R.replyText(s) || "Look up a coin and the CA goes here.";
    $("steps").textContent = img
      ? "Post on X (your image is copied automatically) → press Ctrl+V in X's composer → post → copy reply → reply with the CA → paste your post's link into its ledger row."
      : "Post on X → wait for the card to appear in X's composer → post → copy reply → reply with the CA → paste your post's link into its ledger row.";
    if (img) drawCall(s, v);
  }
  function cardNote(mode, s, img) {
    const n = $("card-note"); n.className = "note";
    if (img) { n.textContent = s.link && !off.includes("link") ? "Your link stays in the text (with your ref code). X shows the image instead of the link's card." : "Your neon Rx image goes under the post."; return; }
    if (mode === "fomo") {
      if (!s.ca || !s.chain) { n.textContent = "The FOMO chart card shows here after a lookup."; return; }
      const st = $("fomo-card").dataset.state;
      if (st === "generic") { n.className = "note warn"; n.textContent = `FOMO has no chart card for ${chainName(s.chain)} coins, so X would show FOMO's ad. Switch to DexScreener or your Rx image.`; }
      else if (st === "error") { n.className = "note warn"; n.textContent = "FOMO's card didn't load. Check your connection, or pick another option."; }
      else n.textContent = "This is FOMO's live card, the one X will show.";
    } else if (mode === "dex") n.textContent = found?.og ? "DexScreener's card for this coin." : "X will show DexScreener's preview for this page.";
    else n.textContent = "X shows whatever preview that site provides.";
  }
  $("fomo-card").addEventListener("load", (e) => { e.target.dataset.state = e.target.naturalHeight === R.FOMO_CARD_H ? "ok" : "generic"; cardNote($("linkmode").value, state(), false); });
  $("fomo-card").addEventListener("error", (e) => { e.target.dataset.state = "error"; cardNote($("linkmode").value, state(), false); });

  $("copy-post").addEventListener("click", (e) => copy(R.postText(style, state()), e.currentTarget));
  $("copy-reply").addEventListener("click", (e) => copy(R.replyText(state()), e.currentTarget));
  $("copy-card").addEventListener("click", () => copyImage("card", $("post-note")));
  $("dl-card").addEventListener("click", () => download($("card"), `rx-${R.view(state()).tk.slice(1).toLowerCase()}.png`));

  // ---- ledger ---------------------------------------------------------------------------------------------
  let freshId = null;
  function flash(btn, msg) { const old = btn.textContent; btn.textContent = msg; setTimeout(() => (btn.textContent = old), 2600); }
  function addCurrent() {
    const s = state(), v = R.view(s);
    if (!isFinite(v.mcN) || !isFinite(v.tgN)) return { ok: false, msg: "Not saved to the ledger: fill in Called at and Target" };
    if (!s.ticker) return { ok: false, msg: "Not saved to the ledger: add the ticker" };
    const stop = isFinite(v.stN) ? v.stN : null;
    const dup = ledger.find((e) => e.status === "open" && e.ticker === v.tk && (e.ca || "") === (s.ca || "") && e.mc === v.mcN && e.target === v.tgN && e.stop === stop);
    if (dup) { freshId = dup.id; renderLedger(); return { ok: true, msg: "Already in the ledger ✓" }; }
    const e = { id: Date.now(), ticker: v.tk, name: s.name, xhandle: s.xhandle, ca: s.ca, chain: s.chain, mc: v.mcN, target: v.tgN, stop,
      thesis: s.thesis, holding, date: today(), link: s.link, postUrl: "", status: "open", now: null };
    freshId = e.id;
    mutate(`Added ${v.tk} to the ledger`, () => ledger.unshift(e));
    return { ok: true, msg: "Saved to the ledger ✓ Paste your post's link into its row." };
  }
  $("save").addEventListener("click", (ev) => flash(ev.currentTarget, addCurrent().msg));
  const onPost = () => {
    const s = state();
    const r = addCurrent();
    $("post-note").textContent = r.msg; $("post-note").className = r.ok ? "note" : "note warn";
    if (useImage(s)) copyImage("card", $("post-note"));
  };
  $("post-x").addEventListener("click", onPost);
  $("post-x").addEventListener("auxclick", (e) => { if (e.button === 1) onPost(); });

  // add a call you already posted
  const isoToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const pastFields = ["ticker", "mc", "target", "stop", "ca", "url"];
  $("add-past").addEventListener("click", () => {
    $("past").hidden = !$("past").hidden;
    if (!$("past").hidden) {
      $("past-date").value ||= isoToday();
      $("past").scrollIntoView({ block: "nearest" });
      $("past-text").focus();
    }
  });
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
    const m = $("past-ticker").value.trim().match(/^\$?([A-Za-z0-9]+)\s*(?:\((.+)\))?$/);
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
    freshId = e.id;
    mutate(`Added ${e.ticker} to the ledger`, () => ledger.unshift(e));
    if (e.ca) await check(ledger[0]);
    ["text", ...pastFields].forEach((k) => ($(`past-${k}`).value = ""));
    $("past").hidden = true;
  });

  function renderLedger() {
    const box = $("ledger");
    $("undo").disabled = $("t-undo").disabled = !undoStack.length;
    const f = ledger.filter((e) => e.status === "filled").length, x = ledger.filter((e) => e.status === "expired").length;
    $("record").textContent = ledger.length ? `${ledger.length} calls · ${f} filled · ${x} expired · ${ledger.length - f - x} open` : "";
    if (!ledger.length) { box.innerHTML = `<div class="empty">No calls yet. Write one above and post it.</div>`; return; }
    box.innerHTML = "";
    for (const e of ledger) {
      const row = document.createElement("div");
      row.className = `lrow${e.id === freshId ? " fresh" : ""}${e.status !== "open" ? " closed" : ""}`; row.dataset.id = e.id;
      const hint = e.checkErr ? `<span class="hint bad">${esc(e.checkErr)}</span>`
        : e.now == null || e.status !== "open" ? "" : e.now >= e.target ? `<span class="hint">Target hit: post the ✅</span>`
        : e.stop != null && e.now <= e.stop ? `<span class="hint bad">Below your exit: post the ❌</span>` : `<span class="hint mid">${R.mult(e.mc, e.now)} so far</span>`;
      const disp = e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker;
      row.innerHTML = `
        <div><span class="tk">${esc(disp)}</span><span class="k">${esc(e.date)} · ${esc(chainName(e.chain || "?"))} · ${e.holding === "Y" ? "holding" : "not holding"}</span></div>
        <div><span class="k">Called</span><span class="v">${R.fmt(e.mc)}</span></div>
        <div><span class="k">Target</span><span class="v">${R.fmt(e.target)}</span></div>
        <div><span class="k">Exit</span><span class="v">${R.fmt(e.stop)}</span></div>
        <div><span class="k">Now</span><span class="v">${e.now == null ? "–" : R.fmt(e.now)}</span>${hint}</div>
        <div><input placeholder="Paste your post's X link" value="${esc(e.postUrl)}" spellcheck="false" /></div>
        <div class="acts"><span class="status ${e.status}">${e.status}</span></div>`;
      row.querySelector("input").addEventListener("change", (ev) => { e.postUrl = ev.target.value.trim(); persistAll(); });
      const acts = row.querySelector(".acts");
      const mk = (label, cls, fn) => { const b = Object.assign(document.createElement("button"), { className: `btn small ${cls}`, textContent: label, type: "button" }); b.addEventListener("click", fn); acts.append(b); return b; };
      if (e.status === "open") {
        if (e.ca) mk("Check", "", () => check(e));
        mk("✅ Filled", "", () => openReceipt(e, "filled", true));
        mk("❌ Expired", "", () => openReceipt(e, "expired", true));
      } else {
        mk("Receipt", "", () => openReceipt(e, e.status, false));
        mk("Reopen", "", () => mutate(`Reopened ${e.ticker}`, () => { e.status = "open"; }));
      }
      mk("✕", "bad", () => mutate(`Deleted ${e.ticker}`, () => { ledger = ledger.filter((y) => y !== e); }));
      box.append(row);
    }
  }
  async function check(e) {
    try { const r = await R.lookup(fetch, { ca: e.ca, chain: e.chain || "auto" }); e.now = r.mc || null; e.checkErr = ""; }
    catch (err) { e.checkErr = err.message; }
    persistAll(); renderLedger();
  }
  $("check-all").addEventListener("click", async (ev) => {
    const open = ledger.filter((y) => y.status === "open" && y.ca);
    if (!open.length) return flash(ev.currentTarget, "Nothing open to check");
    for (const e of open) await check(e);
  });

  // ---- receipts ---------------------------------------------------------------------------------------------
  let receiptOpen = false;
  function openReceipt(e, kind, change) {
    if (change) mutate(`Marked ${e.ticker} ${kind}`, () => { e.status = kind; });
    const nowN = kind === "filled" ? (e.now && e.now >= e.target ? e.now : e.target) : e.stop;
    const text = R.receiptText(kind, e, nowN);
    receiptOpen = true; $("receipt-panel").hidden = false;
    $("receipt-title").textContent = kind === "filled" ? "Receipt: Prescription filled ✅" : "Receipt: Prescription expired ❌";
    $("receipt").textContent = text;
    meter("rcount", "rbar", text + (e.postUrl ? " https://x.com/q" : ""));
    $("post-receipt").href = R.intent(text, e.postUrl);
    $("post-receipt").onclick = () => copyImage("rcard", $("receipt-note"));
    $("receipt-note").textContent = e.postUrl
      ? "Your original post is attached, so X shows this as a quote of your call."
      : "Paste your original post's link into the ledger row first, so this quotes your call.";
    $("copy-receipt").onclick = (ev) => copy(text, ev.currentTarget);
    $("copy-rcard").onclick = () => copyImage("rcard", $("receipt-note"));
    $("dl-rcard").onclick = () => download($("rcard"), `rx-${kind}-${e.ticker.replace(/^\$/, "").toLowerCase()}.png`);
    drawReceipt(e, kind, nowN);
    const top = $("receipt-panel").getBoundingClientRect().top;
    if (top > innerHeight - 120 || top < 0) $("receipt-panel").scrollIntoView({ block: "start" });
  }

  // ---- TECH ---------------------------------------------------------------------------------------------------
  const TF = ["name", "handle", "what", "why", "shipped", "next", "link"];
  const td = load("rx:tech-draft", {});
  let tMode = td.mode === "building" ? "building" : "spotted";
  let tStyle = R.TECH_STYLES[td.style] ? td.style : tMode === "building" ? "lab" : "spotted";
  let tStage = td.stage || "BUILDING";
  let tOff = Array.isArray(td.off) ? td.off : [];
  let tMedia = td.media === "card" ? "card" : "image";
  TF.forEach((k) => { if (td[k]) $(`t-${k}`).value = td[k]; });
  const tState = () => ({ ...Object.fromEntries(TF.map((k) => [k, $(`t-${k}`).value.trim()])), mode: tMode, stage: tStage, off: tOff });
  const tPersist = () => save("rx:tech-draft", { ...tState(), style: tStyle, media: tMedia });
  TF.forEach((k) => $(`t-${k}`).addEventListener("input", () => { tPersist(); renderTech(); }));
  seg("t-mode", tMode, (v) => {
    tMode = v;
    if (R.TECH_STYLES[tStyle].mode !== v) tStyle = v === "building" ? "lab" : "spotted";
    tPersist(); renderTech();
  });
  seg("t-stage", tStage, (v) => { tStage = v; tPersist(); renderTech(); });
  seg("t-media", tMedia, (v) => { tMedia = v; tPersist(); renderTech(); });

  const STAMP = { spotted: ["SPOTTED", CYAN], BUILDING: ["BUILDING", AMBER], BETA: ["BETA", VIOLET], SHIPPED: ["SHIPPED", MINT] };
  async function drawTech(tt) {
    await fontsReady;
    const c = $("t-card"), ctx = c.getContext("2d"), W = c.width, H = c.height;
    const [label, col] = tt.mode === "spotted" ? STAMP.spotted : STAMP[tt.stage] || STAMP.BUILDING;
    base(ctx, W, H, col);
    stamp(ctx, W - 320, 180, label, col, { rot: -0.12, size: 64 });
    const name = tt.name || "Project";
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.fillStyle = INK; fit(ctx, name, W - 160, 140, 900); ctx.fillText(name, 80, 360); ctx.restore();
    ctx.fillStyle = "#d4d7dd"; ctx.font = "500 44px Inter";
    const lines = wrap(ctx, tt.what || "What it is, in one line", W - 160, 2);
    lines.forEach((l, i) => ctx.fillText(l, 80, 440 + i * 58));
    let y = 440 + lines.length * 58 + 30;
    if (tt.why && !tOff.includes("why")) { ctx.fillStyle = col; ctx.font = "600 36px Inter"; wrap(ctx, tt.why, W - 160, 1).forEach((l) => ctx.fillText(l, 80, y)); y += 60; }
    if (tt.mode === "building") {
      ctx.font = "600 34px Inter";
      if (tt.shipped && !tOff.includes("shipped")) { ctx.fillStyle = MINT; ctx.fillText(`✓ ${tt.shipped}`, 80, Math.min(y, H - 150)); y += 52; }
      if (tt.next && !tOff.includes("next")) { ctx.fillStyle = MUTED; ctx.fillText(`→ Next: ${tt.next}`, 80, Math.min(y, H - 110)); }
    } else if (tt.handle && !tOff.includes("builder")) {
      ctx.fillStyle = MUTED; ctx.font = "600 36px Inter"; ctx.fillText(`Built by ${tt.handle.startsWith("@") ? tt.handle : "@" + tt.handle}`, 80, Math.min(y, H - 120));
    }
    foot(ctx, W, H, tt.mode === "spotted" ? "TECH RX · TECH TO WATCH" : "TECH RX · BUILDING IN PUBLIC");
    cache(c);
  }
  const tUseImage = (tt) => tMedia === "image" || !tt.link || tOff.includes("link");
  function renderTech() {
    const tt = tState();
    $("t-building-fields").hidden = tMode !== "building";
    $("t-handle-wrap").hidden = tMode !== "spotted";
    // style chips for this mode
    const styles = Object.entries(R.TECH_STYLES).filter(([, st]) => st.mode === tMode);
    if ($("t-styles").dataset.mode !== tMode || $("t-styles").dataset.style !== tStyle) {
      $("t-styles").dataset.mode = tMode; $("t-styles").dataset.style = tStyle; $("t-styles").innerHTML = "";
      for (const [k, st] of styles) {
        const b = Object.assign(document.createElement("button"), { type: "button", innerHTML: `<b>${st.name}</b><span>${st.hint}</span>` });
        b.dataset.style = k; b.classList.toggle("on", k === tStyle);
        b.addEventListener("click", () => { tStyle = k; tPersist(); renderTech(); });
        $("t-styles").append(b);
      }
    }
    drawToggles("t-toggles", R.techSections(tStyle, tt), tOff, (k) => { tOff = tOff.includes(k) ? tOff.filter((x) => x !== k) : [...tOff, k]; tPersist(); renderTech(); });
    const text = R.techText(tStyle, tt);
    $("t-post").innerHTML = preview(text);
    meter("t-count", "t-bar", text);
    $("t-post-x").href = R.intent(text);
    const img = tUseImage(tt);
    let domain = ""; try { domain = new URL(tt.link).hostname; } catch {}
    $("t-linkcard").hidden = img; $("t-domain").textContent = domain;
    $("t-card").hidden = !img;
    $("t-copy-card").hidden = $("t-dl-card").hidden = !img;
    if (img) drawTech(tt);
  }
  $("t-copy").addEventListener("click", (e) => copy(R.techText(tStyle, tState()), e.currentTarget));
  $("t-copy-card").addEventListener("click", () => copyImage("t-card", $("t-note")));
  $("t-dl-card").addEventListener("click", () => download($("t-card"), `tech-${(tState().name || "rx").toLowerCase().replace(/\W+/g, "-")}.png`));
  const onTechPost = () => {
    const tt = tState();
    if (!tt.name || !tt.what) { $("t-note").textContent = "Not saved to the log: add the name and what it is."; $("t-note").className = "note warn"; }
    else {
      const text = R.techText(tStyle, tt);
      if (techLog.some((x) => x.text === text)) { $("t-note").textContent = "Already in the tech log ✓"; $("t-note").className = "note"; }
      else {
        const e = { id: Date.now(), mode: tMode, style: tStyle, stage: tStage, name: tt.name, handle: tt.handle, what: tt.what, why: tt.why, shipped: tt.shipped, next: tt.next, link: tt.link, off: tOff, text, date: today(), postUrl: "" };
        mutate(`Logged ${tt.name}`, () => techLog.unshift(e));
        $("t-note").textContent = "Saved to the tech log ✓"; $("t-note").className = "note";
      }
    }
    if (tUseImage(tt)) copyImage("t-card", $("t-note"));
  };
  $("t-post-x").addEventListener("click", onTechPost);
  $("t-post-x").addEventListener("auxclick", (e) => { if (e.button === 1) onTechPost(); });

  function renderTechLog() {
    const box = $("t-log");
    $("undo").disabled = $("t-undo").disabled = !undoStack.length;
    const sp = techLog.filter((x) => x.mode === "spotted").length;
    $("t-record").textContent = techLog.length ? `${sp} spotted · ${techLog.length - sp} building` : "";
    if (!techLog.length) { box.innerHTML = `<div class="empty">Nothing logged yet. Posts you send from here show up in this list.</div>`; return; }
    box.innerHTML = "";
    for (const e of techLog) {
      const row = document.createElement("div");
      row.className = "lrow tech"; row.dataset.id = e.id;
      row.innerHTML = `
        <div><span class="tk">${esc(e.name)}</span><span class="k">${esc(e.date)} · ${e.mode === "spotted" ? "spotted" : esc((e.stage || "building").toLowerCase())}</span></div>
        <div class="what">${esc(e.what)}</div>
        <div><input placeholder="Paste your post's X link" value="${esc(e.postUrl)}" spellcheck="false" /></div>
        <div class="acts"></div>`;
      row.querySelector("input").addEventListener("change", (ev) => { e.postUrl = ev.target.value.trim(); persistAll(); });
      const acts = row.querySelector(".acts");
      const mk = (label, cls, fn) => { const b = Object.assign(document.createElement("button"), { className: `btn small ${cls}`, textContent: label, type: "button" }); b.addEventListener("click", fn); acts.append(b); };
      mk("Edit / update", "", () => {
        tMode = e.mode; tStyle = R.TECH_STYLES[e.style] ? e.style : tStyle; tStage = e.stage || "BUILDING"; tOff = e.off || [];
        TF.forEach((k) => ($(`t-${k}`).value = e[k] || ""));
        setSeg("t-mode", tMode); setSeg("t-stage", tStage);
        tPersist(); renderTech(); scrollTo({ top: 0 });
      });
      mk("✕", "bad", () => mutate(`Deleted ${e.name} from the tech log`, () => { techLog = techLog.filter((y) => y !== e); }));
      box.append(row);
    }
  }

  // ---- ENGAGE: reply to the projects you call ---------------------------------------------------------------
  let watch = load("rx:watch", []); // extra accounts you added by hand
  let eSel = localStorage.getItem("rx:engage-sel") || "";
  const dayKey = () => `rx:replies:${new Date().toISOString().slice(0, 10)}`;
  function projects() {
    const out = new Map();
    for (const e of ledger) {
      const key = (e.xhandle || e.ticker).toLowerCase();
      if (!out.has(key)) out.set(key, { key, handle: e.xhandle || "", label: e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker, ticker: e.ticker, thesis: e.thesis, mc: e.mc, target: e.target, ledgerId: e.id });
    }
    for (const t of techLog) if (t.handle) { const h = t.handle.replace(/^@/, ""); if (!out.has(h.toLowerCase())) out.set(h.toLowerCase(), { key: h.toLowerCase(), handle: h, label: t.name, what: t.what, why: t.why }); }
    for (const h of watch) if (!out.has(h.toLowerCase())) out.set(h.toLowerCase(), { key: h.toLowerCase(), handle: h, label: "@" + h, manual: true });
    return [...out.values()];
  }
  function renderEngage() {
    const list = projects();
    if (!list.some((p) => p.key === eSel)) eSel = (list.find((p) => !p.manual) || {}).key || "";
    $("e-today").textContent = `${load(dayKey(), 0)} replies today`;
    const box = $("e-list"); box.innerHTML = "";
    if (!list.length) box.innerHTML = `<div class="empty">Call a coin or log some tech first, or add an account below.</div>`;
    for (const p of list) {
      const el = document.createElement("div");
      el.className = `eitem${p.key === eSel ? " sel" : ""}`; el.dataset.key = p.key;
      const h = p.handle;
      const q = (x) => `https://x.com/search?q=${encodeURIComponent(x)}&f=live`;
      el.innerHTML = `<div class="top2"><b>${esc(p.label)}</b><span>${h ? "@" + esc(h) : "no X handle yet"}</span>${p.manual ? '<button class="x" title="Remove">✕</button>' : ""}</div>
        <div class="links">${h ? `<a target="_blank" rel="noopener" href="https://x.com/${esc(h)}">Latest posts</a><a target="_blank" rel="noopener" href="https://x.com/${esc(h)}/with_replies">Their replies</a><a target="_blank" rel="noopener" href="${q("@" + h)}">Mentions</a>` : ""}${p.ticker ? `<a target="_blank" rel="noopener" href="${q(p.ticker)}">${esc(p.ticker)} live</a>` : ""}</div>`;
      if (!h && p.ledgerId) {
        const inp = Object.assign(document.createElement("input"), { placeholder: "Add their X: @handle", spellcheck: false });
        inp.style.marginTop = "8px";
        inp.addEventListener("change", () => { const x = R.xHandleFrom(inp.value); if (!x) return; ledger.forEach((e) => { if (e.ticker === p.ticker && !e.xhandle) e.xhandle = x; }); persistAll(); renderEngage(); });
        el.append(inp);
      }
      el.querySelector(".x")?.addEventListener("click", () => { watch = watch.filter((w) => w !== h); save("rx:watch", watch); renderEngage(); });
      el.addEventListener("click", (ev) => { if (ev.target.closest("a,button,input")) return; eSel = p.key; localStorage.setItem("rx:engage-sel", eSel); renderEngage(); });
      box.append(el);
    }
    // angle dropdown = which of your calls/tech the reply draws on
    const ctx = $("e-ctx"), cur = ctx.value || eSel;
    ctx.innerHTML = "";
    ctx.append(new Option("General: no specific call", ""));
    for (const p of list) if (!p.manual) ctx.append(new Option(`Use my ${p.ticker ? "call on " : "notes on "}${p.label}`, p.key));
    ctx.value = [...ctx.options].some((o) => o.value === (eSel || cur)) ? eSel || cur : "";
    renderDrafts();
  }
  function renderDrafts() {
    const p = projects().find((x) => x.key === $("e-ctx").value) || {};
    const box = $("e-drafts"); box.innerHTML = "";
    for (const d of R.replyDrafts(p)) {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: d });
      b.addEventListener("click", () => { $("e-text").value = d; renderReply(); $("e-text").focus(); });
      box.append(b);
    }
  }
  function renderReply() {
    const text = $("e-text").value.trim();
    const id = R.tweetId($("e-url").value);
    meter("e-count", "e-bar", text);
    if (id) $("e-reply").href = R.replyIntent(text, id); else $("e-reply").removeAttribute("href");
    $("e-reply").classList.toggle("disabled", !id || !text);
  }
  let twttrLoading;
  function embedPost() {
    const url = $("e-url").value.trim(), id = R.tweetId(url), box = $("e-embed");
    box.innerHTML = "";
    if (!url) return renderReply();
    if (!id) { box.innerHTML = `<p class="note warn">That isn't a link to a post. Open the post on X and copy its link (it has /status/ in it).</p>`; return renderReply(); }
    const h = R.xHandleFrom(url);
    const match = projects().find((p) => p.handle && p.handle.toLowerCase() === h.toLowerCase());
    if (match) { eSel = match.key; $("e-ctx").value = match.key; renderDrafts(); }
    box.innerHTML = `<p class="note">Loading the post… <a href="${esc(url)}" target="_blank" rel="noopener">open on X</a></p>`;
    twttrLoading ||= new Promise((res, rej) => { const sc = Object.assign(document.createElement("script"), { src: "https://platform.twitter.com/widgets.js", async: true, onload: res, onerror: rej }); document.head.append(sc); });
    twttrLoading.then(() => window.twttr?.widgets?.createTweet(id, box, { theme: "dark", dnt: true, conversation: "none" }))
      .then((el) => { if (el) box.querySelector(".note")?.remove(); else box.querySelector(".note").innerHTML = `X wouldn't show this post here. <a href="${esc(url)}" target="_blank" rel="noopener">Open it on X</a> to read it.`; })
      .catch(() => { const n = box.querySelector(".note"); if (n) n.innerHTML = `Couldn't load X's embed. <a href="${esc(url)}" target="_blank" rel="noopener">Open the post on X</a>.`; });
    renderReply();
  }
  $("e-url").addEventListener("input", embedPost);
  $("e-ctx").addEventListener("change", () => { eSel = $("e-ctx").value; localStorage.setItem("rx:engage-sel", eSel); renderEngage(); });
  $("e-text").addEventListener("input", renderReply);
  $("e-copy").addEventListener("click", (e) => copy($("e-text").value, e.currentTarget));
  $("e-reply").addEventListener("click", (e) => {
    if (!$("e-reply").getAttribute("href")) { e.preventDefault(); $("e-note").textContent = R.tweetId($("e-url").value) ? "Write the reply first." : "Paste the post's link first."; $("e-note").className = "note warn"; return; }
    save(dayKey(), load(dayKey(), 0) + 1); $("e-today").textContent = `${load(dayKey(), 0)} replies today`;
  });
  $("e-add-btn").addEventListener("click", () => {
    const h = R.xHandleFrom($("e-add").value);
    if (!h) { $("e-add").value = ""; $("e-add").placeholder = "That isn't an X handle or profile link"; return; }
    if (!watch.includes(h)) watch.push(h);
    save("rx:watch", watch); $("e-add").value = ""; renderEngage();
  });

  // ---- start -------------------------------------------------------------------------------------------------
  applyLinks();
  renderLedger();
  renderTechLog();
  showTab(tab);
  if (found) setFound("ok", `✓ <b>$${esc(found.symbol)}</b><span class="tag">${esc(chainName(found.chain))}</span> · MC ${R.fmt(found.mc)} when looked up. Hit Look up to refresh.`);
  if (location.hash === "#receipt" && ledger[0]) openReceipt(ledger[0], ledger[0].status === "expired" ? "expired" : "filled", false);
})();
