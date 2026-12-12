// Heartbeat monitor API. Read-only: it watches on-chain activity and never signs or trades.
//
// GET /api/pulse  -> { status: live|flatline|unconfigured, lastBeatAt, secondsSinceLastBeat, tradesLastMinute, recent[] }
// GET /health     -> "ok"
// cron (1/min)    -> flatline / recovery / error alerts to ALERT_WEBHOOK_URL (Discord- or Slack-compatible)
//
// Config (wrangler.toml [vars]): WATCH_ADDRESS, FLATLINE_SECONDS, ALLOWED_ORIGIN, CACHE_SECONDS
// Secrets (wrangler secret put):  RPC_URL, ALERT_WEBHOOK_URL (optional)

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

// Per-isolate memo: coalesces browser polling into ~1 RPC call per CACHE_SECONDS.
// (The Cache API is a no-op on *.workers.dev, so this doesn't rely on it.)
let memo = { at: 0, body: null };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = {
      "access-control-allow-origin": env.ALLOWED_ORIGIN || "*",
      "access-control-allow-methods": "GET, OPTIONS",
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });

    if (url.pathname === "/health") return new Response("ok", { headers: cors });

    if (url.pathname === "/api/pulse" && req.method === "GET") {
      const ttl = Number(env.CACHE_SECONDS || 2) * 1000;
      try {
        if (!memo.body || Date.now() - memo.at > ttl) {
          memo = { at: Date.now(), body: await pulse(env) };
        }
        return json(memo.body, 200, cors);
      } catch (err) {
        // Surface the real failure. Never return a fake "live".
        return json({ status: "error", error: String(err.message || err) }, 502, cors);
      }
    }

    return json({ error: "not found" }, 404, cors);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(checkAndAlert(env));
  },
};

export async function pulse(env) {
  const address = env.WATCH_ADDRESS;
  if (!address) return { status: "unconfigured", checkedAt: now() };

  const sigs = await rpc(env, "getSignaturesForAddress", [address, { limit: 100, commitment: "confirmed" }]);
  const t = now();
  const ok = sigs.filter((s) => !s.err && s.blockTime);
  const lastBeatAt = ok[0]?.blockTime ?? null;
  const since = lastBeatAt ? t - lastBeatAt : null;
  const flatlineAfter = Number(env.FLATLINE_SECONDS || 30);

  return {
    status: since !== null && since <= flatlineAfter ? "live" : "flatline",
    address,
    lastBeatAt,
    secondsSinceLastBeat: since,
    // All successful txs touching the address, not just Heartbeat's. Capped by limit=100.
    tradesLastMinute: ok.filter((s) => t - s.blockTime <= 60).length,
    recent: ok.slice(0, 25).map((s) => ({ sig: s.signature, t: s.blockTime })),
    checkedAt: t,
  };
}

async function rpc(env, method, params) {
  const res = await fetch(env.RPC_URL || PUBLIC_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`RPC ${body.error.code}: ${body.error.message}`);
  return body.result;
}

async function checkAndAlert(env) {
  let current;
  try {
    current = (await pulse(env)).status;
  } catch (err) {
    current = "error";
    console.error("pulse failed:", err);
  }
  if (current === "unconfigured") return;

  const prev = (await env.STATE.get("status")) || "unknown";
  if (prev === current) return;
  await env.STATE.put("status", current);

  // Don't alert on the very first observation after deploy unless it's bad.
  if (prev === "unknown" && current === "live") return;

  const msg = {
    flatline: `🚨 FLATLINE: no trades on ${env.WATCH_ADDRESS} for over ${env.FLATLINE_SECONDS || 30}s. Check the Heartbeat wallet balance / fee split.`,
    live: `💚 Heartbeat recovered on ${env.WATCH_ADDRESS}.`,
    error: `⚠️ Heartbeat monitor can't reach Solana RPC. Check RPC_URL / rate limits.`,
  }[current];
  await notify(env, msg);
}

async function notify(env, text) {
  if (!env.ALERT_WEBHOOK_URL) {
    console.log("alert (no webhook set):", text);
    return;
  }
  // `content` = Discord, `text` = Slack. Sending both works for either.
  const res = await fetch(env.ALERT_WEBHOOK_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: text, text }),
  });
  if (!res.ok) console.error(`alert webhook failed: HTTP ${res.status}`);
}

const now = () => Math.floor(Date.now() / 1000);
const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "content-type": "application/json" } });
