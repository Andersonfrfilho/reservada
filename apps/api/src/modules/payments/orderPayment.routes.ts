// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';

import { ORDER_PAYMENT_METHODS, type OrderPaymentService } from './orderPayment.service';

const TAG = 'Pagamentos';
const readLimiter = createRateLimiter({ limit: 120, windowMs: 10 * 60_000 });
// Making a charge talks to the gateway: few per guest.
const chooseLimiter = createRateLimiter({ limit: 12, windowMs: 10 * 60_000 });

// The guest's own dish orders only (the order must hang from one of their reservations); anything else is a 404.
export function buildGuestOrderPaymentRoutes(dependencies: {
  readonly orderPayments: Pick<OrderPaymentService, 'guestView' | 'choose' | 'switchToOnSite'>;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
}): RouteDefinition[] {
  const { orderPayments, guestOf } = dependencies;
  const scopeOf = async (context: RequestContext<unknown, unknown>) => {
    const principal = await guestOf(context);
    return { tenantId: principal.tenantId, guestAccountId: principal.guestId, code: context.params['code'] ?? '', key: `${context.ip}:${principal.guestId}` };
  };
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/orders/:code/payment', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Como pagar o meu pedido de pratos (Pix ou cartão) e em que pé está',
      handler: async (context) => {
        const { key, ...scope } = await scopeOf(context);
        readLimiter.consume(key);
        return { data: await orderPayments.guestView(scope) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/orders/:code/payment', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar o pedido de pratos agora (cria a cobrança no Pix ou no cartão)',
      bodySchema: z.object({ method: z.enum(ORDER_PAYMENT_METHODS) }),
      handler: async (context) => {
        const { key, ...scope } = await scopeOf(context);
        chooseLimiter.consume(key);
        return { data: await orderPayments.choose({ ...scope, method: context.body.method }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/orders/:code/payment/on-site', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Voltar a pagar o pedido de pratos no restaurante (tira a cobrança em aberto)',
      handler: async (context) => {
        const { key, ...scope } = await scopeOf(context);
        chooseLimiter.consume(key);
        return { data: await orderPayments.switchToOnSite(scope) };
      },
    }),
  ];
}
