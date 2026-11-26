// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { seedPrototypeLodging } from '@/infra/database/seed';
import { HOUSE_PACKAGE_NAME, LEGACY_HOUSE_PACKAGE_NAME } from '@/infra/database/seed-data/sitioDaVeinha.seed';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, type TestContext } from './testApplication';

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
});

afterAll(async () => {
  await context.stop();
});

describe('T2b.6 card details of the site', () => {
  test('a new tenant starts with the house titled Casa da Roça', async () => {
    expect((await listByName()).has(HOUSE_PACKAGE_NAME)).toBe(true);
  });

  test('the seed renames the legacy house title, fills empty amenity tags and keeps edits, idempotently', async () => {
    const house = (await listByName()).get(HOUSE_PACKAGE_NAME);
    await packagesService.update({ tenantId, packageId: house?.id ?? '', changes: { name: LEGACY_HOUSE_PACKAGE_NAME } });

    expect((await seedPrototypeLodging({ database, environment })).created).toBe(5);
    const afterFirstRun = await listByName();
    expect(afterFirstRun.has(LEGACY_HOUSE_PACKAGE_NAME)).toBe(false);
    expect(afterFirstRun.get(HOUSE_PACKAGE_NAME)?.priceNote).toBe('sexta 10h a domingo 18h');
    expect(afterFirstRun.get('Chalé 2')?.amenities).toBe('Banheira, Chuveiro, Frigobar, Ar ou ventilador');

    await packagesService.update({ tenantId, packageId: afterFirstRun.get('Chalé 2')?.id ?? '', changes: { amenities: 'Editado no painel' } });
    await packagesService.update({ tenantId, packageId: afterFirstRun.get('Chalé 3')?.id ?? '', changes: { amenities: '' } });

    expect((await seedPrototypeLodging({ database, environment })).created).toBe(0);
    const afterSecondRun = await listByName();
    expect(afterSecondRun.size).toBe(afterFirstRun.size);
    expect(afterSecondRun.get('Chalé 2')?.amenities).toBe('Editado no painel');
    expect(afterSecondRun.get('Chalé 3')?.amenities).toBe('Varanda com rede, Chuveiro, Frigobar, Ar ou ventilador');
  });

  test('the public showcase carries the amenity tags', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/showcase` });
    const packages = (response.body['data'] as { packages: { name: string; amenities: string }[] }).packages;
    expect(packages.find((item) => item.name === 'Chalé 1')?.amenities).toContain('Acessível');
  });
});
