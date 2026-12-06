// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  const area = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (rest.length <= 5) return `(${area}) ${rest}`;
  const splitAt = digits.length === 11 ? 5 : 4;
  return `(${area}) ${rest.slice(0, splitAt)}-${rest.slice(splitAt)}`;
}

export function isCompletePhone(masked: string): boolean {
  const length = masked.replace(/\D/g, '').length;
  return length === 10 || length === 11;
}

export function stripCountryCode(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
}

// Display form of a stored phone: "+55 (16) 99305-6772" (Brazilian numbers, with or without the country code); anything else is shown as stored.
export function formatPhoneDisplay(phone: string): string {
  const national = stripCountryCode(phone);
  if (national.length !== 10 && national.length !== 11) return phone;
  return `+55 ${maskPhone(national)}`;
}
