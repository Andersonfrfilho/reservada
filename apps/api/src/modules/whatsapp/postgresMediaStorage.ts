// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ObjectStorageInterface } from '@adatechnology/meta-whatsapp-contracts';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { whatsappMediaObjects } from '@/infra/database/schema/whatsappMedia';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { buildObjectKey, sha256Hex } from '@/infra/storage/objectKey';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';

import { MEDIA_FILE_PATH, MEDIA_URL_LIFETIME_SECONDS, createMediaToken } from './mediaUrlSigner';

const OBJECT_KEY_TENANT_SEGMENT = 1;
const DEFAULT_FILENAME = 'arquivo';

// The module addresses objects by `meta-whatsapp/<companyId>/...`; the tenant of a stored object comes from that key.
function tenantOfKey(key: string): string {
  return key.split('/')[OBJECT_KEY_TENANT_SEGMENT] ?? '';
}

type StoredMediaRow = { readonly bytes: Buffer | null; readonly objectKey: string | null };

// Media of conversations: the file goes to the object storage (private bucket), the row keeps key, mime, size and sha256;
// downloads go through short-lived signed links. Rows not yet moved by media-to-bucket still serve their legacy bytea copy.
export class PostgresMediaStorage implements ObjectStorageInterface {
  constructor(
    private readonly database: Database, private readonly signingSecret: string,
    private readonly now: () => number = Date.now, private readonly storage: ObjectStorage = getObjectStorage(),
  ) {}

  async upload(params: { buffer: Buffer; mimeType: string; key: string }): Promise<{ uploadId: string }> {
    const tenantId = tenantOfKey(params.key);
    const [existing] = await this.database.select({ objectKey: whatsappMediaObjects.objectKey }).from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, params.key));
    const objectKey = existing?.objectKey ?? buildObjectKey({ tenantId, area: 'whatsapp' });
    await this.storage.put({ key: objectKey, bytes: params.buffer, contentType: params.mimeType });
    const reference = { mimeType: params.mimeType, sizeBytes: params.buffer.byteLength, objectKey, sha256: sha256Hex(params.buffer), bytes: null };
    await this.database.insert(whatsappMediaObjects).values({ key: params.key, tenantId, ...reference })
      .onConflictDoUpdate({ target: whatsappMediaObjects.key, set: reference });
    return { uploadId: params.key };
  }

  async getObject(uploadId: string): Promise<Buffer> {
    const [row] = await this.database.select({ bytes: whatsappMediaObjects.bytes, objectKey: whatsappMediaObjects.objectKey }).from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId));
    const bytes = row ? await this.readBytes(row) : undefined;
    if (!bytes) throw new Error('Object not found');
    return bytes;
  }

  async find(uploadId: string): Promise<{ bytes: Buffer; mimeType: string; tenantId: string } | undefined> {
    const [row] = await this.database.select().from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId));
    const bytes = row ? await this.readBytes(row) : undefined;
    return row && bytes ? { bytes, mimeType: row.mimeType, tenantId: row.tenantId } : undefined;
  }

  async delete(uploadId: string): Promise<void> {
    const rows = await this.database.delete(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, uploadId)).returning({ objectKey: whatsappMediaObjects.objectKey });
    for (const { objectKey } of rows) if (objectKey) await this.storage.delete(objectKey);
  }

  private async readBytes(row: StoredMediaRow): Promise<Buffer | undefined> {
    const bytes = row.objectKey ? await this.storage.get(row.objectKey) : row.bytes;
    return bytes ? Buffer.from(bytes) : undefined;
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
