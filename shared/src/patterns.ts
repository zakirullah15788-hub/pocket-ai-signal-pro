/**
 * Candlestick pattern recognition (single and two-bar) on the most recent bars.
 * Returns human-readable findings used by the engine's price-action score and
 * printed verbatim into the signal card.
 */
import type { Candle } from "./types";

export interface PatternHit {
  idx: number; // index in the candle array
  name: string;
  bias: "bull" | "bear" | "neutral";
  detail: string;
}

const body = (c: Candle) => Math.abs(c.close - c.open);
const range = (c: Candle) => c.high - c.low;
const upper = (c: Candle) => c.high - Math.max(c.open, c.close);
const lower = (c: Candle) => Math.min(c.open, c.close) - c.low;
const bull = (c: Candle) => c.close > c.open;

export function detectPatterns(candles: Candle[], lookback = 12): PatternHit[] {
  const hits: PatternHit[] = [];
  const n = candles.length;
  if (n < 3) return hits;
  const from = Math.max(1, n - lookback);
  for (let i = from; i < n; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const r = range(c) || 1e-9;
    const b = body(c);

    // --- single-bar ---
    if (b / r >= 0.7 && upper(c) / r < 0.1 && lower(c) / r < 0.1) {
      hits.push({ idx: i, name: "Marubozu", bias: bull(c) ? "bull" : "bear", detail: `full-bodied ${bull(c) ? "up" : "down"} bar` });
    }
    if (lower(c) / r >= 2 * b && upper(c) <= b && lower(c) > 0) {
      hits.push({ idx: i, name: "Hammer", bias: "bull", detail: "long lower wick rejection" });
    }
    if (upper(c) / r >= 2 * b && lower(c) <= b && upper(c) > 0) {
      hits.push({ idx: i, name: "Shooting Star", bias: "bear", detail: "long upper wick rejection" });
    }
    if (b / r < 0.1) {
      hits.push({ idx: i, name: "Doji", bias: "neutral", detail: "indecision bar" });
    }

    // --- two-bar ---
    if (i >= 2) {
      const p2 = candles[i - 2];
      if (bull(prev) && !bull(c) && c.close <= p2.open && c.open >= prev.close && b > 0) {
        hits.push({ idx: i, name: "Bearish Engulfing", bias: "bear", detail: "candle engulfs prior body" });
      }
      if (!bull(prev) && bull(c) && c.close >= p2.open && c.open <= prev.close && b > 0) {
        hits.push({ idx: i, name: "Bullish Engulfing", bias: "bull", detail: "candle engulfs prior body" });
      }
      if (bull(prev) && bull(c) && c.close > prev.close && c.open < prev.close && prev.close > p2.close) {
        hits.push({ idx: i, name: "Two-bar thrust up", bias: "bull", detail: "consecutive higher closes" });
      }
      if (!bull(prev) && !bull(c) && c.close < prev.close && c.open > prev.close && prev.close < p2.close) {
        hits.push({ idx: i, name: "Two-bar thrust down", bias: "bear", detail: "consecutive lower closes" });
      }
    }
  }
  return hits;
}

/** Most recent pattern summary line for the signal card. */
export function recentPatternText(hits: PatternHit[], n: number): string {
  const recent = hits.filter((h) => h.idx >= n - 3).slice(-3);
  if (!recent.length) return "no significant pattern on last 3 bars";
  return recent.map((h) => `${h.name} (${h.bias})`).join(", ");
}
