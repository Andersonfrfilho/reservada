// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';
import { daysBetweenIso } from '@/shared/time/holidays';
import { addDaysToIso, BUSINESS_TIME_ZONE, isValidIsoDate, readLocalClock } from '@/shared/time/dates';

import { buildAgendaOverview, OVERVIEW_WINDOW_DAYS } from './agendaOverview';

import type { ReservationTimelineService } from './reservationTimeline.service';

const MAXIMUM_WINDOW_DAYS = 100;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');

const querySchema = z.object({ from: isoDate, to: isoDate });

// The agenda window is `from` inclusive to `to` exclusive and capped, so one call never reads a whole year of claims.
export function buildReservationTimelineRoutes(dependencies: { readonly timeline: ReservationTimelineService; readonly now?: () => Date }): RouteDefinition[] {
  const now = dependencies.now ?? ((): Date => new Date());
  return [
    defineRoute({
      auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: 'Reservas', method: 'GET', path: '/v1/reservations/timeline',
      summary: 'Agenda: unidades x dias com reservas (inclusive aguardando pagamento), portais, bloqueios e feriados', querySchema,
      handler: async (context) => {
        const { from, to } = context.query;
        const days = daysBetweenIso({ from, to });
        if (days < 1 || days > MAXIMUM_WINDOW_DAYS) throw new ValidationError(`O período vai de 1 a ${MAXIMUM_WINDOW_DAYS} dias`, { field: 'to' });
        return { data: await dependencies.timeline.timeline({ tenantId: actorOf(context).tenantId, from, to }) };
      },
    }),
    defineRoute({
      auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: 'Reservas', method: 'GET', path: '/v1/reservations/agenda-overview',
      summary: 'Agenda: entradas e saídas dos próximos dias, reservas aguardando pagamento e reservas de portais',
      handler: async (context) => {
        const today = readLocalClock({ now: now(), timezone: BUSINESS_TIME_ZONE }).date;
        // From the day before, so a stay leaving today (its last night was yesterday) is read too.
        const timeline = await dependencies.timeline.timeline({
          tenantId: actorOf(context).tenantId, from: addDaysToIso({ isoDate: today, days: -1 }), to: addDaysToIso({ isoDate: today, days: OVERVIEW_WINDOW_DAYS }),
        });
        return { data: buildAgendaOverview({ today, timeline }) };
      },
    }),
  ];
}
