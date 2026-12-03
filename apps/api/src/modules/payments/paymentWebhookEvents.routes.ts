// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { WEBHOOK_EVENT_SCOPE, WEBHOOK_REPROCESS_MAX_ITEMS, type PaymentWebhookEventsService } from './paymentWebhookEvents.service';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/webhook-events';
const LIST_MAX_ITEMS = 100;
// Each reprocess asks the provider about the payment: keep it from being used as a probe.
const reprocessLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

const listQuerySchema = z.object({
  scope: z.enum([WEBHOOK_EVENT_SCOPE.ATTENTION, WEBHOOK_EVENT_SCOPE.ALL]).default(WEBHOOK_EVENT_SCOPE.ATTENTION),
  limit: z.coerce.number().int().min(1).max(LIST_MAX_ITEMS).default(50),
});
const bulkBodySchema = z.object({ eventIds: z.array(z.string().uuid()).min(1).max(WEBHOOK_REPROCESS_MAX_ITEMS).optional() });

// Owner and manager: the payment notices that did not settle, with a plain-language reason, and the way to process them again (one or many, audited).
export function buildPaymentWebhookEventsRoutes({ events }: { readonly events: PaymentWebhookEventsService }): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Avisos de pagamento do Asaas (por padrão, os que pedem atenção) com o motivo em linguagem simples', querySchema: listQuerySchema,
      handler: async (context) => ({ data: await events.list({ tenantId: actorOf(context).tenantId, scope: context.query.scope, limit: context.query.limit }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/reprocess`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reprocessar avisos em massa (sem corpo: todos os pendentes); devolve o resumo por aviso', bodySchema: bulkBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        reprocessLimiter.consume(actor.actorId);
        return { data: await events.reprocess({ ...actor, eventIds: context.body.eventIds }) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:eventId/reprocess`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reprocessar um aviso de pagamento',
      handler: async (context) => {
        const actor = actorOf(context);
        reprocessLimiter.consume(actor.actorId);
        return { data: await events.reprocessOne({ ...actor, eventId: context.params['eventId'] ?? '' }) };
      },
    }),
  ];
}
