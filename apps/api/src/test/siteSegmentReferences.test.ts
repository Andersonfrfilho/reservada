// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { DatabaseMediaVersionsStore } from '@/modules/media/mediaVersions.store';
import { SitePhotosService } from '@/modules/media/sitePhotos.service';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { entityTranslations } from '@/infra/database/schema/translations';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildPng } from './imageFixtures';
import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const ACTOR_ID = '00000000-0000-4000-8000-0000000000aa';
let context: TestContext;
let token: string;
let ownPackageId = '';
let foreignPackageId = '';
let ownImageId = '';
let foreignImageId = '';

const segment = (overrides: Record<string, unknown> = {}) => ({ id: randomUUID(), slug: 'casamentos', isEnabled: true, title: 'Casamentos', packageIds: [], ...overrides });
// The Site form always sends the required blocks (social links, notice); the segments are what these tests vary.
async function save(segments: unknown[]) {
  const current = dataOf<{ socialLinks: unknown; announcement: unknown }>((await context.request({ method: 'GET', path: '/v1/settings/site', token })).body);
  return context.request({ method: 'PUT', path: '/v1/settings/site', token, body: { socialLinks: current.socialLinks, announcement: current.announcement, segments } });
}
const input = (name: string) => ({ category: 'event' as const, name, priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 90, isPaused: false });

beforeAll(async () => {
  context = await createTestContext();
  token = await context.loginAsOwner();
  const tenants = new TenantsService(database);
  const own = await tenants.findBySlug(environment.DEFAULT_TENANT_SLUG);
  const foreign = await tenants.create(buildExtraTenantParams('outra-empresa-segmentos'));
  const packages = new PackagesService(createReservadaCatalogModule(database));
  ownPackageId = (await packages.create({ tenantId: own.id, input: input('Salão próprio') })).id;
  foreignPackageId = (await packages.create({ tenantId: foreign.id, input: input('Salão alheio') })).id;
  const media = new DatabaseTenantMediaStore(database);
  ownImageId = (await media.save({ tenantId: own.id, bytes: buildPng({ width: 8, height: 8 }) })).id;
  foreignImageId = (await media.save({ tenantId: foreign.id, bytes: buildPng({ width: 8, height: 8, marker: 3 }) })).id;
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('segment references are checked against the company on save', () => {
  test('a package id that does not exist is a 400 on that segment field', async () => {
    const response = await save([segment({ packageIds: [randomUUID()] })]);
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('segments.0.packageIds');
  });

  test('a package id of another company is refused the same way (BOLA)', async () => {
    const response = await save([segment({ packageIds: [ownPackageId, foreignPackageId] })]);
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('segments.0.packageIds');
  });

  test('a photo that does not exist, or belongs to another company, is a 400 on imageId', async () => {
    for (const imageId of [randomUUID(), foreignImageId]) {
      const response = await save([segment({ slug: 'a-primeira' }), segment({ id: randomUUID(), slug: 'corporativo', imageId })]);
      expect(response.status).toBe(400);
      expect(JSON.stringify(response.body)).toContain('segments.1.imageId');
    }
  });

  test('own package and own photo are saved, and nothing of the refused saves was written', async () => {
    const response = await save([segment({ packageIds: [ownPackageId], imageId: ownImageId })]);
    expect(response.status).toBe(200);
    const stored = dataOf<{ segments: { packageIds: string[]; imageId?: string }[] }>(response.body).segments;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ packageIds: [ownPackageId], imageId: ownImageId });
  });
});

// What the visitor and the crawler get: only the packages that still exist, translations anchored on the segment id.
describe('segments seen by the public', () => {
  let tenantId = '';
  let pausedPackageId = '';
  const publicSite = async (lang?: string) => dataOf<{ segments: { id: string; title: string; packageIds: string[] }[] }>((await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/site${lang ? `?lang=${lang}` : ''}` })).body);
  const translate = (segmentId: string, title: string) => context.request({ method: 'PUT', path: `/v1/translations/segment/${segmentId}/en`, token, body: { fields: { title } } });

  beforeAll(async () => {
    const tenants = new TenantsService(database);
    tenantId = (await tenants.findBySlug(environment.DEFAULT_TENANT_SLUG)).id;
    const packages = new PackagesService(createReservadaCatalogModule(database));
    pausedPackageId = (await packages.create({ tenantId, input: { ...input('Salão pausado'), isPaused: true } })).id;
  }, HOOK_TIMEOUT_MILLISECONDS);

  test('a translation follows the segment id when another one is off, reordered or removed', async () => {
    const wedding = segment({ slug: 'casamentos', title: 'Casamentos', isEnabled: false, packageIds: [ownPackageId] });
    const corporate = segment({ slug: 'corporativo', title: 'Corporativo', isEnabled: true, packageIds: [ownPackageId] });
    expect((await save([wedding, corporate])).status).toBe(200);
    expect((await translate(wedding.id, 'Weddings')).status).toBe(200);
    expect((await translate(corporate.id, 'Corporate')).status).toBe(200);
    // [0] is off and filtered out of the public list: the shown segment keeps ITS translation, not the one at its old position.
    expect((await publicSite('en')).segments.map((item) => item.title)).toEqual(['Corporate']);
    expect((await save([corporate, { ...wedding, isEnabled: true }])).status).toBe(200);
    expect((await publicSite('en')).segments.map((item) => item.title)).toEqual(['Corporate', 'Weddings']);
    expect((await save([{ ...wedding, isEnabled: true }])).status).toBe(200);
    expect((await publicSite('en')).segments.map((item) => item.title)).toEqual(['Weddings']);
    expect((await publicSite()).segments.map((item) => item.title)).toEqual(['Casamentos']);
  });

  test('the public payload lists only packages that are active today', async () => {
    const hall = segment({ slug: 'festas', title: 'Festas', packageIds: [ownPackageId, pausedPackageId] });
    expect((await save([hall])).status).toBe(200);
    expect((await publicSite()).segments[0]?.packageIds).toEqual([ownPackageId]);
  });

  test('a package that vanished from the catalog does not block saving the Site form; a new unknown id still does', async () => {
    const tenants = context.application.services.tenantsService;
    const gone = randomUUID();
    const hall = segment({ slug: 'eventos-especiais', title: 'Eventos', packageIds: [ownPackageId] });
    await tenants.mutateSiteSettings({ tenantId, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, segments: [{ ...hall, intro: '', seoTitle: '', seoDescription: '', packageIds: [ownPackageId, gone] }] }) });
    const saved = await save([{ ...hall, title: 'Eventos 2', packageIds: [ownPackageId, gone] }]);
    expect(saved.status).toBe(200);
    expect(dataOf<{ segments: { title: string; packageIds: string[] }[] }>(saved.body).segments[0]).toMatchObject({ title: 'Eventos 2', packageIds: [ownPackageId] });
    const refused = await save([{ ...hall, packageIds: [ownPackageId, randomUUID()] }]);
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('segments.0.packageIds');
  });

  test('a photo deleted in Site > Fotos is cleared from the segments and the Site form still saves', async () => {
    const photosService = new SitePhotosService(context.application.services.tenantsService, new DatabaseTenantMediaStore(database), new DatabaseMediaVersionsStore(database));
    const photoId = (await photosService.add({ tenantId, actorId: ACTOR_ID, ip: 'test', kind: 'gallery', bytes: buildPng({ width: 8, height: 8, marker: 9 }) })).gallery.at(-1)?.id ?? '';
    const withPhoto = segment({ slug: 'com-foto', title: 'Com foto', packageIds: [ownPackageId], imageId: photoId });
    expect((await save([withPhoto])).status).toBe(200);
    await photosService.remove({ tenantId, actorId: ACTOR_ID, ip: 'test', kind: 'gallery', mediaId: photoId });
    const stored = (await context.application.services.tenantsService.findById(tenantId)).siteSettings.segments?.[0];
    expect(stored?.imageId).toBeUndefined();
    expect(stored?.slug).toBe('com-foto');
  });

  test('the panel still sending an orphan imageId the segment already stored is dropped; a NEW missing or foreign one stays a 400', async () => {
    const tenants = context.application.services.tenantsService;
    const orphan = randomUUID();
    const hall = segment({ slug: 'orfa', title: 'Órfã', packageIds: [ownPackageId] });
    await tenants.mutateSiteSettings({ tenantId, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, segments: [{ ...hall, intro: '', seoTitle: '', seoDescription: '', imageId: orphan }] }) });
    const saved = await save([{ ...hall, imageId: orphan }]);
    expect(saved.status).toBe(200);
    expect(dataOf<{ segments: { imageId?: string }[] }>(saved.body).segments[0]?.imageId).toBeUndefined();
    expect((await save([{ ...hall, imageId: randomUUID() }])).status).toBe(400);
    const foreign = await save([{ ...hall, imageId: foreignImageId }]);
    expect(foreign.status).toBe(400);
    expect(JSON.stringify(foreign.body)).toContain('segments.0.imageId');
  });

  test('the translations of a segment taken out of the list are deleted with it', async () => {
    const gone = segment({ slug: 'vai-sumir', title: 'Vai sumir', packageIds: [ownPackageId] });
    const stays = segment({ slug: 'fica', title: 'Fica', packageIds: [ownPackageId] });
    expect((await save([gone, stays])).status).toBe(200);
    for (const item of [gone, stays]) expect((await context.request({ method: 'PUT', path: `/v1/translations/segment/${item.id}/en`, token, body: { fields: { title: `EN ${item.title}` } } })).status).toBe(200);
    expect((await save([stays])).status).toBe(200);
    const rows = await database.select().from(entityTranslations).where(and(eq(entityTranslations.tenantId, tenantId), eq(entityTranslations.entityType, 'segment')));
    expect(rows.map((row) => row.entityKey)).toEqual([stays.id]);
  });
});
