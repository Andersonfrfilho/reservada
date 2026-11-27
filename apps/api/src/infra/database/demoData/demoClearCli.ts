// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/demoData/demoClearCli.ts --tenant <slug>   (or: make demo-clear TENANT=<slug>)
import { closeDatabase, database } from '../connection';
import { clearDemoData } from './demoClear';
import { readDemoArguments, resolveDemoTenant, write } from './demoCli';
import { createDemoApplication } from './demoRuntime';

async function main(): Promise<number> {
  const args = readDemoArguments(process.argv.slice(2));
  if (!args) {
    write('Informe a empresa: make demo-clear TENANT=<slug>');
    return 2;
  }
  try {
    const tenant = await resolveDemoTenant(args.tenantSlug);
    if (!tenant) return 2;
    const result = await clearDemoData({ database, application: await createDemoApplication(), tenantId: tenant.id });
    write(`Dados de demonstração removidos: ${JSON.stringify(result)}`);
    return 0;
  } finally {
    await closeDatabase();
  }
}

process.exitCode = await main();
