// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts } from './reservations';
import { tenants } from './tenants';

// One Google account per guest (spec 011). The refresh token is sealed (secret-envelope, AAD = company + guest account); it never leaves the server.
export const guestGoogleConnections = pgTable(
  'guest_google_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    guestAccountId: uuid('guest_account_id').notNull().references(() => guestAccounts.id, { onDelete: 'cascade' }),
    // connected | needs_reconnect
    status: varchar('status', { length: 20 }).notNull().default('connected'),
    // The Google account, masked (m***@gmail.com): enough to tell which one is linked.
    accountHint: varchar('account_hint', { length: 120 }),
    calendarId: varchar('calendar_id', { length: 300 }),
    sealedRefreshToken: text('sealed_refresh_token').notNull(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: varchar('last_error', { length: 40 }),
    // Safety net: a full reconcile once a day, for a change whose job never got written.
    nextReconcileAt: timestamp('next_reconcile_at', { withTimezone: true }).notNull().default(sql`now() + interval '1 day'`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('guest_google_connections_account').on(table.tenantId, table.guestAccountId)],
);

// What was sent: the hash of each reservation's event (same hash = nothing to send). The Google event id is derived (sha256 of connection + reservation), never stored.
// No FK on the reservation: a deleted reservation must still be found here so its event is removed.
export const guestGoogleEvents = pgTable(
  'guest_google_events',
  {
    connectionId: uuid('connection_id').notNull().references(() => guestGoogleConnections.id, { onDelete: 'cascade' }),
    reservationId: uuid('reservation_id').notNull(),
    contentHash: varchar('content_hash', { length: 32 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.connectionId, table.reservationId] })],
);

// Durable queue: ids only (no personal data). A finished job is deleted; what stays is pending (waiting or retrying) and failed.
export const guestGoogleJobs = pgTable(
  'guest_google_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    connectionId: uuid('connection_id').notNull().references(() => guestGoogleConnections.id, { onDelete: 'cascade' }),
    guestAccountId: uuid('guest_account_id').notNull(),
    // setup | reconcile | backfill
    kind: varchar('kind', { length: 12 }).notNull(),
    reservationId: uuid('reservation_id'),
    dedupeKey: varchar('dedupe_key', { length: 80 }).notNull(),
    status: varchar('status', { length: 12 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    lastError: varchar('last_error', { length: 40 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('guest_google_jobs_pending').on(table.connectionId, table.dedupeKey).where(sql`${table.status} = 'pending'`),
    index('guest_google_jobs_due').on(table.status, table.nextAttemptAt),
  ],
);
