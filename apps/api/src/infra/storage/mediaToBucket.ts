// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, gt, isNotNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { whatsappMediaObjects } from '@/infra/database/schema/whatsappMedia';

import { buildObjectKey, sha256Hex } from './objectKey';
import type { ObjectStorage } from './objectStorage.port';

export type MediaToBucketParams = { readonly database: Database; readonly storage: ObjectStorage; readonly shouldClearBytes: boolean };
export type TableReport = { copied: number; alreadyCopied: number; cleared: number; failed: number };
export type MediaToBucketReport = { readonly productImages: TableReport; readonly whatsappMedia: TableReport };

const BATCH_SIZE = 50;
const FIRST_UUID = '00000000-0000-0000-0000-000000000000';

type LegacyRow = { readonly cursor: string; readonly tenantId: string; readonly mime: string; readonly bytes: Buffer; readonly objectKey: string | null };
type Reference = { readonly objectKey: string; readonly sha256: string; readonly sizeBytes: number };
type TableAdapter = {
  readonly area: 'images' | 'whatsapp';
  readonly firstCursor: string;
  fetchBatch(cursor: string): Promise<LegacyRow[]>;
  save(row: LegacyRow, reference: Reference): Promise<void>;
  clear(row: LegacyRow): Promise<void>;
};

function productImagesAdapter(database: Database): TableAdapter {
  return {
    area: 'images',
    firstCursor: FIRST_UUID,
    async fetchBatch(cursor) {
      const rows = await database.select().from(productImages).where(and(isNotNull(productImages.bytes), gt(productImages.id, cursor))).orderBy(asc(productImages.id)).limit(BATCH_SIZE);
      return rows.flatMap((row) => (row.bytes ? [{ cursor: row.id, tenantId: row.tenantId, mime: row.mime, bytes: row.bytes, objectKey: row.objectKey }] : []));
    },
    async save(row, reference) {
      await database.update(productImages).set(reference).where(eq(productImages.id, row.cursor));
    },
    async clear(row) {
      await database.update(productImages).set({ bytes: null }).where(eq(productImages.id, row.cursor));
    },
  };
}

function whatsappMediaAdapter(database: Database): TableAdapter {
  return {
    area: 'whatsapp',
    firstCursor: '',
    async fetchBatch(cursor) {
      const rows = await database.select().from(whatsappMediaObjects).where(and(isNotNull(whatsappMediaObjects.bytes), gt(whatsappMediaObjects.key, cursor))).orderBy(asc(whatsappMediaObjects.key)).limit(BATCH_SIZE);
      return rows.flatMap((row) => (row.bytes ? [{ cursor: row.key, tenantId: row.tenantId, mime: row.mimeType, bytes: row.bytes, objectKey: row.objectKey }] : []));
    },
    async save(row, reference) {
      await database.update(whatsappMediaObjects).set({ objectKey: reference.objectKey, sha256: reference.sha256 }).where(eq(whatsappMediaObjects.key, row.cursor));
    },
    async clear(row) {
      await database.update(whatsappMediaObjects).set({ bytes: null }).where(eq(whatsappMediaObjects.key, row.cursor));
    },
  };
}

async function readVerified(params: { readonly storage: ObjectStorage; readonly objectKey: string; readonly digest: string }): Promise<boolean> {
  const stored = await params.storage.get(params.objectKey);
  return stored !== undefined && sha256Hex(stored) === params.digest;
}

// Copy: upload, read back and compare sha256; only then does the row get its reference. Clear (separate run): the bucket copy is
// read and hashed again before the bytea is nulled. Rows that already have a reference are never uploaded twice.
async function processRow(params: { readonly adapter: TableAdapter; readonly storage: ObjectStorage; readonly row: LegacyRow; readonly shouldClearBytes: boolean; readonly report: TableReport }): Promise<void> {
  const { adapter, storage, row, report } = params;
  const digest = sha256Hex(row.bytes);
  let objectKey = row.objectKey;
  if (objectKey === null) {
    objectKey = buildObjectKey({ tenantId: row.tenantId, area: adapter.area });
    await storage.put({ key: objectKey, bytes: row.bytes, contentType: row.mime });
    if (!(await readVerified({ storage, objectKey, digest }))) throw new Error('Verification failed after upload');
    await adapter.save(row, { objectKey, sha256: digest, sizeBytes: row.bytes.byteLength });
    report.copied += 1;
  } else {
    report.alreadyCopied += 1;
  }
  if (!params.shouldClearBytes) return;
  if (!(await readVerified({ storage, objectKey, digest }))) throw new Error('Bucket copy does not match the stored bytes');
  await adapter.clear(row);
  report.cleared += 1;
}

async function runTable(params: MediaToBucketParams & { readonly adapter: TableAdapter }): Promise<TableReport> {
  const report: TableReport = { copied: 0, alreadyCopied: 0, cleared: 0, failed: 0 };
  let cursor = params.adapter.firstCursor;
  for (;;) {
    const rows = await params.adapter.fetchBatch(cursor);
    const last = rows.at(-1);
    if (!last) return report;
    for (const row of rows) {
      await processRow({ adapter: params.adapter, storage: params.storage, row, shouldClearBytes: params.shouldClearBytes, report }).catch((error: unknown) => {
        report.failed += 1;
        // The reason only (never the bytes or the key): a rerun retries the row, the operator needs to know why it failed.
        console.error(`falha ao copiar (${params.adapter.area}): ${error instanceof Error ? error.message : 'erro desconhecido'}`);
      });
    }
    cursor = last.cursor;
  }
}

export async function migrateMediaToBucket(params: MediaToBucketParams): Promise<MediaToBucketReport> {
  const productImagesReport = await runTable({ ...params, adapter: productImagesAdapter(params.database) });
  const whatsappMediaReport = await runTable({ ...params, adapter: whatsappMediaAdapter(params.database) });
  return { productImages: productImagesReport, whatsappMedia: whatsappMediaReport };
}
