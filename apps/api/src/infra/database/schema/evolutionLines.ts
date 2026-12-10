// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// The company's WhatsApp lines on its own Evolution API instance (post-sale, outside Meta). The instance token is sealed; the line's number shows only its last digits.
export const evolutionLines = pgTable('evolution_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  label: varchar('label', { length: 60 }).notNull(),
  purpose: varchar('purpose', { length: 30 }).notNull().default('post_sale'),
  instanceName: varchar('instance_name', { length: 80 }).notNull().unique(),
  sealedToken: text('sealed_token').notNull(),
  numberLastDigits: varchar('number_last_digits', { length: 4 }),
  connectedAt: timestamp('connected_at', { withTimezone: true }),
  // Last post-sale message out of this line: the next one waits the gap.
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('evolution_lines_tenant_idx').on(table.tenantId)]);
