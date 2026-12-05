// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Persistent rate limits count in windows aligned to the clock: a burst that crosses an edge (say 21:40:00 for ten minutes)
// is split between two windows and never reaches the limit. A test that counts a burst waits out the edge first.
export async function clearOfWindowEdge(windowMs: number, marginMs = 5_000): Promise<void> {
  const left = windowMs - (Date.now() % windowMs);
  if (left < marginMs) await Bun.sleep(left + 50);
}
