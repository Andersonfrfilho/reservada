// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildGoogleCalendarUrl, buildOutlookCalendarUrl, type StayCalendarLinkParams } from './stayCalendarLinks';

const STAY: StayCalendarLinkParams = {
  code: 'R-1234', packageName: 'Chalé & Lago', checkIn: '2026-12-04', checkOut: '2026-12-06', guests: 2,
  updatedAt: new Date('2026-11-26T12:00:00Z'), siteName: 'Pousada Demo', locationLabel: 'Campos, SP', reservedTime: null,
};
const TABLE: StayCalendarLinkParams = { ...STAY, packageName: null, checkIn: '2026-12-31', checkOut: null, guests: 1, reservedTime: '23:00' };

describe('buildGoogleCalendarUrl', () => {
  test('stay is all-day with exclusive end the day after check-out', () => {
    const url = new URL(buildGoogleCalendarUrl(STAY));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('dates')).toBe('20261204/20261207');
    expect(url.searchParams.get('text')).toBe('Pousada Demo · Chalé & Lago');
    expect(url.searchParams.get('details')).toBe('2 pessoas. Reserva R-1234.');
    expect(url.searchParams.get('location')).toBe('Pousada Demo, Campos, SP');
  });

  test('encodes reserved characters so the query is not split', () => {
    const raw = buildGoogleCalendarUrl(STAY);
    expect(raw).toContain('Chal%C3%A9+%26+Lago');
    expect(raw).not.toContain('& Lago');
  });

  test('table with a time is a 2 hour timed event, crossing midnight', () => {
    const url = new URL(buildGoogleCalendarUrl(TABLE));
    expect(url.searchParams.get('dates')).toBe('20261231T230000/20270101T010000');
    expect(url.searchParams.get('text')).toBe('Pousada Demo · Estadia');
    expect(url.searchParams.get('details')).toBe('1 pessoa. Reserva R-1234.');
  });

  test('single-day stay without check-out covers that day only', () => {
    const url = new URL(buildGoogleCalendarUrl({ ...STAY, checkOut: null }));
    expect(url.searchParams.get('dates')).toBe('20261204/20261205');
  });

  test('empty location label falls back to the site name', () => {
    expect(new URL(buildGoogleCalendarUrl({ ...STAY, locationLabel: '' })).searchParams.get('location')).toBe('Pousada Demo');
  });
});

describe('buildOutlookCalendarUrl', () => {
  test('stay is all-day with ISO dates', () => {
    const url = new URL(buildOutlookCalendarUrl(STAY));
    expect(url.origin + url.pathname).toBe('https://outlook.live.com/calendar/0/deeplink/compose');
    expect(url.searchParams.get('path')).toBe('/calendar/action/compose');
    expect(url.searchParams.get('rru')).toBe('addevent');
    expect(url.searchParams.get('startdt')).toBe('2026-12-04');
    expect(url.searchParams.get('enddt')).toBe('2026-12-07');
    expect(url.searchParams.get('allday')).toBe('true');
    expect(url.searchParams.get('subject')).toBe('Pousada Demo · Chalé & Lago');
    expect(url.searchParams.get('body')).toBe('2 pessoas. Reserva R-1234.');
  });

  test('table with a time is a timed 2 hour event', () => {
    const url = new URL(buildOutlookCalendarUrl(TABLE));
    expect(url.searchParams.get('startdt')).toBe('2026-12-31T23:00:00');
    expect(url.searchParams.get('enddt')).toBe('2027-01-01T01:00:00');
    expect(url.searchParams.get('allday')).toBe('false');
  });
});
