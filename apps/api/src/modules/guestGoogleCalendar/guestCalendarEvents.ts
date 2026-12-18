// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { GOOGLE_EVENT_DURATION_MINUTES } from '@/modules/googleCalendar/googleCalendar.constant';
import type { EventWhen } from '@/modules/googleCalendar/googleCalendarEvents';
import { addDaysToIso } from '@/shared/time/dates';

import { GUEST_AWAITING_PAYMENT_SUFFIX, GUEST_EVENT_LIVE_STATUSES, GUEST_EVENT_STATUS } from './guestGoogleCalendar.constant';

// Only what the guest already knows about their own stay. Never CPF, e-mail, phone, money, notes, birth dates, companions or gender: those fields are not even in the input type.
export type GuestReservationInput = {
  readonly code: string; readonly kind: string; readonly requestType: string; readonly status: string; readonly packageName: string | null; readonly guests: number;
  readonly checkIn: string; readonly checkOut: string | null; readonly reservedTime: string | null;
  // The package's own entry/exit (stay) or start/end (event) times, "HH:MM".
  readonly startTime: string | null; readonly endTime: string | null;
};
export type GuestEventOptions = { readonly companyName: string; readonly timeZone: string; readonly reservationLink: string; readonly address: string | undefined; readonly mapsUrl: string | undefined };
export type GuestEventDraft = { readonly summary: string; readonly description: string; readonly start: EventWhen; readonly end: EventWhen };

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

function peopleText(count: number): string {
  return `${count} ${count === 1 ? 'pessoa' : 'pessoas'}`;
}

function brDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

function titleOf(input: GuestReservationInput, options: GuestEventOptions): string {
  const what = input.kind === 'restaurant' ? `Mesa · ${options.companyName}` : `${input.kind === 'event' ? 'Evento' : 'Hospedagem'} · ${input.packageName ?? options.companyName}`;
  return input.status === GUEST_EVENT_STATUS.CONFIRMED ? what : `${what}${GUEST_AWAITING_PAYMENT_SUFFIX}`;
}

function whenOf(input: GuestReservationInput, options: GuestEventOptions): { readonly start: EventWhen; readonly end: EventWhen } {
  const { timeZone } = options;
  if (input.kind === 'restaurant' && input.reservedTime && CLOCK.test(input.reservedTime)) {
    const [hour = 0, minute = 0] = input.reservedTime.split(':').map(Number);
    const endMinutes = Math.min(hour * 60 + minute + GOOGLE_EVENT_DURATION_MINUTES, 23 * 60 + 59);
    const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
    return { start: { dateTime: `${input.checkIn}T${clock(hour * 60 + minute)}`, timeZone }, end: { dateTime: `${input.checkIn}T${clock(endMinutes)}`, timeZone } };
  }
  const lastDay = input.checkOut ?? input.checkIn;
  if (input.startTime && input.endTime && CLOCK.test(input.startTime) && CLOCK.test(input.endTime) && `${lastDay}T${input.endTime}` > `${input.checkIn}T${input.startTime}`) {
    return { start: { dateTime: `${input.checkIn}T${input.startTime}:00`, timeZone }, end: { dateTime: `${lastDay}T${input.endTime}:00`, timeZone } };
  }
  return { start: { date: input.checkIn }, end: { date: addDaysToIso({ isoDate: lastDay, days: 1 }) } };
}

function descriptionOf(input: GuestReservationInput, options: GuestEventOptions): string {
  const isTable = input.kind === 'restaurant';
  const lines = [
    input.packageName ? `Pacote: ${input.packageName}` : undefined,
    `Pessoas: ${peopleText(input.guests)}`,
    isTable ? `Mesa: ${brDate(input.checkIn)}${input.reservedTime ? ` às ${input.reservedTime}` : ''}` : `${input.kind === 'event' ? 'Início' : 'Entrada'}: ${brDate(input.checkIn)}${input.startTime ? ` a partir das ${input.startTime}` : ''}`,
    !isTable && input.checkOut ? `${input.kind === 'event' ? 'Fim' : 'Saída'}: ${brDate(input.checkOut)}${input.endTime ? ` até as ${input.endTime}` : ''}` : undefined,
    `Código: ${input.code}`,
    `Sua reserva: ${options.reservationLink}`,
    options.address ? `Como chegar: ${options.address}` : undefined,
    options.mapsUrl ? `Mapa: ${options.mapsUrl}` : undefined,
  ];
  return lines.filter(Boolean).join('\n');
}

// A reservation that is not a real booking (quote) or is closed wants no event, so an old one is removed.
export function buildGuestReservationEvent(input: GuestReservationInput, options: GuestEventOptions): GuestEventDraft | undefined {
  if (input.requestType !== 'reservation' || !GUEST_EVENT_LIVE_STATUSES.includes(input.status)) return undefined;
  return { summary: titleOf(input, options), description: descriptionOf(input, options), ...whenOf(input, options) };
}

// Same content = nothing to send.
export function guestContentHashOf(event: GuestEventDraft): string {
  return createHash('sha256').update(JSON.stringify([event.summary, event.description, event.start, event.end])).digest('hex').slice(0, 32);
}
