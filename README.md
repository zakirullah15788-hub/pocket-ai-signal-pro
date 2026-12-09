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

- **Repository**: https://github.com/zakirullah15788-hub/pocket-ai-signal-pro — 68 files, verified via API.
- **CI**: `tests` workflow green on every push (typecheck + 50 tests + both builds) — https://github.com/zakirullah15788-hub/pocket-ai-signal-pro/actions
- **Frontend LIVE**: https://zakirullah15788-hub.github.io/pocket-ai-signal-pro/ — GitHub Pages runs in legacy branch mode: the repo root (`index.html` + `assets/` + `.nojekyll`) is the published site; the `pages-build-deployment` workflow rebuilds it on every push. The `deploy frontend` workflow detects this mode and skips its `deploy-pages` step cleanly (green run, no conflicts).
- **Worker (backend)**: the ready-to-deploy bundle is committed at [`dist/worker.js`](dist/worker.js) (rebuilt by CI on every push). It has been verified running on the real Cloudflare edge (temporary preview deploy, `/health` 200). Deploy it to your own account in ~3 minutes from a phone: dash.cloudflare.com → Workers & Pages → Create → Worker → paste `dist/worker.js` → add secrets (`.env.example` lists them; docs/DEPLOYMENT.md has the full walkthrough). Then paste the Worker URL once into the app's ⚙ Settings.
- **Data**: normal markets run on Twelve Data. The verified live chain used the documented demo key (EUR/USD only — 28/28 E2E checks passed, worker-vs-direct-provider drift 0.000000, M5 bars exactly 5-minute spaced); for all majors get a free key at https://twelvedata.com/pricing and set it as the Worker secret `TWELVEDATA_API_KEY`.
- **OTC**: without an authorized OTCharts key the app shows the honest 503 banner — never forex-substituted prices (verified live, exact banner text).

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
