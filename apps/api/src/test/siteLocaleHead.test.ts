// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { createStaticHandler } from '@/infra/http/staticFiles';
import type { LegalDocument } from '@/modules/legal/legalPageDocument';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

const INDEX = '<!doctype html><html lang="pt-BR"><head><meta name="description" content="Produto" /><title>Reservada</title></head><body><div id="root"></div></body></html>';

let repositoryRoot: string;
beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-locale-head-'));
  for (const app of ['frontend-site', 'frontend-panel']) {
    await mkdir(join(repositoryRoot, `apps/${app}/dist`), { recursive: true });
    await writeFile(join(repositoryRoot, `apps/${app}/dist/index.html`), INDEX);
  }
});
afterAll(() => rm(repositoryRoot, { recursive: true, force: true }));

const TAGLINES: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'Descanso na praia', en: 'Rest by the sea', es: 'Descanso en la playa', 'zh-CN': '海边休憩' };

function bootstrapIn(locale: SiteLocale): SiteBootstrap {
  return {
    config: { tenantSlug: 'pousada-exemplo', environment: 'production', basePath: '/', publicBaseUrl: 'https://pousada.example' },
    site: { name: 'Pousada Exemplo', tagline: TAGLINES[locale], brand: { faviconUrl: null }, photos: { hero: [], gallery: [], restaurant: [] } },
  } as unknown as SiteBootstrap;
}

type Calls = { legal: [string, SiteLocale][]; bootstrap: SiteLocale[] };

async function serve(path: string, siteBasePath = '/'): Promise<{ readonly html: string; readonly calls: Calls }> {
  const calls: Calls = { legal: [], bootstrap: [] };
  const handler = createStaticHandler({
    repositoryRoot, siteBasePath, publicBaseUrl: 'https://pousada.example',
    loadSiteBootstrap: async (locale) => { calls.bootstrap.push(locale); return bootstrapIn(locale); },
    loadLegalDocument: async (page, locale): Promise<LegalDocument | undefined> => {
      calls.legal.push([page, locale]);
      return page === 'termos' ? { title: `terms-${locale}`, description: 'd', bodyHtml: '' } : undefined;
    },
  });
  const response = await handler(new Request(`http://localhost${path}`));
  return { html: (await response?.text()) ?? '', calls };
}

describe('site language from the path', () => {
  test('Portuguese at the root, with alternates for every language and x-default', async () => {
    const { html, calls } = await serve('/produtos');
    expect(html).toMatch(/<html[^>]* lang=\"pt-BR\"/);
    expect(html).toContain('<link rel="canonical" href="https://pousada.example/produtos"');
    expect(html).toContain('hreflang="en" href="https://pousada.example/en/produtos"');
    expect(html).toContain('hreflang="es" href="https://pousada.example/es/produtos"');
    expect(html).toContain('hreflang="zh-Hans" href="https://pousada.example/zh/produtos"');
    expect(html).toContain('hreflang="x-default" href="https://pousada.example/produtos"');
    expect(calls.bootstrap).toEqual(['pt-BR']);
  });

  test('/en, /es and /zh serve the same bundle with the head and data in that language', async () => {
    const english = await serve('/en/');
    expect(english.html).toMatch(/<html[^>]* lang=\"en\"/);
    expect(english.html).toContain('<title>Pousada Exemplo — Rest by the sea</title>');
    expect(english.html).toContain('<meta property="og:locale" content="en_US" />');
    expect(english.calls.bootstrap).toEqual(['en']);
    const chinese = await serve('/zh');
    expect(chinese.html).toMatch(/<html[^>]* lang=\"zh-CN\"/);
    expect(chinese.html).toContain('海边休憩');
    expect(chinese.html).toContain('family=Noto+Sans+SC');
    expect((await serve('/es/produtos')).html).not.toContain('Noto+Sans+SC');
  });

  test('legal pages and the menu get the page without the language prefix and the locale', async () => {
    const { html, calls } = await serve('/es/termos');
    expect(calls.legal).toEqual([['termos', 'es']]);
    expect(html).toContain('<title>terms-es</title>');
    expect(html).toContain('<link rel="canonical" href="https://pousada.example/es/termos"');
  });

  test('a deploy base path keeps working in front of the language', async () => {
    const { html, calls } = await serve('/reservas/zh/cardapio', '/reservas');
    expect(calls.legal).toEqual([['cardapio', 'zh-CN']]);
    expect(html).toContain('href="https://pousada.example/reservas/en/cardapio"');
    expect(html).toContain('<link rel="canonical" href="https://pousada.example/reservas/zh/cardapio"');
  });

  test('a path that only starts like a language is Portuguese', async () => {
    const { html } = await serve('/entrada');
    expect(html).toMatch(/<html[^>]* lang=\"pt-BR\"/);
  });
});

describe('Chinese pages keep the company fonts and add CJK ones', () => {
  test('theme-cjk.css appends CJK families to the company stacks', async () => {
    const handler = createStaticHandler({
      repositoryRoot,
      loadThemeStyles: async () => ({ css: '', isDark: false, hasDarkPalette: false, fontsStylesheetUrl: null, fontFamilies: { heading: 'Lora, serif', body: 'Inter, sans-serif' } }),
    });
    const css = await (await handler(new Request('http://localhost/theme-cjk.css')))?.text();
    expect(css).toContain(":root:lang(zh-CN){--font-heading:Lora, serif, 'Noto Sans SC'");
    expect(css).toContain("--font-body:Inter, sans-serif, 'Noto Sans SC'");
    expect((await serve('/zh/')).html).toContain('<link rel="stylesheet" href="/theme-cjk.css" />');
  });
});
