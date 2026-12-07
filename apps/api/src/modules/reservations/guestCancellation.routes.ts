// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import type { GuestCancellationService } from './guestCancellation.service';

const TAG = 'Reservas';
const limiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });
const requestSchema = z.object({ reason: z.string().trim().max(300).optional() });
const decisionSchema = z.object({
  decision: z.enum(['approve', 'decline']),
  approvedRefundCents: z.number().int().min(0).max(100_000_000).optional(),
  note: z.string().trim().max(500).default(''),
});
const releaseSchema = z.object({ guestAccountId: z.string().uuid() });

// What the guest sees and does about cancelling a paid reservation: the options (deadline, refund by the company's bands, other dates), and the request itself.
// Only the signed-in, activated guest and only their own reservation (404 for any other code): the account is the proof of who is asking.
export function buildGuestCancellationRoutes(dependencies: { readonly cancellations: GuestCancellationService; readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal> }): RouteDefinition[] {
  const { cancellations, activeGuestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/cancellation', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Opções para cancelar uma reserva paga: prazo, devolução pela regra e outras datas',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        limiter.consume(`${context.ip}:${principal.guestId}`);
        const params = { tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' };
        return { data: { options: await cancellations.describe(params), request: await cancellations.latestOf(params) } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/cancellation', auth: ROUTE_AUTH.PUBLIC, tag: TAG, bodySchema: requestSchema, summary: 'Pedir o cancelamento de uma reserva paga (a equipe responde)',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        limiter.consume(`${context.ip}:${principal.guestId}`);
        const request = await cancellations.request({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '', reason: context.body.reason, ip: context.ip });
        return { status: 201, data: { request } };
      },
    }),
  ];
}

export function buildCancellationRequestsRoutes({ cancellations }: { readonly cancellations: GuestCancellationService }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'GET', path: '/v1/cancellation-requests', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Pedidos de cancelamento de reservas pagas',
      handler: async (context) => ({ data: await cancellations.list({ tenantId: actorOf(context).tenantId, status: context.query?.['status'] || undefined }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/cancellation-requests/:requestId/decision', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, bodySchema: decisionSchema,
      summary: 'Aprovar (cancela e propõe a devolução) ou recusar um pedido de cancelamento',
      handler: async (context) => ({ data: await cancellations.decide({ actor: actorOf(context), requestId: context.params['requestId'] ?? '', ...context.body }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/cancellation-requests/release-block', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_WRITE, tag: TAG, bodySchema: releaseSchema,
      summary: 'Liberar o hóspede bloqueado por cancelamentos para voltar a reservar',
      handler: async (context) => {
        await cancellations.releaseBlock({ actor: actorOf(context), guestAccountId: context.body.guestAccountId });
        return { data: { released: true } };
      },
    }),
  ];
}
