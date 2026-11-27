// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/demoData/demoSeed.ts --tenant <slug> [--future-blocking]   (or: make demo-seed TENANT=<slug>)
// Fills an existing company with fictional activity (phones in area code 00); `demoClear.ts` removes exactly that. Never runs in production.
import type { Application } from '@/app';

import { closeDatabase, database, type Database } from '../connection';
import { readDemoArguments, resolveDemoTenant, write } from './demoCli';
import { seedDemoConversations, type DemoConversationsResult } from './demoConversations';
import { createDemoApplication } from './demoRuntime';
import { findDemoScope, isScopeEmpty } from './demoScope';
import { DemoStaff } from './demoStaff';

export type DemoSeedParams = {
  readonly application: Application;
  readonly database: Database;
  readonly tenantId: string;
  // Future reservations may hold calendar dates (confirmed); off by default so the public site never loses dates.
  readonly isFutureBlocking: boolean;
};

export type DemoSeedResult =
  | { readonly isAlreadySeeded: true }
  | { readonly isAlreadySeeded: false; readonly conversations: DemoConversationsResult };

export async function seedDemoData(params: DemoSeedParams): Promise<DemoSeedResult> {
  const { application, tenantId } = params;
  if (!isScopeEmpty(await findDemoScope({ database: params.database, tenantId }))) return { isAlreadySeeded: true };
  await application.seedBotFlows(tenantId);
  const staff = await DemoStaff.find({ application, tenantId });
  const conversations = await seedDemoConversations({ application, database: params.database, tenantId, staff });
  return { isAlreadySeeded: false, conversations };
}

async function main(): Promise<number> {
  const args = readDemoArguments(process.argv.slice(2));
  if (!args) {
    write('Informe a empresa: make demo-seed TENANT=<slug> [FUTURE_BLOCKING=1]');
    return 2;
  }
  try {
    const tenant = await resolveDemoTenant(args.tenantSlug);
    if (!tenant) return 2;
    const result = await seedDemoData({ application: await createDemoApplication(), database, tenantId: tenant.id, isFutureBlocking: args.isFutureBlocking });
    write(result.isAlreadySeeded ? 'Já existem dados de demonstração nesta empresa: rode demo-clear antes de gerar de novo.' : `Dados de demonstração criados: ${JSON.stringify(result)}`);
    return 0;
  } finally {
    await closeDatabase();
  }
}

if (import.meta.main) process.exitCode = await main();
