// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL, type AsaasProviderConfig, type createAsaasPaymentProvider } from '@adatechnology/asaas-payment-provider';
import { PaymentConfigInvalidError, PaymentOutcomeUnknownError, PaymentProviderUnavailableError, REFUND_STATUS, type ChargeRefund, type RefundChargeParams } from '@adatechnology/payment-contracts';
import { z } from 'zod';

const PROVIDER = 'asaas';
const TIMEOUT_MS = 20_000;
const paymentSchema = z.object({ id: z.string().nullish(), installment: z.string().nullish() });
const refundListSchema = z.object({ data: z.array(z.object({ id: z.string().nullish(), value: z.number().nullish(), description: z.string().nullish(), status: z.string().nullish() })) });

type AsaasProvider = ReturnType<typeof createAsaasPaymentProvider>;

// The SDK's refund walks `/payments/:id/refund` and compares with the value of ONE payment: for a card purchase split in installments that is a single installment, so it
// would refuse (or refund only a part of) the purchase. Asaas refunds an installment purchase as a whole at `/installments/:id/refund` (the card is cancelled by the amount;
// only credit-card installments received or confirmed can be refunded). This wrapper takes that path when the payment belongs to an installment purchase and leaves every other
// refund to the SDK. General improvement to carry to the `asaas-payment-provider` SDK. The refund key travels in `description`, like the SDK does, so a repeat is found first.
export function withInstallmentRefunds(provider: AsaasProvider, config: AsaasProviderConfig): AsaasProvider {
  const base = ASAAS_API_URL[config.environment];
  const doFetch = config.fetch ?? globalThis.fetch;

  async function call(params: { readonly method: 'GET' | 'POST'; readonly path: string; readonly body?: unknown }): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(`${base}${params.path}`, {
        method: params.method, headers: { access_token: config.apiKey, accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'reservada-payments/1.0' },
        ...(params.body === undefined ? {} : { body: JSON.stringify(params.body) }), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // A write that did not answer may have gone through: never "retry as new" without looking first (the caller's idempotency lookup does).
      throw params.method === 'POST' ? new PaymentOutcomeUnknownError(PROVIDER, 'installment refund did not answer') : new PaymentProviderUnavailableError(PROVIDER, 'network failure or timeout');
    }
    if (response.status >= 500) throw params.method === 'POST' ? new PaymentOutcomeUnknownError(PROVIDER, `provider answered ${response.status}`) : new PaymentProviderUnavailableError(PROVIDER, `provider answered ${response.status}`);
    if (!response.ok) throw new PaymentConfigInvalidError(`provider refused the installment refund (${response.status})`);
    return response.json().catch(() => ({}));
  }

  async function refundsOf(paymentId: string): Promise<z.infer<typeof refundListSchema>['data']> {
    const parsed = refundListSchema.safeParse(await call({ method: 'GET', path: `/payments/${encodeURIComponent(paymentId)}/refunds` }).catch(() => ({ data: [] })));
    return parsed.success ? parsed.data.data : [];
  }

  const toRefund = (params: { readonly paymentId: string; readonly cents: number; readonly found?: { readonly id?: string | null | undefined; readonly status?: string | null | undefined } | undefined; readonly now: Date }): ChargeRefund => ({
    provider: PROVIDER, id: params.found?.id ?? `${params.paymentId}:refund:${params.cents}`, paymentId: params.paymentId, amount: { cents: params.cents, currency: 'BRL' },
    status: params.found?.status === 'DONE' ? REFUND_STATUS.APPROVED : params.found?.status === 'CANCELLED' ? REFUND_STATUS.FAILED : REFUND_STATUS.PENDING, createdAt: params.now,
  });

  return {
    ...provider,
    async refundCharge(params: RefundChargeParams): Promise<ChargeRefund> {
      const payment = paymentSchema.safeParse(await call({ method: 'GET', path: `/payments/${encodeURIComponent(params.paymentId)}` }).catch(() => undefined));
      const installmentId = payment.success ? payment.data.installment : undefined;
      if (!installmentId) return provider.refundCharge!(params);
      const repeated = (await refundsOf(params.paymentId)).find((refund) => refund.description === params.idempotencyKey);
      if (repeated) return toRefund({ paymentId: params.paymentId, cents: Math.round((repeated.value ?? 0) * 100), found: repeated, now: (config.clock?.now() ?? new Date()) });
      await call({ method: 'POST', path: `/installments/${encodeURIComponent(installmentId)}/refund`, body: { ...(params.amount ? { value: params.amount.cents / 100 } : {}), description: params.idempotencyKey } });
      const created = (await refundsOf(params.paymentId)).find((refund) => refund.description === params.idempotencyKey);
      return toRefund({ paymentId: params.paymentId, cents: params.amount?.cents ?? Math.round((created?.value ?? 0) * 100), found: created, now: (config.clock?.now() ?? new Date()) });
    },
  };
}
