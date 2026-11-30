// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, primaryKey, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

export const welcomeStickerSettings = pgTable('welcome_sticker_settings', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sendMode: varchar('send_mode', { length: 20 }).notNull().default('first_contact'),
  style: varchar('style', { length: 20 }).notNull().default('outline'),
  mediaId: uuid('media_id'),
  sourceKey: varchar('source_key', { length: 80 }),
  generatedAt: timestamp('generated_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('welcome_sticker_settings_send_mode_check', sql`${table.sendMode} IN ('first_contact', 'every_session')`),
  check('welcome_sticker_settings_style_check', sql`${table.style} IN ('light', 'outline', 'original', 'avatar')`),
]);

// One row per contact that already received the sticker: the claim that makes "first contact only" hold even with two messages at once.
export const welcomeStickerDeliveries = pgTable('welcome_sticker_deliveries', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  phone: varchar('phone', { length: 32 }).notNull(),
  firstSentAt: timestamp('first_sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.tenantId, table.phone] })]);
