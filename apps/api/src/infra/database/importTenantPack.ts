// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/importTenantPack.ts <pack directory> [--dry-run]   (or: make tenant-import PACK=<dir>)
import { resolve } from 'node:path';

import { environment } from '@/config/environment';
import { TenantPackInvalidError } from '@/modules/tenantPack/tenantPack.reader';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { formatReport, type InitialOwner } from '@/modules/tenantPack/tenantPack.types';

import { closeDatabase, database } from './connection';
import { runMigrations } from './migrate';

const OWNER_NAME = 'Proprietário';

function readOwner(): InitialOwner | undefined {
  const { SEED_OWNER_EMAIL: email, SEED_OWNER_PASSWORD: password } = environment;
  return email && password ? { name: OWNER_NAME, email, password } : undefined;
}

const UNDEFINED_TABLE_CODE = '42P01';

function isMissingTableError(error: unknown): boolean {
  const cause = typeof error === 'object' && error !== null && 'cause' in error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === UNDEFINED_TABLE_CODE;
}

const write = (line: string): void => void process.stdout.write(`${line}\n`);

async function main(): Promise<number> {
  const directory = process.argv.slice(2).find((argument) => !argument.startsWith('--'));
  if (!directory) {
    write('Informe o diretório do pacote: make tenant-import PACK=<dir> [DRY_RUN=1]');
    return 2;
  }
  const isDryRun = process.argv.includes('--dry-run');
  try {
    if (!isDryRun) await runMigrations();
    const importer = await createTenantPackImporter({ database, environment });
    const { slug, report } = await importer.import({ directory: resolve(directory), isDryRun, owner: readOwner() });
    write(`${isDryRun ? 'Simulação (nada foi gravado)' : 'Importação concluída'}: ${slug}`);
    formatReport(report).forEach(write);
    return 0;
  } catch (error) {
    if (isMissingTableError(error)) {
      write('O banco ainda não tem as tabelas: rode make db-migrate antes (a simulação não aplica migrations).');
      return 2;
    }
    if (!(error instanceof TenantPackInvalidError)) throw error;
    write(`${error.message}:`);
    error.issues.forEach((issue) => write(`  - ${issue.file}: ${issue.message}`));
    return 1;
  } finally {
    await closeDatabase();
  }
}

process.exitCode = await main();
