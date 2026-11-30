// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { whatsappMediaObjects } from '@/infra/database/schema/whatsappMedia';
import { migrateMediaToBucket } from '@/infra/storage/mediaToBucket';
import { MemoryObjectStorage } from '@/infra/storage/memoryObjectStorage';
import { sha256Hex } from '@/infra/storage/objectKey';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { PostgresMediaStorage } from '@/modules/whatsapp/postgresMediaStorage';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildPng } from './imageFixtures';
import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const PNG = Buffer.from(buildPng({ width: 12, height: 12 }));
const DOCUMENT = Buffer.from('contrato de teste');

let context: TestContext;
let tenantId: string;
let imageId: string;
let mediaKey: string;

class CorruptingStorage extends MemoryObjectStorage {
  override async get(key: string): Promise<Buffer | undefined> {
    return (await super.get(key)) ? Buffer.from('corrompido') : undefined;
  }
}

beforeAll(async () => {
  context = await createTestContext();
  tenantId = (await new TenantsService(database).findBySlug(environment.DEFAULT_TENANT_SLUG)).id;
  mediaKey = `meta-whatsapp/${tenantId}/media-to-bucket-test`;
  const [image] = await database.insert(productImages).values({ tenantId, mime: 'image/png', bytes: PNG }).returning({ id: productImages.id });
  imageId = image?.id ?? '';
  await database.insert(whatsappMediaObjects).values({ key: mediaKey, tenantId, mimeType: 'application/pdf', sizeBytes: DOCUMENT.byteLength, bytes: DOCUMENT });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(productImages).where(inArray(productImages.id, [imageId]));
  await database.delete(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, mediaKey));
  await context.stop();
});

describe('migração dos arquivos para o bucket', () => {
  test('uma verificação que falha deixa a linha intacta e conta a falha', async () => {
    const report = await migrateMediaToBucket({ database, storage: new CorruptingStorage(), shouldClearBytes: false });
    expect(report.productImages.failed).toBeGreaterThanOrEqual(1);
    expect(report.whatsappMedia.failed).toBe(1);
    const [row] = await database.select().from(productImages).where(eq(productImages.id, imageId));
    expect(row?.objectKey).toBeNull();
    expect(row?.bytes).not.toBeNull();
  });

  test('copia com o mesmo conteúdo e sha256, é idempotente e só limpa o bytea na segunda passada', async () => {
    const storage = new MemoryObjectStorage();
    const first = await migrateMediaToBucket({ database, storage, shouldClearBytes: false });
    expect(first.productImages.copied).toBeGreaterThanOrEqual(1);
    expect(first.whatsappMedia.copied).toBe(1);
    const [image] = await database.select().from(productImages).where(eq(productImages.id, imageId));
    expect(image?.sha256).toBe(sha256Hex(PNG));
    expect(image?.sizeBytes).toBe(PNG.byteLength);
    expect(image?.bytes).not.toBeNull();
    expect((await storage.get(image?.objectKey ?? ''))?.equals(PNG)).toBe(true);

    const again = await migrateMediaToBucket({ database, storage, shouldClearBytes: false });
    expect(again.productImages.copied).toBe(0);
    expect(again.whatsappMedia.copied).toBe(0);
    expect(again.whatsappMedia.alreadyCopied).toBe(1);

    const cleared = await migrateMediaToBucket({ database, storage, shouldClearBytes: true });
    expect(cleared.productImages.cleared).toBeGreaterThanOrEqual(1);
    expect(cleared.whatsappMedia.cleared).toBe(1);
    expect(cleared.productImages.failed + cleared.whatsappMedia.failed).toBe(0);
    const [after] = await database.select().from(productImages).where(eq(productImages.id, imageId));
    expect(after?.bytes).toBeNull();
    expect((await new DatabaseTenantMediaStore(database, storage).find({ tenantId, mediaId: imageId }))?.bytes.equals(PNG)).toBe(true);
    const media = new PostgresMediaStorage(database, 'segredo-de-teste', Date.now, storage);
    expect((await media.getObject(mediaKey)).equals(DOCUMENT)).toBe(true);

    const idle = await migrateMediaToBucket({ database, storage, shouldClearBytes: true });
    expect(idle.productImages.cleared + idle.whatsappMedia.cleared + idle.productImages.copied + idle.whatsappMedia.copied).toBe(0);
  });
});
