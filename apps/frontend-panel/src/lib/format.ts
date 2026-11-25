// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const currencyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const timeFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function formatCents(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

export function formatIsoDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

export function formatDateTime(isoInstant: string | null | undefined): string {
  if (!isoInstant) return '—';
  return dateTimeFormatter.format(new Date(isoInstant));
}

export function formatRelativeTime(isoInstant: string | null | undefined): string {
  if (!isoInstant) return '';
  const date = new Date(isoInstant);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return timeFormatter.format(date);
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return dateTimeFormatter.format(date).slice(0, 5);
}

export function formatClock(isoInstant: string): string {
  return timeFormatter.format(new Date(isoInstant));
}

export function maskCurrencyInput(rawValue: string): string {
  const digits = rawValue.replace(/\D/g, '');
  if (!digits) return '';
  return currencyFormatter.format(Number(digits) / 100).replace(/\s/g, ' ');
}

export function parseCurrencyInput(maskedValue: string): number {
  const digits = maskedValue.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

export function centsToMasked(cents: number): string {
  return maskCurrencyInput(String(cents));
}

export function todayIsoDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
