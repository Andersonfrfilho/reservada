// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts, reservations } from './reservations';
import { tenants } from './tenants';

// A guest asking to cancel a PAID reservation (owner decision 2026-12-07). The reservation stays confirmed (dates held) until the team decides: approving cancels it and
// proposes the refund (which a second person still approves, as always); declining leaves everything as it was. The numbers are a photo of the moment of the request.
// status: requested | approved | declined. A guest has one open request per reservation.
export const cancellationRequests = pgTable(
  'cancellation_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    guestAccountId: uuid('guest_account_id').references(() => guestAccounts.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 12 }).notNull().default('requested'),
    daysBeforeCheckIn: integer('days_before_check_in').notNull(),
    paidCents: integer('paid_cents').notNull(),
    suggestedPercent: integer('suggested_percent').notNull(),
    suggestedRefundCents: integer('suggested_refund_cents').notNull(),
    // What the team decided to give back (can differ from the suggestion; a different amount needs a reason in `decisionNote`).
    approvedRefundCents: integer('approved_refund_cents'),
    guestReason: varchar('guest_reason', { length: 300 }),
    decisionNote: text('decision_note'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('cancellation_requests_tenant_status_idx').on(table.tenantId, table.status, table.createdAt),
    index('cancellation_requests_guest_idx').on(table.guestAccountId, table.createdAt),
    // At most one open request per reservation.
    uniqueIndex('cancellation_requests_open_unique').on(table.reservationId).where(sql`${table.status} = 'requested'`),
  ],
);
