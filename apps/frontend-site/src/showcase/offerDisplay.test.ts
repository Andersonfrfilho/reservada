// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { ShowcasePackage } from '../api/types';
import { buildOffers } from './buildOffers';

const NO_RULES = { startWeekdays: [], nights: null, eventDays: null, checkInTime: null, checkOutTime: null, eventStartTime: null, eventEndTime: null, minGuests: null, maxGuests: null, parkingSpots: null };
const NO_CONTENT = { amenities: [], highlights: [], inclusions: [], notes: [], gallery: [], tagLabel: '', includesCommonPhotos: false };

const HOUSE: ShowcasePackage = {
  id: 'house', category: 'event', name: 'Locação do espaço', description: '', priceCents: 300_000, priceNote: 'Fim de semana, sexta a domingo', includes: '', capacity: 'até 100 pessoas',
  notes: '', amenities: '', photoUrl: null,
  details: {
    booking: { ...NO_RULES, startWeekdays: [5], eventDays: 3, eventStartTime: '13:00', eventEndTime: '23:00', parkingSpots: 20 },
    pricing: { mode: 'profile', weekdayPrices: [], profiles: [{ key: 'a', label: 'Até 50 pessoas', priceCents: 300_000 }, { key: 'b', label: 'Até 100 pessoas', priceCents: 300_000 }] },
    content: { ...NO_CONTENT, tagLabel: 'Recanto da Varanda', amenities: [{ icon: 'check-circle', label: 'Cozinha equipada' }] },
  },
  holdsCheckoutDay: false,
};

function offerOf(pack: ShowcasePackage) {
  const offers = buildOffers({ data: { packages: [pack], menu: { sections: [] } }, restaurant: { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false }, sitePhotos: [] });
  const offer = offers.all.find((candidate) => candidate.id === pack.id);
  if (offer === undefined) throw new Error('offer missing');
  return offer;
}

describe('offer display from package data', () => {
  test('the card tag is the package label, falling back to the category', () => {
    expect(offerOf(HOUSE).eyebrow).toBe('Recanto da Varanda');
    expect(offerOf({ ...HOUSE, details: { ...HOUSE.details!, content: { ...NO_CONTENT } } }).eyebrow).toBe('Evento');
  });

  test('profiles that cost the same show one price, not a list of identical options', () => {
    const offer = offerOf(HOUSE);
    expect(offer.prices).toHaveLength(1);
    expect(offer.prices[0]?.value.replace(/\s/g, ' ')).toBe('R$ 3.000');
  });

  test('parking leaves the schedule (it is listed once, under what the package has) and the days are not repeated', () => {
    const offer = offerOf(HOUSE);
    expect(offer.schedule.some((entry) => /estacionamento/i.test(entry.label))).toBe(false);
    expect(offer.amenities.filter((entry) => /estacionamento/i.test(entry.label))).toHaveLength(1);
    expect(offer.schedule.filter((entry) => /sexta/i.test(entry.label))).toHaveLength(1);
  });

  test('parking already named in the amenities is not added twice', () => {
    const offer = offerOf({ ...HOUSE, details: { ...HOUSE.details!, content: { ...NO_CONTENT, amenities: [{ icon: 'car', label: 'Estacionamento para 20 carros' }] } } });
    expect(offer.amenities.filter((entry) => /estacionamento/i.test(entry.label))).toHaveLength(1);
  });
});
