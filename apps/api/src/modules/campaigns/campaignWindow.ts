// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

const MINUTE_MS = 60_000;

function offsetMinutesAt(params: { readonly instant: Date; readonly timezone: string }): number {
  const clock = readLocalClock({ now: params.instant, timezone: params.timezone });
  const localAsUtc = Date.parse(`${clock.date}T00:00:00Z`) + clock.minutesOfDay * MINUTE_MS;
  return Math.round((localAsUtc - Math.floor(params.instant.getTime() / MINUTE_MS) * MINUTE_MS) / MINUTE_MS);
}

// First instant of a calendar day in the company time zone (the campaign window was kept as inclusive days).
export function startOfLocalDay(params: { readonly isoDate: string; readonly timezone: string }): Date {
  const utcMidnight = new Date(`${params.isoDate}T00:00:00Z`);
  const first = new Date(utcMidnight.getTime() - offsetMinutesAt({ instant: utcMidnight, timezone: params.timezone }) * MINUTE_MS);
  return new Date(utcMidnight.getTime() - offsetMinutesAt({ instant: first, timezone: params.timezone }) * MINUTE_MS);
}

// The module window is [startsAt, endsAt): an inclusive last day ends at the start of the next one.
export function toModuleWindow(params: { readonly validFrom: string | null; readonly validTo: string | null; readonly timezone: string }): { readonly startsAt: string | null; readonly endsAt: string | null } {
  return {
    startsAt: params.validFrom === null ? null : startOfLocalDay({ isoDate: params.validFrom, timezone: params.timezone }).toISOString(),
    endsAt: params.validTo === null ? null : startOfLocalDay({ isoDate: addDaysToIso({ isoDate: params.validTo, days: 1 }), timezone: params.timezone }).toISOString(),
  };
}

export function toLocalDates(params: { readonly startsAt: string | null; readonly endsAt: string | null; readonly timezone: string }): { readonly validFrom: string | null; readonly validTo: string | null } {
  return {
    validFrom: params.startsAt === null ? null : readLocalClock({ now: new Date(params.startsAt), timezone: params.timezone }).date,
    validTo: params.endsAt === null ? null : readLocalClock({ now: new Date(Date.parse(params.endsAt) - 1), timezone: params.timezone }).date,
  };
}
