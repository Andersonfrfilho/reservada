// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { SQL } from 'bun';
import { drizzle as drizzleBunSql } from 'drizzle-orm/bun-sql';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import { environment } from '@/config/environment';

import * as schema from './schema';

export type Database = PostgresJsDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DatabaseExecutor = Database | Transaction;

export const sqlClient = postgres(environment.DATABASE_URL, {
  max: 10,
  onnotice: () => undefined,
});

export const database: Database = drizzle(sqlClient, { schema });

// The coupon module binds `Date` values in raw SQL, which the postgres.js driver refuses once Drizzle is attached (it hands dates through untouched);
// Bun's own driver, the one the module documents, takes them. Same database, a small separate pool, used only by the coupon module.
const bunSqlClient = new SQL(environment.DATABASE_URL, { max: 4 });
export const couponDatabase = drizzleBunSql(bunSqlClient);

export async function closeDatabase(): Promise<void> {
  await bunSqlClient.close();
  await sqlClient.end({ timeout: 5 });
}
