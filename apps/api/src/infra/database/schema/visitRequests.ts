// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// A request to visit the event space ("Conheça a disponibilidade"): it holds no date, so it lives apart from the reservations.
export const visitRequests = pgTable(
  'visit_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    code: varchar('code', { length: 12 }).notNull().unique(),
    guestName: varchar('guest_name', { length: 120 }).notNull(),
    guestPhone: varchar('guest_phone', { length: 20 }).notNull(),
    // The wished event date, and how many guests are expected.
    eventDate: date('event_date', { mode: 'string' }).notNull(),
    guests: integer('guests').notNull(),
    // wedding | birthday | party | corporate | other (VARCHAR, no native enum); `occasionNote` names the "other".
    occasionKind: varchar('occasion_kind', { length: 20 }).notNull(),
    occasionNote: varchar('occasion_note', { length: 120 }),
    visitDate: date('visit_date', { mode: 'string' }),
    visitTime: varchar('visit_time', { length: 5 }),
    message: text('message').notNull().default(''),
    // The site language the guest used (pt-BR, en, es, zh-CN): guest e-mails go out in it.
    locale: varchar('locale', { length: 10 }).notNull().default('pt-BR'),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    statusNote: text('status_note').notNull().default(''),
    privacyAcceptedAt: timestamp('privacy_accepted_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('visit_requests_tenant_status_idx').on(table.tenantId, table.status, table.createdAt),
    check('visit_requests_status_check', sql`${table.status} IN ('pending', 'confirmed', 'declined')`),
    check('visit_requests_guests_check', sql`${table.guests} > 0`),
  ],
);
