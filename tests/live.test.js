// Live tests: real DexScreener lookups and real FOMO chart cards for one coin per chain.
// Needs internet. Skip with RX_OFFLINE=1.   Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../rx-core.js");

const LIVE = !process.env.RX_OFFLINE;
const COINS = [
  { label: "Solana pump.fun coin (BEAT)", input: "3yEaiiDXzAsvSkEpoksMH6UPMhoMym1bwDTfqyd4pump", chain: "solana", symbol: "BEAT" },
  { label: "Solana coin (BONK)", input: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", chain: "solana", symbol: "Bonk" },
  { label: "Robinhood Chain (CLAWDE)", input: "0x9FaE5C14252275BEA63CB5bCaAc9793cd87C1E18", chain: "robinhood", symbol: "CLAWDE" },
  { label: "Base (DEGEN)", input: "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed", chain: "base", symbol: "DEGEN" },
  { label: "Ethereum (PEPE)", input: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", chain: "ethereum", symbol: "PEPE" },
  { label: "BNB Chain (CAKE)", input: "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82", chain: "bsc", symbol: "Cake" },
  { label: "FOMO link", input: "https://fomo.family/tokens/robinhood/0x9FaE5C14252275BEA63CB5bCaAc9793cd87C1E18?r=notoriousGIL", chain: "robinhood", symbol: "CLAWDE" },
  { label: "pump.fun link", input: "https://pump.fun/coin/3yEaiiDXzAsvSkEpoksMH6UPMhoMym1bwDTfqyd4pump", chain: "solana", symbol: "BEAT" },
  { label: "DexScreener pair link", input: "https://dexscreener.com/robinhood/0x2843b33f042108d22423760e183522b9832a06ac0ffa6a27e60626e4c00a4bc8", chain: "robinhood", symbol: "CLAWDE" },
];

for (const c of COINS) {
  test(`live lookup: ${c.label}`, { skip: !LIVE && "RX_OFFLINE", timeout: 30000 }, async () => {
    const parsed = R.parseInput(c.input);
    const r = await R.lookup(fetch, parsed);
    assert.equal(r.chain, c.chain);
    assert.equal(r.symbol.toLowerCase(), c.symbol.toLowerCase());
    assert.ok(r.mc > 0, "has a market cap");
    const link = R.fomoLink(r.chain, r.ca, "notoriousGIL");
    const post = R.postText("clean", { ticker: r.symbol, mc: R.fmt(r.mc).slice(1), target: R.fmt(r.mc * 2).slice(1), stop: R.fmt(r.mc * 0.7).slice(1), thesis: "Test thesis", holding: "Y", link });
    assert.ok(R.xlen(post) <= 280);
    assert.doesNotMatch(post, /—|undefined|NaN/, "every number filled in");
  });
}

// FOMO serves a 1200x630 chart card for chains it knows, and a generic 1200x675 promo for ones it doesn't.
function pngSize(buf) { return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
for (const c of COINS.slice(0, 6)) {
  test(`FOMO chart card renders: ${c.label}`, { skip: !LIVE && "RX_OFFLINE", timeout: 40000 }, async () => {
    const ca = R.parseInput(c.input).ca;
    const res = await fetch(R.fomoCardUrl(c.chain, ca));
    assert.equal(res.status, 200);
    const { w, h } = pngSize(Buffer.from(await res.arrayBuffer()));
    assert.equal(w, 1200);
    assert.equal(h, R.FOMO_CARD_H, `got the ${h === 675 ? "generic FOMO promo, not a chart card" : `${w}x${h} image`}`);
  });
}
test("FOMO generic image is detected for an unknown chain", { skip: !LIVE && "RX_OFFLINE", timeout: 40000 }, async () => {
  const res = await fetch("https://image-renderer.fomo.cloud/og/token/notachain/0x6982508145454Ce325dDbE47a25d4ec3d2311933/card.png");
  const { h } = pngSize(Buffer.from(await res.arrayBuffer()));
  assert.notEqual(h, R.FOMO_CARD_H);
});
