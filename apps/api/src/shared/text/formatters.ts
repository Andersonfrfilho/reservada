// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatMoney(cents: number): string {
  return BRL.format(cents / 100).replace(/ /g, ' ');
}

export function normalizePhone(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return digits;
  if (digits.length >= 8 && digits.length <= 15 && raw.trim().startsWith('+')) return digits;
  return undefined;
}

// The WhatsApp number as the reservations store it (the bot saves `+<number>` through `normalizePhone`), without the ninth-digit ambiguity.
export function reservationPhoneOf(whatsappNumber: string): string {
  return canonicalPhone(normalizePhone(`+${whatsappNumber}`) ?? whatsappNumber);
}

export const EMPTY_PHONE_LABEL = '—';

export function formatPhone(e164Digits: string): string {
  if (e164Digits === '') return EMPTY_PHONE_LABEL;
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(e164Digits);
  if (!match) return `+${e164Digits}`;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

// Brazilian mobiles exist with and without the ninth digit; both forms map to the one with it (landlines start with 2-5 and stay).
const MOBILE_WITHOUT_NINTH_DIGIT = /^55(\d{2})([6-9]\d{7})$/;

export function canonicalPhone(digits: string): string {
  return digits.replace(MOBILE_WITHOUT_NINTH_DIGIT, (_match, areaCode: string, subscriber: string) => `55${areaCode}9${subscriber}`);
}

const SQL_NINTH_DIGIT_ARGUMENTS = String.raw`'^55([0-9]{2})([6-9][0-9]{7})$', '55\1' || '9\2'`;

// Same rule as canonicalPhone, evaluated in SQL on a digits-only column.
export function canonicalPhoneSql(column: AnyColumn): SQL {
  return sql`regexp_replace(${column}, ${sql.raw(SQL_NINTH_DIGIT_ARGUMENTS)})`;
}
