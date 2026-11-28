// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { buildSiteThemeStyles, themeStylesVersion, type SiteThemeStyles } from '@/infra/http/siteThemeInjection';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { buildPublicTheme } from '@/modules/company/companyTheme';

const INDEX = '<!doctype html><html lang="pt-BR"><head><title>site</title><link rel="stylesheet" href="/assets/site.css"></head><body><div id="root"></div></body></html>';
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Nunito+Sans:wght@400;600;700&display=swap';
const LIGHT = buildSiteThemeStyles(buildPublicTheme({ primaryColor: '#7a1f3d', accentColor: '#f4b6c2', fontPairId: 'playfair-nunito-sans' }));
const DARK = buildSiteThemeStyles(buildPublicTheme({ primaryColor: '#7a1f3d', accentColor: '#f4b6c2', backgroundColor: '#101820', inkColor: '#f2f2f2' }));
const EMPTY = buildSiteThemeStyles(buildPublicTheme(undefined));
let repositoryRoot: string;

beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-theme-'));
  const site = join(repositoryRoot, 'apps/frontend-site/dist');
  await mkdir(join(site, 'assets'), { recursive: true });
  await writeFile(join(site, 'index.html'), INDEX);
  await writeFile(join(site, 'theme-boot.js'), 'boot();');
});
afterAll(() => rm(repositoryRoot, { recursive: true, force: true }));

function serve(params: { readonly path: string; readonly styles: SiteThemeStyles | undefined; readonly isEnvironmentMarked?: boolean; readonly siteBasePath?: string; readonly headers?: Record<string, string> }): Promise<Response | undefined> {
  const handler = createStaticHandler({ repositoryRoot, loadThemeStyles: async () => params.styles, isEnvironmentMarked: params.isEnvironmentMarked ?? false, ...(params.siteBasePath ? { siteBasePath: params.siteBasePath } : {}) });
  return handler(new Request(`http://localhost${params.path}`, { headers: params.headers ?? {} }));
}

describe('theme at the first byte', () => {
  test('the page links the company sheet after the bundle, with the fonts link and the scheme', async () => {
    const html = await (await serve({ path: '/', styles: LIGHT }))?.text();
    expect(html).toContain('<html data-scheme="light" lang="pt-BR">');
    expect(html).toContain(`<link rel="stylesheet" href="/theme.css?v=${themeStylesVersion(LIGHT)}" />`);
    expect(html).toContain(`<link id="tenant-theme-fonts" rel="stylesheet" href="${FONTS_URL.replaceAll('&', '&amp;')}" />`);
    expect(html?.indexOf('/assets/site.css')).toBeLessThan(html?.indexOf('/theme.css') ?? 0);
    expect(html).not.toContain('theme-boot.js');
  });

  test('a dark palette is flagged on <html> and the version changes with the colors', async () => {
    const html = await (await serve({ path: '/', styles: DARK }))?.text();
    expect(html).toContain('data-scheme="dark"');
    expect(themeStylesVersion(DARK)).not.toBe(themeStylesVersion(LIGHT));
  });

  test('an empty theme adds no sheet and no fonts link', async () => {
    const html = await (await serve({ path: '/', styles: EMPTY }))?.text();
    expect(html).not.toContain('theme.css');
    expect(html).not.toContain('tenant-theme-fonts');
    expect(html).toContain('data-scheme="light"');
  });

  test('the palette boot script is only written outside production, and follows the site base path', async () => {
    const staging = await (await serve({ path: '/reservas/', styles: LIGHT, isEnvironmentMarked: true, siteBasePath: '/reservas' }))?.text();
    expect(staging).toContain('<script src="/reservas/theme-boot.js"></script>');
    expect(staging).toContain('href="/reservas/theme.css?v=');
    const production = await (await serve({ path: '/reservas/', styles: LIGHT, isEnvironmentMarked: false, siteBasePath: '/reservas' }))?.text();
    expect(production).not.toContain('theme-boot.js');
  });

  test('theme-boot.js is served from the site without an inline script', async () => {
    const response = await serve({ path: '/theme-boot.js', styles: LIGHT, isEnvironmentMarked: true });
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('boot();');
  });
});

describe('GET /theme.css', () => {
  test('returns the same variables the site applies, with an ETag that answers 304', async () => {
    const response = await serve({ path: '/theme.css', styles: LIGHT });
    expect(response?.status).toBe(200);
    expect(response?.headers.get('content-type')).toContain('text/css');
    const css = await response?.text();
    expect(css).toContain('--teal-dark: #7a1f3d');
    expect(css).toContain('--font-heading');
    const etag = response?.headers.get('etag') ?? '';
    expect(etag).toContain(themeStylesVersion(LIGHT));
    const revalidated = await serve({ path: '/theme.css', styles: LIGHT, headers: { 'if-none-match': etag } });
    expect(revalidated?.status).toBe(304);
  });

  test('a different theme gets a different tag, and no theme is an empty sheet', async () => {
    const dark = await serve({ path: '/theme.css', styles: DARK });
    const light = await serve({ path: '/theme.css', styles: LIGHT });
    expect(dark?.headers.get('etag')).not.toBe(light?.headers.get('etag'));
    const empty = await serve({ path: '/theme.css', styles: EMPTY });
    expect(await empty?.text()).toBe('');
  });
});

describe('night palette', () => {
  const NIGHT = { primaryColor: '#e2c97e', accentColor: '#24345a', backgroundColor: '#0d1526', surfaceColor: '#16213a', inkColor: '#e8ecf6', onPrimaryColor: '#0d1526' };
  const WITH_NIGHT = buildSiteThemeStyles(buildPublicTheme({ primaryColor: '#146466', dark: NIGHT, isLogoFollowingTheme: true }));

  test('the sheet carries the light rule and the dark rule keyed by data-color-mode', () => {
    expect(WITH_NIGHT.css).toContain(':root, :root .showcase {');
    expect(WITH_NIGHT.css).toContain(':root[data-color-mode="dark"], :root[data-color-mode="dark"] .showcase {');
    expect(WITH_NIGHT.css).toContain('--cream: #0d1526');
    expect(WITH_NIGHT.hasDarkPalette).toBe(true);
    expect(buildPublicTheme({ primaryColor: '#146466', dark: NIGHT, isLogoFollowingTheme: true }).isLogoFollowingTheme).toBe(true);
  });

  test('a partial night palette is ignored', () => {
    expect(buildPublicTheme({ dark: { primaryColor: '#e2c97e' } }).dark).toBeNull();
  });

  test('the boot script and the flag reach production when a night palette exists, and only then', async () => {
    const html = await (await serve({ path: '/', styles: WITH_NIGHT, isEnvironmentMarked: false }))?.text();
    expect(html).toContain('data-dark-palette="true"');
    expect(html).toContain('<script src="/theme-boot.js"></script>');
    expect(html).not.toContain('data-theme-presets');
    expect(await (await serve({ path: '/', styles: LIGHT }))?.text()).not.toContain('theme-boot.js');
  });
});
