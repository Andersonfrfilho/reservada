// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import type { SuggestionConditions } from '@/shared/booking/profileSuggestions';

import { tenants } from './tenants';

// "If the guest looks like X, suggest Y": company data edited in the panel. `conditions` is the ANDed filter (jsonb, validated by `suggestionRule.schema.ts`);
// `action_ref` is the add-on product id or the coupon campaign id (no FK: both live in module schemas); a note carries `note` instead.
export const suggestionRules = pgTable(
  'suggestion_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: varchar('name', { length: 120 }).notNull(),
    conditions: jsonb('conditions').$type<SuggestionConditions>().notNull().default(sql`'{}'::jsonb`),
    // VARCHAR, never a native enum: 'addon' | 'coupon' | 'note'.
    actionKind: varchar('action_kind', { length: 10 }).notNull(),
    actionRef: uuid('action_ref'),
    note: text('note').notNull().default(''),
    showToGuest: boolean('show_to_guest').notNull().default(false),
    priority: integer('priority').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('suggestion_rules_tenant_idx').on(table.tenantId, table.priority),
    check('suggestion_rules_action_kind_check', sql`${table.actionKind} IN ('addon', 'coupon', 'note')`),
  ],
);
