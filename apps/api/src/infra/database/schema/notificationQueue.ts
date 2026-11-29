// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

// Legacy in-app delivery queue, replaced by the package's notification.queue_jobs (migration 0041 copied the pending jobs). Kept so the table is not dropped; remove with a rollback plan.
export const notificationQueueJobs = pgTable(
  'notification_queue_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    deliveryId: uuid('delivery_id').notNull(),
    notificationId: uuid('notification_id').notNull(),
    companyId: uuid('company_id').notNull(),
    channel: varchar('channel', { length: 16 }).notNull(),
    attempt: integer('attempt').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    claims: integer('claims').notNull().default(0),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('notification_queue_jobs_delivery_attempt').on(table.deliveryId, table.attempt),
    index('notification_queue_jobs_ready').on(table.status, table.runAt),
  ],
);
