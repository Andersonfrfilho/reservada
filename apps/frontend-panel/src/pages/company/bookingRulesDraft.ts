// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ApiError } from '@/api/http';

export type FieldErrors = Readonly<Record<string, string>>;

const MINUTES_PER_HOUR = 60;
const CENTS_PER_REAL = 100;

export const MAXIMUM_HOLD_HOURS = 168;

export function minutesToHours(minutes: number): number {
  return Math.max(1, Math.round(minutes / MINUTES_PER_HOUR));
}

export function hoursToMinutes(hours: number): number {
  return hours * MINUTES_PER_HOUR;
}

export function formatCentsAsReais(cents: number): string {
  return (cents / CENTS_PER_REAL).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "1.234,56", "1234,5" and "1234" are accepted; anything else is not a value.
export function parseReaisToCents(text: string): number | undefined {
  const normalized = text.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return undefined;
  return Math.round(Number(normalized) * CENTS_PER_REAL);
}

export function pluralize(value: number, singular: string, plural: string): string {
  return value === 1 ? singular : plural;
}

// The API answers 400 with every issue as { path, message }; the screen shows each one under its field.
export function fieldErrorsOf(caught: unknown): FieldErrors | undefined {
  if (!(caught instanceof ApiError) || !Array.isArray(caught.details)) return undefined;
  const entries = (caught.details as unknown[]).flatMap((issue) => {
    if (typeof issue !== 'object' || issue === null) return [];
    const { path, message } = issue as { path?: unknown; message?: unknown };
    return typeof path === 'string' && typeof message === 'string' ? [[path, message] as const] : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}
