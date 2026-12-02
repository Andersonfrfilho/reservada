// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { readRequestLocale } from '@/shared/i18n/requestLocale';
import { readLocalClock } from '@/shared/time/dates';

import { visitRequestSchema, visitStatusSchema } from './visitRequest.schema';
import { VISIT_STATUSES } from './visits.constant';
import type { VisitsService } from './visits.service';

const TAG = 'Visitas ao espaço de eventos';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const requestLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const listQuerySchema = z.object({ status: z.enum(VISIT_STATUSES).optional() });

export type VisitsRoutesDependencies = { readonly visits: VisitsService; readonly tenantsService: TenantsService };

export function buildVisitsRoutes({ visits, tenantsService }: VisitsRoutesDependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/visit-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedir uma visita ao espaço de eventos pelo site', bodySchema: visitRequestSchema,
      handler: async (context) => {
        requestLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        const visit = await visits.create({ tenantId: tenant.id, today, input: context.body, ip: context.ip, locale: readRequestLocale(context.url) });
        return { status: 201, data: { code: visit.code, status: visit.status } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/visits', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Pedidos de visita', querySchema: listQuerySchema,
      handler: async (context) => ({ data: await visits.list({ tenantId: actorOf(context).tenantId, status: context.query.status }) }),
    }),
    defineRoute({
      method: 'PATCH', path: '/v1/visits/:id/status', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Confirmar ou recusar uma visita', bodySchema: visitStatusSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const id = context.params['id'] ?? '';
        if (!UUID_PATTERN.test(id)) throw new NotFoundError('Visita');
        return { data: await visits.setStatus({ tenantId: actor.tenantId, id, actorId: actor.actorId, ip: actor.ip, status: context.body.status, statusNote: context.body.statusNote }) };
      },
    }),
  ];
}
