# GRSAI setup (optional AI narration)

GRSAI (https://grsai.ai) is an AI model API aggregator. This project uses its OpenAI-compatible chat endpoint strictly as a **narration layer**: the worker computes the full technical analysis first, then asks GRSAI to explain the frozen snapshot in plain English. The AI never generates market data, never computes indicators, never decides direction.

## 1. Get the key (5 minutes, free)

1. Open https://grsai.ai in Chrome (Android fine).
2. Register — you get **5000 free credits**.
3. Console → **API Keys** → create a key (`sk-...`). Copy it.

## 2. Configure the worker

Cloudflare dashboard → your worker → Settings → Variables and Secrets:

| Type | Name | Value |
|---|---|---|
| Secret | `GRSAI_API_KEY` | `sk-...` |
| Text | `GRSAI_MODEL` | `gemini-2.5-flash` (default) or any text model from https://grsai.ai/models |
| Text | `GRSAI_BASE_URL` | `https://grsaiapi.com` (default; you rarely need to set it) |

Verified live endpoint shape (probed 2026-12-08):

```
POST https://grsaiapi.com/v1/chat/completions
Authorization: Bearer sk-...
{ "model": "gemini-2.5-flash", "messages": [ {role, content}... ] }
→ { choices: [ { message: { content } } ], model }
```

17 text models were listed on `GET /v1/models` at verification time (gemini and gpt families; token-priced, e.g. gemini-2.5-flash ¥0.3/M input). 5000 registration credits cover thousands of narrations at these prices.

## 3. Verify

1. `GET <worker>/health` → `ai.status: "ok"`.
2. Run an analysis from the app until an actionable signal fires — the signal card shows a cyan "GRSAI narration" block with the model name.
3. No narration block? Either no actionable signal fired (WAIT doesn't call the AI) or narration failed — the signal still stands (TA-only), by design.

## Failure behavior (tested)

- Invalid key / network error / model down → `aiNarration: null`, worker sends a Telegram "AI SERVICE UNAVAILABLE" alert if Telegram is configured, and the technical signal is delivered unchanged. The app never blocks on the AI.
- A narration that contradicts the snapshot direction is discarded (sanity check in `worker/src/ai/grsai.ts`).

## Cost control

- Narration is requested only when an actionable signal is emitted (not on WAIT, not on refreshes of the same candle) — see `worker/src/index.ts` dedupe before narrate.
- `max_tokens: 220` and a 12 s timeout per call.
