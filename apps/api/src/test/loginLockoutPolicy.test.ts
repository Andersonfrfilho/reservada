// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { applyFailure, lockMinutesForLevel, MAXIMUM_LOCK_MINUTES, type LockoutState } from '@/modules/security/loginLockout.policy';

const START = new Date('2031-01-01T10:00:00Z');
const FRESH: LockoutState = { failures: 0, lockLevel: 0, lockedUntil: null, lastFailureAt: START };

function failTimes(params: { readonly state: LockoutState; readonly times: number; readonly now: Date }): ReturnType<typeof applyFailure> {
  let result = { ...params.state, hasJustLocked: false };
  for (let index = 0; index < params.times; index += 1) result = applyFailure({ state: result, now: params.now });
  return result;
}

describe('progressive lockout policy', () => {
  test('doubles from 15 min and stops at 24 h', () => {
    expect([0, 1, 2, 3].map(lockMinutesForLevel)).toEqual([15, 30, 60, 120]);
    expect(lockMinutesForLevel(7)).toBe(MAXIMUM_LOCK_MINUTES);
    expect(lockMinutesForLevel(40)).toBe(MAXIMUM_LOCK_MINUTES);
  });

  test('four failures do not lock, the fifth locks for 15 min', () => {
    expect(failTimes({ state: FRESH, times: 4, now: START }).lockedUntil).toBeNull();
    const locked = failTimes({ state: FRESH, times: 5, now: START });
    expect(locked.hasJustLocked).toBe(true);
    expect(locked.lockedUntil?.getTime()).toBe(START.getTime() + 15 * 60_000);
  });

  test('the next round after the lock expires locks for 30 min, then 60', () => {
    const first = failTimes({ state: FRESH, times: 5, now: START });
    const afterFirst = new Date(START.getTime() + 16 * 60_000);
    const second = failTimes({ state: first, times: 5, now: afterFirst });
    expect(second.lockedUntil?.getTime()).toBe(afterFirst.getTime() + 30 * 60_000);
    const afterSecond = new Date(afterFirst.getTime() + 31 * 60_000);
    expect(failTimes({ state: second, times: 5, now: afterSecond }).lockedUntil?.getTime()).toBe(afterSecond.getTime() + 60 * 60_000);
  });

  test('a failure while locked changes nothing', () => {
    const locked = failTimes({ state: FRESH, times: 5, now: START });
    const again = applyFailure({ state: locked, now: new Date(START.getTime() + 60_000) });
    expect(again.lockedUntil).toEqual(locked.lockedUntil);
    expect(again.hasJustLocked).toBe(false);
    expect(again.lockLevel).toBe(locked.lockLevel);
  });

  test('a quiet day forgives the counters and the level', () => {
    const locked = failTimes({ state: FRESH, times: 5, now: START });
    const nextWeek = new Date(START.getTime() + 7 * 24 * 60 * 60_000);
    const result = failTimes({ state: locked, times: 5, now: nextWeek });
    expect(result.lockedUntil?.getTime()).toBe(nextWeek.getTime() + 15 * 60_000);
  });
});
