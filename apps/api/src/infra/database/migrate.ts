// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { createLogger } from '@/shared/logging/logger';

import { closeDatabase, database } from './connection';

const logger = createLogger('database.migrate');
export const MIGRATIONS_FOLDER = new URL('../../../drizzle', import.meta.url).pathname;

export async function runMigrations(): Promise<void> {
  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
}

if (import.meta.main) {
  await runMigrations();
  logger.info('migrations applied');
  await closeDatabase();
}
