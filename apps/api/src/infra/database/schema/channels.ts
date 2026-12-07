// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { bigserial, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// What the last push told the team about prices (`priceMismatches`, `unpricedArrivals`), stored as ids and numbers only.
export type ChannelPushSummary = {
  readonly pushedRooms: number;
  readonly priceMismatchCount: number;
  readonly unpricedArrivalCount: number;
  readonly priceMismatches: readonly { readonly packageId: string; readonly arrival: string; readonly nights: number; readonly productCents: number; readonly channelCents: number }[];
  readonly unpricedArrivals: readonly { readonly packageId: string; readonly arrival: string }[];
};

// The company's channel manager account (Beds24): the refresh token and the webhook secret are sealed with the secret envelope and never read back by any route.
// No row = the company does not sell on portals.
export const channelConnections = pgTable('channel_connections', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  provider: varchar('provider', { length: 30 }).notNull(),
  propertyId: integer('property_id').notNull(),
  sealedRefreshToken: text('sealed_refresh_token').notNull(),
  sealedWebhookSecret: text('sealed_webhook_secret').notNull(),
  // `active` or `error` (the last push or pull failed for good: a person has to look).
  status: varchar('status', { length: 20 }).notNull().default('active'),
  lastPushAt: timestamp('last_push_at', { withTimezone: true }),
  lastPullAt: timestamp('last_pull_at', { withTimezone: true }),
  lastError: text('last_error'),
  lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
  lastPushSummary: jsonb('last_push_summary').$type<ChannelPushSummary>(),
  // Leases: an instance claims a due pull or full push by moving the date forward, so only one runs it (and a crash is retried later).
  nextPullAt: timestamp('next_pull_at', { withTimezone: true }).notNull().defaultNow(),
  nextFullPushAt: timestamp('next_full_push_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Which package is sold as which room of the channel manager. One room per package and one package per room.
export const channelRoomLinks = pgTable(
  'channel_room_links',
  {
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    // catalog-module product id (schema catalog, no FK across schemas).
    packageId: uuid('package_id').notNull(),
    externalRoomId: varchar('external_room_id', { length: 40 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.packageId] }), uniqueIndex('channel_room_links_room_unique').on(table.tenantId, table.externalRoomId)],
);

// Insert-only: triggers on everything that changes availability or price drop a row here (no row is ever updated, so no writer waits on another);
// the worker takes them, fuses them into one `channel_push` job per company and minute, and deletes them.
export const channelPushSignals = pgTable(
  'channel_push_signals',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('channel_push_signals_tenant_idx').on(table.tenantId)],
);
