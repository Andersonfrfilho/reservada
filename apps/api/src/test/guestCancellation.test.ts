// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { BOOKING_RULES_DEFAULTS } from '@/shared/booking/bookingRules.constant';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { cancelWindow, daysUntilCheckIn, isBlockedByCancellations, refundPercentFor, suggestRefund, yearStartOf } from '@/shared/booking/guestCancellation';

const bands = BOOKING_RULES_DEFAULTS.cancellationBands;

describe('guest cancellation rules', () => {
  test('counts calendar days across month and year ends', () => {
    expect(daysUntilCheckIn({ checkIn: '2027-01-02', today: '2026-12-30' })).toBe(3);
    expect(daysUntilCheckIn({ checkIn: '2026-12-07', today: '2026-12-07' })).toBe(0);
    expect(daysUntilCheckIn({ checkIn: '2026-12-01', today: '2026-12-07' })).toBe(-6);
  });

  test('picks the band by notice and gives nothing back below the last one', () => {
    expect(refundPercentFor({ bands, daysBefore: 90 })).toBe(100);
    expect(refundPercentFor({ bands, daysBefore: 60 })).toBe(100);
    expect(refundPercentFor({ bands, daysBefore: 59 })).toBe(50);
    expect(refundPercentFor({ bands, daysBefore: 30 })).toBe(50);
    expect(refundPercentFor({ bands, daysBefore: 29 })).toBe(0);
    expect(refundPercentFor({ bands: [{ minDaysBeforeCheckIn: 10, refundPercent: 80 }], daysBefore: 3 })).toBe(0);
  });

  test('suggests the refund rounded down and what stays', () => {
    const suggestion = suggestRefund({ bands, paidCents: 100_001, checkIn: '2027-02-10', today: '2026-12-07' });
    expect(suggestion).toEqual({ daysBefore: 65, percent: 100, refundCents: 100_001, retainedCents: 0 });
    const half = suggestRefund({ bands, paidCents: 100_001, checkIn: '2027-01-15', today: '2026-12-07' });
    expect(half).toMatchObject({ percent: 50, refundCents: 50_000, retainedCents: 50_001 });
  });

  test('the deadline is inclusive and shows the last day', () => {
    expect(cancelWindow({ checkIn: '2026-12-20', today: '2026-12-13', minDays: 7 })).toEqual({ isOpen: true, daysBefore: 7, lastDay: '2026-12-13' });
    expect(cancelWindow({ checkIn: '2026-12-20', today: '2026-12-14', minDays: 7 }).isOpen).toBe(false);
    expect(cancelWindow({ checkIn: '2026-12-20', today: '2026-12-20', minDays: 0 }).isOpen).toBe(true);
  });

  test('blocks at the limit and never when the limit is 0', () => {
    expect(isBlockedByCancellations({ cancelledThisYear: 1, limit: 2 })).toBe(false);
    expect(isBlockedByCancellations({ cancelledThisYear: 2, limit: 2 })).toBe(true);
    expect(isBlockedByCancellations({ cancelledThisYear: 9, limit: 0 })).toBe(false);
    expect(yearStartOf('2026-12-07')).toBe('2026-01-01');
  });

  test('the company rules default to 7 days and 2 a year and accept changes inside the limits', () => {
    expect(resolveBookingRules({})).toMatchObject({ guestCancelMinDaysBeforeCheckIn: 7, guestCancelLimitPerYear: 2 });
    expect(resolveBookingRules({ guestCancelMinDaysBeforeCheckIn: 15, guestCancelLimitPerYear: 0 })).toMatchObject({ guestCancelMinDaysBeforeCheckIn: 15, guestCancelLimitPerYear: 0 });
    expect(resolveBookingRules({ guestCancelMinDaysBeforeCheckIn: 999 }).guestCancelMinDaysBeforeCheckIn).toBe(7);
  });
});
