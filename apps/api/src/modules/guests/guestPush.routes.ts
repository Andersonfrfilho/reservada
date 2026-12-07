// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { readRequestLocale } from '@/shared/i18n/requestLocale';

import type { GuestPushService } from './guestPush.service';

const TAG = 'Área do hóspede';
const MAXIMUM_SUBSCRIPTION_LENGTH = 4000;
const deviceLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
// The browser's PushSubscription as JSON (endpoint and keys): the module's web push driver reads it.
const subscriptionSchema = z.object({ subscription: z.string().trim().min(10).max(MAXIMUM_SUBSCRIPTION_LENGTH).refine((text) => {
  try {
    const parsed = JSON.parse(text) as { endpoint?: unknown };
    return typeof parsed.endpoint === 'string' && parsed.endpoint.startsWith('https://');
  } catch {
    return false;
  }
}, 'Assinatura de aviso inválida') });

export function buildGuestPushRoutes(dependencies: {
  readonly guestPush: Pick<GuestPushService, 'register' | 'unregister' | 'isEnabled'>;
  readonly vapidPublicKey: string | undefined;
  readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
}): RouteDefinition[] {
  const { guestPush, guestOf } = dependencies;
  return [
    // Null when the deploy has no VAPID keys: the site then offers only the notices while the page is open.
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/push/vapid-public-key', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Chave pública dos avisos no celular e navegador (nula sem avisos)',
      handler: async () => ({ data: { key: guestPush.isEnabled ? dependencies.vapidPublicKey ?? null : null } }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/push-devices', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Ligar os avisos da minha reserva neste celular ou navegador', bodySchema: subscriptionSchema,
      handler: async (context) => {
        const principal = await guestOf(context);
        deviceLimiter.consume(`${context.ip}:${principal.guestId}`);
        const device = await guestPush.register({ tenantId: principal.tenantId, guestId: principal.guestId, subscription: context.body.subscription, locale: readRequestLocale(context.url) });
        return { status: 201, data: device };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/public/:slug/guests/me/push-devices/:deviceId', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Desligar os avisos neste celular ou navegador',
      handler: async (context) => {
        const principal = await guestOf(context);
        await guestPush.unregister({ tenantId: principal.tenantId, guestId: principal.guestId, deviceId: context.params['deviceId'] ?? '' });
        return { status: 204 };
      },
    }),
  ];
}
