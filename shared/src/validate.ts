/**
 * Candle validation — applied to every provider response before it may feed the engine.
 * Rejects: non-numeric fields, zero/negative-range bars, non-strictly-ascending times,
 * unrealistic gaps, out-of-sequence OHLC (high must dominate), and too-short history.
 */
import type { Candle, CandleValidation } from "./types";
import { TF_SECONDS } from "./types";

export const MIN_CANDLES = 60;

export function validateCandles(
  raw: Candle[],
  timeframe: "M1" | "M5",
  opts: { minCandles?: number; maxGapBars?: number } = {},
): CandleValidation {
  const min = opts.minCandles ?? MIN_CANDLES;
  const maxGapBars = opts.maxGapBars ?? 4;
  const reasons: string[] = [];
  const n = raw.length;

  if (!Array.isArray(raw)) return { ok: false, candleCount: 0, reasons: ["candles not an array"], newestCandleTime: null, coveredMs: null };
  if (n < min) reasons.push(`insufficient history: ${n} candles < ${min} required`);

  const badNumeric: number[] = [];
  const badRange: number[] = [];
  const badSeq: number[] = [];
  const badTime: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = raw[i];
    if (
      !c || typeof c.time !== "number" || !Number.isFinite(c.time) ||
      ![c.open, c.high, c.low, c.close].every((v) => typeof v === "number" && Number.isFinite(v))
    ) { badNumeric.push(i); continue; }
    if (c.high < c.low || c.close > c.high + 1e-9 || c.close < c.low - 1e-9 || c.open > c.high + 1e-9 || c.open < c.low - 1e-9) badRange.push(i);
    if (c.high - c.low <= 0) badRange.push(i);
    if (c.time <= 0) badTime.push(i);
    if (i > 0 && raw[i].time <= raw[i - 1].time) badSeq.push(i);
  }
  if (badNumeric.length) reasons.push(`${badNumeric.length} malformed candles (index ${badNumeric[0]})`);
  if (badRange.length) reasons.push(`${badRange.length} invalid OHLC (index ${badRange[0]})`);
  if (badSeq.length) reasons.push(`candle times not strictly ascending (first at index ${badSeq[0]})`);
  if (badTime.length) reasons.push(`${badTime.length} invalid epoch times`);

  let newestCandleTime: number | null = null;
  let coveredMs: number | null = null;
  if (n >= 2) {
    const intervalMs = TF_SECONDS[timeframe] * 1000;
    let worstGapBars = 0;
    let worstGapIdx = -1;
    for (let i = 1; i < n; i++) {
      const dt = raw[i].time - raw[i - 1].time;
      const bars = Math.round(dt / intervalMs);
      if (bars > maxGapBars) { if (worstGapIdx === -1) worstGapIdx = i; worstGapBars = Math.max(worstGapBars, bars); }
    }
    if (worstGapIdx >= 0) reasons.push(`history gap of ${worstGapBars} bars at index ${worstGapIdx} (> ${maxGapBars} allowed)`);
    newestCandleTime = raw[n - 1].time;
    coveredMs = raw[n - 1].time - raw[0].time;
  }

  return { ok: reasons.length === 0, candleCount: n, reasons, newestCandleTime, coveredMs };
}

/** Freshness gate anchored to FETCH time (provider datetimes are timezone-free and untrusted). */
export function freshness(fetchedAt: number, now: number, maxSeconds: number): { fresh: boolean; secondsSinceFetch: number; detail: string } {
  const s = Math.max(0, Math.round((now - fetchedAt) / 1000));
  const fresh = s <= maxSeconds;
  return { fresh, secondsSinceFetch: s, detail: fresh ? `fresh (fetched ${s}s ago)` : `stale (${s}s since fetch — limit ${maxSeconds}s)` };
}
