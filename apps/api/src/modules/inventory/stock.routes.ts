// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { STOCK_ITEM_KINDS } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidIsoDate } from '@/shared/time/dates';

import type { StockService } from './stock.service';
import type { RecipeStockService } from './recipeStock.service';

const BASE = '/v1/stock';
const TAG = 'Estoque e chalés';
const uuid = z.string().uuid();
const amount = z.string().trim().regex(/^\d{1,6}(?:[.,]\d{1,3})?$/, 'Informe até três casas decimais.')
  .transform((value) => Math.round(Number(value.replace(',', '.')) * 1_000));
const positiveAmount = amount.refine((value) => value > 0, 'Informe uma quantidade maior que zero.');
const date = z.string().refine(isValidIsoDate);
const line = (quantity: typeof amount) => z.object({ itemId: uuid, quantity });
const dates = z.object({ from: date, to: date }).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days <= 92;
}, 'Escolha um período de até 93 dias.');
const item = z.object({ name: z.string().trim().min(1).max(120), unit: z.string().trim().min(1).max(20), kind: z.enum(STOCK_ITEM_KINDS), minimum: amount });
const movement = z.object({
  itemId: uuid, kind: z.enum(['entry', 'exit', 'loss', 'adjust_in', 'adjust_out', 'transfer']), quantity: positiveAmount,
  fromResourceId: uuid.nullable(), toResourceId: uuid.nullable(), requestId: uuid, note: z.string().trim().max(240).default(''),
});
const plan = z.object({ lines: z.array(line(positiveAmount)).max(80) });
const preparation = z.object({ supplied: z.array(line(amount)).min(1).max(80) });
const checkout = z.object({ returned: z.array(z.object({ itemId: uuid, remaining: amount, damaged: amount, missing: amount })).min(1).max(80) });

function id(value: string | undefined): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw new ValidationError('Identificador inválido.');
  return parsed.data;
}

export function buildStockRoutes(stock: StockService, recipes: RecipeStockService): RouteDefinition[] {
  const staff = { auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG } as const;
  const manager = { ...staff, permission: PERMISSION.CATALOG_MANAGE } as const;
  return [
    defineRoute({ ...staff, method: 'GET', path: BASE, summary: 'Saldos, histórico e conferência dos chalés', querySchema: dates,
      handler: async (ctx) => ({ data: await stock.view(actorOf(ctx).tenantId, ctx.query.from, ctx.query.to) }) }),
    defineRoute({ ...manager, method: 'POST', path: `${BASE}/items`, summary: 'Cadastrar item do estoque', bodySchema: item,
      handler: async (ctx) => ({ status: 201, data: await stock.create(actorOf(ctx).tenantId, ctx.body) }) }),
    defineRoute({ ...manager, method: 'PATCH', path: `${BASE}/items/:itemId`, summary: 'Alterar estoque mínimo', bodySchema: z.object({ minimum: amount }),
      handler: async (ctx) => ({ data: await stock.update(actorOf(ctx).tenantId, id(ctx.params['itemId']), ctx.body.minimum) }) }),
    defineRoute({ ...manager, method: 'PUT', path: `${BASE}/items/:itemId/ingredient`, summary: 'Vincular um insumo das fichas técnicas ao item', bodySchema: z.object({ ingredientId: uuid.nullable() }),
      handler: async (ctx) => ({ data: await recipes.link(actorOf(ctx).tenantId, id(ctx.params['itemId']), ctx.body.ingredientId) }) }),
    defineRoute({ ...manager, method: 'POST', path: `${BASE}/movements`, summary: 'Movimentar estoque físico', bodySchema: movement,
      handler: async (ctx) => ({ data: await stock.move(actorOf(ctx), ctx.body) }) }),
    defineRoute({ ...manager, method: 'PUT', path: `${BASE}/chalets/:resourceId/plan`, summary: 'Salvar lista padrão do chalé', bodySchema: plan,
      handler: async (ctx) => { await stock.savePlan(actorOf(ctx), id(ctx.params['resourceId']), ctx.body.lines); return { status: 204 }; } }),
    defineRoute({ ...staff, method: 'POST', path: `${BASE}/stays/:reservationId/:resourceId/prepare`, summary: 'Confirmar itens entregues no chalé', bodySchema: preparation,
      handler: async (ctx) => ({ data: await stock.prepare({ ...actorOf(ctx), resourceId: id(ctx.params['resourceId']), reservationId: id(ctx.params['reservationId']) }, ctx.body.supplied) }) }),
    defineRoute({ ...staff, method: 'POST', path: `${BASE}/stays/:reservationId/:resourceId/checkout`, summary: 'Conferir consumo, falta ou avaria após a estadia', bodySchema: checkout,
      handler: async (ctx) => ({ data: await stock.checkOut({ ...actorOf(ctx), resourceId: id(ctx.params['resourceId']), reservationId: id(ctx.params['reservationId']) }, ctx.body.returned) }) }),
  ];
}
