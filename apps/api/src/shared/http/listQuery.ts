// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { asc, desc, inArray, type AnyColumn, type SQL } from 'drizzle-orm';
import { z } from 'zod';

export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

// Multi-select filter as one comma-separated query param (`status=pending,confirmed`); an unknown value answers 400.
export function csvEnumList<TValue extends string>(values: readonly [TValue, ...TValue[]]) {
  return z.string().transform((text) => text.split(',').filter(Boolean)).pipe(z.array(z.enum(values))).optional();
}

export function sortFields<TColumn extends string>(columns: readonly [TColumn, ...TColumn[]]) {
  return { sortBy: z.enum(columns).optional(), sortDirection: z.enum(SORT_DIRECTIONS).optional() };
}

export type SortParams = { readonly sortBy?: string | undefined; readonly sortDirection?: SortDirection | undefined };

// Only columns in the allow-list sort; the fallback order breaks ties and applies when nothing is chosen.
export function buildOrderBy(params: SortParams & { readonly columns: Readonly<Record<string, AnyColumn>>; readonly fallback: readonly SQL[] }): SQL[] {
  const column = params.sortBy === undefined ? undefined : params.columns[params.sortBy];
  if (column === undefined) return [...params.fallback];
  return [params.sortDirection === 'desc' ? desc(column) : asc(column), ...params.fallback];
}

export function anyOf<TValue extends string>(column: AnyColumn, values: readonly TValue[] | undefined): SQL[] {
  return values === undefined || values.length === 0 ? [] : [inArray(column, [...values])];
}
