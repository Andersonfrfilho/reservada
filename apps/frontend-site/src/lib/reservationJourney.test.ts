// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestPayment } from '../api/types';
import { buildJourney, journeyInputOfPayment } from './reservationJourney';

const statesOf = (journey: ReturnType<typeof buildJourney>): string => journey.steps.map((step) => `${step.id}:${step.state}`).join(' ');

describe('buildJourney: prepaid path', () => {
  test('a pre-reservation waiting for payment is on the payment step, bar a little past the first step', () => {
    const journey = buildJourney({ status: 'awaiting_payment', isPrepaid: true });
    expect(statesOf(journey)).toBe('held:done payment:current clearing:upcoming confirmed:upcoming');
    expect(journey.percent).toBe(38);
    expect(journey.currentPosition).toBe(2);
  });
  test('approved and waiting for clearing is the third step', () => {
    const journey = buildJourney({ status: 'payment_confirming', isPrepaid: true });
    expect(statesOf(journey)).toBe('held:done payment:done clearing:current confirmed:upcoming');
    expect(journey.percent).toBe(63);
    expect(journey.currentId).toBe('clearing');
  });
  test('confirmed finishes the bar and keeps the last step as the current one', () => {
    const journey = buildJourney({ status: 'confirmed', isPrepaid: true });
    expect(statesOf(journey)).toBe('held:done payment:done clearing:done confirmed:done');
    expect(journey.percent).toBe(100);
    expect(journey.currentPosition).toBe(4);
  });
});

describe('buildJourney: request path (prepaid off)', () => {
  test('pending is the first of two steps and confirmed ends it', () => {
    expect(statesOf(buildJourney({ status: 'pending', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
    expect(buildJourney({ status: 'pending', isPrepaid: false }).percent).toBe(25);
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: false }))).toBe('request:done confirmed:done');
  });
});

describe('buildJourney: deviations', () => {
  test.each(['expired', 'cancelled', 'refused'] as const)('%s ends the journey as a deviation after the first step', (status) => {
    const journey = buildJourney({ status, isPrepaid: true });
    expect(journey.isDeviation).toBe(true);
    expect(statesOf(journey)).toBe(`held:done ${status}:deviation`);
    expect(journey.currentId).toBe(status);
  });
  test('the request path deviates from its own first step', () => {
    expect(statesOf(buildJourney({ status: 'refused', isPrepaid: false }))).toBe('request:done refused:deviation');
  });
});

describe('buildJourney: the path follows what really happened', () => {
  test('prepaid off never shows payment steps, whatever the status', () => {
    expect(statesOf(buildJourney({ status: 'payment_confirming', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
    expect(statesOf(buildJourney({ status: 'awaiting_payment', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: false, paymentOutcome: null }))).toBe('request:done confirmed:done');
  });
  test('a pre-reservation sent back to pending frees its dates: it is a plain request again', () => {
    const journey = buildJourney({ status: 'pending', isPrepaid: true });
    expect(statesOf(journey)).toBe('request:current confirmed:upcoming');
    expect(journey.currentId).toBe('request');
  });
  test('confirmed by the team before any payment drops the payment steps instead of marking them done', () => {
    const journey = buildJourney({ status: 'confirmed', isPrepaid: true, paymentOutcome: null });
    expect(statesOf(journey)).toBe('held:done confirmed:done');
    expect(journey.percent).toBe(100);
  });
  test('an unknown or received payment keeps the full path', () => {
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true }))).toBe('held:done payment:done clearing:done confirmed:done');
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true, paymentOutcome: 'received' }))).toBe('held:done payment:done clearing:done confirmed:done');
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true, paymentOutcome: 'unknown' }))).toBe('held:done payment:done clearing:done confirmed:done');
  });
  test('an unreadable payment never ends a waiting journey off the path', () => {
    expect(buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentOutcome: 'unknown' }).isDeviation).toBe(false);
  });
  test('a refund after the team confirmed never contradicts the confirmed status', () => {
    const journey = buildJourney({ status: 'confirmed', isPrepaid: true, paymentOutcome: 'issue' });
    expect(statesOf(journey)).toBe('held:done confirmed:done');
    expect(journey.isDeviation).toBe(false);
  });
  test('a refund or chargeback while still confirming ends the journey off the path, after the hold and the payment', () => {
    const journey = buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentOutcome: 'issue' });
    expect(statesOf(journey)).toBe('held:done payment:done refunded:deviation');
    expect(journey.isDeviation).toBe(true);
    expect(journey.currentId).toBe('refunded');
  });
});

describe('journeyInputOfPayment: the success screen follows the payment, not only the hold', () => {
  const payment = (state: GuestPayment['state']): GuestPayment => ({ state, charges: [] });
  test('no hold is a plain request', () => {
    expect(statesOf(buildJourney(journeyInputOfPayment({ hold: false, payment: undefined })))).toBe('request:current confirmed:upcoming');
  });
  test('a hold without a payment answer, or waiting for it, is on the payment step', () => {
    for (const state of [undefined, payment('ready'), payment('charge_pending')]) {
      expect(buildJourney(journeyInputOfPayment({ hold: true, payment: state })).currentId).toBe('payment');
    }
  });
  test('approved and waiting to clear is the Em confirmação step, not the payment step', () => {
    const journey = buildJourney(journeyInputOfPayment({ hold: true, payment: payment('clearing') }));
    expect(journey.currentId).toBe('clearing');
    expect(journey.currentPosition).toBe(3);
  });
  test('settled is confirmed and refunded is the deviation', () => {
    expect(buildJourney(journeyInputOfPayment({ hold: true, payment: payment('paid') })).currentId).toBe('confirmed');
    expect(buildJourney(journeyInputOfPayment({ hold: true, payment: payment('refunded') })).currentId).toBe('refunded');
  });
});
