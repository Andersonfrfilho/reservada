// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { createStaticHandler } from '@/infra/http/staticFiles';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';

const DEFAULT_ICON = '<svg>default-icon</svg>';
const TENANT_PNG: TenantMedia = { mime: 'image/png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]) };
let repositoryRoot: string;

async function writeApp(directory: string): Promise<void> {
  await mkdir(join(directory, 'assets'), { recursive: true });
  await Promise.all([writeFile(join(directory, 'favicon.svg'), DEFAULT_ICON), writeFile(join(directory, 'logo.svg'), '<svg>logo</svg>'), writeFile(join(directory, 'index.html'), '<html></html>')]);
}

function handlerFor(params: { readonly isProduction: boolean; readonly tenantFavicon?: TenantMedia }) {
  return createStaticHandler({ repositoryRoot, isProduction: params.isProduction, loadTenantFavicon: async () => params.tenantFavicon });
}

async function fetchResponse(params: { readonly isProduction: boolean; readonly path: string; readonly tenantFavicon?: TenantMedia }): Promise<Response> {
  const response = await handlerFor(params)(new Request(`http://localhost${params.path}`));
  if (!response) throw new Error('no static response');
  return response;
}

beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-static-'));
  await Promise.all([writeApp(join(repositoryRoot, 'apps/frontend-site/dist')), writeApp(join(repositoryRoot, 'apps/frontend-panel/dist'))]);
});

afterAll(async () => {
  await rm(repositoryRoot, { recursive: true, force: true });
});

describe('favicon', () => {
  test('produção sem favicon da empresa serve o favicon padrão do produto', async () => {
    for (const path of ['/reservas/favicon.svg', '/painel/favicon.svg']) {
      expect(await (await fetchResponse({ isProduction: true, path })).text()).toBe(DEFAULT_ICON);
    }
  });

  test('produção com favicon da empresa serve o da empresa, com o tipo dele', async () => {
    const response = await fetchResponse({ isProduction: true, path: '/reservas/favicon.svg', tenantFavicon: TENANT_PNG });
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await response.arrayBuffer()).equals(TENANT_PNG.bytes)).toBe(true);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('fora de produção o favicon padrão ganha o 🚧 por cima, gerado pelo servidor', async () => {
    const response = await fetchResponse({ isProduction: false, path: '/painel/favicon.svg' });
    const body = await response.text();
    expect(response.headers.get('content-type')).toBe('image/svg+xml');
    expect(body).toContain('🚧');
    expect(body).toContain(`data:image/svg+xml;base64,${Buffer.from(DEFAULT_ICON).toString('base64')}`);
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
  });

  test('fora de produção o favicon da empresa também ganha o 🚧, sem apontar para URL externa', async () => {
    const body = await (await fetchResponse({ isProduction: false, path: '/reservas/favicon.svg', tenantFavicon: TENANT_PNG })).text();
    expect(body).toContain('🚧');
    expect(body).toContain(`data:image/png;base64,${TENANT_PNG.bytes.toString('base64')}`);
    expect(body).not.toMatch(/href="https?:/);
  });
});

describe('logos', () => {
  test('o servidor não troca arquivo de logo por ambiente: o mesmo arquivo sai em produção e fora dela', async () => {
    for (const isProduction of [true, false]) {
      expect(await (await fetchResponse({ isProduction, path: '/reservas/logo.svg' })).text()).toBe('<svg>logo</svg>');
      expect(await (await fetchResponse({ isProduction, path: '/painel/logo.svg' })).text()).toBe('<svg>logo</svg>');
    }
  });

  test('o logo não ganha cache imutável', async () => {
    expect((await fetchResponse({ isProduction: false, path: '/painel/logo.svg' })).headers.get('cache-control')).not.toContain('immutable');
  });
});
