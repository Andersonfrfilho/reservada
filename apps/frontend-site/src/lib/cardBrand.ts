// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What the card number says by itself, read in the browser: the network (by its number ranges), how it is grouped and how long the security code is.
// Elo and Hipercard come before Visa and Mastercard: some of their ranges start with 4 or 5.
export { isLuhnValid } from '../../../api/src/modules/payments/cardPayment/cardNumber';

export type CardBrand = 'elo' | 'hipercard' | 'amex' | 'diners' | 'visa' | 'mastercard';

const ELO_PREFIXES = ['401178', '401179', '431274', '438935', '451416', '457393', '457631', '457632', '504175', '627780', '636297', '636368'];
const ELO_RANGES: readonly (readonly [number, number])[] = [
  [506699, 506778], [509000, 509999], [650031, 650033], [650035, 650051], [650405, 650439], [650485, 650538], [650541, 650598], [650700, 650718], [650720, 650727], [650901, 650920], [651652, 651679], [655000, 655019], [655021, 655058],
];
const HIPERCARD_PREFIXES = ['606282', '637095', '637568', '637599', '637609', '637612', '384100', '384140', '384160'];

export function detectCardBrand(digits: string): CardBrand | undefined {
  const six = digits.slice(0, 6);
  if (six.length === 6) {
    if (ELO_PREFIXES.includes(six)) return 'elo';
    const asNumber = Number(six);
    if (ELO_RANGES.some(([from, to]) => asNumber >= from && asNumber <= to)) return 'elo';
    if (HIPERCARD_PREFIXES.includes(six)) return 'hipercard';
  }
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(30[0-5]|36|38)/.test(digits)) return 'diners';
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/.test(digits)) return 'mastercard';
  return undefined;
}

export const CARD_BRAND_LABEL: Readonly<Record<CardBrand, string>> = { elo: 'Elo', hipercard: 'Hipercard', amex: 'American Express', diners: 'Diners Club', visa: 'Visa', mastercard: 'Mastercard' };

export const cvvLengthOf = (brand: CardBrand | undefined): number => (brand === 'amex' ? 4 : 3);
// Visa, Mastercard, Elo and Hipercard have 16 digits, American Express 15 and Diners 14; only a number whose network is not known yet (the first digits) may still grow up to 19.
export const maxDigitsOf = (brand: CardBrand | undefined): number => (brand === 'amex' ? 15 : brand === 'diners' ? 14 : brand === undefined ? 19 : 16);

// "5162 3062 1937 8829"; American Express "3782 822463 10005"; Diners "3056 930902 5904".
export function formatCardNumber(digits: string, brand: CardBrand | undefined = detectCardBrand(digits)): string {
  const groups = brand === 'amex' || brand === 'diners' ? [4, 6, 5] : [4, 4, 4, 4, 3];
  const parts: string[] = [];
  let index = 0;
  for (const size of groups) {
    if (index >= digits.length) break;
    parts.push(digits.slice(index, index + size));
    index += size;
  }
  return parts.join(' ');
}

// "1229" → "12/29" while typing; a first digit above 1 becomes "0X/".
export function formatExpiry(raw: string): string {
  let digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) digits = `0${digits}`;
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

// Month 1-12 and not before this month.
export function isExpiryValid(formatted: string, now: Date = new Date()): boolean {
  const match = /^(\d{2})\/(\d{2})$/.exec(formatted);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
}
