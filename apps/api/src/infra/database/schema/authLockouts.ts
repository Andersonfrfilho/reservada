// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// One row per account being guessed, known or not: the identifier is stored as an HMAC, never as the phone or e-mail.
export const authLockouts = pgTable(
  'auth_lockouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    scope: varchar('scope', { length: 20 }).notNull(),
    identifierHash: varchar('identifier_hash', { length: 64 }).notNull(),
    failures: integer('failures').notNull().default(0),
    lockLevel: integer('lock_level').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastFailureAt: timestamp('last_failure_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('auth_lockouts_subject_unique').on(table.tenantId, table.scope, table.identifierHash)],
);
