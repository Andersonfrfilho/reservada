// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ilike, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';

const SEARCH_MAXIMUM_LENGTH = 100;
const PHONE_DIGITS_FROM_LETTERS = 4;
const WITHOUT_NINTH_DIGIT_ARGUMENTS = String.raw`'^55([0-9]{2})9([0-9]{8})$', '55\1\2'`;

export function escapeLike(text: string): string {
  return text.replace(/[%_\\]/g, (character) => `\\${character}`);
}

export type SearchFilterParams = {
  readonly search: string | undefined;
  readonly textColumns: readonly AnyColumn[];
  readonly phoneColumn: AnyColumn;
};

// Name/code by substring; phone by digits only (mask, spaces, parentheses and +55 ignored), with or without the ninth digit.
// A query with no letters filters on the phone from the first digit; mixed text needs 4 digits before the phone counts.
export function buildSearchCondition(params: SearchFilterParams): SQL | undefined {
  const search = params.search?.trim().slice(0, SEARCH_MAXIMUM_LENGTH);
  if (!search) return undefined;
  const conditions = params.textColumns.map((column) => ilike(column, `%${escapeLike(search)}%`));
  const digits = search.replace(/\D/g, '');
  const hasLetters = /\p{L}/u.test(search);
  if (digits.length >= (hasLetters ? PHONE_DIGITS_FROM_LETTERS : 1)) {
    conditions.push(ilike(params.phoneColumn, `%${digits}%`));
    conditions.push(sql`regexp_replace(${params.phoneColumn}, ${sql.raw(WITHOUT_NINTH_DIGIT_ARGUMENTS)}) ILIKE ${`%${digits}%`}`);
  }
  return or(...conditions);
}
