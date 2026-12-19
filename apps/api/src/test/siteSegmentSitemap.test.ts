// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let token: string;

const input = (name: string, isPaused = false) => ({ category: 'event' as const, name, priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 90, isPaused });
const segment = (overrides: Record<string, unknown>) => ({ id: randomUUID(), isEnabled: true, packageIds: [], ...overrides });

// The sitemap is only served in production, so this context runs as production: it exercises the real handler wired in app.ts.
beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { APP_ENV: 'production' } });
  token = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

test('the real sitemap lists only segments that are on and have an active package of THIS deploy tenant', async () => {
  const tenants = new TenantsService(database);
  const own = await tenants.findBySlug(environment.DEFAULT_TENANT_SLUG);
  const foreign = await tenants.create(buildExtraTenantParams('outra-empresa-mapa'));
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const active = (await packages.create({ tenantId: own.id, input: input('Salão ativo') })).id;
  const paused = (await packages.create({ tenantId: own.id, input: input('Salão pausado', true) })).id;
  const current = dataOf<{ socialLinks: unknown; announcement: unknown }>((await context.request({ method: 'GET', path: '/v1/settings/site', token })).body);
  const segments = [
    segment({ slug: 'no-mapa', title: 'No mapa', packageIds: [active] }),
    segment({ slug: 'desligado', title: 'Desligado', isEnabled: false, packageIds: [active] }),
    segment({ slug: 'so-pausado', title: 'Só pausado', packageIds: [paused] }),
  ];
  expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token, body: { socialLinks: current.socialLinks, announcement: current.announcement, segments } })).status).toBe(200);
  // Another company's segments never show up in this deploy's sitemap.
  await tenants.mutateSiteSettings({ tenantId: foreign.id, actorId: undefined, ip: 'test', mutate: async (settings) => ({ ...settings, segments: [{ ...segment({ slug: 'de-outra-empresa', title: 'Alheio' }), intro: '', seoTitle: '', seoDescription: '', packageIds: [active] } as never] }) });
  const response = await context.application.handleSitemap(new Request(`${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}${environment.SITE_BASE_PATH === '/' ? '' : environment.SITE_BASE_PATH}/sitemap.xml`));
  expect(response?.status).toBe(200);
  const xml = (await response?.text()) ?? '';
  expect(xml).toContain('/no-mapa');
  expect(xml).not.toContain('/desligado');
  expect(xml).not.toContain('/so-pausado');
  expect(xml).not.toContain('/de-outra-empresa');
});
