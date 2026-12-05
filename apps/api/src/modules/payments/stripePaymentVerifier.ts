// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS, PaymentProviderUnavailableError } from '@adatechnology/payment-contracts';
import type { StoredCharge } from '@adatechnology/payment-module';
import { createStripePaymentProvider, StripeApiError, type StripePaymentDetails } from '@adatechnology/stripe-payment-provider';

import { PaymentVerificationUnavailableError, type PaymentVerification } from './asaasPaymentVerifier';
import { EXPECTED_PAYMENT_STATE, type ExpectedPaymentState } from './paymentVerification.constant';
import type { StripeConnectionService } from './stripeConnection.service';

const MONEY_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.APPROVED, CHARGE_STATUS.REFUNDED, CHARGE_STATUS.CHARGEBACK]);

// The Stripe twin of the Asaas check: the notice is believed only once the company's own Stripe account, read through the API, says the same about the PaymentIntent.
// The provider already re-reads the intent while parsing the notice; this second read happens in the worker, right before the module moves the charge.
export class StripePaymentVerifier {
  constructor(private readonly dependencies: { readonly connection: Pick<StripeConnectionService, 'loadProviderConfig'> }) {}

  async verify(charge: StoredCharge, options: { readonly paymentId?: string | undefined; readonly expected?: ExpectedPaymentState } = {}): Promise<PaymentVerification> {
    const expected = options.expected ?? EXPECTED_PAYMENT_STATE.PAID;
    const intentId = charge.providerChargeId ?? options.paymentId;
    if (!intentId) return expected === EXPECTED_PAYMENT_STATE.FAILED ? { isConfirmed: true } : { isConfirmed: false, reason: 'no payment intent on the charge' };
    const details = await this.read({ tenantKey: charge.tenantKey, intentId });
    if (!details) return expected === EXPECTED_PAYMENT_STATE.FAILED ? { isConfirmed: true } : { isConfirmed: false, reason: 'payment intent not found at the provider' };
    if (details.reference !== charge.reference) return { isConfirmed: false, reason: 'payment intent does not belong to this charge' };
    return judgeStripe({ details, charge, expected });
  }

  private async read(params: { readonly tenantKey: string; readonly intentId: string }): Promise<StripePaymentDetails | undefined> {
    const config = await this.dependencies.connection.loadProviderConfig(params.tenantKey);
    if (!config) throw new PaymentVerificationUnavailableError('company has no Stripe connection');
    try {
      return await createStripePaymentProvider(config).getPaymentDetails({ id: params.intentId });
    } catch (error) {
      if (error instanceof PaymentProviderUnavailableError) throw new PaymentVerificationUnavailableError('network failure, timeout or 5xx');
      if (error instanceof StripeApiError) throw new PaymentVerificationUnavailableError(`provider answered ${error.httpStatus}`);
      throw error;
    }
  }
}

export function judgeStripe(params: { readonly details: StripePaymentDetails; readonly charge: StoredCharge; readonly expected: ExpectedPaymentState }): PaymentVerification {
  const { details, charge, expected } = params;
  const status = details.chargeStatus;
  switch (expected) {
    case EXPECTED_PAYMENT_STATE.FAILED:
      return MONEY_STATUSES.has(status) ? { isConfirmed: false, reason: `provider status is ${details.status}` } : { isConfirmed: true };
    case EXPECTED_PAYMENT_STATE.REFUNDED:
      return details.refundedCents > 0 ? { isConfirmed: true } : { isConfirmed: false, reason: 'nothing refunded at the provider' };
    case EXPECTED_PAYMENT_STATE.CHARGEBACK:
      return details.isDisputed ? { isConfirmed: true } : { isConfirmed: false, reason: 'no dispute at the provider' };
    default:
      if (details.status !== 'succeeded') return { isConfirmed: false, reason: `provider status is ${details.status}` };
      return details.receivedCents >= charge.amountCents ? { isConfirmed: true } : { isConfirmed: false, reason: 'provider value is below the charge' };
  }
}
