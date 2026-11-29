// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

const SITE_TIME_ZONE = 'America/Sao_Paulo';
const DAY_MS = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const todayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

export type DescribeCountdownParams = {
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly now: Date;
};

export function todayInSaoPaulo(now: Date): string {
  return todayFormatter.format(now);
}

function toUtcDay(isoDate: string): number | undefined {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (match === null) return undefined;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function daysUntil(params: { readonly isoDate: string; readonly now: Date }): number | undefined {
  const target = toUtcDay(params.isoDate);
  const today = toUtcDay(todayInSaoPaulo(params.now));
  if (target === undefined || today === undefined) return undefined;
  return Math.round((target - today) / DAY_MS);
}

export function describeCountdown(params: DescribeCountdownParams): string | undefined {
  const daysToCheckIn = daysUntil({ isoDate: params.checkIn, now: params.now });
  if (daysToCheckIn === undefined) return undefined;
  if (daysToCheckIn > 1) return t('account.countdown.days', { days: daysToCheckIn });
  if (daysToCheckIn === 1) return t('account.countdown.tomorrow');
  if (daysToCheckIn === 0) return t('account.countdown.today');
  if (params.checkOut === null) return undefined;
  const daysToCheckOut = daysUntil({ isoDate: params.checkOut, now: params.now });
  return daysToCheckOut !== undefined && daysToCheckOut >= 0 ? t('account.countdown.inProgress') : undefined;
}
