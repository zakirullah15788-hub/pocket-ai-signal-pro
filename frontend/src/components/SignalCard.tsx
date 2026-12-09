/** Confidence meter + full §6 signal card. */
import type { Signal } from "../../../shared/src/types";
import { Chip, Field, Panel, dirTone } from "./Status";

export function ConfidenceMeter({ score, direction }: { score: number; direction: string }) {
  const pct = Math.max(0, Math.min(100, score));
  const bar = direction === "BUY" ? "bg-buy" : direction === "SELL" ? "bg-sell" : "bg-wait";
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-300">Confidence</span>
        <span className={`font-mono ${direction === "WAIT" ? "text-wait" : "text-slate-200"}`}>{pct}/100</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full transition-all duration-700 ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[10px] leading-tight text-dim">
        Transparent technical score — not a guaranteed win probability.
      </p>
    </div>
  );
}

export function SignalCard({ signal, aiNarration }: { signal: Signal; aiNarration?: { text: string; model: string } | null }) {
  const tone = dirTone(signal.direction);
  return (
    <Panel
      title={`Signal — ${signal.asset} · ${signal.marketType} · ${signal.timeframe}`}
      right={<Chip tone={tone}>{signal.direction === "WAIT" ? "WAIT" : signal.direction}</Chip>}
    >
      <div className="mb-3">
        <ConfidenceMeter score={signal.confidenceScore} direction={signal.direction} />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-3">
        <Field label="Entry reference" value={signal.entryReferencePrice?.toFixed(5) ?? "—"} />
        <Field label="Expiry" value={signal.suggestedExpiry} />
        <Field label="Time" value={new Date(signal.signalTime).toLocaleTimeString()} />
        <Field label="Trend" value={signal.trend} />
        <Field label="RSI" value={signal.rsi?.toFixed(1) ?? "—"} />
        <Field label="EMA" value={signal.emaStatus} />
        <Field label="MACD" value={signal.macdStatus} />
        <Field label="Structure" value={signal.marketStructure} />
        <Field label="Support" value={signal.support?.toFixed(5) ?? "—"} />
        <Field label="Resistance" value={signal.resistance?.toFixed(5) ?? "—"} />
        <Field label="Provider" value={signal.dataProvider} />
        <Field label="Freshness" value={signal.dataFreshness} />
      </div>
      <div className="mt-3 space-y-2 border-t border-edge pt-3">
        <p className="text-xs leading-relaxed text-slate-300"><span className="font-bold text-slate-400">Reason: </span>{signal.reasonForSignal}</p>
        <p className="text-xs leading-relaxed text-slate-300"><span className="font-bold text-slate-400">Invalidation: </span>{signal.invalidationCondition}</p>
        {aiNarration && (
          <div className="rounded-lg border border-neon/30 bg-neon/5 p-2.5">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-neon">GRSAI narration · {aiNarration.model}</p>
            <p className="text-xs leading-relaxed text-slate-200">{aiNarration.text}</p>
          </div>
        )}
      </div>
      <p className="mt-3 text-[10px] leading-tight text-dim">
        Analysis only. You decide whether to trade. No system can guarantee outcomes.
      </p>
    </Panel>
  );
}

export function OtcUnavailableBanner() {
  return (
    <div className="rounded-xl border border-wait/40 bg-wait/10 p-4">
      <p className="mb-1 text-sm font-black tracking-wide text-wait">OTC LIVE DATA UNAVAILABLE — NO VERIFIED SIGNAL</p>
      <p className="text-xs leading-relaxed text-slate-300">
        No authorized Pocket Option OTC data feed is configured. This tool never substitutes normal-market
        forex prices for OTC prices and never fabricates candles. OTC BUY/SELL is disabled until an authorized
        feed is connected (see Settings → Docs).
      </p>
    </div>
  );
}
