// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayCalendar } from '../../../api/src/shared/booking/stayRules.types';
import type { ShowcasePackage } from '../api/types';
import { buildOffers } from './buildOffers';
import { buildStartRule } from './packageCalendar';
import { priceStay } from './pages/landing/availabilityPricing';
import { parseIso, toIso } from './stayDates';

const NO_RULES = { startWeekdays: [], nights: null, eventDays: null, checkInTime: null, checkOutTime: null, eventStartTime: null, eventEndTime: null, minGuests: null, maxGuests: null, parkingSpots: null };
const NOTICE = 'De dezembro a fevereiro você pode chegar na quarta, quinta ou sexta e ficar até domingo.';

const CHALET: ShowcasePackage = {
  id: 'chalet', category: 'lodging', name: 'Chalé', description: '', priceCents: 210_000, priceNote: 'fim de semana', includes: '', capacity: 'até 4 pessoas', notes: '', amenities: '', photoUrl: null,
  details: {
    booking: { ...NO_RULES, startWeekdays: [5], nights: 2 },
    pricing: { mode: 'fixed', weekdayPrices: [], profiles: [] },
    content: { amenities: [], inclusions: [], notes: [], gallery: [] },
  },
  holdsCheckoutDay: false,
};

const CALENDAR: StayCalendar = {
  seasons: [{ id: 's', name: 'Temporada de verão', startsOn: '2026-12-01', endsOn: '2027-02-28', packageIds: [], startWeekdays: [3, 4, 5], endWeekday: 0, nights: null, minNights: 2, pricing: null, notice: NOTICE, isActive: true }],
  daysOff: [],
  blockedDates: [{ id: 'b', label: 'Reforma', startsOn: '2026-12-17', endsOn: '2026-12-17', mode: 'closed', packageIds: [], rule: null }],
};

const day = (iso: string): Date => parseIso(iso) ?? new Date();

function offerOf(pack: ShowcasePackage) {
  const offers = buildOffers({ data: { packages: [pack], menu: { sections: [] } }, restaurant: { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false }, sitePhotos: [] });
  const offer = offers.all.find((candidate) => candidate.id === pack.id);
  if (offer === undefined) throw new Error('offer missing');
  return offer;
}

describe('site calendar with the company calendar', () => {
  test('in the season Wednesday opens and the stay closes on Sunday; outside it only Friday', () => {
    const rule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set(), calendar: CALENDAR });
    expect(rule?.isAllowed(day('2026-12-02'))).toBe(true);
    expect(toIso(rule?.endFor(day('2026-12-02')) ?? new Date())).toBe('2026-12-06');
    expect(rule?.isAllowed(day('2026-12-05'))).toBe(false);
    expect(rule?.isAllowed(day('2026-11-25'))).toBe(false);
    expect(rule?.isAllowed(day('2026-11-27'))).toBe(true);
    expect(rule?.isAlwaysFixed).toBe(true);
  });

  test('a closed day is struck through with its reason, and no stay crosses it', () => {
    const rule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set(), calendar: CALENDAR });
    expect(rule?.isClosed(day('2026-12-17'))).toBe(true);
    expect(rule?.describeDay(day('2026-12-17'))).toBe('Reforma: fechado em 17/12');
    expect(rule?.isAllowed(day('2026-12-16'))).toBe(false);
    expect(rule?.describeDay(day('2026-12-02'))).toBe('Temporada de verão');
  });

  test('a day the season refuses says why instead of only naming the season', () => {
    const rule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set(), calendar: CALENDAR });
    const tip = rule?.describeDay(day('2027-01-09')) ?? '';
    expect(tip).toContain('Temporada de verão');
    expect(tip).toContain('qua');
    expect(rule?.describeDay(day('2027-01-06'))).toBe('Temporada de verão');
  });

  test('the season notice appears only for months it touches', () => {
    const rule = buildStartRule({ offer: offerOf(CHALET), blocked: new Set(), calendar: CALENDAR });
    expect(rule?.noticesFor(day('2027-01-01'), day('2027-01-31'))).toEqual([NOTICE]);
    expect(rule?.noticesFor(day('2027-03-01'), day('2027-03-31'))).toEqual([]);
  });

  test('the availability card prices the longer season stay pro rata and quotes a refused day with the reason', () => {
    const offer = offerOf(CHALET);
    expect(priceStay({ offer, checkIn: day('2026-12-02'), checkOut: day('2026-12-06'), calendar: CALENDAR })).toMatchObject({ caption: 'Estadia de 4 diárias', action: 'book' });
    expect(priceStay({ offer, checkIn: day('2026-12-05'), checkOut: day('2026-12-06'), calendar: CALENDAR }).note).toContain('quarta a sexta');
  });
});
