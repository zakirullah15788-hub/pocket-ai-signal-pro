/** Signal history list (§7 item 13). */
import type { Signal } from "../../../shared/src/types";
import { Chip, Panel, dirTone } from "./Status";

export interface HistoryItem {
  key: string;
  signal: Signal;
}

export function HistoryPanel({ entries }: { entries: HistoryItem[] }) {
  return (
    <Panel title={`Signal history${entries.length ? ` (${entries.length})` : ""}`}>
      {entries.length === 0 ? (
        <p className="text-xs text-dim">No signals recorded yet. History fills as analysis runs.</p>
      ) : (
        <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
          {entries.map((e) => (
            <li key={e.key} className="rounded-lg border border-edge bg-bg/40 p-2.5">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Chip tone={dirTone(e.signal.direction)}>{e.signal.direction}</Chip>
                <span className="font-mono text-xs text-slate-200">{e.signal.asset}</span>
                <span className="text-[10px] text-dim">{e.signal.marketType} · {e.signal.timeframe}</span>
                <span className="ml-auto text-[10px] text-dim">{new Date(e.signal.signalTime).toLocaleTimeString()}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400">
                <span>conf {e.signal.confidenceScore}</span>
                <span>RSI {e.signal.rsi?.toFixed(0) ?? "—"}</span>
                <span>{e.signal.dataProvider.split(" (")[0]}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
