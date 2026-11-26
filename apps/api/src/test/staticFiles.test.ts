// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { createStaticHandler } from '@/infra/http/staticFiles';

const PRODUCTION_ICON = '<svg>producao</svg>';
const STAGING_ICON = '<svg>homologacao</svg>';
let repositoryRoot: string;

const LOGO_NAMES = ['logo-veinha', 'logo-veinha-mark', 'logo-veinha-light'] as const;

async function writeFavicons(directory: string): Promise<void> {
  await mkdir(join(directory, 'assets'), { recursive: true });
  const logos = LOGO_NAMES.flatMap((name) => [`${name}.svg`, `assets/${name}.svg`].map((file) => writeFile(join(directory, file), `<svg>${name} producao</svg>`)));
  const stagingLogos = LOGO_NAMES.flatMap((name) => [`${name}-staging.svg`, `assets/${name}-staging.svg`].map((file) => writeFile(join(directory, file), `<svg>${name} homologacao</svg>`)));
  await Promise.all([writeFile(join(directory, 'favicon.svg'), PRODUCTION_ICON), writeFile(join(directory, 'favicon-staging.svg'), STAGING_ICON), ...logos, ...stagingLogos]);
}

async function fetchText(params: { readonly isProduction: boolean; readonly path: string }): Promise<string | undefined> {
  const handler = createStaticHandler({ repositoryRoot, isProduction: params.isProduction });
  const response = await handler(new Request(`http://localhost${params.path}`));
  return response?.text();
}

beforeAll(async () => {
  repositoryRoot = await mkdtemp(join(tmpdir(), 'reservada-static-'));
  await Promise.all([writeFavicons(join(repositoryRoot, 'apps/frontend-site/dist')), writeFavicons(join(repositoryRoot, 'apps/frontend-panel/dist'))]);
});

afterAll(async () => {
  await rm(repositoryRoot, { recursive: true, force: true });
});

describe('favicon por ambiente', () => {
  test('produção serve a marca pura', async () => {
    expect(await fetchText({ isProduction: true, path: '/reservas/favicon.svg' })).toBe(PRODUCTION_ICON);
    expect(await fetchText({ isProduction: true, path: '/painel/favicon.svg' })).toBe(PRODUCTION_ICON);
  });

  test('fora de produção serve a marca com o selo de homologação', async () => {
    expect(await fetchText({ isProduction: false, path: '/reservas/favicon.svg' })).toBe(STAGING_ICON);
    expect(await fetchText({ isProduction: false, path: '/painel/favicon.svg' })).toBe(STAGING_ICON);
  });
});

describe('logo por ambiente', () => {
  const LOGO_PATHS = ['/reservas/logo-veinha.svg', '/reservas/logo-veinha-mark.svg', '/reservas/logo-veinha-light.svg',
    '/painel/assets/logo-veinha.svg', '/painel/assets/logo-veinha-mark.svg'] as const;

  test('produção serve os logos de sempre', async () => {
    for (const path of LOGO_PATHS) expect(await fetchText({ isProduction: true, path })).toMatch(/producao<\/svg>$/);
  });

  test('fora de produção o site e o painel servem o logo com o selo de homologação, no mesmo caminho', async () => {
    for (const path of LOGO_PATHS) expect(await fetchText({ isProduction: false, path })).toMatch(/homologacao<\/svg>$/);
    expect(await fetchText({ isProduction: false, path: '/reservas/logo-veinha.svg' })).toBe('<svg>logo-veinha homologacao</svg>');
    expect(await fetchText({ isProduction: false, path: '/painel/assets/logo-veinha-mark.svg' })).toBe('<svg>logo-veinha-mark homologacao</svg>');
  });

  test('o logo trocado não ganha cache imutável', async () => {
    const handler = createStaticHandler({ repositoryRoot, isProduction: false });
    const response = await handler(new Request('http://localhost/painel/assets/logo-veinha.svg'));
    expect(response?.headers.get('cache-control')).not.toContain('immutable');
  });
});
