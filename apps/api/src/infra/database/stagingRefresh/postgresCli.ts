// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { $ } from 'bun';

// The connection goes by PG* variables, never in argv: a URL there shows its password to any `ps` in the container.
export function postgresCliEnvironment(databaseUrl: string): Record<string, string> {
  const url = new URL(databaseUrl);
  return {
    PGHOST: url.hostname.replace(/^\[|\]$/g, ''),
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.replace(/^\//, ''),
    ...(url.searchParams.get('sslmode') ? { PGSSLMODE: url.searchParams.get('sslmode') ?? '' } : {}),
  };
}

export function withDatabaseName(params: { readonly databaseUrl: string; readonly databaseName: string }): string {
  const url = new URL(params.databaseUrl);
  url.pathname = `/${params.databaseName}`;
  return url.toString();
}

function commandEnvironment(databaseUrl: string): Record<string, string | undefined> {
  return { PATH: process.env.PATH, HOME: process.env.HOME, ...postgresCliEnvironment(databaseUrl) };
}

export async function restoreDump(params: { readonly databaseUrl: string; readonly dumpPath: string; readonly isReplacing: boolean }): Promise<void> {
  const replaceFlags = params.isReplacing ? ['--clean', '--if-exists'] : [];
  await $`pg_restore --exit-on-error --single-transaction --no-owner --no-privileges ${replaceFlags} --dbname=${postgresCliEnvironment(params.databaseUrl).PGDATABASE ?? ''} ${params.dumpPath}`
    .env(commandEnvironment(params.databaseUrl)).quiet();
}

export async function dumpDatabase(params: { readonly databaseUrl: string; readonly dumpPath: string }): Promise<void> {
  await $`pg_dump --format=custom --no-owner --no-privileges --file=${params.dumpPath}`.env(commandEnvironment(params.databaseUrl)).quiet();
}

// SQL files of this folder only (static text, no value from outside), in one transaction.
export async function runSqlFile(params: { readonly databaseUrl: string; readonly sqlPath: string }): Promise<void> {
  await $`psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --single-transaction --file=${params.sqlPath}`
    .env(commandEnvironment(params.databaseUrl)).quiet();
}
