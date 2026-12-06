// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildGoogleCalendarLink, buildOutlookCalendarLink } from '@/modules/mail/reservationCalendarLinks';

const stay = { code: 'RES-1', title: 'Pousada Exemplo · Chalé', description: '2 pessoas. Reserva RES-1.', location: 'Pousada Exemplo, Cidade', checkIn: '2026-12-11', checkOut: '2026-12-13', reservedTime: null };

describe('calendar links of a reservation', () => {
  test('a stay is all-day and ends the day after the check-out day', () => {
    const google = new URL(buildGoogleCalendarLink(stay));
    expect(google.searchParams.get('dates')).toBe('20261211/20261214');
    expect(google.searchParams.get('text')).toBe('Pousada Exemplo · Chalé');
    const outlook = new URL(buildOutlookCalendarLink(stay));
    expect(outlook.searchParams.get('allday')).toBe('true');
    expect(outlook.searchParams.get('startdt')).toBe('2026-12-11');
    expect(outlook.searchParams.get('enddt')).toBe('2026-12-14');
  });

  test('a table with a time lasts two hours and a month end rolls over', () => {
    const table = { ...stay, checkIn: '2026-12-31', checkOut: null, reservedTime: '23:00' };
    expect(new URL(buildGoogleCalendarLink(table)).searchParams.get('dates')).toBe('20261231T230000/20270101T010000');
    expect(new URL(buildOutlookCalendarLink(table)).searchParams.get('allday')).toBe('false');
  });
});
