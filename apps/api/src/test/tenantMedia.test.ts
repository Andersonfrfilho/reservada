// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { MAXIMUM_IMAGE_PIXELS, MAXIMUM_IMAGE_SIDE } from '@/modules/media/imageDimensions';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { MAXIMUM_BRAND_ELEMENTS, sanitizeSvg } from '@/modules/media/svgSafety';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildJpeg, buildPng, buildWebp } from './imageFixtures';
import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PNG = buildPng({ width: 10, height: 10 });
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
}, HOOK_TIMEOUT_MILLISECONDS);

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

describe('dimensões das imagens', () => {
  const ACCEPTED = [
    ['PNG', buildPng({ width: 4096, height: 3906 })],
    ['PNG no limite exato de 4096 × 4096', buildPng({ width: 4096, height: 4096 })],
    ['JPEG', buildJpeg({ width: 800, height: 600 })],
    ['WebP VP8X', buildWebp({ kind: 'VP8X', width: 1024, height: 768 })],
    ['WebP VP8L', buildWebp({ kind: 'VP8L', width: 1024, height: 768 })],
    ['WebP VP8', buildWebp({ kind: 'VP8 ', width: 1024, height: 768 })],
  ] as const;
  const REFUSED = [
    ['PNG com cabeçalho forjado gigante', buildPng({ width: 65_535, height: 65_535 })],
    ['PNG de 4 bilhões de pixels de lado', buildPng({ width: 4_000_000_000, height: 1 })],
    ['PNG com um lado acima de 4096', buildPng({ width: 4097, height: 10 })],
    ['PNG de 4097 × 4096', buildPng({ width: 4097, height: 4096 })],
    ['PNG de 4096 × 4097', buildPng({ width: 4096, height: 4097 })],
    ['JPEG gigante', buildJpeg({ width: 60_000, height: 60_000 })],
    ['WebP VP8X gigante', buildWebp({ kind: 'VP8X', width: 16_000_000, height: 16_000_000 })],
    ['WebP VP8L gigante', buildWebp({ kind: 'VP8L', width: 16_384, height: 16_384 })],
    ['WebP VP8 gigante', buildWebp({ kind: 'VP8 ', width: 16_383, height: 16_383 })],
    ['PNG de largura zero', buildPng({ width: 0, height: 10 })],
  ] as const;

  for (const [name, bytes] of ACCEPTED) {
    test(`aceita ${name} dentro do limite`, async () => {
      await expect(store.save({ tenantId, bytes })).resolves.toHaveProperty('id');
    });
  }

  for (const [name, bytes] of REFUSED) {
    test(`recusa ${name}`, async () => {
      await expect(store.save({ tenantId, bytes })).rejects.toThrow();
    });
  }

  test('a recusa por dimensão é um erro de domínio claro (413)', async () => {
    const error = await store.save({ tenantId, bytes: buildPng({ width: 65_535, height: 65_535 }) }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'IMAGE_DIMENSIONS_NOT_ALLOWED', status: 413 });
  });

  test('a mensagem de recusa diz o limite que de fato vale (4096 × 4096, o limite exato é aceito)', async () => {
    const error = await store.save({ tenantId, bytes: buildPng({ width: 4097, height: 1 }) }).catch((caught: unknown) => caught);
    expect((error as Error).message).toContain('4096 × 4096 pixels (16.8 megapixels)');
    expect(MAXIMUM_IMAGE_PIXELS).toBe(MAXIMUM_IMAGE_SIDE * MAXIMUM_IMAGE_SIDE);
  });

  test('cabeçalho que não dá para ler é recusado, não aceito às cegas', async () => {
    await expect(store.save({ tenantId, bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]) })).rejects.toThrow();
  });
});


describe('limite de elementos do SVG de marca', () => {
  const svgWith = (count: number): Uint8Array => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${'<rect width="1" height="1"/>'.repeat(count - 1)}</svg>`);

  test('a marca aceita até 500 elementos e recusa 501', async () => {
    expect(MAXIMUM_BRAND_ELEMENTS).toBe(500);
    await expect(store.save({ tenantId, bytes: svgWith(500), allowVector: true })).resolves.toHaveProperty('id');
    await expect(store.save({ tenantId, bytes: svgWith(501), allowVector: true })).rejects.toMatchObject({ code: 'BRAND_IMAGE_NOT_ALLOWED', status: 415 });
  });

  test('o teto geral do validador continua maior para outros usos', () => {
    expect(sanitizeSvg(svgWith(501))).toBeDefined();
    expect(sanitizeSvg(svgWith(5_000))).toBeDefined();
    expect(sanitizeSvg(svgWith(5_001))).toBeUndefined();
  });
});
