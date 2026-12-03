// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildJourney } from './reservationJourney';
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
  test('a refund or chargeback keeps the hold and the payment, then deviates', () => {
    expect(statesOf(buildJourney({ status: 'confirmed', isPrepaid: true, paymentIssue: 'refunded' }))).toBe('held:done payment:done refunded:deviation');
    expect(buildJourney({ status: 'payment_confirming', isPrepaid: true, paymentIssue: 'chargeback' }).currentId).toBe('chargeback');
  });
  test('every step has a label and a hint', () => {
    for (const id of Object.keys(JOURNEY_STEP_LABEL)) expect(JOURNEY_STEP_HINT[id as keyof typeof JOURNEY_STEP_HINT].length).toBeGreaterThan(10);
  });
});
