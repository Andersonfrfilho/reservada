// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { AgendaOverviewEntry } from '@/api/reservationTimelineApi';

import {
  countDaysOfKinds, describeHoldDeadline, describePortal, describeRelativeDay, describeShortDate, describeStay, periodOccupancy, seasonRanges, specialDates,
} from './agendaInsights';
import { movementsOf } from './agendaMovements';

const NOW = Date.parse('2026-12-04T12:00:00Z');

function entry(overrides: Partial<AgendaOverviewEntry>): AgendaOverviewEntry {
  return {
    reservationId: 'r1', code: 'R1', guestName: 'Rita', units: ['Chalé'], checkIn: '2026-12-05', checkOut: '2026-12-07', status: 'confirmed',
    channel: 'site', externalSource: null, holdExpiresAt: null, ...overrides,
  };
}

describe('agenda insights', () => {
  test('occupancy of the period counts unit-nights; nothing open has no rate', () => {
    expect(periodOccupancy([{ date: 'a', taken: 2, open: 4 }, { date: 'b', taken: 1, open: 2 }])).toEqual({ takenNights: 3, openNights: 6, rate: 0.5 });
    expect(periodOccupancy([]).rate).toBeUndefined();
  });

  test('special dates group the markers of a day, in date order; counts are per day', () => {
    const markers = [
      { date: '2026-12-31', kind: 'high-demand', label: 'Réveillon' },
      { date: '2026-12-25', kind: 'holiday', label: 'Natal' },
      { date: '2026-12-25', kind: 'full', label: 'Tudo ocupado' },
    ] as const;
    expect(specialDates(markers).map((day) => [day.date, day.markers.length])).toEqual([['2026-12-25', 2], ['2026-12-31', 1]]);
    expect(countDaysOfKinds({ markers, kinds: ['full', 'high-demand'] })).toBe(2);
  });

  test('dates and stays read the way the team speaks', () => {
    expect(describeShortDate('2026-12-25')).toBe('sex 25/12');
    expect(describeStay(entry({}))).toBe('05/12 a 07/12 · 2 noites');
    expect(describeStay(entry({ checkOut: '2026-12-06' }))).toBe('05/12 a 06/12 · 1 noite');
    expect(describeRelativeDay({ date: '2026-12-04', today: '2026-12-04' })).toBe('Hoje');
    expect(describeRelativeDay({ date: '2026-12-05', today: '2026-12-04' })).toBe('Amanhã');
    expect(describeRelativeDay({ date: '2026-12-08', today: '2026-12-04' })).toBe('ter 08/12');
  });

  test('hold deadline gets urgent in the last hours and says when it is over', () => {
    expect(describeHoldDeadline({ holdExpiresAt: '2026-12-04T12:30:00Z', now: NOW })).toEqual({ text: 'expira em 30 min', isUrgent: true });
    expect(describeHoldDeadline({ holdExpiresAt: '2026-12-04T15:20:00Z', now: NOW })).toEqual({ text: 'expira em 3 h 20 min', isUrgent: true });
    expect(describeHoldDeadline({ holdExpiresAt: '2026-12-05T12:00:00Z', now: NOW })).toEqual({ text: 'expira em 24 h', isUrgent: false });
    expect(describeHoldDeadline({ holdExpiresAt: '2026-12-09T12:00:00Z', now: NOW }).text).toBe('expira em 5 dias');
    expect(describeHoldDeadline({ holdExpiresAt: '2026-12-04T11:00:00Z', now: NOW })).toEqual({ text: 'prazo vencido', isUrgent: true });
  });

  test('portal names are friendly; unknown ones pass through', () => {
    expect(describePortal('booking')).toBe('Booking.com');
    expect(describePortal('Hostelworld')).toBe('Hostelworld');
    expect(describePortal(null)).toBe('Portal');
  });

  test('movements list departures before arrivals on the same day', () => {
    const moves = movementsOf({
      arrivals: [entry({ code: 'IN', checkIn: '2026-12-05' })],
      departures: [entry({ code: 'OUT', reservationId: 'r2', checkIn: '2026-12-01', checkOut: '2026-12-05' }), entry({ code: 'OUT0', reservationId: 'r3', checkOut: '2026-12-04' })],
    });
    expect(moves.map((move) => `${move.kind}:${move.entry.code}`)).toEqual(['departure:OUT0', 'departure:OUT', 'arrival:IN']);
  });
});

describe('season ranges', () => {
  test('consecutive days of a season become one range and leave the day list', () => {
    const markers = [
      { date: '2026-12-01', kind: 'season', label: 'Temporada: Verão' },
      { date: '2026-12-02', kind: 'season', label: 'Temporada: Verão' },
      { date: '2026-12-05', kind: 'season', label: 'Temporada: Verão' },
      { date: '2026-12-02', kind: 'holiday', label: 'Feriado' },
    ] as const;
    expect(seasonRanges(markers)).toEqual([
      { label: 'Temporada: Verão', start: '2026-12-01', end: '2026-12-02' }, { label: 'Temporada: Verão', start: '2026-12-05', end: '2026-12-05' },
    ]);
    expect(specialDates(markers).map((day) => day.date)).toEqual(['2026-12-02']);
  });
});
