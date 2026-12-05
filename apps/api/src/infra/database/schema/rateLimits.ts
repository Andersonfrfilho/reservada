// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, integer, pgTable, primaryKey, timestamp, varchar } from 'drizzle-orm/pg-core';

// Attempt counters of the public routes that must hold across deploys and instances (booking, coupon, payment status). One row per limiter, key and
// fixed window. The key is a SHA-256 of what the route counts by (IP, phone, account): no address or phone is stored in clear.
export const rateLimitBuckets = pgTable('rate_limit_buckets', {
  scope: varchar('scope', { length: 60 }).notNull(),
  keyHash: varchar('key_hash', { length: 64 }).notNull(),
  windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
  count: integer('count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.scope, table.keyHash, table.windowStart] }),
  index('rate_limit_buckets_expires_idx').on(table.expiresAt),
]);
