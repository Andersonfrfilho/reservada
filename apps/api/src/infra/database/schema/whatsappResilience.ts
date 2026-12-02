// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

// One row per customer message the robot could not answer: the contingency reply goes out at most once for it.
export const whatsappContingencyReplies = pgTable(
  'whatsapp_contingency_replies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    sessionId: uuid('session_id').notNull(),
    inboundMessageId: uuid('inbound_message_id').notNull(),
    reason: varchar('reason', { length: 32 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    handledAt: timestamp('handled_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('whatsapp_contingency_replies_inbound').on(table.inboundMessageId)],
);

// Messages the platform sends to a guest, durable and idempotent by key, retried with backoff by the worker: replies the staff wrote in the panel
// (kind 'text', with a conversation and the author) and approved templates the system sends by itself (kind 'template', only references to the reservation).
export const whatsappOutboundJobs = pgTable(
  'whatsapp_outbound_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    sessionId: uuid('session_id'),
    actorId: uuid('actor_id'),
    kind: varchar('kind', { length: 16 }).notNull().default('text'),
    reservationId: uuid('reservation_id'),
    templateName: varchar('template_name', { length: 100 }),
    idempotencyKey: text('idempotency_key').notNull(),
    body: text('body').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    failureCode: varchar('failure_code', { length: 32 }),
    messageId: uuid('message_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('whatsapp_outbound_jobs_key').on(table.tenantId, table.idempotencyKey),
    index('whatsapp_outbound_jobs_due').on(table.status, table.runAt),
    index('whatsapp_outbound_jobs_session').on(table.sessionId, table.createdAt),
  ],
);
