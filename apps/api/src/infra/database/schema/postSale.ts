// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { reservations } from './reservations';
import { tenants } from './tenants';

// One row per reservation and milestone: what was scheduled, sent or skipped, and why (the team's status of the post-sale).
export const postSaleMessages = pgTable('post_sale_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  milestone: varchar('milestone', { length: 30 }).notNull(),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
  status: varchar('status', { length: 20 }).notNull(),
  reason: varchar('reason', { length: 200 }),
  lineId: uuid('line_id'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('post_sale_messages_reservation_milestone').on(table.reservationId, table.milestone),
  index('post_sale_messages_tenant_scheduled_idx').on(table.tenantId, table.scheduledFor),
]);

// Phones (digits with country code) that asked not to get post-sale messages; never written to a log.
export const postSaleOptOuts = pgTable('post_sale_opt_outs', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  phone: varchar('phone', { length: 20 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.tenantId, table.phone] })]);
