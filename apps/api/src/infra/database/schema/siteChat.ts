// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { pgTable, primaryKey, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts } from './reservations';
import { tenants } from './tenants';

// Which guest account a guest-area chat belongs to (its number is derived from the account and cannot be read back); the robot takes the phone from here.
export const siteChatVisitors = pgTable('site_chat_visitors', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  whatsappNumber: varchar('whatsapp_number', { length: 20 }).notNull(),
  guestAccountId: uuid('guest_account_id').references(() => guestAccounts.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.tenantId, table.whatsappNumber] })]);
