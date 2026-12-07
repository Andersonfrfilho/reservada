// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar } from '@adatechnology/holidays';
import { describe, expect, test } from 'bun:test';

import { buildAgendaOverview } from '@/modules/reservations/agendaOverview';
import { buildDayMarkers } from '@/modules/reservations/reservationTimeline.markers';
import { lodgingRowIds, occupancyOfDays } from '@/modules/reservations/reservationTimeline.service';
import type { ReservationTimelineView, TimelineReservationView } from '@/modules/reservations/reservationTimeline.types';

const NATIONAL = createHolidayCalendar({});

function kindsOn(markers: ReturnType<typeof buildDayMarkers>, date: string): string[] {
  return markers.filter((marker) => marker.date === date).map((marker) => marker.kind);
}

describe('buildDayMarkers', () => {
  test('a Thursday holiday makes a long weekend with the Friday bridge', () => {
    // 2026-06-04 Corpus Christi (optional); 2026-04-21 Tiradentes is a Tuesday.
    const markers = buildDayMarkers({ from: '2026-04-17', to: '2026-04-23', calendar: NATIONAL });
    expect(kindsOn(markers, '2026-04-21')).toEqual(['holiday']);
    expect(markers.filter((marker) => marker.kind === 'long-weekend').map((marker) => marker.date)).toEqual(['2026-04-18', '2026-04-19', '2026-04-20']);
    expect(markers.find((marker) => marker.date === '2026-04-20')?.label).toBe('Feriadão: Tiradentes');
  });

  test('a company holiday is local; an optional point the company does not count is only a note', () => {
    const calendar = createHolidayCalendar({ extraHolidays: [{ date: '2026-09-15', name: 'Padroeira', kind: 'municipal' }] });
    const markers = buildDayMarkers({ from: '2026-06-01', to: '2026-09-20', calendar });
    expect(markers).toContainEqual({ date: '2026-09-15', kind: 'local-holiday', label: 'Padroeira' });
    expect(markers).toContainEqual({ date: '2026-06-04', kind: 'optional-holiday', label: 'Ponto facultativo: Corpus Christi' });
    expect(kindsOn(markers, '2026-06-05')).toEqual([]);
  });

  test('a long weekend reaches into the window from a holiday just outside it', () => {
    const markers = buildDayMarkers({ from: '2026-04-18', to: '2026-04-21', calendar: NATIONAL });
    expect(markers.map((marker) => marker.date)).toEqual(['2026-04-18', '2026-04-19', '2026-04-20']);
  });

  test('occupancy marks high demand from 70% and full at 100%, holidays still come first', () => {
    const occupancyByDay = new Map([
      ['2026-12-24', { taken: 3, open: 4 }], ['2026-12-25', { taken: 4, open: 4 }], ['2026-12-23', { taken: 2, open: 4 }],
    ]);
    const markers = buildDayMarkers({ from: '2026-12-23', to: '2026-12-26', calendar: NATIONAL, occupancyByDay });
    expect(kindsOn(markers, '2026-12-23')).toEqual([]);
    expect(markers.find((marker) => marker.date === '2026-12-24')?.label).toBe('Procura alta: 3 de 4 unidades ocupadas');
    expect(kindsOn(markers, '2026-12-25')).toEqual(['holiday', 'full']);
  });

  test('a season covers its days, ends inclusive', () => {
    const markers = buildDayMarkers({ from: '2027-01-01', to: '2027-01-05', calendar: NATIONAL, seasons: [{ name: 'Férias', startsOn: '2027-01-02', endsOn: '2027-01-03' }] });
    expect(markers.filter((marker) => marker.kind === 'season').map((marker) => marker.date)).toEqual(['2027-01-02', '2027-01-03']);
  });
});

describe('occupancyOfDays', () => {
  test('a blocked row is not open and its reservation does not count', () => {
    const days = occupancyOfDays({
      from: '2026-05-01', to: '2026-05-03', resourceIds: ['a', 'b', 'c'],
      reservations: [{ resourceId: 'a', start: '2026-05-01', end: '2026-05-03' }, { resourceId: 'b', start: '2026-05-02', end: '2026-05-03' }],
      blocks: [{ resourceId: 'b', start: '2026-05-02', end: '2026-05-03' }],
    });
    expect(days).toEqual([{ date: '2026-05-01', taken: 1, open: 3 }, { date: '2026-05-02', taken: 1, open: 2 }]);
  });
});

function claim(overrides: Partial<TimelineReservationView>): TimelineReservationView {
  return {
    reservationId: 'r1', resourceId: 'a', code: 'R1', guestName: 'Rita', status: 'confirmed', channel: 'site', externalSource: null,
    start: '2026-05-10', end: '2026-05-12', holdExpiresAt: null, ...overrides,
  };
}

describe('buildAgendaOverview', () => {
  test('arrivals, departures, holds (soonest first) and portal bookings, one entry per reservation', () => {
    const timeline: ReservationTimelineView = {
      resources: [{ id: 'a', label: 'Chalé' }, { id: 'b', label: 'Casa' }],
      reservations: [
        claim({ reservationId: 'r1', code: 'R1', resourceId: 'a', start: '2026-05-08', end: '2026-05-10' }),
        claim({ reservationId: 'r1', code: 'R1', resourceId: 'b', start: '2026-05-08', end: '2026-05-10' }),
        claim({ reservationId: 'r2', code: 'R2', status: 'awaiting_payment', start: '2026-05-12', end: '2026-05-14', holdExpiresAt: '2026-05-11T10:00:00.000Z' }),
        claim({ reservationId: 'r3', code: 'R3', status: 'awaiting_payment', start: '2026-07-01', end: '2026-07-03', holdExpiresAt: '2026-05-10T10:00:00.000Z' }),
        claim({ reservationId: 'r4', code: 'R4', channel: 'ota', externalSource: 'beds24', resourceId: 'b', start: '2026-05-20', end: '2026-05-22' }),
      ],
      blocks: [], markers: [], occupancy: [],
    };
    const overview = buildAgendaOverview({ today: '2026-05-10', timeline });
    expect(overview.arrivals.map((entry) => entry.code)).toEqual(['R2']);
    expect(overview.departures.map((entry) => [entry.code, entry.units])).toEqual([['R1', ['Chalé', 'Casa']], ['R2', ['Chalé']]]);
    expect(overview.holds.map((entry) => entry.code)).toEqual(['R3', 'R2']);
    expect(overview.portal.map((entry) => entry.code)).toEqual(['R4']);
    expect(overview.counts).toEqual({ arrivals: 1, departures: 2, holds: 2, portal: 1 });
  });
});

describe('lodgingRowIds', () => {
  test('only rows used by lodging packages count; without lodging every row counts', () => {
    const links = [{ packageId: 'p-room', resourceId: 'room' }, { packageId: 'p-hall', resourceId: 'hall' }];
    const packages = [{ id: 'p-room', category: 'lodging' }, { id: 'p-hall', category: 'event' }, { id: 'p-loft', category: 'lodging' }];
    expect(lodgingRowIds({ resourceIds: ['room', 'hall', 'p-loft'], links, packages })).toEqual(['room', 'p-loft']);
    expect(lodgingRowIds({ resourceIds: ['hall'], links, packages: [{ id: 'p-hall', category: 'event' }] })).toEqual(['hall']);
  });
});
