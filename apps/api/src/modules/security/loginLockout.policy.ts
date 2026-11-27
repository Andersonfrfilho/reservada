// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const MAX_FAILED_ATTEMPTS = 5;
export const BASE_LOCK_MINUTES = 15;
export const MAXIMUM_LOCK_MINUTES = 24 * 60;
// A quiet day forgives the account: counters and the escalation level start over.
export const FORGIVE_AFTER_MILLISECONDS = 24 * 60 * 60_000;

export type LockoutState = {
  readonly failures: number;
  readonly lockLevel: number;
  readonly lockedUntil: Date | null;
  readonly lastFailureAt: Date;
};

export function lockMinutesForLevel(level: number): number {
  return Math.min(BASE_LOCK_MINUTES * 2 ** level, MAXIMUM_LOCK_MINUTES);
}

export function isLocked(params: { readonly state: Pick<LockoutState, 'lockedUntil'>; readonly now: Date }): boolean {
  return params.state.lockedUntil !== null && params.state.lockedUntil.getTime() > params.now.getTime();
}

// 5 failures lock for 15 min, then 30, 60, ... up to 24 h; a failure never extends a lock that is still running.
export function applyFailure(params: { readonly state: LockoutState; readonly now: Date }): LockoutState & { readonly hasJustLocked: boolean } {
  const { state, now } = params;
  if (isLocked({ state, now })) return { ...state, hasJustLocked: false };
  const isForgiven = now.getTime() - state.lastFailureAt.getTime() > FORGIVE_AFTER_MILLISECONDS;
  const failures = (isForgiven ? 0 : state.failures) + 1;
  const lockLevel = isForgiven ? 0 : state.lockLevel;
  if (failures < MAX_FAILED_ATTEMPTS) return { failures, lockLevel, lockedUntil: null, lastFailureAt: now, hasJustLocked: false };
  const lockedUntil = new Date(now.getTime() + lockMinutesForLevel(lockLevel) * 60_000);
  return { failures: 0, lockLevel: lockLevel + 1, lockedUntil, lastFailureAt: now, hasJustLocked: true };
}
