// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL } from '@adatechnology/asaas-payment-provider';
import { charges, type StoredCharge } from '@adatechnology/payment-module';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';

import { ASAAS_CHARGEBACK_STATUSES, ASAAS_MONEY_STATUSES, ASAAS_PAID_STATUSES, ASAAS_REFUNDED_STATUSES, ASAAS_SETTLED_STATUSES, EXPECTED_PAYMENT_STATE, EXTERNAL_REFERENCE_SEPARATOR, HTTP_NOT_FOUND, type ExpectedPaymentState, PAYMENT_LINK_CHARGE_PREFIX, PAYMENT_LOOKUP_TIMEOUT_MS } from './paymentVerification.constant';
import { PaymentVerificationUnavailableError, type PaymentVerification } from './providerPaymentVerifier';
import type { PaymentConnectionService } from './paymentConnection.service';

const paymentSchema = z.object({
  id: z.string(),
  status: z.string().nullish(),
  value: z.number().nullish(),
  externalReference: z.string().nullish(),
  paymentLink: z.string().nullish(),
  deleted: z.boolean().nullish(),
  // Set when the payment is one installment of a card purchase: its own `value` is only that installment.
  installment: z.string().nullish(),
});
const installmentSchema = z.object({ value: z.number().nullish(), paymentValue: z.number().nullish(), installmentCount: z.number().nullish() });
type AsaasPayment = z.infer<typeof paymentSchema>;

const referenceOf = (externalReference: string): string => {
  const index = externalReference.lastIndexOf(EXTERNAL_REFERENCE_SEPARATOR);
  return index < 0 ? externalReference : externalReference.slice(0, index);
};

// The notice only says "paid"; the money is believed once the company's own Asaas account says so. Follow-up for the SDK: the provider should expose this read (`getPayment`) itself.
export class AsaasPaymentVerifier {
  constructor(private readonly dependencies: { readonly database: Database; readonly connection: Pick<PaymentConnectionService, 'loadProviderConfig'> }) {}

  // `paymentId`: the payment the notice names, read before the charge moves (a card link's payment is only stored on the charge after the move).
  // `expected`: what the notice claims about the money; the account must say the same (paid by default; `settled` when the notice says the money cleared).
  async verify(charge: StoredCharge, options: { readonly paymentId?: string | undefined; readonly expected?: ExpectedPaymentState } = {}): Promise<PaymentVerification> {
    const expected = options.expected ?? EXPECTED_PAYMENT_STATE.PAID;
    const paymentId = options.paymentId ?? await this.paymentIdOf(charge);
    if (!paymentId) return expected === EXPECTED_PAYMENT_STATE.FAILED ? { isConfirmed: true } : { isConfirmed: false, reason: 'no payment id on the charge' };
    const payment = await this.fetchPayment({ tenantKey: charge.tenantKey, paymentId });
    if (!payment) return expected === EXPECTED_PAYMENT_STATE.FAILED ? { isConfirmed: true } : { isConfirmed: false, reason: 'payment not found at the provider' };
    if (!this.isBoundToCharge({ payment, charge })) return { isConfirmed: false, reason: 'payment does not belong to this charge' };
    return this.judge({ payment, charge, expected, totalCents: await this.paidTotalCentsOf({ tenantKey: charge.tenantKey, payment }) });
  }

  private judge(params: { readonly payment: AsaasPayment; readonly charge: StoredCharge; readonly expected: ExpectedPaymentState; readonly totalCents: number | null }): PaymentVerification {
    const { payment, charge, expected, totalCents } = params;
    const status = payment.status ?? '';
    if (expected === EXPECTED_PAYMENT_STATE.FAILED) return payment.deleted || !ASAAS_MONEY_STATUSES.has(status) ? { isConfirmed: true } : { isConfirmed: false, reason: `provider status is ${status}` };
    const accepted = { [EXPECTED_PAYMENT_STATE.PAID]: ASAAS_PAID_STATUSES, [EXPECTED_PAYMENT_STATE.SETTLED]: ASAAS_SETTLED_STATUSES, [EXPECTED_PAYMENT_STATE.REFUNDED]: ASAAS_REFUNDED_STATUSES, [EXPECTED_PAYMENT_STATE.CHARGEBACK]: ASAAS_CHARGEBACK_STATUSES }[expected];
    if (!accepted.has(status)) return { isConfirmed: false, reason: `provider status is ${payment.status ?? 'unknown'}` };
    if (expected !== EXPECTED_PAYMENT_STATE.PAID && expected !== EXPECTED_PAYMENT_STATE.SETTLED) return { isConfirmed: true };
    if (totalCents === null || totalCents < charge.amountCents) return { isConfirmed: false, reason: 'provider value is below the charge' };
    return { isConfirmed: true };
  }

  // What the guest paid in all: the payment's value, or for one installment of a card purchase the whole purchase (read from the installment, never the notice).
  private async paidTotalCentsOf(params: { readonly tenantKey: string; readonly payment: AsaasPayment }): Promise<number | null> {
    const { payment } = params;
    const own = payment.value === null || payment.value === undefined ? null : Math.round(payment.value * 100);
    if (!payment.installment) return own;
    const config = await this.dependencies.connection.loadProviderConfig(params.tenantKey);
    if (!config) throw new PaymentVerificationUnavailableError('company has no Asaas connection');
    let response: Response;
    try {
      response = await (config.fetch ?? globalThis.fetch)(`${ASAAS_API_URL[config.environment]}/installments/${encodeURIComponent(payment.installment)}`, {
        method: 'GET', headers: { access_token: config.apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(PAYMENT_LOOKUP_TIMEOUT_MS),
      });
    } catch {
      throw new PaymentVerificationUnavailableError('network failure or timeout');
    }
    if (!response.ok) throw new PaymentVerificationUnavailableError(`provider answered ${response.status}`);
    const parsed = installmentSchema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new PaymentVerificationUnavailableError('unexpected answer');
    const wholeCents = Math.round((parsed.data.value ?? 0) * 100);
    const byPartsCents = Math.round((parsed.data.paymentValue ?? 0) * (parsed.data.installmentCount ?? 0) * 100);
    return Math.max(wholeCents, byPartsCents, own ?? 0) || null;
  }

  // The payment that paid (a card link is paid by a payment of its own, stored when the notice moved the charge); the charge's own id when it is already one.
  private async paymentIdOf(charge: StoredCharge): Promise<string | undefined> {
    const [row] = await this.dependencies.database.select({ providerPaymentId: charges.providerPaymentId }).from(charges).where(eq(charges.id, charge.id));
    if (row?.providerPaymentId) return row.providerPaymentId;
    return charge.providerChargeId && !charge.providerChargeId.startsWith(PAYMENT_LINK_CHARGE_PREFIX) ? charge.providerChargeId : undefined;
  }

  private isBoundToCharge(params: { readonly payment: AsaasPayment; readonly charge: StoredCharge }): boolean {
    const { payment, charge } = params;
    if (payment.externalReference) return referenceOf(payment.externalReference) === charge.reference;
    const linkId = charge.providerChargeId?.startsWith(PAYMENT_LINK_CHARGE_PREFIX) ? charge.providerChargeId.slice(PAYMENT_LINK_CHARGE_PREFIX.length) : undefined;
    return (linkId !== undefined && payment.paymentLink === linkId) || (charge.providerChargeId !== null && payment.id === charge.providerChargeId);
  }

  private async fetchPayment(params: { readonly tenantKey: string; readonly paymentId: string }): Promise<AsaasPayment | undefined> {
    const config = await this.dependencies.connection.loadProviderConfig(params.tenantKey);
    if (!config) throw new PaymentVerificationUnavailableError('company has no Asaas connection');
    let response: Response;
    try {
      response = await (config.fetch ?? globalThis.fetch)(`${ASAAS_API_URL[config.environment]}/payments/${encodeURIComponent(params.paymentId)}`, {
        method: 'GET', headers: { access_token: config.apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(PAYMENT_LOOKUP_TIMEOUT_MS),
      });
    } catch {
      throw new PaymentVerificationUnavailableError('network failure or timeout');
    }
    if (response.status === HTTP_NOT_FOUND) return undefined;
    if (!response.ok) throw new PaymentVerificationUnavailableError(`provider answered ${response.status}`);
    const parsed = paymentSchema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new PaymentVerificationUnavailableError('unexpected answer');
    return parsed.data;
  }
}
