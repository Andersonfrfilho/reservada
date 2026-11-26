// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DuplicateSlugError } from '@adatechnology/content-contracts';
import { CreateQuickReplyUseCase, ListQuickRepliesUseCase, QuickReplyRepository } from '@adatechnology/meta-whatsapp-module';

import { environment, resolveAppEnvironment, type Environment } from '@/config/environment';
import { createReservadaContentModule } from '@/modules/content/contentModule';
import { BotSettingsService } from '@/modules/bot/botSettings.service';
import type { CatalogModule } from '@adatechnology/catalog-module';

import { CATALOG_NAME, CatalogDirectory, PACKAGE_SECTION, createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { ProductImagesStore } from '@/modules/catalog/productImages';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { StaffUsersService } from '@/modules/staff/staffUsers.service';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database, type Database } from './connection';
import { runMigrations } from './migrate';
import menuItemsSeed from './seed-data/menuItems.json';
import { SEED_QUICK_REPLIES } from './seed-data/quickReplies.seed';
import { SAMPLE_NEWS_POST } from './seed-data/sampleNewsPost.seed';
import { SEED_PROTOTYPE_CHALETS } from './seed-data/prototypeLodging.seed';
import { HOUSE_PACKAGE_NAME, LEGACY_HOUSE_PACKAGE_NAME, SEED_FAQ, SEED_MENU_OPTIONS, SEED_PACKAGES, SEED_TENANT, buildSeedSiteSettings } from './seed-data/sitioDaVeinha.seed';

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
    slug, ...SEED_TENANT, siteSettings: buildSeedSiteSettings({ reservationUrl: `${params.environment.PUBLIC_BASE_URL}/reservas/#disponibilidade` }),
  });
  const staffUsersService = new StaffUsersService(params.database, await createStaffUserModule(params));
  const owner = await staffUsersService.createInitialOwner({ tenantId: tenant.id, ip: SEED_IP, name: OWNER_NAME, email, password });
  const actor = { tenantId: tenant.id, actorId: owner.id, ip: SEED_IP };

  const botSettings = new BotSettingsService(params.database);
  const catalog = createReservadaCatalogModule(params.database);
  const packagesService = new PackagesService(catalog);
  const menuItemsService = new MenuItemsService(catalog);
  await prepareCatalogs({ catalog, tenantId: tenant.id, menuCategories: [...new Set(menuItemsSeed.map((item) => item.category.trim()))] });
  await botSettings.ensureMenuOptions({ tenantId: tenant.id, options: SEED_MENU_OPTIONS });
  await Promise.all([
    ...SEED_FAQ.map((input) => botSettings.createFaq({ ...actor, input })),
    ...SEED_PACKAGES.map((input) => packagesService.create({ tenantId: tenant.id, input })),
    ...menuItemsSeed.map((item) => menuItemsService.create({
      tenantId: tenant.id,
      input: { ...item, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null },
    })),
  ]);
  return { created: true };
}

// Idempotent, by action: a tenant that predates an option (like "Ver no site") gets the row on the next `db:seed`.
export async function seedMenuOptions(params: { readonly database: Database; readonly environment: Environment }): Promise<{ created: number }> {
  const tenant = await new TenantsService(params.database).findBySlugOrUndefined(params.environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return { created: 0 };
  return new BotSettingsService(params.database).ensureMenuOptions({ tenantId: tenant.id, options: SEED_MENU_OPTIONS });
}

// Idempotent, by package name: also runs on a tenant that already exists (the prototype's chalets arrived after it).
// Demo data of the prototype, never for production.
export async function seedPrototypeLodging(params: { readonly database: Database; readonly environment: Environment }): Promise<{ created: number }> {
  if (resolveAppEnvironment(params.environment) === 'production') return { created: 0 };
  const tenant = await new TenantsService(params.database).findBySlugOrUndefined(params.environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return { created: 0 };
  const packagesService = new PackagesService(createReservadaCatalogModule(params.database));
  const existingNames = new Set((await packagesService.list({ tenantId: tenant.id })).map((item) => item.name));
  const missing = SEED_PROTOTYPE_CHALETS.filter((chalet) => !existingNames.has(chalet.name));
  const images = new ProductImagesStore(params.database);
  await missing.reduce<Promise<unknown>>(async (previous, { photoFile, ...input }) => {
    await previous;
    const bytes = new Uint8Array(await Bun.file(new URL(`./seed-data/photos/${photoFile}`, import.meta.url)).arrayBuffer());
    const { url } = await images.save({ tenantId: tenant.id, bytes });
    return packagesService.create({ tenantId: tenant.id, input: { ...input, photoUrl: url } });
  }, Promise.resolve());
  await applyPrototypeCardDetails({ packagesService, tenantId: tenant.id });
  return { created: missing.length };
}

// Additive and idempotent: the house gets the prototype's title only while the old one stands (and the new one is free),
// and a chalet gets its amenity tags only while it has none, so edits made in the panel are never overwritten.
async function applyPrototypeCardDetails(params: { readonly packagesService: PackagesService; readonly tenantId: string }): Promise<void> {
  const { packagesService, tenantId } = params;
  const packages = await packagesService.list({ tenantId });
  const legacyHouse = packages.find((item) => item.name === LEGACY_HOUSE_PACKAGE_NAME);
  if (legacyHouse && !packages.some((item) => item.name === HOUSE_PACKAGE_NAME)) {
    await packagesService.update({ tenantId, packageId: legacyHouse.id, changes: { name: HOUSE_PACKAGE_NAME } });
  }
  const chaletsWithoutAmenities = SEED_PROTOTYPE_CHALETS.flatMap((chalet) => {
    const stored = packages.find((item) => item.name === chalet.name);
    return stored && stored.amenities === '' && chalet.amenities !== undefined ? [{ id: stored.id, amenities: chalet.amenities }] : [];
  });
  await Promise.all(chaletsWithoutAmenities.map(({ id, amenities }) => packagesService.update({ tenantId, packageId: id, changes: { amenities } })));
}

// Idempotent, by slug: one example post, left as a draft so nothing reaches the public site until the owner publishes.
// Adds the quick replies whose shortcut the tenant does not have yet; a shortcut already in use is left as the team wrote it.
export async function seedQuickReplies(params: { readonly database: Database; readonly environment: Environment }): Promise<{ created: number }> {
  const tenant = await new TenantsService(params.database).findBySlugOrUndefined(params.environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return { created: 0 };
  const repository = new QuickReplyRepository(params.database);
  const existing = await new ListQuickRepliesUseCase(repository).execute({ companyId: tenant.id });
  const taken = new Set(existing.map((reply) => reply.shortcut));
  const missing = SEED_QUICK_REPLIES.filter((reply) => !taken.has(reply.shortcut));
  const create = new CreateQuickReplyUseCase(repository);
  await missing.reduce<Promise<unknown>>((previous, reply) => previous.then(() => create.execute({ companyId: tenant.id, ...reply })), Promise.resolve());
  return { created: missing.length };
}

export async function seedSampleNewsPost(params: { readonly database: Database; readonly environment: Environment }): Promise<{ created: boolean }> {
  const tenant = await new TenantsService(params.database).findBySlugOrUndefined(params.environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return { created: false };
  const content = createReservadaContentModule(params);
  try {
    await content.useCases.createPost.execute({ companyId: tenant.id, input: SAMPLE_NEWS_POST });
    return { created: true };
  } catch (error) {
    if (error instanceof DuplicateSlugError) return { created: false };
    throw error;
  }
}

// Catalogs and sections first, one at a time: products created in parallel would race to create them.
async function prepareCatalogs(params: { readonly catalog: CatalogModule; readonly tenantId: string; readonly menuCategories: readonly string[] }): Promise<void> {
  const directory = new CatalogDirectory(params.catalog);
  const { tenantId } = params;
  const packagesCatalogId = await directory.catalogId({ tenantId, name: CATALOG_NAME.PACKAGES });
  const menuCatalogId = await directory.catalogId({ tenantId, name: CATALOG_NAME.MENU });
  const sections = [
    ...Object.values(PACKAGE_SECTION).map((name) => ({ catalogId: packagesCatalogId, name })),
    ...params.menuCategories.map((name) => ({ catalogId: menuCatalogId, name })),
  ];
  await sections.reduce<Promise<unknown>>((previous, section) => previous.then(() => directory.sectionId({ tenantId, ...section })), Promise.resolve());
}

if (import.meta.main) {
  await runMigrations();
  const { created } = await seedSitioDaVeinha({ database, environment });
  logger.info(created ? 'tenant seeded' : 'tenant already exists, nothing to seed', { slug: environment.DEFAULT_TENANT_SLUG });
  const menuOptions = await seedMenuOptions({ database, environment });
  logger.info('menu options seeded', { created: menuOptions.created });
  const lodging = await seedPrototypeLodging({ database, environment });
  logger.info('prototype lodging seeded', { slug: environment.DEFAULT_TENANT_SLUG, created: lodging.created });
  const news = await seedSampleNewsPost({ database, environment });
  logger.info('sample news post seeded', { created: news.created });
  const quickReplies = await seedQuickReplies({ database, environment });
  logger.info('quick replies seeded', { created: quickReplies.created });
  await closeDatabase();
}
