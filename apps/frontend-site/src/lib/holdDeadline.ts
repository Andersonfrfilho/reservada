// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatDateValue } from '../i18n/formatters';

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

// "04/12, 14:31" in the site's language, always 24 h and in the company's time zone; undefined when the hold has no deadline.
export function formatHoldDeadline(expiresAt: string | null | undefined): string | undefined {
  if (expiresAt == null) return undefined;
  return formatDateValue(new Date(expiresAt), { timeZone: BUSINESS_TIME_ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
