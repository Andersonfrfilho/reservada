// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { isValidCnpj } from '@/shared/text/cnpj';
import { isValidCpf } from '@/shared/text/cpf';

import { isLuhnValid } from './cardNumber';
import type { CardPaymentService } from './cardPayment.service';

const TAG = 'Pagamentos';
// Card testing is the attack here: few attempts per IP and per reservation, counted in Postgres (every instance sees the same total).
const ipLimiter = createPersistentRateLimiter({ scope: 'public.card-payment-ip', limit: 10, windowMs: 10 * 60_000 });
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
}).refine((body) => {
  const now = new Date();
  const year = Number(body.card.expiryYear);
  const month = Number(body.card.expiryMonth);
  return year > now.getUTCFullYear() || (year === now.getUTCFullYear() && month >= now.getUTCMonth() + 1);
}, { message: 'Cartão vencido', path: ['card', 'expiryMonth'] });
type CardBody = z.infer<typeof cardBodySchema>;

const inputOf = (body: CardBody) => ({ card: body.card, document: body.document, postalCode: body.postalCode, addressNumber: body.addressNumber, email: body.email, purpose: body.purpose });

export function buildCardPaymentRoutes(dependencies: {
  readonly cardPayments: Pick<CardPaymentService, 'payByToken' | 'payAsGuest'>;
  readonly tenantOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly id: string }>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  readonly secret: string;
}): RouteDefinition[] {
  const { cardPayments, tenantOf, guestOf, secret } = dependencies;
  return [
    // Right after the hold: the status token from the booking response is the proof.
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/reservation-requests/:code/payment/card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar com cartão no site, logo depois da pré-reserva', bodySchema: cardBodySchema,
      handler: async (context) => {
        const code = context.params['code'] ?? '';
        await ipLimiter.consume(context.ip);
        await reservationLimiter.consume(code);
        const tenant = await tenantOf(context);
        return { data: await cardPayments.payByToken({ tenantId: tenant.id, code, token: context.body.token ?? '', secret, ip: context.ip, input: inputOf(context.body) }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/card', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar com cartão a minha reserva', bodySchema: cardBodySchema,
      handler: async (context) => {
        const code = context.params['code'] ?? '';
        const principal = await guestOf(context);
        await ipLimiter.consume(context.ip);
        await reservationLimiter.consume(`${principal.tenantId}:${code}`);
        return { data: await cardPayments.payAsGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code, ip: context.ip, input: inputOf(context.body) }) };
      },
    }),
  ];
}
