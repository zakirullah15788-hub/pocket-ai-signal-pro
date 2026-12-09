/**
 * Analysis pipeline: validated candles → freshness gate → engine → §8 filters
 * → §6 signal. Used identically by the worker (authoritative) and unit tests.
 */
import type { Candle, Direction, MarketType, Signal, Timeframe } from "./types";
import { computeIndicators } from "./indicators";
import { runEngine, buildSignal } from "./engine";
import { applyFilters, type FilterState, type FilterTrip } from "./filters";
import { validateCandles, freshness, MIN_CANDLES } from "./validate";

export interface PipelineInput {
  market: MarketType;
  asset: string;
  timeframe: Timeframe;
  candles: Candle[];
  fetchedAt: number;
  now: number;
  providerLabel: string;
  minConfidence: number;
  filterState: Partial<FilterState> | null;
  lastSignal: { direction: Direction; time: number; candleTime: number } | null;
  maxFreshSeconds?: number;
}

export interface PipelineOutput {
  signal: Signal;
  blockedBy: FilterTrip[];
  indicators: ReturnType<typeof computeIndicators>;
  engine: ReturnType<typeof runEngine>;
}

export function runPipeline(input: PipelineInput): PipelineOutput {
  const { market, asset, timeframe, candles, fetchedAt, now, providerLabel } = input;
  const minConfidence = clampConfidence(input.minConfidence ?? 65);
  const stateDefaults: FilterState = {
    minConfidence,
    minCandles: MIN_CANDLES,
    cooldownMs: 90_000,
    trendFilter: true,
    freshnessMaxSeconds: 120,
    minAtrRatio: 0.0002,
    maxAtrRatio: 0.02,
    duplicateWindowMs: TF_MS[timeframe],
  };
  const state = { ...stateDefaults, ...(input.filterState ?? {}) };
  const maxFresh = input.maxFreshSeconds ?? state.freshnessMaxSeconds;

  const validation = validateCandles(candles, timeframe, { minCandles: state.minCandles });
  const fresh = freshness(fetchedAt, now, maxFresh);
  const engine = runEngine({ candles, timeframe, minConfidence });

  const currentCandleTime = candles.length ? candles[candles.length - 1].time : 0;
  const filtered = applyFilters({
    state, validation, freshness: fresh, engine, candles, timeframe, asset,
    lastSignal: input.lastSignal, now, currentCandleTime,
  });

  const finalDirection = filtered.direction;
  const entryRef = candles.length ? candles[candles.length - 1].close : null;
  const er = { ...engine, direction: finalDirection };
  const signal = buildSignal({ ...er, direction: finalDirection, score: finalDirection === "WAIT" ? Math.max(engine.score, 0) : engine.score } as typeof engine, {
    asset, market, timeframe, providerLabel, fetchedAt, now, entryRef,
  });

  return {
    signal: {
      ...signal,
      reasonForSignal: finalDirection === "WAIT"
        ? `WAIT — ${filtered.trips.map((t) => `${t.filter}: ${t.reason}`).join("; ")}`
        : signal.reasonForSignal,
      confidenceScore: finalDirection === "WAIT" ? 0 : signal.confidenceScore,
    },
    blockedBy: filtered.trips,
    indicators: computeIndicators(candles),
    engine,
  };
}

export function clampConfidence(v: number): number {
  if (!Number.isFinite(v)) return 65;
  return Math.min(85, Math.max(50, Math.round(v)));
}

export const TF_MS: Record<Timeframe, number> = { M1: 60_000, M5: 300_000 };
