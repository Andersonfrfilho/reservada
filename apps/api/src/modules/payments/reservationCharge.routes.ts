// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { CaptchaVerifier } from '@/infra/http/captcha';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { ValidationError } from '@/shared/errors/AppError';
import { isValidCnpj, maskCnpj } from '@/shared/text/cnpj';
import { isValidCpf } from '@/shared/text/cpf';

import type { GuestBillingProfileService } from '@/modules/guests/guestBillingProfile.service';

import type { ReservationChargeService } from './reservationCharge.service';

const TAG = 'Pagamentos';
const readLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const boletoLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60_000 });
const UF_PATTERN = /^[A-Za-z]{2}$/;
// Stripe's boleto needs the payer's CPF and full address. They are used for this boleto only, unless the guest asked to keep them (`saveProfile`, see GuestBillingProfileService).
export const billingAddressSchema = z.object({
  postalCode: z.string().max(10).transform((value) => value.replace(/\D/g, '')).refine((value) => value.length === 8, 'CEP inválido'),
  street: z.string().trim().min(2, 'Informe a rua').max(120),
  number: z.string().trim().min(1, 'Informe o número').max(10),
  complement: z.string().trim().max(60).optional(),
  district: z.string().trim().max(60).optional(),
  city: z.string().trim().min(2, 'Informe a cidade').max(80),
  state: z.string().trim().refine((value) => UF_PATTERN.test(value), 'Informe a UF com duas letras').transform((value) => value.toUpperCase()),
});
// CPF and address are optional: left out, the ones the guest kept on the account are used. The payer can be someone else: typing another CPF/address is one-off and never overwrites the account's.
const boletoSchema = z.object({
  captchaToken: z.string().max(2048).optional(),
  // CPF (a person) or CNPJ (a company): the provider tells them apart by the digits. Both are checked by their check digits.
  cpf: z.string().trim().max(20).refine((value) => isValidCpf(value) || isValidCnpj(value), 'Informe um CPF ou CNPJ válido').optional(),
  address: billingAddressSchema.optional(),
  // Ask to keep the CPF (only if it is the account's own) and the address for the next boleto; needs the guest's explicit tick.
  saveProfile: z.boolean().optional(),
});
const MISSING_PAYER_MESSAGE = 'Informe o CPF ou CNPJ e o endereço de quem vai pagar';

// Both reads prove the reservation belongs to the caller (the token's company, or the signed-in guest) before the charge module is asked for anything.
export function buildReservationChargeStaffRoutes({ charges }: { readonly charges: Pick<ReservationChargeService, 'staffView' | 'retryCreation'> }): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: '/v1/reservations/:id/payment/retry', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Gerar de novo a cobrança que não foi gerada (reserva ainda no prazo)',
      handler: async (context) => ({ data: await charges.retryCreation({ actor: actorOf(context), reservationId: context.params['id'] ?? '' }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/reservations/:id/payment', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Cobranças da reserva e status da geração da cobrança',
      handler: async (context) => ({ data: await charges.staffView({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }),
    }),
  ];
}

export function buildGuestReservationChargeRoutes(dependencies: {
  readonly charges: Pick<ReservationChargeService, 'guestView' | 'issueBoletoForGuest' | 'boletoPayerOf'>;
  readonly billingProfiles: Pick<GuestBillingProfileService, 'resolvePayer' | 'rememberAfterBoleto'>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
  readonly captcha?: CaptchaVerifier | undefined;
}): RouteDefinition[] {
  const { charges, guestOf, captcha, billingProfiles } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/payment', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Como pagar a minha reserva (Pix, cartão, boleto)',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await charges.guestView({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' }) };
      },
    }),
    // Who the boleto is for by default: a reservation in a company's name brings the CNPJ and address given in the order (the CNPJ comes masked).
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/payment/boleto-payer', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Quem paga o boleto por padrão (pessoa ou empresa da reserva)',
      handler: async (context) => {
        const principal = await guestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        const payer = await charges.boletoPayerOf({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' });
        return { data: payer.kind === 'person' ? payer : { ...payer, cnpjMasked: maskCnpj(payer.cnpj), cnpj: undefined } };
      },
    }),
    // The CPF and the address go to the provider; they are never logged or put in a job, and the account's own CPF is kept on its own and the address only when the guest asked (`saveProfile`).
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/:code/payment/boleto', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Gerar o boleto da minha reserva com o CPF e o endereço de quem paga', bodySchema: boletoSchema,
      handler: async (context) => {
        const principal = await guestOf(context);
        boletoLimiter.consume(`${context.ip}:${principal.guestId}`);
        // Same Turnstile as the booking form (off when the deploy has no keys): the boleto is a Stripe call with the payer's data.
        await captcha?.assertHuman({ token: context.body.captchaToken, ip: context.ip });
        const scope = { tenantId: principal.tenantId, guestAccountId: principal.guestId };
        const typedCpf = context.body.cpf?.replace(/\D/g, '');
        // A reservation in a company's name pays with the company's CNPJ and address from the order (what is typed wins); a personal one, with what the guest kept.
        const company = await charges.boletoPayerOf({ ...scope, code: context.params['code'] ?? '' });
        const saved = typedCpf !== undefined && context.body.address !== undefined ? {} : company.kind === 'company' ? { cpf: company.cnpj, ...(company.address === null ? {} : { address: company.address }) } : await billingProfiles.resolvePayer(scope);
        const cpf = typedCpf ?? saved.cpf;
        const address = context.body.address ?? saved.address;
        if (cpf === undefined || address === undefined) {
          throw new ValidationError(MISSING_PAYER_MESSAGE, [...(cpf === undefined ? [{ path: 'cpf', message: MISSING_PAYER_MESSAGE }] : []), ...(address === undefined ? [{ path: 'address', message: MISSING_PAYER_MESSAGE }] : [])]);
        }
        const payment = await charges.issueBoletoForGuest({ ...scope, code: context.params['code'] ?? '', cpf, address: { ...address, country: 'BR' } });
        if (company.kind === 'person') await billingProfiles.rememberAfterBoleto({ ...scope, cpf: typedCpf, address: context.body.address, keepAddress: context.body.saveProfile === true, ip: context.ip });
        return { data: payment };
      },
    }),
  ];
}
