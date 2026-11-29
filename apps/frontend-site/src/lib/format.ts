// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatCurrencyCents, formatIsoDay } from '../i18n/formatters';
import { t } from '../i18n/messages';

export function formatPrice(priceCents: number | null, priceNote: string): string {
  if (priceCents === null) return priceNote.trim() === '' ? t('common.priceOnRequest') : priceNote;
  return formatCurrencyCents(priceCents);
}

export function formatDate(isoDate: string): string {
  return formatIsoDay(isoDate);
}

export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
