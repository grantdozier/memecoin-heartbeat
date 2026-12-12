# Launch runbook: self-launch on pump.fun, keep 100% of creator fees, < $5 total

Goal: as much creator-fee income as possible, at the lowest cost. You sign everything yourself, and nothing
in this repo holds keys.

**Do not lock fees to Heartbeat.** Heartbeat takes 100% of creator fees, permanently, with no payout
to the launcher (see hrtbt.fun/terms §11–12). Fee income only works if fees stay in your wallet.

## Budget
| Item | Cost |
|---|---|
| pump.fun coin creation | $0 platform fee; Solana network fee only (cents) |
| First buy | **skip** ($0) |
| X account, image, this site (GitHub Pages), Worker (Cloudflare free tier) | $0 |
| Claiming fees | cents per claim |
| **Fund wallet with** | **~0.03–0.05 SOL** (check the SOL price; leftover stays yours) |

## Phase 0: prep (1–3 days before)
- [ ] Fresh Phantom wallet used only for this coin. Back up the seed phrase offline.
- [ ] Buy about 0.03–0.05 SOL and send it to that wallet.
- [ ] Image: square, under 4 MB, an **original** character. No celebrity likeness, no brand logos.
- [ ] Ticker: search pump.fun to make sure it's free.
- [ ] X account: bio, banner, pinned "launching soon" post, 5–10 posts of the meme before launch.
- [ ] Read pump.fun's current fee page (fees changed Jan 2026). Confirm the creator fee goes to the creator wallet by default.
- [ ] Site: `config.js` filled in (name, ticker, logo, X link). Worker deployed.

## Phase 1: launch (pick a US evening or weekend, when traffic peaks)
- [ ] pump.fun → Create coin: image, name, ticker, description, X/website links.
- [ ] First buy: **none**. Creator-fee recipient: **your wallet, 100%**. Don't add other recipients.
- [ ] Sign. Copy the mint address.
- [ ] Post the pump.fun link on X right away. Pin it.

## Phase 2: first 6 hours (this is where nearly all volume happens)
- [ ] Set `WATCH_ADDRESS` = mint in `worker/wrangler.toml`, then `npx wrangler deploy`. Set `LINKS.pumpfun`, then push.
- [ ] Post often: memes, the live heartbeat page, milestones. Reply to everyone.
- [ ] Join the coin's pump.fun comment thread and any Telegram.

## Phase 3: ongoing
- [ ] Claim creator fees from pump.fun periodically. Each claim costs a network fee, so batch them.
- [ ] Keep posting while there's volume. Fees continue at a tiered rate if the coin graduates to PumpSwap.
- [ ] Track the fees as income for taxes.

## Off-limits (these kill coins and can be fraud)
- Buying through extra wallets to hide a creator stake ("bundling").
- Fake engagement or bot followers, or presenting automated volume as organic.
- Celebrity names, likenesses, or brand logos in the meme.
