// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { replaceCompanionsSchema } from '@/modules/reservations/reservationCompanion.types';
import { guestWelcomeUpdateSchema } from '@/modules/reservations/reservationWelcome.schema';
import type { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import { pickWelcomeAnswers } from '@/modules/reservations/welcomeSurprise';
import { isWelcomeSurpriseEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { readLocalClock } from '@/shared/time/dates';

const TAG = 'Público';
const saveLimiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });
const readLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const HISTORY_PATH = '/v1/public/:slug/guests/me/companions-history';
const WELCOME_PATH = '/v1/public/:slug/guests/me/reservations/:code/welcome';
const COMPANIONS_PATH = '/v1/public/:slug/guests/me/reservations/:code/companions';

export type GuestCompanionsRoutesDependencies = {
  readonly companionsService: ReservationCompanionsService;
  readonly tenantsService: TenantsService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  // Same as guestOf, then the company's activation rule (the actions that change data).
  readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

export function buildGuestCompanionsRoutes(dependencies: GuestCompanionsRoutesDependencies): RouteDefinition[] {
  const { companionsService, tenantsService, guestOf, activeGuestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: HISTORY_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pessoas das minhas reservas anteriores (preenchimento rápido)',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await companionsService.listHistoryForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId }) };
      },
    }),
    defineRoute({
      method: 'GET', path: COMPANIONS_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Acompanhantes da minha reserva',
      handler: async (context) => {
        const principal = await guestOf(context);
        return { data: await companionsService.listForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode: context.params['code'] ?? '' }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: COMPANIONS_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Substituir os acompanhantes da minha reserva',
      bodySchema: replaceCompanionsSchema,
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        saveLimiter.consume(`${context.ip}:${principal.guestId}`);
        const tenant = await tenantsService.findById(principal.tenantId);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        return { data: await companionsService.replaceForGuest({
          tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode: context.params['code'] ?? '', today, companions: context.body.companions, ip: context.ip,
        }) };
      },
    }),
    defineRoute({
      method: 'GET', path: WELCOME_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Surpresa de boas-vindas da minha reserva',
      handler: async (context) => {
        const principal = await guestOf(context);
        return { data: await companionsService.getWelcomeForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode: context.params['code'] ?? '' }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: WELCOME_PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Salvar a surpresa de boas-vindas da minha reserva',
      bodySchema: guestWelcomeUpdateSchema,
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        saveLimiter.consume(`${context.ip}:${principal.guestId}`);
        const tenant = await tenantsService.findById(principal.tenantId);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        const reservationCode = context.params['code'] ?? '';
        const welcome = isWelcomeSurpriseEnabled(tenant.siteSettings) ? context.body
          : { ...context.body, ...pickWelcomeAnswers(await companionsService.getWelcomeForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode })) };
        return { data: await companionsService.replaceWelcomeForGuest({
          tenantId: principal.tenantId, guestAccountId: principal.guestId, reservationCode, today, welcome, ip: context.ip,
        }) };
      },
    }),
  ];
}
