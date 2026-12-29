// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import {
  boolean, check, customType, date, index, integer, pgTable, text, timestamp, uuid, varchar,
} from 'drizzle-orm/pg-core';

import { contacts } from './contacts';
import { reservations } from './reservations';
import { tenants } from './tenants';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

// Product photos, brand and audio (catalog-module keeps only `imageUrl`); the file lives in the private bucket (`objectKey`).
// `bytes` is only the legacy copy: rows not yet moved by the media-to-bucket command still serve from it.
export const productImages = pgTable('product_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  mime: varchar('mime', { length: 40 }).notNull(),
  bytes: bytea('bytes'),
  objectKey: varchar('object_key', { length: 200 }),
  sizeBytes: integer('size_bytes'),
  sha256: varchar('sha256', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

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
    // Optional, given by the orderer: where the order receipt (and the invitation to the guest area) goes.
    guestEmail: varchar('guest_email', { length: 200 }),
    // The language the orderer used (pt-BR, en, es, zh-CN): the receipt goes out in it.
    locale: varchar('locale', { length: 10 }).notNull().default('pt-BR'),
    scheduledFor: date('scheduled_for', { mode: 'string' }).notNull(),
    scheduledTime: varchar('scheduled_time', { length: 5 }).notNull(),
    people: integer('people').notNull().default(1),
    notes: text('notes').notNull().default(''),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    preparedAt: timestamp('prepared_at', { withTimezone: true }),
    // `whatsapp` (the bot) or `site` (table booking / guest area); a site order may hang from a reservation.
    channel: varchar('channel', { length: 20 }).notNull().default('whatsapp'),
    reservationId: uuid('reservation_id').references(() => reservations.id),
    attributionId: uuid('attribution_id'),
    totalCents: integer('total_cents').notNull(),
    // `on_site` (paid at the restaurant, the default) or `online` (charged through the payment gateway). An online order is "awaiting payment" until `paid_at` is set.
    paymentMode: varchar('payment_mode', { length: 10 }).notNull().default('on_site'),
    // What the guest chose to pay an online order with (pix | card); null while the order is paid on site.
    paymentMethod: varchar('payment_method', { length: 10 }),
    // When the gateway confirmed the payment of an online order.
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('advance_orders_tenant_date_idx').on(table.tenantId, table.scheduledFor),
    check('advance_orders_status_check', sql`${table.status} IN ('pending', 'confirmed', 'cancelled', 'delivered')`),
    check('advance_orders_channel_check', sql`${table.channel} IN ('whatsapp', 'site')`),
    check('advance_orders_payment_mode_check', sql`${table.paymentMode} IN ('on_site', 'online')`),
    check('advance_orders_payment_method_check', sql`${table.paymentMethod} IS NULL OR ${table.paymentMethod} IN ('pix', 'card')`),
    index('advance_orders_reservation_idx').on(table.reservationId),
  ],
);

export const advanceOrderItems = pgTable('advance_order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => advanceOrders.id, { onDelete: 'cascade' }),
  // catalog-module product id (schema catalog, no FK across schemas).
  menuItemId: uuid('menu_item_id'),
  name: varchar('name', { length: 120 }).notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  quantity: integer('quantity').notNull(),
  note: varchar('note', { length: 200 }).notNull().default(''),
});
