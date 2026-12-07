// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { ShowcasePackage } from '../api/types';
import { buildOffers } from './buildOffers';
import type { BookingSeason, StayCalendar } from '../../../api/src/shared/booking/stayRules.types';
import { buildStartRule, fixedEndCorrection, packageDaysIn } from './packageCalendar';
import { priceStay } from './pages/landing/availabilityPricing';
import { parseIso, toIso } from './stayDates';

const NO_RULES = { startWeekdays: [], nights: null, eventDays: null, checkInTime: null, checkOutTime: null, eventStartTime: null, eventEndTime: null, minGuests: null, maxGuests: null, parkingSpots: null };

const CHALET: ShowcasePackage = {
  id: 'chalet', category: 'lodging', name: 'Chalé', description: 'Chalé de 35 m²', priceCents: 210_000, priceNote: 'fim de semana', includes: '', capacity: 'até 4 pessoas',
  notes: '', amenities: '', photoUrl: '/foto-principal',
  details: {
    booking: { ...NO_RULES, startWeekdays: [5], nights: 2, checkInTime: '14:00', checkOutTime: '11:00', maxGuests: 4 },
    pricing: { mode: 'profile', weekdayPrices: [], profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }, { key: 'casal-com-pet', label: 'Casal com pet', priceCents: 225_000 }] },
    content: { amenities: [{ icon: 'fridge', label: 'Frigobar' }], inclusions: ['Café da manhã'], notes: [{ title: 'Pet', text: 'Combine antes.' }], gallery: ['/foto-2'] },
  },
  holdsCheckoutDay: false,
};

const SUNDAY_SEASON: BookingSeason = {
  id: 'season', name: 'Fim de ano', startsOn: '2026-12-01', endsOn: '2026-12-31', startWeekdays: [], endWeekday: 0, nights: null, minNights: null,
  packageIds: [], pricing: null, notice: '', campaignLine: '', isActive: true,
};
const SUNDAY_CALENDAR: StayCalendar = { seasons: [SUNDAY_SEASON], daysOff: [], blockedDates: [] };

function withoutFixedLength(pack: ShowcasePackage): ShowcasePackage {
  return { ...pack, details: pack.details === undefined ? undefined : { ...pack.details, booking: { ...pack.details.booking, nights: null } } };
}

function offerOf(pack: ShowcasePackage) {
  const offers = buildOffers({ data: { packages: [pack], menu: { sections: [] } }, restaurant: { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false }, sitePhotos: [] });
  const offer = offers.all.find((candidate) => candidate.id === pack.id);
  if (offer === undefined) throw new Error('offer missing');
  return offer;
}

describe('package rules on the site (spec 006)', () => {
  test('the offer carries the profile prices, the schedule, the rich content and the gallery', () => {
    const offer = offerOf(CHALET);
    expect(offer.prices.map((price) => `${price.label} ${price.value}`.replace(/\s/g, ' '))).toEqual(['Casal R$ 2.100', 'Casal com pet R$ 2.250']);
    expect(offer.schedule[0]?.label).toBe('Fim de semana · sexta 14h a domingo 11h');
    expect(offer.amenities.map((item) => item.icon)).toContain('fridge');
    expect(offer.included[0]?.label).toBe('Café da manhã');
    expect(offer.rules[0]?.label).toBe('Pet: Combine antes.');
    expect(offer.photos.map((photo) => photo.src)).toEqual(['/foto-principal', '/foto-2']);
  });

  test('the calendar takes only Fridays and closes the stay on Sunday; a held weekend is not offered', () => {
    const offer = offerOf(CHALET);
    const rule = buildStartRule({ offer, blocked: new Set(['2026-12-19']) });
    expect(rule?.isAllowed(parseIso('2026-12-10') ?? new Date())).toBe(false);
    expect(rule?.isAllowed(parseIso('2026-12-11') ?? new Date())).toBe(true);
    expect(toIso(rule?.endFor?.(parseIso('2026-12-11') ?? new Date()) ?? new Date())).toBe('2026-12-13');
    expect(rule?.isAllowed(parseIso('2026-12-18') ?? new Date())).toBe(false);
    expect(buildStartRule({ offer: offerOf({ ...CHALET, details: undefined }), blocked: new Set() })).toBeUndefined();
  });

  test('the availability card keeps the price on a start day the package does not take and shows "a partir de" otherwise', () => {
    const offer = offerOf(CHALET);
    const refused = priceStay({ offer, checkIn: parseIso('2026-12-10') ?? new Date(), checkOut: parseIso('2026-12-12') ?? new Date() });
    expect(refused).toMatchObject({ action: 'unavailable', note: 'entrada só sexta', caption: 'A partir de' });
    expect(refused.cents).toBeGreaterThan(0);
    expect(priceStay({ offer, checkIn: parseIso('2026-12-11') ?? new Date(), checkOut: parseIso('2026-12-13') ?? new Date() }))
      .toMatchObject({ action: 'book', caption: 'A partir de' });
  });

  test('a package without a fixed length keeps the check-out the guest picked; a fixed one moves it to the implied end', () => {
    const freeLength = offerOf({ ...CHALET, details: CHALET.details === undefined ? undefined : { ...CHALET.details, booking: { ...CHALET.details.booking, nights: null } } });
    const freeRule = buildStartRule({ offer: freeLength, blocked: new Set() });
    const checkIn = parseIso('2026-12-11') ?? new Date();
    expect(fixedEndCorrection({ startRule: freeRule, checkIn, checkOut: parseIso('2026-12-15') })).toBeUndefined();
    expect(fixedEndCorrection({ startRule: freeRule, checkIn, checkOut: undefined })).toBeUndefined();
    const fixedRule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set() });
    expect(fixedEndCorrection({ startRule: fixedRule, checkIn, checkOut: parseIso('2026-12-15') })).toBe('2026-12-13');
    expect(fixedEndCorrection({ startRule: fixedRule, checkIn, checkOut: parseIso('2026-12-13') })).toBeUndefined();
    expect(fixedEndCorrection({ startRule: undefined, checkIn, checkOut: undefined })).toBeUndefined();
  });

  test('a season that ends on Sunday moves a mid-week check-out to Sunday for a Friday check-in', () => {
    const rule = buildStartRule({ offer: offerOf(withoutFixedLength(CHALET)), blocked: new Set(), calendar: SUNDAY_CALENDAR });
    const checkIn = parseIso('2026-12-11') ?? new Date();
    expect(toIso(rule?.endFor(checkIn) ?? new Date())).toBe('2026-12-13');
    expect(fixedEndCorrection({ startRule: rule, checkIn, checkOut: parseIso('2026-12-15') })).toBe('2026-12-13');
    expect(fixedEndCorrection({ startRule: rule, checkIn, checkOut: parseIso('2026-12-13') })).toBeUndefined();
  });

  test('a free package with a start day but no season keeps the picked check-out', () => {
    const rule = buildStartRule({ offer: offerOf(withoutFixedLength(CHALET)), blocked: new Set() });
    const checkIn = parseIso('2026-12-11') ?? new Date();
    expect(rule?.endFor(checkIn)).toBeUndefined();
    expect(fixedEndCorrection({ startRule: rule, checkIn, checkOut: parseIso('2026-12-15') })).toBeUndefined();
  });

  test('without a start rule a defined check-out is kept', () => {
    const checkIn = parseIso('2026-12-11') ?? new Date();
    expect(fixedEndCorrection({ startRule: undefined, checkIn, checkOut: parseIso('2026-12-15') })).toBeUndefined();
  });

  test('a package that holds the check-out day follows the same season end', () => {
    const rule = buildStartRule({ offer: offerOf({ ...withoutFixedLength(CHALET), holdsCheckoutDay: true }), blocked: new Set(), calendar: SUNDAY_CALENDAR });
    const checkIn = parseIso('2026-12-11') ?? new Date();
    expect(fixedEndCorrection({ startRule: rule, checkIn, checkOut: parseIso('2026-12-15') })).toBe('2026-12-13');
  });

  test('the nights after an entry day and the departure read as part of the package; other days do not', () => {
    const rule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set() });
    if (rule === undefined) throw new Error('rule missing');
    const days = packageDaysIn({ startRule: rule, from: parseIso('2027-01-03') ?? new Date(), to: parseIso('2027-01-16') ?? new Date(), isStartOk: rule.isAllowed });
    expect([...days].sort()).toEqual(['2027-01-03', '2027-01-09', '2027-01-10', '2027-01-16']);
  });
});
