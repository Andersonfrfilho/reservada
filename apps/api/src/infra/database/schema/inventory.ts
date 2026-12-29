// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { bookableResources } from './bookableResources';
import { advanceOrders } from './catalog';
import { reservations } from './reservations';
import { tenants } from './tenants';

export const STOCK_ITEM_KINDS = ['consumable', 'reusable'] as const;
export const STOCK_MOVEMENT_KINDS = ['entry', 'exit', 'loss', 'adjust_in', 'adjust_out', 'transfer', 'consumption', 'damage', 'missing'] as const;
export type StockMovementKind = typeof STOCK_MOVEMENT_KINDS[number];
export type StockPlanLine = { readonly itemId: string; readonly quantity: number };
export type StockCheckOutLine = { readonly itemId: string; readonly remaining: number; readonly damaged: number; readonly missing: number };

// Quantities are thousandths of the unit of the item. A null location on a movement is the depot.
export const stockItems = pgTable('stock_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  unit: varchar('unit', { length: 20 }).notNull(),
  kind: varchar('kind', { length: 14 }).notNull().$type<typeof STOCK_ITEM_KINDS[number]>(),
  minimum: integer('minimum').notNull(),
  // Reference to the tenant's ingredient in the recipe module.
  ingredientId: uuid('ingredient_id'),
}, (table) => [
  uniqueIndex('stock_items_tenant_name_unique').on(table.tenantId, sql`lower(${table.name})`),
  uniqueIndex('stock_items_tenant_ingredient_unique').on(table.tenantId, table.ingredientId),
  check('stock_items_kind_check', sql`${table.kind} IN ('consumable', 'reusable')`),
  check('stock_items_minimum_check', sql`${table.minimum} >= 0`),
]);

export const stockChaletPlans = pgTable('stock_chalet_plans', {
  resourceId: uuid('resource_id').primaryKey().references(() => bookableResources.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  lines: jsonb('lines').$type<StockPlanLine[]>().notNull(),
});

export const stockStayChecks = pgTable('stock_stay_checks', {
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  resourceId: uuid('resource_id').notNull().references(() => bookableResources.id),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  supplied: jsonb('supplied').$type<StockPlanLine[]>().notNull(),
  returned: jsonb('returned').$type<StockCheckOutLine[]>(),
  preparedBy: uuid('prepared_by').notNull(),
  preparedAt: timestamp('prepared_at', { withTimezone: true }).notNull().defaultNow(),
  checkedBy: uuid('checked_by'),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
}, (table) => [
  primaryKey({ columns: [table.reservationId, table.resourceId] }),
  uniqueIndex('stock_stay_checks_open_resource_unique').on(table.resourceId).where(sql`${table.checkedAt} IS NULL`),
  index('stock_stay_checks_tenant_idx').on(table.tenantId),
]);

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').notNull().references(() => stockItems.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').notNull(),
  kind: varchar('kind', { length: 14 }).notNull().$type<StockMovementKind>(),
  quantity: integer('quantity').notNull(),
  fromResourceId: uuid('from_resource_id').references(() => bookableResources.id),
  toResourceId: uuid('to_resource_id').references(() => bookableResources.id),
  reservationId: uuid('reservation_id').references(() => reservations.id, { onDelete: 'set null' }),
  orderId: uuid('order_id').references(() => advanceOrders.id, { onDelete: 'set null' }),
  requestId: uuid('request_id'),
  note: varchar('note', { length: 240 }).notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('stock_movements_quantity_check', sql`${table.quantity} > 0`),
  check('stock_movements_kind_check', sql`${table.kind} IN ('entry', 'exit', 'loss', 'adjust_in', 'adjust_out', 'transfer', 'consumption', 'damage', 'missing')`),
  uniqueIndex('stock_movements_tenant_request_unique').on(table.tenantId, table.requestId),
  index('stock_movements_item_idx').on(table.itemId),
  index('stock_movements_tenant_created_idx').on(table.tenantId, table.createdAt),
]);
