// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizeText } from '../text/normalizeText';

const MILLISECONDS_PER_DAY = 86_400_000;
const RELATIVE_DAYS: Record<string, number> = { hoje: 0, amanha: 1, 'depois de amanha': 2 };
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

export function addDays(params: { readonly isoDate: string; readonly days: number }): string {
  const base = new Date(`${params.isoDate}T12:00:00Z`).getTime();
  return new Date(base + params.days * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
}

export function isValidIsoDate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === isoDate;
}

export function parseBrazilianDate(params: { readonly input: string; readonly today: string }): string | undefined {
  const text = normalizeText(params.input);
  const relative = RELATIVE_DAYS[text];
  if (relative !== undefined) return addDays({ isoDate: params.today, days: relative });
  const match = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2}|\d{4}))?$/.exec(params.input.trim());
  if (!match) return undefined;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const todayYear = Number(params.today.slice(0, 4));
  const explicitYear = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : undefined;
  const candidate = buildIsoDate({ year: explicitYear ?? todayYear, month, day });
  if (!candidate) return undefined;
  if (explicitYear === undefined && candidate < params.today) return buildIsoDate({ year: todayYear + 1, month, day });
  return candidate;
}

function buildIsoDate(params: { readonly year: number; readonly month: number; readonly day: number }): string | undefined {
  const isoDate = `${params.year}-${String(params.month).padStart(2, '0')}-${String(params.day).padStart(2, '0')}`;
  return isValidIsoDate(isoDate) ? isoDate : undefined;
}

export function parseTimeOfDay(input: string): string | undefined {
  const match = /^(\d{1,2})(?:\s*[:h]\s*(\d{2})?)?\s*(?:h|hs|horas)?$/i.exec(input.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  if (hours > 23 || minutes > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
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
