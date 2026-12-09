/**
 * POCKET AI SIGNAL PRO — shared core types.
 * Imported by the Cloudflare Worker (authoritative engine) and the frontend (rendering types only).
 * All timestamps exchanged over the wire are epoch milliseconds (UTC).
 * Provider `datetime` strings are kept verbatim for display but are NEVER trusted
 * as an absolute clock (forex feeds carry no timezone) — freshness is anchored to fetch time.
 */

export type MarketType = "NORMAL" | "OTC";
export type Timeframe = "M1" | "M5";
export type Direction = "BUY" | "SELL" | "WAIT";

/** Interval seconds for each timeframe. */
export const TF_SECONDS: Record<Timeframe, number> = { M1: 60, M5: 300 };

/** Canonical candle used across the whole engine. `time` = candle OPEN time in epoch ms. */
export interface Candle {
  time: number; // epoch ms, candle open
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** Result of validating a candle array before it may feed the engine. */
export interface CandleValidation {
  ok: boolean;
  candleCount: number;
  reasons: string[]; // human-readable failure reasons (empty when ok)
  newestCandleTime: number | null;
  coveredMs: number | null; // span from oldest to newest candle
}

/** Verdict of the data-freshness gate (anchored to fetch wall-clock). */
export interface FreshnessVerdict {
  fresh: boolean;
  secondsSinceFetch: number;
  detail: string; // e.g. "fresh (fetched 12s ago)" / "stale (141s since fetch)"
}

/** A provider response that has passed candle validation. */
export interface SourcedCandles {
  market: MarketType;
  assetId: string; // canonical id, e.g. "EURUSD" or "EURUSD_otc"
  timeframe: Timeframe;
  candles: Candle[]; // oldest → newest
  provider: string; // e.g. "twelvedata" | "otcharts"
  providerLabel: string; // human name for UI
  fetchedAt: number; // epoch ms — anchor for freshness
  providerTimes: { newest: string | null }; // verbatim provider datetime of newest candle (display only)
  live: boolean; // provider documents this feed as live/real-time
}

export interface AssetInfo {
  id: string; // canonical id used in API calls
  symbol: string; // display symbol e.g. "EUR/USD" / "EUR/USD (OTC)"
  name: string;
  market: MarketType;
  provider: string; // provider id that serves it
  /** true = we verified the provider serves this symbol on the applicable tier. */
  verified: boolean;
  note?: string; // e.g. "free-tier availability unconfirmed — verify after adding your key"
}

export type ProviderStatus = "unconfigured" | "ok" | "error" | "absent";

export interface ProviderHealth {
  id: string;
  label: string;
  status: ProviderStatus;
  detail: string; // e.g. "402 from provider on XAU/USD — not on Basic plan"
  lastSuccessAt: number | null;
  lastErrorAt: number | null;
}

/** Full §6 signal format. Every field is always present. */
export interface Signal {
  asset: string;
  marketType: MarketType;
  direction: Direction;
  entryReferencePrice: number | null; // latest close at analysis time
  signalTime: number; // epoch ms
  timeframe: Timeframe;
  suggestedExpiry: string; // e.g. "1–2 minutes (M1)"
  confidenceScore: number; // 0-100 transparent technical score
  trend: string; // e.g. "bullish (HH/HL)"
  rsi: number | null;
  emaStatus: string; // e.g. "9>21>50 aligned bullish"
  macdStatus: string; // e.g. "histogram expanding above zero"
  marketStructure: string; // e.g. "bullish BOS above prior HH"
  support: number | null;
  resistance: number | null;
  reasonForSignal: string; // weighted component breakdown
  invalidationCondition: string;
  dataProvider: string;
  dataFreshness: string;
}

/** What the analyze endpoint returns. `signal` is always present; the rest are optional layers. */
export interface AnalyzeResponse {
  signal: Signal;
  candles?: Candle[]; // validated series (chart rendering)
  indicators?: {
    ema9: number[];
    ema21: number[];
    ema50: number[];
    rsi14: number[];
    macd: { macd: number[]; signal: number[]; histogram: number[] };
    bollinger: { upper: number[]; middle: number[]; lower: number[] };
    atr14: number[];
    times: number[]; // aligned with the arrays (oldest → newest)
  };
  zones?: {
    support: number[];
    resistance: number[];
    fairValueGaps: { from: number; to: number; startIdx: number; endIdx: number; bias: "bull" | "bear" }[];
    supplyZones: { low: number; high: number; startIdx: number }[];
    demandZones: { low: number; high: number; startIdx: number }[];
  };
  events?: { idx: number; kind: "BOS" | "CHoCH" | "SWEEP"; bias: "bull" | "bear"; detail: string }[];
  aiNarration?: { text: string; model: string } | null; // null when GRSAI absent/failed — TA still authoritative
  telegram?: { sent: boolean; error?: string } | null;
  blockedBy?: { filter: string; reason: string }[]; // filters that suppressed an actionable signal into WAIT
}

/** Client → server analyze request. */
export interface AnalyzeRequest {
  market: MarketType;
  asset: string; // canonical asset id
  timeframe: Timeframe;
  minConfidence?: number; // 50..85, server clamps
  notifyWait?: boolean; // send Telegram WAIT updates for this client
}

export interface HistoryEntry {
  key: string; // `${market}:${asset}:${tf}:${candleTime}` dedupe key
  signal: Signal;
  aiNarrationModel?: string | null;
}

export interface HealthResponse {
  app: string;
  time: number;
  providers: ProviderHealth[];
  ai: ProviderHealth; // GRSAI
  telegram: ProviderHealth;
  state: "memory" | "kv"; // where cooldowns/history live
  usage?: { twelvedataCreditsToday?: number; budgetCap?: number; otchartsRequestsThisMonth?: number };
}
