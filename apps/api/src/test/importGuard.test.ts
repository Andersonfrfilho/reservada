// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import postgres from 'postgres';

import { environment } from '@/config/environment';
import { maskDatabaseTarget } from '@/infra/database/importGuard';

setDefaultTimeout(120_000);

const DATABASE_NAME = 'reservada_import_guard_test';
const API_ROOT = join(import.meta.dir, '../..');
const PACK_DIRECTORY = join(API_ROOT, 'src/infra/database/tenant-packs/pousada-exemplo');
const withDatabase = (name: string): string => {
  const url = new URL(environment.DATABASE_URL);
  url.pathname = `/${name}`;
  return url.toString();
};
const targetUrl = withDatabase(DATABASE_NAME);
const admin = postgres(withDatabase('postgres'), { max: 1, onnotice: () => undefined });

async function runScript(script: string, args: readonly string[]): Promise<{ readonly code: number; readonly output: string }> {
  const child = Bun.spawn(['bun', script, ...args], {
    cwd: API_ROOT, stdout: 'pipe', stderr: 'pipe',
    env: { ...process.env, DATABASE_URL: targetUrl },
  });
  const [output, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { code, output: output + errors };
}

const countTenants = async (): Promise<number> => {
  const client = postgres(targetUrl, { max: 1 });
  try {
    const [row] = await client`select count(*)::int as total from tenants`;
    return row?.total ?? -1;
  } finally {
    await client.end();
  }
};

beforeAll(async () => {
  await admin.unsafe(`drop database if exists ${DATABASE_NAME}`);
  await admin.unsafe(`create database ${DATABASE_NAME}`);
});

afterAll(async () => {
  await admin.unsafe(`drop database if exists ${DATABASE_NAME}`);
  await admin.end();
});

describe('maskDatabaseTarget', () => {
  test('keeps host, port and database only', () => {
    expect(maskDatabaseTarget('postgres://someone:secret@db.internal:5442/mydb')).toBe('db.internal:5442/mydb');
  });
});

describe('tenant pack import guard', () => {
  test('refuses a database without migrations and does not apply them', async () => {
    const result = await runScript('src/infra/database/importTenantPack.ts', [PACK_DIRECTORY, '--yes']);
    expect(result.code).toBe(2);
    expect(result.output).toContain(`localhost:5442/${DATABASE_NAME}`);
    expect(result.output).toContain('migrations');
    expect(result.output).not.toContain('secret');
    const client = postgres(targetUrl, { max: 1 });
    const [row] = await client`select to_regclass('public.tenants') as name`;
    await client.end();
    expect(row?.name).toBeNull();
  });

  test('writes to DATABASE_URL (not the env file database) only with --yes', async () => {
    const migrated = await runScript('src/infra/database/migrate.ts', []);
    expect(migrated.code).toBe(0);

    const withoutConfirmation = await runScript('src/infra/database/importTenantPack.ts', [PACK_DIRECTORY]);
    expect(withoutConfirmation.code).toBe(2);
    expect(withoutConfirmation.output).toContain('pousada-exemplo');
    expect(withoutConfirmation.output).toContain('Nada foi gravado');
    expect(await countTenants()).toBe(0);

    const dryRun = await runScript('src/infra/database/importTenantPack.ts', [PACK_DIRECTORY, '--dry-run']);
    expect(dryRun.code).toBe(0);
    expect(await countTenants()).toBe(0);

    const confirmed = await runScript('src/infra/database/importTenantPack.ts', [PACK_DIRECTORY, '--yes']);
    expect(confirmed.code).toBe(0);
    expect(confirmed.output).toContain('Importação concluída');
    expect(await countTenants()).toBe(1);
  });
});
