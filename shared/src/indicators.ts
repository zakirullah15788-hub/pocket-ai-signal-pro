/**
 * Technical indicators — pure functions over oldest→newest arrays.
 * Values align index-for-index with the input candles; leading warmup entries
 * are null-free: arrays are padded with the first computable value so chart
 * rendering and scoring can share one coordinate space. Each function returns
 * a short human label for the signal card and the chart legend.
 */
import type { Candle } from "./types";

export interface IndicatorSnapshot {
  ema9: number[];
  ema21: number[];
  ema50: number[];
  rsi14: number[];
  macd: { macd: number[]; signal: number[]; histogram: number[] };
  bollinger: { upper: number[]; middle: number[]; lower: number[] };
  atr14: number[];
  times: number[];
}

/** Classic EMA seeded with the first close. */
export function ema(values: number[], period: number): number[] {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
  return out;
}

/**
 * Wilder's RSI. Series start undefined until `period` full changes exist;
 * padded to full length with 50 (neutral) so downstream code never sees holes.
 */
export function rsi(closes: number[], period = 14): number[] {
  const n = closes.length;
  if (!n) return [];
  const out = new Array<number>(n).fill(50);
  if (n < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiFrom(avgGain, avgLoss);
  for (let i = period + 1; i < n; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = rsiFrom(avgGain, avgLoss);
  }
  return out;
}

/** Wilder RSI value: flat tape (no gains, no losses) is neutral 50, not 100. */
function rsiFrom(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/** MACD 12/26/9. Padded with the first computable value. */
export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9): { macd: number[]; signal: number[]; histogram: number[] } {
  const eFast = ema(closes, fast);
  const eSlow = ema(closes, slow);
  const line = closes.map((_, i) => eFast[i] - eSlow[i]);
  const sig = ema(line, signalPeriod);
  const hist = line.map((v, i) => v - sig[i]);
  return { macd: line, signal: sig, histogram: hist };
}

/** Bollinger 20/2. */
export function bollinger(closes: number[], period = 20, mult = 2): { upper: number[]; middle: number[]; lower: number[] } {
  const n = closes.length;
  const mid: number[] = [];
  const up: number[] = [];
  const lo: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += closes[i];
    if (i >= period) sum -= closes[i - period];
    const window = Math.min(i + 1, period);
    const mean = sum / window;
    let variance = 0;
    for (let j = i - window + 1; j <= i; j++) variance += (closes[j] - mean) ** 2;
    const sd = Math.sqrt(variance / window);
    mid.push(mean);
    up.push(mean + mult * sd);
    lo.push(mean - mult * sd);
  }
  return { upper: up, middle: mid, lower: lo };
}

/** Wilder ATR14. First ATR = mean TR of first 14 candles. */
export function atr(candles: Candle[], period = 14): number[] {
  const n = candles.length;
  const out = new Array<number>(n).fill(0);
  if (!n) return out;
  const tr = (i: number): number => {
    if (i === 0) return candles[0].high - candles[0].low;
    const c = candles[i - 1].close;
    return Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - c), Math.abs(candles[i].low - c));
  };
  if (n < period + 1) {
    let s = 0;
    for (let i = 0; i < n; i++) { s += tr(i); out[i] = s / (i + 1); }
    return out;
  }
  let acc = 0;
  for (let i = 0; i < period; i++) acc += tr(i);
  out[period - 1] = acc / period;
  for (let i = period; i < n; i++) out[i] = (out[i - 1] * (period - 1) + tr(i)) / period;
  return out;
}

/** Compute the full indicator snapshot aligned to the candle array. */
export function computeIndicators(candles: Candle[]): IndicatorSnapshot {
  const closes = candles.map((c) => c.close);
  return {
    ema9: ema(closes, 9),
    ema21: ema(closes, 21),
    ema50: ema(closes, 50),
    rsi14: rsi(closes, 14),
    macd: macd(closes),
    bollinger: bollinger(closes),
    atr14: atr(candles, 14),
    times: candles.map((c) => c.time),
  };
}

/** Round to p decimals, keep null passthrough. */
export function round(v: number | null | undefined, p = 5): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Number(v.toFixed(p));
}
