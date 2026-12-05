// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { BOOKING_RULES_DEFAULTS } from '@/shared/booking/bookingRules.constant';
import { bookingRulesSchema, resolveBookingRules } from '@/shared/booking/bookingRules.schema';

function issuePaths(input: unknown): string[] {
  const result = bookingRulesSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('bookingRulesSchema', () => {
  test('an empty object takes every product default (prepaid booking off)', () => {
    const rules = bookingRulesSchema.parse({});
    expect(rules).toEqual(JSON.parse(JSON.stringify(BOOKING_RULES_DEFAULTS)));
    expect(rules.isPrepaidBookingEnabled).toBe(false);
    expect(rules.holdMinutesByChannel).toEqual({ whatsapp: 120, site: 1440, panel: 1440 });
  });

  test('a partial value keeps what was set and defaults the rest, also inside nested objects', () => {
    const rules = bookingRulesSchema.parse({ depositPercent: 30, holdMinutesByChannel: { whatsapp: 60 }, securityDeposit: { mode: 'pix' } });
    expect(rules.depositPercent).toBe(30);
    expect(rules.holdMinutesByChannel).toEqual({ whatsapp: 60, site: 1440, panel: 1440 });
    // A mode stored before the 2026-12-04 decision (a payment method) now means the deposit is charged.
    expect(rules.securityDeposit).toEqual({ mode: 'required', defaultAmountCents: 0, cancellationDeadlineDays: 7, guestRules: '' });
    expect(rules.balanceDueDaysBeforeCheckIn).toBe(7);
  });

  test('values out of range, fractions and unknown modes are refused, all at once', () => {
    const paths = issuePaths({
      depositPercent: 101, balanceDueDaysBeforeCheckIn: -1, boletoExtraBusinessDays: 1.5, maxActiveHoldsPerContact: 0,
      holdMinutesByChannel: { site: 5 }, securityDeposit: { mode: 'cash', defaultAmountCents: -1 },
    });
    expect(paths).toEqual(expect.arrayContaining([
      'depositPercent', 'balanceDueDaysBeforeCheckIn', 'boletoExtraBusinessDays', 'maxActiveHoldsPerContact',
      'holdMinutesByChannel.site', 'securityDeposit.mode', 'securityDeposit.defaultAmountCents',
    ]));
  });

  test('cancellation bands: at least one, days strictly decreasing, refund 0 to 100', () => {
    expect(issuePaths({ cancellationBands: [] })).toEqual(['cancellationBands']);
    expect(issuePaths({ cancellationBands: [{ minDaysBeforeCheckIn: 30, refundPercent: 50 }, { minDaysBeforeCheckIn: 60, refundPercent: 100 }] })).toEqual(['cancellationBands.1.minDaysBeforeCheckIn']);
    expect(issuePaths({ cancellationBands: [{ minDaysBeforeCheckIn: 30, refundPercent: 50 }, { minDaysBeforeCheckIn: 30, refundPercent: 0 }] })).toEqual(['cancellationBands.1.minDaysBeforeCheckIn']);
    expect(issuePaths({ cancellationBands: [{ minDaysBeforeCheckIn: 30, refundPercent: 101 }] })).toEqual(['cancellationBands.0.refundPercent']);
    expect(issuePaths({ cancellationBands: [{ minDaysBeforeCheckIn: 10, refundPercent: 100 }] })).toEqual([]);
  });
});

describe('resolveBookingRules', () => {
  test('nothing stored resolves to the defaults', () => {
    expect(resolveBookingRules(undefined)).toEqual(bookingRulesSchema.parse({}));
    expect(resolveBookingRules({}).cancellationBands).toHaveLength(3);
  });

  test('a stored partial value is completed, and a stored value that no longer validates falls back to the defaults', () => {
    expect(resolveBookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 20 })).toMatchObject({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 20, maxActiveHoldsPerContact: 2 });
    expect(resolveBookingRules({ depositPercent: 500 }).depositPercent).toBe(50);
  });
});
