// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { EXAMPLE_TENANT_PACK_DIRECTORY } from '@/infra/database/seed';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { MENU_PATH, buildMenuDocument } from '@/modules/legal/legalPageDocument';
import { createTenantPackImporter, type TenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(60_000);

const NOTICE = { isEnabled: true, title: 'Estamos começando!', message: 'Só pedido antecipado, com 1 dia de antecedência.', buttonLabel: 'Entendi, ver cardápio' };
const DISABLED_NOTICE = { isEnabled: false, title: '', message: '', buttonLabel: '' };

let context: TestContext;
let importer: TenantPackImporter;
let ownerToken: string;
let directory: string;

type PublicSite = { photos: { restaurant: string[] }; menuNotice: typeof NOTICE };
const publicSite = async () => dataOf<PublicSite>((await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/site` })).body);

async function readSettings(): Promise<Record<string, unknown>> {
  return dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
}

function saveSettings(settings: Record<string, unknown>) {
  const { brand: _brand, heroPhotoIds: _hero, galleryPhotoIds: _gallery, restaurantPhotoIds: _restaurant, ...form } = settings;
  return context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form });
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  importer = await createTenantPackImporter({ database, environment });
  directory = await mkdtemp(join(tmpdir(), 'table-menu-pack-'));
  await cp(EXAMPLE_TENANT_PACK_DIRECTORY, directory, { recursive: true });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await context.stop();
});

describe('menu notice (Painel > Site)', () => {
  test('without a notice the public site sends it disabled and empty', async () => {
    expect((await publicSite()).menuNotice).toEqual(DISABLED_NOTICE);
  });

  test('the owner saves it and the public site shows it; disabled it goes back to empty', async () => {
    expect((await saveSettings({ ...(await readSettings()), menuNotice: NOTICE })).status).toBe(200);
    expect((await publicSite()).menuNotice).toEqual(NOTICE);
    expect((await saveSettings({ ...(await readSettings()), menuNotice: { ...NOTICE, isEnabled: false } })).status).toBe(200);
    expect((await publicSite()).menuNotice).toEqual(DISABLED_NOTICE);
  });

  test('enabled without title or text is refused', async () => {
    const response = await saveSettings({ ...(await readSettings()), menuNotice: { ...NOTICE, message: '' } });
    expect(response.status).toBe(400);
  });

  test('a form without the notice keeps the stored one', async () => {
    await saveSettings({ ...(await readSettings()), menuNotice: NOTICE });
    const { menuNotice: _notice, ...withoutNotice } = await readSettings();
    expect((await saveSettings(withoutNotice)).status).toBe(200);
    expect((await publicSite()).menuNotice).toEqual(NOTICE);
  });
});

describe('company pack: restaurant photos and menu notice', () => {
  test('the import creates them, a second run leaves them unchanged', async () => {
    const file = join(directory, 'tenant.json');
    const tenant = JSON.parse(await readFile(file, 'utf8')) as { photos: Record<string, string[]>; siteSettings: Record<string, unknown> };
    tenant.photos['restaurant'] = ['photos/gallery-1.png', 'photos/gallery-2.png'];
    tenant.siteSettings['menuNotice'] = { ...NOTICE, message: 'Texto vindo do pacote.' };
    await writeFile(file, JSON.stringify(tenant));
    const first = await importer.import({ directory, isDryRun: false });
    expect(first.report.photos.created).toBeGreaterThanOrEqual(2);
    const site = await publicSite();
    expect(site.photos.restaurant).toHaveLength(2);
    expect(site.menuNotice.message).toBe('Texto vindo do pacote.');
    const second = await importer.import({ directory, isDryRun: false });
    expect(second.report.photos.created + second.report.photos.updated + second.report.photos.removed).toBe(0);
    expect((await publicSite()).photos.restaurant).toEqual(site.photos.restaurant);
  });
});

describe('/cardapio server head', () => {
  const siteHtml = '<!doctype html><html><head><title>Reservada</title><meta name="description" content="x" /></head><body><div id="root"></div></body></html>';
  let root: string;

  async function ask(summary: string): Promise<string> {
    root = await mkdtemp(join(tmpdir(), 'table-menu-static-'));
    const dist = join(root, 'apps/frontend-site/dist');
    await Bun.write(join(dist, 'index.html'), siteHtml);
    const handler = createStaticHandler({
      repositoryRoot: root, loadLegalDocument: async (path) => (path === MENU_PATH ? buildMenuDocument({ siteName: 'Pousada <Teste>', summary }) : undefined),
    });
    const response = await handler(new Request('http://localhost/cardapio/'));
    await rm(root, { recursive: true, force: true });
    return (await response?.text()) ?? '';
  }

  test('prerenders a title and description for /cardapio, escaped, and keeps the app root', async () => {
    const html = await ask('Comida mineira.');
    expect(html).toContain('<title>Cardápio — Pousada &lt;Teste&gt;</title>');
    expect(html).toContain('content="Comida mineira."');
    expect(html).toContain('<div id="root"></div>');
  });

  test('without a restaurant summary the description names the menu and the advance order', async () => {
    expect(await ask('')).toContain('pedido antecipado');
  });
});
