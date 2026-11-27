// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MAXIMUM_CHILD_AGE } from '@/shared/booking/party';

export type ParsedChildAges =
  | { readonly isValid: true; readonly ages: number[] }
  | { readonly isValid: false; readonly reason: 'count' | 'range' };

const NONE_PATTERN = /^\s*(nenhum[ao]?|nao|zero|sem|0)\s*$/;
const NUMBER_WORDS: Readonly<Record<string, number>> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4 };
const AGE_TOKEN = /(\d{1,3})\s*(mes(?:es)?)?|\b(bebe|recem[- ]?nascid[oa])\b/g;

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

// "6 e 9", "6, 9", "8 meses e 3 anos", "bebê e 4": one age per child, in the order told. Months and "bebê" count as 0.
export function parseChildAges(params: { readonly text: string; readonly expected: number }): ParsedChildAges {
  const text = stripAccents(params.text.toLowerCase());
  const ages = [...text.matchAll(AGE_TOKEN)].map((match) => (match[1] === undefined || match[2] !== undefined ? 0 : Number(match[1])));
  if (ages.length !== params.expected) return { isValid: false, reason: 'count' };
  if (ages.some((age) => age > MAXIMUM_CHILD_AGE)) return { isValid: false, reason: 'range' };
  return { isValid: true, ages };
}

export function describeAges(ages: readonly number[]): string {
  const [only] = ages;
  if (ages.length === 1 && only !== undefined) return only === 0 ? 'menos de 1 ano' : only === 1 ? '1 ano' : `${only} anos`;
  const parts = ages.map((age) => (age === 0 ? 'menos de 1' : String(age)));
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]} anos`;
}
