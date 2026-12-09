/** Settings drawer: worker URL, confidence, WAIT notifications, admin key, links. */
import { useState } from "react";
import { Chip, Panel } from "./Status";

export interface Prefs {
  minConfidence: number;
  notifyWait: boolean;
  adminKey: string;
  autoRefresh: boolean;
}

export function SettingsPanel({
  prefs, setPrefs, workerUrl, onSaveWorkerUrl,
}: {
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  workerUrl: string;
  onSaveWorkerUrl: (url: string) => void;
}) {
  const [urlDraft, setUrlDraft] = useState(workerUrl);
  const [saved, setSaved] = useState<"idle" | "ok">("idle");

  return (
    <Panel title="Settings">
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-dim">Backend (Cloudflare Worker) URL</label>
          <div className="flex gap-2">
            <input
              className="field font-mono text-xs"
              value={urlDraft}
              onChange={(e) => { setUrlDraft(e.target.value); setSaved("idle"); }}
              placeholder="https://pocket-ai-signal-pro.<you>.workers.dev"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
            />
            <button
              className="btn-primary shrink-0"
              onClick={() => { onSaveWorkerUrl(urlDraft); setSaved("ok"); }}
            >Save</button>
          </div>
          {saved === "ok" && <p className="mt-1 text-[10px] text-buy">Saved — stored only on this device.</p>}
        </div>

        <div>
          <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-300">
            <span>Minimum confidence</span>
            <span className="font-mono text-neon">{prefs.minConfidence}</span>
          </label>
          <input
            type="range" min={50} max={85} step={1} value={prefs.minConfidence}
            onChange={(e) => setPrefs({ ...prefs, minConfidence: Number(e.target.value) })}
            className="w-full accent-cyan-400"
          />
          <p className="mt-1 text-[10px] text-dim">50–85. Higher = fewer, cleaner signals. Server clamps to this range.</p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-300">WAIT updates on Telegram</p>
            <p className="text-[10px] text-dim">Off by default — only actionable BUY/SELL are sent.</p>
          </div>
          <button
            aria-pressed={prefs.notifyWait}
            onClick={() => setPrefs({ ...prefs, notifyWait: !prefs.notifyWait })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${prefs.notifyWait ? "bg-cyan-500/70" : "bg-slate-700"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${prefs.notifyWait ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-300">Auto-refresh</p>
            <p className="text-[10px] text-dim">Re-analyse every 30s while open.</p>
          </div>
          <button
            aria-pressed={prefs.autoRefresh}
            onClick={() => setPrefs({ ...prefs, autoRefresh: !prefs.autoRefresh })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${prefs.autoRefresh ? "bg-cyan-500/70" : "bg-slate-700"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${prefs.autoRefresh ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-dim">Admin key (optional — for /notify-test &amp; clearing history)</label>
          <input
            className="field font-mono text-xs"
            type="password"
            value={prefs.adminKey}
            onChange={(e) => setPrefs({ ...prefs, adminKey: e.target.value })}
            placeholder="only if you set ADMIN_KEY on the worker"
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>

        <div className="flex flex-wrap gap-2 border-t border-edge pt-3">
          <Chip tone="cyan">no keys in browser</Chip>
          <Chip tone="grey">keys live in worker secrets</Chip>
          <a className="chip border-slate-700 text-dim" href="https://github.com/" target="_blank" rel="noreferrer">repo ↗</a>
        </div>
      </div>
    </Panel>
  );
}
