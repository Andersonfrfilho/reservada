// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts } from './reservations';
import { tenants } from './tenants';

// The guest's CPF kept for ONE purpose: the NFS-e of the stays paid (legal obligation, LGPD art. 7, II; kept 5 years while a note exists, art. 16, I).
// Apart from the billing profile (the optional "keep for the boleto", which rests on consent). In clear (11 digits): a registration field, not an integration credential (security.md §5, owner's decision 2026-12-17).
// Never in a log, an audit or a response beyond the existing mask. Only a CPF that matched the account's identity hash is ever written here.
export const guestFiscalDocuments = pgTable('guest_fiscal_documents', {
  guestAccountId: uuid('guest_account_id').primaryKey().references(() => guestAccounts.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  purpose: varchar('purpose', { length: 20 }).notNull().default('fiscal'),
  cpf: varchar('cpf', { length: 11 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
