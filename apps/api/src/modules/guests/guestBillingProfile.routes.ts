// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { billingAddressSchema } from '@/modules/payments/reservationCharge.routes';
import { ValidationError } from '@/shared/errors/AppError';
import { isValidCpf } from '@/shared/text/cpf';

import type { GuestBillingProfileService } from './guestBillingProfile.service';

const TAG = 'Público';
const PATH = '/v1/public/:slug/guests/me/billing-profile';
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });
const CONSENT_MESSAGE = 'Para guardar o CPF e o endereço, é preciso concordar';

const saveSchema = z.object({
  // The explicit consent to keep the data (LGPD, art. 7, I); without it nothing is saved.
  acceptsStorage: z.literal(true, { message: CONSENT_MESSAGE }),
  cpf: z.string().trim().max(20).refine(isValidCpf, 'Informe um CPF válido').optional(),
  address: billingAddressSchema.optional(),
});

type Dependencies = {
  readonly billingProfiles: GuestBillingProfileService;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<{ readonly tenantId: string; readonly guestId: string }>;
};

// "Endereço e CPF de cobrança" in Minha conta > Perfil. Only the signed-in guest reaches their own profile (the account comes from the session, never from the URL).
export function buildGuestBillingProfileRoutes({ billingProfiles, guestOf }: Dependencies): RouteDefinition[] {
  const scopeOf = async (context: RequestContext<unknown, unknown>) => {
    const principal = await guestOf(context);
    limiter.consume(`${context.ip}:${principal.guestId}`);
    return { tenantId: principal.tenantId, guestAccountId: principal.guestId };
  };
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'CPF (mascarado) e endereço de cobrança guardados na minha conta',
      handler: async (context) => ({ data: await billingProfiles.view(await scopeOf(context)) }),
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Guardar o CPF e o endereço de cobrança (com consentimento) para preencher o boleto',
      bodySchema: saveSchema,
      handler: async (context) => {
        if (context.body.cpf === undefined && context.body.address === undefined) throw new ValidationError('Informe o CPF ou o endereço');
        return { data: await billingProfiles.save({ ...(await scopeOf(context)), cpf: context.body.cpf?.replace(/\D/g, ''), address: context.body.address, ip: context.ip }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Apagar o CPF e o endereço de cobrança guardados',
      handler: async (context) => {
        await billingProfiles.remove({ ...(await scopeOf(context)), ip: context.ip });
        return { data: await billingProfiles.view(await scopeOf(context)) };
      },
    }),
  ];
}
