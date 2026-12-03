// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { RescheduleState } from '../api/types';
import type { Offer } from '../showcase/offer.types';
import { describeBlockedReason, describePriceDifference, describeUsage, estimateStayCents } from './rescheduleRules';

const BASE_OFFER = { priceCents: 45_000, isPerNight: true } as unknown as Offer;
const WEEKEND_OFFER = { priceCents: 120_000, isPerNight: false } as unknown as Offer;
const STATE: RescheduleState = { isAllowed: false, reason: 'limit', changesUsed: 2, maximumChanges: 2, minimumDays: 2, lastChangeDate: '2031-03-08' };

describe('estimateStayCents', () => {
  test('per-night price times the nights', () => {
    expect(estimateStayCents({ offer: BASE_OFFER, checkIn: new Date(2031, 2, 10), checkOut: new Date(2031, 2, 13) })).toBe(135_000);
  });

  test('the weekend package only counts for Friday plus two nights; any other range is left to the team', () => {
    expect(estimateStayCents({ offer: WEEKEND_OFFER, checkIn: new Date(2031, 2, 7), checkOut: new Date(2031, 2, 9) })).toBe(120_000);
    expect(estimateStayCents({ offer: WEEKEND_OFFER, checkIn: new Date(2031, 2, 10), checkOut: new Date(2031, 2, 12) })).toBeUndefined();
    expect(estimateStayCents({ offer: undefined, checkIn: new Date(2031, 2, 7), checkOut: new Date(2031, 2, 9) })).toBeUndefined();
  });
});

describe('describePriceDifference', () => {
  test('says more, less, same, or that the team confirms', () => {
    expect(describePriceDifference({ currentCents: 90_000, nextCents: 135_000 })).toMatchObject({ tone: 'more' });
    expect(describePriceDifference({ currentCents: 135_000, nextCents: 90_000 })).toMatchObject({ tone: 'less' });
    expect(describePriceDifference({ currentCents: 90_000, nextCents: 90_000 })).toMatchObject({ tone: 'same' });
    expect(describePriceDifference({ currentCents: undefined, nextCents: 90_000 })).toMatchObject({ tone: 'unknown' });
  });
});

describe('texts', () => {
  test('usage and blocked reasons read like the card shows them', () => {
    expect(describeUsage({ ...STATE, changesUsed: 1 })).toBe('1 de 2 trocas usadas');
    expect(describeBlockedReason(STATE)).toContain('já usou as trocas');
    expect(describeBlockedReason({ ...STATE, reason: 'too_late' })).toContain('O prazo para trocar terminou');
    expect(describeBlockedReason({ ...STATE, reason: 'price_fixed' })).toContain('fale com a equipe');
  });
});
