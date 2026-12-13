// Site config. Everything public-facing that changes at launch lives here.
window.HEARTBEAT_CONFIG = {
  NAME: "Dr. Check Your Bags",
  TICKER: "$DRBAGS",
  TAGLINE: "Ho ho hold. The doctor is making house calls this Christmas, and every trade is a heartbeat.",
  LOGO: "assets/logo.svg",
  MINT: "",                   // contract address, paste after launch. Empty = "announced at launch".
  API_URL: "",                // heartbeat Worker URL. Empty = clearly-labeled pre-launch preview.
  POLL_MS: 3000,
  SITE_URL: "https://grantdozier.github.io/memecoin-heartbeat/",
  RX_SIGN: "Dr. Beats",           // signature on Rx cards (editable on the Rx Desk too)
  X_HANDLE: "@drbeatscrypto",     // shown on Rx cards
  FOMO_REF: "notoriousGIL",       // your FOMO referral code: added to every FOMO link the Rx Desk builds
  RPC_URL: "https://api.mainnet-beta.solana.com", // floor analyst falls back to this when API_URL is empty
  LINKS: {
    pumpfun: "",              // https://pump.fun/coin/<MINT>
    x: "",                    // https://x.com/<handle>
    telegram: "",
  },
};
