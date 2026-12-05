// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { and, eq, lt, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { rateLimitBuckets } from '@/infra/database/schema';
import { RateLimitedError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import { createRateLimiter } from './rateLimiter';

const logger = createLogger('persistent-rate-limiter');
// Expired windows are swept now and then by whoever counts (no job of its own): about one call in this many.
const SWEEP_ONE_IN = 200;

export type RateLimitStore = {
  // Counts one hit of `keyHash` in the window that starts at `windowStart` and answers the total so far, this hit included.
  readonly hit: (params: { readonly scope: string; readonly keyHash: string; readonly windowStart: Date; readonly expiresAt: Date }) => Promise<number>;
  // The total of the window without counting.
  readonly peek: (params: { readonly scope: string; readonly keyHash: string; readonly windowStart: Date }) => Promise<number>;
  readonly sweep: (now: Date) => Promise<void>;
};

export type PersistentRateLimiter = {
  readonly consume: (key: string) => Promise<void>;
  // Refuses a key that already spent the whole limit, without spending anything itself.
  readonly check: (key: string) => Promise<void>;
};

let registeredStore: RateLimitStore | undefined;

// The application registers the database store at boot (every process of the deploy shares it). A route built without it (a unit test of a route
// alone) keeps an in-memory limiter with the same limit, which is what every limiter was before.
export function registerRateLimitStore(store: RateLimitStore | undefined): void {
  registeredStore = store;
}

export function createPostgresRateLimitStore(database: Database): RateLimitStore {
  return {
    hit: async ({ scope, keyHash, windowStart, expiresAt }) => {
      const [row] = await database.insert(rateLimitBuckets).values({ scope, keyHash, windowStart, expiresAt, count: 1 })
        .onConflictDoUpdate({ target: [rateLimitBuckets.scope, rateLimitBuckets.keyHash, rateLimitBuckets.windowStart], set: { count: sql`${rateLimitBuckets.count} + 1` } })
        .returning({ count: rateLimitBuckets.count });
      return row?.count ?? 1;
    },
    peek: async ({ scope, keyHash, windowStart }) => {
      const rows = await database.select({ count: rateLimitBuckets.count }).from(rateLimitBuckets)
        .where(and(eq(rateLimitBuckets.scope, scope), eq(rateLimitBuckets.keyHash, keyHash), eq(rateLimitBuckets.windowStart, windowStart)));
      return rows[0]?.count ?? 0;
    },
    sweep: async (now) => {
      await database.delete(rateLimitBuckets).where(lt(rateLimitBuckets.expiresAt, now));
    },
  };
}

const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

// A fixed window per limiter (`scope` names it and must be unique). The window is aligned to the clock, so every instance agrees on it.
export function createPersistentRateLimiter(params: { readonly scope: string; readonly limit: number; readonly windowMs: number; readonly now?: () => Date }): PersistentRateLimiter {
  const fallback = createRateLimiter({ limit: params.limit, windowMs: params.windowMs });
  const clock = params.now ?? (() => new Date());

  function windowOf(now: Date): { readonly windowStart: Date; readonly expiresAt: Date; readonly retryAfterSeconds: number } {
    const start = Math.floor(now.getTime() / params.windowMs) * params.windowMs;
    const end = start + params.windowMs;
    return { windowStart: new Date(start), expiresAt: new Date(end), retryAfterSeconds: Math.max(1, Math.ceil((end - now.getTime()) / 1000)) };
  }

  async function maybeSweep(store: RateLimitStore, now: Date): Promise<void> {
    if (Math.floor(Math.random() * SWEEP_ONE_IN) !== 0) return;
    // Cleaning is best effort: a failure never refuses the visitor.
    await store.sweep(now).catch((error: unknown) => logger.warn('sweep failed', { scope: params.scope, error: error instanceof Error ? error.name : 'unknown' }));
  }

  return {
    consume: async (key) => {
      const store = registeredStore;
      if (!store) return fallback.consume(key);
      const now = clock();
      const window = windowOf(now);
      const count = await store.hit({ scope: params.scope, keyHash: hashKey(key), windowStart: window.windowStart, expiresAt: window.expiresAt });
      await maybeSweep(store, now);
      if (count > params.limit) throw new RateLimitedError(window.retryAfterSeconds);
    },
    check: async (key) => {
      const store = registeredStore;
      if (!store) return fallback.check(key);
      const window = windowOf(clock());
      const count = await store.peek({ scope: params.scope, keyHash: hashKey(key), windowStart: window.windowStart });
      if (count >= params.limit) throw new RateLimitedError(window.retryAfterSeconds);
    },
  };
}
