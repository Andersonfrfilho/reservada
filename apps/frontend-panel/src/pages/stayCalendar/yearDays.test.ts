// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayCalendar } from '@/api/stayRulesApi';

import { describeYearDay } from './yearDays';

const CALENDAR: StayCalendar = {
  seasons: [{ id: 's', name: 'Temporada de verão', startsOn: '2026-12-01', endsOn: '2027-02-28', packageIds: [], startWeekdays: [3, 4, 5], endWeekday: 0, nights: null, minNights: 2, pricing: null, notice: '', campaignLine: '', isActive: true }],
  daysOff: [{ id: 'd', label: 'Folga', weekdays: [1], blocks: 'both' }],
  blockedDates: [{ id: 'b', label: 'Reforma', startsOn: '2026-12-15', endsOn: '2026-12-15', mode: 'closed', packageIds: [], rule: null }],
};
const HOLIDAYS = new Map([['2026-12-25', 'Natal']]);
const RESERVATIONS = [{ id: 'r', code: 'ABC', kind: 'lodging', packageId: 'p', packageName: 'Chalé', checkIn: '2026-12-04', checkOut: '2026-12-06' }];

describe('year grid day', () => {
  test('a season day with a confirmed stay, a holiday and a day off', () => {
    const friday = describeYearDay({ isoDate: '2026-12-04', calendar: CALENDAR, reservations: RESERVATIONS, holidays: HOLIDAYS });
    expect(friday).toMatchObject({ seasonTone: 0, reservationCount: 1, isClosed: false });
    expect(describeYearDay({ isoDate: '2026-12-06', calendar: CALENDAR, reservations: RESERVATIONS, holidays: HOLIDAYS }).reservationCount).toBe(0);
    expect(describeYearDay({ isoDate: '2026-12-25', calendar: CALENDAR, reservations: [], holidays: HOLIDAYS }).tip).toContain('Feriado: Natal');
    expect(describeYearDay({ isoDate: '2026-12-07', calendar: CALENDAR, reservations: [], holidays: HOLIDAYS }).tip).toContain('Sem entradas e saídas às segundas (Folga)');
  });

  test('a closed date and a day outside every season', () => {
    expect(describeYearDay({ isoDate: '2026-12-15', calendar: CALENDAR, reservations: [], holidays: HOLIDAYS })).toMatchObject({ isClosed: true, tip: expect.stringContaining('Fechado: Reforma') });
    expect(describeYearDay({ isoDate: '2026-11-20', calendar: CALENDAR, reservations: [], holidays: HOLIDAYS }).seasonTone).toBeUndefined();
  });
});
