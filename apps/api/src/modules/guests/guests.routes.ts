// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { reservationInputSchema } from '@/modules/reservations/reservations.routes';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { ReservationClaimsService } from './reservationClaims.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { UnauthenticatedError, ValidationError } from '@/shared/errors/AppError';
import { readLocalClock } from '@/shared/time/dates';

import { GUEST_SESSION_COOKIE, GUEST_SESSION_COOKIE_PATH, GUEST_SESSION_TTL_SECONDS, type GuestsService } from './guests.service';

const TAG = 'Público';
// Site booking requests carry no account, so the limit stays per IP (a shared proxy IP can block a whole lodge; watch for 429s).
const requestLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
// Per IP is only a flood guard (many guests can share one proxy IP); the tight limit is per IP + e-mail, on top of the per-account lock.
const accountFloodLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const accountLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const claimLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

const reservationRequestSchema = reservationInputSchema.extend({
  guestEmail: z.string().trim().email('E-mail inválido').max(200),
  acceptsPrivacy: z.literal(true, { message: 'É preciso aceitar o uso dos dados para enviar o pedido' }),
});

// A quote asks for a price, not for held dates: the e-mail is optional (the phone is the contact) and a stay still needs both dates.
const quoteRequestSchema = reservationRequestSchema.extend({ guestEmail: z.string().trim().email('E-mail inválido').max(200).nullable().default(null) });

export type GuestsRoutesDependencies = {
  readonly guestsService: GuestsService;
  readonly reservationClaimsService: ReservationClaimsService;
  readonly reservationsService: ReservationsService;
// A quote asks for a price, not for held dates: the e-mail is optional (the phone is the contact) and a stay still needs both dates.
const quoteRequestSchema = reservationRequestSchema.extend({ guestEmail: z.string().trim().email('E-mail inválido').max(200).nullable().default(null) });

  readonly tenantsService: TenantsService;
};

function sessionCookie(value: string, maxAgeSeconds: number) {
  return { name: GUEST_SESSION_COOKIE, value, path: GUEST_SESSION_COOKIE_PATH, maxAgeSeconds, sameSite: 'Lax' as const };
}

export function buildGuestsRoutes(dependencies: GuestsRoutesDependencies): RouteDefinition[] {
  const { guestsService, reservationClaimsService, reservationsService, tenantsService } = dependencies;

  async function tenantOf(context: RequestContext<unknown, unknown>) {
    return tenantsService.findBySlug(context.params['slug'] ?? '');
  }

  async function guestOf(context: RequestContext<unknown, unknown>) {
    const tenant = await tenantOf(context);
    const principal = await guestsService.authenticate(context.cookies[GUEST_SESSION_COOKIE]);
    if (!principal || principal.tenantId !== tenant.id) throw new UnauthenticatedError('Entre na sua conta para continuar');
    return principal;
  }

  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/reservation-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido de reserva pelo site',
      bodySchema: reservationRequestSchema,
      handler: async (context) => {
        requestLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (context.body.checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante');
        const principal = await guestsService.authenticate(context.cookies[GUEST_SESSION_COOKIE]);
        const guestAccountId = principal?.tenantId === tenant.id ? principal.guestId : undefined;
        const { acceptsPrivacy: _acceptsPrivacy, ...input } = context.body;
        const reservation = await reservationsService.create({ tenantId: tenant.id, channel: 'site', input, guestAccountId, ip: context.ip });
        return { status: 201, data: { code: reservation.code, status: reservation.status }, ...(cookies ? { cookies } : {}) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/quote-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido de orçamento pelo site',
      bodySchema: quoteRequestSchema,
      handler: async (context) => {
        requestLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (context.body.checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante');
        const { acceptsPrivacy: _acceptsPrivacy, guestCpf: _guestCpf, ...input } = context.body;
        const { guestAccountId, cookies } = await resolveRequester({ context, tenantId: tenant.id, fields: context.body });
        const reservation = await reservationsService.create({ tenantId: tenant.id, channel: 'site', requestType: 'quote', input, guestAccountId, ip: context.ip });
        return { status: 201, data: { code: reservation.code, status: reservation.status }, ...(cookies ? { cookies } : {}) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/quote-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido de orçamento pelo site',
      bodySchema: quoteRequestSchema,
      handler: async (context) => {
        requestLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (context.body.checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante');
        const principal = await guestsService.authenticate(context.cookies[GUEST_SESSION_COOKIE]);
        const guestAccountId = principal?.tenantId === tenant.id ? principal.guestId : undefined;
        const { acceptsPrivacy: _acceptsPrivacy, ...input } = context.body;
        const reservation = await reservationsService.create({ tenantId: tenant.id, channel: 'site', requestType: 'quote', input, guestAccountId, ip: context.ip });
        return { status: 201, data: { code: reservation.code, status: reservation.status } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Criar conta do hóspede',
      bodySchema: z.object({
        name: z.string().trim().min(2, 'Informe o nome').max(120), email: z.string().trim().email('E-mail inválido').max(200),
        phone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
        password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres').max(200),
      }),
      handler: async (context) => {
        accountFloodLimiter.consume(context.ip);
        accountLimiter.consume(`${context.ip}:${context.body.email.toLowerCase()}`);
        const tenant = await tenantOf(context);
        const { guest, sessionToken } = await guestsService.register({ tenantId: tenant.id, ...context.body });
        return { status: 201, data: guest, cookies: [sessionCookie(sessionToken, GUEST_SESSION_TTL_SECONDS)] };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/login', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Entrar na área do hóspede',
      bodySchema: z.object({ email: z.string().trim().email('E-mail inválido'), password: z.string().min(1).max(200) }),
      handler: async (context) => {
        accountFloodLimiter.consume(context.ip);
        accountLimiter.consume(`${context.ip}:${context.body.email.toLowerCase()}`);
        const tenant = await tenantOf(context);
        const { guest, sessionToken } = await guestsService.login({ tenantId: tenant.id, ...context.body });
        return { data: guest, cookies: [sessionCookie(sessionToken, GUEST_SESSION_TTL_SECONDS)] };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/logout', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sair da área do hóspede',
      handler: async (context) => {
        await guestsService.logout(context.cookies[GUEST_SESSION_COOKIE]);
        return { status: 204, cookies: [sessionCookie('', 0)] };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Hóspede logado',
      handler: async (context) => ({ data: await guestsService.me(await guestOf(context)) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Minhas reservas',
      handler: async (context) => ({ data: await guestsService.listReservations(await guestOf(context)) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/claim', auth: ROUTE_AUTH.PUBLIC, tag: TAG,
      summary: 'Ligar à minha conta a reserva feita pelo WhatsApp',
      bodySchema: z.object({ token: z.string().trim().min(20).max(200) }),
      handler: async (context) => {
        const principal = await guestOf(context);
        claimLimiter.consume(`${context.ip}:${principal.guestId}`);
        const claimed = await reservationClaimsService.claim({ tenantId: principal.tenantId, guestId: principal.guestId, token: context.body.token });
        return { data: claimed };
      },
    }),
  ];
}
