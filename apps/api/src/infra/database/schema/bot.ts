// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, primaryKey, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

export const botTexts = pgTable(
  'bot_texts',
  {
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    key: varchar('key', { length: 60 }).notNull(),
    body: text('body').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.key] })],
);

export const botMenuOptions = pgTable(
  'bot_menu_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    position: integer('position').notNull().default(0),
    title: varchar('title', { length: 24 }).notNull(),
    description: varchar('description', { length: 72 }).notNull().default(''),
    action: varchar('action', { length: 30 }).notNull(),
    replyText: text('reply_text').notNull().default(''),
    isPaused: boolean('is_paused').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'bot_menu_options_action_check',
      sql`${table.action} IN ('lodging_packages', 'event_packages', 'restaurant_menu', 'advance_order', 'reservation_request', 'faq', 'human', 'text_reply')`,
    ),
  ],
);

export const faqEntries = pgTable('faq_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  question: varchar('question', { length: 200 }).notNull(),
  answer: text('answer').notNull(),
  keywords: text('keywords').array().notNull().default(sql`'{}'::text[]`),
  isActive: boolean('is_active').notNull().default(true),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
