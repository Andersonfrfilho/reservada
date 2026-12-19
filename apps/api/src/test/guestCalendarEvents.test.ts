// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { googleEventId } from '@/modules/googleCalendar/googleCalendarEvents';
import { buildGuestReservationEvent, guestContentHashOf, type GuestEventOptions, type GuestReservationInput } from '@/modules/guestGoogleCalendar/guestCalendarEvents';

const OPTIONS: GuestEventOptions = { companyName: 'Pousada Exemplo', timeZone: 'America/Sao_Paulo', reservationLink: 'https://site.example.test/conta?reserva=RES-1', address: 'Rua das Flores, 10, Centro, Cidade/UF', mapsUrl: 'https://maps.example.test/place' };
const STAY: GuestReservationInput = {
  code: 'RES-1', kind: 'lodging', requestType: 'reservation', status: 'confirmed', packageName: 'Suíte 101', guests: 2,
  checkIn: '2027-03-12', checkOut: '2027-03-14', reservedTime: null, startTime: '14:00', endTime: '11:00',
};

describe('evento da reserva na agenda do hóspede', () => {
  test('hospedagem confirmada: título definitivo, horários do pacote, código, link e como chegar', () => {
    const event = buildGuestReservationEvent(STAY, OPTIONS);
    expect(event?.summary).toBe('Hospedagem · Suíte 101');
    expect(event?.start).toEqual({ dateTime: '2027-03-12T14:00:00', timeZone: 'America/Sao_Paulo' });
    expect(event?.end).toEqual({ dateTime: '2027-03-14T11:00:00', timeZone: 'America/Sao_Paulo' });
    for (const text of ['Pessoas: 2 pessoas', 'Código: RES-1', 'Sua reserva: https://site.example.test/conta?reserva=RES-1', 'Como chegar: Rua das Flores', 'Mapa: https://maps.example.test/place']) expect(event?.description).toContain(text);
  });

  test('pending e awaiting_payment levam "(aguardando pagamento)"; confirmar tira a marca', () => {
    expect(buildGuestReservationEvent({ ...STAY, status: 'awaiting_payment' }, OPTIONS)?.summary).toBe('Hospedagem · Suíte 101 (aguardando pagamento)');
    expect(buildGuestReservationEvent({ ...STAY, status: 'pending' }, OPTIONS)?.summary).toContain('(aguardando pagamento)');
  });

  test('cancelada, recusada, expirada e orçamento não têm evento', () => {
    for (const status of ['cancelled', 'refused', 'expired']) expect(buildGuestReservationEvent({ ...STAY, status }, OPTIONS)).toBeUndefined();
    expect(buildGuestReservationEvent({ ...STAY, requestType: 'quote' }, OPTIONS)).toBeUndefined();
  });

  test('sem horários do pacote vira dia inteiro, incluindo o dia da saída', () => {
    const event = buildGuestReservationEvent({ ...STAY, startTime: null, endTime: null }, OPTIONS);
    expect(event?.start).toEqual({ date: '2027-03-12' });
    expect(event?.end).toEqual({ date: '2027-03-15' });
  });

  test('mesa tem hora marcada de 1 h; evento usa início e fim do pacote', () => {
    const table = buildGuestReservationEvent({ ...STAY, kind: 'restaurant', packageName: null, checkOut: null, reservedTime: '19:30', startTime: null, endTime: null }, OPTIONS);
    expect(table?.summary).toBe('Mesa · Pousada Exemplo');
    expect(table?.start).toEqual({ dateTime: '2027-03-12T19:30:00', timeZone: 'America/Sao_Paulo' });
    expect(table?.end).toEqual({ dateTime: '2027-03-12T20:30:00', timeZone: 'America/Sao_Paulo' });
    const party = buildGuestReservationEvent({ ...STAY, kind: 'event', packageName: 'Casamento', checkOut: '2027-03-12', startTime: '16:00', endTime: '23:00' }, OPTIONS);
    expect(party?.summary).toBe('Evento · Casamento');
    expect(party?.end).toEqual({ dateTime: '2027-03-12T23:00:00', timeZone: 'America/Sao_Paulo' });
  });

  test('o hash muda com a data e não muda sem mudança; o id do Google é derivado e válido', () => {
    const base = buildGuestReservationEvent(STAY, OPTIONS);
    const moved = buildGuestReservationEvent({ ...STAY, checkIn: '2027-03-13' }, OPTIONS);
    if (!base || !moved) throw new Error('events expected');
    expect(guestContentHashOf(base)).toBe(guestContentHashOf({ ...base }));
    expect(guestContentHashOf(base)).not.toBe(guestContentHashOf(moved));
    const id = googleEventId({ connectionId: 'c1', key: 'reservation', entityId: 'r1' });
    expect(id).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(id).toBe(googleEventId({ connectionId: 'c1', key: 'reservation', entityId: 'r1' }));
  });
});
