/** POCKET AI SIGNAL PRO — main dashboard (mobile-first, Android browsers). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnalyzeResponse, HealthResponse } from "../../shared/src/types";
import { api, ApiError, getWorkerUrl, setWorkerUrl, type AssetsResponse } from "./lib/api";
import { Chip, Panel, StatusDot, dirTone } from "./components/Status";
import { CandleChart } from "./components/CandleChart";
import { RsiPanel, MacdPanel } from "./components/OscillatorPanels";
import { SignalCard, OtcUnavailableBanner } from "./components/SignalCard";
import { HistoryPanel, type HistoryItem } from "./components/HistoryPanel";
import { SettingsPanel, type Prefs } from "./components/SettingsPanel";

type Market = "NORMAL" | "OTC";
type Tf = "M1" | "M5";

const PREFS_KEY = "paisp.prefs";
const DEFAULT_PREFS: Prefs = { minConfidence: 65, notifyWait: false, adminKey: "", autoRefresh: true };

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_PREFS;
}

export default function App() {
  const [market, setMarket] = useState<Market>("NORMAL");
  const [tf, setTf] = useState<Tf>("M1");
  const [assets, setAssets] = useState<AssetsResponse | null>(null);
  const [asset, setAsset] = useState<string>("EURUSD");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [showSettings, setShowSettings] = useState(false);
  const [lastPrice, setLastPrice] = useState<number | null>(null);
  const [priceTick, setPriceTick] = useState(0);
  const [workerUrl, setWorkerUrlState] = useState(getWorkerUrl());
  const timerRef = useRef<number | null>(null);

  const setPrefs = (p: Prefs) => {
    setPrefsState(p);
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  };

  const refreshBase = useCallback(async () => {
    try {
      const [h, a, hist] = await Promise.all([api.health(), api.assets(), api.history()]);
      setHealth(h);
      setAssets(a);
      setHistory(hist.entries.slice(0, 50));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? `${e.message} (HTTP ${e.status})` : (e as Error).message);
    }
  }, []);

  const runAnalysis = useCallback(async () => {
    setBusy(true);
    try {
      const res = await api.analyze(
        { market, asset, timeframe: tf, minConfidence: prefs.minConfidence, notifyWait: prefs.notifyWait },
        prefs.adminKey || undefined,
      );
      setAnalysis(res);
      setError(null);
      if (res.signal.direction !== "WAIT") setHistory((prev) => {
        const key = `${market}:${asset}:${tf}:${res.signal.signalTime}`;
        if (prev.some((p) => p.key === key)) return prev;
        return [{ key, signal: res.signal }, ...prev].slice(0, 50);
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 503) {
        setError("OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL");
      } else {
        setError(e instanceof ApiError ? `${e.message} (HTTP ${e.status})` : (e as Error).message);
      }
      setAnalysis(null);
    } finally {
      setBusy(false);
    }
  }, [market, asset, tf, prefs.minConfidence, prefs.notifyWait, prefs.adminKey]);

  // base data on mount + every 60s
  useEffect(() => {
    void refreshBase();
    const t = window.setInterval(() => void refreshBase(), 60_000);
    return () => window.clearInterval(t);
  }, [refreshBase, workerUrl]);

  // analysis on selection change
  useEffect(() => {
    void runAnalysis();
  }, [runAnalysis]);

  // auto-refresh loop
  useEffect(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (prefs.autoRefresh) {
      timerRef.current = window.setInterval(() => void runAnalysis(), 30_000);
    }
    return () => { if (timerRef.current) window.clearInterval(timerRef.current); };
  }, [prefs.autoRefresh, runAnalysis]);

  // live price ticker: /candles poll every 10s (cheap endpoint, cached server-side)
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const c = await api.candles(market, asset, tf);
        if (alive && c.candles.length) {
          setLastPrice(c.candles[c.candles.length - 1].close);
          setPriceTick((n) => n + 1);
        }
      } catch { /* price display degrades silently; analysis errors surface elsewhere */ }
    };
    void tick();
    const t = window.setInterval(() => void tick(), 10_000);
    return () => { alive = false; window.clearInterval(t); };
  }, [market, asset, tf]);

  const otcAssets = assets?.otc ?? [];
  const normalAssets = assets?.normal ?? [];
  const currentList = market === "OTC" ? otcAssets : normalAssets;

  // keep asset valid when switching markets
  useEffect(() => {
    const list = market === "OTC" ? otcAssets : normalAssets;
    if (list.length && !list.some((a) => a.id === asset)) {
      setAsset(list[0].id);
    } else if (list.length === 0 && market === "OTC") {
      setAsset("EURUSD_otc");
    } else if (list.length === 0 && market === "NORMAL") {
      setAsset("EURUSD");
    }
  }, [market, otcAssets, normalAssets, asset]);

  const chartCandles = analysis?.candles ?? [];
  const overlays = useMemo(() => ({
    ema9: analysis?.indicators?.ema9,
    ema21: analysis?.indicators?.ema21,
    ema50: analysis?.indicators?.ema50,
    support: analysis?.zones?.support,
    resistance: analysis?.zones?.resistance,
    fvgs: analysis?.zones?.fairValueGaps,
    entryPrice: analysis?.signal.entryReferencePrice,
  }), [analysis]);

  const liveTone = (id: string): "green" | "grey" | "red" | "yellow" => {
    const p = health?.providers.find((x) => x.id === id);
    if (!p) return "grey";
    if (p.status === "ok") return "green";
    if (p.status === "unconfigured") return market === "OTC" && id === "otcharts" ? "yellow" : "grey";
    return "red";
  };

  return (
    <div className="min-h-dvh pb-8">
      {/* 1. header */}
      <header className="sticky top-0 z-20 border-b border-edge bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neon/15 text-sm font-black text-neon border border-neon/40">AI</span>
            <div className="leading-tight">
              <h1 className="text-sm font-black tracking-widest">POCKET AI SIGNAL <span className="text-neon">PRO</span></h1>
              <p className="text-[10px] text-dim">verified data only · manual trading only</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Chip tone={busy ? "cyan" : "grey"}>{busy ? "analysing…" : "idle"}</Chip>
            <button className="btn-primary !px-3" aria-label="settings" onClick={() => setShowSettings((s) => !s)}>⚙</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-3 px-3 pt-3">
        {/* 2. live market status + 14-17 status chips */}
        <Panel title="Live market status" right={<span className="text-[10px] text-dim">auto {prefs.autoRefresh ? "on" : "off"}</span>}>
          <div className="flex flex-wrap gap-1.5">
            <Chip tone={health ? "green" : "grey"} pulse={!health}>
              <StatusDot ok={!!health} /> data {health ? "connected" : "offline"}
            </Chip>
            <Chip tone={liveTone("twelvedata")}>Twelve Data</Chip>
            <Chip tone={liveTone("otcharts")}>OTC feed</Chip>
            <Chip tone={health?.ai.status === "ok" ? "cyan" : health?.ai.status === "error" ? "red" : "grey"}>GRSAI {health?.ai.status ?? "—"}</Chip>
            <Chip tone={health?.telegram.status === "ok" ? "green" : "grey"}>Telegram</Chip>
          </div>
          {error && (
            <div className="mt-2 rounded-lg border border-sell/40 bg-sell/10 p-2.5 text-xs leading-relaxed text-sell">
              {error}
            </div>
          )}
        </Panel>

        {/* 3-5. market / asset / timeframe selectors */}
        <div className="grid grid-cols-2 gap-2">
          <div className="flex rounded-lg border border-edge bg-panel p-1">
            {(["NORMAL", "OTC"] as Market[]).map((m) => (
              <button
                key={m}
                onClick={() => setMarket(m)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-bold transition ${market === m ? (m === "NORMAL" ? "bg-cyan-500/25 text-cyan-300" : "bg-wait/20 text-wait") : "text-dim"}`}
              >{m === "NORMAL" ? "NORMAL" : "OTC"}</button>
            ))}
          </div>
          <div className="flex rounded-lg border border-edge bg-panel p-1">
            {(["M1", "M5"] as Tf[]).map((t) => (
              <button
                key={t}
                onClick={() => setTf(t)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-bold transition ${tf === t ? "bg-cyan-500/25 text-cyan-300" : "text-dim"}`}
              >{t}</button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: "none" }}>
          {currentList.length === 0 && market === "OTC" && (
            <span className="text-xs text-wait">OTC catalog loads from the worker when an authorized feed is configured.</span>
          )}
          {currentList.map((a) => (
            <button
              key={a.id}
              onClick={() => setAsset(a.id)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${asset === a.id ? "border-neon/60 bg-neon/15 text-neon" : "border-edge bg-panel text-slate-300"}`}
            >{a.symbol}</button>
          ))}
        </div>

        {/* 8. live price */}
        <Panel title={`Live price — ${asset} · ${tf}`} right={<span className="text-[10px] text-dim">tick {priceTick}</span>}>
          <div className="flex items-baseline gap-3">
            <span className={`font-mono text-2xl font-bold tabular-nums ${market === "OTC" && !assets?.otcAvailable ? "text-dim" : "text-slate-100"}`}>
              {lastPrice != null ? lastPrice.toFixed(5) : "—"}
            </span>
            {analysis?.signal.dataFreshness && (
              <Chip tone="cyan">{analysis.signal.dataFreshness}</Chip>
            )}
          </div>
          <p className="mt-1 text-[10px] text-dim">
            {market === "OTC"
              ? assets?.otcAvailable
                ? "OTC price from the authorized OTCharts feed (Pocket Option OTC book)."
                : "No authorized OTC feed — price display disabled. Normal forex prices are never substituted for OTC."
              : "Real-time price from Twelve Data (free plan: real-time forex)."}
          </p>
        </Panel>

        {/* OTC gate banner */}
        {market === "OTC" && !assets?.otcAvailable && <OtcUnavailableBanner />}

        {/* 6-7. signal + confidence */}
        {analysis && <SignalCard signal={analysis.signal} aiNarration={analysis.aiNarration ?? null} />}

        {/* 9-12. chart + oscillators + zones */}
        {chartCandles.length > 0 && (
          <Panel title={`${asset} · ${tf} candles`} right={<span className="text-[10px] text-dim">{chartCandles.length} bars</span>}>
            <CandleChart candles={chartCandles} overlays={overlays} height={280} />
          </Panel>
        )}
        {analysis?.indicators && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Panel title="RSI 14">
              <RsiPanel rsi={analysis.indicators.rsi14} height={90} />
            </Panel>
            <Panel title="MACD 12/26/9">
              <MacdPanel macd={analysis.indicators.macd.macd} signal={analysis.indicators.macd.signal} histogram={analysis.indicators.macd.histogram} height={110} />
            </Panel>
          </div>
        )}
        {analysis?.zones && (
          <Panel title="Support / resistance / FVG zones">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="mb-1 font-bold text-buy">Support</p>
                {analysis.zones.support.map((s, i) => <p key={i} className="font-mono">{s.toFixed(5)}</p>)}
                {analysis.zones.support.length === 0 && <p className="text-dim">—</p>}
              </div>
              <div>
                <p className="mb-1 font-bold text-sell">Resistance</p>
                {analysis.zones.resistance.map((s, i) => <p key={i} className="font-mono">{s.toFixed(5)}</p>)}
                {analysis.zones.resistance.length === 0 && <p className="text-dim">—</p>}
              </div>
              <div className="col-span-2">
                <p className="mb-1 font-bold text-slate-400">Fair value gaps ({analysis.zones.fairValueGaps.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {analysis.zones.fairValueGaps.slice(-6).map((f, i) => (
                    <span key={i} className={`rounded px-2 py-0.5 font-mono text-[10px] ${f.bias === "bull" ? "bg-buy/15 text-buy" : "bg-sell/15 text-sell"}`}>
                      {f.from.toFixed(5)}–{f.to.toFixed(5)} {f.bias}
                    </span>
                  ))}
                  {analysis.zones.fairValueGaps.length === 0 && <span className="text-dim text-[10px]">none active</span>}
                </div>
              </div>
            </div>
          </Panel>
        )}

        {/* structure events */}
        {analysis?.events && analysis.events.length > 0 && (
          <Panel title="Structure events (BOS / CHoCH / sweeps)">
            <ul className="space-y-1.5">
              {analysis.events.slice(-6).reverse().map((e, i) => (
                <li key={i} className="flex items-start gap-2 text-xs">
                  <Chip tone={e.bias === "bull" ? "green" : "red"}>{e.kind}</Chip>
                  <span className="text-slate-300">{e.detail}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {/* 13. history */}
        <HistoryPanel entries={history} />

        {showSettings && (
          <SettingsPanel
            prefs={prefs}
            setPrefs={setPrefs}
            workerUrl={workerUrl}
            onSaveWorkerUrl={(u) => { setWorkerUrl(u.trim()); setWorkerUrlState(u.trim()); void refreshBase(); }}
          />
        )}

        <p className="px-2 pt-2 text-center text-[10px] leading-relaxed text-dim">
          Analysis &amp; notification tool only. It never places trades and never logs into Pocket Option.
          Signals are technical readings, not advice; no outcome is guaranteed. Trade manually at your own risk.
        </p>
      </main>
    </div>
  );
}
