// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
let context: TestContext;
let store: DatabaseTenantMediaStore;
let tenantId: string;
let otherSlug: string;

type MediaResponse = { status: number; headers: Headers };

async function fetchMedia(params: { readonly slug: string; readonly id: string; readonly headers?: Record<string, string> }): Promise<MediaResponse> {
  const response = await context.application.router.handle(new Request(`http://localhost/v1/public/${params.slug}/media/${params.id}`, { headers: params.headers }), 'ip');
  return { status: response?.status ?? 0, headers: response?.headers ?? new Headers() };
}

async function createOtherTenant(): Promise<{ id: string; slug: string }> {
  const slug = 'empresa-vizinha';
  const tenant = await new TenantsService(database).create({
    slug, name: 'Empresa Vizinha', timezone: 'America/Sao_Paulo', businessHours: [],
    siteSettings: { socialLinks: {}, metaPixelId: '', googleTagId: '', announcement: {
      isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '', startsOn: '', endsOn: '' } },
  });
  return { id: tenant.id, slug };
}

beforeAll(async () => {
  context = await createTestContext();
  store = new DatabaseTenantMediaStore(database);
  tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
  otherSlug = (await createOtherTenant()).slug;
});

afterAll(async () => {
  await context.stop();
});

describe('mídia pública da empresa', () => {
  test('serve a imagem com cache, ETag, nosniff e o tipo detectado pelos bytes', async () => {
    const { id } = await store.save({ tenantId, bytes: PNG });
    const response = await fetchMedia({ slug: SLUG, id });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toContain('max-age=');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/);
  });

  test('responde 304 quando o ETag confere', async () => {
    const { id } = await store.save({ tenantId, bytes: PNG });
    const first = await fetchMedia({ slug: SLUG, id });
    const etag = first.headers.get('etag') ?? '';
    const second = await fetchMedia({ slug: SLUG, id, headers: { 'if-none-match': etag } });
    expect(second.status).toBe(304);
  });

  test('mídia de outra empresa é 404, mesmo com o slug certo da outra', async () => {
    const { id } = await store.save({ tenantId, bytes: PNG });
    expect((await fetchMedia({ slug: otherSlug, id })).status).toBe(404);
    expect((await fetchMedia({ slug: 'nao-existe', id })).status).toBe(404);
  });

  test('arquivo que não é imagem é recusado no armazenamento', async () => {
    await expect(store.save({ tenantId, bytes: new TextEncoder().encode('<html>oi</html>') })).rejects.toThrow();
  });

  test('remover apaga só da própria empresa', async () => {
    const { id } = await store.save({ tenantId, bytes: PNG });
    const other = await new TenantsService(database).findBySlug(otherSlug);
    await store.remove({ tenantId: other.id, mediaId: id });
    expect((await fetchMedia({ slug: SLUG, id })).status).toBe(200);
    await store.remove({ tenantId, mediaId: id });
    expect((await fetchMedia({ slug: SLUG, id })).status).toBe(404);
  });
});
