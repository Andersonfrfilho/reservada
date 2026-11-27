// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { companyProfiles } from '@/infra/database/schema';

import type { MailAddress } from './mailLayout';

// The address typed at Painel > Empresa > Contato e endereço; undefined when the company has no profile row yet.
export async function findMailAddress(params: { readonly database: Database; readonly tenantId: string }): Promise<MailAddress | undefined> {
  const [row] = await params.database.select().from(companyProfiles).where(eq(companyProfiles.tenantId, params.tenantId));
  return row;
}
