/**
 * GRSAI integration (optional AI layer).
 * Verified against the live service (2026-12-08):
 *   POST {GRSAI_BASE_URL}/v1/chat/completions  (OpenAI-compatible)
 *   Authorization: Bearer <GRSAI_API_KEY from grsai.ai console>
 *   17 text models live on /v1/models; default model gemini-2.5-flash.
 * The AI narrates a precomputed technical snapshot ONLY — it is never allowed
 * to invent prices, indicators or directions. Any failure → null and the
 * TA engine's signal stands alone.
 */
import type { Signal } from "../../../shared/src/types";

export interface GrsaiConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface GrsaiNarration {
  text: string;
  model: string;
}

const SYSTEM_PROMPT = `You are the narration layer of a technical-analysis signal tool.
You receive a frozen, precomputed snapshot of verified market data (real provider candles).
Rules:
- Never invent or alter prices, indicators, scores, or directions.
- If asked for a direction, restate the snapshot's direction exactly.
- 2-4 short sentences, plain language, for a mobile dashboard. No emojis.
- No financial advice, no profit promises, no "guaranteed" language.`;

export async function narrate(
  cfg: GrsaiConfig,
  signal: Signal,
  snapshot: Record<string, unknown>,
  fetchFn: typeof fetch = ((...a) => globalThis.fetch(...a)) as typeof fetch,
): Promise<GrsaiNarration | null> {
  if (!cfg.apiKey) return null;
  const base = (cfg.baseUrl ?? "https://grsaiapi.com").replace(/\/+$/, "");
  const model = cfg.model ?? "gemini-2.5-flash";
  const userPayload = {
    snapshot,
    signal: {
      asset: signal.asset,
      market: signal.marketType,
      direction: signal.direction,
      timeframe: signal.timeframe,
      confidenceScore: signal.confidenceScore,
      trend: signal.trend,
      rsi: signal.rsi,
      emaStatus: signal.emaStatus,
      macdStatus: signal.macdStatus,
      marketStructure: signal.marketStructure,
      support: signal.support,
      resistance: signal.resistance,
      reasonForSignal: signal.reasonForSignal,
      invalidation: signal.invalidationCondition,
    },
  };
  try {
    const payload = JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Narrate this verified snapshot for the trader in plain English. Snapshot JSON:\n${JSON.stringify(userPayload)}` },
      ],
      temperature: 0.2,
      max_tokens: 220,
    });
    // Measured live (2026-12-09): GRSAI's gateway intermittently answers 400
    // "openai api error, please try again" for identical payloads, and
    // completion latency varies ~6-35s. A single 12s attempt dropped most
    // narrations, so: two attempts, 20s budget each, small backoff between.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetchFn(`${base}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
          body: payload,
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new Error(`grsai http ${res.status}`);
        const body: any = await res.json().catch(() => null);
        const text: string | undefined = body?.choices?.[0]?.message?.content?.trim?.();
        if (!text) throw new Error("grsai empty content");
        // sanity: the narration must mention the same direction as the TA engine
        if (signal.direction === "BUY" && !/\b(buy|bullish|up)\b/i.test(text)) throw new Error("grsai direction mismatch");
        if (signal.direction === "SELL" && !/\b(sell|bearish|down)\b/i.test(text)) throw new Error("grsai direction mismatch");
        return { text: text.slice(0, 600), model: body?.model ?? model };
      } catch {
        if (attempt >= 2) return null;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function grsaiStatus(ok: boolean | null, detail: string): { status: "unconfigured" | "ok" | "error"; detail: string } {
  if (ok === null) return { status: "unconfigured", detail };
  return ok ? { status: "ok", detail } : { status: "error", detail };
}
