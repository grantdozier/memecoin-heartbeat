# Launch runbook

You sign every transaction yourself. Nothing in this repo holds keys or signs.

## Before launch
- [ ] Solana wallet (Phantom, Solflare, etc.) funded with SOL for fees plus any first buy.
- [ ] Coin image: square, png/jpg/gif/webp, under 4 MB.
- [ ] X account (and optionally a Telegram) for the links.
- [ ] Worker deployed (see README) with `RPC_URL` set. `/health` returns `ok`.
- [ ] Site live with `API_URL` set. It should show "flatline: no WATCH_ADDRESS" until launch.

## Launch: pick one path
**A. Through Heartbeat:** go to hrtbt.fun/use, connect your wallet, then enter the image, ticker, name,
description, and links. Choose a first buy (none, 0.1, 0.5, or 1 SOL) and sign.

**B. Self-launch on pump.fun:** launch the coin, get the project's Heartbeat wallet, send 100% of creator fees
to it, and lock the split. Heartbeat detects the lock on-chain and starts.

## After launch
- [ ] Set `WATCH_ADDRESS` = mint in `worker/wrangler.toml`, then `npx wrangler deploy`.
- [ ] Fill in `LINKS.pumpfun` in `config.js` and push.
- [ ] Confirm the EKG beats and `/api/pulse` shows `"status":"live"`.
- [ ] Confirm alerts: `npx wrangler tail` shows the cron firing.
