# Security model

## Where every secret lives

| Secret | Lives in | Ever sent to browser? |
|---|---|---|
| `TWELVEDATA_API_KEY` | Cloudflare Worker secret | never |
| `OTCHARTS_API_KEY` | Cloudflare Worker secret | never |
| `GRSAI_API_KEY` | Cloudflare Worker secret | never |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Cloudflare Worker secret | never |
| `ADMIN_KEY` | Worker secret; the *value* is typed into the app's settings by you and stored in your phone's localStorage — the app sends it only as a request header to your own worker | value never logged |
| Worker URL | localStorage on your phone (it's a public URL, not a credential) | n/a |

The frontend bundle contains **zero** keys. `GET /health` exposes statuses and counters, never key material. `.env.example` documents names only; `.env*` is git-ignored.

## Transport & headers

- All provider calls go **worker → provider** over HTTPS from Cloudflare's network.
- Browser → worker is HTTPS (workers.dev / pages.dev enforce it).
- Responses: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, CORS restricted to your `ALLOWED_ORIGIN`.

## Input validation (all enforced before any provider call)

- Asset ids: `^[A-Z]{6}(_otc)?$` — rejects traversal, injection, and non-canonical ids (tested).
- Market/timeframe: strict enum; min confidence clamped 50–85; JSON body size bounded by the platform.
- Unknown fields are ignored, never reflected.

## Abuse resistance

- Sliding-window rate limit per IP (20/min anonymous, 120/min admin), KV-backed when bound, memory otherwise.
- `/notify-test` and history-clearing require `x-admin-key`.
- Duplicate suppression: one actionable signal per asset/timeframe/candle — also caps provider and Telegram spend.

## What this app will never do (by design and by code)

- Never logs into Pocket Option; no SSID, no cookies, no session tokens, no credentials of any kind.
- Never scrapes Pocket Option's private endpoints or reverse-engineers its WebSockets.
- Never places, simulates placing, or automates trades; no CALL/PUT automation; no balance management.
- Never collects sensitive trading-account information.
- Never fabricates market data: OTC without an authorized feed is a hard 503; provider failures are surfaced verbatim; test fixtures exist only under `tests/` and never ship to the worker.
- Never promises profits: every signal/notification carries the "analysis only, not guaranteed" line; confidence is a transparent technical score.

## Responsible disclosure / key rotation

- Rotate any key by replacing the Worker secret and redeploying — no code changes.
- If you ever leak `ADMIN_KEY`, rotate it the same way; it gates only /notify-test and history-clearing, not provider calls.
