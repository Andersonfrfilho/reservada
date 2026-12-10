// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { PaymentSummaryService } from './paymentSummary.service';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const MAXIMUM_PERIOD_DAYS = 366;
const MILLISECONDS_PER_DAY = 86_400_000;
const summaryQuerySchema = z.object({ from: DATE, to: DATE }).refine((query) => query.to >= query.from, { message: 'O fim vem depois do início', path: ['to'] })
  .refine((query) => (Date.parse(query.to) - Date.parse(query.from)) / MILLISECONDS_PER_DAY <= MAXIMUM_PERIOD_DAYS, { message: 'No máximo um ano', path: ['to'] });

// The owner's money dashboard: received by method, still to receive, deposits held, conversion of paid pre-reservations.
export function buildPaymentSummaryRoutes({ summary }: { readonly summary: PaymentSummaryService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/payments/summary', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Pagamentos', summary: 'Painel do dono: recebido por forma, a receber, cauções e conversão no período',
      querySchema: summaryQuerySchema,
      handler: async (context) => ({ data: await summary.summarize({ tenantId: actorOf(context).tenantId, ...context.query }) }),
    }),
  ];
}
