// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { DELETION_STATUS, type DataDeletionService } from './dataDeletion.service';

const GUEST_PATH = '/v1/public/:slug/guests/me/data-deletion-request';
const requestLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const resolveBodySchema = z.object({ outcome: z.enum([DELETION_STATUS.COMPLETED, DELETION_STATUS.DECLINED]) });
const listQuerySchema = z.object({ status: z.enum([DELETION_STATUS.PENDING, DELETION_STATUS.COMPLETED, DELETION_STATUS.DECLINED]).optional() });

export type DataDeletionRoutesDependencies = {
  readonly dataDeletionService: DataDeletionService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

export function buildDataDeletionRoutes({ dataDeletionService, guestOf }: DataDeletionRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.CUSTOMERS_WRITE;
  return [
    defineRoute({
      method: 'GET', path: GUEST_PATH, auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Situação do meu pedido de exclusão de dados',
      handler: async (context) => {
        const principal = await guestOf(context);
        return { data: await dataDeletionService.stateOf({ tenantId: principal.tenantId, guestAccountId: principal.guestId }) };
      },
    }),
    defineRoute({
      method: 'POST', path: GUEST_PATH, auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Pedir a exclusão da minha conta e dos meus dados (a equipe atende em até 15 dias)',
      handler: async (context) => {
        const principal = await guestOf(context);
        requestLimiter.consume(`${context.ip}:${principal.guestId}`);
        const { isNew, ...state } = await dataDeletionService.request({ tenantId: principal.tenantId, guestAccountId: principal.guestId, ip: context.ip });
        return { status: isNew ? 201 : 200, data: state };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/data-deletion-requests', auth: ROUTE_AUTH.STAFF, permission, tag: 'Privacidade', summary: 'Pedidos de exclusão de dados',
      querySchema: listQuerySchema,
      handler: async (context) => ({ data: await dataDeletionService.listForStaff({ tenantId: actorOf(context).tenantId, status: context.query.status }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/data-deletion-requests/:requestId/resolve', auth: ROUTE_AUTH.STAFF, permission, tag: 'Privacidade', summary: 'Marcar o pedido como atendido ou recusado',
      bodySchema: resolveBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        await dataDeletionService.resolve({ tenantId: actor.tenantId, requestId: context.params['requestId'] ?? '', actorId: actor.actorId, ip: actor.ip, outcome: context.body.outcome });
        return { status: 204 };
      },
    }),
  ];
}
