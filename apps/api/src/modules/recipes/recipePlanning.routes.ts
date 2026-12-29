// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, between, eq, inArray, isNull, ne, or, sql, sum } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, reservations } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidIsoDate } from '@/shared/time/dates';

import { PLANNED_ORDER_STATUSES, PLANNED_RESERVATION_STATUSES, PLANNED_SOURCE, RECIPES_TAG, type PlannedSource } from './recipes.constant';

const DECIMAL_SCALE = 4;
const MAX_PERIOD_DAYS = 92;
const DAY_MS = 86_400_000;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const querySchema = z.object({ source: z.enum([PLANNED_SOURCE.ORDERS, PLANNED_SOURCE.TABLES]), from: isoDate, to: isoDate });

export type PlannedItem = { readonly productId: string; readonly quantity: string };

// Dishes already asked for, per day range: the orders linked to a table booking are one source, every other advance order (bot, site, stay) the other.
export async function listPlannedItems(params: { readonly database: Database; readonly tenantId: string; readonly source: PlannedSource; readonly from: string; readonly to: string }): Promise<PlannedItem[]> {
  const { database } = params;
  const isTable = params.source === PLANNED_SOURCE.TABLES;
  const linkedToTable = and(eq(reservations.kind, 'restaurant'), inArray(reservations.status, [...PLANNED_RESERVATION_STATUSES]));
  const sourceCondition = isTable ? linkedToTable : or(isNull(advanceOrders.reservationId), ne(reservations.kind, 'restaurant'));
  const rows = await database.select({ productId: advanceOrderItems.menuItemId, quantity: sum(advanceOrderItems.quantity) }).from(advanceOrderItems)
    .innerJoin(advanceOrders, eq(advanceOrders.id, advanceOrderItems.orderId))
    .leftJoin(reservations, eq(reservations.id, advanceOrders.reservationId))
    .where(and(
      eq(advanceOrders.tenantId, params.tenantId), inArray(advanceOrders.status, [...PLANNED_ORDER_STATUSES]), between(advanceOrders.scheduledFor, params.from, params.to),
      isNull(advanceOrders.preparedAt),
      sql`${advanceOrderItems.menuItemId} IS NOT NULL`, sourceCondition,
    ))
    .groupBy(advanceOrderItems.menuItemId);
  return rows.flatMap((row) => (row.productId === null ? [] : [{ productId: row.productId, quantity: `${row.quantity ?? '0'}.${'0'.repeat(DECIMAL_SCALE)}` }]));
}

// The shopping list offers these quantities as starting points; the person can still type their own.
export function buildRecipePlanningRoutes(params: { readonly database: Database }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/recipes-planning/planned-items', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CATALOG_MANAGE, tag: RECIPES_TAG, summary: 'Pratos já pedidos no período (para a lista de compras)',
      querySchema,
      handler: async (context) => {
        const { from, to, source } = context.query;
        const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
        if (days < 0) throw new ValidationError('A data final vem antes da inicial', { field: 'to' });
        if (days > MAX_PERIOD_DAYS) throw new ValidationError(`Escolha um período de até ${String(MAX_PERIOD_DAYS)} dias`, { field: 'to' });
        return { data: await listPlannedItems({ database: params.database, tenantId: actorOf(context).tenantId, source, from, to }) };
      },
    }),
  ];
}
