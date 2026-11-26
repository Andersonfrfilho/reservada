// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { createStaticHandler } from '@/infra/http/staticFiles';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';

const DEFAULT_ICON = '<svg>default-icon</svg>';
const SITE_INDEX = '<html><head><title>site</title></head><body><script src="/assets/site.js"></script></body></html>';
const PANEL_INDEX = '<html><head><title>painel</title></head><body></body></html>';
const TENANT_PNG: TenantMedia = { mime: 'image/png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]) };
let repositoryRoot: string;

async function writeApp(params: { readonly directory: string; readonly indexHtml: string }): Promise<void> {
  await mkdir(join(params.directory, 'assets'), { recursive: true });
  await Promise.all([
    writeFile(join(params.directory, 'favicon.svg'), DEFAULT_ICON),
    writeFile(join(params.directory, 'logo.svg'), '<svg>logo</svg>'),
    writeFile(join(params.directory, 'index.html'), params.indexHtml),
    writeFile(join(params.directory, 'aviso.js'), 'notice();'),
    writeFile(join(params.directory, 'assets/site.js'), 'site();'),
  ]);
}

async function ask(params: { readonly path: string; readonly siteBasePath?: string; readonly tenantFavicon?: TenantMedia }): Promise<Response | undefined> {
  const handler = createStaticHandler({ repositoryRoot, ...(params.siteBasePath ? { siteBasePath: params.siteBasePath } : {}), loadTenantFavicon: async () => params.tenantFavicon });
  return handler(new Request(`http://localhost${params.path}`));
}

async function fetchResponse(params: { readonly path: string; readonly siteBasePath?: string; readonly tenantFavicon?: TenantMedia }): Promise<Response> {
  const response = await ask(params);
  if (!response) throw new Error('no static response');
  return response;
}

beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-static-'));
  await Promise.all([
    writeApp({ directory: join(repositoryRoot, 'apps/frontend-site/dist'), indexHtml: SITE_INDEX }),
    writeApp({ directory: join(repositoryRoot, 'apps/frontend-panel/dist'), indexHtml: PANEL_INDEX }),
  ]);
});

afterAll(async () => {
  await rm(repositoryRoot, { recursive: true, force: true });
});

describe('favicon', () => {
  test('sem favicon da empresa serve o favicon padrão do produto, no site e no painel', async () => {
    for (const path of ['/favicon.svg', '/painel/favicon.svg']) {
      expect(await (await fetchResponse({ path })).text()).toBe(DEFAULT_ICON);
    }
  });

  test('com favicon da empresa serve o da empresa, com o tipo dele, sem selo de ambiente', async () => {
    const response = await fetchResponse({ path: '/favicon.svg', tenantFavicon: TENANT_PNG });
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await response.arrayBuffer()).equals(TENANT_PNG.bytes)).toBe(true);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('logos', () => {
  test('o servidor serve o arquivo do logo como está, sem cache imutável', async () => {
    for (const path of ['/logo.svg', '/painel/logo.svg']) {
      const response = await fetchResponse({ path });
      expect(await response.text()).toBe('<svg>logo</svg>');
      expect(response.headers.get('cache-control')).not.toContain('immutable');
    }
  });
});

describe('site na raiz (padrão)', () => {
  test('a home é o HTML do site, com a base injetada', async () => {
    const response = await fetchResponse({ path: '/' });
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain('<title>site</title>');
    expect(body).toContain('<meta name="site-base-path" content="/" />');
    expect(body).toContain('src="/assets/site.js"');
  });

  test('rota do site sem arquivo cai no SPA; arquivo ausente com extensão é 404', async () => {
    expect(await (await fetchResponse({ path: '/novidades/x' })).text()).toContain('<title>site</title>');
    expect((await fetchResponse({ path: '/nao-existe.png' })).status).toBe(404);
  });

  test('colisões: painel, aviso.js e a API não viram o site', async () => {
    expect(await (await fetchResponse({ path: '/painel/' })).text()).toContain('<title>painel</title>');
    expect(await (await fetchResponse({ path: '/aviso.js' })).text()).toBe('notice();');
    expect(await ask({ path: '/v1/health' })).toBeUndefined();
    expect(await ask({ path: '/v1/rota-que-nao-existe' })).toBeUndefined();
  });

  test('/reservas/* redireciona 301 para a raiz preservando a query', async () => {
    const response = await fetchResponse({ path: '/reservas/novidades/x?y=1' });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/novidades/x?y=1');
    expect((await fetchResponse({ path: '/reservas/' })).headers.get('location')).toBe('/');
    expect((await fetchResponse({ path: '/reservas' })).headers.get('location')).toBe('/');
  });

  test('o painel em /painel/reservas continua sendo o painel', async () => {
    const response = await fetchResponse({ path: '/painel/reservas' });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<title>painel</title>');
  });
});

describe('SITE_BASE_PATH=/reservas', () => {
  const siteBasePath = '/reservas';

  test('o site continua em /reservas, sem redirecionar, com os assets sob a base', async () => {
    const response = await fetchResponse({ path: '/reservas/', siteBasePath });
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(body).toContain('<meta name="site-base-path" content="/reservas" />');
    expect(body).toContain('src="/reservas/assets/site.js"');
    expect((await fetchResponse({ path: '/reservas/assets/site.js', siteBasePath })).status).toBe(200);
  });

  test('a raiz leva para o site e /reservas sem barra ganha a barra', async () => {
    expect((await fetchResponse({ path: '/', siteBasePath })).headers.get('location')).toBe('/reservas/');
    expect((await fetchResponse({ path: '/reservas', siteBasePath })).headers.get('location')).toBe('/reservas/');
  });

  test('o painel, aviso.js e a API seguem iguais', async () => {
    expect(await (await fetchResponse({ path: '/painel/', siteBasePath })).text()).toContain('<title>painel</title>');
    expect(await (await fetchResponse({ path: '/aviso.js', siteBasePath })).text()).toBe('notice();');
    expect(await ask({ path: '/v1/health', siteBasePath })).toBeUndefined();
    expect(await ask({ path: '/outra-coisa', siteBasePath })).toBeUndefined();
  });
});

describe('SITE_BASE_PATH=/loja', () => {
  const siteBasePath = '/loja';

  test('/reservas/* redireciona para /loja/* preservando a query', async () => {
    const response = await fetchResponse({ path: '/reservas/produtos?a=1', siteBasePath });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/loja/produtos?a=1');
  });
});
