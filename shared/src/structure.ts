/**
 * Market structure: swing highs/lows, S/R levels, BOS, CHoCH, liquidity sweeps,
 * FVGs and supply/demand zones — all derived from verified candles only.
 */
import type { Candle } from "./types";
import type { PatternHit } from "./patterns";

export interface SwingPoint { idx: number; price: number; kind: "high" | "low"; }
export interface StructureEvent { idx: number; kind: "BOS" | "CHoCH" | "SWEEP"; bias: "bull" | "bear"; detail: string; }
export interface FvgZone { from: number; to: number; startIdx: number; endIdx: number; bias: "bull" | "bear"; }
export interface Zone { low: number; high: number; startIdx: number; bias: "bull" | "bear"; }

/** Swing detection: fractal with `strength` bars on each side. */
export function findSwings(candles: Candle[], strength = 2): SwingPoint[] {
  const out: SwingPoint[] = [];
  for (let i = strength; i < candles.length - strength; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - strength; j <= i + strength; j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) out.push({ idx: i, price: candles[i].high, kind: "high" });
    if (isLow) out.push({ idx: i, price: candles[i].low, kind: "low" });
  }
  return out;
}

/** Cluster swing prices (tolerance in price units) into level lines. */
export function clusterLevels(swings: SwingPoint[], tolerance: number): { price: number; touches: number }[] {
  const sorted = [...swings].sort((a, b) => a.price - b.price);
  const levels: { price: number; touches: number }[] = [];
  for (const s of sorted) {
    const last = levels[levels.length - 1];
    if (last && Math.abs(s.price - last.price) <= tolerance) {
      last.price = (last.price * last.touches + s.price) / (last.touches + 1);
      last.touches++;
    } else {
      levels.push({ price: s.price, touches: 1 });
    }
  }
  return levels;
}

/** Nearest level below / above the last close, from clustered swing highs & lows. */
export function supportResistance(candles: Candle[]) {
  const last = candles[candles.length - 1].close;
  const swings = findSwings(candles, 2);
  const recent = swings.filter((s) => s.idx >= candles.length - 80);
  const tol = Math.max(1e-9, (candles[candles.length - 1].high - candles[candles.length - 1].low) * 1.5 || 1e-9);
  const levels = clusterLevels(recent.length ? recent : swings, tol);
  const below = levels.filter((l) => l.price < last).sort((a, b) => b.price - a.price);
  const above = levels.filter((l) => l.price > last).sort((a, b) => a.price - b.price);
  return {
    swings,
    support: below[0]?.price ?? null,
    resistance: above[0]?.price ?? null,
    supportLevels: below.slice(0, 3).map((l) => l.price),
    resistanceLevels: above.slice(0, 3).map((l) => l.price),
  };
}

/**
 * Trend & structure events. Walks swings in order, tracks the last confirmed
 * high/low, and flags BOS / CHoCH / liquidity sweeps as price closes through levels.
 */
export function analyzeStructure(candles: Candle[]): { events: StructureEvent[]; trend: "bullish" | "bearish" | "sideways"; label: string } {
  const events: StructureEvent[] = [];
  const swings = findSwings(candles, 2);
  if (swings.length < 3) return { events, trend: "sideways", label: "insufficient swings" };
  const highs = swings.filter((s) => s.kind === "high");
  const lows = swings.filter((s) => s.kind === "low");
  const lastH = highs[highs.length - 1];
  const lastL = lows[lows.length - 1];

  let bias: "bull" | "bear" | null = null;
  let refHigh: number | null = null;
  let refLow: number | null = null;
  const confirmed: typeof swings = [];
  const pushEvent = (e: StructureEvent) => { if (events.length < 32) events.push(e); };

  for (let i = 0; i < candles.length; i++) {
    // a swing becomes actionable after its right-side bars exist
    for (const s of swings) {
      if (s.idx + 2 === i && !confirmed.includes(s)) {
        confirmed.push(s);
        if (s.kind === "high") refHigh = s.price;
        else refLow = s.price;
      }
    }
    const c = candles[i];
    if (refHigh != null && c.close > refHigh && (lastH == null || i <= lastH.idx + 2)) {
      if (bias === "bear") pushEvent({ idx: i, kind: "CHoCH", bias: "bull", detail: `close above swing high ${refHigh.toFixed(5)}` });
      else if (bias === "bull") pushEvent({ idx: i, kind: "BOS", bias: "bull", detail: `break above swing high ${refHigh.toFixed(5)}` });
      else pushEvent({ idx: i, kind: "BOS", bias: "bull", detail: `break above swing high ${refHigh.toFixed(5)}` });
      bias = "bull";
      refHigh = null;
    }
    if (refLow != null && c.close < refLow && (lastL == null || i <= lastL.idx + 2)) {
      if (bias === "bull") pushEvent({ idx: i, kind: "CHoCH", bias: "bear", detail: `close below swing low ${refLow.toFixed(5)}` });
      else pushEvent({ idx: i, kind: "BOS", bias: "bear", detail: `break below swing low ${refLow.toFixed(5)}` });
      bias = "bear";
      refLow = null;
    }
    // liquidity sweep: wick takes a prior extreme but the body closes back inside
    if (refHigh != null && c.high > refHigh && c.close < refHigh) pushEvent({ idx: i, kind: "SWEEP", bias: "bear", detail: `swept above ${refHigh.toFixed(5)} then closed back below` });
    if (refLow != null && c.low < refLow && c.close > refLow) pushEvent({ idx: i, kind: "SWEEP", bias: "bull", detail: `swept below ${refLow.toFixed(5)} then closed back above` });
  }

  const hh = highs.length >= 2 && highs[highs.length - 1].price > highs[highs.length - 2].price;
  const hl = lows.length >= 2 && lows[lows.length - 1].price > lows[lows.length - 2].price;
  const lh = highs.length >= 2 && highs[highs.length - 1].price < highs[highs.length - 2].price;
  const ll = lows.length >= 2 && lows[lows.length - 1].price < lows[lows.length - 2].price;

  let trend: "bullish" | "bearish" | "sideways";
  let label: string;
  if (hh && hl) { trend = "bullish"; label = "bullish (HH/HL)"; }
  else if (lh && ll) { trend = "bearish"; label = "bearish (LH/LL)"; }
  else if (hh && ll) { trend = "sideways"; label = "expanding range (HH & LL)"; }
  else if (lh && hl) { trend = "sideways"; label = "contracting range (LH & HL)"; }
  else { trend = "sideways"; label = "mixed swings"; }

  // event on the latest bar demotes a conflicting historical trend
  const lastEvent = events[events.length - 1];
  if (lastEvent && candles.length - lastEvent.idx <= 3 && lastEvent.kind === "CHoCH") {
    trend = lastEvent.bias === "bull" ? "bullish" : "bearish";
    label += " — recent CHoCH";
  }
  return { events, trend, label };
}

/** Fair Value Gaps: three-bar imbalance leaving an unfilled gap. */
export function findFvgs(candles: Candle[], maxAge = 80): FvgZone[] {
  const out: FvgZone[] = [];
  const n = candles.length;
  for (let i = Math.max(2, n - maxAge); i < n; i++) {
    const a = candles[i - 2];
    const c = candles[i];
    if (c.low > a.high) {
      const gap = { from: a.high, to: c.low, startIdx: i - 1, endIdx: i, bias: "bull" as const };
      if (gap.to - gap.from > 1e-9) out.push(gap);
    }
    if (c.high < a.low) {
      const gap = { from: c.high, to: a.low, startIdx: i - 1, endIdx: i, bias: "bear" as const };
      if (gap.to - gap.from > 1e-9) out.push(gap);
    }
  }
  return out;
}

/** Supply/demand zones: the base candle preceding a strong impulse. */
export function supplyDemandZones(candles: Candle[]): { supply: Zone[]; demand: Zone[] } {
  const n = candles.length;
  const supply: Zone[] = [];
  const demand: Zone[] = [];
  if (n < 10) return { supply, demand };
  const atrProxy = Math.max(1e-9, avgRange(candles.slice(-30)));
  for (let i = Math.max(1, n - 80); i < n - 2; i++) {
    const base = candles[i];
    const impulse = candles[i + 1];
    const follow = candles[i + 2];
    const bodyAbs = Math.abs(impulse.close - impulse.open);
    if (bodyAbs < atrProxy) continue;
    const up = impulse.close > impulse.open;
    if (up && follow.close > impulse.close) {
      demand.push({ low: base.low, high: base.high, startIdx: i, bias: "bull" });
    }
    if (!up && follow.close < impulse.close) {
      supply.push({ low: base.low, high: base.high, startIdx: i, bias: "bear" });
    }
  }
  return { supply: supply.slice(-4), demand: demand.slice(-4) };
}

function avgRange(cs: Candle[]): number {
  if (!cs.length) return 0;
  return cs.reduce((acc, c) => acc + (c.high - c.low), 0) / cs.length;
}

/** Map pattern hits into structure event list shape for the UI (directional hits only). */
export function patternEvents(hits: PatternHit[]): { idx: number; kind: "BOS" | "CHoCH" | "SWEEP" | "PATTERN"; bias: "bull" | "bear"; detail: string }[] {
  return hits
    .filter((h) => h.bias !== "neutral")
    .map((h) => ({ idx: h.idx, kind: "PATTERN" as const, bias: h.bias as "bull" | "bear", detail: `${h.name}: ${h.detail}` }));
}
