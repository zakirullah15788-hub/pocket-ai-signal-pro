/**
 * In-memory rate limiting with sliding window, backed by RATE_LIMIT_KV when bound.
 * Anonymous limit is deliberately tight; a valid ADMIN key raises it (ops use).
 */
import type { Env } from "./env";

interface Bucket {
  hits: number[]; // epoch ms of accepted hits
}

const LIMITS = {
  anonymous: { requests: 20, windowMs: 60_000 },
  admin: { requests: 120, windowMs: 60_000 },
};

export interface RateVerdict {
  ok: boolean;
  remaining: number;
  retryAfter: number;
  scope: "anonymous" | "admin";
}

export async function checkRate(env: Env, req: Request, key: string): Promise<RateVerdict> {
  const isAdmin = !!env.ADMIN_KEY && req.headers.get("x-admin-key") === env.ADMIN_KEY;
  const scope: "anonymous" | "admin" = isAdmin ? "admin" : "anonymous";
  const limit = LIMITS[scope];
  const now = Date.now();
  const bucketKey = `rl:${scope}:${key}`;

  let hits: number[] = [];
  if (env.RATE_LIMIT_KV) {
    const raw = await env.RATE_LIMIT_KV.get(bucketKey);
    if (raw) { try { hits = JSON.parse(raw); } catch { hits = []; } }
  } else {
    hits = memoryBucket(bucketKey, now);
  }

  const cutoff = now - limit.windowMs;
  hits = hits.filter((t) => t > cutoff);
  let ok = false;
  if (hits.length < limit.requests) { hits.push(now); ok = true; }
  const retryAfter = hits.length ? Math.ceil((hits[0] + limit.windowMs - now) / 1000) : 0;

  if (env.RATE_LIMIT_KV && ok) await env.RATE_LIMIT_KV.put(bucketKey, JSON.stringify(hits), { expirationTtl: Math.ceil(limit.windowMs / 1000) + 5 });
  else if (!env.RATE_LIMIT_KV && ok) storeMemoryBucket(bucketKey, hits);

  return { ok, remaining: Math.max(0, limit.requests - hits.length), retryAfter, scope };
}

const memoryBuckets = new Map<string, number[]>();
function memoryBucket(key: string, _now: number): number[] {
  return memoryBuckets.get(key) ?? [];
}
function storeMemoryBucket(key: string, hits: number[]): void {
  memoryBuckets.set(key, hits);
}

/** Client identity for rate limiting: forwarded IP (Cloudflare) or a hash-free fallback. */
export function clientKey(req: Request): string {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return ip || "unknown";
}
