// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StoredCharge } from '@adatechnology/payment-module';

import type { PaymentVerification } from './asaasPaymentVerifier';
import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import type { ExpectedPaymentState } from './paymentVerification.constant';

export type PaymentVerifier = {
  readonly verify: (charge: StoredCharge, options?: { readonly paymentId?: string | undefined; readonly expected?: ExpectedPaymentState }) => Promise<PaymentVerification>;
};

// Each charge is checked against the account of the provider that made it; a provider with no verifier is never believed.
export function createProviderPaymentVerifier(verifiers: { readonly asaas: PaymentVerifier; readonly stripe: PaymentVerifier }): PaymentVerifier {
  return {
    verify: async (charge, options) => {
      if (charge.provider === PAYMENT_PROVIDER.STRIPE) return verifiers.stripe.verify(charge, options);
      if (charge.provider === PAYMENT_PROVIDER.ASAAS) return verifiers.asaas.verify(charge, options);
      return { isConfirmed: false, reason: `no verifier for provider ${charge.provider}` };
    },
  };
}
