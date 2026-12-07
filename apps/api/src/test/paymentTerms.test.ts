// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { createHolidayCalendar } from '@adatechnology/holidays';

import { boletoClearsBeforeCheckIn, boletoHoldExpiresAt, buildPaymentTerms, PAYMENT_METHOD, QUOTE_CHANNEL } from '@/shared/booking/paymentTerms';

const NOW = new Date('2030-06-15T15:00:00Z');
const TODAY = '2030-06-15';
const RULES = resolveBookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 30, balanceDueDaysBeforeCheckIn: 7, boletoMinDaysBeforeCheckIn: 10, holdMinutesByChannel: { whatsapp: 120, site: 1440, panel: 600 } });
const terms = (overrides: Partial<Parameters<typeof buildPaymentTerms>[0]> = {}) => buildPaymentTerms({
  totalCents: 100_000, rules: RULES, checkIn: '2030-08-02', today: TODAY, now: NOW, channel: QUOTE_CHANNEL.SITE, ...overrides,
});

describe('buildPaymentTerms', () => {
  test('with the company calendar the balance falls due N business days before: weekends and the holidays in between are skipped', () => {
    // Check-in Friday 22/11/2030; Consciência Negra (Wed 20/11) and Proclamação da República (Fri 15/11) fall in the week before.
    expect(terms({ checkIn: '2030-11-22', calendar: createHolidayCalendar() })).toMatchObject({ balanceDueOn: '2030-11-11', isFullPaymentDue: false });
  });

  test('the deposit is the company percent and the balance is due N days before check-in', () => {
    expect(terms()).toMatchObject({ depositPercent: 30, depositCents: 30_000, balanceCents: 70_000, balanceDueOn: '2030-07-26', isFullPaymentDue: false });
  });

  test('a package percent replaces the company one', () => {
    expect(terms({ depositPercentOverride: 50 })).toMatchObject({ depositPercent: 50, depositCents: 50_000, balanceCents: 50_000 });
    expect(terms({ depositPercentOverride: 100 })).toMatchObject({ depositCents: 100_000, balanceCents: 0, balanceDueOn: null, isFullPaymentDue: false });
  });

  test('full plan (the product default): the whole total now, no balance, whatever the company or package deposit', () => {
    const full = resolveBookingRules({ isPrepaidBookingEnabled: true, depositPercent: 30 });
    expect(full.paymentPlan).toBe('full');
    expect(terms({ rules: full, depositPercentOverride: 50 })).toMatchObject({ depositPercent: 100, depositCents: 100_000, balanceCents: 0, balanceDueOn: null, isFullPaymentDue: false });
    // Inside what would be the balance window nothing changes: there is no balance and no "balance date has passed" reason.
    expect(terms({ rules: full, checkIn: '2030-06-18' })).toMatchObject({ depositCents: 100_000, balanceCents: 0, balanceDueOn: null, isFullPaymentDue: false });
    expect(terms({ rules: full }).paymentMethods).toEqual([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO]);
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

  test('check-in closer than the card minimum: only Pix', () => {
    expect(terms({ checkIn: '2030-06-17' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX]);
    expect(terms({ checkIn: '2030-06-15' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX]);
    expect(terms({ checkIn: '2030-06-18' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD]);
    const always = resolveBookingRules({ isPrepaidBookingEnabled: true, cardMinDaysBeforeCheckIn: 0 });
    expect(terms({ rules: always, checkIn: '2030-06-16' }).paymentMethods).toEqual([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD]);
  });

  test('the hold expires by channel, from the injected clock (the bot uses the WhatsApp time)', () => {
    expect(terms({ channel: QUOTE_CHANNEL.BOT }).holdExpiresAt).toBe('2030-06-15T17:00:00.000Z');
    expect(terms({ channel: QUOTE_CHANNEL.SITE }).holdExpiresAt).toBe('2030-06-16T15:00:00.000Z');
    expect(terms({ channel: QUOTE_CHANNEL.PANEL }).holdExpiresAt).toBe('2030-06-16T01:00:00.000Z');
  });

  test('check-in within 2 days: 2 hours to pay in any channel, never more', () => {
    expect(terms({ checkIn: '2030-06-16', channel: QUOTE_CHANNEL.SITE }).holdExpiresAt).toBe('2030-06-15T17:00:00.000Z');
    expect(terms({ checkIn: '2030-06-17', channel: QUOTE_CHANNEL.PANEL }).holdExpiresAt).toBe('2030-06-15T17:00:00.000Z');
    expect(terms({ checkIn: '2030-06-15', channel: QUOTE_CHANNEL.BOT }).holdExpiresAt).toBe('2030-06-15T17:00:00.000Z');
    // A channel time shorter than 2 hours stays as it is.
    const quick = resolveBookingRules({ isPrepaidBookingEnabled: true, holdMinutesByChannel: { whatsapp: 30, site: 1440, panel: 1440 } });
    expect(terms({ rules: quick, checkIn: '2030-06-16', channel: QUOTE_CHANNEL.BOT }).holdExpiresAt).toBe('2030-06-15T15:30:00.000Z');
  });

  test('the deadline never goes past noon of the day before the check-in', () => {
    const long = resolveBookingRules({ isPrepaidBookingEnabled: true, holdMinutesByChannel: { whatsapp: 120, site: 4320, panel: 1440 } });
    // Check-in on the 19th: 3 days of hold would end on the 18th at noon (São Paulo) at the latest.
    expect(terms({ rules: long, checkIn: '2030-06-19' }).holdExpiresAt).toBe('2030-06-18T15:00:00.000Z');
    expect(terms({ rules: long, checkIn: '2030-06-18' }).holdExpiresAt).toBe('2030-06-17T15:00:00.000Z');
    expect(terms({ rules: long, checkIn: '2030-08-02' }).holdExpiresAt).toBe('2030-06-18T15:00:00.000Z');
  });

  test('boleto stays available when the whole total is due, as long as check-in is far enough', () => {
    const near = resolveBookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit', balanceDueDaysBeforeCheckIn: 7, boletoMinDaysBeforeCheckIn: 3 });
    const result = terms({ rules: near, checkIn: '2030-06-20' });
    expect(result.isFullPaymentDue).toBe(true);
    expect(result.paymentMethods).toContain(PAYMENT_METHOD.BOLETO);
    expect(terms({ rules: near, checkIn: '2030-06-17' }).paymentMethods).not.toContain(PAYMENT_METHOD.BOLETO);
  });

  test('a company that does not take paid reservations holds nothing and charges nothing online', () => {
    const off = resolveBookingRules({ isPrepaidBookingEnabled: false });
    expect(terms({ rules: off })).toMatchObject({ isPrepaidBookingEnabled: false, depositCents: 0, balanceCents: 100_000, balanceDueOn: null, paymentMethods: [], holdExpiresAt: null });
  });
});

describe('boletoHoldExpiresAt', () => {
  const calendar = createHolidayCalendar({ extraHolidays: [{ date: '2030-06-20', name: 'Feriado da cidade', kind: 'municipal' }] });
  test('due date plus the extra business days, to the end of that day (São Paulo)', () => {
    // Tuesday 18th + 3 business days = Friday 21st, skipping nothing.
    expect(boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 3, calendar: createHolidayCalendar() })).toBe('2030-06-22T02:59:59.000Z');
    expect(boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 0, calendar })).toBe('2030-06-19T02:59:59.000Z');
  });
  test('weekends and the company holidays are not business days', () => {
    // 19th is the first business day, 20th is a company holiday, 21st the second, Monday 24th the third.
    expect(boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 3, calendar })).toBe('2030-06-25T02:59:59.000Z');
  });
  test('never past noon of the day before the check-in', () => {
    expect(boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 3, calendar: createHolidayCalendar(), checkIn: '2030-06-21' })).toBe('2030-06-20T15:00:00.000Z');
    expect(boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 3, calendar: createHolidayCalendar(), checkIn: '2030-07-01' })).toBe('2030-06-22T02:59:59.000Z');
  });
});

describe('boletoClearsBeforeCheckIn', () => {
  const calendar = createHolidayCalendar();
  test('boleto pago no último dia compensa em até 3 dias úteis: só vale se isso termina antes da entrada', () => {
    // paid by Tue 2030-06-18 (end of day) clears by Fri 06-21: fine for a check-in on 06-28, not for 06-20.
    const holdExpiresAt = boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 0, calendar });
    expect(boletoClearsBeforeCheckIn({ holdExpiresAt, checkIn: '2030-06-28', calendar })).toBe(true);
    expect(boletoClearsBeforeCheckIn({ holdExpiresAt, checkIn: '2030-06-20', calendar })).toBe(false);
  });
  test('o prazo limitado pela véspera da entrada nunca deixa o boleto compensar a tempo', () => {
    const holdExpiresAt = boletoHoldExpiresAt({ dueOn: '2030-06-18', extraBusinessDays: 0, calendar, checkIn: '2030-06-19' });
    expect(boletoClearsBeforeCheckIn({ holdExpiresAt, checkIn: '2030-06-19', calendar })).toBe(false);
  });
});
