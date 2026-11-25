// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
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

export function formatPhone(e164Digits: string): string {
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(e164Digits);
  if (!match) return `+${e164Digits}`;
  return `(${match[1]}) ${match[2]}-${match[3]}`;
}
