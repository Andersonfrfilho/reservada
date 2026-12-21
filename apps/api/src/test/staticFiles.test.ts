// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import sharp from 'sharp';

import { createStaticHandler } from '@/infra/http/staticFiles';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';

const DEFAULT_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#0d4a4c"/></svg>';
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

async function ask(params: { readonly path: string; readonly siteBasePath?: string; readonly tenantFavicon?: TenantMedia; readonly isEnvironmentMarked?: boolean }): Promise<Response | undefined> {
  const handler = createStaticHandler({ repositoryRoot, isEnvironmentMarked: params.isEnvironmentMarked ?? false, ...(params.siteBasePath ? { siteBasePath: params.siteBasePath } : {}), loadTenantFavicon: async () => params.tenantFavicon });
  return handler(new Request(`http://localhost${params.path}`));
}

async function fetchResponse(params: { readonly path: string; readonly siteBasePath?: string; readonly tenantFavicon?: TenantMedia; readonly isEnvironmentMarked?: boolean }): Promise<Response> {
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

describe('favicon de ambiente (🚧)', () => {
  const ENVIRONMENT_FILES = ['favicon-staging.svg', 'favicon-staging-64.png', 'apple-touch-icon-staging.png'];

  test('em produção as variantes não existem, no site e no painel, e o favicon real segue intacto', async () => {
    for (const prefix of ['', '/painel']) {
      for (const file of ENVIRONMENT_FILES) {
        expect((await fetchResponse({ path: `${prefix}/${file}` })).status).toBe(404);
      }
      expect(await (await fetchResponse({ path: `${prefix}/favicon.svg` })).text()).toBe(DEFAULT_ICON);
    }
  });

  test('fora de produção o favicon puro continua o da empresa, sem selo', async () => {
    expect(await (await fetchResponse({ path: '/favicon.svg', isEnvironmentMarked: true })).text()).toBe(DEFAULT_ICON);
  });

  test('fora de produção o SVG leva a marca da empresa no canto superior direito e o 🚧 no inferior esquerdo, dentro dos limites', async () => {
    const png = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#0d4a4c' } }).png().toBuffer();
    const response = await fetchResponse({ path: '/favicon-staging.svg', tenantFavicon: { mime: 'image/png', bytes: png }, isEnvironmentMarked: true });
    expect(response.headers.get('content-type')).toBe('image/svg+xml');
    const svg = await response.text();
    expect(svg).toContain('viewBox="0 0 192 192"');
    expect(svg).toMatch(/<image href="data:image\/png;base64,[^"]+" x="42" y="0" width="150" height="150"/);
    expect(svg).toContain('translate(4 70) scale(1.19)');
  });

  test('os PNGs saem no tamanho certo e o canto inferior esquerdo recebe o 🚧 enquanto o superior direito mostra a marca', async () => {
    const png = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#0d4a4c' } }).png().toBuffer();
    for (const [file, size] of [['favicon-staging-64.png', 64], ['apple-touch-icon-staging.png', 180]] as const) {
      for (const prefix of ['', '/painel']) {
        const response = await fetchResponse({ path: `${prefix}/${file}`, tenantFavicon: { mime: 'image/png', bytes: png }, isEnvironmentMarked: true });
        expect(response.headers.get('content-type')).toBe('image/png');
        const raw = await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        expect([raw.info.width, raw.info.height]).toEqual([size, size]);
        const pixelAt = (x: number, y: number): number[] => Array.from(raw.data.subarray((y * size + x) * 4, (y * size + x) * 4 + 4));
        expect(pixelAt(Math.round(size * 0.8), Math.round(size * 0.2))).toEqual([13, 74, 76, 255]);
        expect(pixelAt(Math.round(size * 0.04), Math.round(size * 0.04))[3]).toBe(0);
        expect(pixelAt(Math.round(size * 0.35), Math.round(size * 0.65))[3]).toBe(255);
      }
    }
  });

  test('sem favicon da empresa usa o padrão do produto como marca, e responde 304 ao mesmo ETag', async () => {
    const first = await fetchResponse({ path: '/painel/favicon-staging.svg', isEnvironmentMarked: true });
    expect(first.status).toBe(200);
    const handler = createStaticHandler({ repositoryRoot, isEnvironmentMarked: true });
    const second = await handler(new Request('http://localhost/painel/favicon-staging.svg', { headers: { 'if-none-match': first.headers.get('etag') ?? '' } }));
    expect(second?.status).toBe(304);
  });
});

describe('indexação por buscadores', () => {
  test('em produção o robots.txt libera tudo e aponta o sitemap do próprio host, e o HTML não leva noindex', async () => {
    const robots = await fetchResponse({ path: '/robots.txt' });
    expect(robots.headers.get('content-type')).toContain('text/plain');
    expect(await robots.text()).toBe('User-agent: *\nAllow: /\nSitemap: https://localhost/sitemap.xml\n');
    expect(await (await fetchResponse({ path: '/' })).text()).not.toContain('name="robots"');
  });

  test('com o site numa subpasta o sitemap do robots.txt segue a base, e o robots.txt fica na raiz', async () => {
    expect(await (await fetchResponse({ path: '/robots.txt', siteBasePath: '/reservas' })).text()).toContain('Sitemap: https://localhost/reservas/sitemap.xml');
  });

  test('fora de produção o robots.txt bloqueia tudo e toda página do site leva noindex', async () => {
    expect(await (await fetchResponse({ path: '/robots.txt', isEnvironmentMarked: true })).text()).toBe('User-agent: *\nDisallow: /\n');
    for (const path of ['/', '/en/produtos', '/novidades/x']) {
      expect(await (await fetchResponse({ path, isEnvironmentMarked: true })).text()).toContain('<meta name="robots" content="noindex, nofollow" />');
    }
  });
});

describe('páginas inexistentes (indexação)', () => {
  test('endereço que não existe responde 404 com noindex, sem virar cópia da home', async () => {
    const response = await fetchResponse({ path: '/pagina_que_nao_existe' });
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect((await fetchResponse({ path: '/en/nada/aqui' })).status).toBe(404);
    // A reserved word can never be a segment, so it keeps the old answer even without the bootstrap.
    expect((await fetchResponse({ path: '/admin' })).status).toBe(404);
  });

  test('without the bootstrap a path shaped like a segment slug is a 503 with Retry-After, no canonical and noindex (not indexed, not dropped)', async () => {
    const response = await fetchResponse({ path: '/casamentos' });
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('120');
    const body = await response.text();
    expect(body).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(body).not.toContain('rel="canonical"');
    expect((await fetchResponse({ path: '/en/casamentos' })).status).toBe(503);
  });

  test('páginas reais seguem 200 e indexáveis; a área do hóspede sai do índice mas deixa seguir links', async () => {
    for (const path of ['/', '/produtos', '/en/produtos', '/zh/nossa-historia', '/privacidade', '/novidades', '/novidades/abc123-um-post', '/cardapio', '/links']) {
      const response = await fetchResponse({ path });
      expect(response.status).toBe(200);
      expect(await response.text()).not.toContain('name="robots"');
    }
    const account = await fetchResponse({ path: '/conta/redefinir-senha' });
    expect(account.status).toBe(200);
    expect(await account.text()).toContain('<meta name="robots" content="noindex, follow" />');
  });
});

describe('site preview framed by the panel on its own host', () => {
  const PANEL = 'https://painel.example.test';
  const SITE = 'https://example.test';

  function directive(response: Response, name: string): string {
    return (response.headers.get('content-security-policy') ?? '').split('; ').find((entry) => entry.startsWith(`${name} `)) ?? '';
  }

  test('the site lets only itself and the panel frame it', async () => {
    const handler = createStaticHandler({ repositoryRoot, panelOrigin: `${PANEL}/painel/` });
    const response = await handler(new Request('http://localhost/?preview=1'));
    if (!response) throw new Error('no static response');
    expect(directive(response, 'frame-ancestors')).toBe(`frame-ancestors 'self' ${PANEL}`);
  });

  test('without a panel origin the site keeps frame-ancestors self', async () => {
    const response = await fetchResponse({ path: '/' });
    expect(directive(response, 'frame-ancestors')).toBe("frame-ancestors 'self'");
  });

  test('the panel may frame the site, and nothing else; it still cannot be framed', async () => {
    const handler = createStaticHandler({ repositoryRoot, loadPanelFrameOrigins: async () => [`${SITE}/`] });
    const response = await handler(new Request('http://localhost/painel/site'));
    if (!response) throw new Error('no static response');
    expect(directive(response, 'frame-src')).toBe(`frame-src 'self' ${SITE}`);
    expect(directive(response, 'frame-ancestors')).toBe("frame-ancestors 'none'");
  });

  test('a panel that does not know the site yet keeps its default policy', async () => {
    const handler = createStaticHandler({ repositoryRoot, loadPanelFrameOrigins: async () => [] });
    const response = await handler(new Request('http://localhost/painel/'));
    if (!response) throw new Error('no static response');
    expect(directive(response, 'frame-src')).toBe('');
  });
});
