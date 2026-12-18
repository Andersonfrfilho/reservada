// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { addDaysToIso } from '@/shared/time/dates';

import { GOOGLE_CALENDAR_KIND, GOOGLE_EVENT_DURATION_MINUTES, type GoogleCalendarKind } from './googleCalendar.constant';

// What goes to the person's Google: first name, code, package and head count only. No phone, e-mail, CPF, gender, birth year, age, notes or money.
export type EventWhen = { readonly date: string } | { readonly dateTime: string; readonly timeZone: string };
export type CalendarEventDraft = { readonly key: string; readonly kind: GoogleCalendarKind; readonly summary: string; readonly description: string; readonly start: EventWhen; readonly end: EventWhen };
export type EventOptions = { readonly timeZone: string; readonly link: (code: string) => string };

export type ReservationEventInput = {
  readonly code: string; readonly kind: string; readonly requestType: string; readonly status: string; readonly guestName: string; readonly packageName: string | null; readonly guests: number;
  readonly checkIn: string; readonly checkOut: string | null; readonly reservedTime: string | null; readonly occasionKind: string | null; readonly occasionNote: string | null;
  readonly bookerBirthDate: string | null; readonly companions: readonly { readonly id: string; readonly name: string; readonly birthDate: string | null }[];
};
export type OrderEventInput = { readonly code: string; readonly status: string; readonly customerName: string; readonly scheduledFor: string; readonly scheduledTime: string; readonly people: number };
export type VisitEventInput = { readonly code: string; readonly status: string; readonly guestName: string; readonly visitDate: string | null; readonly visitTime: string | null };

const OCCASION_LABEL: Readonly<Record<string, string>> = { birthday: 'Aniversário', proposal: 'Pedido de casamento', honeymoon: 'Lua de mel', celebration: 'Comemoração', other: 'Ocasião especial' };

export function firstNameOf(fullName: string): string {
  return (fullName.trim().split(/\s+/)[0] ?? '').slice(0, 40);
}

function peopleText(count: number): string {
  return `${count} ${count === 1 ? 'pessoa' : 'pessoas'}`;
}

function allDay(params: { readonly date: string; readonly key: string; readonly kind: GoogleCalendarKind; readonly summary: string; readonly code: string; readonly options: EventOptions; readonly detail?: string | undefined }): CalendarEventDraft {
  return {
    key: params.key, kind: params.kind, summary: params.summary, start: { date: params.date }, end: { date: addDaysToIso({ isoDate: params.date, days: 1 }) },
    description: describe(params.code, params.options, params.detail),
  };
}

function timed(params: { readonly date: string; readonly time: string; readonly key: string; readonly kind: GoogleCalendarKind; readonly summary: string; readonly code: string; readonly options: EventOptions }): CalendarEventDraft {
  const [hour = 0, minute = 0] = params.time.split(':').map(Number);
  const endMinutes = Math.min(hour * 60 + minute + GOOGLE_EVENT_DURATION_MINUTES, 23 * 60 + 59);
  const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
  const { timeZone } = params.options;
  return {
    key: params.key, kind: params.kind, summary: params.summary, description: describe(params.code, params.options),
    start: { dateTime: `${params.date}T${clock(hour * 60 + minute)}`, timeZone }, end: { dateTime: `${params.date}T${clock(endMinutes)}`, timeZone },
  };
}

function describe(code: string, options: EventOptions, detail?: string): string {
  return [detail, `Código: ${code}`, `Abrir no painel: ${options.link(code)}`].filter(Boolean).join('\n');
}

// A birth date's anniversary falling inside [checkIn, checkOut]; 29 February becomes 28 February in a common year. Only the day leaves the server, never the year.
function birthdayInStay(params: { readonly birthDate: string | null; readonly checkIn: string; readonly checkOut: string | null }): string | undefined {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(params.birthDate ?? '');
  if (!match) return undefined;
  const [, month, day] = match;
  const last = params.checkOut ?? params.checkIn;
  for (let year = Number(params.checkIn.slice(0, 4)); year <= Number(last.slice(0, 4)); year += 1) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const date = `${year}-${month}-${month === '02' && day === '29' && !isLeap ? '28' : day}`;
    if (date >= params.checkIn && date <= last) return date;
  }
  return undefined;
}

export function buildReservationEvents(input: ReservationEventInput, options: EventOptions): CalendarEventDraft[] {
  if (input.status !== 'confirmed' || input.requestType !== 'reservation') return [];
  const name = firstNameOf(input.guestName);
  const events: CalendarEventDraft[] = [];
  if (input.kind === 'restaurant') {
    if (input.reservedTime) events.push(timed({ date: input.checkIn, time: input.reservedTime, key: 'table', kind: GOOGLE_CALENDAR_KIND.TABLES, summary: `Mesa · ${name} · ${peopleText(input.guests)}`, code: input.code, options }));
    return events;
  }
  const what = [name, input.packageName, peopleText(input.guests)].filter(Boolean).join(' · ');
  events.push(allDay({ date: input.checkIn, key: 'arrival', kind: GOOGLE_CALENDAR_KIND.ARRIVALS, summary: `Chegada · ${what}`, code: input.code, options }));
  if (input.checkOut) events.push(allDay({ date: input.checkOut, key: 'departure', kind: GOOGLE_CALENDAR_KIND.DEPARTURES, summary: `Saída · ${what}`, code: input.code, options }));
  if (input.occasionKind) {
    const label = OCCASION_LABEL[input.occasionKind] ?? 'Ocasião especial';
    events.push(allDay({ date: input.checkIn, key: 'surprise', kind: GOOGLE_CALENDAR_KIND.BIRTHDAYS, summary: `Surpresa · ${label} · ${name}`, code: input.code, options, detail: input.occasionNote ? `Ocasião: ${input.occasionNote}` : undefined }));
  }
  const people = [{ key: 'birthday:booker', name: input.guestName, birthDate: input.bookerBirthDate }, ...input.companions.map((companion) => ({ key: `birthday:${companion.id}`, name: companion.name, birthDate: companion.birthDate }))];
  for (const person of people) {
    const date = birthdayInStay({ birthDate: person.birthDate, checkIn: input.checkIn, checkOut: input.checkOut });
    if (date) events.push(allDay({ date, key: person.key, kind: GOOGLE_CALENDAR_KIND.BIRTHDAYS, summary: `Aniversário durante a estadia · ${firstNameOf(person.name)}`, code: input.code, options }));
  }
  return events;
}

export function buildOrderEvents(input: OrderEventInput, options: EventOptions): CalendarEventDraft[] {
  if (input.status === 'cancelled') return [];
  return [timed({ date: input.scheduledFor, time: input.scheduledTime, key: 'order', kind: GOOGLE_CALENDAR_KIND.ORDERS, summary: `Pedido de pratos · ${firstNameOf(input.customerName)} · ${peopleText(input.people)}`, code: input.code, options })];
}

export function buildVisitEvents(input: VisitEventInput, options: EventOptions): CalendarEventDraft[] {
  if (input.status === 'declined' || !input.visitDate) return [];
  const suffix = input.status === 'pending' ? ' (a confirmar)' : '';
  const summary = `Visita ao espaço${suffix} · ${firstNameOf(input.guestName)}`;
  return [input.visitTime ? timed({ date: input.visitDate, time: input.visitTime, key: 'visit', kind: GOOGLE_CALENDAR_KIND.VISITS, summary, code: input.code, options }) : allDay({ date: input.visitDate, key: 'visit', kind: GOOGLE_CALENDAR_KIND.VISITS, summary, code: input.code, options })];
}

// Google accepts a client id of 5-1024 characters in [a-v0-9]: a hex digest is always valid, and the same event always gets the same id (a retry or a crash never duplicates it).
export function googleEventId(params: { readonly connectionId: string; readonly key: string; readonly entityId: string }): string {
  return createHash('sha256').update(`${params.connectionId}|${params.entityId}|${params.key}`).digest('hex').slice(0, 40);
}

// Same content = nothing to send.
export function contentHashOf(event: CalendarEventDraft): string {
  return createHash('sha256').update(JSON.stringify([event.summary, event.description, event.start, event.end])).digest('hex').slice(0, 32);
}
