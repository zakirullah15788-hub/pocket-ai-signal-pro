/** RSI + MACD mini panels (§7 items 11). Canvas-drawn, mobile-tight. */
import { useEffect, useRef } from "react";

export function RsiPanel({ rsi, height = 90 }: { rsi: number[]; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.parentElement!.clientWidth;
    canvas.width = w * dpr;
    canvas.height = height * dpr;
    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, height);

    const padL = 4, padR = 30, padT = 6, padB = 4;
    const plotW = w - padL - padR;
    const plotH = height - padT - padB;
    const y = (v: number) => padT + ((100 - v) / 100) * plotH;
    const x = (i: number) => padL + (i / Math.max(1, rsi.length - 1)) * plotW;

    // zones
    ctx.fillStyle = "rgba(239,68,68,0.06)";
    ctx.fillRect(padL, padT, plotW, y(70) - y(100));
    ctx.fillStyle = "rgba(34,197,94,0.06)";
    ctx.fillRect(padL, y(30), plotW, y(0) - y(30));
    // guides
    for (const lv of [30, 50, 70]) {
      ctx.strokeStyle = "#12203a";
      ctx.setLineDash(lv === 50 ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, y(lv));
      ctx.lineTo(w - padR, y(lv));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#64748b";
      ctx.font = "9px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(String(lv), w - padR + 4, y(lv) + 3);
    }
    // series
    if (rsi.length) {
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < rsi.length; i++) {
        const px = x(i), py = y(rsi[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      // last value dot
      const last = rsi.at(-1)!;
      ctx.fillStyle = last >= 70 ? "#ef4444" : last <= 30 ? "#22c55e" : "#22d3ee";
      ctx.beginPath();
      ctx.arc(x(rsi.length - 1), y(last), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [rsi, height]);
  return <canvas ref={ref} className="block w-full" />;
}

export function MacdPanel({ macd, signal, histogram, height = 110 }: { macd: number[]; signal: number[]; histogram: number[]; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.parentElement!.clientWidth;
    canvas.width = w * dpr;
    canvas.height = height * dpr;
    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, height);

    const padL = 4, padR = 34, padT = 6, padB = 4;
    const plotW = w - padL - padR;
    const plotH = height - padT - padB;
    const all = [...macd, ...signal, ...histogram].filter(Number.isFinite);
    if (!all.length) return;
    let hi = Math.max(...all), lo = Math.min(...all);
    const pad = (hi - lo) * 0.08 || 1e-9;
    hi += pad; lo -= pad;
    const y = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;
    const x = (i: number) => padL + (i / Math.max(1, macd.length - 1)) * plotW;

    // zero line
    ctx.strokeStyle = "#1e293b";
    ctx.beginPath();
    ctx.moveTo(padL, y(0));
    ctx.lineTo(w - padR, y(0));
    ctx.stroke();

    // histogram
    const bw = Math.max(1, plotW / histogram.length - 0.8);
    for (let i = 0; i < histogram.length; i++) {
      const v = histogram[i];
      if (!Number.isFinite(v)) continue;
      ctx.fillStyle = v >= 0 ? "rgba(34,197,94,0.55)" : "rgba(239,68,68,0.55)";
      const yy = y(Math.max(0, Math.min(v, 0)));
      const yv = y(v);
      ctx.fillRect(x(i) - bw / 2, Math.min(yy, yv), bw, Math.abs(yy - yv) || 1);
    }

    const line = (vals: number[], color: string, lw: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < vals.length; i++) {
        if (!Number.isFinite(vals[i])) continue;
        const px = x(i), py = y(vals[i]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    line(macd, "#22d3ee", 1.3);
    line(signal, "#fbbf24", 1.3);
  }, [macd, signal, histogram, height]);
  return <canvas ref={ref} className="block w-full" />;
}
