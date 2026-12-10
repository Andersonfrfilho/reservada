// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StoredCharge } from '@adatechnology/payment-module';

import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import type { ExpectedPaymentState } from './paymentVerification.constant';

// What the provider's own account says about a notice: believed only when it agrees.
export type PaymentVerification = { readonly isConfirmed: true } | { readonly isConfirmed: false; readonly reason: string };

// The provider could not be asked (network, timeout, 5xx): the notice is left for a retry, never believed.
export class PaymentVerificationUnavailableError extends Error {
  constructor(summary: string) {
    super(`payment could not be verified at the provider: ${summary}`);
    this.name = 'PaymentVerificationUnavailableError';
  }
}

export type PaymentVerifier = {
  readonly verify: (charge: StoredCharge, options?: { readonly paymentId?: string | undefined; readonly expected?: ExpectedPaymentState }) => Promise<PaymentVerification>;
};

// Each charge is checked against the account of the provider that made it; a provider with no verifier (an old one) is never believed.
export function createProviderPaymentVerifier(verifiers: { readonly asaas?: PaymentVerifier | undefined; readonly stripe: PaymentVerifier }): PaymentVerifier {
  return {
    verify: async (charge, options) => {
      if (charge.provider === PAYMENT_PROVIDER.STRIPE) return verifiers.stripe.verify(charge, options);
      if (charge.provider === PAYMENT_PROVIDER.ASAAS && verifiers.asaas) return verifiers.asaas.verify(charge, options);
      return { isConfirmed: false, reason: `no verifier for provider ${charge.provider}` };
    },
  };
}
