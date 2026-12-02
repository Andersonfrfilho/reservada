// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ReservationDatesUnavailableError } from '@/shared/errors/AppError';

const EXCLUSION_VIOLATION = '23P01';
const DEADLOCK_DETECTED = '40P01';
const DEADLOCK_RETRY_LIMIT = 3;

function sqlStateOf(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code;
}

// The `reservations_no_overlap` constraint is the guarantee; this only turns its violation into the 409 the panel shows.
// Concurrent writers over the same nights can also deadlock on each other's in-flight rows: the loser retries (and then meets the winner's row).
export async function guardOverlap<TResult>(run: () => Promise<TResult>): Promise<TResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const code = sqlStateOf(error);
      const isLastAttempt = attempt >= DEADLOCK_RETRY_LIMIT;
      if (code === EXCLUSION_VIOLATION || (code === DEADLOCK_DETECTED && isLastAttempt)) throw new ReservationDatesUnavailableError();
      if (code !== DEADLOCK_DETECTED) throw error;
    }
  }
}
