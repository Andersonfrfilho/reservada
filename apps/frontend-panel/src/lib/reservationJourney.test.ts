// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildJourney, journeyFactsOfCharges } from './reservationJourney';
import { JOURNEY_STEP_HINT, JOURNEY_STEP_LABEL } from './reservationJourneyTexts';

const statesOf = (journey: ReturnType<typeof buildJourney>): string => journey.steps.map((step) => `${step.id}:${step.state}`).join(' ');

describe('buildJourney: prepaid path', () => {
  test('waiting for payment, approved and waiting for clearing, and confirmed', () => {
    expect(statesOf(buildJourney({ status: 'awaiting_payment', isPrepaid: true }))).toBe('held:done payment:current clearing:upcoming confirmed:upcoming');
    const clearing = buildJourney({ status: 'payment_confirming', isPrepaid: true });
    expect(statesOf(clearing)).toBe('held:done payment:done clearing:current confirmed:upcoming');
    expect(clearing.percent).toBe(63);
    const confirmed = buildJourney({ status: 'confirmed', isPrepaid: true });
    expect(confirmed.percent).toBe(100);
    expect(confirmed.currentPosition).toBe(4);
  });
});

describe('buildJourney: request path and deviations', () => {
  test('prepaid off is two steps', () => {
    expect(statesOf(buildJourney({ status: 'pending', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
  });
  test.each(['expired', 'cancelled', 'refused'] as const)('%s is a deviation after the first step', (status) => {
    expect(statesOf(buildJourney({ status, isPrepaid: true }))).toBe(`held:done ${status}:deviation`);
  });
  test('a refund or chargeback while confirming keeps the hold and the payment, then deviates', () => {
    expect(statesOf(buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentIssue: 'refunded' }))).toBe('held:done payment:done refunded:deviation');
    expect(buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentIssue: 'chargeback' }).currentId).toBe('chargeback');
  });
  test('a refund on a confirmed reservation never contradicts the confirmed status', () => {
    const journey = buildJourney({ status: 'confirmed', isPrepaid: true, paymentIssue: 'refunded' });
    expect(statesOf(journey)).toBe('held:done confirmed:done');
    expect(journey.isDeviation).toBe(false);
  });
  test('every step has a label and a hint', () => {
    for (const id of Object.keys(JOURNEY_STEP_LABEL)) expect(JOURNEY_STEP_HINT[id as keyof typeof JOURNEY_STEP_HINT].length).toBeGreaterThan(10);
  });
});

describe('buildJourney: the path follows what really happened', () => {
  test('prepaid off: waiting for confirmation and confirmed never show payment steps, whatever the status', () => {
    expect(statesOf(buildJourney({ status: 'payment_confirming', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
    expect(statesOf(buildJourney({ status: 'awaiting_payment', isPrepaid: false }))).toBe('request:current confirmed:upcoming');
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: false, isPaymentMissing: true }))).toBe('request:done confirmed:done');
  });
  test('a pre-reservation sent back to pending frees its dates: it is a plain request again, not a hold waiting for money', () => {
    const journey = buildJourney({ status: 'pending', isPrepaid: true });
    expect(statesOf(journey)).toBe('request:current confirmed:upcoming');
    expect(journey.currentId).toBe('request');
  });
  test('confirmed by the team before any payment drops the payment steps instead of marking them done', () => {
    const journey = buildJourney({ status: 'confirmed', isPrepaid: true, isPaymentMissing: true });
    expect(statesOf(journey)).toBe('held:done confirmed:done');
    expect(journey.percent).toBe(100);
    expect(journey.currentPosition).toBe(2);
  });
  test('an unknown payment (not read yet, or the read failed) keeps the full path as before', () => {
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true }))).toBe('held:done payment:done clearing:done confirmed:done');
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true, isPaymentMissing: false }))).toBe('held:done payment:done clearing:done confirmed:done');
  });
  test('a refund that is known to have happened leaves the hold and the payment, then deviates', () => {
    expect(statesOf(buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentIssue: 'refunded' }))).toBe('held:done payment:done refunded:deviation');
  });
});

describe('journeyFactsOfCharges', () => {
  test('an approved charge wins over an older refunded one: the newer payment is never hidden by the old refund', () => {
    expect(journeyFactsOfCharges([{ status: 'refunded' }, { status: 'approved' }])).toEqual({ isPaymentMissing: false });
  });
  test('a chargeback is told before a refund, and both count as a payment that happened', () => {
    expect(journeyFactsOfCharges([{ status: 'refunded' }, { status: 'chargeback' }])).toEqual({ paymentIssue: 'chargeback', isPaymentMissing: false });
    expect(journeyFactsOfCharges([{ status: 'refunded' }])).toEqual({ paymentIssue: 'refunded', isPaymentMissing: false });
  });
  test('only pending, failed or no charge at all means no payment ever happened', () => {
    expect(journeyFactsOfCharges([{ status: 'pending' }, { status: 'failed' }])).toEqual({ isPaymentMissing: true });
    expect(journeyFactsOfCharges([])).toEqual({ isPaymentMissing: true });
  });
});
