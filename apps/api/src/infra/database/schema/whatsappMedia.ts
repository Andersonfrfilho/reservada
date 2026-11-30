// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { customType, index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

// Media of conversations: the file lives in the private bucket (`objectKey`); `bytes` is only the legacy copy until media-to-bucket moves it.
// `key` is the id the WhatsApp module uses.
export const whatsappMediaObjects = pgTable('whatsapp_media_objects', {
  key: text('key').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  mimeType: varchar('mime_type', { length: 128 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  bytes: bytea('bytes'),
  objectKey: varchar('object_key', { length: 200 }),
  sha256: varchar('sha256', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('whatsapp_media_objects_tenant_idx').on(table.tenantId)]);
