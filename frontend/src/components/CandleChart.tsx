/** Canvas candlestick chart with EMA overlays, S/R zone bands and FVG ribbons. */
import { useEffect, useRef } from "react";
import type { Candle } from "../../../shared/src/types";

export interface ChartOverlays {
  ema9?: number[];
  ema21?: number[];
  ema50?: number[];
  support?: number[];
  resistance?: number[];
  fvgs?: { from: number; to: number; bias: "bull" | "bear" }[];
  entryPrice?: number | null;
}

export function CandleChart({ candles, overlays, height = 260 }: { candles: Candle[]; overlays?: ChartOverlays; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = "100%";
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!candles.length) return;

    // ---- scale (price on right side, time on x) ----
    const padL = 6;
    const padR = 56;
    const padT = 8;
    const padB = 18;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    let hi = -Infinity;
    let lo = Infinity;
    for (const c of candles) { hi = Math.max(hi, c.high); lo = Math.min(lo, c.low); }
    for (const key of ["ema9", "ema21", "ema50", "support", "resistance"] as const) {
      for (const v of overlays?.[key] ?? []) { if (Number.isFinite(v)) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }
    }
    if (overlays?.fvgs) for (const f of overlays.fvgs) { hi = Math.max(hi, f.to); lo = Math.min(lo, f.from); }
    const pad = (hi - lo) * 0.05 || 1e-6;
    hi += pad; lo -= pad;
    const y = (p: number) => padT + ((hi - p) / (hi - lo)) * plotH;
    const x = (i: number) => padL + (i / Math.max(1, candles.length - 1)) * plotW;
    const cw = Math.max(2, Math.min(10, plotW / candles.length - 1.2));

    // ---- grid ----
    ctx.strokeStyle = "#12203a";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gp = lo + ((hi - lo) * g) / 4;
      const gy = y(gp);
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.font = "10px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(gp.toFixed(5), w - padR + 4, gy + 3);
    }

    // ---- FVG ribbons (behind candles) ----
    if (overlays?.fvgs) {
      for (const f of overlays.fvgs) {
        const yA = y(f.to);
        const yB = y(f.from);
        ctx.fillStyle = f.bias === "bull" ? "rgba(34,197,94,0.10)" : "rgba(239,68,68,0.10)";
        ctx.fillRect(padL, yA, plotW, Math.max(2, yB - yA));
        ctx.strokeStyle = f.bias === "bull" ? "rgba(34,197,94,0.35)" : "rgba(239,68,68,0.35)";
        ctx.strokeRect(padL, yA, plotW, Math.max(2, yB - yA));
      }
    }

    // ---- support / resistance bands ----
    const band = (price: number | undefined, color: string, dash: number[]) => {
      if (price == null || !Number.isFinite(price)) return;
      const yy = y(price);
      ctx.save();
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(w - padR, yy);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = color.replace("0.9", "0.08");
      ctx.fillRect(padL, yy - 3, plotW, 6);
    };
    band(overlays?.support?.at(-1) ?? undefined, "rgba(34,197,94,0.9)", [4, 3]);
    band(overlays?.resistance?.at(-1) ?? undefined, "rgba(239,68,68,0.9)", [4, 3]);

    // ---- candles ----
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const up = c.close >= c.open;
      const col = up ? "#22c55e" : "#ef4444";
      const cx = x(i);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1;
      // wick
      ctx.beginPath();
      ctx.moveTo(cx, y(c.high));
      ctx.lineTo(cx, y(c.low));
      ctx.stroke();
      // body
      const byA = y(Math.max(c.open, c.close));
      const byB = y(Math.min(c.open, c.close));
      const bh = Math.max(1, byB - byA);
      if (up) {
        ctx.globalAlpha = 0.85;
        ctx.fillRect(cx - cw / 2, byA, cw, bh);
        ctx.globalAlpha = 1;
        ctx.strokeRect(cx - cw / 2, byA, cw, bh);
      } else {
        ctx.fillRect(cx - cw / 2, byA, cw, bh);
      }
    }

    // ---- EMA lines ----
    const line = (vals: number[] | undefined, color: string, w2: number) => {
      if (!vals) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = w2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length && i < candles.length; i++) {
        const v = vals[i];
        if (!Number.isFinite(v)) continue;
        const px = x(i);
        const py = y(v);
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    line(overlays?.ema9, "#f472b6", 1.4);
    line(overlays?.ema21, "#fbbf24", 1.4);
    line(overlays?.ema50, "#818cf8", 1.6);

    // ---- entry reference ----
    if (overlays?.entryPrice != null && Number.isFinite(overlays.entryPrice)) {
      const yy = y(overlays.entryPrice);
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, yy);
      ctx.lineTo(w - padR, yy);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#22d3ee";
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText("entry", w - padR + 4, yy + 3);
    }

    // ---- x labels: first/mid/last time ----
    ctx.fillStyle = "#64748b";
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    const fmt = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    ctx.fillText(fmt(candles[0].time), x(0) + 14, h - 4);
    ctx.fillText(fmt(candles[Math.floor(candles.length / 2)].time), x(Math.floor(candles.length / 2)), h - 4);
    ctx.textAlign = "right";
    ctx.fillText(fmt(candles[candles.length - 1].time), w - padR, h - 4);
  }, [candles, overlays, height]);

  return (
    <div className="relative w-full">
      <canvas ref={ref} className="block w-full" />
      <div className="pointer-events-none absolute left-2 top-1 flex gap-2 text-[10px]">
        <span className="text-pink-400">EMA9</span>
        <span className="text-amber-400">EMA21</span>
        <span className="text-indigo-400">EMA50</span>
        <span className="text-buy">S/R</span>
        <span className="text-slate-500">FVG</span>
      </div>
    </div>
  );
}
