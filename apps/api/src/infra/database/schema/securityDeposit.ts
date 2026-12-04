// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { guestAccounts, reservations } from './reservations';
import { tenants } from './tenants';

// Proof that the guest accepted the security deposit term of a reservation (T3.5): who (account or WhatsApp contact), when, from where, through which channel,
// and the exact text accepted (content-addressed object in the company's private bucket, with its SHA-256). One acceptance per reservation: the first one stands.
export const securityDepositAcceptances = pgTable(
  'security_deposit_acceptances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    guestAccountId: uuid('guest_account_id').references(() => guestAccounts.id, { onDelete: 'set null' }),
    // Who the guest said they were when accepting (a snapshot: a later edit of the reservation or the account does not change the proof). The CPF is never kept whole.
    guestName: varchar('guest_name', { length: 120 }).notNull(),
    guestEmail: varchar('guest_email', { length: 200 }),
    guestPhone: varchar('guest_phone', { length: 20 }).notNull(),
    guestDocumentLastDigits: varchar('guest_document_last_digits', { length: 3 }),
    // site | whatsapp | guest_area
    channel: varchar('channel', { length: 20 }).notNull(),
    termVersion: varchar('term_version', { length: 64 }).notNull(),
    termSha256: varchar('term_sha256', { length: 64 }).notNull(),
    termObjectKey: varchar('term_object_key', { length: 300 }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    ip: varchar('ip', { length: 64 }),
    userAgent: varchar('user_agent', { length: 300 }),
    // The WhatsApp message that carried the "Aceito" (channel whatsapp): the provider's id, never the text.
    messageId: varchar('message_id', { length: 120 }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('security_deposit_acceptances_reservation_unique').on(table.reservationId),
    index('security_deposit_acceptances_tenant_idx').on(table.tenantId),
  ],
);
