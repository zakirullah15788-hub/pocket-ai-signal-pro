# Data providers — what was verified, live, on 2026-12-08

Every claim below was probed against the real service from the build environment during development. Nothing here is assumed.

## Twelve Data (NORMAL markets) — ACTIVE

- **Docs**: https://twelvedata.com/docs — endpoint `GET /time_series` verified live.
- **Auth**: `apikey` query parameter (free key from https://twelvedata.com/pricing).
- **Free tier (Basic)**: 800 API credits/day, 8/minute. Real-time forex included. No card. 1 credit per symbol request.
- **Intervals**: 1min and 5min both supported (probed live for EUR/USD).
- **Symbol format**: `EUR/USD` style (probed live).
- **Response**: `values[]` with `datetime, open, high, low, close, volume` (probed live).
- **Caveat 1 — timezone**: forex `datetime` values carry no timezone (observed stamps ≈UTC+11 while actual UTC clock differed). This app therefore anchors data freshness to **fetch wall-clock** and uses provider datetimes for ordering only.
- **Caveat 2 — XAU/USD**: commodity market data is listed as unavailable on the free Basic plan; the documented `demo` key also refuses it (401, verified). The catalog includes XAU/USD, but the worker reports the provider's real answer (e.g. 402/401) and never fabricates candles for it.
- **Caveat 3 — demo key**: the documented `demo` key serves only EUR/USD (verified: GBP/USD → 401). Used for CI/E2E only.

## OTCharts (OTC markets) — OPT-IN

- **Docs**: https://otcharts.com/pocket-option-api
- **Auth**: `Authorization: Bearer otc_live_...` (verified live: 401 with that exact instruction when missing/invalid).
- **What it is**: a third-party API that records Pocket Option's public price feed and serves it as JSON. It does NOT log into your Pocket Option, needs no SSID, no broker credentials (verified from their published docs). Redistribution of the feed is prohibited by their terms.
- **Free tier**: 200 requests the first month, 1 book, 5 instruments, REST only (no live streaming). Paid starts at $15/mo.
- **Endpoints**: `GET /v1/candles?venue=otc&symbol=EURUSD_otc&tf=60&limit=2` → JSON array `{time(unix s), open, high, low, close}` (from published docs).
- **Why this is the only OTC path**: Pocket Option has **no official public API** (their own blog: "Pocket Option doesn't offer direct API access"). All other "Pocket Option APIs" found are unofficial wrappers that log in as you with your SSID session token — using them would violate this project's security rules (§4: no scraping, no session tokens, no private endpoints).
- **Honest state**: without `OTCHARTS_API_KEY`, the OTC tab shows **"OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL"** (HTTP 503). OTC BUY/SELL is impossible in that state by design.

## GRSAI (AI narration) — OPTIONAL

- **Docs**: https://grsai.ai (console) — API verified live: `POST https://grsaiapi.com/v1/chat/completions`, `Authorization: Bearer sk-...`, OpenAI-compatible shape, 17 text models on `GET /v1/models` (verified unauthenticated). Default model used: `gemini-2.5-flash`.
- **Free**: 5000 credits on registration.
- **Role**: narration of a frozen precomputed snapshot only. It cannot invent prices, indicators, directions. Any failure → `aiNarration: null`, the technical signal stands.

## Telegram — OPTIONAL

- **Docs**: https://core.telegram.org/bots/api — `POST /bot<token>/sendMessage` (verified live by the notification tests; setup via @BotFather).
- Credentials live only in worker secrets.

## Substitution rules (enforced in code, not just words)

1. Normal forex prices are never used for OTC analysis — separate providers by market, and the OTC path hard-fails without its own authorized feed (`worker/src/index.ts` → `otcUnavailable`).
2. No synthetic candles in production paths — test fixtures live only in `tests/fixtures/` and are labelled as such.
3. Historical data is never presented as live — the freshness gate anchors to fetch time; stale data demotes the signal to WAIT.
4. Provider errors are surfaced verbatim (Twelve Data message / OTCharts error), never silently swapped for another source.

## Adding a provider later

Implement `CandleProvider` in `worker/src/providers/index.ts` (`id`, `label`, `serves()`, `fetchCandles()` returning either `sourced` or a verbatim `error`), then register it in `buildProviders()`. The engine only accepts validated canonical candles, so a new provider cannot bypass quality gates.
