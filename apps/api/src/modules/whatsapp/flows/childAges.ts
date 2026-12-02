// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeAgeList, MAXIMUM_CHILD_AGE } from '@/shared/booking/party';
import { botBookingTranslate } from '@/modules/bot/shared/botSummaryText';

export type ParsedChildAges =
  | { readonly isValid: true; readonly ages: number[]; readonly months: (number | null)[] }
  | { readonly isValid: false; readonly reason: 'count' | 'range' };

const MONTHS_PER_YEAR = 12;
const NONE_PATTERN = /^\s*(nenhum[ao]?|nao|zero|sem|0|none|no|nobody|ninguno|ninguna|nadie|sin ninos|没有|无)\s*$/;
const NUMBER_WORDS: Readonly<Record<string, number>> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, one: 1, two: 2, three: 3, four: 4, uno: 1, dos: 2, cuatro: 4 };
const AGE_TOKEN = /(\d{1,3})\s*(mes(?:es)?|months?|个月)?|\b(bebe|baby|recem[- ]?nascid[oa])\b/g;

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// "Quantas crianças?": a number, "nenhuma", "uma", "duas"; undefined when it is none of them.
export function parseChildrenCount(raw: string): number | undefined {
  const text = stripAccents(raw.trim().toLowerCase());
  if (NONE_PATTERN.test(text)) return 0;
  const digits = /^\D*(\d{1,3})\D*$/.exec(text)?.[1];
  if (digits !== undefined) return Number(digits);
  const word = text.split(/\s+/).map((part) => NUMBER_WORDS[part]).find((value) => value !== undefined);
  return word;
}

// "6 e 9", "6, 9", "8 meses e 3 anos", "bebê e 4": one age per child, in the order told. Months under 12 and "bebê" are age 0
// (months kept when told); 12 months or more become whole years.
export function parseChildAges(params: { readonly text: string; readonly expected: number }): ParsedChildAges {
  const text = stripAccents(params.text.toLowerCase());
  const entries = [...text.matchAll(AGE_TOKEN)].map((match): { age: number; months: number | null } => {
    if (match[1] === undefined) return { age: 0, months: null };
    const value = Number(match[1]);
    if (match[2] === undefined) return { age: value, months: null };
    return value >= MONTHS_PER_YEAR ? { age: Math.floor(value / MONTHS_PER_YEAR), months: null } : { age: 0, months: value === 0 ? null : value };
  });
  if (entries.length !== params.expected) return { isValid: false, reason: 'count' };
  if (entries.some((entry) => entry.age > MAXIMUM_CHILD_AGE)) return { isValid: false, reason: 'range' };
  return { isValid: true, ages: entries.map((entry) => entry.age), months: entries.map((entry) => entry.months) };
}

export function describeAges(ages: readonly number[], months: readonly (number | null)[] = []): string {
  return describeAgeList(ages, months, botBookingTranslate());
}
