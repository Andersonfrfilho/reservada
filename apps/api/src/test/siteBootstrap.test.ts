// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import type { PublicPost } from '@adatechnology/content-contracts';

import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { createStaticHandler } from '@/infra/http/staticFiles';

const INDEX = '<!doctype html><html lang="pt-BR"><head><meta name="description" content="Produto" /><title>Reservada</title><link rel="icon" href="/favicon.svg" /></head><body><div id="root"></div></body></html>';
const HERO = '/v1/public/reservada/media/hero-1';

function bootstrapOf(overrides: { readonly name?: string; readonly environment?: 'production' | 'staging'; readonly faviconUrl?: string | null } = {}): SiteBootstrap {
  return {
    config: { tenantSlug: 'reservada', environment: overrides.environment ?? 'production', basePath: '/', publicBaseUrl: 'https://pousada.example' },
    site: { name: overrides.name ?? 'Pousada Exemplo', tagline: 'Descanso na praia', brand: { faviconUrl: overrides.faviconUrl ?? null }, photos: { hero: [HERO], gallery: [], restaurant: [] } },
    showcase: { packages: [], addons: [], menu: { sections: [] } },
  } as unknown as SiteBootstrap;
}

let repositoryRoot: string;
beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-bootstrap-'));
  for (const app of ['frontend-site', 'frontend-panel']) {
    await mkdir(join(repositoryRoot, `apps/${app}/dist`), { recursive: true });
    await writeFile(join(repositoryRoot, `apps/${app}/dist/index.html`), INDEX);
  }
});
afterAll(() => rm(repositoryRoot, { recursive: true, force: true }));

function serve(path: string, bootstrap: SiteBootstrap | undefined): Promise<Response | undefined> {
  const handler = createStaticHandler({ repositoryRoot, loadSiteBootstrap: async () => bootstrap });
  return handler(new Request(`http://localhost${path}`));
}

describe('site bootstrap at the first byte', () => {
  test('the page carries the company data as non-executable JSON and its own head', async () => {
    const html = (await (await serve('/', bootstrapOf()))?.text()) ?? '';
    const match = /<script id="site-bootstrap" type="application\/json">([^<]*)<\/script>/.exec(html);
    expect(JSON.parse(match?.[1] ?? 'null').site.name).toBe('Pousada Exemplo');
    expect(html).toContain('<title>Pousada Exemplo — Descanso na praia</title>');
    expect(html).toContain('<meta name="description" content="Descanso na praia" />');
    expect(html).toContain('<meta property="og:title" content="Pousada Exemplo — Descanso na praia" />');
    expect(html).toContain(`<meta property="og:image" content="https://pousada.example${HERO}" />`);
    expect(html).toContain(`<link rel="preload" as="image" href="${HERO}" fetchpriority="high" />`);
    expect(html).not.toContain('<title>Reservada</title>');
  });

  test('text that tries to close the script element is escaped', async () => {
    const html = (await (await serve('/', bootstrapOf({ name: '</script><script>alert(1)</script>' })))?.text()) ?? '';
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('\\u003c/script>');
    expect(html).toContain('&lt;/script&gt;');
  });

  test('the company favicon is the tab icon; outside production it is the 🚧 variant', async () => {
    const production = (await (await serve('/', bootstrapOf({ faviconUrl: '/v1/public/reservada/media/fav' })))?.text()) ?? '';
    expect(production).toContain('<link rel="icon" href="/v1/public/reservada/media/fav" />');
    const staging = (await (await serve('/', bootstrapOf({ environment: 'staging' })))?.text()) ?? '';
    expect(staging).toContain('<link rel="icon" type="image/png" href="/favicon-staging-64.png?v=default" />');
  });

  test('the hero is preloaded only on the landing page', async () => {
    const html = (await (await serve('/cardapio', bootstrapOf()))?.text()) ?? '';
    expect(html).not.toContain('rel="preload"');
    expect(html).toContain('id="site-bootstrap"');
  });

  test('without data the page is served as built; the panel never gets it', async () => {
    const bare = (await (await serve('/', undefined))?.text()) ?? '';
    expect(bare).toContain('<title>Reservada</title>');
    expect(bare).not.toContain('site-bootstrap');
    const panel = (await (await serve('/painel/', bootstrapOf()))?.text()) ?? '';
    expect(panel).not.toContain('site-bootstrap');
    expect(panel).toContain('<title>Reservada</title>');
  });
});

describe('news post page head for link-preview crawlers', () => {
  const COVER = '/v1/public/product-images/cover-1';
  const post = {
    shortId: 'k3x9ab', slug: 'fim-de-semana', title: 'Fim de semana <ótimo>', excerpt: 'Foi um fim de semana de descanso.', body: 'Corpo do post.',
    coverImageUrl: `https://pousada.example${COVER}`, publishedAt: '2026-11-30T12:00:00.000Z', seoTitle: null, seoDescription: null,
  } as unknown as PublicPost;
  const CRAWLER_AGENT = 'WhatsApp/2.23.20.0 A';

  // The per-page head reads the place labels and the other sections the plain fixture leaves out.
  const withPlaceLabels = (bootstrap: SiteBootstrap): SiteBootstrap => ({
    ...bootstrap, site: { ...bootstrap.site, cityLabel: '', regionLabel: '', about: { isEnabled: false, title: '', summary: '', body: '' }, news: { hasPosts: true }, restaurant: { title: '', summary: '' } },
  } as unknown as SiteBootstrap);

  function serveAs(params: { readonly path: string; readonly isEnvironmentMarked?: boolean; readonly post?: PublicPost }): Promise<Response | undefined> {
    const handler = createStaticHandler({
      repositoryRoot, publicBaseUrl: 'https://pousada.example', isEnvironmentMarked: params.isEnvironmentMarked ?? false,
      loadSiteBootstrap: async () => withPlaceLabels(bootstrapOf()), loadSitePost: async () => params.post,
    });
    return handler(new Request(`http://localhost${params.path}`, { headers: { 'user-agent': CRAWLER_AGENT } }));
  }

  test('carries the post title, excerpt, cover, canonical url, article type and publication time', async () => {
    const html = (await (await serveAs({ path: '/novidades/k3x9ab-fim-de-semana', post }))?.text()) ?? '';
    expect(html).toContain('<title>Fim de semana &lt;ótimo&gt; — Pousada Exemplo</title>');
    expect(html).toContain('<meta property="og:title" content="Fim de semana &lt;ótimo&gt; — Pousada Exemplo" />');
    expect(html).toContain('<meta property="og:description" content="Foi um fim de semana de descanso." />');
    expect(html).toContain(`<meta property="og:image" content="https://pousada.example${COVER}" />`);
    expect(html).toContain('<meta property="og:url" content="https://pousada.example/novidades/k3x9ab-fim-de-semana" />');
    expect(html).toContain('<link rel="canonical" href="https://pousada.example/novidades/k3x9ab-fim-de-semana"');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<meta property="article:published_time" content="2026-11-30T12:00:00.000Z" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  test('an unknown or unpublished post keeps the generic head', async () => {
    const html = (await (await serveAs({ path: '/novidades/zzzzzz-nada' }))?.text()) ?? '';
    expect(html).toContain('<meta property="og:type" content="website" />');
    expect(html).not.toContain('article:published_time');
  });

  test('outside production the post page is still noindex', async () => {
    const html = (await (await serveAs({ path: '/novidades/k3x9ab-fim-de-semana', post, isEnvironmentMarked: true }))?.text()) ?? '';
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  test('a production post page is not marked noindex', async () => {
    const html = (await (await serveAs({ path: '/novidades/k3x9ab-fim-de-semana', post }))?.text()) ?? '';
    expect(html).not.toContain('noindex');
  });
});
