// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { CaptchaVerifier } from '@/infra/http/captcha';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { isValidCpf } from '@/shared/text/cpf';

import type { ReservationChargeService } from './reservationCharge.service';

const TAG = 'Pagamentos';
const readLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const boletoLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const UF_PATTERN = /^[A-Za-z]{2}$/;
// Stripe's boleto needs the payer's CPF and full address; none of it is stored.
const boletoSchema = z.object({
  captchaToken: z.string().max(2048).optional(),
  cpf: z.string().trim().max(20).refine(isValidCpf, 'Informe um CPF válido'),
  address: z.object({
    postalCode: z.string().max(10).transform((value) => value.replace(/\D/g, '')).refine((value) => value.length === 8, 'CEP inválido'),
    street: z.string().trim().min(2, 'Informe a rua').max(120),
    number: z.string().trim().min(1, 'Informe o número').max(10),
    complement: z.string().trim().max(60).optional(),
    district: z.string().trim().max(60).optional(),
    city: z.string().trim().min(2, 'Informe a cidade').max(80),
    state: z.string().trim().refine((value) => UF_PATTERN.test(value), 'Informe a UF com duas letras').transform((value) => value.toUpperCase()),
  }),
});

// Both reads prove the reservation belongs to the caller (the token's company, or the signed-in guest) before the charge module is asked for anything.
export function buildReservationChargeStaffRoutes({ charges }: { readonly charges: Pick<ReservationChargeService, 'staffView' | 'retryCreation'> }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/payment/retry', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Gerar de novo a cobrança que não foi gerada (pré-reserva ainda no prazo)',
      handler: async (context) => ({ data: await charges.retryCreation({ actor: actorOf(context), reservationId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/payment', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Cobranças da reserva e status da geração da cobrança',
      handler: async (context) => ({ data: await charges.staffView({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }),
    }),
  ];
}

export function buildGuestReservationChargeRoutes(dependencies: {
  readonly charges: Pick<ReservationChargeService, 'guestView' | 'issueBoletoForGuest'>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  readonly captcha?: CaptchaVerifier | undefined;
}): RouteDefinition[] {
  const { charges, guestOf, captcha } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/payment', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Como pagar a minha reserva (Pix, cartão, boleto)',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await charges.guestView({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' }) };
      },
    }),
    // The CPF and the address go to the provider for this boleto only: never stored, logged or put in a job.
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/boleto', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Gerar o boleto da minha reserva com o CPF e o endereço de quem paga', bodySchema: boletoSchema,
      handler: async (context) => {
        const principal = await guestOf(context);
        boletoLimiter.consume(`${context.ip}:${principal.guestId}`);
        // Same Turnstile as the booking form (off when the deploy has no keys): the boleto is a Stripe call with the payer's data.
        await captcha?.assertHuman({ token: context.body.captchaToken, ip: context.ip });
        return { data: await charges.issueBoletoForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '', cpf: context.body.cpf, address: { ...context.body.address, country: 'BR' } }) };
      },
    }),
  ];
}
