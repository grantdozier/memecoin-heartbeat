// Heartbeat monitor API. Read-only: it watches on-chain activity and never signs or trades.
//
// GET /api/pulse  -> { status: live|flatline|unconfigured, lastBeatAt, secondsSinceLastBeat, tradesLastMinute, recent[] }
// GET /health     -> "ok"
// cron (1/min)    -> flatline / recovery / error alerts to ALERT_WEBHOOK_URL (Discord- or Slack-compatible)
//
// POST /api/draft -> { drafts: string[] }  AI-written X post/reply drafts for the marketing floor.
//                    Requires header x-floor-key == FLOOR_KEY. Drafts only: a human reviews and posts them.
//
// Config (wrangler.toml [vars]): WATCH_ADDRESS, FLATLINE_SECONDS, ALLOWED_ORIGIN, CACHE_SECONDS,
//                                COIN_NAME, COIN_TICKER, SITE_URL
// Secrets (wrangler secret put):  RPC_URL, ALERT_WEBHOOK_URL (optional), ANTHROPIC_API_KEY, FLOOR_KEY

import Anthropic from "@anthropic-ai/sdk";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

// Per-isolate memo: coalesces browser polling into ~1 RPC call per CACHE_SECONDS.
// (The Cache API is a no-op on *.workers.dev, so this doesn't rely on it.)
let memo = { at: 0, body: null };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = {
      "access-control-allow-origin": env.ALLOWED_ORIGIN || "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, x-floor-key",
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

    if (url.pathname === "/api/draft" && req.method === "POST") {
      const [status, body] = await draft(req, env);
      return json(body, status, cors);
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

// ---- AI drafts ----------------------------------------------------------------

const DRAFT_SCHEMA = {
  type: "object",
  properties: { drafts: { type: "array", items: { type: "string" } } },
  required: ["drafts"],
  additionalProperties: false,
};

function draftSystem(env) {
  const ticker = env.COIN_TICKER || "$DRBAGS";
  const name = env.COIN_NAME || "Dr. Check Your Bags";
  return [
    `You write short X (Twitter) posts for ${name} (${ticker}), a Christmas memecoin on Solana.`,
    "Character: an original cartoon doctor-Santa who gives everyone's crypto 'bags' a checkup. Every trade is a heartbeat on the coin's live EKG page.",
    "Voice: playful, quick, meme-literate crypto humor; doctor puns (checkup, diagnosis, prescription, pulse, flatline, defibrillator, house call) and Christmas puns.",
    "Hard rules:",
    "- Never name, describe, or allude to any real celebrity, musician, or brand. Never mention headphones or any company's products.",
    "- No price predictions, profit promises, 'guaranteed', 'risk-free', or financial advice. No claims of partnerships, listings, or endorsements.",
    "- Never invent facts about holders, volume, or market cap.",
    "- Each draft must stand alone, be under 240 characters, and use at most 2 emojis and at most 1 hashtag.",
    "- Replies should be about the post being replied to first; mention the ticker in at most one out of three replies.",
  ].join("\n");
}

async function draft(req, env) {
  if (!env.ANTHROPIC_API_KEY) return [503, { error: "ANTHROPIC_API_KEY is not set on the Worker." }];
  if (!env.FLOOR_KEY || req.headers.get("x-floor-key") !== env.FLOOR_KEY) return [401, { error: "Wrong or missing floor key." }];

  const input = await req.json().catch(() => ({}));
  const kind = input.kind === "reply" ? "reply" : "post";
  const count = Math.min(Math.max(parseInt(input.count, 10) || 5, 1), 8);
  const context = String(input.context || "").slice(0, 800);

  const ask = kind === "reply"
    ? `Write ${count} distinct replies to this X post:\n"""${context || "(a generic crypto post about memecoins)"}"""`
    : `Write ${count} distinct standalone X posts.${context ? ` Angle for today: ${context}` : ""}`;

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: DRAFT_SCHEMA } },
      system: draftSystem(env),
      messages: [{ role: "user", content: ask }],
    });
    if (res.stop_reason === "refusal") return [422, { error: "The model declined to write these drafts." }];
    if (res.stop_reason === "max_tokens") return [502, { error: "Draft response was cut off; try fewer drafts." }];
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const parsed = JSON.parse(text);
    const drafts = (parsed.drafts || []).map((d) => String(d).trim()).filter(Boolean).slice(0, count);
    return [200, { drafts, kind }];
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return [502, { error: "Anthropic API key was rejected." }];
    if (err instanceof Anthropic.RateLimitError) return [429, { error: "Rate limited by the Anthropic API; try again shortly." }];
    if (err instanceof Anthropic.APIError) return [502, { error: `Anthropic API error ${err.status}: ${err.message}` }];
    if (err instanceof SyntaxError) return [502, { error: "Model returned unparseable JSON." }];
    return [500, { error: String(err.message || err) }];
  }
}
