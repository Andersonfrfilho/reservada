// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { FinanceResultService } from './financeResult.service';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const MAXIMUM_PERIOD_DAYS = 366;
const MILLISECONDS_PER_DAY = 86_400_000;
const periodSchema = z.object({ from: DATE, to: DATE }).refine((query) => query.to >= query.from, { message: 'O fim vem depois do início', path: ['to'] })
  .refine((query) => (Date.parse(query.to) - Date.parse(query.from)) / MILLISECONDS_PER_DAY <= MAXIMUM_PERIOD_DAYS, { message: 'No máximo um ano', path: ['to'] });

// The owner's result: revenue of the period minus the accounts to pay of the period, with the profit.
export function buildFinanceResultRoutes({ result }: { readonly result: FinanceResultService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/finance/result', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Financeiro', summary: 'Resultado do período: receita, contas a pagar e lucro',
      querySchema: periodSchema,
      handler: async (context) => ({ data: await result.resultOf({ tenantId: actorOf(context).tenantId, ...context.query }) }),
    }),
  ];
}
