// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { EXAMPLE_TENANT_PACK_DIRECTORY } from '@/infra/database/seed';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { readTenantPack } from '@/modules/tenantPack/tenantPack.reader';
import { ENTITY_KINDS } from '@/modules/tenantPack/tenantPack.types';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext({ keepPackTableSlots: true });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('T3.2 example pack (Pousada Exemplo)', () => {
  test('is a valid tenant-pack/v1 with the content the product shows off', async () => {
    const pack = await readTenantPack({ directory: EXAMPLE_TENANT_PACK_DIRECTORY, publicBaseUrl: environment.PUBLIC_BASE_URL });
    expect(pack.tenant.slug).toBe(environment.DEFAULT_TENANT_SLUG);
    expect(pack.packages.length).toBeGreaterThanOrEqual(4);
    expect(pack.packages.length).toBeLessThanOrEqual(6);
    expect(pack.menuItems.length).toBeGreaterThanOrEqual(10);
    expect(pack.faq.length).toBeGreaterThan(0);
    expect(pack.quickReplies.length).toBeGreaterThan(0);
    expect(pack.tenant.units[0]?.name).toBe('Unidade Principal');
    expect(pack.images.size).toBeGreaterThanOrEqual(8);
    expect(pack.news.length).toBeGreaterThanOrEqual(4);
    expect(pack.news.every((post) => post.status === 'published' && post.coverFile && post.tags.length > 0)).toBe(true);
  });

  test('the seeded company comes from the pack: public site has its identity, brand and photos', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/site` });
    const site = dataOf<{ name: string; photos: { hero: string[]; gallery: string[] }; brand: { logoUrl: string | null } }>(response.body);
    expect(site.name).toBe('Pousada Exemplo');
    expect(site).toMatchObject({
      restaurant: { openToVisitors: true }, stay: { checkIn: '14h', checkOut: '11h' }, eventSpace: { hours: expect.stringContaining('Reuniões') },
    });
    expect((site as unknown as { values: unknown[] }).values).toHaveLength(3);
    expect((site as unknown as { heroHighlights: unknown[] }).heroHighlights).toHaveLength(3);
    expect(site.photos.hero).toHaveLength(1);
    expect(site.photos.gallery).toHaveLength(4);
    expect(site.brand.logoUrl).toMatch(/\/media\//);
  });

  test('the demo posts are public and listed on the news endpoint', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/content/public/posts' });
    const posts = dataOf<{ slug: string; coverImageUrl: string | null }[]>(response.body);
    expect(posts.length).toBeGreaterThanOrEqual(4);
    expect(posts.every((post) => post.coverImageUrl)).toBe(true);
  });

  test('importing it again changes nothing', async () => {
    const importer = await createTenantPackImporter({ database, environment });
    const { report } = await importer.import({ directory: EXAMPLE_TENANT_PACK_DIRECTORY, isDryRun: false });
    for (const kind of ENTITY_KINDS) expect({ kind, ...report[kind], created: report[kind].created, updated: report[kind].updated }).toMatchObject({ created: 0, updated: 0 });
  });
});
