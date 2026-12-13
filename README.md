# memecoin-heartbeat

The infrastructure for a Solana / pump.fun memecoin that runs on [Heartbeat (hrtbt.fun)](https://hrtbt.fun).
Heartbeat places one trade per second, paid for by the coin's creator fees. This repo **watches** that
activity and shows it. It never holds keys, signs, or trades.

```
 browser ──poll /api/pulse──▶ Cloudflare Worker ──getSignaturesForAddress──▶ Solana RPC (secret URL)
 (GitHub Pages: EKG site)       │  cron 1/min: flatline check
                                └─▶ KV (last status) ──▶ Discord/Slack webhook alert
```

| Path | What |
|---|---|
| `index.html`, `style.css`, `app.js`, `config.js` | Static site (GitHub Pages, served from the repo root). A live EKG with one spike per on-chain trade. Zero dependencies. |
| `worker/` | Cloudflare Worker `heartbeat-api`: `GET /api/pulse`, `GET /health`, and a 1-minute cron job for flatline, recovery, and RPC-error alerts. |
| `floor.html`, `floor.css`, `floor.js` | Private-ish **Marketing Floor** (noindex, not linked): animated AI crew + real tools — post/reply drafts (joke book, or Claude via `POST /api/draft`), live X search targets, reply quota, chart room, Xmas house-call calendar, daily checklist, log. Drafts are posted by a human via X's compose intent; nothing auto-posts. |
| `rx.html`, `rx.css`, `rx.js`, `rx-core.js` | **Rx Desk** (3 tabs). *Coin calls*: paste a CA or FOMO / DexScreener / pump.fun link, chain + project X handle auto-detected, toggleable post sections, FOMO ref link, chart card or neon Rx image (copied to clipboard on Post), CA reply, ledger with live MC checks, ✅/❌ stamped quote-post receipts, undo. *Tech*: spotted / building posts with neon stamp cards and a log. *Engage*: feeds of projects you've called + reply drafts sent via X's reply intent (human presses send). Logic in `rx-core.js`. |
| `tests/` | `npm test`: offline unit tests for `rx-core.js`, live lookups + FOMO card checks on Solana / Robinhood / Base / Ethereum / BNB, and a headless-browser run of the real `rx.html`. `RX_OFFLINE=1` skips the network ones. Runs in GitHub Actions on every push. |
| `docs/LAUNCH.md` | Launch steps (Heartbeat form or self-launch + fee-split lock). |

Branding is placeholder for now (`config.js` → `NAME`, `TICKER`).

## Why a Worker?
- **Keeps the RPC key secret.** Free-tier RPC (Helius, QuickNode) URLs carry an API key. It lives in `wrangler secret`, not in the browser.
- **Coalesces load.** Every visitor polls the Worker, and the Worker makes about one RPC call per `CACHE_SECONDS`.
- **Flatline alerts.** If trades stop (the Heartbeat wallet runs dry, the fee split breaks, or RPC goes down), you get a webhook message.

## Setup

**Worker** (needs Node ≥ 22 for wrangler):
```sh
cd worker
npx wrangler login
npx wrangler kv namespace create STATE        # paste the id into wrangler.toml
npx wrangler secret put RPC_URL               # e.g. Helius mainnet URL with key
npx wrangler secret put ALERT_WEBHOOK_URL     # optional: Discord or Slack webhook
npx wrangler deploy
```
After launch, set `WATCH_ADDRESS` in `wrangler.toml` to the token mint, then redeploy.

**Site:** set `API_URL` in `config.js` to the Worker URL. Without it, the page runs a demo that is
**labeled as simulated**. Serve locally with `npx serve .`. To deploy, use GitHub Pages from `main` /
root (live at https://grantdozier.github.io/memecoin-heartbeat/), optionally with a Cloudflare CNAME to `grantdozier.github.io`.
Once the site has a domain, lock `ALLOWED_ORIGIN` in `wrangler.toml` to it.

## Behavior notes
- `tradesLastMinute` counts **all** successful txs touching the watched address, not only Heartbeat's. It caps at 100 per poll.
- Errors are shown as errors. The site and API never report "live" when they couldn't actually check.
- The footer states plainly that volume includes automated Heartbeat trades. Keep it.
