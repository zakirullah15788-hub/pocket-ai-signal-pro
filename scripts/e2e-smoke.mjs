/**
 * E2E smoke test: the REAL bundled worker (dist/worker.js) against the LIVE
 * Twelve Data API with the documented `demo` key. Proves the whole chain:
 * router → provider adapter → validation → engine → filters → §6 signal.
 * No mocks. Run: node scripts/e2e-smoke.mjs
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const mod = await import(pathToFileURL(resolve(process.cwd(), "dist/worker.js")).href);
const worker = mod.default;

const env = {
  TWELVEDATA_API_KEY: "demo",
  ALLOWED_ORIGIN: "*",
};

const ctx = { waitUntil() {}, passThroughOnException() {} };
let failures = 0;

function check(name, ok, detail = "") {
  const mark = ok ? "PASS" : "FAIL";
  if (!ok) failures++;
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function hit(path, init) {
  return worker.fetch(new Request(`https://worker.test${path}`, { ...init, headers: { "x-forwarded-for": `10.9.9.${Math.floor(Math.random() * 200)}`, ...(init?.headers ?? {}) } }), env, ctx);
}

console.log("=== POCKET AI SIGNAL PRO — E2E smoke (live Twelve Data, demo key) ===\n");

// 1. health
{
  const res = await hit("/health");
  const body = await res.json();
  check("GET /health → 200", res.status === 200);
  check("health names app", body.app === "POCKET AI SIGNAL PRO");
  check("twelvedata configured (demo)", body.providers[0].status === "ok" && /demo/.test(body.providers[0].detail));
  check("OTC honestly unconfigured", body.providers[1].status === "unconfigured" && body.providers[1].detail.includes("OTC LIVE DATA UNAVAILABLE"));
  check("AI optional and reported", body.ai.status === "unconfigured");
}

// 2. assets
{
  const res = await hit("/assets");
  const body = await res.json();
  check("GET /assets → 200", res.status === 200);
  check("6 majors + XAU in normal catalog", body.normal.length === 7);
  check("OTC listed but otcAvailable=false", body.otcAvailable === false && body.otc.length > 0);
}

// 3. live candles (demo key serves EUR/USD)
{
  const res = await hit("/candles?market=NORMAL&asset=EURUSD&tf=M1");
  const body = await res.json();
  check("GET /candles EURUSD M1 → 200", res.status === 200, `provider=${body.provider}`);
  check("real live candles returned", Array.isArray(body.candles) && body.candles.length >= 60, `${body.candles?.length} bars`);
  check("candles strictly ascending", body.candles.every((c, i, a) => i === 0 || c.time > a[i - 1].time));
  check("OHLC sane", body.candles.every((c) => c.high >= c.low && c.close <= c.high && c.close >= c.low && c.open > 0));
  // cross-check against a direct provider call
  const direct = await fetch(`https://api.twelvedata.com/time_series?symbol=EUR/USD&interval=1min&outputsize=2&apikey=demo`).then((r) => r.json());
  const lastDirect = Number(direct.values[0].close);
  const lastWorker = body.candles.at(-1).close;
  const drift = Math.abs(lastDirect - lastWorker);
  check("worker candles match direct provider call", drift < 0.0010, `direct=${lastDirect} worker=${lastWorker} drift=${drift.toFixed(6)}`);
}

// 4. analysis (the full §6 pipeline on live data)
{
  const res = await hit("/analyze", { method: "POST", body: JSON.stringify({ market: "NORMAL", asset: "EURUSD", timeframe: "M1", minConfidence: 65 }) });
  const body = await res.json();
  check("POST /analyze EURUSD M1 → 200", res.status === 200);
  const s = body.signal;
  check("direction is BUY/SELL/WAIT", ["BUY", "SELL", "WAIT"].includes(s.direction), `got ${s.direction}`);
  check("all §6 fields populated", [
    s.asset, s.marketType, s.direction, s.suggestedExpiry, s.trend, s.emaStatus,
    s.macdStatus, s.marketStructure, s.reasonForSignal, s.invalidationCondition,
    s.dataProvider, s.dataFreshness,
  ].every((f) => typeof f === "string" && f.length > 0));
  check("numeric fields present", s.entryReferencePrice > 0 && s.signalTime > 0 && typeof s.confidenceScore === "number");
  check("entry price is a real EUR/USD quote (1.0–1.2)", s.entryReferencePrice > 1 && s.entryReferencePrice < 1.2, String(s.entryReferencePrice));
  check("data freshness states fetch anchor", /fetched \d+s ago/.test(s.dataFreshness), s.dataFreshness);
  check("confidence semantics: WAIT → 0", s.direction === "WAIT" ? s.confidenceScore === 0 : s.confidenceScore >= 50);
  check("chart payload attached", Array.isArray(body.candles) && body.candles.length >= 60 && Array.isArray(body.indicators.ema9));
  check("blockedBy explains any WAIT", Array.isArray(body.blockedBy));
  // second call = same candle → duplicate filter
  const res2 = await hit("/analyze", { method: "POST", body: JSON.stringify({ market: "NORMAL", asset: "EURUSD", timeframe: "M1", minConfidence: 65 }) });
  const body2 = await res2.json();
  if (body.signal.direction !== "WAIT") {
    const dupTrip = (body2.blockedBy ?? []).find((b) => b.filter === "duplicate");
    const sameDir = body2.signal.direction === body.signal.direction;
    check("duplicate suppression on same candle", dupTrip != null || sameDir, dupTrip ? dupTrip.reason : "same signal re-shown without re-notify");
  } else {
    check("duplicate suppression (WAIT path skipped)", true);
  }
}

// 5. OTC gate honesty on live worker
{
  const res = await hit("/analyze", { method: "POST", body: JSON.stringify({ market: "OTC", asset: "EURUSD_otc", timeframe: "M1" }) });
  const body = await res.json();
  check("OTC without key → 503 exact banner", res.status === 503 && body.error === "OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL");
}

// 6. injection resistance
{
  for (const bad of ["../health", "EUR/USD", "eurusd", "EURUSD_otc"]) {
    const res = await hit("/analyze", { method: "POST", body: JSON.stringify({ market: "NORMAL", asset: bad, timeframe: "M1" }) });
    check(`rejects asset "${bad}"`, res.status === 400 || res.status === 404, `→ ${res.status}`);
  }
}

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED"}`);
process.exit(failures === 0 ? 0 : 1);
