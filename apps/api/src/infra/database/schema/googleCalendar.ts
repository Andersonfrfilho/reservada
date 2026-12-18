// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// One Google account per staff member (spec 010). The refresh token is sealed (secret-envelope, AAD = company + user); the user id has no FK because staff live in the user-module schema.
export const googleCalendarConnections = pgTable(
  'google_calendar_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    userId: uuid('user_id').notNull(),
    // connected | needs_reconnect
    status: varchar('status', { length: 20 }).notNull().default('connected'),
    // The Google account, masked (m***@gmail.com): enough to tell which one is linked.
    accountHint: varchar('account_hint', { length: 120 }),
    calendarId: varchar('calendar_id', { length: 300 }),
    sealedRefreshToken: text('sealed_refresh_token').notNull(),
    kinds: jsonb('kinds').$type<string[]>().notNull(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: varchar('last_error', { length: 40 }),
    // Safety net: a full reconcile once a day, for a change whose job never got written.
    nextReconcileAt: timestamp('next_reconcile_at', { withTimezone: true }).notNull().default(sql`now() + interval '1 day'`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('google_calendar_connections_user').on(table.tenantId, table.userId)],
);

// What was sent: the key of each event of an entity and the hash of its content (same hash = nothing to send). The Google event id is derived, never stored.
export const googleCalendarEvents = pgTable(
  'google_calendar_events',
  {
    connectionId: uuid('connection_id').notNull().references(() => googleCalendarConnections.id, { onDelete: 'cascade' }),
    entityType: varchar('entity_type', { length: 20 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    eventKey: varchar('event_key', { length: 60 }).notNull(),
    contentHash: varchar('content_hash', { length: 32 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.connectionId, table.entityId, table.eventKey] }), index('google_calendar_events_entity').on(table.connectionId, table.entityType, table.entityId)],
);

// Durable queue: ids only (no personal data). A finished job is deleted; what stays is pending (waiting or retrying) and failed.
export const googleCalendarJobs = pgTable(
  'google_calendar_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    connectionId: uuid('connection_id').notNull().references(() => googleCalendarConnections.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 12 }).notNull(),
    entityType: varchar('entity_type', { length: 20 }),
    entityId: uuid('entity_id'),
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
    uniqueIndex('google_calendar_jobs_pending').on(table.connectionId, table.dedupeKey).where(sql`${table.status} = 'pending'`),
    index('google_calendar_jobs_due').on(table.status, table.nextAttemptAt),
  ],
);
