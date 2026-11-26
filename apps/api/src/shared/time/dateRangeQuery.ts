// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import { BUSINESS_TIME_ZONE, addDaysToIso, isValidIsoDate } from './dates';

export type DateRangeFilter = { readonly from?: string | undefined; readonly to?: string | undefined };

function isOrderedRange(range: DateRangeFilter): boolean {
  return range.from === undefined || range.to === undefined || range.from <= range.to;
}

const isoDateField = (message: string) => z.string().refine(isValidIsoDate, message).optional();

// Both ends are inclusive calendar days; `from` after `to` is refused on the `to` field.
export function withDateRange<TShape extends z.ZodRawShape>(shape: TShape) {
  return z.object({ ...shape, from: isoDateField('Data inicial inválida'), to: isoDateField('Data final inválida') })
    .refine((query) => isOrderedRange(query as DateRangeFilter), { message: 'A data final vem antes da inicial', path: ['to'] });
}

// A `date` column compared as plain ISO strings: inclusive on both ends.
export function dateColumnInRange(column: PgColumn, range: DateRangeFilter): SQL[] {
  const conditions: SQL[] = [];
  if (range.from) conditions.push(sql`${column} >= ${range.from}`);
  if (range.to) conditions.push(sql`${column} <= ${range.to}`);
  return conditions;
}

// A timestamp column compared against whole days in the tenant time zone (America/Sao_Paulo): [from 00:00, day after `to` 00:00).
export function timestampColumnInRange(column: PgColumn, range: DateRangeFilter): SQL[] {
  const conditions: SQL[] = [];
  if (range.from) conditions.push(sql`${column} >= (${range.from}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE})`);
  if (range.to) conditions.push(sql`${column} < (${addDaysToIso({ isoDate: range.to, days: 1 })}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE})`);
  return conditions;
}
