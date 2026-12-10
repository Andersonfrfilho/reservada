// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { NotFoundError } from '@/shared/errors/AppError';

import type { CardPaymentService, CardPaymentTarget } from './cardPayment.service';

const TAG = 'Pagamentos';
// Card testing is the attack here: few attempts per IP and per reservation, counted in Postgres (every instance sees the same total).
const ipLimiter = createPersistentRateLimiter({ scope: 'public.card-payment-ip', limit: 10, windowMs: 10 * 60_000 });
// Listing, choosing and removing saved cards: generous for a person, a wall for a script walking card ids.
const savedCardsLimiter = createPersistentRateLimiter({ scope: 'public.saved-cards-guest', limit: 60, windowMs: 10 * 60_000 });
const reservationLimiter = createPersistentRateLimiter({ scope: 'public.card-payment-reservation', limit: 6, windowMs: 10 * 60_000 });

const baseBodySchema = z.object({ token: z.string().max(200).optional(), purpose: z.string().max(40).optional() });
const savedCardBodySchema = baseBodySchema.extend({ savedCardId: z.string().uuid('Cartão salvo inválido') });
const cardIdSchema = z.string().uuid();
// `?provider=stripe|asaas` narrows the list to the cards a payment form can charge; anything else lists all.
const providerOf = (value: unknown): string | undefined => (value === 'stripe' || value === 'asaas' ? value : undefined);

// Without a session a saved card simply does not exist: the guest is optional on the token route.
async function optionalGuest(guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>, context: RequestContext<unknown, unknown>): Promise<GuestPrincipal | undefined> {
  return guestOf(context).catch(() => undefined);
}

// The card itself is typed in Stripe's form in the page and never reaches these routes: they only save it (logged-in guest, own reservation) and pay with a saved one.
export function buildCardPaymentRoutes(dependencies: {
  readonly cardPayments: Pick<CardPaymentService, 'prepareSaving' | 'rememberCard' | 'payWithSavedCard' | 'listCards' | 'setDefaultCard' | 'removeCard'>;
  readonly tenantOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly id: string }>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  readonly secret: string;
}): RouteDefinition[] {
  const { cardPayments, tenantOf, guestOf, secret } = dependencies;
  const byToken = async (context: RequestContext<unknown, unknown>, token: string | undefined): Promise<CardPaymentTarget> => {
    const code = context.params['code'] ?? '';
    await ipLimiter.consume(context.ip);
    await reservationLimiter.consume(code);
    const tenant = await tenantOf(context);
    const guest = await optionalGuest(guestOf, context);
    return { via: 'token', tenantId: tenant.id, code, token: token ?? '', secret, sessionGuestId: guest?.guestId };
  };
  const asGuest = async (context: RequestContext<unknown, unknown>): Promise<CardPaymentTarget> => {
    const code = context.params['code'] ?? '';
    const principal = await guestOf(context);
    await ipLimiter.consume(context.ip);
    await reservationLimiter.consume(`${principal.tenantId}:${code}`);
    return { via: 'guest', tenantId: principal.tenantId, code, guestAccountId: principal.guestId };
  };
  const cardIdOf = (context: RequestContext<unknown, unknown>): string => {
    const parsed = cardIdSchema.safeParse(context.params['cardId']);
    if (!parsed.success) throw new NotFoundError('Cartão salvo');
    return parsed.data;
  };
  // The same three actions right after the hold (the status token from the booking response, plus the guest's session) and from "Minha conta".
  const paymentRoutes = (base: string, targetOf: (context: RequestContext<unknown, unknown>, token: string | undefined) => Promise<CardPaymentTarget>, label: string): RouteDefinition[] => [
    defineRoute({
      method: 'POST', path: `${base}/card/save`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: `Guardar o cartão que vai ser digitado no formulário da Stripe (${label})`, bodySchema: baseBodySchema,
      handler: async (context) => ({ data: await cardPayments.prepareSaving({ target: await targetOf(context, context.body.token), purpose: context.body.purpose }) }),
    }),
    defineRoute({
      method: 'POST', path: `${base}/card/remember`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: `Depois do pagamento aprovado, registrar o cartão guardado (${label})`, bodySchema: baseBodySchema,
      handler: async (context) => ({ data: await cardPayments.rememberCard({ target: await targetOf(context, context.body.token) }) }),
    }),
    defineRoute({
      method: 'POST', path: `${base}/saved-card`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: `Pagar com um cartão salvo (${label})`, bodySchema: savedCardBodySchema,
      handler: async (context) => ({ data: await cardPayments.payWithSavedCard({ target: await targetOf(context, context.body.token), savedCardId: context.body.savedCardId, ip: context.ip, purpose: context.body.purpose }) }),
    }),
  ];
  return [
    ...paymentRoutes('/v1/public/:slug/reservation-requests/:code/payment', byToken, 'logo depois da reserva, hóspede logado'),
    ...paymentRoutes('/v1/public/:slug/guests/me/reservations/:code/payment', (context) => asGuest(context), 'minha reserva'),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/cards', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Meus cartões salvos (bandeira e final, nunca o número)',
      handler: async (context) => {
        const principal = await guestOf(context);
        await savedCardsLimiter.consume(`${principal.tenantId}:${principal.guestId}`);
        return { data: await cardPayments.listCards({ tenantId: principal.tenantId, guestAccountId: principal.guestId, provider: providerOf((context.query as Record<string, unknown> | undefined)?.['provider']) }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/public/:slug/guests/me/cards/:cardId/default', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Usar este cartão salvo por padrão',
      handler: async (context) => {
        const principal = await guestOf(context);
        await savedCardsLimiter.consume(`${principal.tenantId}:${principal.guestId}`);
        return { data: await cardPayments.setDefaultCard({ tenantId: principal.tenantId, guestAccountId: principal.guestId, cardId: cardIdOf(context) }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/public/:slug/guests/me/cards/:cardId', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Remover um cartão salvo',
      handler: async (context) => {
        const principal = await guestOf(context);
        await savedCardsLimiter.consume(`${principal.tenantId}:${principal.guestId}`);
        await cardPayments.removeCard({ tenantId: principal.tenantId, guestAccountId: principal.guestId, cardId: cardIdOf(context), ip: context.ip });
        return { status: 204 };
      },
    }),
  ];
}
