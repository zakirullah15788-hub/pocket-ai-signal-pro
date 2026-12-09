/**
 * Worker state: signal history, last-signal book (for dedupe/cooldown), and
 * provider usage counters. Backed by STATE_KV when bound; memory otherwise
 * (single-isolate caveat documented in README — dedupe/cooldown are additionally
 * enforced client-visible via `blockedBy`, so a recycle cannot fabricate signals).
 */
import type { Direction, HistoryEntry, Timeframe } from "../../shared/src/types";
import type { Env } from "./env";

export interface LastSignal {
  direction: Direction;
  time: number;
  candleTime: number;
}

interface StateBlob {
  history: HistoryEntry[];
  last: Record<string, LastSignal>; // `${market}:${asset}:${tf}` → lastSignal
  tdUsage: { day: string; count: number };
  otUsage: { month: string; count: number };
}

const KEY = "state:v1";
const MAX_HISTORY = 50;

const memory: { blob?: StateBlob } = {};

async function load(env: Env): Promise<StateBlob> {
  if (env.STATE_KV) {
    const raw = await env.STATE_KV.get(KEY);
    if (raw) { try { return JSON.parse(raw); } catch { /* fall through */ } }
  }
  return memory.blob ?? emptyBlob();
}

async function save(env: Env, blob: StateBlob): Promise<void> {
  memory.blob = blob; // memory always updated (tests + KV-less deploys)
  if (env.STATE_KV) await env.STATE_KV.put(KEY, JSON.stringify(blob));
}

function emptyBlob(): StateBlob {
  return {
    history: [],
    last: {},
    tdUsage: { day: today(), count: 0 },
    otUsage: { month: thisMonth(), count: 0 },
  };
}

export async function getState(env: Env) {
  const blob = await load(env);
  const patch = (b: StateBlob) => save(env, b);
  return { blob, patch };
}

export function lastSignalKey(market: string, asset: string, tf: Timeframe): string {
  return `${market}:${asset}:${tf}`;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
export function thisMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/** Record usage of a Twelve Data credit (called just before fetching). */
export async function countTdUse(env: Env): Promise<void> {
  const { blob, patch } = await getState(env);
  if (blob.tdUsage.day !== today()) blob.tdUsage = { day: today(), count: 0 };
  blob.tdUsage.count++;
  await patch(blob);
}

export async function countOtUse(env: Env): Promise<void> {
  const { blob, patch } = await getState(env);
  if (blob.otUsage.month !== thisMonth()) blob.otUsage = { month: thisMonth(), count: 0 };
  blob.otUsage.count++;
  await patch(blob);
}

export async function getUsage(env: Env) {
  const { blob } = await getState(env);
  return {
    twelvedataCreditsToday: blob.tdUsage.day === today() ? blob.tdUsage.count : 0,
    otchartsRequestsThisMonth: blob.otUsage.month === thisMonth() ? blob.otUsage.count : 0,
  };
}

/** Upsert last-signal + push history entry. */
export async function recordSignal(env: Env, entry: HistoryEntry, lastKey: string): Promise<void> {
  const { blob, patch } = await getState(env);
  blob.last[lastKey] = { direction: entry.signal.direction, time: entry.signal.signalTime, candleTime: keyCandleTime(entry.key) };
  blob.history.unshift(entry);
  if (blob.history.length > MAX_HISTORY) blob.history.length = MAX_HISTORY;
  await patch(blob);
}

function keyCandleTime(key: string): number {
  const parts = key.split(":");
  return Number(parts[parts.length - 1]) || 0;
}

export async function getLastSignal(env: Env, key: string): Promise<LastSignal | null> {
  const { blob } = await getState(env);
  return blob.last[key] ?? null;
}

export function historyKey(market: string, asset: string, tf: Timeframe, candleTime: number): string {
  return `${market}:${asset}:${tf}:${candleTime}`;
}

export async function getHistory(env: Env): Promise<HistoryEntry[]> {
  const { blob } = await getState(env);
  return blob.history;
}

export async function clearHistory(env: Env): Promise<void> {
  const { blob, patch } = await getState(env);
  blob.history = [];
  blob.last = {};
  await patch(blob);
}
