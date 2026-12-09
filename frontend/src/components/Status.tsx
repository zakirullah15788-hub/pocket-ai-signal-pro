/** Status chips for every connection + live market state. */
import type { ReactNode } from "react";

export function Chip({ tone, children, pulse }: { tone: "green" | "red" | "yellow" | "grey" | "cyan"; children: ReactNode; pulse?: boolean }) {
  const tones: Record<string, string> = {
    green: "border-buy/50 text-buy bg-buy/10",
    red: "border-sell/50 text-sell bg-sell/10",
    yellow: "border-wait/50 text-wait bg-wait/10",
    grey: "border-slate-700 text-dim bg-slate-800/40",
    cyan: "border-neon/50 text-neon bg-neon/10",
  };
  return (
    <span className={`chip ${tones[tone]} ${pulse ? "animate-pulse" : ""}`}>
      {children}
    </span>
  );
}

export function StatusDot({ ok, warn }: { ok: boolean; warn?: boolean }) {
  const color = ok ? "bg-buy" : warn ? "bg-wait" : "bg-sell";
  return <span className={`inline-block h-2 w-2 rounded-full ${color} ${ok ? "" : "animate-pulse"}`} />;
}

export function Panel({ title, right, children, className = "" }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel p-3 sm:p-4 ${className}`}>
      {title && (
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-bold uppercase tracking-widest text-slate-400">{title}</h2>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Field({ label, value, mono = true }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-dim">{label}</div>
      <div className={`truncate ${mono ? "font-mono text-xs" : "text-xs"} text-slate-200`}>{value}</div>
    </div>
  );
}

export function dirTone(dir: string): "green" | "red" | "yellow" {
  return dir === "BUY" ? "green" : dir === "SELL" ? "red" : "yellow";
}
