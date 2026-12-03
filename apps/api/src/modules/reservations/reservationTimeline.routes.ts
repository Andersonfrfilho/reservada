// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { daysBetweenIso } from '@/shared/time/holidays';
import { isValidIsoDate } from '@/shared/time/dates';

import type { ReservationTimelineService } from './reservationTimeline.service';

const MAXIMUM_WINDOW_DAYS = 100;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');

const querySchema = z.object({ from: isoDate, to: isoDate });

// The agenda window is `from` inclusive to `to` exclusive and capped, so one call never reads a whole year of claims.
export function buildReservationTimelineRoutes(dependencies: { readonly timeline: ReservationTimelineService }): RouteDefinition[] {
  return [
    defineRoute({
      auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: 'Reservas', method: 'GET', path: '/v1/reservations/timeline',
      summary: 'Agenda: unidades x dias com pré-reservas, reservas, portais, bloqueios e feriados', querySchema,
      handler: async (context) => {
        const { from, to } = context.query;
        const days = daysBetweenIso({ from, to });
        if (days < 1 || days > MAXIMUM_WINDOW_DAYS) throw new ValidationError(`O período vai de 1 a ${MAXIMUM_WINDOW_DAYS} dias`, { field: 'to' });
        return { data: await dependencies.timeline.timeline({ tenantId: actorOf(context).tenantId, from, to }) };
      },
    }),
  ];
}
