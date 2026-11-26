// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { EXAMPLE_TENANT_PACK_DIRECTORY } from '@/infra/database/seed';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let packagesService: PackagesService;
let tenantId: string;

async function listByName(): Promise<Map<string, Awaited<ReturnType<PackagesService['list']>>[number]>> {
  return new Map((await packagesService.list({ tenantId })).map((item) => [item.name, item]));
}

beforeAll(async () => {
  context = await createTestContext();
  packagesService = new PackagesService(createReservadaCatalogModule(database));
  const tenant = await new TenantsService(database).findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('T2b.6 card details of the site', () => {
  test('a new tenant starts with the example house and its amenity tags', async () => {
    const packages = await listByName();
    expect(packages.get('Casa do Lago')?.priceNote).toBe('sexta 10h a domingo 18h');
    expect(packages.get('Chalé Jardim')?.amenities).toBe('Banheira, Chuveiro, Frigobar, Ar ou ventilador');
  });

  test('a re-import restores what the pack defines and never duplicates a package', async () => {
    const before = await listByName();
    await packagesService.update({ tenantId, packageId: before.get('Chalé Jardim')?.id ?? '', changes: { amenities: 'Editado no painel' } });
    const importer = await createTenantPackImporter({ database, environment });

    expect((await importer.import({ directory: EXAMPLE_TENANT_PACK_DIRECTORY, isDryRun: false })).report.packages).toEqual({ created: 0, updated: 1, unchanged: 5 });
    const after = await listByName();
    expect(after.size).toBe(before.size);
    expect(after.get('Chalé Jardim')?.amenities).toBe('Banheira, Chuveiro, Frigobar, Ar ou ventilador');
  });

  test('the public showcase carries the amenity tags', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/showcase` });
    const packages = (response.body['data'] as { packages: { name: string; amenities: string }[] }).packages;
    expect(packages.find((item) => item.name === 'Chalé Mirante')?.amenities).toContain('Varanda com rede');
  });
});
