// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { runMetaWhatsAppMigrations } from '@adatechnology/meta-whatsapp-module';
import { runCatalogMigrations } from '@adatechnology/catalog-module';
import { runCouponMigrations } from '@adatechnology/coupon-module';
import { runContentMigrations } from '@adatechnology/content-module';
import { runExpenseMigrations } from '@adatechnology/expense-module';
import { runExchangeRatesMigrations } from '@adatechnology/exchange-rates-module';
import { runJobQueueMigrations } from '@adatechnology/job-queue-module';
import { runLinkHubMigrations } from '@adatechnology/link-hub-module';
import { runCustomerMigrations } from '@adatechnology/customer-module';
import { runRecipeMigrations } from '@adatechnology/recipe-module';
import { runPaymentMigrations } from '@adatechnology/payment-module';
import { runNotificationMigrations } from '@adatechnology/notification-module';
import { runUserMigrations } from '@adatechnology/user-module';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database } from './connection';

const logger = createLogger('database.migrate');
export const MIGRATIONS_FOLDER = new URL('../../../drizzle', import.meta.url).pathname;

export async function runMigrations(): Promise<void> {
  // SDK schemas first: app migrations 0003/0004/0005 and 0031 copy the old staff, menu, packages and robot texts into them.
  await runUserMigrations({ db: database, migrate });
  await runCatalogMigrations({ db: database, migrate });
  await runNotificationMigrations({ db: database, migrate });
  await runContentMigrations({ db: database, migrate });
  await runLinkHubMigrations({ db: database, migrate });
  await runExchangeRatesMigrations({ db: database, migrate });
  await runCustomerMigrations({ db: database, migrate });
  await runCouponMigrations({ db: database, migrate });
  await runRecipeMigrations({ db: database, migrate });
  await runExpenseMigrations({ db: database, migrate });
  await runJobQueueMigrations({ db: database, migrate });
  await runPaymentMigrations({ db: database, migrate });
  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
  // The module keeps its own journal (drizzle.meta_whatsapp_migrations) in the `meta_whatsapp` schema.
  await runMetaWhatsAppMigrations({ db: database, migrate, layout: 'journal' });
}

if (import.meta.main) {
  await runMigrations();
  logger.info('migrations applied');
  await closeDatabase();
}
