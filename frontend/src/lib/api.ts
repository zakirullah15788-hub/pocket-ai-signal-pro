/** Typed API client for the worker. The frontend holds NO keys — only this URL. */
import type { AnalyzeResponse, HealthResponse } from "../../../shared/src/types";

export const WORKER_URL_KEY = "paisp.workerUrl";

export function getWorkerUrl(): string {
  const stored = localStorage.getItem(WORKER_URL_KEY);
  if (stored) return stored;
  // Cloudflare Pages injects this at deploy time (optional). Fallback: same-origin.
  return (import.meta.env.VITE_WORKER_URL as string | undefined) ?? window.location.origin;
}

export function setWorkerUrl(url: string): void {
  localStorage.setItem(WORKER_URL_KEY, url.replace(/\/+$/, ""));
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly payload?: unknown) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getWorkerUrl()}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((body as { error?: string }).error ?? `HTTP ${res.status}`, res.status, body);
  return body as T;
}

export interface AssetsResponse {
  normal: { id: string; symbol: string; name: string; note?: string; verified: boolean }[];
  otc: { id: string; symbol: string; name: string; note?: string; verified: boolean }[];
  otcAvailable: boolean;
}

export const api = {
  health: () => req<HealthResponse>("/health"),
  assets: () => req<AssetsResponse>("/assets"),
  candles: (market: "NORMAL" | "OTC", asset: string, tf: "M1" | "M5") =>
    req<{ candles: { time: number; open: number; high: number; low: number; close: number }[]; provider: string }>(`/candles?market=${market}&asset=${asset}&tf=${tf}`),
  analyze: (body: { market: "NORMAL" | "OTC"; asset: string; timeframe: "M1" | "M5"; minConfidence?: number; notifyWait?: boolean }, adminKey?: string) =>
    req<AnalyzeResponse>("/analyze", {
      method: "POST",
      body: JSON.stringify(body),
      headers: adminKey ? { "x-admin-key": adminKey } : undefined,
    }),
  history: () => req<{ entries: { key: string; signal: AnalyzeResponse["signal"] }[] }>("/history"),
};
