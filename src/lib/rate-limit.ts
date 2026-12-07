/**
 * In-memory sliding-window rate limiter for auth actions (ADR 0020).
 *
 * Single-instance only: state lives in this process, which matches the v1
 * single-deployment topology (ADR 0001). If the platform scales to multiple
 * instances, move this behind a shared store (Redis/Upstash) without changing
 * call sites.
 */

type Bucket = { timestamps: number[] };

const buckets = new Map<string, Bucket>();

// Periodic cleanup so abandoned keys do not accumulate.
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanup = Date.now();

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
};

export function checkRateLimit(
  namespace: string,
  identity: string,
  options: { limit: number; windowMs: number },
): RateLimitResult {
  const now = Date.now();

  if (now - lastCleanup > CLEANUP_INTERVAL_MS) {
    for (const [key, bucket] of buckets) {
      if (
        bucket.timestamps.length === 0 ||
        now - bucket.timestamps[bucket.timestamps.length - 1] > options.windowMs
      ) {
        buckets.delete(key);
      }
    }
    lastCleanup = now;
  }

  const key = `${namespace}:${identity}`;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const cutoff = now - options.windowMs;
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= options.limit) {
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { allowed: true, remaining: options.limit - bucket.timestamps.length };
}

/** Test hook: drop all state between cases. */
export function resetRateLimits(): void {
  buckets.clear();
}
