// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildStayIcs, calendarSequenceOf, CANCELLED_STATUSES, type StayCalendarParams } from './stayCalendar';

const UPDATED_AT = new Date('2026-12-06T10:00:00.900Z');
const STAY: StayCalendarParams = { code: 'RES-AB12', packageName: 'Chalé', checkIn: '2026-12-04', checkOut: '2026-12-06', guests: 2, updatedAt: UPDATED_AT, siteName: 'Pousada Demo', locationLabel: 'Campos, SP' };

describe('buildStayIcs', () => {
  test('uses the API UID and a SEQUENCE of whole seconds of updatedAt', () => {
    const ics = buildStayIcs(STAY);
    expect(ics).toContain('UID:RES-AB12@reservada\r\n');
    expect(ics).toContain(`SEQUENCE:${String(Math.floor(UPDATED_AT.getTime() / 1000))}\r\n`);
    expect(calendarSequenceOf(UPDATED_AT)).toBe(1_796_551_200);
    expect(ics).toContain('DTSTAMP:20261206T100000Z');
    expect(ics).toContain('METHOD:PUBLISH');
    expect(ics).toContain('STATUS:CONFIRMED');
  });

  test('a cancelled reservation keeps the UID and says CANCEL / CANCELLED', () => {
    const ics = buildStayIcs({ ...STAY, isCancelled: true });
    expect(ics).toContain('UID:RES-AB12@reservada\r\n');
    expect(ics).toContain('METHOD:CANCEL');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).not.toContain('METHOD:PUBLISH');
  });

  test('cancelled, refused and expired are the cancelled statuses; confirmed is not', () => {
    expect([...CANCELLED_STATUSES].sort()).toEqual(['cancelled', 'expired', 'refused']);
    expect(CANCELLED_STATUSES.has('confirmed')).toBe(false);
  });
});
