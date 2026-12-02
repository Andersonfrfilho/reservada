// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { Offer, OfferItem } from './offer.types';
import { sharedConditions } from './sharedConditions';

const rule = (topic: string, text: string): OfferItem => ({ icon: 'shield', label: `${topic}: ${text}`, topic });
const offer = (id: string, rules: readonly OfferItem[]): Offer => ({
  id, kind: 'lodging', packageCategory: 'lodging', title: id, eyebrow: '', isWholeHouse: false, summary: '', capacity: 2, isPerNight: false, pills: [], prices: [], priceCents: undefined,
  amenities: [], included: [], schedule: [], rules, photos: [],
});

describe('Condições of the landing page', () => {
  test('a condition written in one package only stays on that package page', () => {
    const house = offer('casa', [rule('Nota importante', 'Traga o enxoval.'), rule('Pet friendly', 'Casa.')]);
    const chalet = offer('chale', [rule('Pet friendly', 'Chalé.')]);
    expect(sharedConditions([house, chalet])).toEqual(['Pet friendly: Casa.']);
  });

  test('with a single package everything is shown', () => {
    expect(sharedConditions([offer('casa', [rule('Nota importante', 'Traga o enxoval.')])])).toEqual(['Nota importante: Traga o enxoval.']);
  });
});
