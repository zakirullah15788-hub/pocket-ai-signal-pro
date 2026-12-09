/**
 * Weighted scoring engine. Produces a direction + transparent 0–100 technical score.
 * Components (weights sum to 100):
 *   structure 30 | EMA alignment 20 | RSI 15 | MACD 15 | price action 10 | zones/FVG 10
 * A direction requires net score >= threshold with no hard conflict; otherwise WAIT.
 * The AI never touches this module: GRSAI narrates a snapshot produced here.
 */
import type { Candle, Direction, Signal, Timeframe } from "./types";
import { computeIndicators, round } from "./indicators";
import { detectPatterns, recentPatternText } from "./patterns";
import { analyzeStructure, findFvgs, supplyDemandZones, supportResistance } from "./structure";
import { freshness } from "./validate";

export interface ScoreComponent {
  name: string;
  weight: number;
  bull: number; // 0..1 contribution toward bullish
  bear: number; // 0..1 contribution toward bearish
  note: string;
}

export interface EngineResult {
  direction: Direction;
  score: number; // 0..100 confidence for the chosen direction
  components: ScoreComponent[];
  conflict: string | null; // hard conflict description, forces WAIT
  reasonForSignal: string;
  invalidation: string;
  structureLabel: string;
  trend: string;
  rsi: number | null;
  emaStatus: string;
  macdStatus: string;
  marketStructure: string;
  support: number | null;
  resistance: number | null;
  supportLevels: number[];
  resistanceLevels: number[];
  patternsText: string;
  zones: ReturnType<typeof supplyDemandZones> & { fvgs: ReturnType<typeof findFvgs> };
  events: ReturnType<typeof analyzeStructure>["events"];
  snapshot: object; // frozen snapshot for AI narration
}

export interface EngineInput {
  candles: Candle[];
  timeframe: Timeframe;
  minConfidence: number; // 0..100
}

const EXPIRY: Record<Timeframe, string> = { M1: "1–2 minutes (M1)", M5: "3–5 minutes (M5)" };

export function runEngine(input: EngineInput): EngineResult {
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

  // ---------- market structure ----------
  const st = analyzeStructure(candles);
  const sr = supportResistance(candles);
  const patterns = detectPatterns(candles);
  const fvgs = findFvgs(candles);
  const sd = supplyDemandZones(candles);

  // ---------- component scores ----------
  const comps: ScoreComponent[] = [];

  // structure (30)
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

  // EMA alignment (20)
  const bullAligned = ema9 > ema21 && ema21 > ema50;
  const bearAligned = ema9 < ema21 && ema21 < ema50;
  const priceAboveAll = last.close > ema9 && last.close > ema21 && last.close > ema50;
  const priceBelowAll = last.close < ema9 && last.close < ema21 && last.close < ema50;
  const emaBull = (bullAligned ? 0.7 : 0) + (priceAboveAll ? 0.3 : 0);
  const emaBear = (bearAligned ? 0.7 : 0) + (priceBelowAll ? 0.3 : 0);
  const emaStatus = bullAligned
    ? "9>21>50 aligned bullish"
    : bearAligned
      ? "9<21<50 aligned bearish"
      : `mixed (9:${round(ema9)} 21:${round(ema21)} 50:${round(ema50)})`;
  comps.push({ name: "EMA alignment", weight: 20, bull: emaBull, bear: emaBear, note: emaStatus });

  // RSI (15)
  const rsiMid = 50;
  const rsiBull = rsiV > rsiMid && rsiV < 75 ? (rsiV - 50) / 25 : rsiV >= 75 ? 0.4 : 0; // overbought trims score
  const rsiBear = rsiV < rsiMid && rsiV > 25 ? (50 - rsiV) / 25 : rsiV <= 25 ? 0.4 : 0;
  const rsiStatus = `RSI ${rsiV.toFixed(1)} ${rsiV >= 75 ? "(overbought)" : rsiV <= 25 ? "(oversold)" : ""}`.trim();
  comps.push({ name: "RSI", weight: 15, bull: rsiBull, bear: rsiBear, note: rsiStatus });

  // MACD (15)
  const macdBull = (macdHist > 0 ? 0.5 : 0) + (macdHist > macdPrev ? 0.5 : 0);
  const macdBear = (macdHist < 0 ? 0.5 : 0) + (macdHist < macdPrev ? 0.5 : 0);
  const macdStatus = macdHist > 0
    ? `histogram ${macdHist > macdPrev ? "expanding" : "fading"} above zero`
    : `histogram ${macdHist < macdPrev ? "expanding" : "fading"} below zero`;
  comps.push({ name: "MACD", weight: 15, bull: macdBull, bear: macdBear, note: macdStatus });

  // price action (10)
  const recentHits = patterns.filter((h) => h.idx >= n - 3);
  let paBull = 0, paBear = 0;
  for (const h of recentHits) {
    if (h.bias === "bull") paBull += 0.34;
    if (h.bias === "bear") paBear += 0.34;
  }
  paBull = Math.min(1, paBull); paBear = Math.min(1, paBear);
  // location bonus: reaction at support/resistance
  const nearSupport = sr.support != null && Math.abs(last.close - sr.support) < atrV * 0.5;
  const nearResistance = sr.resistance != null && Math.abs(last.close - sr.resistance) < atrV * 0.5;
  if (nearSupport) paBull = Math.min(1, paBull + 0.3);
  if (nearResistance) paBear = Math.min(1, paBear + 0.3);
  comps.push({ name: "Price action", weight: 10, bull: paBull, bear: paBear, note: recentPatternText(patterns, n) + (nearSupport ? " + reaction at support" : "") + (nearResistance ? " + reaction at resistance" : "") });

  // zones / FVG (10)
  let zoneBull = 0, zoneBear = 0;
  const zoneNotes: string[] = [];
  const bullFvg = fvgs.filter((f) => f.bias === "bull" && f.to - f.from > 0 && n - f.endIdx <= 30 && last.close >= f.from && last.close <= f.to + atrV);
  const bearFvg = fvgs.filter((f) => f.bias === "bear" && n - f.endIdx <= 30 && last.close <= f.to && last.close >= f.from - atrV);
  if (bullFvg.length) { zoneBull += 0.4; zoneNotes.push(`bull FVG ${round(bullFvg[0].from, 5)}–${round(bullFvg[0].to, 5)} in play`); }
  if (bearFvg.length) { zoneBear += 0.4; zoneNotes.push(`bear FVG ${round(bearFvg[0].from, 5)}–${round(bearFvg[0].to, 5)} in play`); }
  const inDemand = sd.demand.some((z) => last.close >= z.low - atrV * 0.3 && last.close <= z.high + atrV * 0.3);
  const inSupply = sd.supply.some((z) => last.close >= z.low - atrV * 0.3 && last.close <= z.high + atrV * 0.3);
  if (inDemand) { zoneBull += 0.4; zoneNotes.push("price in demand zone"); }
  if (inSupply) { zoneBear += 0.4; zoneNotes.push("price in supply zone"); }
  zoneBull = Math.min(1, zoneBull); zoneBear = Math.min(1, zoneBear);
  comps.push({ name: "Zones / FVG", weight: 10, bull: zoneBull, bear: zoneBear, note: zoneNotes.length ? zoneNotes.join("; ") : "no active zone interaction" });

  // ---------- aggregate ----------
  let bullScore = 0, bearScore = 0;
  for (const c of comps) { bullScore += c.weight * c.bull; bearScore += c.weight * c.bear; }
  bullScore = Math.round(bullScore); bearScore = Math.round(bearScore);

  const bullHardConflict = (st.trend === "bearish" && structureBull > 0 && !recentEvent) || rsiV <= 25;
  const bearHardConflict = (st.trend === "bullish" && structureBear > 0 && !recentEvent) || rsiV >= 75;

  let direction: Direction;
  let score = 0;
  let conflict: string | null = null;

  const side = bullScore >= bearScore ? bullScore : bearScore;
  const dirCandidate: Direction = bullScore >= bearScore ? "BUY" : "SELL";
  const oppScore = dirCandidate === "BUY" ? bearScore : bullScore;

  if (side < minConfidence) {
    direction = "WAIT"; score = 0;
  } else if (oppScore >= 35 && side - oppScore < 20) {
    direction = "WAIT";
    conflict = `conflicting indicators (bull ${bullScore} vs bear ${bearScore})`;
  } else if (dirCandidate === "BUY" && bullHardConflict) {
    direction = "WAIT"; conflict = `bullish entry blocked: ${st.trend === "bearish" ? "structure still bearish" : "RSI oversold"} (${rsiV.toFixed(1)})`;
  } else if (dirCandidate === "SELL" && bearHardConflict) {
    direction = "WAIT"; conflict = `bearish entry blocked: ${st.trend === "bullish" ? "structure still bullish" : "RSI overbought"} (${rsiV.toFixed(1)})`;
  } else {
    direction = dirCandidate;
    score = Math.round(side * 0.75 + (side - oppScore) * 0.25);
    score = Math.min(100, Math.max(0, score));
  }
  if (direction === "WAIT" && score === 0) score = Math.max(bullScore, bearScore);
  if (direction === "WAIT" && conflict == null && side >= minConfidence) {
    // filtered later by signal-filters; keep reasons explicit
  }

  const reason = direction === "WAIT"
    ? (conflict ?? (side < minConfidence ? `score ${side} below threshold ${minConfidence}` : "mixed readings"))
    : `${dirCandidate === "BUY" ? "Bullish" : "Bearish"} setup: ${comps.map((c) => `${c.name} ${Math.round(c.weight * (dirCandidate === "BUY" ? c.bull : c.bear))}%`).join(" · ")}`;

  const invalidation = direction === "BUY"
    ? `Invalid if price closes below support ${round(sr.support)} (or last swing low) on ${timeframe}`
    : direction === "SELL"
      ? `Invalid if price closes above resistance ${round(sr.resistance)} (or last swing high) on ${timeframe}`
      : `Setup void if ${timeframe} closes beyond the noted support/resistance before entry`;

  return {
    direction, score, components: comps, conflict, reasonForSignal: reason, invalidation,
    structureLabel: st.label, trend: st.label,
    rsi: round(rsiV, 1), emaStatus, macdStatus, marketStructure: recentEvent
      ? `${recentEvent.kind} ${recentEvent.bias} — ${recentEvent.detail} (${st.label})`
      : st.label,
    support: round(sr.support), resistance: round(sr.resistance),
    supportLevels: sr.supportLevels, resistanceLevels: sr.resistanceLevels,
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
      support: round(sr.support), resistance: round(sr.resistance),
      score: { bull: bullScore, bear: bearScore, direction, confidence: score },
    },
  };
}

export function buildSignal(
  er: EngineResult,
  ctx: {
    asset: string; market: "OTC" | "NORMAL"; timeframe: Timeframe;
    providerLabel: string; fetchedAt: number; now: number; entryRef: number | null;
  },
): Signal {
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
    reasonForSignal: er.direction === "WAIT"
      ? `${er.conflict ?? "mixed indicators"} — ${er.components.map((c) => `${c.name}: ${c.note}`).join(" · ")}`
      : er.reasonForSignal,
    invalidationCondition: er.invalidation,
    dataProvider: ctx.providerLabel,
    dataFreshness: fr.detail,
  };
}

export { EXPIRY as EXPIRY_MAP };
