// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL, type AsaasProviderConfig } from '@adatechnology/asaas-payment-provider';

const TIMEOUT_MS = 15_000;

// The card link a charge was born with: once the card is paid on the site, nobody should pay it again through the link. Best effort.
// The SDK's provider has no "delete a payment link" (its `cancelCharge` cancels payments), so this one call stays here.
export type PaymentLinkRemover = { removeLink(linkId: string): Promise<void> };

export function createAsaasPaymentLinkRemover(config: AsaasProviderConfig): PaymentLinkRemover {
  const doFetch = config.fetch ?? globalThis.fetch;
  return {
    async removeLink(linkId) {
      await doFetch(`${ASAAS_API_URL[config.environment]}/paymentLinks/${encodeURIComponent(linkId)}`, {
        method: 'DELETE', headers: { access_token: config.apiKey, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => undefined);
    },
  };
}
