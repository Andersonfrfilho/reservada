// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import { BLOCKED_DATE_MODE, EMPTY_STAY_CALENDAR } from '../../../api/src/shared/booking/stayRules.types';
import { addDays, defaultStay, toIso } from './stayDates';

describe('defaultStay', () => {
  test('skips weekends inside a date closed for every package', () => {
    const open = defaultStay();
    const checkIn = open.checkIn ?? new Date();
    const closed = { id: 'x', label: 'Fechado', startsOn: toIso(checkIn), endsOn: toIso(addDays(checkIn, 9)), mode: BLOCKED_DATE_MODE.CLOSED, packageIds: [], rule: null };
    const moved = defaultStay({ ...EMPTY_STAY_CALENDAR, blockedDates: [closed] });
    expect(toIso(moved.checkIn ?? new Date())).toBe(toIso(addDays(checkIn, 14)));
    expect(moved.checkIn?.getDay()).toBe(5);
  });

  test('a date closed for one package only does not move the opening weekend', () => {
    const open = defaultStay();
    const checkIn = open.checkIn ?? new Date();
    const closed = { id: 'x', label: 'Fechado', startsOn: toIso(checkIn), endsOn: toIso(checkIn), mode: BLOCKED_DATE_MODE.CLOSED, packageIds: ['p'], rule: null };
    expect(toIso(defaultStay({ ...EMPTY_STAY_CALENDAR, blockedDates: [closed] }).checkIn ?? new Date())).toBe(toIso(checkIn));
  });
});
