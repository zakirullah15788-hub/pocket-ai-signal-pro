# Deployment — Android only, free tiers, no laptop

Every step below works in Chrome on Android. GitHub is used via its mobile website; Cloudflare has a first-class mobile web UI. Total cost: **0** (all free tiers).

Estimated time: ~30 minutes.

> **✅ LIVE STATUS (2026-12-09):** This stack is already deployed and verified:
> - **App:** https://zakirullah15788-hub.github.io/pocket-ai-signal-pro/ (GitHub Pages, legacy branch mode — repo root is the site)
> - **Worker:** https://pocket-ai-signal-pro.zakirullah15788.workers.dev (Cloudflare; KV-backed rate limit + state)
> - The frontend ships with the worker URL baked in — no ⚙ setup needed on first open.
> - Provider state: Twelve Data **demo key** (limited — replace with a personal free key for real usage), GRSAI AI narration **configured**, OTCharts **not set → OTC honestly unavailable**, Telegram **not set → no notifications**.
> - Verified live: `/health` 200, CORS exact-origin, 120 real candles on EUR/USD M1, honest WAIT verdicts, no key leakage. Remaining optional keys: a personal Twelve Data key, OTCharts, Telegram (see §0).

---

## 0. Accounts you need (create on your phone)

1. **GitHub** — https://github.com/signup (mobile site is fine).
2. **Cloudflare** — https://dash.cloudflare.com/sign-up (free plan).
3. **Twelve Data** — https://twelvedata.com/pricing → Get free API key (10 seconds, no card). Free forever: 800 credits/day, 8/min.
4. Optional: **GRSAI** — https://grsai.ai → register (5000 free credits) → dashboard → API Keys → create key.
5. Optional: **OTCharts** — https://otcharts.com → free account → your account page → create key (free tier: 1 book, 5 instruments, 200 requests first month).
6. Optional: **Telegram** — install the app; create a bot via @BotFather (see TELEGRAM_SETUP.md).

---

## 1. Create the GitHub repository

1. Open https://github.com/new in Chrome.
   - Repository name: `pocket-ai-signal-pro`
   - Visibility: **Private** (recommended; the frontend contains no secrets, but private is safer).
   - ✅ Add a README (you will replace it).
   - Create repository.
2. Upload the project: on the repo page tap **Add file → Upload files**.
   - Select all folders/files from your local project copy **except** `node_modules/`, `dist/`, `.env*`.
   - `.gitignore` in this repo already excludes them; if your file picker shows them, skip manually.
   - Commit message: `Initial commit — POCKET AI SIGNAL PRO`.
3. Verify the upload: you should see `shared/`, `worker/`, `frontend/`, `tests/`, `docs/`, `scripts/` at the repo root.

> GitHub's mobile web upload does not preserve empty directories; every directory in this project contains files, so this is safe.

---

## 2. Deploy the Cloudflare Worker (the brain — all keys live here)

1. Open https://dash.cloudflare.com → **Workers & Pages** (mobile menu).
2. **Create application → Create Worker**:
   - Name: `pocket-ai-signal-pro`
   - Deploy. You get `https://pocket-ai-signal-pro.<your-subdomain>.workers.dev`.
3. Open the worker → **Edit code** (Quick edit).
   - Delete the sample code, paste the entire content of `dist/worker.js` (built by `npm run build:worker` — this single file bundles shared+worker).
   - Deploy.
4. Back in the worker → **Settings → Variables and Secrets**. Add:

| Type | Name | Value | Required |
|---|---|---|---|
| Secret | `TWELVEDATA_API_KEY` | your Twelve Data key (`demo` works for a first test) | ✅ |
| Secret | `OTCHARTS_API_KEY` | your OTCharts key | optional (OTC data) |
| Secret | `GRSAI_API_KEY` | your GRSAI key | optional (AI narration) |
| Text | `GRSAI_MODEL` | `gemini-2.5-flash` (or any model from grsai.ai /models) | optional |
| Text | `GRSAI_BASE_URL` | `https://grsaiapi.com` | optional |
| Secret | `TELEGRAM_BOT_TOKEN` | from @BotFather | optional |
| Secret | `TELEGRAM_CHAT_ID` | your chat id | optional |
| Secret | `ADMIN_KEY` | any long random string (keyboard-mash 20+ chars) | recommended |
| Text | `ALLOWED_ORIGIN` | your Pages URL, set after step 3 (e.g. `https://<you>.github.io`) | recommended |
| Text | `DAILY_TWELVEDATA_CAP` | `720` (default; keeps 80 of 800 free credits for ops) | optional |
| Text | `RATE_LIMIT_KV`/`STATE_KV` | bind in the dashboard instead, see below | optional |

5. (Recommended) Bind KV namespaces: Storage & Databases → KV → Create namespace twice:
   - `pocket-ai-rate-limit` → in worker Settings → Bindings → add as `RATE_LIMIT_KV`
   - `pocket-ai-state` → add as `STATE_KV`
   KV makes rate limiting and signal history persist across worker restarts. Without them the app still works (memory mode, honestly reported on /health).

6. Verify the worker: open `https://pocket-ai-signal-pro.<you>.workers.dev/health` in Chrome. You should see JSON with every integration's status. Then run the checks in DEPLOYMENT.md §4.

---

## 3. Deploy the frontend

Two free options — pick one:

### A. Cloudflare Pages (recommended)

1. Workers & Pages → **Create application → Pages → Connect to Git**.
2. Authorize GitHub, select the `pocket-ai-signal-pro` repo.
3. Build settings:
   - Framework preset: **Vite**
   - Build command: `npm --prefix frontend install && npm --prefix frontend run build`
   - Build output directory: `frontend/dist`
   - Root directory: `/` (the command handles the subdir)
4. Save and Deploy. First build takes ~2 minutes.
5. After it's live, copy your Pages URL (e.g. `https://pocket-ai-signal-pro.pages.dev`) and put it in the **worker's** `ALLOWED_ORIGIN` variable. Also open the deployed app → ⚙ Settings → paste the worker URL from step 2 (the app stores it on your device only).

### B. GitHub Pages

1. Repo → Settings → Pages → Source: **GitHub Actions**.
2. This repo includes `.github/workflows/deploy-frontend.yml`; it builds `frontend/` and publishes on every push to `main`.
3. Pages URL: `https://<you>.github.io/pocket-ai-signal-pro/` — set it as the worker's `ALLOWED_ORIGIN`, and open the app → ⚙ → paste the worker URL.

> On first open the app asks for the worker URL (⚙ in the header). It's stored in localStorage on your phone — never a key.

---

## 4. Verify the deployment (2 minutes)

Run these in Chrome (or `curl` if you have Termux):

| Check | Expected |
|---|---|
| `GET <worker>/health` | JSON: twelvedata ok, OTCharts ok/unconfigured, ai, telegram, state |
| `GET <worker>/assets` | normal: 7 assets; `otcAvailable` true only with OTCharts key |
| `GET <worker>/candles?market=NORMAL&asset=EURUSD&tf=M1` | 120 real candles (check a few closes against your broker chart — they're real-time forex, not OTC) |
| `POST <worker>/analyze` body `{"market":"NORMAL","asset":"EURUSD","timeframe":"M1"}` | full §6 signal; direction BUY/SELL/WAIT |
| `POST <worker>/analyze` body `{"market":"OTC","asset":"EURUSD_otc","timeframe":"M1"}` without OTCharts key | **503 "OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL"** |
| App on phone | header, live status, selectors, chart, RSI/MACD, zones, history, settings |

Also confirm on your phone: no horizontal scrolling at 360 px width, no accidental zoom on tap (buttons use 44 px targets).

---

## 5. Updating later

Edit files on GitHub (mobile web: tap a file → pencil icon), or re-upload. Cloudflare Pages rebuilds automatically; for the worker, re-paste the new `dist/worker.js` into Quick edit (or run `npm run build:worker` locally if you ever get a laptop).

## 6. If something breaks

| Symptom | Likely cause |
|---|---|
| App shows "offline" | wrong worker URL in ⚙ settings |
| /health says `unconfigured` | missing secret on the worker |
| 429 from Twelve Data inside app | daily 800 exhausted — wait for 00:00 UTC reset (free plan) |
| OTC banner never clears | OTCHARTS_API_KEY missing/invalid (check /health detail) |
| GRSAI narration absent | key invalid or model name wrong — signal still works (TA-only) |
| CORS errors in console | ALLOWED_ORIGIN doesn't match your Pages/GH-Pages URL exactly |
