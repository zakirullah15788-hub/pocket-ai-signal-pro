/** Test-only candle fixtures. Clearly labelled: NEVER used in production paths. */
import type { Candle } from "../../shared/src/types";

export function synthTrend(count: number, opts: { drift: number; noise?: number; start?: number; intervalMs?: number; startTime?: number }): Candle[] {
  const { drift, noise = 0.0002, start = 1.1000, intervalMs = 60_000, startTime = 1_700_000_000_000 } = opts;
  const out: Candle[] = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    const time = startTime + i * intervalMs;
    const wick = noise * (0.5 + Math.sin(i * 3.7) * 0.5);
    const open = price;
    const close = price + drift + (Math.sin(i * 1.3) * noise) / 4;
    out.push({
      time,
      open,
      high: Math.max(open, close) + wick,
      low: Math.min(open, close) - wick,
      close,
    });
    price = close;
  }
  return out;
}

/**
 * Trending zigzag: rising legs of `legUp` bars at `upDrift`/bar separated by
 * pullbacks of `legDn` bars at `pullback`/bar (pullback < upDrift). Produces
 * clean fractal swings (HH/HL) that structure analysis can label deterministically.
 */
export function synthZigzag(count: number, opts: { upDrift?: number; pullback?: number; legUp?: number; legDn?: number; wick?: number; start?: number; intervalMs?: number; startTime?: number; dir?: "up" | "down" }): Candle[] {
  const { upDrift = 0.00045, pullback = 0.00018, legUp = 8, legDn = 5, wick = 0.00006, start = 1.1000, intervalMs = 60_000, startTime = 1_700_000_000_000, dir = "up" } = opts;
  const out: Candle[] = [];
  let price = start;
  let leg = 0; // position within current leg
  let rising = true;
  for (let i = 0; i < count; i++) {
    const step = (rising ? (dir === "up" ? upDrift : -upDrift) : (dir === "up" ? -pullback : pullback));
    const open = price;
    const close = price + step;
    const hi = Math.max(open, close) + wick * (0.5 + Math.sin(i * 2.1) * 0.5);
    const lo = Math.min(open, close) - wick * (0.5 + Math.cos(i * 1.7) * 0.5);
    out.push({ time: startTime + i * intervalMs, open, high: hi, low: lo, close });
    price = close;
    if (rising) { if (++leg >= legUp) { rising = false; leg = 0; } }
    else { if (++leg >= legDn) { rising = true; leg = 0; } }
  }
  return out;
}

export function synthRange(count: number, opts: { lo: number; hi: number; intervalMs?: number; startTime?: number }): Candle[] {
  const { lo, hi, intervalMs = 60_000, startTime = 1_700_000_000_000 } = opts;
  const out: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const t = startTime + i * intervalMs;
    const mid = (lo + hi) / 2 + Math.sin(i / 2.5) * (hi - lo) * 0.35;
    const open = mid + Math.cos(i / 1.7) * (hi - lo) * 0.05;
    const close = mid - Math.cos(i / 1.7) * (hi - lo) * 0.05;
    out.push({ time: t, open, high: Math.max(open, close) + (hi - lo) * 0.02, low: Math.min(open, close) - (hi - lo) * 0.02, close });
  }
  return out;
}

/** Real-world shape: EUR/USD style quotes with 5-decimal prices. */
export const REALISTIC_PRICE = { start: 1.0865, noise: 0.00015, drift: 0.00003 };
