// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { RateLimitedError } from '@/shared/errors/AppError';

type Bucket = { count: number; resetsAt: number };

export type RateLimiter = {
  readonly consume: (key: string) => void;
  // Refuses a key that already spent the whole limit, without spending anything itself.
  readonly check: (key: string) => void;
  readonly reset: () => void;
};

export function createRateLimiter(params: { readonly limit: number; readonly windowMs: number }): RateLimiter {
  const buckets = new Map<string, Bucket>();

  function consume(key: string): void {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetsAt <= now) {
      buckets.set(key, { count: 1, resetsAt: now + params.windowMs });
      sweep(now);
      return;
    }
    bucket.count += 1;
    if (bucket.count > params.limit) throw new RateLimitedError(Math.ceil((bucket.resetsAt - now) / 1000));
  }

  function check(key: string): void {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (bucket && bucket.resetsAt > now && bucket.count >= params.limit) throw new RateLimitedError(Math.ceil((bucket.resetsAt - now) / 1000));
  }

  function sweep(now: number): void {
    if (buckets.size < 5_000) return;
    for (const [key, bucket] of buckets) if (bucket.resetsAt <= now) buckets.delete(key);
  }

  return { consume, check, reset: () => buckets.clear() };
}
