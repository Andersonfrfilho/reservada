// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// Host tables of @adatechnology/meta-whatsapp-module without Redis (its docs/postgres-only.md).
export const whatsappWebhookNonces = pgTable('whatsapp_webhook_nonces', {
  key: text('key').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const whatsappInboundJobs = pgTable(
  'whatsapp_inbound_jobs',
  {
    jobId: text('job_id').primaryKey(),
    conversationKey: text('conversation_key').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    attempts: integer('attempts').notNull().default(0),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    lastError: text('last_error'),
    // Times the job was picked up and when it first was: a retry can tell which replies its earlier run already sent.
    claims: integer('claims').notNull().default(0),
    firstTakenAt: timestamp('first_taken_at', { withTimezone: true }),
  },
  (table) => [
    index('whatsapp_inbound_jobs_run_at').on(table.runAt),
    index('whatsapp_inbound_jobs_conversation').on(table.conversationKey, table.createdAt),
  ],
);
