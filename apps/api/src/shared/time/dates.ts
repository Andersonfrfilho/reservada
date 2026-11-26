// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The only business time zone of the product (one client); tenants.timezone is seeded with it.
export const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';
export const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;

export type LocalClock = {
  readonly date: string;
  readonly weekday: number;
  readonly minutesOfDay: number;
};

export function readLocalClock(params: { readonly now: Date; readonly timezone: string }): LocalClock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: params.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(params.now);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '00';
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  return { date, weekday: weekdayOf(date), minutesOfDay: Number(part('hour')) * 60 + Number(part('minute')) };
}

export function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00Z`).getUTCDay();
}

export function isValidIsoDate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === isoDate;
}

export function minutesFromTime(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function formatIsoDateBr(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function describeIsoDate(isoDate: string): string {
  return `${formatIsoDateBr(isoDate)} (${WEEKDAY_NAMES[weekdayOf(isoDate)]})`;
}
