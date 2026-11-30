// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { buildObjectKey, sha256Hex } from '@/infra/storage/objectKey';

export type StoredProductImage = { readonly bytes: Buffer; readonly mime: string };

// The file goes to the bucket first, then the row keeps only the reference; a rolled-back transaction leaves at most an orphan object, never a row without a file.
export async function insertProductImage(params: {
  readonly executor: DatabaseExecutor; readonly storage: ObjectStorage;
  readonly tenantId: string; readonly mime: string; readonly bytes: Uint8Array;
}): Promise<string> {
  const id = randomUUID();
  const objectKey = buildObjectKey({ tenantId: params.tenantId, area: 'images' });
  await params.storage.put({ key: objectKey, bytes: params.bytes, contentType: params.mime });
  await params.executor.insert(productImages).values({
    id, tenantId: params.tenantId, mime: params.mime, objectKey, sizeBytes: params.bytes.byteLength, sha256: sha256Hex(params.bytes),
  });
  return id;
}

// Reads from the bucket; a row not yet moved by media-to-bucket still serves its legacy bytea copy.
export async function readProductImage(params: {
  readonly database: Database; readonly storage: ObjectStorage; readonly imageId: string; readonly tenantId?: string;
}): Promise<StoredProductImage | undefined> {
  const [row] = await params.database.select({ bytes: productImages.bytes, mime: productImages.mime, objectKey: productImages.objectKey, tenantId: productImages.tenantId })
    .from(productImages).where(eq(productImages.id, params.imageId));
  if (!row || (params.tenantId !== undefined && row.tenantId !== params.tenantId)) return undefined;
  const bytes = row.objectKey ? await params.storage.get(row.objectKey) : row.bytes;
  return bytes ? { bytes: Buffer.from(bytes), mime: row.mime } : undefined;
}

export async function deleteProductImage(params: {
  readonly executor: DatabaseExecutor; readonly storage: ObjectStorage; readonly imageId: string; readonly tenantId: string;
}): Promise<void> {
  const rows = await params.executor.delete(productImages).where(and(eq(productImages.id, params.imageId), eq(productImages.tenantId, params.tenantId)))
    .returning({ objectKey: productImages.objectKey });
  for (const { objectKey } of rows) if (objectKey) await params.storage.delete(objectKey);
}
