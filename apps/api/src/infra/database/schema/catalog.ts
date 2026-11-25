// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import {
  boolean, check, customType, date, index, integer, pgTable, text, timestamp, uuid, varchar,
} from 'drizzle-orm/pg-core';

import { contacts } from './contacts';
import { tenants } from './tenants';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    category: varchar('category', { length: 60 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description').notNull().default(''),
    priceCents: integer('price_cents').notNull(),
    photo: bytea('photo'),
    photoMime: varchar('photo_mime', { length: 40 }),
    photoUpdatedAt: timestamp('photo_updated_at', { withTimezone: true }),
    isAvailable: boolean('is_available').notNull().default(true),
    weekdays: integer('weekdays').array().notNull().default(sql`'{0,1,2,3,4,5,6}'::integer[]`),
    serveFrom: varchar('serve_from', { length: 5 }),
    serveUntil: varchar('serve_until', { length: 5 }),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('menu_items_tenant_category_idx').on(table.tenantId, table.category),
    check('menu_items_price_check', sql`${table.priceCents} >= 0`),
  ],
);

export const advanceOrders = pgTable(
  'advance_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    code: varchar('code', { length: 12 }).notNull().unique(),
    contactId: uuid('contact_id').notNull().references(() => contacts.id),
    // Id of the meta-whatsapp-module session the order came from (schema meta_whatsapp, no FK across schemas).
    conversationId: uuid('conversation_id'),
    customerName: varchar('customer_name', { length: 120 }).notNull(),
    scheduledFor: date('scheduled_for', { mode: 'string' }).notNull(),
    scheduledTime: varchar('scheduled_time', { length: 5 }).notNull(),
    people: integer('people').notNull().default(1),
    notes: text('notes').notNull().default(''),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    totalCents: integer('total_cents').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('advance_orders_tenant_date_idx').on(table.tenantId, table.scheduledFor),
    check('advance_orders_status_check', sql`${table.status} IN ('pending', 'confirmed', 'cancelled', 'delivered')`),
  ],
);

export const advanceOrderItems = pgTable('advance_order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => advanceOrders.id, { onDelete: 'cascade' }),
  menuItemId: uuid('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 120 }).notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  quantity: integer('quantity').notNull(),
});

export const packages = pgTable(
  'packages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    category: varchar('category', { length: 20 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    priceCents: integer('price_cents'),
    priceNote: varchar('price_note', { length: 120 }).notNull().default(''),
    includes: text('includes').notNull().default(''),
    capacity: varchar('capacity', { length: 80 }).notNull().default(''),
    notes: text('notes').notNull().default(''),
    position: integer('position').notNull().default(0),
    isPaused: boolean('is_paused').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('packages_category_check', sql`${table.category} IN ('lodging', 'event')`)],
);
