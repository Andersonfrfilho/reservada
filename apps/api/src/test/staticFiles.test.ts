// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { createStaticHandler } from '@/infra/http/staticFiles';

const PRODUCTION_ICON = '<svg>producao</svg>';
const STAGING_ICON = '<svg>homologacao</svg>';
let repositoryRoot: string;

async function writeFavicons(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await Promise.all([writeFile(join(directory, 'favicon.svg'), PRODUCTION_ICON), writeFile(join(directory, 'favicon-staging.svg'), STAGING_ICON)]);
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
