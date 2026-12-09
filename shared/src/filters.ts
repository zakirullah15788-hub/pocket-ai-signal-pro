/**
 * §8 signal filters. Applied AFTER the engine produces a candidate direction.
 * Any filter trip demotes the signal to WAIT with the filter reason attached
 * (surfaced in `blockedBy`), so the UI can explain exactly why no actionable
 * signal was issued. Filters are server-authoritative; the client can only
 * raise the confidence bar, never lower it.
 */
import type { Candle, Direction, Timeframe } from "./types";
import type { EngineResult } from "./engine";
import type { CandleValidation, FreshnessVerdict } from "./types";

export interface FilterState {
  minConfidence: number; // 0..100
  minCandles: number;
  cooldownMs: number; // per asset+timeframe
  trendFilter: boolean; // require structure trend to agree with candidate
  freshnessMaxSeconds: number;
  minAtrRatio: number; // volatility floor: ATR / price — rejects dead tape
  maxAtrRatio: number; // volatility ceiling: rejects chaotic tape
  duplicateWindowMs: number; // one signal per asset/tf/candle
}

export interface FilterTrip {
  filter: string;
  reason: string;
}

export interface FilterInput {
  state: FilterState;
  validation: CandleValidation;
  freshness: FreshnessVerdict;
  engine: EngineResult;
  candles: Candle[];
  timeframe: Timeframe;
  asset: string;
  /** last emitted actionable signal for this asset+tf, if any */
  lastSignal: { direction: Direction; time: number; candleTime: number } | null;
  now: number;
  currentCandleTime: number; // open time of newest candle
}

export interface FilterOutput {
  allowed: boolean;
  direction: Direction; // original or WAIT
  trips: FilterTrip[];
}

export function applyFilters(input: FilterInput): FilterOutput {
  const { state, validation, freshness, engine, candles, timeframe, asset, lastSignal, now, currentCandleTime } = input;
  const trips: FilterTrip[] = [];
  const atr = engineAtr(input);
  const lastClose = candles[candles.length - 1].close;

  // 1) data quality
  if (!validation.ok) trips.push({ filter: "candle validation", reason: validation.reasons.join("; ") });
  if (!freshness.fresh) trips.push({ filter: "data freshness", reason: freshness.detail });

  // 2) history depth
  if (validation.candleCount < state.minCandles) trips.push({ filter: "min candles", reason: `${validation.candleCount} < ${state.minCandles}` });

  // 3) confidence threshold
  if (engine.direction !== "WAIT" && engine.score < state.minConfidence)
    trips.push({ filter: "min confidence", reason: `score ${engine.score} < threshold ${state.minConfidence}` });

  // 4) trend agreement (structure trend must match an actionable candidate)
  if (state.trendFilter && engine.direction !== "WAIT") {
    const trendBull = engine.marketStructure.includes("bullish") || engine.marketStructure.includes("BOS bull");
    const trendBear = engine.marketStructure.includes("bearish") || engine.marketStructure.includes("BOS bear");
    if (engine.direction === "BUY" && !trendBull) trips.push({ filter: "trend filter", reason: `structure ${engine.marketStructure} does not support BUY` });
    if (engine.direction === "SELL" && !trendBear) trips.push({ filter: "trend filter", reason: `structure ${engine.marketStructure} does not support SELL` });
  }

  // 5) volatility corridor (ATR / price)
  if (atr != null && lastClose > 0) {
    const ratio = atr / lastClose;
    if (ratio < state.minAtrRatio) trips.push({ filter: "volatility floor", reason: `ATR/price ${(ratio * 100).toFixed(3)}% < ${(state.minAtrRatio * 100).toFixed(3)}% — tape too quiet` });
    if (ratio > state.maxAtrRatio) trips.push({ filter: "volatility ceiling", reason: `ATR/price ${(ratio * 100).toFixed(3)}% > ${(state.maxAtrRatio * 100).toFixed(3)}% — tape too chaotic` });
  }

  // 6) duplicate / cooldown (only for actionable candidates)
  if (engine.direction !== "WAIT" && lastSignal) {
    if (now - lastSignal.time < state.cooldownMs)
      trips.push({ filter: "cooldown", reason: `${Math.round((state.cooldownMs - (now - lastSignal.time)) / 1000)}s of cooldown remain` });
    if (lastSignal.candleTime === currentCandleTime && lastSignal.direction === engine.direction)
      trips.push({ filter: "duplicate", reason: `signal already emitted for this ${timeframe} candle` });
  }

  return { allowed: trips.length === 0, direction: trips.length ? "WAIT" : engine.direction, trips };
}

function engineAtr(input: FilterInput): number | null {
  const snap = input.engine.snapshot as { atr?: number | null };
  return snap.atr ?? null;
}
