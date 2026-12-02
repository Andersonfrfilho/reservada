// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

import { guestAccounts } from './reservations';
import { tenants } from './tenants';

// A guest's request to have the account and the data erased (LGPD art. 18). The team handles it by hand: nothing is deleted automatically.
export const dataDeletionRequests = pgTable(
  'data_deletion_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    guestAccountId: uuid('guest_account_id').notNull().references(() => guestAccounts.id),
    // VARCHAR, never a native enum: 'pending' | 'completed' | 'declined'.
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by'),
  },
  (table) => [
    index('data_deletion_requests_tenant_status_idx').on(table.tenantId, table.status, table.requestedAt),
    uniqueIndex('data_deletion_requests_one_pending_unique').on(table.guestAccountId).where(sql`${table.status} = 'pending'`),
  ],
);
