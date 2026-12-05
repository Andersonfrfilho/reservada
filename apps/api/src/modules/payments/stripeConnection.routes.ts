// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { SECRET_MAXIMUM_LENGTH, STRIPE_METHOD } from './paymentConnection.constant';
import type { StripeConnectionService, StripeConnectionSummary } from './stripeConnection.service';
import { buildStripeWebhookUrl } from './stripeWebhook.routes';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/stripe-connection';
const testLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

const secret = (message: string) => z.string().trim().min(1, message).max(SECRET_MAXIMUM_LENGTH);
const saveBodySchema = z.object({
  secretKey: secret('Informe a chave secreta da Stripe').optional(),
  publishableKey: secret('Informe a chave publicável da Stripe').optional(),
  webhookSecret: secret('Informe o segredo do webhook da Stripe').optional(),
  // Boleto stays with Asaas for now: Stripe's boleto needs the payer's full address, which the booking form does not ask.
  methods: z.array(z.enum([STRIPE_METHOD.CARD, STRIPE_METHOD.PIX])).min(1, 'Escolha ao menos uma forma de pagamento').max(2).optional(),
});

// Only the owner. No route returns the secret key or the webhook secret; the publishable key is public by design.
export function buildStripeConnectionRoutes({ stripeConnection, publicBaseUrl }: { readonly stripeConnection: StripeConnectionService; readonly publicBaseUrl: string }): RouteDefinition[] {
  const permission = PERMISSION.COMPANY_MANAGE;
  const withWebhookUrl = <TSummary extends StripeConnectionSummary>(summary: TSummary, companyId: string) => (summary.isConfigured ? { ...summary, webhookUrl: buildStripeWebhookUrl({ publicBaseUrl, companyId }) } : summary);
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conexão com a Stripe (nunca devolve a chave secreta nem o segredo do webhook)',
      handler: async (context) => { const { tenantId } = actorOf(context); return { data: withWebhookUrl(await stripeConnection.getSummary(tenantId), tenantId) }; },
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conectar ou atualizar a conta da Stripe (o que ficar de fora continua guardado)', bodySchema: saveBodySchema,
      handler: async (context) => { const actor = actorOf(context); return { data: withWebhookUrl(await stripeConnection.save({ ...actor, ...context.body }), actor.tenantId) }; },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/test`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Testar a chave guardada (leitura sem efeito na Stripe)',
      handler: async (context) => {
        const actor = actorOf(context);
        testLimiter.consume(actor.actorId);
        return { data: withWebhookUrl(await stripeConnection.testConnection(actor), actor.tenantId) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar a Stripe (apaga as chaves guardadas)',
      handler: async (context) => ({ data: await stripeConnection.remove(actorOf(context)) }),
    }),
  ];
}
