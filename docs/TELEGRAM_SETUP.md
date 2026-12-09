# Telegram setup (optional notifications)

## 1. Create the bot (3 minutes, in the Telegram app)

1. Search **@BotFather** → Start.
2. Send `/newbot` → choose a display name (e.g. "Pocket AI Signal Pro") → choose a username ending in `bot` (e.g. `pocket_ai_signal_<you>_bot`).
3. BotFather replies with the **bot token** (`123456789:AA...`). Copy it.

## 2. Get your chat id

1. Send any message to your new bot (e.g. "hi") — this opens the chat.
2. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in Chrome; find `"chat":{"id":123456789,...}`. That number is your chat id. (For groups, invite the bot, then use the group's negative id.)

## 3. Configure the worker

Worker Settings → Variables and Secrets:

| Type | Name | Value |
|---|---|---|
| Secret | `TELEGRAM_BOT_TOKEN` | `123456789:AA...` |
| Secret | `TELEGRAM_CHAT_ID` | `123456789` |

## 4. Verify

```bash
curl -X POST <worker-url>/notify-test -H "x-admin-key: <your ADMIN_KEY>"
→ {"sent": true}
```
You should receive "✅ POCKET AI SIGNAL PRO — Telegram notifications are working." in Telegram.

## What gets sent

| Event | Message |
|---|---|
| New actionable BUY/SELL | full formatted signal (direction, expiry, confidence, levels, reason, invalidation, provider, freshness) |
| WAIT | only if you enable "WAIT updates" in the app's settings |
| Data feed failure | ⚠️ DATA CONNECTION FAILURE (provider's real error text) |
| OTC feed unavailable | 🟠 OTC FEED UNAVAILABLE |
| AI service failure | 🤖 AI SERVICE UNAVAILABLE (TA continues) |

Every notification ends with: *"Analysis only — you decide whether to trade. Never guaranteed."*

## Notes

- Credentials live only in worker secrets; the browser never sees them.
- Telegram Bot API is free. Rate is trivial for personal use (a few messages/hour at most, thanks to duplicate suppression).
- If you stop receiving messages, re-run `/notify-test`; the `error` field gives Telegram's reason (e.g. "chat not found" means the chat id is wrong).
