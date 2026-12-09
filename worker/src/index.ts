/**
 * POCKET AI SIGNAL PRO — Cloudflare Worker (authoritative backend).
 * All secrets live here; the frontend receives analysis output only.
 */
import type { AnalyzeResponse, AnalyzeRequest, Candle, Timeframe } from "../../shared/src/types";
import { TF_SECONDS } from "../../shared/src/types";
import { NORMAL_ASSETS, OTC_ASSETS, findAsset } from "../../shared/src/assets";
import { runPipeline, clampConfidence } from "../../shared/src/pipeline";
import { buildProviders, findProvider } from "./providers";
import { DEFAULTS, isDemoKey } from "./env";
import { checkRate, clientKey } from "./ratelimit";
import { countOtUse, countTdUse, getUsage, getLastSignal, lastSignalKey, historyKey, recordSignal, getHistory, clearHistory } from "./state";
import { narrate } from "./ai/grsai";
import { sendTelegram, formatSignalMessage, failureMessage } from "./notify/telegram";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

import type { Env } from "./env";

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    return router(request, env);
  },
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function corsHeaders(env: Env): Record<string, string> {
  const origin = env.ALLOWED_ORIGIN;
  return {
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-admin-key",
    "access-control-max-age": "600",
  };
}

async function router(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const cors = corsHeaders(env);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  // health is exempt from rate limiting (cheap, cacheable)
  if (path === "/health") return healthRoute(env, cors);

  // per-IP rate limit on everything else
  const rl = await checkRate(env, request, clientKey(request));
  if (!rl.ok) {
    return json({ error: "rate limited", retryAfter: rl.retryAfter }, 429, { ...cors, "retry-after": String(rl.retryAfter) });
  }

  switch (`${request.method} ${path}`) {
    case "GET /assets": return assetsRoute(env, cors);
    case "POST /analyze": return analyzeRoute(request, env, cors);
    case "GET /candles": return candlesRoute(request, env, cors);
    case "GET /history": return historyRoute(env, cors);
    case "DELETE /history": return clearHistoryRoute(request, env, cors);
    case "POST /notify-test": return notifyTestRoute(request, env, cors);
    default:
      return json({ error: "not found", routes: ["/health", "/assets", "/candles", "/analyze", "/history", "/notify-test"] }, 404, cors);
  }
}

// ---------------------------------------------------------------- health

async function healthRoute(env: Env, cors: Record<string, string>): Promise<Response> {
  const usage = await getUsage(env);
  const tdKey = env.TWELVEDATA_API_KEY;
  const otKey = env.OTCHARTS_API_KEY;
  return json({
    app: "POCKET AI SIGNAL PRO",
    time: Date.now(),
    providers: [
      {
        id: "twelvedata",
        label: "Twelve Data",
        status: tdKey ? "ok" : "unconfigured",
        detail: tdKey
          ? `configured${isDemoKey(tdKey) ? " (demo key — limited)" : ""}; ${usage.twelvedataCreditsToday}/${DEFAULTS.dailyTwelvedataCap} credits used today (free plan cap 800/day, 8/min)`
          : "TWELVEDATA_API_KEY not set — normal markets unavailable",
        lastSuccessAt: null,
        lastErrorAt: null,
      },
      {
        id: "otcharts",
        label: "OTCharts (authorized PO OTC feed)",
        status: otKey ? "ok" : "unconfigured",
        detail: otKey
          ? `configured; ${usage.otchartsRequestsThisMonth}/${DEFAULTS.otchartsMonthlyQuota} requests this month (free tier)`
          : "OTCHARTS_API_KEY not set — OTC LIVE DATA UNAVAILABLE, NO VERIFIED SIGNAL",
        lastSuccessAt: null,
        lastErrorAt: null,
      },
    ],
    ai: {
      status: env.GRSAI_API_KEY ? "ok" : "unconfigured",
      detail: env.GRSAI_API_KEY
        ? `configured (model ${env.GRSAI_MODEL ?? DEFAULTS.grsaiModel}); narration layer only — TA engine works without it`
        : "GRSAI_API_KEY not set — running TA-only (fully functional)",
    },
    telegram: {
      status: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? "ok" : "unconfigured",
      detail: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? "configured" : "TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not set — no notifications",
    },
    state: env.STATE_KV ? "kv" : "memory",
    usage,
  }, 200, cors);
}

// ---------------------------------------------------------------- assets

async function assetsRoute(env: Env, cors: Record<string, string>): Promise<Response> {
  const otKey = env.OTCHARTS_API_KEY;
  return json({
    normal: NORMAL_ASSETS.map((a) => ({ ...a, note: a.id === "XAUUSD" && isDemoKey(env.TWELVEDATA_API_KEY) ? "needs a personal free Twelve Data key (demo key cannot serve it)" : a.note })),
    otc: OTC_ASSETS.map((a) => ({
      ...a,
      verified: !!otKey,
      note: otKey ? "live via authorized OTCharts feed" : "OTC LIVE DATA UNAVAILABLE — needs OTCHARTS_API_KEY (free tier: 5 instruments)",
    })),
    otcAvailable: !!otKey,
  }, 200, cors);
}

// ---------------------------------------------------------------- candles

const CANDLE_ASSET_RE = /^[A-Z]{6}(_otc)?$/;

async function candlesRoute(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const url = new URL(request.url);
  const market = url.searchParams.get("market") === "OTC" ? "OTC" : "NORMAL";
  const asset = (url.searchParams.get("asset") ?? "").trim();
  const timeframe = url.searchParams.get("tf") === "M5" ? "M5" : "M1";
  if (!CANDLE_ASSET_RE.test(asset)) return json({ error: "invalid asset id" }, 400, cors);
  const info = findAsset(market, asset);
  if (!info) return json({ error: `unknown asset ${asset} for market ${market}` }, 404, cors);

  const providers = buildProviders(env);
  const provider = findProvider(providers, market, asset);
  if (!provider) return json({ error: "no provider serves this asset" }, 404, cors);

  const outputSize = timeframe === "M1" ? DEFAULTS.candlesM1 : DEFAULTS.candlesM5;
  const result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize });
  if (result.error || !result.sourced) {
    return json({ error: result.error ?? "provider failed", provider: provider.id }, result.status ?? 502, cors);
  }
  return json({ ...result.sourced }, 200, cors);
}

// ---------------------------------------------------------------- analyze

async function analyzeRoute(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  // --- validate input (strict; no defaults for unknown fields) ---
  let body: Partial<AnalyzeRequest>;
  const rawText = await request.text();
  try {
    body = rawText ? JSON.parse(rawText) : {};
  } catch {
    return json({ error: "invalid JSON body" }, 400, cors);
  }
  const market = body.market === "OTC" ? "OTC" : body.market === "NORMAL" ? "NORMAL" : undefined;
  if (!market) return json({ error: "market must be OTC or NORMAL" }, 400, cors);
  const asset = typeof body.asset === "string" ? body.asset.trim() : "";
  if (!CANDLE_ASSET_RE.test(asset)) return json({ error: "invalid asset id" }, 400, cors);
  const info = findAsset(market, asset);
  if (!info) return json({ error: `unknown asset ${asset} for market ${market}` }, 404, cors);
  const timeframe: Timeframe = body.timeframe === "M5" ? "M5" : body.timeframe === "M1" ? "M1" : undefined as never;
  if (!timeframe) return json({ error: "timeframe must be M1 or M5" }, 400, cors);
  const minConfidence = clampConfidence(Number(body.minConfidence ?? 65));
  const notifyWait = body.notifyWait === true;

  // --- OTC gate: refuse to substitute anything for a missing authorized feed ---
  if (market === "OTC" && !env.OTCHARTS_API_KEY) {
    return otcUnavailable(cors, "OTCHARTS_API_KEY not configured");
  }

  // --- provider fetch ---
  const providers = buildProviders(env);
  const provider = findProvider(providers, market, asset);
  if (!provider) return json({ error: "no provider serves this asset" }, 404, cors);

  // budget guard
  const usage = await getUsage(env);
  const cap = Number(env.DAILY_TWELVEDATA_CAP ?? DEFAULTS.dailyTwelvedataCap);
  if (provider.id === "twelvedata" && usage.twelvedataCreditsToday >= cap) {
    const msg = "Twelve Data daily budget cap reached — normal-market analysis paused until the counter resets at 00:00 UTC";
    void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("data", msg));
    return json({ error: msg }, 429, cors);
  }

  const outputSize = timeframe === "M1" ? DEFAULTS.candlesM1 : DEFAULTS.candlesM5;
  let result;
  if (provider.id === "twelvedata") { await countTdUse(env); result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize }); }
  else { await countOtUse(env); result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize }); }

  if (result.error || !result.sourced) {
    const status = result.status ?? 502;
    if (market === "OTC") return otcUnavailable(cors, result.error ?? "OTC feed failed");
    void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("data", `Provider ${provider.id}: ${result.error}`));
    return json({ error: result.error ?? "provider failed", provider: provider.id }, status, cors);
  }
  const sourced = result.sourced;
  const candles = sourced.candles;

  // --- pipeline ---
  const lastKey = lastSignalKey(market, asset, timeframe);
  const last = await getLastSignal(env, lastKey);
  const lastSignal = last ? { direction: last.direction, time: last.time, candleTime: last.candleTime } : null;
  const now = Date.now();
  const out = runPipeline({
    market, asset, timeframe, candles,
    fetchedAt: sourced.fetchedAt,
    now, providerLabel: sourced.providerLabel,
    minConfidence, filterState: null, lastSignal,
    maxFreshSeconds: DEFAULTS.freshnessMaxSeconds,
  });
  const signal = out.signal;
  const currentCandleTime = candles.length ? candles[candles.length - 1].time : 0;

  // --- state update + telegram ---
  const entry: AnalyzeResponse["signal"] = signal;
  let telegram: AnalyzeResponse["telegram"] = null;
  let aiNarration: AnalyzeResponse["aiNarration"] = null;

  if (signal.direction !== "WAIT") {
    const key = historyKey(market, asset, timeframe, currentCandleTime);
    // dedupe against history keys — one actionable signal per asset/tf/candle
    const history = await getHistory(env);
    if (!history.some((h) => h.key === key)) {
      aiNarration = await narrate({ apiKey: env.GRSAI_API_KEY, model: env.GRSAI_MODEL, baseUrl: env.GRSAI_BASE_URL }, signal, out.engine.snapshot as unknown as Record<string, unknown>);
      if (!aiNarration && env.GRSAI_API_KEY) {
        void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("ai", "GRSAI narration failed — TA signal stands"));
      }
      telegram = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, formatSignalMessage(signal));
      await recordSignal(env, { key, signal, aiNarrationModel: aiNarration?.model ?? null }, lastKey);
    }
  } else if (notifyWait) {
    telegram = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, formatSignalMessage(signal));
  }

  const response: AnalyzeResponse = {
    signal: entry,
    candles,
    indicators: out.indicators,
    zones: {
      support: out.engine.supportLevels,
      resistance: out.engine.resistanceLevels,
      fairValueGaps: out.engine.zones.fvgs.map((f) => ({ from: f.from, to: f.to, startIdx: f.startIdx, endIdx: f.endIdx, bias: f.bias })),
      supplyZones: out.engine.zones.supply.map((z) => ({ low: z.low, high: z.high, startIdx: z.startIdx })),
      demandZones: out.engine.zones.demand.map((z) => ({ low: z.low, high: z.high, startIdx: z.startIdx })),
    },
    events: (out.engine.events as { idx: number; kind: "BOS" | "CHoCH" | "SWEEP"; bias: "bull" | "bear"; detail: string }[]).slice(-12),
    aiNarration,
    telegram,
    blockedBy: out.blockedBy.map((b) => ({ filter: b.filter, reason: b.reason })),
  };
  return json(response, 200, cors);
}

function otcUnavailable(cors: Record<string, string>, detail: string): Response {
  return json({
    error: "OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL",
    detail,
    otc: false,
  }, 503, cors);
}

// ---------------------------------------------------------------- history

async function historyRoute(env: Env, cors: Record<string, string>): Promise<Response> {
  const history = await getHistory(env);
  return json({ entries: history.slice(0, 50) }, 200, cors);
}

async function clearHistoryRoute(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!env.ADMIN_KEY || request.headers.get("x-admin-key") !== env.ADMIN_KEY) {
    return json({ error: "unauthorized" }, 401, cors);
  }
  await clearHistory(env);
  return json({ ok: true }, 200, cors);
}

// ---------------------------------------------------------------- notify test

async function notifyTestRoute(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!env.ADMIN_KEY || request.headers.get("x-admin-key") !== env.ADMIN_KEY) {
    return json({ error: "unauthorized" }, 401, cors);
  }
  const r = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, "✅ <b>POCKET AI SIGNAL PRO</b>\nTelegram notifications are working.");
  return json({ sent: r.sent, error: r.error }, r.sent ? 200 : 502, cors);
}
