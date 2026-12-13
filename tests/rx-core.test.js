// Offline unit tests for the Rx Desk core: every input type and chain, no network.
// Run: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../rx-core.js");

const CA = {
  pump: "3yEaiiDXzAsvSkEpoksMH6UPMhoMym1bwDTfqyd4pump", // Solana, pump.fun
  bonk: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", // Solana, not pump.fun
  clawde: "0x9FaE5C14252275BEA63CB5bCaAc9793cd87C1E18", // Robinhood Chain
  degen: "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed", // Base
  pepe: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", // Ethereum
  cake: "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82", // BNB Chain
};

// ---- fake DexScreener ----------------------------------------------------------------
const pair = (chainId, addr, symbol, liq, mc, quote = "USDC") => ({
  chainId, dexId: "uniswap", url: `https://dexscreener.com/${chainId}/pair-${symbol}-${quote}`,
  baseToken: { address: addr, symbol, name: symbol }, quoteToken: { symbol: quote, name: quote },
  marketCap: mc, liquidity: { usd: liq }, volume: { h24: 1000 },
});
function fakeFetch(routes) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    for (const [re, body] of routes) {
      if (re.test(url)) {
        if (typeof body === "number") return { ok: false, status: body, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => body };
      }
    }
    return { ok: true, status: 200, json: async () => (url.includes("/search") ? { pairs: [] } : []) };
  };
  f.calls = calls;
  return f;
}

// ---- parsing inputs -------------------------------------------------------------------
test("raw contract addresses: Solana is detected, EVM is left to auto-detect", () => {
  assert.deepEqual(R.parseInput(CA.pump), { ca: CA.pump, chain: "solana" });
  assert.deepEqual(R.parseInput(CA.bonk), { ca: CA.bonk, chain: "solana" });
  for (const k of ["clawde", "degen", "pepe", "cake"]) assert.deepEqual(R.parseInput(CA[k]), { ca: CA[k], chain: "auto" });
  assert.deepEqual(R.parseInput(`  ${CA.pump}\n`), { ca: CA.pump, chain: "solana" }, "whitespace is trimmed");
});

test("FOMO links: /tokens/<chain>/<CA> and coin?address= formats", () => {
  const a = R.parseInput(`https://fomo.family/tokens/solana/${CA.pump}?r=notoriousGIL`);
  assert.equal(a.ca, CA.pump); assert.equal(a.chain, "solana"); assert.match(a.share, /r=notoriousGIL/);
  const b = R.parseInput(`https://fomo.family/tokens/robinhood/${CA.clawde}`);
  assert.equal(b.ca, CA.clawde); assert.equal(b.chain, "robinhood");
  const c = R.parseInput(`https://fomo.family/tokens/bnb/${CA.cake}`);
  assert.equal(c.chain, "bsc", "FOMO's 'bnb' maps back to DexScreener's 'bsc'");
  const d = R.parseInput(`https://fomo.family/coin?address=${CA.pump}&chainId=1399811149&r=x`);
  assert.equal(d.ca, CA.pump); assert.equal(d.chain, "solana");
  const e = R.parseInput(`fomo.family/tokens/base/${CA.degen}`);
  assert.equal(e.ca, CA.degen); assert.equal(e.chain, "base", "works without https://");
});

test("DexScreener, pump.fun and explorer links", () => {
  const pairId = "0x2843b33f042108d22423760e183522b9832a06ac0ffa6a27e60626e4c00a4bc8";
  assert.deepEqual(R.parseInput(`https://dexscreener.com/robinhood/${pairId}`),
    { pair: pairId, chain: "robinhood", share: `https://dexscreener.com/robinhood/${pairId}` });
  assert.equal(R.parseInput(`https://pump.fun/coin/${CA.pump}`).ca, CA.pump);
  assert.equal(R.parseInput(`https://pump.fun/coin/${CA.pump}`).chain, "solana");
  assert.equal(R.parseInput(`https://solscan.io/token/${CA.bonk}`).chain, "solana");
  assert.equal(R.parseInput(`https://basescan.org/token/${CA.degen}`).chain, "base");
  assert.equal(R.parseInput(`https://etherscan.io/token/${CA.pepe}`).chain, "ethereum");
  assert.equal(R.parseInput(`https://bscscan.com/token/${CA.cake}`).chain, "bsc");
});

test("garbage input gives nothing to look up", () => {
  assert.deepEqual(R.parseInput(""), {});
  assert.equal(R.parseInput("hello world").ca, undefined);
  assert.equal(R.parseInput("$CLAWDE").ca, undefined);
  assert.equal(R.parseInput("0x123").ca, undefined, "too short for an EVM address");
});

// ---- links --------------------------------------------------------------------------------
test("FOMO link is built with your ref code, and BNB uses FOMO's chain name", () => {
  assert.equal(R.fomoLink("solana", CA.pump, "notoriousGIL"), `https://fomo.family/tokens/solana/${CA.pump}?r=notoriousGIL`);
  assert.equal(R.fomoLink("robinhood", CA.clawde, "notoriousGIL"), `https://fomo.family/tokens/robinhood/${CA.clawde}?r=notoriousGIL`);
  assert.equal(R.fomoLink("bsc", CA.cake, ""), `https://fomo.family/tokens/bnb/${CA.cake}`);
  assert.equal(R.fomoCardUrl("bsc", CA.cake), `https://image-renderer.fomo.cloud/og/token/bnb/${CA.cake}/card.png`);
  assert.equal(R.fomoLink("auto", CA.pepe, "x"), "", "no link until the chain is known");
});

test("ref code is added to pasted FOMO links only, never doubled, never added to other sites", () => {
  assert.equal(R.withRef(`https://fomo.family/tokens/base/${CA.degen}`, "me"), `https://fomo.family/tokens/base/${CA.degen}?r=me`);
  assert.equal(R.withRef(`https://fomo.family/tokens/base/${CA.degen}?r=someone`, "me"), `https://fomo.family/tokens/base/${CA.degen}?r=someone`);
  assert.equal(R.withRef(`https://dexscreener.com/base/${CA.degen}`, "me"), `https://dexscreener.com/base/${CA.degen}`);
  assert.equal(R.isRef("https://fomo.family/x?r=me"), true);
  assert.equal(R.isRef("https://dexscreener.com/base/x"), false);
  assert.equal(R.isRef("not a url"), false);
});

test("postLink modes", () => {
  const s = { chain: "solana", ca: CA.pump, custom: "https://fomo.family/coin?address=abc" };
  assert.match(R.postLink("fomo", s, "me"), /^https:\/\/fomo\.family\/tokens\/solana\/.+\?r=me$/);
  assert.equal(R.postLink("dex", s, "me"), `https://dexscreener.com/solana/${CA.pump}`);
  assert.equal(R.postLink("custom", s, "me"), "https://fomo.family/coin?address=abc&r=me");
  assert.equal(R.postLink("none", s, "me"), "");
});

// ---- numbers -------------------------------------------------------------------------------
test("money parsing and formatting", () => {
  for (const [i, o] of [["2.9M", 2.9e6], ["$2.9m", 2.9e6], ["850k", 850e3], ["1.2B", 1.2e9], ["3,400,000", 3.4e6], ["4mm", 4e6], [".5M", 5e5], ["2.2M mc", 2.2e6], ["1.2.3M", NaN]])
    Number.isNaN(o) ? assert.ok(Number.isNaN(R.parseMoney(i)), i) : assert.equal(R.parseMoney(i), o, i);
  assert.ok(Number.isNaN(R.parseMoney("abc")));
  assert.equal(R.fmt(3295023), "$3.3M"); assert.equal(R.fmt(1440000), "$1.44M"); assert.equal(R.fmt(850000), "$850K");
  assert.equal(R.fmt(12500), "$12.5K"); assert.equal(R.fmt(1.2e9), "$1.2B"); assert.equal(R.fmt(NaN), "—"); assert.equal(R.fmt(0), "—");
  assert.equal(R.mult(1.44e6, 4e6), "2.8x"); assert.equal(R.mult(1e6, 25e6), "25x"); assert.equal(R.mult(0, 4e6), "");
});

test("X weighted length: URLs = 23, emoji = 2", () => {
  assert.equal(R.xlen("abc"), 3);
  assert.equal(R.xlen("🫀"), 2);
  assert.equal(R.xlen(`https://fomo.family/tokens/solana/${CA.pump}?r=notoriousGIL`), 23);
  assert.equal(R.xlen("℞"), 2, "X weights ℞ (U+211E) as 2");
});

// ---- post text, every style, every chain ------------------------------------------------------
const base = { ticker: "CLAWDE", mc: "2.89M", target: "4M", stop: "2.2M", thesis: "AI meme paired w/ tokenized ANT on RH Chain", thesis2: "ZCAT team. Content is elite.", holding: "Y" };
for (const style of Object.keys(R.STYLES)) {
  for (const [chain, ca] of [["solana", CA.pump], ["robinhood", CA.clawde], ["base", CA.degen], ["ethereum", CA.pepe], ["bsc", CA.cake]]) {
    test(`style "${style}" on ${chain} fits in 280 with the FOMO link`, () => {
      const link = R.fomoLink(chain, ca, "notoriousGIL");
      const t = R.postText(style, { ...base, link });
      assert.ok(R.xlen(t) <= 280, `${R.xlen(t)} chars`);
      assert.match(t, /\$CLAWDE|CLAWDE/);
      assert.ok(t.includes(link), "link is in the post");
      assert.ok(t.trimEnd().endsWith("(ref)"), "ref link is labeled");
      assert.match(t, /NFA/);
      assert.doesNotMatch(t, /undefined|NaN|null/);
    });
  }
}
test("ticker gets a $ and the name option fixes clashing cashtags", () => {
  assert.match(R.postText("clean", { ...base, ticker: "beat" }), /^℞ \$BEAT/);
  assert.match(R.postText("clean", { ...base, ticker: "$BEAT", name: "Heartbeat" }), /^℞ Heartbeat \(BEAT\)/);
  assert.match(R.postText("clean", { ...base, holding: "N" }), /Not holding · NFA/);
  assert.doesNotMatch(R.postText("clean", { ...base, link: "" }), /\(ref\)/);
});
test("reply and receipts", () => {
  assert.equal(R.replyText({ ca: CA.pump }), `CA: ${CA.pump}`);
  assert.equal(R.replyText({ ca: CA.pump, ref: "https://fomo.family/x?r=me" }), `CA: ${CA.pump}\n\nhttps://fomo.family/x?r=me (ref)`);
  const e = { ticker: "$CLAWDE", name: "", mc: 2.89e6, stop: 2.2e6, date: "Dec 12" };
  assert.equal(R.receiptText("filled", e, 4.3e6), "Prescription filled ✅\n\n$CLAWDE\n$2.89M → $4.3M (1.5x)\n\nCalled Dec 12 🩺");
  assert.match(R.receiptText("expired", e), /^Prescription expired ❌\n\n\$CLAWDE lost \$2.2M/);
  assert.ok(R.intent("a b", "https://x.com/me/status/1").endsWith("&url=https%3A%2F%2Fx.com%2Fme%2Fstatus%2F1"));
});

// ---- DexScreener lookup ---------------------------------------------------------------------------
test("lookup on a known chain picks the deepest pool", async () => {
  const f = fakeFetch([[/tokens\/v1\/robinhood\//, [pair("robinhood", CA.clawde, "CLAWDE", 45000, 3.2e6, "USDG"), pair("robinhood", CA.clawde, "CLAWDE", 544000, 3.3e6, "ANT")]]]);
  const r = await R.lookup(f, { ca: CA.clawde, chain: "robinhood" });
  assert.equal(r.symbol, "CLAWDE"); assert.equal(r.quote.symbol, "ANT"); assert.equal(r.mc, 3.3e6); assert.equal(r.pairCount, 2);
});
test("auto-detect finds the chain by searching, and ignores copycats with the same ticker", async () => {
  const f = fakeFetch([[/\/search\?q=/, { pairs: [
    pair("robinhood", "0x335f91a35c5c344795E6aC04406D45Daa78493E2", "CLAWDE", 240000, 321000), // copycat, more liquidity
    pair("robinhood", CA.clawde.toLowerCase(), "CLAWDE", 544000, 3.3e6, "ANT"),             // real one (case differs)
    pair("ethereum", "0xdead00000000000000000000000000000000beef", "CLAWDE", 900000, 9e6),
  ] }]]);
  const r = await R.lookup(f, { ca: CA.clawde, chain: "auto" });
  assert.equal(r.chain, "robinhood"); assert.equal(r.mc, 3.3e6);
  assert.ok(f.calls.every((u) => !u.includes("/tokens/v1/auto/")), "never asks DexScreener for chain 'auto'");
});
test("wrong chain picked in the dropdown: falls back to search and reports the right chain", async () => {
  const f = fakeFetch([[/tokens\/v1\/base\//, []], [/\/search\?q=/, { pairs: [pair("solana", CA.pump, "BEAT", 300000, 1.44e6, "SOL")] }]]);
  const r = await R.lookup(f, { ca: CA.pump, chain: "base" });
  assert.equal(r.chain, "solana");
});
test("Solana addresses are case-sensitive", async () => {
  const f = fakeFetch([[/\/search\?q=/, { pairs: [pair("solana", CA.pump.toLowerCase(), "FAKE", 1e6, 1e6)] }]]);
  await assert.rejects(R.lookup(f, { ca: CA.pump, chain: "auto" }), /Not found/);
});
test("DexScreener pair links resolve through the pairs endpoint", async () => {
  const f = fakeFetch([[/latest\/dex\/pairs\/robinhood\//, { pairs: [pair("robinhood", CA.clawde, "CLAWDE", 544000, 3.3e6, "ANT")] }]]);
  const r = await R.lookup(f, { pair: "0x2843", chain: "robinhood" });
  assert.equal(r.ca, CA.clawde);
});
test("DexScreener token links (not pair) still resolve", async () => {
  const f = fakeFetch([[/latest\/dex\/pairs\//, { pairs: null }], [/tokens\/v1\/base\//, [pair("base", CA.degen, "DEGEN", 1e6, 5e7)]]]);
  const r = await R.lookup(f, { pair: CA.degen, chain: "base" });
  assert.equal(r.symbol, "DEGEN");
});
test("not found and HTTP errors surface real messages", async () => {
  await assert.rejects(R.lookup(fakeFetch([]), { ca: CA.pepe, chain: "auto" }), /Not found on DexScreener/);
  await assert.rejects(R.lookup(fakeFetch([[/./, 429]]), { ca: CA.pepe, chain: "ethereum" }), /HTTP 429/);
  await assert.rejects(R.lookup(fakeFetch([]), {}), /Paste a contract address/);
});
test("market cap falls back to FDV when DexScreener has no MC", async () => {
  const p = pair("base", CA.degen, "DEGEN", 1e6, undefined); p.fdv = 7.7e6;
  const r = await R.lookup(fakeFetch([[/tokens\/v1\/base\//, [p]]]), { ca: CA.degen, chain: "base" });
  assert.equal(r.mc, 7.7e6);
});

// ---- reading back a call you already posted -------------------------------------------------
test("parseCall reads every Rx Desk style back, plus free-form wording", () => {
  const link = `https://fomo.family/tokens/robinhood/${CA.clawde}?r=notoriousGIL`;
  for (const style of Object.keys(R.STYLES)) {
    const t = R.postText(style, { ...base, name: style === "beat" ? "Clawde" : "", link });
    const p = R.parseCall(t);
    assert.equal(p.ticker, "$CLAWDE", `${style}: ticker`);
    assert.equal(p.mc, 2.89e6, `${style}: called at`);
    assert.equal(p.target, 4e6, `${style}: target`);
    assert.equal(p.stop, 2.2e6, `${style}: stop`);
    assert.equal(p.ca, CA.clawde, `${style}: CA from the link`);
    assert.equal(p.chain, "robinhood");
  }
  const loose = R.parseCall("Prescription: $CLAWDE at 2.89 mil. Buy & hold til 3-4 Mil. NFA");
  assert.equal(loose.ticker, "$CLAWDE"); assert.equal(loose.mc, 2.89e6); assert.equal(loose.target, 3e6);
  assert.ok(Number.isNaN(loose.stop), "no stop given");
  const named = R.parseCall("Heartbeat (BEAT) · $1.44M\nTarget $4M\nStop $1M\nNot holding · NFA");
  assert.equal(named.name, "Heartbeat"); assert.equal(named.ticker, "$BEAT"); assert.equal(named.holding, "N");
  assert.equal(R.parseCall(`$PEPE 3B → 6B\nCA: ${CA.pepe}`).ca, CA.pepe);
  assert.ok(Number.isNaN(R.parseCall("gm, called it on 12/12 at 9").mc), "dates/plain numbers are not prices");
});

// ---- section toggles ----------------------------------------------------------------------------
test("any section can be switched off, and blank lines collapse cleanly", () => {
  const link = R.fomoLink("robinhood", CA.clawde, "notoriousGIL");
  for (const style of Object.keys(R.STYLES)) {
    const s = { ...base, link };
    const keys = R.postSections(style, s);
    assert.ok(keys.includes("link") && keys.includes("exit") && keys.includes("numbers"), `${style}: ${keys}`);
    for (const k of keys) {
      const t = R.postText(style, { ...s, off: [k] });
      assert.doesNotMatch(t, /\n\n\n/, `${style} without ${k}: triple newline`);
      assert.equal(t, t.trim(), `${style} without ${k}: stray whitespace`);
    }
    const noExit = R.postText(style, { ...s, off: ["exit"] });
    assert.doesNotMatch(noExit, /Out below|Stop \$/, `${style}: exit still there`);
    assert.doesNotMatch(R.postText(style, { ...s, off: ["link"] }), /fomo\.family/, `${style}: link still there`);
    assert.doesNotMatch(R.postText(style, { ...s, off: ["hold"] }), /NFA/, `${style}: NFA still there`);
    const bare = R.postText(style, { ...s, off: keys });
    assert.match(bare, /CLAWDE/, `${style}: the coin line always stays`);
  }
  assert.equal(R.postText("clean", { ...base, off: ["thesis", "thesis2", "exit", "hold"] }), "℞ $CLAWDE\n\n$2.89M → $4M");
  assert.equal(R.postText("one", { ...base, off: ["numbers"] }), "🩺 $CLAWDE.\n\nAI meme paired w/ tokenized ANT on RH Chain.\nZCAT team. Content is elite.\nOut below $2.2M.\n\nNFA");
});

// ---- tech posts ----------------------------------------------------------------------------------
test("tech posts: spotted and building styles, toggles, length", () => {
  const t = { name: "Heartbeat", what: "Turns creator fees into a trade every second", why: "Volume that never sleeps", handle: "hrtbt", shipped: "Live on Solana", next: "Multi-coin hearts", link: "https://hrtbt.fun" };
  for (const style of Object.keys(R.TECH_STYLES)) {
    const text = R.techText(style, t);
    assert.ok(R.xlen(text) <= 280, `${style}: ${R.xlen(text)}`);
    assert.match(text, /Heartbeat/); assert.match(text, /hrtbt\.fun/);
    assert.doesNotMatch(text, /undefined|null/);
    for (const k of R.techSections(style, t)) assert.doesNotMatch(R.techText(style, { ...t, off: [k] }), /\n\n\n/);
  }
  assert.match(R.techText("spotted", t), /^🔬 Spotted: Heartbeat\n\nTurns creator fees/);
  assert.match(R.techText("spotted", t), /Built by @hrtbt/);
  assert.doesNotMatch(R.techText("spotted", { ...t, off: ["builder"] }), /Built by/);
  assert.match(R.techText("lab", t), /✅ Live on Solana\n🔜 Multi-coin hearts/);
  assert.equal(R.TECH_STYLES.lab.mode, "building"); assert.equal(R.TECH_STYLES.rx.mode, "spotted");
  assert.match(R.techText("spotted", { name: "X" }), /What it is/, "placeholder when empty");
});

// ---- X handles, replies ---------------------------------------------------------------------------
test("X handle from profile links, post links, @handles; junk rejected", () => {
  assert.equal(R.xHandleFrom("https://x.com/clawdecat"), "clawdecat");
  assert.equal(R.xHandleFrom("https://x.com/use_heartbeat/status/2131618583729902004"), "use_heartbeat");
  assert.equal(R.xHandleFrom("https://twitter.com/Bonk_inu?lang=en"), "Bonk_inu");
  assert.equal(R.xHandleFrom("@hrtbt"), "hrtbt");
  assert.equal(R.xHandleFrom("x.com/degentokenbase"), "degentokenbase");
  assert.equal(R.xHandleFrom("https://x.com/i/communities/123"), "");
  assert.equal(R.xHandleFrom("https://x.com/search?q=x"), "");
  assert.equal(R.xHandleFrom("https://t.me/somegroup"), "");
  assert.equal(R.xHandleFrom("not a handle!"), "");
});
test("post ids and reply links", () => {
  assert.equal(R.tweetId("https://x.com/clawdecat/status/1867000000000000001?s=20"), "1867000000000000001");
  assert.equal(R.tweetId("https://twitter.com/a/status/123456789"), "123456789");
  assert.equal(R.tweetId("https://x.com/i/web/status/99999999"), "99999999");
  assert.equal(R.tweetId("https://x.com/clawdecat"), "");
  assert.equal(R.replyIntent("hi there", "123"), "https://x.com/intent/tweet?in_reply_to=123&text=hi%20there");
});
test("the project tag is a toggleable section", () => {
  const t = R.postText("clean", { ...base, xhandle: "clawdecat" });
  assert.match(t, /cc @clawdecat\nHolding · NFA$/);
  assert.doesNotMatch(R.postText("clean", { ...base, xhandle: "clawdecat", off: ["tag"] }), /@clawdecat/);
  assert.doesNotMatch(R.postText("clean", base), /cc /, "no tag without a handle");
  for (const st of Object.keys(R.STYLES)) assert.ok(R.postSections(st, { ...base, xhandle: "x" }).includes("tag"), st);
});
test("reply drafts use your thesis and numbers, never links, all fit", () => {
  const d = R.replyDrafts({ ticker: "clawde", thesis: "AI meme paired w/ tokenized ANT on RH Chain.", mc: 2.89e6, target: 6e6 });
  assert.ok(d.length >= 4);
  assert.ok(d.some((x) => x.includes("$CLAWDE")));
  assert.ok(d.some((x) => x.includes("$2.89M")));
  for (const x of d) { assert.doesNotMatch(x, /https?:|undefined|NaN/); assert.ok(R.xlen(x) <= 280); }
  assert.ok(R.replyDrafts({ what: "Fee-funded volume", why: "never sleeps" }).some((x) => x.startsWith("Fee-funded volume is exactly")));
});
