// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { join } from 'node:path';

import { environment, type Environment } from '@/config/environment';
import { seedExampleRecipes } from '@/modules/recipes/exampleRecipes';
import { seedExampleCustomers } from '@/modules/customers/exampleCustomers';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import type { ImportTenantPackResult } from '@/modules/tenantPack/tenantPack.importer';
import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database, type Database } from './connection';
import { runMigrations } from './migrate';

const logger = createLogger('database.seed');
const OWNER_NAME = 'Proprietário';

export const EXAMPLE_TENANT_PACK_DIRECTORY = join(import.meta.dir, 'tenant-packs', 'pousada-exemplo');

// Development and test data: the example company ("Pousada Exemplo"), loaded like any other company pack.
export async function seedExampleTenant(params: { readonly database: Database; readonly environment: Environment }): Promise<ImportTenantPackResult> {
  const { SEED_OWNER_EMAIL: email, SEED_OWNER_PASSWORD: password } = params.environment;
  if (!email || !password) throw new Error('SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD are required to seed a new tenant');
  const importer = await createTenantPackImporter(params);
  return importer.import({ directory: EXAMPLE_TENANT_PACK_DIRECTORY, isDryRun: false, owner: { name: OWNER_NAME, email, password } });
}

if (import.meta.main) {
  await runMigrations();
  const { slug, report } = await seedExampleTenant({ database, environment });
  const tenant = await new TenantsService(database).findBySlug(slug);
  await seedExampleCustomers({ database, tenantId: tenant.id });
  await seedExampleRecipes({ database, tenantId: tenant.id });
  logger.info('example tenant seeded', { slug, tenant: report.tenant, packages: report.packages, menuItems: report.menuItems });
  await closeDatabase();
}
