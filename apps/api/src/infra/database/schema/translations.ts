// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { check, jsonb, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// The company's own site texts in another language. Portuguese stays in the entity itself (the source); one row per entity and
// language holds only the translated fields (`fields`: field path → text or list of texts). A missing field falls back to Portuguese.
// `entity_type` + `entity_key` point at anything translatable, including rows owned by an SDK (catalog products, menu sections).
export const entityTranslations = pgTable(
  'entity_translations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityKey: varchar('entity_key', { length: 120 }).notNull(),
    locale: varchar('locale', { length: 10 }).notNull(),
    fields: jsonb('fields').$type<Record<string, string | string[]>>().notNull().default(sql`'{}'::jsonb`),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('entity_translations_unique').on(table.tenantId, table.entityType, table.entityKey, table.locale),
    check('entity_translations_locale_check', sql`${table.locale} IN ('en', 'es', 'zh-CN')`),
  ],
);
