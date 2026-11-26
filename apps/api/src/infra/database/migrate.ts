// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { runMetaWhatsAppMigrations } from '@adatechnology/meta-whatsapp-module';
import { runCatalogMigrations } from '@adatechnology/catalog-module';
import { runContentMigrations } from '@adatechnology/content-module';
import { runCustomerMigrations } from '@adatechnology/customer-module';
import { runNotificationMigrations } from '@adatechnology/notification-module';
import { runUserMigrations } from '@adatechnology/user-module';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { ensureWelcomeStickerTables } from '@/modules/bot/welcomeSticker/welcomeSticker.table';
import { ensureWhatsAppMediaTable } from '@/modules/whatsapp/postgresMediaStorage';
import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database } from './connection';

const logger = createLogger('database.migrate');
export const MIGRATIONS_FOLDER = new URL('../../../drizzle', import.meta.url).pathname;

export async function runMigrations(): Promise<void> {
  // SDK schemas first: app migrations 0003/0004/0005 copy the old staff, menu, packages and robot texts into them.
  await runUserMigrations({ db: database, migrate });
  await runCatalogMigrations({ db: database, migrate });
  await runNotificationMigrations({ db: database, migrate });
  await runContentMigrations({ db: database, migrate });
  await runCustomerMigrations({ db: database, migrate });
  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
  // The module keeps its own journal (drizzle.meta_whatsapp_migrations) in the `meta_whatsapp` schema.
  await runMetaWhatsAppMigrations({ db: database, migrate, layout: 'journal' });
  // Outside the drizzle journal on purpose (see postgresMediaStorage.ts).
  await ensureWhatsAppMediaTable(database);
  await ensureWelcomeStickerTables(database);
}

if (import.meta.main) {
  await runMigrations();
  logger.info('migrations applied');
  await closeDatabase();
}
