// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { boolean, date, index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// Municipal and company holidays; the national ones come from `@adatechnology/holidays`. `isRecurring` repeats the day every year.
export const tenantHolidays = pgTable(
  'tenant_holidays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    date: date('date', { mode: 'string' }).notNull(),
    name: varchar('name', { length: 80 }).notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tenant_holidays_tenant_date_unique').on(table.tenantId, table.date),
    index('tenant_holidays_tenant_idx').on(table.tenantId),
  ],
);
