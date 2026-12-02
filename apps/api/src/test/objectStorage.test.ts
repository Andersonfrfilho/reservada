// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';

import { environment, parseEnvironment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { whatsappMediaObjects } from '@/infra/database/schema/whatsappMedia';
import { createObjectStorage } from '@/infra/storage/createObjectStorage';
import { LocalDirectoryObjectStorage } from '@/infra/storage/localDirectoryObjectStorage';
import { MemoryObjectStorage } from '@/infra/storage/memoryObjectStorage';
import { sha256Hex } from '@/infra/storage/objectKey';
import { S3ObjectStorage } from '@/infra/storage/s3ObjectStorage';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { PostgresMediaStorage } from '@/modules/whatsapp/postgresMediaStorage';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildPng } from './imageFixtures';
import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const PNG = buildPng({ width: 10, height: 10 });
const BUCKET = { BUCKET_NAME: 'bucket', BUCKET_ENDPOINT: 'https://storage.example.com', BUCKET_REGION: 'auto', BUCKET_ACCESS_KEY_ID: 'id', BUCKET_SECRET_ACCESS_KEY: 'secret' };
const NO_BUCKET = { BUCKET_NAME: undefined, BUCKET_ENDPOINT: undefined, BUCKET_REGION: undefined, BUCKET_ACCESS_KEY_ID: undefined, BUCKET_SECRET_ACCESS_KEY: undefined };

let context: TestContext;
let tenantId: string;
const createdImageIds: string[] = [];
const createdMediaKeys: string[] = [];

beforeAll(async () => {
  context = await createTestContext();
  tenantId = (await new TenantsService(database).findBySlug(environment.DEFAULT_TENANT_SLUG)).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  if (createdImageIds.length > 0) await database.delete(productImages).where(inArray(productImages.id, createdImageIds));
  if (createdMediaKeys.length > 0) await database.delete(whatsappMediaObjects).where(inArray(whatsappMediaObjects.key, createdMediaKeys));
  await context.stop();
});

describe('seleção do adaptador de armazenamento', () => {
  test('com as variáveis do bucket usa o S3; sem elas, memória em teste e pasta local em desenvolvimento', () => {
    expect(createObjectStorage({ NODE_ENV: 'production', ...BUCKET })).toBeInstanceOf(S3ObjectStorage);
    expect(createObjectStorage({ NODE_ENV: 'test', ...NO_BUCKET })).toBeInstanceOf(MemoryObjectStorage);
    expect(createObjectStorage({ NODE_ENV: 'development', ...NO_BUCKET })).toBeInstanceOf(LocalDirectoryObjectStorage);
  });

  test('em produção sem bucket não existe fallback: nem o adaptador nem o ambiente sobem', () => {
    expect(() => createObjectStorage({ NODE_ENV: 'production', ...NO_BUCKET })).toThrow();
    const production = {
      NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@localhost:5442/x', JWT_SECRET: 'x'.repeat(32), GUEST_IDENTITY_PEPPER: 'p'.repeat(32),
      SECRET_ENVELOPE_KEY: Buffer.alloc(32, 7).toString('base64'), PUBLIC_BASE_URL: 'https://a.example.com', PANEL_ORIGIN: 'https://a.example.com',
      SITE_ORIGIN: 'https://a.example.com', WHATSAPP_MODE: 'meta', META_APP_SECRET: 's', META_VERIFY_TOKEN: 'v', META_ACCESS_TOKEN: 't', META_PHONE_NUMBER_ID: '1', DEFAULT_TENANT_SLUG: 'a', TRUSTED_PROXY_HEADER: 'x-real-ip',
    };
    expect(() => parseEnvironment(production)).toThrow('BUCKET_NAME');
    expect(parseEnvironment({ ...production, ...BUCKET }).BUCKET_NAME).toBe('bucket');
  });

  test('a descrição do destino não traz credencial', () => {
    const description = new S3ObjectStorage({ bucket: 'bucket', endpoint: 'https://storage.example.com', region: 'auto', accessKeyId: 'id', secretAccessKey: 'secret' }).describe();
    expect(description).toContain('storage.example.com');
    expect(description).not.toContain('secret');
  });
});

describe('fotos e marca pela porta', () => {
  test('grava o arquivo no armazenamento e só a referência no banco; lê e remove por ele', async () => {
    const storage = new MemoryObjectStorage();
    const store = new DatabaseTenantMediaStore(database, storage);
    const { id } = await store.save({ tenantId, bytes: PNG });
    createdImageIds.push(id);
    const [row] = await database.select().from(productImages).where(eq(productImages.id, id));
    expect(row?.bytes).toBeNull();
    expect(row?.sha256).toBe(sha256Hex(PNG));
    expect(row?.sizeBytes).toBe(PNG.byteLength);
    expect(row?.objectKey?.startsWith(`tenants/${tenantId}/images/`)).toBe(true);
    expect((await store.find({ tenantId, mediaId: id }))?.bytes.equals(Buffer.from(PNG))).toBe(true);
    expect(await store.find({ tenantId: '00000000-0000-4000-8000-000000000001', mediaId: id })).toBeUndefined();
    await store.remove({ tenantId, mediaId: id });
    expect(await storage.get(row?.objectKey ?? '')).toBeUndefined();
    expect(await store.find({ tenantId, mediaId: id })).toBeUndefined();
  });

  test('linha antiga só com bytea continua legível', async () => {
    const [legacy] = await database.insert(productImages).values({ tenantId, mime: 'image/png', bytes: Buffer.from(PNG) }).returning({ id: productImages.id });
    createdImageIds.push(legacy?.id ?? '');
    const found = await new DatabaseTenantMediaStore(database, new MemoryObjectStorage()).find({ tenantId, mediaId: legacy?.id ?? '' });
    expect(found?.mime).toBe('image/png');
    expect(found?.bytes.equals(Buffer.from(PNG))).toBe(true);
  });
});

describe('arquivos do WhatsApp pela porta', () => {
  const KEY = () => `meta-whatsapp/${tenantId}/object-storage-test`;

  test('upload grava no armazenamento, find/getObject leem de lá e delete remove os dois', async () => {
    const storage = new MemoryObjectStorage();
    const media = new PostgresMediaStorage(database, 'segredo-de-teste', Date.now, storage);
    createdMediaKeys.push(KEY());
    const buffer = Buffer.from('conteudo do arquivo');
    await media.upload({ buffer, mimeType: 'text/plain', key: KEY() });
    const [row] = await database.select().from(whatsappMediaObjects).where(eq(whatsappMediaObjects.key, KEY()));
    expect(row?.bytes).toBeNull();
    expect(row?.sha256).toBe(sha256Hex(buffer));
    expect(row?.objectKey).not.toContain('object-storage-test');
    expect((await media.getObject(KEY())).equals(buffer)).toBe(true);
    expect((await media.find(KEY()))?.mimeType).toBe('text/plain');
    await media.delete(KEY());
    expect(await storage.get(row?.objectKey ?? '')).toBeUndefined();
    expect(await media.find(KEY())).toBeUndefined();
  });

  test('linha antiga só com bytea continua legível', async () => {
    const legacyKey = `${KEY()}-legacy`;
    createdMediaKeys.push(legacyKey);
    const bytes = Buffer.from('arquivo antigo');
    await database.insert(whatsappMediaObjects).values({ key: legacyKey, tenantId, mimeType: 'text/plain', sizeBytes: bytes.byteLength, bytes });
    const media = new PostgresMediaStorage(database, 'segredo-de-teste', Date.now, new MemoryObjectStorage());
    expect((await media.getObject(legacyKey)).equals(bytes)).toBe(true);
  });
});
