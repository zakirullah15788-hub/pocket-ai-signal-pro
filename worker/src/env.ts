/**
 * Worker environment. Secrets never appear in frontend code or responses.
 * `TWELVEDATA_API_KEY` may be the documented `demo` key during development:
 * the worker marks demo-key responses as such and XAU/USD is excluded from
 * the demo flow (the provider 401s it).
 */
export interface Env {
  // data providers
  TWELVEDATA_API_KEY?: string;
  OTCHARTS_API_KEY?: string;
  // AI (optional)
  GRSAI_API_KEY?: string;
  GRSAI_MODEL?: string;        // e.g. "gemini-2.5-flash" (verified on /v1/models)
  GRSAI_BASE_URL?: string;     // default https://grsaiapi.com
  // notifications (optional)
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  // infra
  RATE_LIMIT_KV?: KVNamespace;
  STATE_KV?: KVNamespace;
  ALLOWED_ORIGIN?: string;     // e.g. https://<user>.github.io — CORS allow-list
  ADMIN_KEY?: string;          // optional shared secret for /notify-test & /history clear
  DAILY_TWELVEDATA_CAP?: string; // default 720 (out of 800 free credits; 80 kept for ops)
}

export const DEFAULTS = {
  grsaiBaseUrl: "https://grsaiapi.com",
  grsaiModel: "gemini-2.5-flash",
  dailyTwelvedataCap: 720,
  tdDailyQuota: 800,
  otchartsMonthlyQuota: 200,
  freshnessMaxSeconds: 120,
  candlesM1: 120,
  candlesM5: 100,
};

export function isDemoKey(key?: string): boolean {
  return !key || key === "demo";
}
