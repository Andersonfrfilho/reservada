// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { environment } from '@/config/environment';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { database } from '../connection';
import { listPendingMigrations, maskDatabaseTarget } from '../importGuard';

export const write = (line: string): void => void process.stdout.write(`${line}\n`);

export type DemoCliArguments = { readonly tenantSlug: string; readonly isFutureBlocking: boolean };

export function readDemoArguments(argv: readonly string[]): DemoCliArguments | undefined {
  const tenantIndex = argv.indexOf('--tenant');
  const tenantSlug = tenantIndex >= 0 ? argv[tenantIndex + 1] : undefined;
  if (!tenantSlug || tenantSlug.startsWith('--')) return undefined;
  return { tenantSlug, isFutureBlocking: argv.includes('--future-blocking') };
}

// Prints the destination and refuses a database without the migrations; returns the company or undefined when it must stop.
export async function resolveDemoTenant(tenantSlug: string): Promise<Tenant | undefined> {
  write(`Destino: ${maskDatabaseTarget(environment.DATABASE_URL)} · empresa: ${tenantSlug}`);
  const pending = await listPendingMigrations(database);
  if (pending.length > 0) {
    write(`O banco de destino não tem as migrations aplicadas (${pending.length} pendente(s)).`);
    return undefined;
  }
  const tenant = await new TenantsService(database).findBySlugOrUndefined(tenantSlug);
  if (!tenant) write(`Empresa não encontrada: ${tenantSlug}`);
  return tenant;
}
