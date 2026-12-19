// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildReservationCalendar, calendarSequenceOf } from '@/modules/mail/reservationCalendar';

const stay = { code: 'RES-7', title: 'Pousada Exemplo · Chalé', checkIn: '2026-12-11', checkOut: '2026-12-13', reservedTime: null, location: '', timezone: 'America/Sao_Paulo', updatedAt: new Date('2026-12-01T10:00:00Z') };

describe('.ics of a reservation', () => {
  test('keeps the same UID and raises SEQUENCE when the reservation changes', () => {
    const first = buildReservationCalendar(stay);
    const later = buildReservationCalendar({ ...stay, checkIn: '2026-12-18', checkOut: '2026-12-20', updatedAt: new Date('2026-12-05T10:00:00Z') });
    expect(first).toContain('UID:RES-7@reservada');
    expect(later).toContain('UID:RES-7@reservada');
    const sequence = (text: string): number => Number(/SEQUENCE:(\d+)/.exec(text)?.[1]);
    expect(sequence(later)).toBeGreaterThan(sequence(first));
    expect(sequence(first)).toBe(calendarSequenceOf(stay.updatedAt));
    expect(first).toContain('METHOD:PUBLISH');
    expect(first).toContain('STATUS:CONFIRMED');
    expect(first).toContain('DTSTAMP:20261201T100000Z');
  });

  test('a cancellation is METHOD:CANCEL with STATUS:CANCELLED and the same UID', () => {
    const cancelled = buildReservationCalendar({ ...stay, isCancelled: true, updatedAt: new Date('2026-12-06T10:00:00Z') });
    expect(cancelled).toContain('METHOD:CANCEL');
    expect(cancelled).toContain('STATUS:CANCELLED');
    expect(cancelled).toContain('UID:RES-7@reservada');
    expect(Number(/SEQUENCE:(\d+)/.exec(cancelled)?.[1])).toBeGreaterThan(calendarSequenceOf(stay.updatedAt));
  });
});
