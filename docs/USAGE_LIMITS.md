# Usage limits — the honest numbers

Nothing here is unlimited. Free tiers are finite; this app is engineered to stay inside them and to tell you when it can't.

## Twelve Data (free Basic)

| | |
|---|---|
| Hard limit | **800 credits/day** (resets 00:00 UTC), **8/minute** |
| This app's cap | 720/day by default (`DAILY_TWELVEDATA_CAP`) — keeps 80 credits for health checks and experiments |
| Cost per analyze | 1 credit (M1, 120 candles) or 1 credit (M5, 100 candles) |
| Budget math | 720/day ÷ 24 = **30 analyses/hour** sustained, or one asset+timeframe every 2 minutes |
| In practice | 6 majors × 2 timeframes × every 5 min = ~10 credits/5 min = 2 880/day — TOO MUCH. Use 2–3 assets, one timeframe, auto-refresh on 30 s only while you're actually watching |

When the cap is reached the worker returns 429 with a clear message (and a Telegram alert if configured). It waits for the UTC reset. It never borrows another provider silently.

## OTCharts (free tier)

| | |
|---|---|
| Hard limit | **200 requests the first month**, 1 book, 5 instruments, REST (no streaming) |
| This app's cap | counts every request, shown on `/health` (`otchartsRequestsThisMonth`) |
| Budget math | 200/month ≈ **6–7 requests/day** → check OTC pairs a few times a day, not continuously |
| After month 1 | you must move to a paid plan (from $15/mo) — the app keeps showing the counter so you see it coming |

## GRSAI

| | |
|---|---|
| Free credits | 5000 on registration (no card) |
| Cost per narration | one chat completion, `max_tokens: 220`; with the default model that's a tiny fraction of a cent per call |
| When it's called | only when an actionable BUY/SELL is emitted (never on WAIT, never twice for the same candle) |

## Cloudflare

| | |
|---|---|
| Workers free | 100 000 requests/day, 10 ms CPU per invocation — this app uses ~1–3 ms; you will never hit CPU |
| KV free | 100 000 reads/day, 1 000 writes/day — writes happen only when a signal is recorded or a rate-limit bucket updates |
| Pages free | unlimited bandwidth, 500 builds/month |

## Rate limits (this app, protecting providers)

- Anonymous: 20 requests/minute per IP (worker `/assets`, `/analyze`, ...).
- With `x-admin-key`: 120/minute.
- `GET /health` is exempt (cheap, cached client-side).

## What happens at the limits

| Wall | Behavior |
|---|---|
| Twelve Data 720 cap | 429 + "budget cap reached" + Telegram alert; resumes after 00:00 UTC |
| Twelve Data 800 hard | provider's real error surfaced verbatim; no substitution |
| OTCharts 200/month | provider error surfaced verbatim; OTC shows the unavailable banner until you upgrade or the month resets |
| GRSAI credits gone | narration silently off (`aiNarration: null`), TA unaffected |
| Rate limiter | 429 with `retryAfter` seconds |

## Recommended free-tier budget (one phone)

- Auto-refresh ON only while watching; OFF otherwise (⚙ → toggle).
- Track 1–2 normal assets on M1; check M5 manually when needed.
- Check OTC 3–5 times a day max.
- That's ~150 Twelve Data credits/day and ~5 OTCharts/day — comfortably inside every wall.
