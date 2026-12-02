// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { ReservationRescheduleService } from '@/modules/reservations/reservationReschedule.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { isValidIsoDate } from '@/shared/time/dates';

const TAG = 'Público';
const changeLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const readLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const RESERVATION_PATH = '/v1/public/:slug/guests/me/reservations/:code/reschedule';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');

// Lodging sends the new stay (checkIn + checkOut); a table booking sends the new day (checkIn) and time.
const rescheduleSchema = z.object({
  checkIn: isoDate,
  checkOut: isoDate.nullable().default(null),
  time: z.string().regex(TIME_PATTERN, 'Horário inválido').nullable().default(null),
});

export type GuestRescheduleRoutesDependencies = {
  readonly rescheduleService: ReservationRescheduleService;
  readonly tenantsService: TenantsService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  // Same as guestOf, then the company's activation rule (the actions that change data).
  readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

export function buildGuestRescheduleRoutes(dependencies: GuestRescheduleRoutesDependencies): RouteDefinition[] {
  const { rescheduleService, tenantsService, guestOf, activeGuestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reschedule-states', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Quais das minhas reservas aceitam troca de data',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await rescheduleService.describeAll({ tenant: await tenantsService.findById(principal.tenantId), guestAccountId: principal.guestId }) };
      },
    }),
    defineRoute({
      method: 'GET', path: RESERVATION_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Regra e datas ocupadas para trocar a data da minha reserva',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await rescheduleService.describe({
          tenant: await tenantsService.findById(principal.tenantId), guestAccountId: principal.guestId, reservationCode: context.params['code'] ?? '',
        }) };
      },
    }),
    defineRoute({
      method: 'POST', path: RESERVATION_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Trocar a data da minha reserva (datas livres, dentro do prazo)',
      bodySchema: rescheduleSchema,
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        changeLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await rescheduleService.reschedule({
          tenant: await tenantsService.findById(principal.tenantId), guestAccountId: principal.guestId,
          reservationCode: context.params['code'] ?? '', ip: context.ip, ...context.body,
        }) };
      },
    }),
  ];
}
