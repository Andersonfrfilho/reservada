// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/demoData/demoSeed.ts --tenant <slug> [--future-blocking]   (or: make demo-seed TENANT=<slug>)
// Fills an existing company with fictional activity (phones in area code 00); `demoClear.ts` removes exactly that. Never runs in production.
import type { Application } from '@/app';

import { closeDatabase, database, type Database } from '../connection';
import { readDemoArguments, resolveDemoTenant, write } from './demoCli';
import { seedDemoCommunity, type DemoCommunityResult } from './demoCommunity';
import { seedDemoConversations, type DemoConversationsResult } from './demoConversations';
import { seedDemoCustomers } from './demoCustomers';
import { seedDemoLeads } from './demoLeads';
import { seedDemoNotices } from './demoNotices';
import { seedDemoOrders } from './demoOrders';
import { seedDemoReservations } from './demoReservations';
import { createDemoApplication } from './demoRuntime';
import { settleFutureRequests } from './demoSettle';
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
  | {
    readonly isAlreadySeeded: false;
    readonly customers: number;
    readonly reservations: number;
    readonly orders: number;
    readonly notices: number;
    readonly leads: number;
    readonly conversations: DemoConversationsResult;
    readonly community: DemoCommunityResult;
  };

export async function seedDemoData(params: DemoSeedParams): Promise<DemoSeedResult> {
  const { application, tenantId } = params;
  if (!isScopeEmpty(await findDemoScope({ database: params.database, tenantId }))) return { isAlreadySeeded: true };
  await application.seedBotFlows(tenantId);
  const staff = await DemoStaff.find({ application, tenantId });
  const customers = await seedDemoCustomers({ application, tenantId });
  const reservations = await seedDemoReservations({ database: params.database, tenantId, staffId: staff?.staffId, isFutureBlocking: params.isFutureBlocking });
  const orders = await seedDemoOrders({ database: params.database, tenantId, staffId: staff?.staffId });
  const conversations = await seedDemoConversations({ application, database: params.database, tenantId, staff });
  if (!params.isFutureBlocking) await settleFutureRequests({ database: params.database, tenantId, staffId: staff?.staffId });
  const notices = await seedDemoNotices({ application, database: params.database, tenantId, reservations: reservations.views, orders: orders.views });
  const leads = await seedDemoLeads({ database: params.database, tenantId });
  const community = await seedDemoCommunity({ application, database: params.database, tenantId, staffId: staff?.staffId });
  return { isAlreadySeeded: false, leads, customers, reservations: reservations.views.length, orders: orders.views.length, notices, conversations, community };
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
