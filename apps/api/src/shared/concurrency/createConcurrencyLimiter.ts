// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type ConcurrencyLimiter = <TResult>(run: () => Promise<TResult>) => Promise<TResult>;

// At most `limit` runs at once, the rest wait in order. Keeps transactions that need a second pooled connection from taking every connection.
export function createConcurrencyLimiter(limit: number): ConcurrencyLimiter {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (run) => {
    // A finishing run hands its slot straight to the next waiter (the count stays), so a newcomer cannot slip in between and exceed the limit.
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
