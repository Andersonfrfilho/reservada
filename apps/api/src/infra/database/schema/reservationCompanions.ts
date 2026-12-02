// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { reservations } from './reservations';
import { tenants } from './tenants';

// People who come with the booker (the booker counts as one of `reservations.guests`). Replaced as a whole list on every save.
export const reservationCompanions = pgTable(
  'reservation_companions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    // VARCHAR, never a native enum: 'adult' | 'child'.
    ageGroup: varchar('age_group', { length: 10 }).notNull(),
    childAge: integer('child_age'),
    dietaryNotes: varchar('dietary_notes', { length: 200 }).notNull().default(''),
    notes: varchar('notes', { length: 300 }).notNull().default(''),
    // Asked only when the reservation is billed to a company. VARCHAR: 'cpf' | 'cnpj' | 'rg'. Stored as typed (normalized), never encrypted.
    documentKind: varchar('document_kind', { length: 10 }),
    documentValue: varchar('document_value', { length: 20 }),
    phone: varchar('phone', { length: 20 }),
    // Optional, only for the welcome surprise: 'female' | 'male' | 'other'; null = not informed.
    gender: varchar('gender', { length: 10 }),
    // Optional: full birth date, for the welcome surprise and the minimum age of an item; staff-only, never exported.
    birthDate: date('birth_date', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('reservation_companions_reservation_idx').on(table.reservationId, table.position),
    check('reservation_companions_document_kind_check', sql`${table.documentKind} IS NULL OR ${table.documentKind} IN ('cpf', 'cnpj', 'rg')`),
    check('reservation_companions_gender_check', sql`${table.gender} IS NULL OR ${table.gender} IN ('female', 'male', 'other')`),
    check('reservation_companions_age_group_check', sql`${table.ageGroup} IN ('adult', 'child')`),
    check('reservation_companions_child_age_check', sql`${table.childAge} IS NULL OR (${table.ageGroup} = 'child' AND ${table.childAge} BETWEEN 0 AND 17)`),
  ],
);
