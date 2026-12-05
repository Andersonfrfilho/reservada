// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PAYMENT_ERROR_CODE, PaymentError } from '@adatechnology/payment-contracts';
import { PAYMENT_WEBHOOK_MAX_BYTES, type ChargeModule } from '@adatechnology/payment-module';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { PaymentWebhookTokenInvalidError, PaymentWebhookUnavailableError } from './paymentConnection.errors';
import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import type { StripeConnectionService } from './stripeConnection.service';

const TAG = 'Pagamentos';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBHOOK_PATH_PREFIX = '/v1/webhooks/payments/stripe';
const HTTP_PAYLOAD_TOO_LARGE = 413;
const wrongSignatureLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

export const buildStripeWebhookUrl = (params: { readonly publicBaseUrl: string; readonly companyId: string }): string => `${params.publicBaseUrl.replace(/\/$/, '')}${WEBHOOK_PATH_PREFIX}/${params.companyId}`;

type Dependencies = {
  readonly charges: Pick<ChargeModule['useCases'], 'ingestWebhook'>;
  readonly stripeConnection: Pick<StripeConnectionService, 'getSummary'>;
};

// The company comes from the address (one endpoint per company in its own Stripe account); the provider checks `Stripe-Signature` against that company's `whsec_` (constant time,
// 5-minute tolerance) and reads the PaymentIntent back from the API, so the payload never decides a status. A company without a stored secret answers 404 like an unknown one.
export function buildStripeWebhookRoutes({ charges, stripeConnection }: Dependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: `${WEBHOOK_PATH_PREFIX}/:companyId`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aviso de pagamento da Stripe (assinatura no cabeçalho Stripe-Signature)',
      handler: async (context) => {
        const companyId = context.params['companyId'] ?? '';
        if (!UUID_PATTERN.test(companyId)) throw new NotFoundError('Rota');
        wrongSignatureLimiter.check(context.ip);
        const connection = await stripeConnection.getSummary(companyId);
        if (!connection.isConfigured || !connection.hasWebhookSecret) throw new NotFoundError('Rota');
        if (context.rawBody.length > PAYMENT_WEBHOOK_MAX_BYTES) return { status: HTTP_PAYLOAD_TOO_LARGE, data: null };
        try {
          const result = await charges.ingestWebhook({ tenantKey: companyId, provider: PAYMENT_PROVIDER.STRIPE, headers: Object.fromEntries(context.request.headers), rawBody: context.rawBody });
          return { data: { received: true, duplicate: result.duplicate } };
        } catch (error) {
          if (!(error instanceof PaymentError)) throw error;
          if (error.code === PAYMENT_ERROR_CODE.WEBHOOK_UNAUTHORIZED) {
            wrongSignatureLimiter.consume(context.ip);
            throw new PaymentWebhookTokenInvalidError();
          }
          if (error.code === PAYMENT_ERROR_CODE.WEBHOOK_INVALID) throw new ValidationError('Aviso inválido');
          if (error.code === PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE || error.code === PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN) throw new PaymentWebhookUnavailableError();
          throw error;
        }
      },
    }),
  ];
}
