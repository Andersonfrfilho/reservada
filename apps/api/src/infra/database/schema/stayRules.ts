// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import type { PackagePricing } from '@/shared/booking/packageDetails.types';
import type { StayRuleShape } from '@/shared/booking/stayRules.types';

import { tenants } from './tenants';

// Company calendar over the package rules (`shared/booking/stayRules.ts` reads it). Package ids are catalog products in the module
// schema (no FK); a removed package simply stops matching. Weekdays 0 = Sunday … 6 = Saturday.
export const bookingSeasons = pgTable(
  'booking_seasons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: varchar('name', { length: 80 }).notNull(),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    packageIds: jsonb('package_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    startWeekdays: jsonb('start_weekdays').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    endWeekday: smallint('end_weekday'),
    nights: smallint('nights'),
    minNights: smallint('min_nights'),
    pricing: jsonb('pricing').$type<PackagePricing>(),
    notice: text('notice').notNull().default(''),
    // Optional extra line for the site highlight ("Aproveite: válido até o Carnaval").
    campaignLine: text('campaign_line').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('booking_seasons_tenant_name_unique').on(table.tenantId, table.name),
    check('booking_seasons_range_check', sql`${table.endsOn} >= ${table.startsOn}`),
    check('booking_seasons_length_check', sql`${table.endWeekday} IS NULL OR ${table.nights} IS NULL`),
  ],
);

export const staffDaysOff = pgTable(
  'staff_days_off',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    label: varchar('label', { length: 80 }).notNull(),
    weekdays: jsonb('weekdays').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    // VARCHAR, never a native enum: 'arrival' | 'departure' | 'both'.
    blocks: varchar('blocks', { length: 10 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('staff_days_off_tenant_label_unique').on(table.tenantId, table.label),
    check('staff_days_off_blocks_check', sql`${table.blocks} IN ('arrival', 'departure', 'both')`),
  ],
);

export const blockedDates = pgTable(
  'blocked_dates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    label: varchar('label', { length: 80 }).notNull(),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    // VARCHAR: 'closed' | 'special'.
    mode: varchar('mode', { length: 10 }).notNull(),
    packageIds: jsonb('package_ids').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    rule: jsonb('rule').$type<StayRuleShape>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('blocked_dates_tenant_idx').on(table.tenantId, table.startsOn),
    check('blocked_dates_range_check', sql`${table.endsOn} >= ${table.startsOn}`),
    check('blocked_dates_mode_check', sql`${table.mode} IN ('closed', 'special')`),
  ],
);
