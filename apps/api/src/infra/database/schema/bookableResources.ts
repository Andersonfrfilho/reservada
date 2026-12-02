// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { boolean, customType, index, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { reservations } from './reservations';
import { tenants } from './tenants';

// Postgres `daterange` ('[from,to)'); read as the raw text form, written only by the trigger.
const dateRange = customType<{ data: string }>({ dataType: () => 'daterange' });

// A physical space that can be booked (a house, the main hall, each chalet). Not the company "unit" (branch, spec 005).
export const bookableResources = pgTable(
  'bookable_resources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    // Natural key of the company pack ("main-house").
    key: varchar('key', { length: 80 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('bookable_resources_tenant_key_unique').on(table.tenantId, table.key)],
);

// The spaces a package occupies. A package with no row occupies only itself (its own id), as before spec 006.
export const packageResources = pgTable(
  'package_resources',
  {
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    // catalog-module product id (schema catalog, no FK across schemas).
    packageId: uuid('package_id').notNull(),
    resourceId: uuid('resource_id').notNull().references(() => bookableResources.id, { onDelete: 'cascade' }),
    // A stay that also holds its departure day (check-out late in the day).
    holdsCheckoutDay: boolean('holds_checkout_day').notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.packageId, table.resourceId] }), index('package_resources_tenant_idx').on(table.tenantId)],
);

// Days each confirmed reservation holds on each space; filled by the `reservations_resource_claims` trigger and guarded by
// an exclusion constraint (migration 0023), so two confirmed bookings never share a space on the same day.
export const reservationResourceClaims = pgTable(
  'reservation_resource_claims',
  {
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    // A bookable resource id, or the package id itself for a package without linked spaces.
    resourceId: uuid('resource_id').notNull(),
    period: dateRange('period').notNull(),
  },
  (table) => [primaryKey({ columns: [table.reservationId, table.resourceId] })],
);
