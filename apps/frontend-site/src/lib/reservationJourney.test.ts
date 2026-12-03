// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildJourney } from './reservationJourney';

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
