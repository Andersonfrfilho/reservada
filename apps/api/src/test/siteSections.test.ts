// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { PAYMENT_METHOD_KEYS } from '@/infra/database/schema';
import { TRANSLATABLE_FIELDS } from '@/shared/i18n/translatableFields';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;

type PublicSections = {
  news: { title: string; hasPosts: boolean };
  gallery: { title: string };
  lodging: { title: string };
  paymentMethods: string[];
  socialLinks: Record<string, string>;
  values: { title: string }[];
};

let context: TestContext;
let ownerToken: string;
let original: Record<string, unknown>;

async function publicSite(): Promise<PublicSections> {
  return dataOf<PublicSections>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  original = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: original });
  await context.stop();
});

async function saveSections(overrides: Record<string, unknown>) {
  return context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: { ...original, ...overrides } });
}

describe('site sections the company names (news, gallery, lodging, payment, profiles)', () => {
  test('defaults are empty: no custom names and no payment methods', async () => {
    await saveSections({ news: undefined, gallery: undefined, paymentMethods: undefined });
    const site = await publicSite();
    expect(site.news.title).toBe('');
    expect(site.gallery.title).toBe('');
    expect(site.paymentMethods).toEqual([]);
  });

  test('saves the news and gallery names, the lodging title and the payment methods (deduplicated)', async () => {
    const response = await saveSections({
      news: { title: 'Notícias' }, gallery: { title: 'Nosso cantinho' }, lodging: { title: 'Chalés e casa' },
      paymentMethods: ['pix', 'credit', 'pix', 'cash'],
    });
    expect(response.status).toBe(200);
    const site = await publicSite();
    expect(site.news.title).toBe('Notícias');
    expect(site.gallery.title).toBe('Nosso cantinho');
    expect(site.lodging.title).toBe('Chalés e casa');
    expect(site.paymentMethods).toEqual(['pix', 'credit', 'cash']);
  });

  test('refuses a payment method outside the catalog and an oversized name', async () => {
    expect((await saveSections({ paymentMethods: ['bitcoin'] })).status).toBe(400);
    expect((await saveSections({ news: { title: 'x'.repeat(61) } })).status).toBe(400);
  });

  test('news.hasPosts follows the published posts: false with none (the site hides the link), true again once one is published', async () => {
    expect((await publicSite()).news.hasPosts).toBe(true);
    const published = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: '/v1/content/public/posts' })).body);
    expect(published.length).toBeGreaterThan(0);
    for (const post of published) await context.request({ method: 'POST', path: `/v1/content/posts/${post.id}/unpublish`, token: ownerToken });
    expect((await publicSite()).news.hasPosts).toBe(false);
    for (const post of published) await context.request({ method: 'POST', path: `/v1/content/posts/${post.id}/publish`, token: ownerToken, body: {} });
    expect((await publicSite()).news.hasPosts).toBe(true);
  });

  test('the Google profile is saved on its allowlisted hosts only', async () => {
    const ok = await saveSections({ socialLinks: { youtube: 'https://youtube.com/@canal', google: 'https://maps.app.goo.gl/abc123', whatsapp: '5500999990000' } });
    expect(ok.status).toBe(200);
    expect((await publicSite()).socialLinks['google']).toBe('https://maps.app.goo.gl/abc123');
    expect((await saveSections({ socialLinks: { google: 'https://evil.example/maps' } })).status).toBe(400);
  });

  test('translations catalog carries the news and gallery names', () => {
    const paths = TRANSLATABLE_FIELDS.site.map((field) => field.path);
    expect(paths).toContain('news.title');
    expect(paths).toContain('gallery.title');
    expect(PAYMENT_METHOD_KEYS).toEqual(['pix', 'debit', 'credit', 'cash', 'bank-transfer', 'boleto']);
  });
});
