// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { customType, index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

// Media of conversations without a bucket: the bytes live in Postgres, keyed by the object key the WhatsApp module uses.
export const whatsappMediaObjects = pgTable('whatsapp_media_objects', {
  key: text('key').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  mimeType: varchar('mime_type', { length: 128 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  bytes: bytea('bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('whatsapp_media_objects_tenant_idx').on(table.tenantId)]);
