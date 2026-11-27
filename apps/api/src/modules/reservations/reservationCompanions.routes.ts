// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { replaceCompanionsSchema } from './reservationCompanion.types';
import type { ReservationCompanionsService } from './reservationCompanions.service';

const TAG = 'Reservas';

export function buildReservationCompanionsRoutes(dependencies: { readonly companionsService: ReservationCompanionsService }): RouteDefinition[] {
  const { companionsService } = dependencies;
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/companions', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Acompanhantes da reserva',
      handler: async (context) => ({ data: await companionsService.listForStaff({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/reservations/:id/companions', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Substituir a lista de acompanhantes',
      bodySchema: replaceCompanionsSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        return { data: await companionsService.replaceForStaff({ tenantId: actor.tenantId, reservationId: context.params['id'] ?? '', companions: context.body.companions, actorId: actor.actorId, ip: actor.ip }) };
      },
    }),
  ];
}
