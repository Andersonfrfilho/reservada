// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { EXAMPLE_TENANT_PACK_DIRECTORY } from '@/infra/database/seed';
import { createSitemapHandler } from '@/modules/content/sitemap';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
let context: TestContext;
let ownerToken: string;

type PostView = { id: string; slug: string; shortId: string; status: string };

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function createPost(title: string): Promise<PostView> {
  const created = await context.request({ method: 'POST', path: '/v1/content/posts', token: ownerToken, body: { title, body: 'Texto **do** post.' } });
  expect(created.status).toBe(201);
  return dataOf<PostView>(created.body);
}

async function publicSlugs(): Promise<string[]> {
  const list = await context.request({ method: 'GET', path: '/v1/content/public/posts' });
  expect(list.status).toBe(200);
  return dataOf<PostView[]>(list.body).map((post) => post.slug);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('T2b.5 news (content-module)', () => {
  test('a draft is not public until published, and leaves again when unpublished', async () => {
    const post = await createPost('Rascunho de teste');
    expect(post.status).toBe('draft');
    expect(await publicSlugs()).not.toContain(post.slug);
    expect((await context.request({ method: 'GET', path: `/v1/content/public/posts/${post.slug}` })).status).toBe(404);

    expect((await context.request({ method: 'POST', path: `/v1/content/posts/${post.id}/publish`, token: ownerToken, body: {} })).status).toBe(200);
    expect(await publicSlugs()).toContain(post.slug);
    expect((await context.request({ method: 'GET', path: `/v1/content/public/posts/${post.slug}` })).status).toBe(200);

    await context.request({ method: 'POST', path: `/v1/content/posts/${post.id}/unpublish`, token: ownerToken });
    expect((await context.request({ method: 'GET', path: `/v1/content/public/posts/${post.slug}` })).status).toBe(404);
  });

  test('a post of another tenant is a 404 on the public site and in the admin', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outro-estabelecimento'));
    const { useCases } = context.application.content;
    const foreign = await useCases.createPost.execute({ companyId: other.id, input: { title: 'Post de outro estabelecimento', body: 'x' } });
    await useCases.publishPost.execute({ companyId: other.id, id: foreign.id, input: {} });

    expect((await context.request({ method: 'GET', path: `/v1/content/public/posts/${foreign.slug}` })).status).toBe(404);
    expect(await publicSlugs()).not.toContain(foreign.slug);
    expect((await context.request({ method: 'GET', path: `/v1/content/posts/${foreign.id}`, token: ownerToken })).status).toBe(404);
  });

  test('front desk gets no admin identity; owner and manager do', async () => {
    const frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-news@teste.local', role: 'front_desk' });
    const managerToken = await loginAs({ name: 'Gerente', email: 'gerente-news@teste.local', role: 'manager' });
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: '/v1/content/posts', token: frontDeskToken })).status);
    expect([401, 403]).toContain((await context.request({ method: 'POST', path: '/v1/content/posts', token: frontDeskToken, body: { title: 'x', body: '' } })).status);
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: '/v1/content/posts' })).status);
    expect((await context.request({ method: 'GET', path: '/v1/content/posts', token: managerToken })).status).toBe(200);
    expect((await context.request({ method: 'GET', path: '/v1/content/posts', token: ownerToken })).status).toBe(200);
  });

  test('the cover goes to the catalog photo store and is served publicly', async () => {
    const response = await context.application.router.handle(new Request('http://localhost/v1/content/posts/cover-images', {
      method: 'POST', body: new Uint8Array([...PNG_SIGNATURE, 0, 0, 0, 13]), headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'image/png' },
    }), 'cover-ip');
    expect(response?.status).toBe(201);
    const { url } = ((await response?.json()) as { data: { url: string } }).data;
    expect(url.startsWith(`${environment.PUBLIC_BASE_URL}/v1/public/product-images/`)).toBe(true);
    const image = await context.application.router.handle(new Request(url), 'cover-ip');
    expect(image?.status).toBe(200);
  });

  test('body images go to the same store, with the cover rules: png ok, svg refused, login required', async () => {
    const send = (params: { readonly token?: string; readonly mimeType: string; readonly bytes: Uint8Array }) => context.application.router.handle(new Request('http://localhost/v1/content/posts/images', {
      method: 'POST', body: params.bytes, headers: { ...(params.token ? { authorization: `Bearer ${params.token}` } : {}), 'content-type': params.mimeType },
    }), 'body-image-ip');
    const created = await send({ token: ownerToken, mimeType: 'image/png', bytes: new Uint8Array([...PNG_SIGNATURE, 0, 0, 0, 13]) });
    expect(created?.status).toBe(201);
    const { url } = ((await created?.json()) as { data: { url: string } }).data;
    expect(url.startsWith(`${environment.PUBLIC_BASE_URL}/v1/public/product-images/`)).toBe(true);
    const vector = await send({ token: ownerToken, mimeType: 'image/svg+xml', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>') });
    expect(vector?.status).toBe(400);
    const anonymous = await send({ mimeType: 'image/png', bytes: new Uint8Array([...PNG_SIGNATURE, 0, 0, 0, 13]) });
    expect([401, 403]).toContain(anonymous?.status ?? 0);
  });

  test('the sitemap lists the site pages and published posts only, and the demo posts of the example pack are published', async () => {
    const published = await createPost('Post no sitemap');
    await context.request({ method: 'POST', path: `/v1/content/posts/${published.id}/publish`, token: ownerToken, body: {} });
    const draft = await createPost('Rascunho fora do sitemap');
    const productionSitemap = createSitemapHandler({
      content: context.application.content, tenantsService: context.application.services.tenantsService, defaultTenantSlug: environment.DEFAULT_TENANT_SLUG,
      publicBaseUrl: environment.PUBLIC_BASE_URL, siteBasePath: environment.SITE_BASE_PATH, isIndexable: true,
    });
    const sitemap = await productionSitemap(new Request('http://localhost/sitemap.xml'));
    const xml = await sitemap?.text();
    expect(xml).toContain(`/novidades/${published.shortId}-${published.slug}`);
    expect(xml).toContain('/novidades</loc>');
    expect(xml).toContain('/en/novidades</loc>');
    expect(xml).toContain('/zh/cardapio</loc>');
    expect(xml).not.toContain(draft.slug);
    // The test app is not production: its own sitemap does not exist.
    expect((await context.application.handleSitemap(new Request('http://localhost/sitemap.xml')))?.status).toBe(404);

    const importer = await createTenantPackImporter({ database, environment });
    expect((await importer.import({ directory: EXAMPLE_TENANT_PACK_DIRECTORY, isDryRun: false })).report.newsPost).toEqual({ created: 0, updated: 0, unchanged: 5, removed: 0 });
    expect(await publicSlugs()).toContain('cardapio-especial-de-fim-de-semana');
  });
});
