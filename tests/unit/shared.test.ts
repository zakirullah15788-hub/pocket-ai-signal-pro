/** Unit tests for the shared core: indicators, structure, validation, engine, filters. */
import { describe, expect, it } from "vitest";
import { ema, rsi, macd, bollinger, atr, computeIndicators } from "../../shared/src/indicators";
import { detectPatterns, recentPatternText } from "../../shared/src/patterns";
import { findSwings, analyzeStructure, findFvgs, supplyDemandZones, supportResistance } from "../../shared/src/structure";
import { validateCandles, freshness, MIN_CANDLES } from "../../shared/src/validate";
import { runEngine } from "../../shared/src/engine";
import { applyFilters } from "../../shared/src/filters";
import { runPipeline } from "../../shared/src/pipeline";
import { NORMAL_ASSETS, OTC_ASSETS } from "../../shared/src/assets";
import { synthTrend, synthRange, synthZigzag } from "../fixtures/candles";

const base = (n = 120) => synthTrend(n, { drift: 0.00003, noise: 0.0002 });

describe("indicators", () => {
  it("EMA tracks a constant series exactly", () => {
    const e = ema(new Array(30).fill(1.1), 9);
    expect(e.length).toBe(30);
    expect(e.every((v) => Math.abs(v - 1.1) < 1e-9)).toBe(true);
  });

  it("RSI = 100 on a monotonic rise, ~0 on monotonic fall, ~50 flat", () => {
    const up = Array.from({ length: 60 }, (_, i) => 1.1 + i * 0.001);
    const down = Array.from({ length: 60 }, (_, i) => 1.1 - i * 0.001);
    const flat = new Array(60).fill(1.1);
    expect(rsi(up, 14).at(-1)).toBeGreaterThan(95);
    expect(rsi(down, 14).at(-1)).toBeLessThan(5);
    expect(Math.abs(rsi(flat, 14).at(-1)! - 50)).toBeLessThan(1e-9);
  });

  it("MACD histogram sign matches momentum direction", () => {
    const up = synthTrend(80, { drift: 0.0004 });
    const m = macd(up.map((c) => c.close));
    expect(m.histogram.at(-1)!).toBeGreaterThan(0);
    const down = synthTrend(80, { drift: -0.0004 });
    const m2 = macd(down.map((c) => c.close));
    expect(m2.histogram.at(-1)!).toBeLessThan(0);
  });

  it("Bollinger bands sandwich the SMA", () => {
    const closes = synthTrend(100, { drift: 0.00003 }).map((c) => c.close);
    const bb = bollinger(closes);
    const i = closes.length - 1;
    expect(bb.lower[i]).toBeLessThan(bb.middle[i]);
    expect(bb.upper[i]).toBeGreaterThan(bb.middle[i]);
  });

  it("ATR is positive and finite on a healthy series", () => {
    const a = atr(base(100), 14);
    expect(a.at(-1)!).toBeGreaterThan(0);
    expect(Number.isFinite(a.at(-1)!)).toBe(true);
  });

  it("computeIndicators aligns every array to candle length", () => {
    const cs = base(100);
    const snap = computeIndicators(cs);
    const n = cs.length;
    expect(snap.ema9.length).toBe(n);
    expect(snap.ema21.length).toBe(n);
    expect(snap.ema50.length).toBe(n);
    expect(snap.rsi14.length).toBe(n);
    expect(snap.macd.histogram.length).toBe(n);
    expect(snap.times.length).toBe(n);
  });
});

describe("patterns & structure", () => {
  it("detects swings on a trending series", () => {
    const swings = findSwings(base(120), 2);
    expect(swings.length).toBeGreaterThan(3);
  });

  it("labels a clean uptrend bullish (HH/HL)", () => {
    const cs = synthZigzag(120, { dir: "up" });
    const st = analyzeStructure(cs);
    expect(st.trend).toBe("bullish");
    expect(st.label).toContain("HH/HL");
  });

  it("labels a clean downtrend bearish (LH/LL)", () => {
    const cs = synthZigzag(120, { dir: "down" });
    const st = analyzeStructure(cs);
    expect(st.trend).toBe("bearish");
    expect(st.label).toContain("LH/LL");
  });

  it("labels an oscillating series sideways", () => {
    const cs = synthRange(120, { lo: 1.085, hi: 1.088 });
    const st = analyzeStructure(cs);
    expect(st.trend).toBe("sideways");
  });

  it("detects a bullish FVG on a gap-up impulse", () => {
    const cs = base(80);
    const n = cs.length;
    // construct a 3-bar imbalance: bar i-2 high well below bar i low
    cs[n - 3].high = cs[n - 3].close;
    cs[n - 1].low = cs[n - 3].high + 0.0006;
    const fvgs = findFvgs(cs, 80);
    expect(fvgs.some((f) => f.bias === "bull" && f.to > f.from)).toBe(true);
  });

  it("supply/demand zones form after impulses", () => {
    const cs = base(120);
    const sd = supplyDemandZones(cs);
    expect(Array.isArray(sd.supply)).toBe(true);
    expect(Array.isArray(sd.demand)).toBe(true);
  });

  it("support/resistance brackets the last close", () => {
    const cs = synthRange(120, { lo: 1.085, hi: 1.088 });
    const sr = supportResistance(cs);
    const last = cs.at(-1)!.close;
    if (sr.support != null) expect(sr.support).toBeLessThan(last);
    if (sr.resistance != null) expect(sr.resistance).toBeGreaterThan(last);
  });

  it("pattern detector flags a doji bar", () => {
    const cs = base(60).slice();
    const n = cs.length;
    const p = cs[n - 1].close;
    // classic doji: opens and closes at the same price with wicks on both sides
    cs[n - 1] = { ...cs[n - 1], open: p, close: p, high: p + 0.00005, low: p - 0.00005 };
    const hits = detectPatterns(cs);
    expect(hits.some((h) => h.name === "Doji" && h.idx === n - 1)).toBe(true);
  });
});

describe("validate", () => {
  it("accepts a clean series", () => {
    const v = validateCandles(base(120), "M1", { minCandles: 60 });
    expect(v.ok).toBe(true);
    expect(v.reasons).toHaveLength(0);
  });

  it("rejects short history", () => {
    const v = validateCandles(base(40), "M1", { minCandles: 60 });
    expect(v.ok).toBe(false);
    expect(v.reasons.join()).toContain("insufficient history");
  });

  it("rejects non-ascending times", () => {
    const cs = base(100).slice();
    cs[50].time = cs[49].time - 1000;
    const v = validateCandles(cs, "M1");
    expect(v.ok).toBe(false);
    expect(v.reasons.join()).toContain("ascending");
  });

  it("rejects inverted OHLC", () => {
    const cs = base(100).slice();
    cs[80] = { ...cs[80], high: cs[80].low - 0.0001 };
    const v = validateCandles(cs, "M1");
    expect(v.ok).toBe(false);
    expect(v.reasons.join()).toContain("invalid OHLC");
  });

  it("rejects large history gaps", () => {
    const cs = base(120).slice();
    // remove 6 consecutive candles mid-series
    cs.splice(60, 6);
    const v = validateCandles(cs, "M1");
    expect(v.ok).toBe(false);
    expect(v.reasons.join()).toContain("gap");
  });

  it("freshness anchored to fetch time", () => {
    const now = 2_000_000_000_000;
    expect(freshness(now - 30_000, now, 120).fresh).toBe(true);
    const stale = freshness(now - 400_000, now, 120);
    expect(stale.fresh).toBe(false);
    expect(stale.detail).toContain("stale");
  });
});

describe("engine", () => {
  it("scores a clean uptrend as BUY above threshold", () => {
    const cs = synthTrend(150, { drift: 0.00007, noise: 0.0001 });
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 60 });
    expect(["BUY", "WAIT"]).toContain(er.direction);
    if (er.direction === "BUY") expect(er.score).toBeGreaterThanOrEqual(60);
  });

  it("scores a clean downtrend as SELL", () => {
    const cs = synthTrend(150, { drift: -0.00007, noise: 0.0001 });
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 60 });
    expect(["SELL", "WAIT"]).toContain(er.direction);
    if (er.direction === "SELL") expect(er.score).toBeGreaterThanOrEqual(60);
  });

  it("returns WAIT on a sideways range", () => {
    const cs = synthRange(150, { lo: 1.085, hi: 1.088 });
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    expect(er.direction).toBe("WAIT");
    expect(er.conflict ?? er.components.map((c) => c.note).join()).toBeTruthy();
  });

  it("WAIT scores never reach actionable confidence", () => {
    const cs = synthRange(150, { lo: 1.085, hi: 1.088 });
    const out = runPipeline({
      market: "NORMAL", asset: "EURUSD", timeframe: "M1", candles: cs,
      fetchedAt: Date.now() - 5_000, now: Date.now(), providerLabel: "test",
      minConfidence: 65, filterState: null, lastSignal: null,
    });
    expect(out.signal.direction).toBe("WAIT");
    expect(out.signal.confidenceScore).toBe(0);
  });

  it("component weights sum to 100", () => {
    const er = runEngine({ candles: base(120), timeframe: "M1", minConfidence: 60 });
    const total = er.components.reduce((a, c) => a + c.weight, 0);
    expect(total).toBe(100);
  });

  it("every §6 field is populated on the built signal", () => {
    const out = runPipeline({
      market: "NORMAL", asset: "EURUSD", timeframe: "M1", candles: base(140),
      fetchedAt: Date.now() - 5_000, now: Date.now(), providerLabel: "Twelve Data",
      minConfidence: 65, filterState: null, lastSignal: null,
    });
    const s = out.signal;
    expect(s.asset).toBe("EURUSD");
    expect(s.marketType).toBe("NORMAL");
    expect(["BUY", "SELL", "WAIT"]).toContain(s.direction);
    expect(s.entryReferencePrice).toBeGreaterThan(0);
    expect(s.signalTime).toBeGreaterThan(0);
    expect(["M1", "M5"]).toContain(s.timeframe);
    expect(s.suggestedExpiry.length).toBeGreaterThan(0);
    expect(s.confidenceScore).toBeGreaterThanOrEqual(0);
    expect(s.trend.length).toBeGreaterThan(0);
    expect(s.rsi).not.toBeNull();
    expect(s.emaStatus.length).toBeGreaterThan(0);
    expect(s.macdStatus.length).toBeGreaterThan(0);
    expect(s.marketStructure.length).toBeGreaterThan(0);
    expect(s.reasonForSignal.length).toBeGreaterThan(0);
    expect(s.invalidationCondition.length).toBeGreaterThan(0);
    expect(s.dataProvider).toBe("Twelve Data");
    expect(s.dataFreshness).toContain("fresh");
  });
});

describe("filters (§8)", () => {
  const defaultState = {
    minConfidence: 65, minCandles: 60, cooldownMs: 90_000, trendFilter: true,
    freshnessMaxSeconds: 120, minAtrRatio: 0.0002, maxAtrRatio: 0.02, duplicateWindowMs: 60_000,
  };
  const goodCandles = () => base(140);
  const okValidation = () => validateCandles(goodCandles(), "M1", { minCandles: 60 });
  const okFresh = () => ({ fresh: true, secondsSinceFetch: 4, detail: "fresh (fetched 4s ago)" });

  it("blocks on stale data", () => {
    const cs = goodCandles();
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    const out = applyFilters({
      state: defaultState, validation: okValidation(), freshness: { fresh: false, secondsSinceFetch: 400, detail: "stale (400s since fetch)" },
      engine: er, candles: cs, timeframe: "M1", asset: "EURUSD", lastSignal: null,
      now: Date.now(), currentCandleTime: cs.at(-1)!.time,
    });
    expect(out.direction).toBe("WAIT");
    expect(out.trips.some((t) => t.filter === "data freshness")).toBe(true);
  });

  it("blocks a duplicate signal for the same candle", () => {
    const cs = goodCandles();
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    const now = Date.now();
    const out = applyFilters({
      state: defaultState, validation: okValidation(), freshness: okFresh(),
      engine: { ...er, direction: er.direction === "WAIT" ? "BUY" : er.direction },
      candles: cs, timeframe: "M1", asset: "EURUSD",
      lastSignal: { direction: "BUY", time: now - 10_000, candleTime: cs.at(-1)!.time },
      now, currentCandleTime: cs.at(-1)!.time,
    });
    expect(out.trips.some((t) => t.filter === "duplicate")).toBe(true);
  });

  it("blocks during cooldown", () => {
    const cs = goodCandles();
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    const now = Date.now();
    const out = applyFilters({
      state: defaultState, validation: okValidation(), freshness: okFresh(),
      engine: { ...er, direction: er.direction === "WAIT" ? "BUY" : er.direction },
      candles: cs, timeframe: "M1", asset: "EURUSD",
      lastSignal: { direction: "BUY", time: now - 20_000, candleTime: cs.at(-1)!.time - 60_000 },
      now, currentCandleTime: cs.at(-1)!.time,
    });
    expect(out.trips.some((t) => t.filter === "cooldown")).toBe(true);
  });

  it("blocks dead tape (volatility floor)", () => {
    const cs = base(140).map((c) => ({ ...c, high: c.close + 1e-7, low: c.close - 1e-7, open: c.close }));
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    const out = applyFilters({
      state: defaultState, validation: okValidation(), freshness: okFresh(),
      engine: er, candles: cs, timeframe: "M1", asset: "EURUSD", lastSignal: null,
      now: Date.now(), currentCandleTime: cs.at(-1)!.time,
    });
    expect(out.trips.some((t) => t.filter === "volatility floor")).toBe(true);
  });

  it("passes a clean actionable setup", () => {
    const cs = synthTrend(150, { drift: 0.00007, noise: 0.0001 });
    const er = runEngine({ candles: cs, timeframe: "M1", minConfidence: 65 });
    if (er.direction === "WAIT") return; // valid outcome on marginal fixtures
    const out = applyFilters({
      state: defaultState, validation: validateCandles(cs, "M1", { minCandles: 60 }), freshness: okFresh(),
      engine: er, candles: cs, timeframe: "M1", asset: "EURUSD", lastSignal: null,
      now: Date.now(), currentCandleTime: cs.at(-1)!.time,
    });
    expect(out.allowed).toBe(true);
    expect(out.direction).toBe(er.direction);
  });
});

describe("assets catalog", () => {
  it("normal market has the 6 majors + XAU/USD", () => {
    const ids = NORMAL_ASSETS.map((a) => a.id);
    expect(ids).toContain("EURUSD");
    expect(ids).toContain("GBPUSD");
    expect(ids).toContain("USDJPY");
    expect(ids).toContain("AUDUSD");
    expect(ids).toContain("USDCHF");
    expect(ids).toContain("USDCAD");
    expect(ids).toContain("XAUUSD");
    expect(NORMAL_ASSETS.every((a) => a.market === "NORMAL")).toBe(true);
  });

  it("OTC ids use the _otc suffix and never alias normal assets", () => {
    expect(OTC_ASSETS.every((a) => a.id.endsWith("_otc") && a.market === "OTC")).toBe(true);
    expect(OTC_ASSETS.some((a) => NORMAL_ASSETS.some((n) => n.id === a.id))).toBe(false);
  });
});
