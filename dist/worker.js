// shared/src/assets.ts
var NORMAL_ASSETS = [
  { id: "EURUSD", symbol: "EUR/USD", name: "Euro / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "GBPUSD", symbol: "GBP/USD", name: "British Pound / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDJPY", symbol: "USD/JPY", name: "US Dollar / Japanese Yen", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "AUDUSD", symbol: "AUD/USD", name: "Australian Dollar / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDCHF", symbol: "USD/CHF", name: "US Dollar / Swiss Franc", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDCAD", symbol: "USD/CAD", name: "US Dollar / Canadian Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  {
    id: "XAUUSD",
    symbol: "XAU/USD",
    name: "Gold Spot / US Dollar",
    market: "NORMAL",
    provider: "twelvedata",
    verified: false,
    note: "Commodity market data is listed as unavailable on the free Basic plan. Included, but the worker will report the provider's real answer (e.g. 402) and never fabricate candles."
  }
];
var OTC_ASSETS = [
  { id: "EURUSD_otc", symbol: "EUR/USD (OTC)", name: "Euro / US Dollar \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "GBPUSD_otc", symbol: "GBP/USD (OTC)", name: "British Pound / US Dollar \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDJPY_otc", symbol: "USD/JPY (OTC)", name: "US Dollar / Japanese Yen \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "AUDUSD_otc", symbol: "AUD/USD (OTC)", name: "Australian Dollar / US Dollar \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDCHF_otc", symbol: "USD/CHF (OTC)", name: "US Dollar / Swiss Franc \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDCAD_otc", symbol: "USD/CAD (OTC)", name: "US Dollar / Canadian Dollar \u2014 Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" }
];
function allAssets() {
  return [...NORMAL_ASSETS, ...OTC_ASSETS];
}
function findAsset(market, id) {
  const want = market === "OTC" ? "OTC" : "NORMAL";
  return allAssets().find((a) => a.market === want && a.id === id);
}

// shared/src/indicators.ts
function ema(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
  return out;
}
function rsi(closes, period = 14) {
  const n = closes.length;
  if (!n) return [];
  const out = new Array(n).fill(50);
  if (n < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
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
function rsiFrom(avgGain, avgLoss) {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  return 100 - 100 / (1 + avgGain / avgLoss);
}
function macd(closes, fast = 12, slow = 26, signalPeriod = 9) {
  const eFast = ema(closes, fast);
  const eSlow = ema(closes, slow);
  const line = closes.map((_, i) => eFast[i] - eSlow[i]);
  const sig = ema(line, signalPeriod);
  const hist = line.map((v, i) => v - sig[i]);
  return { macd: line, signal: sig, histogram: hist };
}
function bollinger(closes, period = 20, mult = 2) {
  const n = closes.length;
  const mid = [];
  const up = [];
  const lo = [];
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
function atr(candles, period = 14) {
  const n = candles.length;
  const out = new Array(n).fill(0);
  if (!n) return out;
  const tr = (i) => {
    if (i === 0) return candles[0].high - candles[0].low;
    const c = candles[i - 1].close;
    return Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - c), Math.abs(candles[i].low - c));
  };
  if (n < period + 1) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      s += tr(i);
      out[i] = s / (i + 1);
    }
    return out;
  }
  let acc = 0;
  for (let i = 0; i < period; i++) acc += tr(i);
  out[period - 1] = acc / period;
  for (let i = period; i < n; i++) out[i] = (out[i - 1] * (period - 1) + tr(i)) / period;
  return out;
}
function computeIndicators(candles) {
  const closes = candles.map((c) => c.close);
  return {
    ema9: ema(closes, 9),
    ema21: ema(closes, 21),
    ema50: ema(closes, 50),
    rsi14: rsi(closes, 14),
    macd: macd(closes),
    bollinger: bollinger(closes),
    atr14: atr(candles, 14),
    times: candles.map((c) => c.time)
  };
}
function round(v, p = 5) {
  if (v == null || !Number.isFinite(v)) return null;
  return Number(v.toFixed(p));
}

// shared/src/patterns.ts
var body = (c) => Math.abs(c.close - c.open);
var range = (c) => c.high - c.low;
var upper = (c) => c.high - Math.max(c.open, c.close);
var lower = (c) => Math.min(c.open, c.close) - c.low;
var bull = (c) => c.close > c.open;
function detectPatterns(candles, lookback = 12) {
  const hits = [];
  const n = candles.length;
  if (n < 3) return hits;
  const from = Math.max(1, n - lookback);
  for (let i = from; i < n; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const r = range(c) || 1e-9;
    const b = body(c);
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
function recentPatternText(hits, n) {
  const recent = hits.filter((h) => h.idx >= n - 3).slice(-3);
  if (!recent.length) return "no significant pattern on last 3 bars";
  return recent.map((h) => `${h.name} (${h.bias})`).join(", ");
}

// shared/src/structure.ts
function findSwings(candles, strength = 2) {
  const out = [];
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
function clusterLevels(swings, tolerance) {
  const sorted = [...swings].sort((a, b) => a.price - b.price);
  const levels = [];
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
function supportResistance(candles) {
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
    resistanceLevels: above.slice(0, 3).map((l) => l.price)
  };
}
function analyzeStructure(candles) {
  const events = [];
  const swings = findSwings(candles, 2);
  if (swings.length < 3) return { events, trend: "sideways", label: "insufficient swings" };
  const highs = swings.filter((s) => s.kind === "high");
  const lows = swings.filter((s) => s.kind === "low");
  const lastH = highs[highs.length - 1];
  const lastL = lows[lows.length - 1];
  let bias = null;
  let refHigh = null;
  let refLow = null;
  const confirmed = [];
  const pushEvent = (e) => {
    if (events.length < 32) events.push(e);
  };
  for (let i = 0; i < candles.length; i++) {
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
    if (refHigh != null && c.high > refHigh && c.close < refHigh) pushEvent({ idx: i, kind: "SWEEP", bias: "bear", detail: `swept above ${refHigh.toFixed(5)} then closed back below` });
    if (refLow != null && c.low < refLow && c.close > refLow) pushEvent({ idx: i, kind: "SWEEP", bias: "bull", detail: `swept below ${refLow.toFixed(5)} then closed back above` });
  }
  const hh = highs.length >= 2 && highs[highs.length - 1].price > highs[highs.length - 2].price;
  const hl = lows.length >= 2 && lows[lows.length - 1].price > lows[lows.length - 2].price;
  const lh = highs.length >= 2 && highs[highs.length - 1].price < highs[highs.length - 2].price;
  const ll = lows.length >= 2 && lows[lows.length - 1].price < lows[lows.length - 2].price;
  let trend;
  let label;
  if (hh && hl) {
    trend = "bullish";
    label = "bullish (HH/HL)";
  } else if (lh && ll) {
    trend = "bearish";
    label = "bearish (LH/LL)";
  } else if (hh && ll) {
    trend = "sideways";
    label = "expanding range (HH & LL)";
  } else if (lh && hl) {
    trend = "sideways";
    label = "contracting range (LH & HL)";
  } else {
    trend = "sideways";
    label = "mixed swings";
  }
  const lastEvent = events[events.length - 1];
  if (lastEvent && candles.length - lastEvent.idx <= 3 && lastEvent.kind === "CHoCH") {
    trend = lastEvent.bias === "bull" ? "bullish" : "bearish";
    label += " \u2014 recent CHoCH";
  }
  return { events, trend, label };
}
function findFvgs(candles, maxAge = 80) {
  const out = [];
  const n = candles.length;
  for (let i = Math.max(2, n - maxAge); i < n; i++) {
    const a = candles[i - 2];
    const c = candles[i];
    if (c.low > a.high) {
      const gap = { from: a.high, to: c.low, startIdx: i - 1, endIdx: i, bias: "bull" };
      if (gap.to - gap.from > 1e-9) out.push(gap);
    }
    if (c.high < a.low) {
      const gap = { from: c.high, to: a.low, startIdx: i - 1, endIdx: i, bias: "bear" };
      if (gap.to - gap.from > 1e-9) out.push(gap);
    }
  }
  return out;
}
function supplyDemandZones(candles) {
  const n = candles.length;
  const supply = [];
  const demand = [];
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
function avgRange(cs) {
  if (!cs.length) return 0;
  return cs.reduce((acc, c) => acc + (c.high - c.low), 0) / cs.length;
}

// shared/src/types.ts
var TF_SECONDS = { M1: 60, M5: 300 };

// shared/src/validate.ts
var MIN_CANDLES = 60;
function validateCandles(raw, timeframe, opts = {}) {
  const min = opts.minCandles ?? MIN_CANDLES;
  const maxGapBars = opts.maxGapBars ?? 4;
  const reasons = [];
  const n = raw.length;
  if (!Array.isArray(raw)) return { ok: false, candleCount: 0, reasons: ["candles not an array"], newestCandleTime: null, coveredMs: null };
  if (n < min) reasons.push(`insufficient history: ${n} candles < ${min} required`);
  const badNumeric = [];
  const badRange = [];
  const badSeq = [];
  const badTime = [];
  for (let i = 0; i < n; i++) {
    const c = raw[i];
    if (!c || typeof c.time !== "number" || !Number.isFinite(c.time) || ![c.open, c.high, c.low, c.close].every((v) => typeof v === "number" && Number.isFinite(v))) {
      badNumeric.push(i);
      continue;
    }
    if (c.high < c.low || c.close > c.high + 1e-9 || c.close < c.low - 1e-9 || c.open > c.high + 1e-9 || c.open < c.low - 1e-9) badRange.push(i);
    if (c.high - c.low <= 0) badRange.push(i);
    if (c.time <= 0) badTime.push(i);
    if (i > 0 && raw[i].time <= raw[i - 1].time) badSeq.push(i);
  }
  if (badNumeric.length) reasons.push(`${badNumeric.length} malformed candles (index ${badNumeric[0]})`);
  if (badRange.length) reasons.push(`${badRange.length} invalid OHLC (index ${badRange[0]})`);
  if (badSeq.length) reasons.push(`candle times not strictly ascending (first at index ${badSeq[0]})`);
  if (badTime.length) reasons.push(`${badTime.length} invalid epoch times`);
  let newestCandleTime = null;
  let coveredMs = null;
  if (n >= 2) {
    const intervalMs = TF_SECONDS[timeframe] * 1e3;
    let worstGapBars = 0;
    let worstGapIdx = -1;
    for (let i = 1; i < n; i++) {
      const dt = raw[i].time - raw[i - 1].time;
      const bars = Math.round(dt / intervalMs);
      if (bars > maxGapBars) {
        if (worstGapIdx === -1) worstGapIdx = i;
        worstGapBars = Math.max(worstGapBars, bars);
      }
    }
    if (worstGapIdx >= 0) reasons.push(`history gap of ${worstGapBars} bars at index ${worstGapIdx} (> ${maxGapBars} allowed)`);
    newestCandleTime = raw[n - 1].time;
    coveredMs = raw[n - 1].time - raw[0].time;
  }
  return { ok: reasons.length === 0, candleCount: n, reasons, newestCandleTime, coveredMs };
}
function freshness(fetchedAt, now, maxSeconds) {
  const s = Math.max(0, Math.round((now - fetchedAt) / 1e3));
  const fresh = s <= maxSeconds;
  return { fresh, secondsSinceFetch: s, detail: fresh ? `fresh (fetched ${s}s ago)` : `stale (${s}s since fetch \u2014 limit ${maxSeconds}s)` };
}

// shared/src/engine.ts
var EXPIRY = { M1: "1\u20132 minutes (M1)", M5: "3\u20135 minutes (M5)" };
function runEngine(input) {
  const { candles, timeframe, minConfidence } = input;
  const n = candles.length;
  const last = candles[n - 1];
  const ind = computeIndicators(candles);
  const i = n - 1;
  const ema9 = ind.ema9[i], ema21 = ind.ema21[i], ema50 = ind.ema50[i];
  const rsiV = ind.rsi14[i];
  const macdHist = ind.macd.histogram[i];
  const macdPrev = ind.macd.histogram[Math.max(0, i - 1)];
  const bb = ind.bollinger;
  const atrV = ind.atr14[i];
  const st = analyzeStructure(candles);
  const sr = supportResistance(candles);
  const patterns = detectPatterns(candles);
  const fvgs = findFvgs(candles);
  const sd = supplyDemandZones(candles);
  const comps = [];
  const lastStructEvent = st.events[st.events.length - 1];
  const recentEvent = lastStructEvent && n - lastStructEvent.idx <= 5 ? lastStructEvent : null;
  let structureBull = st.trend === "bullish" ? 1 : 0;
  let structureBear = st.trend === "bearish" ? 1 : 0;
  let structureNote = st.label;
  if (recentEvent) {
    if (recentEvent.kind === "CHoCH" || recentEvent.kind === "BOS") {
      structureBull = recentEvent.bias === "bull" ? 1 : 0;
      structureBear = recentEvent.bias === "bear" ? 1 : 0;
    }
    if (recentEvent.kind === "SWEEP") structureNote += ` + recent sweep (${recentEvent.bias})`;
  }
  comps.push({ name: "Market structure", weight: 30, bull: structureBull, bear: structureBear, note: structureNote });
  const bullAligned = ema9 > ema21 && ema21 > ema50;
  const bearAligned = ema9 < ema21 && ema21 < ema50;
  const priceAboveAll = last.close > ema9 && last.close > ema21 && last.close > ema50;
  const priceBelowAll = last.close < ema9 && last.close < ema21 && last.close < ema50;
  const emaBull = (bullAligned ? 0.7 : 0) + (priceAboveAll ? 0.3 : 0);
  const emaBear = (bearAligned ? 0.7 : 0) + (priceBelowAll ? 0.3 : 0);
  const emaStatus = bullAligned ? "9>21>50 aligned bullish" : bearAligned ? "9<21<50 aligned bearish" : `mixed (9:${round(ema9)} 21:${round(ema21)} 50:${round(ema50)})`;
  comps.push({ name: "EMA alignment", weight: 20, bull: emaBull, bear: emaBear, note: emaStatus });
  const rsiMid = 50;
  const rsiBull = rsiV > rsiMid && rsiV < 75 ? (rsiV - 50) / 25 : rsiV >= 75 ? 0.4 : 0;
  const rsiBear = rsiV < rsiMid && rsiV > 25 ? (50 - rsiV) / 25 : rsiV <= 25 ? 0.4 : 0;
  const rsiStatus = `RSI ${rsiV.toFixed(1)} ${rsiV >= 75 ? "(overbought)" : rsiV <= 25 ? "(oversold)" : ""}`.trim();
  comps.push({ name: "RSI", weight: 15, bull: rsiBull, bear: rsiBear, note: rsiStatus });
  const macdBull = (macdHist > 0 ? 0.5 : 0) + (macdHist > macdPrev ? 0.5 : 0);
  const macdBear = (macdHist < 0 ? 0.5 : 0) + (macdHist < macdPrev ? 0.5 : 0);
  const macdStatus = macdHist > 0 ? `histogram ${macdHist > macdPrev ? "expanding" : "fading"} above zero` : `histogram ${macdHist < macdPrev ? "expanding" : "fading"} below zero`;
  comps.push({ name: "MACD", weight: 15, bull: macdBull, bear: macdBear, note: macdStatus });
  const recentHits = patterns.filter((h) => h.idx >= n - 3);
  let paBull = 0, paBear = 0;
  for (const h of recentHits) {
    if (h.bias === "bull") paBull += 0.34;
    if (h.bias === "bear") paBear += 0.34;
  }
  paBull = Math.min(1, paBull);
  paBear = Math.min(1, paBear);
  const nearSupport = sr.support != null && Math.abs(last.close - sr.support) < atrV * 0.5;
  const nearResistance = sr.resistance != null && Math.abs(last.close - sr.resistance) < atrV * 0.5;
  if (nearSupport) paBull = Math.min(1, paBull + 0.3);
  if (nearResistance) paBear = Math.min(1, paBear + 0.3);
  comps.push({ name: "Price action", weight: 10, bull: paBull, bear: paBear, note: recentPatternText(patterns, n) + (nearSupport ? " + reaction at support" : "") + (nearResistance ? " + reaction at resistance" : "") });
  let zoneBull = 0, zoneBear = 0;
  const zoneNotes = [];
  const bullFvg = fvgs.filter((f) => f.bias === "bull" && f.to - f.from > 0 && n - f.endIdx <= 30 && last.close >= f.from && last.close <= f.to + atrV);
  const bearFvg = fvgs.filter((f) => f.bias === "bear" && n - f.endIdx <= 30 && last.close <= f.to && last.close >= f.from - atrV);
  if (bullFvg.length) {
    zoneBull += 0.4;
    zoneNotes.push(`bull FVG ${round(bullFvg[0].from, 5)}\u2013${round(bullFvg[0].to, 5)} in play`);
  }
  if (bearFvg.length) {
    zoneBear += 0.4;
    zoneNotes.push(`bear FVG ${round(bearFvg[0].from, 5)}\u2013${round(bearFvg[0].to, 5)} in play`);
  }
  const inDemand = sd.demand.some((z) => last.close >= z.low - atrV * 0.3 && last.close <= z.high + atrV * 0.3);
  const inSupply = sd.supply.some((z) => last.close >= z.low - atrV * 0.3 && last.close <= z.high + atrV * 0.3);
  if (inDemand) {
    zoneBull += 0.4;
    zoneNotes.push("price in demand zone");
  }
  if (inSupply) {
    zoneBear += 0.4;
    zoneNotes.push("price in supply zone");
  }
  zoneBull = Math.min(1, zoneBull);
  zoneBear = Math.min(1, zoneBear);
  comps.push({ name: "Zones / FVG", weight: 10, bull: zoneBull, bear: zoneBear, note: zoneNotes.length ? zoneNotes.join("; ") : "no active zone interaction" });
  let bullScore = 0, bearScore = 0;
  for (const c of comps) {
    bullScore += c.weight * c.bull;
    bearScore += c.weight * c.bear;
  }
  bullScore = Math.round(bullScore);
  bearScore = Math.round(bearScore);
  const bullHardConflict = st.trend === "bearish" && structureBull > 0 && !recentEvent || rsiV <= 25;
  const bearHardConflict = st.trend === "bullish" && structureBear > 0 && !recentEvent || rsiV >= 75;
  let direction;
  let score = 0;
  let conflict = null;
  const side = bullScore >= bearScore ? bullScore : bearScore;
  const dirCandidate = bullScore >= bearScore ? "BUY" : "SELL";
  const oppScore = dirCandidate === "BUY" ? bearScore : bullScore;
  if (side < minConfidence) {
    direction = "WAIT";
    score = 0;
  } else if (oppScore >= 35 && side - oppScore < 20) {
    direction = "WAIT";
    conflict = `conflicting indicators (bull ${bullScore} vs bear ${bearScore})`;
  } else if (dirCandidate === "BUY" && bullHardConflict) {
    direction = "WAIT";
    conflict = `bullish entry blocked: ${st.trend === "bearish" ? "structure still bearish" : "RSI oversold"} (${rsiV.toFixed(1)})`;
  } else if (dirCandidate === "SELL" && bearHardConflict) {
    direction = "WAIT";
    conflict = `bearish entry blocked: ${st.trend === "bullish" ? "structure still bullish" : "RSI overbought"} (${rsiV.toFixed(1)})`;
  } else {
    direction = dirCandidate;
    score = Math.round(side * 0.75 + (side - oppScore) * 0.25);
    score = Math.min(100, Math.max(0, score));
  }
  if (direction === "WAIT" && score === 0) score = Math.max(bullScore, bearScore);
  if (direction === "WAIT" && conflict == null && side >= minConfidence) {
  }
  const reason = direction === "WAIT" ? conflict ?? (side < minConfidence ? `score ${side} below threshold ${minConfidence}` : "mixed readings") : `${dirCandidate === "BUY" ? "Bullish" : "Bearish"} setup: ${comps.map((c) => `${c.name} ${Math.round(c.weight * (dirCandidate === "BUY" ? c.bull : c.bear))}%`).join(" \xB7 ")}`;
  const invalidation = direction === "BUY" ? `Invalid if price closes below support ${round(sr.support)} (or last swing low) on ${timeframe}` : direction === "SELL" ? `Invalid if price closes above resistance ${round(sr.resistance)} (or last swing high) on ${timeframe}` : `Setup void if ${timeframe} closes beyond the noted support/resistance before entry`;
  return {
    direction,
    score,
    components: comps,
    conflict,
    reasonForSignal: reason,
    invalidation,
    structureLabel: st.label,
    trend: st.label,
    rsi: round(rsiV, 1),
    emaStatus,
    macdStatus,
    marketStructure: recentEvent ? `${recentEvent.kind} ${recentEvent.bias} \u2014 ${recentEvent.detail} (${st.label})` : st.label,
    support: round(sr.support),
    resistance: round(sr.resistance),
    supportLevels: sr.supportLevels,
    resistanceLevels: sr.resistanceLevels,
    patternsText: recentPatternText(patterns, n),
    zones: { ...sd, fvgs },
    events: st.events,
    snapshot: {
      timeframe,
      candleCount: n,
      lastClose: last.close,
      ema: { e9: round(ema9), e21: round(ema21), e50: round(ema50) },
      rsi: round(rsiV, 1),
      macd: { hist: round(macdHist, 6), prevHist: round(macdPrev, 6) },
      atr: round(atrV, 6),
      bollinger: { upper: round(bb.upper[i]), lower: round(bb.lower[i]) },
      structure: st.label,
      recentEvent: recentEvent ? { kind: recentEvent.kind, bias: recentEvent.bias, detail: recentEvent.detail } : null,
      patterns: patterns.filter((h) => h.idx >= n - 3).map((h) => ({ name: h.name, bias: h.bias })),
      support: round(sr.support),
      resistance: round(sr.resistance),
      score: { bull: bullScore, bear: bearScore, direction, confidence: score }
    }
  };
}
function buildSignal(er, ctx) {
  const fr = freshness(ctx.fetchedAt, ctx.now, 120);
  const exp = EXPIRY[ctx.timeframe];
  return {
    asset: ctx.asset,
    marketType: ctx.market,
    direction: er.direction,
    entryReferencePrice: ctx.entryRef,
    signalTime: ctx.now,
    timeframe: ctx.timeframe,
    suggestedExpiry: exp,
    confidenceScore: er.score,
    trend: er.trend,
    rsi: er.rsi,
    emaStatus: er.emaStatus,
    macdStatus: er.macdStatus,
    marketStructure: er.marketStructure,
    support: er.support,
    resistance: er.resistance,
    reasonForSignal: er.direction === "WAIT" ? `${er.conflict ?? "mixed indicators"} \u2014 ${er.components.map((c) => `${c.name}: ${c.note}`).join(" \xB7 ")}` : er.reasonForSignal,
    invalidationCondition: er.invalidation,
    dataProvider: ctx.providerLabel,
    dataFreshness: fr.detail
  };
}

// shared/src/filters.ts
function applyFilters(input) {
  const { state, validation, freshness: freshness2, engine, candles, timeframe, asset, lastSignal, now, currentCandleTime } = input;
  const trips = [];
  const atr2 = engineAtr(input);
  const lastClose = candles[candles.length - 1].close;
  if (!validation.ok) trips.push({ filter: "candle validation", reason: validation.reasons.join("; ") });
  if (!freshness2.fresh) trips.push({ filter: "data freshness", reason: freshness2.detail });
  if (validation.candleCount < state.minCandles) trips.push({ filter: "min candles", reason: `${validation.candleCount} < ${state.minCandles}` });
  if (engine.direction !== "WAIT" && engine.score < state.minConfidence)
    trips.push({ filter: "min confidence", reason: `score ${engine.score} < threshold ${state.minConfidence}` });
  if (state.trendFilter && engine.direction !== "WAIT") {
    const trendBull = engine.marketStructure.includes("bullish") || engine.marketStructure.includes("BOS bull");
    const trendBear = engine.marketStructure.includes("bearish") || engine.marketStructure.includes("BOS bear");
    if (engine.direction === "BUY" && !trendBull) trips.push({ filter: "trend filter", reason: `structure ${engine.marketStructure} does not support BUY` });
    if (engine.direction === "SELL" && !trendBear) trips.push({ filter: "trend filter", reason: `structure ${engine.marketStructure} does not support SELL` });
  }
  if (atr2 != null && lastClose > 0) {
    const ratio = atr2 / lastClose;
    if (ratio < state.minAtrRatio) trips.push({ filter: "volatility floor", reason: `ATR/price ${(ratio * 100).toFixed(3)}% < ${(state.minAtrRatio * 100).toFixed(3)}% \u2014 tape too quiet` });
    if (ratio > state.maxAtrRatio) trips.push({ filter: "volatility ceiling", reason: `ATR/price ${(ratio * 100).toFixed(3)}% > ${(state.maxAtrRatio * 100).toFixed(3)}% \u2014 tape too chaotic` });
  }
  if (engine.direction !== "WAIT" && lastSignal) {
    if (now - lastSignal.time < state.cooldownMs)
      trips.push({ filter: "cooldown", reason: `${Math.round((state.cooldownMs - (now - lastSignal.time)) / 1e3)}s of cooldown remain` });
    if (lastSignal.candleTime === currentCandleTime && lastSignal.direction === engine.direction)
      trips.push({ filter: "duplicate", reason: `signal already emitted for this ${timeframe} candle` });
  }
  return { allowed: trips.length === 0, direction: trips.length ? "WAIT" : engine.direction, trips };
}
function engineAtr(input) {
  const snap = input.engine.snapshot;
  return snap.atr ?? null;
}

// shared/src/pipeline.ts
function runPipeline(input) {
  const { market, asset, timeframe, candles, fetchedAt, now, providerLabel } = input;
  const minConfidence = clampConfidence(input.minConfidence ?? 65);
  const stateDefaults = {
    minConfidence,
    minCandles: MIN_CANDLES,
    cooldownMs: 9e4,
    trendFilter: true,
    freshnessMaxSeconds: 120,
    minAtrRatio: 2e-4,
    maxAtrRatio: 0.02,
    duplicateWindowMs: TF_MS[timeframe]
  };
  const state = { ...stateDefaults, ...input.filterState ?? {} };
  const maxFresh = input.maxFreshSeconds ?? state.freshnessMaxSeconds;
  const validation = validateCandles(candles, timeframe, { minCandles: state.minCandles });
  const fresh = freshness(fetchedAt, now, maxFresh);
  const engine = runEngine({ candles, timeframe, minConfidence });
  const currentCandleTime = candles.length ? candles[candles.length - 1].time : 0;
  const filtered = applyFilters({
    state,
    validation,
    freshness: fresh,
    engine,
    candles,
    timeframe,
    asset,
    lastSignal: input.lastSignal,
    now,
    currentCandleTime
  });
  const finalDirection = filtered.direction;
  const entryRef = candles.length ? candles[candles.length - 1].close : null;
  const er = { ...engine, direction: finalDirection };
  const signal = buildSignal({ ...er, direction: finalDirection, score: finalDirection === "WAIT" ? Math.max(engine.score, 0) : engine.score }, {
    asset,
    market,
    timeframe,
    providerLabel,
    fetchedAt,
    now,
    entryRef
  });
  return {
    signal: {
      ...signal,
      reasonForSignal: finalDirection === "WAIT" ? `WAIT \u2014 ${filtered.trips.map((t) => `${t.filter}: ${t.reason}`).join("; ")}` : signal.reasonForSignal,
      confidenceScore: finalDirection === "WAIT" ? 0 : signal.confidenceScore
    },
    blockedBy: filtered.trips,
    indicators: computeIndicators(candles),
    engine
  };
}
function clampConfidence(v) {
  if (!Number.isFinite(v)) return 65;
  return Math.min(85, Math.max(50, Math.round(v)));
}
var TF_MS = { M1: 6e4, M5: 3e5 };

// worker/src/env.ts
var DEFAULTS = {
  grsaiBaseUrl: "https://grsaiapi.com",
  grsaiModel: "gemini-2.5-flash",
  dailyTwelvedataCap: 720,
  tdDailyQuota: 800,
  otchartsMonthlyQuota: 200,
  freshnessMaxSeconds: 120,
  candlesM1: 120,
  candlesM5: 100
};
function isDemoKey(key) {
  return !key || key === "demo";
}

// worker/src/providers/index.ts
var TD_TO_SYMBOL = {
  EURUSD: "EUR/USD",
  GBPUSD: "GBP/USD",
  USDJPY: "USD/JPY",
  AUDUSD: "AUD/USD",
  USDCHF: "USD/CHF",
  USDCAD: "USD/CAD",
  XAUUSD: "XAU/USD"
};
var TD_INTERVAL = { M1: "1min", M5: "5min" };
var TwelveDataProvider = class {
  constructor(apiKey, fetchFn = ((...a) => globalThis.fetch(...a))) {
    this.apiKey = apiKey;
    this.fetchFn = fetchFn;
  }
  id = "twelvedata";
  label = "Twelve Data";
  serves(market, assetId) {
    return market === "NORMAL" && assetId in TD_TO_SYMBOL;
  }
  async fetchCandles(ctx) {
    const symbol = TD_TO_SYMBOL[ctx.assetId];
    if (!symbol) return { error: `unknown asset ${ctx.assetId}`, status: 400 };
    if (!this.apiKey) return { error: "TWELVEDATA_API_KEY not configured", status: 503 };
    if (isDemoKey(this.apiKey) && ctx.assetId === "XAUUSD") {
      return { error: "XAU/USD requires a personal free key \u2014 the demo key is restricted", status: 401 };
    }
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${TD_INTERVAL[ctx.timeframe]}&outputsize=${ctx.outputSize}&order=asc&apikey=${encodeURIComponent(this.apiKey)}`;
    try {
      const res = await this.fetchFn(url, { headers: { accept: "application/json" } });
      const body2 = await res.json().catch(() => ({}));
      if (!res.ok || body2.status === "error") {
        return { error: tdErrorMessage(body2, res.status), status: res.status };
      }
      if (!Array.isArray(body2.values) || body2.values.length === 0) {
        return { error: "provider returned no values", status: 502 };
      }
      const tfSec = TF_SECONDS[ctx.timeframe];
      const candles = tdValuesToCandles(body2.values, ctx.timeframe);
      if ("error" in candles) return { error: candles.error, status: 502 };
      return {
        sourced: {
          market: "NORMAL",
          assetId: ctx.assetId,
          timeframe: ctx.timeframe,
          candles: candles.candles,
          provider: this.id,
          providerLabel: `${this.label}${isDemoKey(this.apiKey) ? " (demo key)" : ""}`,
          fetchedAt: Date.now(),
          providerTimes: { newest: body2.values[0]?.datetime ?? null },
          live: true
        }
      };
    } catch (e) {
      return { error: `network error: ${e.message}`, status: 502 };
    }
  }
};
function tdErrorMessage(body2, status) {
  if (typeof body2?.message === "string" && body2.message) return `Twelve Data: ${body2.message} (code ${body2.code ?? status})`;
  return `Twelve Data HTTP ${status}`;
}
function tdValuesToCandles(rows, timeframe) {
  const intervalMs = TF_SECONDS[timeframe] * 1e3;
  const anchor = Date.now();
  const start = anchor - (rows.length - 1) * intervalMs;
  const out = rows.map((r, i) => ({
    time: start + i * intervalMs,
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    ...r.volume != null && r.volume !== "" ? { volume: Number(r.volume) } : {}
  }));
  for (const c of out) {
    if (![c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v))) {
      return { error: "non-numeric OHLC in provider response" };
    }
  }
  return { candles: out };
}
var OT_TF = { M1: 60, M5: 300 };
var OtchartsProvider = class {
  constructor(apiKey, fetchFn = ((...a) => globalThis.fetch(...a))) {
    this.apiKey = apiKey;
    this.fetchFn = fetchFn;
  }
  id = "otcharts";
  label = "OTCharts (authorized Pocket Option OTC feed)";
  serves(market, assetId) {
    return market === "OTC" && assetId.endsWith("_otc");
  }
  async fetchCandles(ctx) {
    if (!this.apiKey) return { error: "OTCHARTS_API_KEY not configured \u2014 OTC LIVE DATA UNAVAILABLE", status: 503 };
    const url = `https://otcharts.com/v1/candles?venue=otc&symbol=${encodeURIComponent(ctx.assetId)}&tf=${OT_TF[ctx.timeframe]}&limit=${ctx.outputSize}`;
    try {
      const res = await this.fetchFn(url, { headers: { authorization: `Bearer ${this.apiKey}`, accept: "application/json" } });
      const body2 = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { error: otErrorMessage(body2, res.status), status: res.status };
      }
      if (!Array.isArray(body2) || body2.length === 0) {
        return { error: "provider returned no candles", status: 502 };
      }
      const rows = body2;
      const candles = rows.map((r) => ({ time: Number(r.time) * 1e3, open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close) })).sort((a, b) => a.time - b.time);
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
          live: true
        }
      };
    } catch (e) {
      return { error: `network error: ${e.message}`, status: 502 };
    }
  }
};
function otErrorMessage(body2, status) {
  if (typeof body2?.error === "string" && body2.error) return `OTCharts: ${body2.error}`;
  return `OTCharts HTTP ${status}`;
}
function buildProviders(env, fetchFn = ((...a) => globalThis.fetch(...a))) {
  return [
    new TwelveDataProvider(env.TWELVEDATA_API_KEY, fetchFn),
    new OtchartsProvider(env.OTCHARTS_API_KEY, fetchFn)
  ];
}
function findProvider(providers, market, assetId) {
  return providers.find((p) => p.serves(market, assetId));
}

// worker/src/ratelimit.ts
var LIMITS = {
  anonymous: { requests: 20, windowMs: 6e4 },
  admin: { requests: 120, windowMs: 6e4 }
};
async function checkRate(env, req, key) {
  const isAdmin = !!env.ADMIN_KEY && req.headers.get("x-admin-key") === env.ADMIN_KEY;
  const scope = isAdmin ? "admin" : "anonymous";
  const limit = LIMITS[scope];
  const now = Date.now();
  const bucketKey = `rl:${scope}:${key}`;
  let hits = [];
  if (env.RATE_LIMIT_KV) {
    const raw = await env.RATE_LIMIT_KV.get(bucketKey);
    if (raw) {
      try {
        hits = JSON.parse(raw);
      } catch {
        hits = [];
      }
    }
  } else {
    hits = memoryBucket(bucketKey, now);
  }
  const cutoff = now - limit.windowMs;
  hits = hits.filter((t) => t > cutoff);
  let ok = false;
  if (hits.length < limit.requests) {
    hits.push(now);
    ok = true;
  }
  const retryAfter = hits.length ? Math.ceil((hits[0] + limit.windowMs - now) / 1e3) : 0;
  if (env.RATE_LIMIT_KV && ok) await env.RATE_LIMIT_KV.put(bucketKey, JSON.stringify(hits), { expirationTtl: Math.ceil(limit.windowMs / 1e3) + 5 });
  else if (!env.RATE_LIMIT_KV && ok) storeMemoryBucket(bucketKey, hits);
  return { ok, remaining: Math.max(0, limit.requests - hits.length), retryAfter, scope };
}
var memoryBuckets = /* @__PURE__ */ new Map();
function memoryBucket(key, _now) {
  return memoryBuckets.get(key) ?? [];
}
function storeMemoryBucket(key, hits) {
  memoryBuckets.set(key, hits);
}
function clientKey(req) {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return ip || "unknown";
}

// worker/src/state.ts
var KEY = "state:v1";
var MAX_HISTORY = 50;
var memory = {};
async function load(env) {
  if (env.STATE_KV) {
    const raw = await env.STATE_KV.get(KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
      }
    }
  }
  return memory.blob ?? emptyBlob();
}
async function save(env, blob) {
  memory.blob = blob;
  if (env.STATE_KV) await env.STATE_KV.put(KEY, JSON.stringify(blob));
}
function emptyBlob() {
  return {
    history: [],
    last: {},
    tdUsage: { day: today(), count: 0 },
    otUsage: { month: thisMonth(), count: 0 }
  };
}
async function getState(env) {
  const blob = await load(env);
  const patch = (b) => save(env, b);
  return { blob, patch };
}
function lastSignalKey(market, asset, tf) {
  return `${market}:${asset}:${tf}`;
}
function today() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}
function thisMonth() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 7);
}
async function countTdUse(env) {
  const { blob, patch } = await getState(env);
  if (blob.tdUsage.day !== today()) blob.tdUsage = { day: today(), count: 0 };
  blob.tdUsage.count++;
  await patch(blob);
}
async function countOtUse(env) {
  const { blob, patch } = await getState(env);
  if (blob.otUsage.month !== thisMonth()) blob.otUsage = { month: thisMonth(), count: 0 };
  blob.otUsage.count++;
  await patch(blob);
}
async function getUsage(env) {
  const { blob } = await getState(env);
  return {
    twelvedataCreditsToday: blob.tdUsage.day === today() ? blob.tdUsage.count : 0,
    otchartsRequestsThisMonth: blob.otUsage.month === thisMonth() ? blob.otUsage.count : 0
  };
}
async function recordSignal(env, entry, lastKey) {
  const { blob, patch } = await getState(env);
  blob.last[lastKey] = { direction: entry.signal.direction, time: entry.signal.signalTime, candleTime: keyCandleTime(entry.key) };
  blob.history.unshift(entry);
  if (blob.history.length > MAX_HISTORY) blob.history.length = MAX_HISTORY;
  await patch(blob);
}
function keyCandleTime(key) {
  const parts = key.split(":");
  return Number(parts[parts.length - 1]) || 0;
}
async function getLastSignal(env, key) {
  const { blob } = await getState(env);
  return blob.last[key] ?? null;
}
function historyKey(market, asset, tf, candleTime) {
  return `${market}:${asset}:${tf}:${candleTime}`;
}
async function getHistory(env) {
  const { blob } = await getState(env);
  return blob.history;
}
async function clearHistory(env) {
  const { blob, patch } = await getState(env);
  blob.history = [];
  blob.last = {};
  await patch(blob);
}

// worker/src/ai/grsai.ts
var SYSTEM_PROMPT = `You are the narration layer of a technical-analysis signal tool.
You receive a frozen, precomputed snapshot of verified market data (real provider candles).
Rules:
- Never invent or alter prices, indicators, scores, or directions.
- If asked for a direction, restate the snapshot's direction exactly.
- 2-4 short sentences, plain language, for a mobile dashboard. No emojis.
- No financial advice, no profit promises, no "guaranteed" language.`;
async function narrate(cfg, signal, snapshot, fetchFn = ((...a) => globalThis.fetch(...a))) {
  if (!cfg.apiKey) return null;
  const base = (cfg.baseUrl ?? "https://grsaiapi.com").replace(/\/+$/, "");
  const model = cfg.model ?? "gemini-2.5-flash";
  const userPayload = {
    snapshot,
    signal: {
      asset: signal.asset,
      market: signal.marketType,
      direction: signal.direction,
      timeframe: signal.timeframe,
      confidenceScore: signal.confidenceScore,
      trend: signal.trend,
      rsi: signal.rsi,
      emaStatus: signal.emaStatus,
      macdStatus: signal.macdStatus,
      marketStructure: signal.marketStructure,
      support: signal.support,
      resistance: signal.resistance,
      reasonForSignal: signal.reasonForSignal,
      invalidation: signal.invalidationCondition
    }
  };
  try {
    const payload = JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Narrate this verified snapshot for the trader in plain English. Snapshot JSON:
${JSON.stringify(userPayload)}` }
      ],
      temperature: 0.2,
      max_tokens: 220
    });
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetchFn(`${base}/v1/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
          body: payload,
          signal: AbortSignal.timeout(2e4)
        });
        if (!res.ok) throw new Error(`grsai http ${res.status}`);
        const body2 = await res.json().catch(() => null);
        const text = body2?.choices?.[0]?.message?.content?.trim?.();
        if (!text) throw new Error("grsai empty content");
        if (signal.direction === "BUY" && !/\b(buy|bullish|up)\b/i.test(text)) throw new Error("grsai direction mismatch");
        if (signal.direction === "SELL" && !/\b(sell|bearish|down)\b/i.test(text)) throw new Error("grsai direction mismatch");
        return { text: text.slice(0, 600), model: body2?.model ?? model };
      } catch {
        if (attempt >= 2) return null;
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    return null;
  } catch {
    return null;
  }
}

// worker/src/notify/telegram.ts
async function sendTelegram(cfg, text, fetchFn = ((...a) => globalThis.fetch(...a))) {
  if (!cfg.botToken || !cfg.chatId) return { sent: false, error: "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not configured" };
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${cfg.botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(1e4)
    });
    const body2 = await res.json().catch(() => ({}));
    if (!res.ok || body2?.ok !== true) {
      return { sent: false, error: typeof body2?.description === "string" ? body2.description : `HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, error: e.message };
  }
}
function formatSignalMessage(signal) {
  const icon = signal.direction === "BUY" ? "\u{1F7E2}" : signal.direction === "SELL" ? "\u{1F534}" : "\u{1F7E1}";
  const lines = [
    `<b>${icon} ${signal.direction} \u2014 ${signal.asset} ${signal.marketType === "OTC" ? "(OTC)" : ""}</b>`,
    `Timeframe: ${signal.timeframe} \xB7 Expiry: ${signal.suggestedExpiry}`,
    `Confidence: <b>${signal.confidenceScore}</b>/100 (technical score \u2014 not a win probability)`,
    `Entry ref: ${signal.entryReferencePrice ?? "n/a"}`,
    `Trend: ${signal.trend}`,
    `RSI: ${signal.rsi ?? "n/a"} \xB7 MACD: ${signal.macdStatus}`,
    `EMA: ${signal.emaStatus}`,
    `Structure: ${signal.marketStructure}`,
    `Support: ${signal.support ?? "n/a"} \xB7 Resistance: ${signal.resistance ?? "n/a"}`,
    `Reason: ${escapeHtml(signal.reasonForSignal.slice(0, 300))}`,
    `Invalidation: ${escapeHtml(signal.invalidationCondition)}`,
    `Data: ${signal.dataProvider} \u2014 ${signal.dataFreshness}`,
    `<i>Analysis only \u2014 you decide whether to trade. Never guaranteed.</i>`
  ];
  return lines.join("\n");
}
function failureMessage(kind, detail) {
  const map = {
    data: ["\u26A0\uFE0F", "DATA CONNECTION FAILURE"],
    otc: ["\u{1F7E0}", "OTC FEED UNAVAILABLE"],
    ai: ["\u{1F916}", "AI SERVICE UNAVAILABLE"]
  };
  const [icon, title] = map[kind];
  return `${icon} <b>${title}</b>
${escapeHtml(detail)}
<i>Signals continue from the technical engine; AI narration is off until it recovers.</i>`;
}
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// worker/src/index.ts
var JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
var index_default = {
  async fetch(request, env, _ctx) {
    return router(request, env);
  }
};
function json(body2, status = 200, extra = {}) {
  return new Response(JSON.stringify(body2), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function corsHeaders(env) {
  const origin = env.ALLOWED_ORIGIN;
  return {
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-admin-key",
    "access-control-max-age": "600"
  };
}
async function router(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const cors = corsHeaders(env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (path === "/health") return healthRoute(env, cors);
  const rl = await checkRate(env, request, clientKey(request));
  if (!rl.ok) {
    return json({ error: "rate limited", retryAfter: rl.retryAfter }, 429, { ...cors, "retry-after": String(rl.retryAfter) });
  }
  switch (`${request.method} ${path}`) {
    case "GET /assets":
      return assetsRoute(env, cors);
    case "POST /analyze":
      return analyzeRoute(request, env, cors);
    case "GET /candles":
      return candlesRoute(request, env, cors);
    case "GET /history":
      return historyRoute(env, cors);
    case "DELETE /history":
      return clearHistoryRoute(request, env, cors);
    case "POST /notify-test":
      return notifyTestRoute(request, env, cors);
    default:
      return json({ error: "not found", routes: ["/health", "/assets", "/candles", "/analyze", "/history", "/notify-test"] }, 404, cors);
  }
}
async function healthRoute(env, cors) {
  const usage = await getUsage(env);
  const tdKey = env.TWELVEDATA_API_KEY;
  const otKey = env.OTCHARTS_API_KEY;
  return json({
    app: "POCKET AI SIGNAL PRO",
    time: Date.now(),
    providers: [
      {
        id: "twelvedata",
        label: "Twelve Data",
        status: tdKey ? "ok" : "unconfigured",
        detail: tdKey ? `configured${isDemoKey(tdKey) ? " (demo key \u2014 limited)" : ""}; ${usage.twelvedataCreditsToday}/${DEFAULTS.dailyTwelvedataCap} credits used today (free plan cap 800/day, 8/min)` : "TWELVEDATA_API_KEY not set \u2014 normal markets unavailable",
        lastSuccessAt: null,
        lastErrorAt: null
      },
      {
        id: "otcharts",
        label: "OTCharts (authorized PO OTC feed)",
        status: otKey ? "ok" : "unconfigured",
        detail: otKey ? `configured; ${usage.otchartsRequestsThisMonth}/${DEFAULTS.otchartsMonthlyQuota} requests this month (free tier)` : "OTCHARTS_API_KEY not set \u2014 OTC LIVE DATA UNAVAILABLE, NO VERIFIED SIGNAL",
        lastSuccessAt: null,
        lastErrorAt: null
      }
    ],
    ai: {
      status: env.GRSAI_API_KEY ? "ok" : "unconfigured",
      detail: env.GRSAI_API_KEY ? `configured (model ${env.GRSAI_MODEL ?? DEFAULTS.grsaiModel}); narration layer only \u2014 TA engine works without it` : "GRSAI_API_KEY not set \u2014 running TA-only (fully functional)"
    },
    telegram: {
      status: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? "ok" : "unconfigured",
      detail: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? "configured" : "TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not set \u2014 no notifications"
    },
    state: env.STATE_KV ? "kv" : "memory",
    usage
  }, 200, cors);
}
async function assetsRoute(env, cors) {
  const otKey = env.OTCHARTS_API_KEY;
  return json({
    normal: NORMAL_ASSETS.map((a) => ({ ...a, note: a.id === "XAUUSD" && isDemoKey(env.TWELVEDATA_API_KEY) ? "needs a personal free Twelve Data key (demo key cannot serve it)" : a.note })),
    otc: OTC_ASSETS.map((a) => ({
      ...a,
      verified: !!otKey,
      note: otKey ? "live via authorized OTCharts feed" : "OTC LIVE DATA UNAVAILABLE \u2014 needs OTCHARTS_API_KEY (free tier: 5 instruments)"
    })),
    otcAvailable: !!otKey
  }, 200, cors);
}
var CANDLE_ASSET_RE = /^[A-Z]{6}(_otc)?$/;
async function candlesRoute(request, env, cors) {
  const url = new URL(request.url);
  const market = url.searchParams.get("market") === "OTC" ? "OTC" : "NORMAL";
  const asset = (url.searchParams.get("asset") ?? "").trim();
  const timeframe = url.searchParams.get("tf") === "M5" ? "M5" : "M1";
  if (!CANDLE_ASSET_RE.test(asset)) return json({ error: "invalid asset id" }, 400, cors);
  const info = findAsset(market, asset);
  if (!info) return json({ error: `unknown asset ${asset} for market ${market}` }, 404, cors);
  const providers = buildProviders(env);
  const provider = findProvider(providers, market, asset);
  if (!provider) return json({ error: "no provider serves this asset" }, 404, cors);
  const outputSize = timeframe === "M1" ? DEFAULTS.candlesM1 : DEFAULTS.candlesM5;
  const result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize });
  if (result.error || !result.sourced) {
    return json({ error: result.error ?? "provider failed", provider: provider.id }, result.status ?? 502, cors);
  }
  return json({ ...result.sourced }, 200, cors);
}
async function analyzeRoute(request, env, cors) {
  let body2;
  const rawText = await request.text();
  try {
    body2 = rawText ? JSON.parse(rawText) : {};
  } catch {
    return json({ error: "invalid JSON body" }, 400, cors);
  }
  const market = body2.market === "OTC" ? "OTC" : body2.market === "NORMAL" ? "NORMAL" : void 0;
  if (!market) return json({ error: "market must be OTC or NORMAL" }, 400, cors);
  const asset = typeof body2.asset === "string" ? body2.asset.trim() : "";
  if (!CANDLE_ASSET_RE.test(asset)) return json({ error: "invalid asset id" }, 400, cors);
  const info = findAsset(market, asset);
  if (!info) return json({ error: `unknown asset ${asset} for market ${market}` }, 404, cors);
  const timeframe = body2.timeframe === "M5" ? "M5" : body2.timeframe === "M1" ? "M1" : void 0;
  if (!timeframe) return json({ error: "timeframe must be M1 or M5" }, 400, cors);
  const minConfidence = clampConfidence(Number(body2.minConfidence ?? 65));
  const notifyWait = body2.notifyWait === true;
  if (market === "OTC" && !env.OTCHARTS_API_KEY) {
    return otcUnavailable(cors, "OTCHARTS_API_KEY not configured");
  }
  const providers = buildProviders(env);
  const provider = findProvider(providers, market, asset);
  if (!provider) return json({ error: "no provider serves this asset" }, 404, cors);
  const usage = await getUsage(env);
  const cap = Number(env.DAILY_TWELVEDATA_CAP ?? DEFAULTS.dailyTwelvedataCap);
  if (provider.id === "twelvedata" && usage.twelvedataCreditsToday >= cap) {
    const msg = "Twelve Data daily budget cap reached \u2014 normal-market analysis paused until the counter resets at 00:00 UTC";
    void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("data", msg));
    return json({ error: msg }, 429, cors);
  }
  const outputSize = timeframe === "M1" ? DEFAULTS.candlesM1 : DEFAULTS.candlesM5;
  let result;
  if (provider.id === "twelvedata") {
    await countTdUse(env);
    result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize });
  } else {
    await countOtUse(env);
    result = await provider.fetchCandles({ market, assetId: asset, timeframe, outputSize });
  }
  if (result.error || !result.sourced) {
    const status = result.status ?? 502;
    if (market === "OTC") return otcUnavailable(cors, result.error ?? "OTC feed failed");
    void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("data", `Provider ${provider.id}: ${result.error}`));
    return json({ error: result.error ?? "provider failed", provider: provider.id }, status, cors);
  }
  const sourced = result.sourced;
  const candles = sourced.candles;
  const lastKey = lastSignalKey(market, asset, timeframe);
  const last = await getLastSignal(env, lastKey);
  const lastSignal = last ? { direction: last.direction, time: last.time, candleTime: last.candleTime } : null;
  const now = Date.now();
  const out = runPipeline({
    market,
    asset,
    timeframe,
    candles,
    fetchedAt: sourced.fetchedAt,
    now,
    providerLabel: sourced.providerLabel,
    minConfidence,
    filterState: null,
    lastSignal,
    maxFreshSeconds: DEFAULTS.freshnessMaxSeconds
  });
  const signal = out.signal;
  const currentCandleTime = candles.length ? candles[candles.length - 1].time : 0;
  const entry = signal;
  let telegram = null;
  let aiNarration = null;
  if (signal.direction !== "WAIT") {
    const key = historyKey(market, asset, timeframe, currentCandleTime);
    const history = await getHistory(env);
    if (!history.some((h) => h.key === key)) {
      aiNarration = await narrate({ apiKey: env.GRSAI_API_KEY, model: env.GRSAI_MODEL, baseUrl: env.GRSAI_BASE_URL }, signal, out.engine.snapshot);
      if (!aiNarration && env.GRSAI_API_KEY) {
        void sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, failureMessage("ai", "GRSAI narration failed \u2014 TA signal stands"));
      }
      telegram = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, formatSignalMessage(signal));
      await recordSignal(env, { key, signal, aiNarrationModel: aiNarration?.model ?? null }, lastKey);
    }
  } else if (notifyWait) {
    telegram = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, formatSignalMessage(signal));
  }
  const response = {
    signal: entry,
    candles,
    indicators: out.indicators,
    zones: {
      support: out.engine.supportLevels,
      resistance: out.engine.resistanceLevels,
      fairValueGaps: out.engine.zones.fvgs.map((f) => ({ from: f.from, to: f.to, startIdx: f.startIdx, endIdx: f.endIdx, bias: f.bias })),
      supplyZones: out.engine.zones.supply.map((z) => ({ low: z.low, high: z.high, startIdx: z.startIdx })),
      demandZones: out.engine.zones.demand.map((z) => ({ low: z.low, high: z.high, startIdx: z.startIdx }))
    },
    events: out.engine.events.slice(-12),
    aiNarration,
    telegram,
    blockedBy: out.blockedBy.map((b) => ({ filter: b.filter, reason: b.reason }))
  };
  return json(response, 200, cors);
}
function otcUnavailable(cors, detail) {
  return json({
    error: "OTC LIVE DATA UNAVAILABLE \u2014 NO VERIFIED SIGNAL",
    detail,
    otc: false
  }, 503, cors);
}
async function historyRoute(env, cors) {
  const history = await getHistory(env);
  return json({ entries: history.slice(0, 50) }, 200, cors);
}
async function clearHistoryRoute(request, env, cors) {
  if (!env.ADMIN_KEY || request.headers.get("x-admin-key") !== env.ADMIN_KEY) {
    return json({ error: "unauthorized" }, 401, cors);
  }
  await clearHistory(env);
  return json({ ok: true }, 200, cors);
}
async function notifyTestRoute(request, env, cors) {
  if (!env.ADMIN_KEY || request.headers.get("x-admin-key") !== env.ADMIN_KEY) {
    return json({ error: "unauthorized" }, 401, cors);
  }
  const r = await sendTelegram({ botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID }, "\u2705 <b>POCKET AI SIGNAL PRO</b>\nTelegram notifications are working.");
  return json({ sent: r.sent, error: r.error }, r.sent ? 200 : 502, cors);
}
export {
  index_default as default
};
//# sourceMappingURL=worker.js.map
