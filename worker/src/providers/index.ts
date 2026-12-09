/**
 * Provider adapter layer. One interface (`CandleProvider`) so additional
 * authorized sources can be connected later. Concrete providers translate
 * their native response into validated `SourcedCandles`.
 *
 * No provider ever synthesizes candles: on any error the adapter returns
 * `{ error }` and the caller surfaces the provider's real status verbatim.
 */
import type { SourcedCandles, Timeframe } from "../../../shared/src/types";
import { TF_SECONDS } from "../../../shared/src/types";
import { isDemoKey, DEFAULTS } from "../env";

export interface ProviderFetch {
  market: "NORMAL" | "OTC";
  assetId: string; // canonical id e.g. EURUSD / EURUSD_otc
  timeframe: Timeframe;
  outputSize: number;
}

export interface ProviderResult {
  sourced?: SourcedCandles;
  error?: string; // verbatim provider problem
  status?: number; // provider HTTP status
}

export interface CandleProvider {
  id: string;
  label: string;
  serves(market: "NORMAL" | "OTC", assetId: string): boolean;
  fetchCandles(ctx: ProviderFetch): Promise<ProviderResult>;
}

// ---------------------------------------------------------------- Twelve Data

const TD_TO_SYMBOL: Record<string, string> = {
  EURUSD: "EUR/USD", GBPUSD: "GBP/USD", USDJPY: "USD/JPY", AUDUSD: "AUD/USD",
  USDCHF: "USD/CHF", USDCAD: "USD/CAD", XAUUSD: "XAU/USD",
};

const TD_INTERVAL: Record<Timeframe, string> = { M1: "1min", M5: "5min" };

export class TwelveDataProvider implements CandleProvider {
  id = "twelvedata";
  label = "Twelve Data";
  constructor(private apiKey: string | undefined, private fetchFn: typeof fetch = ((...a) => globalThis.fetch(...a)) as typeof fetch) {}

  serves(market: "NORMAL" | "OTC", assetId: string): boolean {
    return market === "NORMAL" && assetId in TD_TO_SYMBOL;
  }

  async fetchCandles(ctx: ProviderFetch): Promise<ProviderResult> {
    const symbol = TD_TO_SYMBOL[ctx.assetId];
    if (!symbol) return { error: `unknown asset ${ctx.assetId}`, status: 400 };
    if (!this.apiKey) return { error: "TWELVEDATA_API_KEY not configured", status: 503 };
    if (isDemoKey(this.apiKey) && ctx.assetId === "XAUUSD") {
      // demo key cannot serve XAU/USD (verified: provider 401s it) — refuse rather than fake
      return { error: "XAU/USD requires a personal free key — the demo key is restricted", status: 401 };
    }
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${TD_INTERVAL[ctx.timeframe]}&outputsize=${ctx.outputSize}&order=asc&apikey=${encodeURIComponent(this.apiKey)}`;
    try {
      const res = await this.fetchFn(url, { headers: { accept: "application/json" } });
      const body: any = await res.json().catch(() => ({}));
      if (!res.ok || body.status === "error") {
        return { error: tdErrorMessage(body, res.status), status: res.status };
      }
      if (!Array.isArray(body.values) || body.values.length === 0) {
        return { error: "provider returned no values", status: 502 };
      }
      // convert + validate; TD datetimes are exchange-local, untrusted as a clock
      const tfSec = TF_SECONDS[ctx.timeframe];
      const candles = tdValuesToCandles(body.values, ctx.timeframe);
      if ("error" in candles) return { error: candles.error as string, status: 502 };
      return {
        sourced: {
          market: "NORMAL",
          assetId: ctx.assetId,
          timeframe: ctx.timeframe,
          candles: candles.candles as SourcedCandles["candles"],
          provider: this.id,
          providerLabel: `${this.label}${isDemoKey(this.apiKey) ? " (demo key)" : ""}`,
          fetchedAt: Date.now(),
          providerTimes: { newest: body.values[0]?.datetime ?? null },
          live: true,
        },
      };
    } catch (e) {
      return { error: `network error: ${(e as Error).message}`, status: 502 };
    }
  }
}

function tdErrorMessage(body: any, status: number): string {
  if (typeof body?.message === "string" && body.message) return `Twelve Data: ${body.message} (code ${body.code ?? status})`;
  return `Twelve Data HTTP ${status}`;
}

interface TdRow { datetime: string; open: string; high: string; low: string; close: string; volume?: string }

/**
 * Convert TD rows (we requested order=asc) into canonical candles using the
 * ORDERED sequence, not the datetime strings: times are reconstructed as
 * `now - (n-1-i) * interval` anchored to fetch time because provider datetimes
 * carry no timezone and must not be trusted as absolute clocks.
 */
function tdValuesToCandles(rows: TdRow[], timeframe: Timeframe): { candles: { time: number; open: number; high: number; low: number; close: number }[] } | { error: string } {
  const intervalMs = TF_SECONDS[timeframe] * 1000;
  const anchor = Date.now();
  const start = anchor - (rows.length - 1) * intervalMs;
  const out = rows.map((r, i) => ({
    time: start + i * intervalMs,
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    ...(r.volume != null && r.volume !== "" ? { volume: Number(r.volume) } : {}),
  }));
  for (const c of out) {
    if (![c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v))) {
      return { error: "non-numeric OHLC in provider response" };
    }
  }
  return { candles: out };
}

// ---------------------------------------------------------------- OTCharts

const OT_TF: Record<Timeframe, number> = { M1: 60, M5: 300 };

export class OtchartsProvider implements CandleProvider {
  id = "otcharts";
  label = "OTCharts (authorized Pocket Option OTC feed)";
  constructor(private apiKey: string | undefined, private fetchFn: typeof fetch = ((...a) => globalThis.fetch(...a)) as typeof fetch) {}

  serves(market: "NORMAL" | "OTC", assetId: string): boolean {
    return market === "OTC" && assetId.endsWith("_otc");
  }

  async fetchCandles(ctx: ProviderFetch): Promise<ProviderResult> {
    if (!this.apiKey) return { error: "OTCHARTS_API_KEY not configured — OTC LIVE DATA UNAVAILABLE", status: 503 };
    const url = `https://otcharts.com/v1/candles?venue=otc&symbol=${encodeURIComponent(ctx.assetId)}&tf=${OT_TF[ctx.timeframe]}&limit=${ctx.outputSize}`;
    try {
      const res = await this.fetchFn(url, { headers: { authorization: `Bearer ${this.apiKey}`, accept: "application/json" } });
      const body: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { error: otErrorMessage(body, res.status), status: res.status };
      }
      if (!Array.isArray(body) || body.length === 0) {
        return { error: "provider returned no candles", status: 502 };
      }
      const rows = body as { time: number; open: number; high: number; low: number; close: number }[];
      const candles = rows
        .map((r) => ({ time: Number(r.time) * 1000, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close) }))
        .sort((a, b) => a.time - b.time);
      for (const c of candles) {
        if (![c.time, c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v))) {
          return { error: "non-numeric OHLC in provider response", status: 502 };
        }
      }
      return {
        sourced: {
          market: "OTC",
          assetId: ctx.assetId,
          timeframe: ctx.timeframe,
          candles,
          provider: this.id,
          providerLabel: this.label,
          fetchedAt: Date.now(),
          providerTimes: { newest: String(rows[rows.length - 1]?.time ?? "") || null },
          live: true,
        },
      };
    } catch (e) {
      return { error: `network error: ${(e as Error).message}`, status: 502 };
    }
  }
}

function otErrorMessage(body: any, status: number): string {
  if (typeof body?.error === "string" && body.error) return `OTCharts: ${body.error}`;
  return `OTCharts HTTP ${status}`;
}

// ---------------------------------------------------------------- registry

export function buildProviders(env: { TWELVEDATA_API_KEY?: string; OTCHARTS_API_KEY?: string }, fetchFn: typeof fetch = ((...a) => globalThis.fetch(...a)) as typeof fetch): CandleProvider[] {
  return [
    new TwelveDataProvider(env.TWELVEDATA_API_KEY, fetchFn),
    new OtchartsProvider(env.OTCHARTS_API_KEY, fetchFn),
  ];
}

export function findProvider(providers: CandleProvider[], market: "NORMAL" | "OTC", assetId: string): CandleProvider | undefined {
  return providers.find((p) => p.serves(market, assetId));
}

export const PROVIDER_DOC = {
  twelvedata: { docs: "https://twelvedata.com/docs", free: "800 credits/day, 8/min (Basic plan) — 1 credit per symbol request" },
  otcharts: { docs: "https://otcharts.com/pocket-option-api", free: "200 requests first month (free tier: 1 book, 5 instruments, REST only)" },
};
