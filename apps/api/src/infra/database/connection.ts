// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import { environment } from '@/config/environment';

import { DATABASE_POOL_SIZE } from './databasePool.constant';
import * as schema from './schema';

export type Database = PostgresJsDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DatabaseExecutor = Database | Transaction;

export const sqlClient = postgres(environment.DATABASE_URL, {
  max: DATABASE_POOL_SIZE,
  onnotice: () => undefined,
});

export const database: Database = drizzle(sqlClient, { schema });

export async function closeDatabase(): Promise<void> {
  await sqlClient.end({ timeout: 5 });
}
