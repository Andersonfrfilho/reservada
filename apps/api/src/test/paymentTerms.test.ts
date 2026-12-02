// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { buildPaymentTerms, PAYMENT_METHOD, QUOTE_CHANNEL } from '@/shared/booking/paymentTerms';

const NOW = new Date('2030-06-15T15:00:00Z');
const TODAY = '2030-06-15';
const RULES = resolveBookingRules({ depositPercent: 30, balanceDueDaysBeforeCheckIn: 7, boletoMinDaysBeforeCheckIn: 10, holdMinutesByChannel: { whatsapp: 120, site: 1440, panel: 600 } });
const terms = (overrides: Partial<Parameters<typeof buildPaymentTerms>[0]> = {}) => buildPaymentTerms({
  totalCents: 100_000, rules: RULES, checkIn: '2030-08-02', today: TODAY, now: NOW, channel: QUOTE_CHANNEL.SITE, ...overrides,
});

describe('buildPaymentTerms', () => {
  test('the deposit is the company percent and the balance is due N days before check-in', () => {
    expect(terms()).toMatchObject({ depositPercent: 30, depositCents: 30_000, balanceCents: 70_000, balanceDueOn: '2030-07-26', isFullPaymentDue: false });
  });

  test('a package percent replaces the company one', () => {
    expect(terms({ depositPercentOverride: 50 })).toMatchObject({ depositPercent: 50, depositCents: 50_000, balanceCents: 50_000 });
    expect(terms({ depositPercentOverride: 100 })).toMatchObject({ depositCents: 100_000, balanceCents: 0, balanceDueOn: null, isFullPaymentDue: false });
  });

  test('deposit + balance is always the total, whatever the rounding', () => {
    for (const totalCents of [1, 999, 33_333, 100_001, 1_234_567]) {
      for (const percent of [1, 33, 50, 67, 99]) {
        const result = terms({ totalCents, depositPercentOverride: percent });
        expect(result.depositCents + result.balanceCents).toBe(totalCents);
        expect(Number.isInteger(result.depositCents)).toBe(true);
      }
    }
  });

  test('inside the balance window the whole total is due now (the day itself counts)', () => {
    expect(terms({ checkIn: '2030-06-20' })).toMatchObject({ depositCents: 100_000, balanceCents: 0, balanceDueOn: null, isFullPaymentDue: true });
    expect(terms({ checkIn: '2030-06-22' })).toMatchObject({ isFullPaymentDue: true });
    expect(terms({ checkIn: '2030-06-23' })).toMatchObject({ isFullPaymentDue: false, balanceDueOn: '2030-06-16' });
  });

  test('boleto only when check-in is at least the minimum days away', () => {
    expect(terms({ checkIn: '2030-06-25' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO]);
    expect(terms({ checkIn: '2030-06-24' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD]);
  });

  test('the hold expires by channel, from the injected clock (the bot uses the WhatsApp time)', () => {
    expect(terms({ channel: QUOTE_CHANNEL.BOT }).holdExpiresAt).toBe('2030-06-15T17:00:00.000Z');
    expect(terms({ channel: QUOTE_CHANNEL.SITE }).holdExpiresAt).toBe('2030-06-16T15:00:00.000Z');
    expect(terms({ channel: QUOTE_CHANNEL.PANEL }).holdExpiresAt).toBe('2030-06-16T01:00:00.000Z');
  });
});
