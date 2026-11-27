// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Application } from '@/app';

import { buildDemoCustomers } from './demoPeople';

export async function seedDemoCustomers(params: { readonly application: Application; readonly tenantId: string }): Promise<number> {
  const results = await Promise.all(buildDemoCustomers().map((person) => (
    params.application.customersSync.link({ tenantId: params.tenantId, phone: person.phone, name: person.name, email: person.email })
  )));
  return results.filter((result) => result?.isNew).length;
}
