// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// The bill, receipt or invoice of an account to pay (expense module of the SDK). The file lives in the private bucket;
// the row keeps only its key, type, size and hash. `expense_id` points to `expense.expenses.id` (another schema, no FK).
export const expenseAttachments = pgTable('expense_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  expenseId: uuid('expense_id').notNull(),
  // Optional: the attachment of one due date (the receipt of March), otherwise of the account as a whole (the contract).
  occurrenceId: uuid('occurrence_id'),
  objectKey: varchar('object_key', { length: 200 }).notNull(),
  fileName: varchar('file_name', { length: 160 }).notNull(),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  bytes: integer('bytes').notNull(),
  sha256: varchar('sha256', { length: 64 }).notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('expense_attachments_expense_idx').on(table.tenantId, table.expenseId)]);
