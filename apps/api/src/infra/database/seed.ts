// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { environment, type Environment } from '@/config/environment';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { StaffUsersService } from '@/modules/staff/staffUsers.service';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database, type Database } from './connection';
import { runMigrations } from './migrate';
import menuItemsSeed from './seed-data/menuItems.json';
import { SEED_FAQ, SEED_MENU_OPTIONS, SEED_PACKAGES, SEED_TENANT, buildSeedSiteSettings } from './seed-data/sitioDaVeinha.seed';

const logger = createLogger('database.seed');
const SEED_IP = 'seed';
const OWNER_NAME = 'Dono do Sítio';

export async function seedSitioDaVeinha(params: { readonly database: Database; readonly environment: Environment }): Promise<{ created: boolean }> {
  const tenantsService = new TenantsService(params.database);
  const slug = params.environment.DEFAULT_TENANT_SLUG;
  if (await tenantsService.findBySlugOrUndefined(slug)) return { created: false };
  const { SEED_OWNER_EMAIL: email, SEED_OWNER_PASSWORD: password } = params.environment;
  if (!email || !password) throw new Error('SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD are required to seed a new tenant');

  const tenant = await tenantsService.create({
    slug, ...SEED_TENANT, siteSettings: buildSeedSiteSettings({ reservationUrl: `${params.environment.PUBLIC_BASE_URL}/reservas/` }),
  });
  const staffUsersService = new StaffUsersService(params.database, await createStaffUserModule(params));
  const owner = await staffUsersService.createInitialOwner({ tenantId: tenant.id, ip: SEED_IP, name: OWNER_NAME, email, password });
  const actor = { tenantId: tenant.id, actorId: owner.id, ip: SEED_IP };

  const botSettings = new BotSettingsService(params.database);
  const packagesService = new PackagesService(params.database);
  const menuItemsService = new MenuItemsService(params.database);
  await Promise.all([
    ...SEED_MENU_OPTIONS.map((input) => botSettings.createMenuOption({ ...actor, input })),
    ...SEED_FAQ.map((input) => botSettings.createFaq({ ...actor, input })),
    ...SEED_PACKAGES.map((input) => packagesService.create({ ...actor, input })),
    ...menuItemsSeed.map((item) => menuItemsService.create({
      ...actor,
      input: { ...item, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null },
    })),
  ]);
  return { created: true };
}

if (import.meta.main) {
  await runMigrations();
  const { created } = await seedSitioDaVeinha({ database, environment });
  logger.info(created ? 'tenant seeded' : 'tenant already exists, nothing to seed', { slug: environment.DEFAULT_TENANT_SLUG });
  await closeDatabase();
}
