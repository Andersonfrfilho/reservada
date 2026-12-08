// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { SECRET_MAXIMUM_LENGTH, WEBHOOK_TOKEN_MINIMUM_LENGTH } from './paymentConnection.constant';
import type { PaymentConnectionService } from './paymentConnection.service';
import type { PaymentConnectionSummary } from './paymentConnection.types';
import { buildPaymentWebhookUrl } from './paymentWebhook.routes';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/connection';
// The test calls the provider with the company's key: keep it from being used as a probe.
const testLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
const tokenLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
const NO_STORE_HEADERS = { 'cache-control': 'no-store' } as const;

// Asaas keys start with a literal dollar sign (the sandbox ones with "$aact_hmlg_"); shells, spreadsheets and password managers often drop it on copy, so a key that only lacks it is repaired, never refused.
export function normalizeAsaasApiKey(raw: string): string {
  const key = raw.trim().replace(/^["']|["']$/g, '');
  return /^aact_(hmlg|prod)_/.test(key) ? '$' + key : key;
}

const apiKeySchema = z.string().trim().min(1, 'Informe a chave de API do Asaas').max(SECRET_MAXIMUM_LENGTH).transform(normalizeAsaasApiKey);

const saveBodySchema = z.object({
  apiKey: apiKeySchema.optional(),
  webhookToken: z.string().trim().min(WEBHOOK_TOKEN_MINIMUM_LENGTH, `O token do webhook precisa ter ao menos ${WEBHOOK_TOKEN_MINIMUM_LENGTH} caracteres`).max(SECRET_MAXIMUM_LENGTH).optional(),
});

const testBodySchema = z.object({ apiKey: apiKeySchema.optional() });

// The owner connects the company's Asaas account; no route here ever returns the key or the token, only metadata.
export function buildPaymentConnectionRoutes({ paymentConnection, publicBaseUrl }: { readonly paymentConnection: PaymentConnectionService; readonly publicBaseUrl: string }): RouteDefinition[] {
  const permission = PERMISSION.COMPANY_MANAGE;
  // The address the owner pastes in the Asaas account (Integrações → Webhooks): it carries the company, the token goes in the header Asaas sends.
  const withWebhookUrl = <TSummary extends PaymentConnectionSummary>(summary: TSummary, companyId: string): TSummary | (TSummary & { readonly webhookUrl: string }) => (summary.isConfigured ? { ...summary, webhookUrl: buildPaymentWebhookUrl({ publicBaseUrl, companyId }) } : summary);
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conexão com o Asaas (nunca devolve a chave nem o token)',
      handler: async (context) => { const { tenantId } = actorOf(context); return { data: withWebhookUrl(await paymentConnection.getSummary(tenantId), tenantId) }; },
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conectar ou atualizar a conta do Asaas (o que ficar de fora continua guardado)', bodySchema: saveBodySchema,
      handler: async (context) => { const actor = actorOf(context); return { data: withWebhookUrl(await paymentConnection.save({ ...actor, apiKey: context.body.apiKey, webhookToken: context.body.webhookToken }), actor.tenantId) }; },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/test`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Testar uma chave digitada (sem guardar) ou, sem corpo, a chave guardada (leitura sem efeito no Asaas)', bodySchema: testBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        testLimiter.consume(actor.actorId);
        return { data: withWebhookUrl(await paymentConnection.testConnection({ ...actor, apiKey: context.body.apiKey }), actor.tenantId) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/webhook-token`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Gerar um novo token do webhook (aparece só nesta resposta; substitui o anterior)',
      handler: async (context) => {
        const actor = actorOf(context);
        tokenLimiter.consume(actor.actorId);
        const webhookToken = await paymentConnection.generateWebhookToken(actor);
        const summary = withWebhookUrl(await paymentConnection.getSummary(actor.tenantId), actor.tenantId);
        return { response: Response.json({ data: { ...summary, webhookToken } }, { status: 201, headers: NO_STORE_HEADERS }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar o Asaas (apaga a chave e o token guardados)',
      handler: async (context) => ({ data: await paymentConnection.remove(actorOf(context)) }),
    }),
  ];
}
