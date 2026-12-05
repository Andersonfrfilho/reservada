// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { isValidCnpj } from '@/shared/text/cnpj';
import { isValidCpf } from '@/shared/text/cpf';

import { isLuhnValid } from './cardNumber';
import type { CardPaymentInput, CardPaymentService } from './cardPayment.service';
import { NotFoundError } from '@/shared/errors/AppError';

const TAG = 'Pagamentos';
// Card testing is the attack here: few attempts per IP and per reservation, counted in Postgres (every instance sees the same total).
const ipLimiter = createPersistentRateLimiter({ scope: 'public.card-payment-ip', limit: 10, windowMs: 10 * 60_000 });
// Listing, choosing and removing saved cards: generous for a person, a wall for a script walking card ids.
const savedCardsLimiter = createPersistentRateLimiter({ scope: 'public.saved-cards-guest', limit: 60, windowMs: 10 * 60_000 });
const reservationLimiter = createPersistentRateLimiter({ scope: 'public.card-payment-reservation', limit: 6, windowMs: 10 * 60_000 });

const digits = (value: string): string => value.replace(/\D/g, '');
// Messages never echo what was typed.
const cardBodySchema = z.object({
  token: z.string().max(200).optional(),
  purpose: z.string().max(40).optional(),
  card: z.object({
    holderName: z.string().trim().min(2, 'Informe o nome como está no cartão').max(100),
    number: z.string().max(30).transform(digits).refine((value) => value.length >= 13 && value.length <= 19 && isLuhnValid(value), 'Número do cartão inválido'),
    expiryMonth: z.string().max(2).transform(digits).refine((value) => /^(0[1-9]|1[0-2])$/.test(value.padStart(2, '0')), 'Mês de validade inválido').transform((value) => value.padStart(2, '0')),
    expiryYear: z.string().max(4).transform(digits).refine((value) => value.length === 2 || value.length === 4, 'Ano de validade inválido').transform((value) => (value.length === 2 ? `20${value}` : value)),
    cvv: z.string().max(4).transform(digits).refine((value) => value.length === 3 || value.length === 4, 'Código de segurança inválido'),
  }),
  document: z.string().max(20).transform(digits).refine((value) => isValidCpf(value) || isValidCnpj(value), 'CPF ou CNPJ do titular inválido'),
  postalCode: z.string().max(10).transform(digits).refine((value) => value.length === 8, 'CEP inválido'),
  addressNumber: z.string().trim().min(1, 'Informe o número do endereço').max(10),
  email: z.preprocess((value) => (value === '' ? undefined : value), z.string().trim().email('E-mail inválido').max(200).optional()),
  // Only honoured for a logged-in guest paying their own reservation.
  saveCard: z.boolean().optional(),
}).refine((body) => {
  const now = new Date();
  const year = Number(body.card.expiryYear);
  const month = Number(body.card.expiryMonth);
  return year > now.getUTCFullYear() || (year === now.getUTCFullYear() && month >= now.getUTCMonth() + 1);
}, { message: 'Cartão vencido', path: ['card', 'expiryMonth'] });
type CardBody = z.infer<typeof cardBodySchema>;
const savedCardBodySchema = z.object({ token: z.string().max(200).optional(), purpose: z.string().max(40).optional(), savedCardId: z.string().uuid('Cartão salvo inválido') });
type SavedCardBody = z.infer<typeof savedCardBodySchema>;
const cardIdSchema = z.string().uuid();

const inputOf = (body: CardBody): CardPaymentInput => ({ kind: 'typed', card: body.card, document: body.document, postalCode: body.postalCode, addressNumber: body.addressNumber, email: body.email, saveCard: body.saveCard, purpose: body.purpose });
const savedInputOf = (body: SavedCardBody): CardPaymentInput => ({ kind: 'saved', savedCardId: body.savedCardId, purpose: body.purpose });

// Without a session a saved card simply does not exist: the guest is optional on the token route.
async function optionalGuest(guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>, context: RequestContext<unknown, unknown>): Promise<GuestPrincipal | undefined> {
  return guestOf(context).catch(() => undefined);
}

export function buildCardPaymentRoutes(dependencies: {
  readonly cardPayments: Pick<CardPaymentService, 'payByToken' | 'payAsGuest' | 'listCards' | 'setDefaultCard' | 'removeCard'>;
  readonly tenantOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly id: string }>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  readonly secret: string;
}): RouteDefinition[] {
  const { cardPayments, tenantOf, guestOf, secret } = dependencies;
  const byToken = async (context: RequestContext<unknown, unknown>, token: string | undefined, input: CardPaymentInput) => {
    const code = context.params['code'] ?? '';
    await ipLimiter.consume(context.ip);
    await reservationLimiter.consume(code);
    const tenant = await tenantOf(context);
    const guest = await optionalGuest(guestOf, context);
    return { data: await cardPayments.payByToken({ tenantId: tenant.id, code, token: token ?? '', secret, ip: context.ip, sessionGuestId: guest?.guestId, input }) };
  };
  const asGuest = async (context: RequestContext<unknown, unknown>, input: CardPaymentInput) => {
    const code = context.params['code'] ?? '';
    const principal = await guestOf(context);
    await ipLimiter.consume(context.ip);
    await reservationLimiter.consume(`${principal.tenantId}:${code}`);
    return { data: await cardPayments.payAsGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code, ip: context.ip, input }) };
  };
  const cardIdOf = (context: RequestContext<unknown, unknown>): string => {
    const parsed = cardIdSchema.safeParse(context.params['cardId']);
    if (!parsed.success) throw new NotFoundError('Cartão salvo');
    return parsed.data;
  };
  return [
    // Right after the hold: the status token from the booking response is the proof.
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/reservation-requests/:code/payment/card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar com cartão no site, logo depois da pré-reserva', bodySchema: cardBodySchema,
      handler: (context) => byToken(context, context.body.token, inputOf(context.body)),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/reservation-requests/:code/payment/saved-card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar com um cartão salvo logo depois da pré-reserva (hóspede logado)', bodySchema: savedCardBodySchema,
      handler: (context) => byToken(context, context.body.token, savedInputOf(context.body)),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar com cartão a minha reserva', bodySchema: cardBodySchema,
      handler: (context) => asGuest(context, inputOf(context.body)),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/saved-card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar a minha reserva com um cartão salvo', bodySchema: savedCardBodySchema,
      handler: (context) => asGuest(context, savedInputOf(context.body)),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/cards', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Meus cartões salvos (bandeira e final, nunca o número)',
      handler: async (context) => {
        const principal = await guestOf(context);
        await savedCardsLimiter.consume(`${principal.tenantId}:${principal.guestId}`);
        return { data: await cardPayments.listCards({ tenantId: principal.tenantId, guestAccountId: principal.guestId }) };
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
