# POCKET AI SIGNAL PRO

A Pocket Option market **analysis and signal** platform. It generates BUY / SELL / WAIT technical signals from **verified, real market data**, adds optional **GRSAI** AI narration, and sends **Telegram** notifications.

> It never places trades, never logs into Pocket Option, and never touches your broker account. You decide whether to trade manually.

## What it is

- **Normal markets**: EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CHF, USD/CAD, XAU/USD — real-time candles from Twelve Data (verified free plan: 800 API credits/day, 8/min, 1min & 5min intervals).
- **OTC markets**: only through an authorized feed (OTCharts). Without it, the app shows **"OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL"** and never substitutes normal-market forex prices for OTC prices. Ever.
- **Signals**: every signal carries the full §6 format — asset, direction, entry reference, timeframe, expiry, transparent confidence score, trend, RSI, EMA status, MACD, structure, support/resistance, reason, invalidation, provider, freshness.
- **AI (GRSAI)**: optional narration layer. It reads a frozen precomputed snapshot — it cannot invent prices or indicators. Without a key the app is fully functional TA-only.

## Verified architecture

```
Android browser ──> Cloudflare Pages (static React+TS+Tailwind, no secrets)
                 └─> Cloudflare Worker (ALL keys, providers, TA engine, GRSAI, Telegram)
                        ├─ Twelve Data  (NORMAL markets, live, verified 2026-12-08)
                        ├─ OTCharts      (OTC, authorized feed, opt-in key)
                        ├─ GRSAI        (optional AI narration, OpenAI-compatible /v1/chat/completions)
                        └─ Telegram Bot  (notifications)
```

Shared TS core (`shared/src`) holds types, indicators, structure analysis, validation, engine, filters, pipeline — imported by both worker (authoritative) and frontend (rendering types only). No Supabase needed: state is worker memory or KV.

## Quick verification of the whole chain (no keys needed)

```bash
npm install
npm run check          # typecheck + 50 unit/integration tests
npm run build:worker
node scripts/e2e-smoke.mjs   # 28 live checks against Twelve Data's documented demo key
```

The demo key serves EUR/USD only; other majors need your own **free** key (10 seconds, no card: https://twelvedata.com/pricing).

## App routes (worker)

| Route | What |
|---|---|
| `GET /health` | provider / AI / Telegram / state status + usage counters |
| `GET /assets` | verified catalogs, OTC availability flag |
| `GET /candles?market=&asset=&tf=` | validated live candles |
| `POST /analyze` | full §6 signal + chart/indicator/zone/event payloads |
| `GET /history` | recorded actionable signals |
| `POST /notify-test` (x-admin-key) | sends a Telegram test message |

## Docs

- [DEPLOYMENT.md](docs/DEPLOYMENT.md) — Android-only path: GitHub (mobile web) + Cloudflare.
- [DATA_PROVIDERS.md](docs/DATA_PROVIDERS.md) — what was verified, live, on 2026-12-08; substitution rules.
- [GRSAI_SETUP.md](docs/GRSAI_SETUP.md) · [TELEGRAM_SETUP.md](docs/TELEGRAM_SETUP.md) · [USAGE_LIMITS.md](docs/USAGE_LIMITS.md)
- [SECURITY.md](docs/SECURITY.md) — where every key lives; what this app refuses to do.
- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — module map and data flow.

## Live status (2026-12-09)

- **Repository**: https://github.com/zakirullah15788-hub/pocket-ai-signal-pro — pushed and verified (all 63 files).
- **CI**: `tests` workflow green on every push (typecheck + 50 tests + both builds) — https://github.com/zakirullah15788-hub/pocket-ai-signal-pro/actions
- **Frontend**: the deploy workflow builds and publishes on every `frontend/**` push. To light up the GitHub Pages URL, flip the one-time toggle once: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The next push (or any re-run) deploys to:
  `https://zakirullah15788-hub.github.io/pocket-ai-signal-pro/`
  Until then the workflow detects the missing Pages site and skips deploy with a green run and a visible notice (it never fails the build for this).
- **Worker (backend)**: the ready-to-deploy bundle is committed at [`dist/worker.js`](dist/worker.js) (built by CI on every push). Deploy it on a phone in ~3 minutes: dash.cloudflare.com → Workers & Pages → Create → Worker → paste `dist/worker.js` → add your secrets (see `.env.example` and docs/DEPLOYMENT.md). No Cloudflare account connection or wrangler CLI needed.
- **Data**: normal markets run on Twelve Data. The sandbox-verified live chain used the documented demo key (EUR/USD only, 28/28 E2E checks passed); for all majors get a free key at https://twelvedata.com/pricing and set it as the Worker secret `TWELVEDATA_API_KEY`.
- **OTC**: without an authorized OTCharts key the app shows the honest 503 banner — never forex-substituted prices.

## Honest limitations

- Free tiers are finite — see USAGE_LIMITS.md. The worker self-caps Twelve Data at 720 credits/day and tells you before hitting the wall.
- OTC free tier (OTCharts) is 200 requests the first month, 5 instruments, REST only (no live streaming) — enough for periodic M1 analysis, not continuous ticks.
- XAU/USD on Twelve Data Basic: commodity market data is listed as unavailable on the free plan; the worker reports the provider's real answer and never fabricates candles.
- Twelve Data forex `datetime` values carry no timezone; this app anchors data freshness to fetch wall-clock and uses provider datetimes for ordering only.
- No signal is a profit promise. Confidence is a transparent technical score, not a win probability.

## Repo layout

```
shared/src/    types, assets, indicators, patterns, structure, validate, engine, filters, pipeline
worker/src/    index (router), env, ratelimit, state, providers/, ai/, notify/
frontend/src/  App, components/, lib/api
tests/         unit (shared) + worker (mocked fetch) + fixtures (labelled test-only)
scripts/       e2e-smoke.mjs
docs/          all guides
```
