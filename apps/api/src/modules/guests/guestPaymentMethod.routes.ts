// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { PaymentMethodChangeService } from '@/modules/reservations/paymentMethodChange.service';
import { PAYMENT_METHODS } from '@/shared/booking/paymentTerms';

const TAG = 'Pagamentos';
const readLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const changeLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const bodySchema = z.object({ paymentMethod: z.enum(PAYMENT_METHODS) });

// Only the guest's own reservation (404 like a code that does not exist), while it still waits for payment and nothing was paid.
export function buildGuestPaymentMethodRoutes(dependencies: {
  readonly methodChange: PaymentMethodChangeService;
  readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
}): RouteDefinition[] {
  const { methodChange, activeGuestOf } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/payment/methods', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Outras formas de pagar a minha reserva ainda não paga',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        readLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await methodChange.optionsOf({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '' }) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/public/:slug/guests/me/reservations/:code/payment/method', auth: ROUTE_AUTH.PUBLIC, tag: TAG, bodySchema,
      summary: 'Trocar a forma de pagamento da minha reserva (só enquanto não houver pagamento)',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        changeLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await methodChange.change({ tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '', paymentMethod: context.body.paymentMethod, ip: context.ip }) };
      },
    }),
  ];
}
