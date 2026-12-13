// Rx Desk core logic. Pure functions, no DOM: used by rx.js in the browser and by tests/ in Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RxCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEX = "https://api.dexscreener.com";

  // DexScreener chain ids offered in the dropdown ("auto" = detect from the address).
  const CHAINS = [
    ["auto", "Auto-detect"], ["solana", "Solana"], ["ethereum", "Ethereum"], ["base", "Base"], ["bsc", "BNB Chain"],
    ["robinhood", "Robinhood Chain"], ["arbitrum", "Arbitrum"], ["polygon", "Polygon"], ["avalanche", "Avalanche"],
    ["optimism", "Optimism"], ["sui", "Sui"], ["ton", "TON"], ["tron", "Tron"], ["hyperevm", "HyperEVM"],
    ["abstract", "Abstract"], ["sonic", "Sonic"], ["berachain", "Berachain"], ["blast", "Blast"], ["linea", "Linea"],
  ];
  // FOMO names a few chains differently from DexScreener (checked against FOMO's card renderer).
  const TO_FOMO = { bsc: "bnb" };
  const FROM_FOMO = Object.fromEntries(Object.entries(TO_FOMO).map(([a, b]) => [b, a]));
  // FOMO's real chart card is 1200x630. For a chain it doesn't know it serves a generic 1200x675 promo instead.
  const FOMO_CARD_H = 630;
  // FOMO share links carry a numeric chainId.
  const FOMO_CHAIN_IDS = { 1399811149: "solana", 1: "ethereum", 8453: "base", 56: "bsc", 42161: "arbitrum", 137: "polygon", 10: "optimism", 43114: "avalanche" };

  // X's weighted length (twitter-text v3): most Latin text = 1, emoji and other scripts = 2, any URL = 23.
  const LIGHT = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];
  function xlen(s) {
    s = String(s).replace(/https?:\/\/\S+/g, "x".repeat(23));
    let n = 0;
    for (const ch of s.replace(/️/g, "")) { const c = ch.codePointAt(0); n += LIGHT.some(([a, b]) => c >= a && c <= b) ? 1 : 2; }
    return n;
  }

  function parseMoney(v) {
    if (v == null) return NaN;
    const s = String(v).trim().toLowerCase().replace(/[$,\s]/g, "").replace(/mc$/, "");
    const m = s.match(/^(\d+(?:\.\d+)?|\.\d+)(k|m|mm|mil|b|bn)?$/);
    if (!m) return NaN;
    return parseFloat(m[1]) * ({ k: 1e3, m: 1e6, mm: 1e6, mil: 1e6, b: 1e9, bn: 1e9 }[m[2]] || 1);
  }
  function fmt(n) {
    if (!isFinite(n) || n <= 0) return "—";
    const f = (x, u) => `$${(+x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0)).toString()}${u}`;
    if (n >= 1e9) return f(n / 1e9, "B");
    if (n >= 1e6) return f(n / 1e6, "M");
    if (n >= 1e3) return f(n / 1e3, "K");
    return `$${Math.round(n)}`;
  }
  const mult = (a, b) => (isFinite(a) && isFinite(b) && a > 0 && b > 0 ? `${(b / a).toFixed(b / a < 10 ? 1 : 0)}x` : "");

  const isEvm = (s) => /^0x[0-9a-fA-F]{40}$/.test(s);
  const isBase58 = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(s);
  const isAddress = (s) => isEvm(s) || isBase58(s);

  // Accepts a raw CA or a FOMO / DexScreener / pump.fun / Solscan / Basescan link.
  // Returns { ca, pair, chain, share } (any may be undefined); share = the link to put in the post.
  function parseInput(raw) {
    const s = String(raw || "").trim();
    if (!s) return {};
    if (isAddress(s)) return { ca: s, chain: guessChain(s) };
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return {}; }
    const host = u.hostname.replace(/^www\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (host.endsWith("fomo.family")) {
      const fromQuery = u.searchParams.get("address");
      const fid = u.searchParams.get("chainId");
      if (fromQuery) return { ca: fromQuery, chain: FOMO_CHAIN_IDS[fid] || guessChain(fromQuery), share: s };
      const i = parts.indexOf("tokens");
      if (i >= 0 && parts[i + 2]) return { ca: parts[i + 2], chain: FROM_FOMO[parts[i + 1]] || parts[i + 1], share: s };
      const addr = parts.find(isAddress);
      return addr ? { ca: addr, chain: guessChain(addr), share: s } : { share: s };
    }
    if (host.endsWith("dexscreener.com") && parts.length >= 2) {
      const [chain, id] = parts;
      // DexScreener URLs usually hold a pair address; a token address also works via the token lookup.
      return { pair: id, chain, share: s };
    }
    if (host.endsWith("pump.fun")) {
      const addr = parts.find(isBase58);
      return addr ? { ca: addr, chain: "solana", share: s } : {};
    }
    const addr = parts.find(isAddress);
    if (addr) {
      const chain = /solscan|solana/.test(host) ? "solana" : /basescan/.test(host) ? "base" : /etherscan/.test(host) ? "ethereum" : /bscscan/.test(host) ? "bsc" : guessChain(addr);
      return { ca: addr, chain, share: s };
    }
    return { share: s };
  }
  function guessChain(addr) {
    if (isBase58(addr)) return "solana";
    return "auto"; // an 0x address could be on any EVM chain: let the lookup decide
  }

  // Referral handling: detect, and add the user's FOMO code when a FOMO link has none.
  const REF_KEYS = ["r", "ref", "referral", "invite"];
  function isRef(url) {
    try { const p = new URL(url).searchParams; return REF_KEYS.some((k) => p.get(k)); } catch { return false; }
  }
  function withRef(url, code) {
    if (!url || !code) return url;
    try {
      const u = new URL(url);
      if (!u.hostname.endsWith("fomo.family") || REF_KEYS.some((k) => u.searchParams.get(k))) return url;
      u.searchParams.set("r", code);
      return u.toString();
    } catch { return url; }
  }
  // FOMO token page from a CA, in the same format as FOMO's own links: /tokens/<chain>/<CA>?r=<code>
  function fomoLink(chain, ca, code) {
    if (!ca || !chain || chain === "auto") return "";
    return withRef(`https://fomo.family/tokens/${TO_FOMO[chain] || chain}/${ca}`, code);
  }
  const fomoCardUrl = (chain, ca) => `https://image-renderer.fomo.cloud/og/token/${TO_FOMO[chain] || chain}/${ca}/card.png`;
  const dexLink = (chain, ca) => (ca && chain && chain !== "auto" ? `https://dexscreener.com/${chain}/${ca}` : "");
  // Which link goes in the post: "fomo" (auto, with your ref code), "dex", "custom" (pasted) or "none" (attach the Rx image).
  function postLink(mode, s, code) {
    if (mode === "fomo") return fomoLink(s.chain, s.ca, code);
    if (mode === "dex") return dexLink(s.chain, s.ca);
    if (mode === "custom") return withRef(String(s.custom || "").trim(), code);
    return "";
  }

  const sameAddr = (a, b) => (isEvm(a) ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
  const bestPair = (pairs) => pairs.slice().sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0];
  function summarize(p, pairCount) {
    return {
      chain: p.chainId, ca: p.baseToken.address, symbol: p.baseToken.symbol, name: p.baseToken.name,
      mc: p.marketCap || p.fdv || 0, vol24: p.volume?.h24 || 0, liq: p.liquidity?.usd || 0,
      og: p.info?.openGraph || "", dexId: p.dexId, quote: { symbol: p.quoteToken?.symbol, name: p.quoteToken?.name }, url: p.url, pairCount,
    };
  }
  async function getJSON(fetchImpl, url) {
    const r = await fetchImpl(url);
    if (!r.ok) throw new Error(`DexScreener HTTP ${r.status}`);
    return r.json();
  }

  // Finds the coin on DexScreener. With chain "auto", searches every chain and keeps only pairs whose
  // base token IS this address, so a copycat with the same ticker can never be picked.
  async function lookup(fetchImpl, { ca, pair, chain }) {
    if (pair && chain && chain !== "auto") {
      const j = await getJSON(fetchImpl, `${DEX}/latest/dex/pairs/${encodeURIComponent(chain)}/${encodeURIComponent(pair)}`);
      const pairs = j.pairs || (j.pair ? [j.pair] : []);
      if (pairs.length) return summarize(pairs[0], pairs.length);
      ca = pair; // a DexScreener link can also point at a token address
    }
    if (!ca) throw new Error("Paste a contract address or a FOMO / DexScreener / pump.fun link");
    if (chain && chain !== "auto") {
      const arr = await getJSON(fetchImpl, `${DEX}/tokens/v1/${encodeURIComponent(chain)}/${encodeURIComponent(ca)}`);
      const mine = (Array.isArray(arr) ? arr : []).filter((p) => sameAddr(p.baseToken.address, ca));
      if (mine.length) return summarize(bestPair(mine), mine.length);
    }
    const j = await getJSON(fetchImpl, `${DEX}/latest/dex/search?q=${encodeURIComponent(ca)}`);
    const mine = (j.pairs || []).filter((p) => sameAddr(p.baseToken.address, ca));
    if (!mine.length) throw new Error("Not found on DexScreener yet (brand-new coins can take a few minutes)");
    return summarize(bestPair(mine), mine.length);
  }

  // ---- post text ------------------------------------------------------------------------------
  function view(s) {
    const tk = s.ticker ? (s.ticker.startsWith("$") ? s.ticker : `$${s.ticker}`).toUpperCase() : "$TICKER";
    return {
      ...s, tk, display: s.name ? `${s.name} (${tk.slice(1)})` : tk,
      mcN: parseMoney(s.mc), tgN: parseMoney(s.target), stN: parseMoney(s.stop),
      hold: s.holding === "N" ? "Not holding" : "Holding",
    };
  }
  const STYLES = {
    clean: { name: "Clean", hint: "℞ + arrow",
      text: (v) => `℞ ${v.display}\n\n${v.thesis || "Your one-line thesis"}${v.thesis2 ? `\n${v.thesis2}` : ""}\n\n${fmt(v.mcN)} → ${fmt(v.tgN)}\nOut below ${fmt(v.stN)}\n\n${v.hold} · NFA` },
    beat: { name: "The beat", hint: "hook + multiple",
      text: (v) => `The doc found a beat 🫀\n\n${v.display} · ${fmt(v.mcN)}\n${v.thesis || "Your one-line thesis"}\n\nTarget ${fmt(v.tgN)}${mult(v.mcN, v.tgN) ? ` (${mult(v.mcN, v.tgN)})` : ""}\nStop ${fmt(v.stN)}\n\n${v.hold} · NFA` },
    note: { name: "Doctor's note", hint: "patient / dx / rx",
      text: (v) => `Doctor's note 🩺\n\nPatient: ${v.display}\nDx: ${v.thesis || "your thesis"}\nRx: ${fmt(v.mcN)} → ${fmt(v.tgN)}\nOut below ${fmt(v.stN)}\n\n${v.hold} · NFA` },
    one: { name: "One-liner", hint: "shortest",
      text: (v) => `🩺 ${v.display} at ${fmt(v.mcN)}.\n\n${v.thesis || "Your thesis"}. ${v.holding === "N" ? "Watching" : "Holding"} for ${fmt(v.tgN)}, out below ${fmt(v.stN)}.\n\nNFA` },
  };
  function postText(style, s) {
    const v = view(s);
    const share = s.link ? `\n\n${s.link}${isRef(s.link) ? " (ref)" : ""}` : "";
    return (STYLES[style] || STYLES.clean).text(v) + share;
  }
  function replyText(s) {
    return [s.ca ? `CA: ${s.ca}` : "", s.ref ? `${s.ref}${isRef(s.ref) ? " (ref)" : ""}` : ""].filter(Boolean).join("\n\n");
  }
  function receiptText(kind, e, nowN) {
    const disp = e.name ? `${e.name} (${e.ticker.replace(/^\$/, "")})` : e.ticker;
    return kind === "filled"
      ? `Prescription filled ✅\n\n${disp}\n${fmt(e.mc)} → ${fmt(nowN)}${mult(e.mc, nowN) ? ` (${mult(e.mc, nowN)})` : ""}\n\nCalled ${e.date} 🩺`
      : `Prescription expired ❌\n\n${disp} lost ${fmt(e.stop)}. I'm out.\nCalled at ${fmt(e.mc)} on ${e.date}.\n\nNot every patient makes it 🩺`;
  }
  // Reads a call you already posted (any Rx Desk style, or your own wording) back into fields.
  // Money needs a k/M/B suffix so dates and random numbers aren't mistaken for prices.
  const MONEY = "\\$?\\s?(\\d+(?:\\.\\d+)?\\s?(?:k|mm|mil|m|bn|b)\\b)";
  function parseCall(text) {
    const full = String(text || "").replace(/\u00a0/g, " ");
    const t = full.replace(/https?:\/\/\S+(\s*\(ref\))?/g, " ");
    const out = {};
    const money = (re) => { const m = t.match(re); return m ? parseMoney(m[1].replace(/\s/g, "")) : NaN; };
    // ranges like "3-4 Mil": keep the low end as the target, the high end is a bonus
    const rng = t.match(new RegExp("(\\d+(?:\\.\\d+)?)\\s?[-–]\\s?(\\d+(?:\\.\\d+)?)\\s?(k|mm|mil|m|bn|b)\\b", "i"));
    const named = t.match(/([A-Z][\w.' ]{1,30}?) \(\$?([A-Za-z0-9]{2,15})\)/);
    const tag = t.match(/\$([A-Za-z][A-Za-z0-9]{1,14})\b/);
    if (named) { out.name = named[1].trim().replace(/^℞\s*/, ""); out.ticker = "$" + named[2].toUpperCase(); }
    else if (tag) out.ticker = "$" + tag[1].toUpperCase();
    const arrow = t.match(new RegExp(MONEY + "\\s*(?:→|->|➡️?|to)\\s*" + MONEY, "i"));
    if (arrow) { out.mc = parseMoney(arrow[1].replace(/\s/g, "")); out.target = parseMoney(arrow[2].replace(/\s/g, "")); }
    if (!isFinite(out.mc)) out.mc = money(new RegExp("(?:called at|entry|in at|at|·|mc)\\s*:?\\s*" + MONEY, "i"));
    if (!isFinite(out.target)) {
      out.target = rng && new RegExp("(?:target|til|till|until|hold to|holding for|watching for|tp)[^\\n]{0,20}" + rng[0].replace(/[.*+?^${}()|[\]\\]/g, "\\  const intent = (text, quoteUrl)"), "i").test(t)
        ? parseMoney(rng[1] + rng[3]) : money(new RegExp("(?:target|til|till|until|hold to|holding for|watching for|tp)\\s*:?\\s*" + MONEY, "i"));
    }
    out.stop = money(new RegExp("(?:out below|stop|exit below|exit|cut at|sl)\\s*:?\\s*" + MONEY, "i"));
    out.holding = /not holding|watching|no bag/i.test(t) ? "N" : "Y";
    const link = (full.match(/https?:\/\/\S+/) || [])[0];
    const caTxt = (full.replace(/https?:\/\/\S+/g, " ").match(/\b(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,48})\b/) || [])[0];
    const p = parseInput(link || "");
    out.ca = p.ca || caTxt || ""; out.chain = p.chain || (caTxt ? guessChain(caTxt) : "auto");
    return out;
  }
  const intent = (text, quoteUrl) => `https://x.com/intent/post?text=${encodeURIComponent(text)}${quoteUrl ? `&url=${encodeURIComponent(quoteUrl)}` : ""}`;

  return { CHAINS, FOMO_CHAIN_IDS, xlen, parseMoney, fmt, mult, isEvm, isBase58, isAddress, parseInput, guessChain,
    parseCall, isRef, withRef, fomoLink, fomoCardUrl, FOMO_CARD_H, dexLink, postLink, lookup, view, STYLES, postText, replyText, receiptText, intent };
});
