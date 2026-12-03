// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { SECRET_MAXIMUM_LENGTH, WEBHOOK_TOKEN_MINIMUM_LENGTH } from './paymentConnection.constant';
import type { PaymentConnectionService } from './paymentConnection.service';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/connection';
// The test calls the provider with the company's key: keep it from being used as a probe.
const testLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

const apiKeySchema = z.string().trim().min(1, 'Informe a chave de API do Asaas').max(SECRET_MAXIMUM_LENGTH);

const saveBodySchema = z.object({
  apiKey: apiKeySchema.optional(),
  webhookToken: z.string().trim().min(WEBHOOK_TOKEN_MINIMUM_LENGTH, `O token do webhook precisa ter ao menos ${WEBHOOK_TOKEN_MINIMUM_LENGTH} caracteres`).max(SECRET_MAXIMUM_LENGTH).optional(),
});

const testBodySchema = z.object({ apiKey: apiKeySchema.optional() });

// The owner connects the company's Asaas account; no route here ever returns the key or the token, only metadata.
export function buildPaymentConnectionRoutes({ paymentConnection }: { readonly paymentConnection: PaymentConnectionService }): RouteDefinition[] {
  const permission = PERMISSION.COMPANY_MANAGE;
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conexão com o Asaas (nunca devolve a chave nem o token)',
      handler: async (context) => ({ data: await paymentConnection.getSummary(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conectar ou atualizar a conta do Asaas (o que ficar de fora continua guardado)', bodySchema: saveBodySchema,
      handler: async (context) => ({ data: await paymentConnection.save({ ...actorOf(context), apiKey: context.body.apiKey, webhookToken: context.body.webhookToken }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/test`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Testar uma chave digitada (sem guardar) ou, sem corpo, a chave guardada (leitura sem efeito no Asaas)', bodySchema: testBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        testLimiter.consume(actor.actorId);
        return { data: await paymentConnection.testConnection({ ...actor, apiKey: context.body.apiKey }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar o Asaas (apaga a chave e o token guardados)',
      handler: async (context) => ({ data: await paymentConnection.remove(actorOf(context)) }),
    }),
  ];
}
