// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { reservations } from './reservations';
import { tenants } from './tenants';

// Optional extras ("Opcionais") chosen for a reservation. `productId` points at the catalog-module product (no FK: it lives in the module's schema);
// label and price are the snapshot of what the guest saw, so editing or pausing the add-on later never rewrites a booking. Price null = on request.
export const reservationAddons = pgTable(
  'reservation_addons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull(),
    label: varchar('label', { length: 160 }).notNull(),
    priceCents: integer('price_cents'),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('reservation_addons_reservation_product_idx').on(table.reservationId, table.productId),
  ],
);
