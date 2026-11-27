// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/importTenantPack.ts <pack directory> [--dry-run] [--yes]   (or: make tenant-import PACK=<dir> [DRY_RUN=1] [CONFIRM=1])
// Writing needs --yes; this script never applies migrations (run make db-migrate on the intended database first).
import { resolve } from 'node:path';

import { createApplication } from '@/app';
import { environment } from '@/config/environment';
import { readTenantPack, TenantPackInvalidError } from '@/modules/tenantPack/tenantPack.reader';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { createTenantPackImporter } from '@/modules/tenantPack/tenantPack.importer';
import { formatReport, type InitialOwner } from '@/modules/tenantPack/tenantPack.types';

import { closeDatabase, database } from './connection';
import { listPendingMigrations, maskDatabaseTarget } from './importGuard';

const OWNER_NAME = 'Proprietário';

function readOwner(): InitialOwner | undefined {
  const { SEED_OWNER_EMAIL: email, SEED_OWNER_PASSWORD: password } = environment;
  return email && password ? { name: OWNER_NAME, email, password } : undefined;
}

const write = (line: string): void => void process.stdout.write(`${line}\n`);

async function main(): Promise<number> {
  const directory = process.argv.slice(2).find((argument) => !argument.startsWith('--'));
  if (!directory) {
    write('Informe o diretório do pacote: make tenant-import PACK=<dir> [DRY_RUN=1]');
    return 2;
  }
  const isDryRun = process.argv.includes('--dry-run');
  const absoluteDirectory = resolve(directory);
  try {
    const { tenant } = await readTenantPack({ directory: absoluteDirectory, publicBaseUrl: environment.PUBLIC_BASE_URL });
    write(`Destino: ${maskDatabaseTarget(environment.DATABASE_URL)} · empresa: ${tenant.slug}`);
    const pending = await listPendingMigrations(database);
    if (pending.length > 0) {
      write(`O banco de destino não tem as migrations aplicadas (${pending.length} pendente(s)): rode make db-migrate nele antes. O import nunca aplica migrations.`);
      return 2;
    }
    if (!isDryRun && !process.argv.includes('--yes')) {
      write('Nada foi gravado. Confira o destino acima e repita com CONFIRM=1 (make) ou --yes (script); use DRY_RUN=1 para só simular.');
      return 2;
    }
    const application = createApplication({ environment, database, userModule: await createStaffUserModule({ database, environment }) });
    const importer = await createTenantPackImporter({ database, environment, seedBotFlows: application.seedBotFlows });
    const { slug, report } = await importer.import({ directory: absoluteDirectory, isDryRun, owner: readOwner() });
    write(`${isDryRun ? 'Simulação (nada foi gravado)' : 'Importação concluída'}: ${slug}`);
    formatReport(report).forEach(write);
    return 0;
  } catch (error) {
    if (!(error instanceof TenantPackInvalidError)) throw error;
    write(`${error.message}:`);
    error.issues.forEach((issue) => write(`  - ${issue.file}: ${issue.message}`));
    return 1;
  } finally {
    await closeDatabase();
  }
}

process.exitCode = await main();
