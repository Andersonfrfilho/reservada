// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PAYMENT_ERROR_CODE, PaymentError } from '@adatechnology/payment-contracts';
import { PAYMENT_WEBHOOK_MAX_BYTES, type ChargeModule } from '@adatechnology/payment-module';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { PaymentWebhookTokenInvalidError, PaymentWebhookUnavailableError } from './paymentConnection.errors';
import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import type { PaymentConnectionService } from './paymentConnection.service';

const TAG = 'Pagamentos';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBHOOK_PATH_PREFIX = '/v1/webhooks/payments/asaas';
const RECEIVED_ANSWER = { received: true } as const;
const HTTP_PAYLOAD_TOO_LARGE = 413;
// A wrong token is a guess (or a stale configuration): a tight ceiling per address, like the WhatsApp signature check. Only a 401 spends it; the real client IP needs TRUSTED_PROXY_HEADER behind the proxy.
const wrongTokenLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });

export const buildPaymentWebhookUrl = (params: { readonly publicBaseUrl: string; readonly companyId: string }): string => `${params.publicBaseUrl.replace(/\/$/, '')}${WEBHOOK_PATH_PREFIX}/${params.companyId}`;

type Dependencies = {
  readonly charges: Pick<ChargeModule['useCases'], 'ingestWebhook'>;
  readonly paymentConnection: Pick<PaymentConnectionService, 'getSummary'>;
  // NFS-e notices come by the same address and token; once the module accepted the notice, the note is read again from the provider (the payload is never trusted).
  readonly onInvoiceNotice?: ((params: { readonly tenantId: string; readonly providerInvoiceId: string }) => Promise<void>) | undefined;
};

const INVOICE_EVENT_PREFIX = 'INVOICE_';

export function invoiceIdOfNotice(rawBody: string): string | undefined {
  try {
    const body = JSON.parse(rawBody) as { readonly event?: unknown; readonly invoice?: { readonly id?: unknown } };
    if (typeof body.event !== 'string' || !body.event.startsWith(INVOICE_EVENT_PREFIX)) return undefined;
    const id = body.invoice?.id;
    return typeof id === 'string' && /^inv_[A-Za-z0-9]{1,40}$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

// The company comes from the address (one per company, set in its own Asaas account) and the token is that company's: the payload never picks the company. A company without a stored token
// answers 404 exactly like an unknown one (fail-closed, nothing to tell apart). The charge module authenticates (constant-time over fixed-size digests), records the notice once per
// provider event id and enqueues it; the worker does the rest. This route only answers fast.
export function buildPaymentWebhookRoutes({ charges, paymentConnection, onInvoiceNotice }: Dependencies): RouteDefinition[] {
  return [
    defineRoute({
      method: 'POST', path: `${WEBHOOK_PATH_PREFIX}/:companyId`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aviso de pagamento do Asaas (token da empresa no cabeçalho asaas-access-token)',
      handler: async (context) => {
        const companyId = context.params['companyId'] ?? '';
        if (!UUID_PATTERN.test(companyId)) throw new NotFoundError('Rota');
        // An address that already spent its wrong guesses is refused before any lookup or work, whatever token it brings now.
        wrongTokenLimiter.check(context.ip);
        const connection = await paymentConnection.getSummary(companyId);
        if (!connection.isConfigured || !connection.hasWebhookToken) throw new NotFoundError('Rota');
        if (context.rawBody.length > PAYMENT_WEBHOOK_MAX_BYTES) return { status: HTTP_PAYLOAD_TOO_LARGE, data: null };
        try {
          const result = await charges.ingestWebhook({ tenantKey: companyId, provider: PAYMENT_PROVIDER.ASAAS, headers: Object.fromEntries(context.request.headers), rawBody: context.rawBody });
          const providerInvoiceId = invoiceIdOfNotice(context.rawBody);
          if (providerInvoiceId && onInvoiceNotice) await onInvoiceNotice({ tenantId: companyId, providerInvoiceId });
          return { data: { ...RECEIVED_ANSWER, duplicate: result.duplicate } };
        } catch (error) {
          throw translateIngestError({ error, ip: context.ip });
        }
      },
    }),
  ];
}

function translateIngestError(params: { readonly error: unknown; readonly ip: string }): unknown {
  const { error } = params;
  if (!(error instanceof PaymentError)) return error;
  if (error.code === PAYMENT_ERROR_CODE.WEBHOOK_UNAUTHORIZED) {
    wrongTokenLimiter.consume(params.ip);
    return new PaymentWebhookTokenInvalidError();
  }
  if (error.code === PAYMENT_ERROR_CODE.WEBHOOK_INVALID) return new ValidationError('Aviso inválido');
  if (error.code === PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE || error.code === PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN) return new PaymentWebhookUnavailableError();
  return error;
}
