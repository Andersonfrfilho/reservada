// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatDateValue } from '../i18n/formatters';

// "04/12, 14:31" in the site's language, always 24 h and in the company's time zone; undefined when the hold has no deadline.
export function formatHoldDeadline(params: { readonly expiresAt: string | null | undefined; readonly timeZone: string }): string | undefined {
  const { expiresAt, timeZone } = params;
  if (expiresAt == null) return undefined;
  return formatDateValue(new Date(expiresAt), { timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
