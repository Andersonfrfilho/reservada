// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildOrderEvents, buildReservationEvents, buildVisitEvents, googleEventId, type ReservationEventInput } from '@/modules/googleCalendar/googleCalendarEvents';

const LINK = (code: string): string => `https://painel.exemplo.test/painel/reservas?q=${code}`;
const BASE: ReservationEventInput = {
  code: 'RES-AB12', kind: 'lodging', requestType: 'reservation', status: 'confirmed', guestName: 'Maria Souza Lima', packageName: 'Chalé Exemplo', guests: 4,
  checkIn: '2032-03-12', checkOut: '2032-03-14', reservedTime: null, occasionKind: null, occasionNote: null, bookerBirthDate: null, companions: [],
};
const options = { timeZone: 'America/Sao_Paulo', link: LINK };

describe('reservation events', () => {
  test('a confirmed stay gives an all-day arrival and departure with first name only', () => {
    const events = buildReservationEvents(BASE, options);
    expect(events.map((event) => event.key)).toEqual(['arrival', 'departure']);
    expect(events[0]).toMatchObject({ kind: 'arrivals', summary: 'Chegada · Maria · Chalé Exemplo · 4 pessoas', start: { date: '2032-03-12' }, end: { date: '2032-03-13' } });
    expect(events[1]).toMatchObject({ kind: 'departures', start: { date: '2032-03-14' }, end: { date: '2032-03-15' } });
    expect(events[0]?.description).toContain('RES-AB12');
    expect(events[0]?.description).toContain(LINK('RES-AB12'));
    expect(JSON.stringify(events)).not.toContain('Souza');
  });

  test('anything but a confirmed reservation gives nothing', () => {
    for (const patch of [{ status: 'pending' }, { status: 'cancelled' }, { requestType: 'quote' }] as const) expect(buildReservationEvents({ ...BASE, ...patch }, options)).toEqual([]);
  });

  test('a table booking is a timed event of one hour in the company time zone', () => {
    const [event] = buildReservationEvents({ ...BASE, kind: 'restaurant', packageName: null, guests: 6, checkIn: '2032-03-12', checkOut: null, reservedTime: '19:30' }, options);
    expect(event).toMatchObject({ key: 'table', kind: 'tables', summary: 'Mesa · Maria · 6 pessoas', start: { dateTime: '2032-03-12T19:30:00', timeZone: 'America/Sao_Paulo' }, end: { dateTime: '2032-03-12T20:30:00', timeZone: 'America/Sao_Paulo' } });
  });

  test('birthdays inside the stay, with no age, gender or birth year', () => {
    const events = buildReservationEvents({ ...BASE, bookerBirthDate: '1990-03-13', companions: [{ id: 'c1', name: 'João Pedro Alves', birthDate: '2015-03-20' }, { id: 'c2', name: 'Lia', birthDate: '2001-07-01' }] }, options);
    const birthdays = events.filter((event) => event.kind === 'birthdays');
    expect(birthdays.map((event) => event.key)).toEqual(['birthday:booker']);
    expect(birthdays[0]).toMatchObject({ summary: 'Aniversário durante a estadia · Maria', start: { date: '2032-03-13' } });
    expect(JSON.stringify(birthdays)).not.toContain('1990');
  });

  test('29 February is celebrated on 28 February in a common year', () => {
    const events = buildReservationEvents({ ...BASE, checkIn: '2033-02-27', checkOut: '2033-03-01', bookerBirthDate: '1992-02-29' }, options);
    expect(events.find((event) => event.key === 'birthday:booker')?.start).toEqual({ date: '2033-02-28' });
  });

  test('a special occasion is a surprise on the arrival day', () => {
    const events = buildReservationEvents({ ...BASE, occasionKind: 'honeymoon', occasionNote: null }, options);
    expect(events.find((event) => event.key === 'surprise')).toMatchObject({ kind: 'birthdays', summary: 'Surpresa · Lua de mel · Maria', start: { date: '2032-03-12' } });
  });
});

describe('orders and visits', () => {
  test('an order is a timed event unless cancelled', () => {
    const order = { code: 'PED-1', status: 'confirmed', customerName: 'Carla Dias', scheduledFor: '2032-03-13', scheduledTime: '12:00', people: 3 };
    expect(buildOrderEvents(order, options)[0]).toMatchObject({ key: 'order', kind: 'orders', summary: 'Pedido de pratos · Carla · 3 pessoas', start: { dateTime: '2032-03-13T12:00:00' } });
    expect(buildOrderEvents({ ...order, status: 'cancelled' }, options)).toEqual([]);
  });

  test('a visit needs a day; a pending one is marked to confirm; a declined one is gone', () => {
    const visit = { code: 'VIS-1', status: 'pending', guestName: 'Rui Costa', visitDate: '2032-04-02', visitTime: '15:00' };
    expect(buildVisitEvents(visit, options)[0]?.summary).toBe('Visita ao espaço (a confirmar) · Rui');
    expect(buildVisitEvents({ ...visit, status: 'confirmed' }, options)[0]?.summary).toBe('Visita ao espaço · Rui');
    expect(buildVisitEvents({ ...visit, status: 'declined' }, options)).toEqual([]);
    expect(buildVisitEvents({ ...visit, visitDate: null }, options)).toEqual([]);
  });
});

describe('google event id', () => {
  test('is deterministic, in the alphabet Google accepts, and differs per connection and key', () => {
    const first = googleEventId({ connectionId: 'a', key: 'arrival', entityId: 'e' });
    expect(first).toBe(googleEventId({ connectionId: 'a', key: 'arrival', entityId: 'e' }));
    expect(first).toMatch(/^[a-v0-9]{5,100}$/);
    expect(first).not.toBe(googleEventId({ connectionId: 'b', key: 'arrival', entityId: 'e' }));
    expect(first).not.toBe(googleEventId({ connectionId: 'a', key: 'departure', entityId: 'e' }));
  });
});
