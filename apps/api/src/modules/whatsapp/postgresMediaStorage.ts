// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ObjectStorageInterface } from '@adatechnology/meta-whatsapp-contracts';
import { eq, sql } from 'drizzle-orm';
import { customType, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import type { Database } from '@/infra/database/connection';

import { MEDIA_FILE_PATH, MEDIA_URL_LIFETIME_SECONDS, createMediaToken } from './mediaUrlSigner';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const OBJECT_KEY_TENANT_SEGMENT = 1;
const DEFAULT_FILENAME = 'arquivo';

// Not part of the drizzle-kit schema on purpose: the table is created idempotently by `ensureWhatsAppMediaTable` so it never collides with generated migrations.
export const whatsappMediaObjects = pgTable('whatsapp_media_objects', {
  key: text('key').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  mimeType: varchar('mime_type', { length: 128 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  bytes: bytea('bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export async function ensureWhatsAppMediaTable(database: Database): Promise<void> {
  await database.execute(sql`CREATE TABLE IF NOT EXISTS whatsapp_media_objects (
    key text PRIMARY KEY, tenant_id uuid NOT NULL, mime_type varchar(128) NOT NULL, size_bytes integer NOT NULL,
    bytes bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  await database.execute(sql`CREATE INDEX IF NOT EXISTS whatsapp_media_objects_tenant_idx ON whatsapp_media_objects (tenant_id)`);
}

// The module addresses objects by `meta-whatsapp/<companyId>/...`; the tenant of a stored object comes from that key.
function tenantOfKey(key: string): string {
  return key.split('/')[OBJECT_KEY_TENANT_SEGMENT] ?? '';
}

// Media of conversations without a bucket: bytes in Postgres (like the product photos); downloads go through short-lived signed links.
export class PostgresMediaStorage implements ObjectStorageInterface {
  constructor(private readonly database: Database, private readonly signingSecret: string, private readonly now: () => number = Date.now) {}

  async upload(params: { buffer: Buffer; mimeType: string; key: string }): Promise<{ uploadId: string }> {
    await this.database.insert(whatsappMediaObjects)
      .values({ key: params.key, tenantId: tenantOfKey(params.key), mimeType: params.mimeType, sizeBytes: params.buffer.byteLength, bytes: params.buffer })
      .onConflictDoUpdate({ target: whatsappMediaObjects.key, set: { mimeType: params.mimeType, sizeBytes: params.buffer.byteLength, bytes: params.buffer } });
    return { uploadId: params.key };
  }

  async getObject(uploadId: string): Promise<Buffer> {
    const [row] = await this.database.select({ bytes: whatsappMediaObjects.bytes }).from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId));
    if (!row) throw new Error('Object not found');
    return Buffer.from(row.bytes);
  }

  async find(uploadId: string): Promise<{ bytes: Buffer; mimeType: string; tenantId: string } | undefined> {
    const [row] = await this.database.select().from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId));
    return row ? { bytes: Buffer.from(row.bytes), mimeType: row.mimeType, tenantId: row.tenantId } : undefined;
  }

  async delete(uploadId: string): Promise<void> {
    await this.database.delete(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId));
  }

  async getDownloadUrl(uploadId: string, options?: { expiresInSeconds?: number; disposition?: 'inline' | 'attachment'; filename?: string }): Promise<string> {
    const lifetimeSeconds = options?.expiresInSeconds ?? MEDIA_URL_LIFETIME_SECONDS;
    const token = createMediaToken({
      secret: this.signingSecret,
      claims: { key: uploadId, disposition: options?.disposition ?? 'inline', filename: options?.filename ?? DEFAULT_FILENAME, expiresAt: this.now() + lifetimeSeconds * 1000 },
    });
    return `${MEDIA_FILE_PATH}/${token}`;
  }
}
