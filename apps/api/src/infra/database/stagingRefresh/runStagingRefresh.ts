// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
//
// Mirrors production into staging (deploy/staging-refresh, a Railway cron in the staging environment, also run by hand).
// Production is only read: its newest encrypted backup and its files bucket. The copy is restored into a temporary
// database on the staging Postgres, migrated to the staging schema, cleaned (guests fictional, no conversations, no
// production secret), checked for personal data left behind, and only then replaces the staging database in one transaction.
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { $ } from 'bun';
import postgres from 'postgres';

import { createLogger } from '@/shared/logging/logger';

import { mirrorReferencedObjects } from './bucketMirror';
import { fetchLatestBackup } from './encryptedBackup';
import { dumpDatabase, restoreDump, runSqlFile, withDatabaseName } from './postgresCli';
import { SOURCE_DATABASE_NAME } from './stagingRefresh.constant';
import { parseStagingRefreshEnvironment, type StagingRefreshEnvironment } from './stagingRefreshEnvironment';
import { applyStagingKeepers, readStagingKeepers } from './stagingKeepers';

const logger = createLogger('database.staging-refresh');
const MIGRATE_SCRIPT = new URL('../migrate.ts', import.meta.url).pathname;
const SANITIZE_SQL = new URL('./sanitizeProductionCopy.sql', import.meta.url).pathname;
const PERSONAL_DATA_GATE_SQL = new URL('./assertNoPersonalData.sql', import.meta.url).pathname;

async function recreateSourceDatabase(adminUrl: string): Promise<void> {
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`drop database if exists ${SOURCE_DATABASE_NAME} with (force)`);
  await admin.unsafe(`create database ${SOURCE_DATABASE_NAME}`);
  await admin.end({ timeout: 5 });
}

async function dropSourceDatabase(adminUrl: string): Promise<void> {
  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`drop database if exists ${SOURCE_DATABASE_NAME} with (force)`);
  await admin.end({ timeout: 5 });
}

// The app's own migrations bring the production copy to the staging schema; the app config only needs to parse.
async function migrateToStagingSchema(params: { readonly databaseUrl: string; readonly tenantSlug: string }): Promise<void> {
  await $`bun ${MIGRATE_SCRIPT}`.env({
    PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', DATABASE_URL: params.databaseUrl,
    JWT_SECRET: randomBytes(48).toString('base64'), PUBLIC_BASE_URL: 'http://localhost', PANEL_ORIGIN: 'http://localhost',
    SITE_ORIGIN: 'http://localhost', WHATSAPP_MODE: 'simulator', DEFAULT_TENANT_SLUG: params.tenantSlug,
  }).quiet();
}

async function buildCleanCopy(params: { readonly environment: StagingRefreshEnvironment; readonly workDirectory: string; readonly sourceUrl: string }): Promise<string> {
  const { cycle, dumpPath } = await fetchLatestBackup({ environment: params.environment, workDirectory: params.workDirectory });
  logger.info('backup fetched', { stamp: cycle.stamp, lastMigration: cycle.lastMigration });
  await restoreDump({ databaseUrl: params.sourceUrl, dumpPath, isReplacing: false });
  await rm(dumpPath, { force: true });
  await migrateToStagingSchema({ databaseUrl: params.sourceUrl, tenantSlug: params.environment.DEFAULT_TENANT_SLUG });
  await runSqlFile({ databaseUrl: params.sourceUrl, sqlPath: SANITIZE_SQL });

  const staging = postgres(params.environment.DATABASE_URL, { max: 2, onnotice: () => undefined });
  const source = postgres(params.sourceUrl, { max: 2, onnotice: () => undefined });
  const keepers = await readStagingKeepers({ staging, tenantSlug: params.environment.DEFAULT_TENANT_SLUG });
  const report = await applyStagingKeepers({ source, keepers, tenantSlug: params.environment.DEFAULT_TENANT_SLUG });
  await Promise.all([staging.end({ timeout: 5 }), source.end({ timeout: 5 })]);
  logger.info('staging logins and integrations kept', report);

  await runSqlFile({ databaseUrl: params.sourceUrl, sqlPath: PERSONAL_DATA_GATE_SQL });
  const cleanDumpPath = join(params.workDirectory, 'clean.dump');
  await dumpDatabase({ databaseUrl: params.sourceUrl, dumpPath: cleanDumpPath });
  return cleanDumpPath;
}

export async function runStagingRefresh(source: Record<string, string | undefined>): Promise<void> {
  const environment = parseStagingRefreshEnvironment(source);
  const sourceUrl = withDatabaseName({ databaseUrl: environment.DATABASE_URL, databaseName: SOURCE_DATABASE_NAME });
  const workDirectory = await mkdtemp(join(tmpdir(), 'staging-refresh-'));
  try {
    await recreateSourceDatabase(environment.DATABASE_URL);
    const cleanDumpPath = await buildCleanCopy({ environment, workDirectory, sourceUrl });
    // One transaction: if anything fails here staging stays exactly as it was.
    await restoreDump({ databaseUrl: environment.DATABASE_URL, dumpPath: cleanDumpPath, isReplacing: true });
    logger.info('staging database replaced');
    const staging = postgres(environment.DATABASE_URL, { max: 2, onnotice: () => undefined });
    const files = await mirrorReferencedObjects({ staging, environment });
    await staging.end({ timeout: 5 });
    logger.info('files mirrored', files);
  } finally {
    await dropSourceDatabase(environment.DATABASE_URL);
    await rm(workDirectory, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    await runStagingRefresh(process.env);
    logger.info('staging refresh completed');
  } catch (error) {
    logger.error('staging refresh failed', { error: error instanceof Error ? error.message : 'unknown' });
    process.exitCode = 1;
  }
}
