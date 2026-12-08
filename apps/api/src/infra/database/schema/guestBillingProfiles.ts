// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts } from './reservations';
import { tenants } from './tenants';

// What the guest allowed the site to keep to fill in the boleto form next time: the CPF and the billing address.
// Both are sealed field by field (secret envelope, tied to the company and the account); nothing readable is stored, and only the CPF's last 3 digits stay in clear for the masked display.
export const guestBillingProfiles = pgTable('guest_billing_profiles', {
  guestAccountId: uuid('guest_account_id').primaryKey().references(() => guestAccounts.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  sealedCpf: text('sealed_cpf'),
  cpfLastDigits: varchar('cpf_last_digits', { length: 3 }),
  sealedAddress: text('sealed_address'),
  // When the guest agreed to keep these data (LGPD, consent); the profile is erased on revoke or on the account deletion request.
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
