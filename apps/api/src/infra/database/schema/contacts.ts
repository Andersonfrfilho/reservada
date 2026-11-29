// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    phone: varchar('phone', { length: 20 }).notNull(),
    name: varchar('name', { length: 120 }),
    // The language the bot talks in with this contact (pt-BR, en, es, zh-CN); null = not decided yet (Portuguese).
    locale: varchar('locale', { length: 10 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('contacts_tenant_phone_unique').on(table.tenantId, table.phone)],
);
