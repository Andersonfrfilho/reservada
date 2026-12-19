// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { TenantPackInvalidError } from '@/modules/tenantPack/tenantPack.reader';
import { createTenantPackImporter, type TenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = 'pacote-segmentos';
const SEGMENT_ID = '7b0f1c9e-0000-4000-8000-0000000000a1';

let context: TestContext;
let importer: TenantPackImporter;
let directory: string;

const tenant = (segments: unknown[]) => ({
  format: 'tenant-pack/v1', slug: SLUG, name: 'Pousada dos Segmentos', timezone: 'America/Sao_Paulo',
  businessHours: [{ weekday: 1, opensAt: '08:00', closesAt: '18:00' }],
  siteSettings: {
    tagline: 'Descanso', socialLinks: {}, segments,
    announcement: { isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '', startsOn: '', endsOn: '' },
  },
  units: [{ name: 'Unidade Teste', address: 'Rua Exemplo, 1' }],
});
const packages = [
  { category: 'event', name: 'Salão Festas', priceCents: null, position: 1 },
  { category: 'lodging', name: 'Quarto Azul', priceCents: 30_000, priceNote: 'por noite', includes: '', capacity: '2 pessoas', notes: '', position: 2 },
];
const segment = (packageNames: string[]) => ({ id: SEGMENT_ID, slug: 'casamentos', isEnabled: true, title: 'Casamentos', packageNames });

async function writePack(segments: unknown[]): Promise<void> {
  await Promise.all([writeFile(join(directory, 'tenant.json'), JSON.stringify(tenant(segments))), writeFile(join(directory, 'packages.json'), JSON.stringify(packages))]);
}

beforeAll(async () => {
  context = await createTestContext();
  importer = await createTenantPackImporter({ database, environment });
  directory = await mkdtemp(join(tmpdir(), 'tenant-pack-segments-'));
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('company pack segments (packageNames)', () => {
  test('names become the ids of the company packages, and a second import changes nothing', async () => {
    await writePack([segment(['Salão Festas'])]);
    const first = await importer.import({ directory, isDryRun: false });
    expect(first.report.segments).toEqual({ created: 1, updated: 0, unchanged: 0, removed: 0 });
    const created = await new TenantsService(database).findBySlug(SLUG);
    const salon = (await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId: created.id })).find((item) => item.name === 'Salão Festas');
    expect(created.siteSettings.segments).toEqual([expect.objectContaining({ id: SEGMENT_ID, slug: 'casamentos', packageIds: [salon?.id] })]);
    expect(JSON.stringify(created.siteSettings.segments)).not.toContain('packageNames');
    const second = await importer.import({ directory, isDryRun: false });
    expect(second.report.segments).toEqual({ created: 0, updated: 0, unchanged: 1, removed: 0 });
    expect(second.report.tenant.updated).toBe(0);
  });

  test('a changed list of names updates the segment and keeps its stored photo', async () => {
    const tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
    const imageId = '7b0f1c9e-0000-4000-8000-0000000000b1';
    await new TenantsService(database).mutateSiteSettings({
      tenantId, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, segments: (current.segments ?? []).map((item) => ({ ...item, imageId })) }),
    });
    await writePack([segment(['Salão Festas', 'Quarto Azul'])]);
    const { report } = await importer.import({ directory, isDryRun: false });
    expect(report.segments.updated).toBe(1);
    const [stored] = (await new TenantsService(database).findBySlug(SLUG)).siteSettings.segments ?? [];
    expect(stored?.packageIds).toHaveLength(2);
    expect(stored?.imageId).toBe(imageId);
  });

  test('a package name that is not in the pack is refused before anything is written', async () => {
    await writePack([segment(['Pacote Fantasma'])]);
    await expect(importer.import({ directory, isDryRun: true })).rejects.toBeInstanceOf(TenantPackInvalidError);
  });
});
