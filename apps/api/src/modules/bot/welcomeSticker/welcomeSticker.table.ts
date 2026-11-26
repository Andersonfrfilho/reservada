// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, pgTable, primaryKey, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import type { Database } from '@/infra/database/connection';

// Outside the drizzle-kit schema on purpose, like whatsapp_media_objects: created idempotently by `ensureWelcomeStickerTables` so it never collides with generated migrations.
export const welcomeStickerSettings = pgTable('welcome_sticker_settings', {
  tenantId: uuid('tenant_id').primaryKey(),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sendMode: varchar('send_mode', { length: 20 }).notNull().default('first_contact'),
  mediaId: uuid('media_id'),
  sourceKey: varchar('source_key', { length: 80 }),
  generatedAt: timestamp('generated_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// One row per contact that already received the sticker: the claim that makes "first contact only" hold even with two messages at once.
export const welcomeStickerDeliveries = pgTable('welcome_sticker_deliveries', {
  tenantId: uuid('tenant_id').notNull(),
  phone: varchar('phone', { length: 32 }).notNull(),
  firstSentAt: timestamp('first_sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.tenantId, table.phone] })]);

export async function ensureWelcomeStickerTables(database: Database): Promise<void> {
  await database.execute(sql`CREATE TABLE IF NOT EXISTS welcome_sticker_settings (
    tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE, is_enabled boolean NOT NULL DEFAULT true,
    send_mode varchar(20) NOT NULL DEFAULT 'first_contact' CHECK (send_mode IN ('first_contact', 'every_session')),
    media_id uuid, source_key varchar(80), generated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now())`);
  await database.execute(sql`CREATE TABLE IF NOT EXISTS welcome_sticker_deliveries (
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, phone varchar(32) NOT NULL,
    first_sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, phone))`);
}
