// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';

import { createReservadaCustomerModule } from './customersModule';
import { CustomersSyncService } from './customersSync.service';

// Fictional people of the demo company (DDD 00 does not exist); the real customers come from conversations, reservations and site accounts.
export const EXAMPLE_CUSTOMERS = [
  { phone: '(00) 90000-1101', name: 'Marina Exemplo', email: 'marina@exemplo.test' },
  { phone: '(00) 90000-1102', name: 'Carlos Exemplo', email: 'carlos@exemplo.test' },
] as const;

export async function seedExampleCustomers(params: { readonly database: Database; readonly tenantId: string }): Promise<void> {
  const sync = new CustomersSyncService(params.database, createReservadaCustomerModule(params.database));
  await Promise.all(EXAMPLE_CUSTOMERS.map((customer) => sync.link({ tenantId: params.tenantId, ...customer })));
  await sync.backfill(params.tenantId);
}
