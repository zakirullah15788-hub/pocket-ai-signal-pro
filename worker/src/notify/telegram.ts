/**
 * Telegram notifications. Bot token & chat id live only in worker secrets.
 * Sends: actionable BUY/SELL, optional WAIT, data-feed failures, AI outages.
 */
import type { Signal } from "../../../shared/src/types";

export interface TelegramConfig {
  botToken?: string;
  chatId?: string;
}

export async function sendTelegram(
  cfg: TelegramConfig,
  text: string,
  fetchFn: typeof fetch = ((...a) => globalThis.fetch(...a)) as typeof fetch,
): Promise<{ sent: boolean; error?: string }> {
  if (!cfg.botToken || !cfg.chatId) return { sent: false, error: "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not configured" };
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || body?.ok !== true) {
      return { sent: false, error: typeof body?.description === "string" ? body.description : `HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, error: (e as Error).message };
  }
}

export function formatSignalMessage(signal: Signal): string {
  const icon = signal.direction === "BUY" ? "🟢" : signal.direction === "SELL" ? "🔴" : "🟡";
  const lines = [
    `<b>${icon} ${signal.direction} — ${signal.asset} ${signal.marketType === "OTC" ? "(OTC)" : ""}</b>`,
    `Timeframe: ${signal.timeframe} · Expiry: ${signal.suggestedExpiry}`,
    `Confidence: <b>${signal.confidenceScore}</b>/100 (technical score — not a win probability)`,
    `Entry ref: ${signal.entryReferencePrice ?? "n/a"}`,
    `Trend: ${signal.trend}`,
    `RSI: ${signal.rsi ?? "n/a"} · MACD: ${signal.macdStatus}`,
    `EMA: ${signal.emaStatus}`,
    `Structure: ${signal.marketStructure}`,
    `Support: ${signal.support ?? "n/a"} · Resistance: ${signal.resistance ?? "n/a"}`,
    `Reason: ${escapeHtml(signal.reasonForSignal.slice(0, 300))}`,
    `Invalidation: ${escapeHtml(signal.invalidationCondition)}`,
    `Data: ${signal.dataProvider} — ${signal.dataFreshness}`,
    `<i>Analysis only — you decide whether to trade. Never guaranteed.</i>`,
  ];
  return lines.join("\n");
}

export function failureMessage(kind: "data" | "otc" | "ai", detail: string): string {
  const map = {
    data: ["⚠️", "DATA CONNECTION FAILURE"],
    otc: ["🟠", "OTC FEED UNAVAILABLE"],
    ai: ["🤖", "AI SERVICE UNAVAILABLE"],
  } as const;
  const [icon, title] = map[kind];
  return `${icon} <b>${title}</b>\n${escapeHtml(detail)}\n<i>Signals continue from the technical engine; AI narration is off until it recovers.</i>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
