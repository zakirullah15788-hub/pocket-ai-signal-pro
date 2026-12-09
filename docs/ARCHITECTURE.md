# Architecture

```
                      ┌─────────────────────────────────────────────┐
                      │            Cloudflare Worker                │
                      │  (single source of truth; ALL secrets)      │
 Android browser      │                                             │
 ┌────────────┐       │  router (worker/src/index.ts)               │
 │ React SPA  │──HTTPS▶  /health /assets /candles /analyze          │
 │ Pages/GH-P │       │        │                                   │
 │ no secrets │       │        ▼                                   │
 └────────────┘       │  providers/ (CandleProvider adapter)        │
                      │    ├─ TwelveDataProvider  ──▶ api.twelvedata.com (NORMAL, live)
                      │    └─ OtchartsProvider    ──▶ otcharts.com        (OTC, authorized feed only)
                      │        │ validated SourcedCandles (never faked)
                      │        ▼                                   │
                      │  shared/src/pipeline.ts                     │
                      │    validate → freshness(fetch-anchored)     │
                      │    → engine (weighted score, §5)            │
                      │    → filters (§8) → §6 signal               │
                      │        │              │                      │
                      │        ▼              ▼                      │
                      │  ai/grsai.ts     notify/telegram.ts          │
                      │  (narration       (alerts + signals)         │
                      │   only, may       ──▶ api.telegram.org       │
                      │   fail silently)  ──▶ grsaiapi.com           │
                      │                                             │
                      │  state.ts: history + dedupe + usage (KV/memory)│
                      │  ratelimit.ts: 20/min per IP (KV/memory)     │
                      └─────────────────────────────────────────────┘
```

## Modules

| Path | Responsibility |
|---|---|
| `shared/src/types.ts` | canonical types (`Candle`, `Signal` §6, `AnalyzeResponse`) |
| `shared/src/assets.ts` | verified catalogs (6 majors + XAU; OTC ids with `_otc` suffix) |
| `shared/src/indicators.ts` | EMA, RSI (Wilder), MACD, Bollinger, ATR — pure functions |
| `shared/src/patterns.ts` | candlestick patterns (marubozu, hammer, star, doji, engulfing, thrusts) |
| `shared/src/structure.ts` | swings, S/R clustering, BOS, CHoCH, liquidity sweeps, FVG, supply/demand |
| `shared/src/validate.ts` | candle validation (OHLC sanity, ascending times, gaps, depth) + fetch-anchored freshness |
| `shared/src/engine.ts` | weighted scoring (structure 30 / EMA 20 / RSI 15 / MACD 15 / price action 10 / zones 10), hard-conflict WAITs |
| `shared/src/filters.ts` | §8: confidence, depth, trend, volatility corridor, freshness, cooldown, duplicate |
| `shared/src/pipeline.ts` | composes the above; clamps client confidence 50–85 |
| `worker/src/index.ts` | routes, input validation, OTC gate, budget caps, dedupe, Telegram |
| `worker/src/providers/index.ts` | `CandleProvider` adapter + Twelve Data & OTCharts implementations |
| `worker/src/ai/grsai.ts` | OpenAI-compatible narration with direction sanity check |
| `worker/src/notify/telegram.ts` | signal + failure messages |
| `worker/src/state.ts`, `ratelimit.ts`, `env.ts` | persistence, limits, config |
| `frontend/src/*` | React SPA: 17 dashboard sections, canvas charts, settings |

## Key design decisions

1. **One engine, two consumers.** Worker imports `shared/` as the authoritative signal source; frontend imports only types. No indicator ever runs in the browser — the client can't tamper with scoring.
2. **Fetch-anchored freshness.** Twelve Data forex datetimes carry no timezone; freshness is measured from the worker's fetch wall-clock, so a cached/stale provider response can never masquerade as live (§4, §8 stale-data filter).
3. **Provider errors are terminal and verbatim.** A failing OTC feed never falls back to normal-market data; a failing Twelve Data call never falls back to another provider. The UI shows the real provider status.
4. **The AI is a passenger.** GRSAI sees a frozen snapshot (JSON) computed by the TA engine; it can only narrate. Failures return `null` and the signal stands.
5. **Dedupe before side effects.** History-key check happens before narration and Telegram, so a repeated analyze of the same candle costs zero extra provider/AI/Telegram quota.
6. **Budget caps under the provider's own limits.** Twelve Data self-caps at 720 (of 800) so operational mistakes never burn the whole day.

## Test pyramid

| Layer | Files | What's covered |
|---|---|---|
| Unit | `tests/unit/shared.test.ts` (33) | indicator math, structure labels, validation failures, engine scoring, filter trips, §6 completeness |
| Integration | `tests/worker/index.test.ts` (17) | routes with mocked fetch: OTC gate, GRSAI/Telegram fallbacks, dedupe, rate limit, budget cap, injection |
| E2E | `scripts/e2e-smoke.mjs` (28 checks) | the built worker against the **live** Twelve Data API (demo key), including a cross-check of worker candles vs a direct provider call |
