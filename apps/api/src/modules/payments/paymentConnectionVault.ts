// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

import { PAYMENT_API_KEY_AAD_PREFIX, PAYMENT_WEBHOOK_TOKEN_AAD_PREFIX, STRIPE_SECRET_KEY_AAD_PREFIX, STRIPE_WEBHOOK_SECRET_AAD_PREFIX } from './paymentConnection.constant';

export type PaymentConnectionVaultKey = { readonly keyId: string; readonly keyBase64: string };

export type PaymentVaultField = 'apiKey' | 'webhookToken' | 'stripeSecretKey' | 'stripeWebhookSecret';
export type PaymentConnectionVault = {
  readonly seal: (params: { readonly tenantId: string; readonly secret: string; readonly field: PaymentVaultField }) => Promise<string>;
  readonly open: (params: { readonly tenantId: string; readonly sealed: string; readonly field: PaymentVaultField }) => Promise<string>;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AAD_PREFIX: Readonly<Record<PaymentVaultField, string>> = {
  apiKey: PAYMENT_API_KEY_AAD_PREFIX, webhookToken: PAYMENT_WEBHOOK_TOKEN_AAD_PREFIX, stripeSecretKey: STRIPE_SECRET_KEY_AAD_PREFIX, stripeWebhookSecret: STRIPE_WEBHOOK_SECRET_AAD_PREFIX,
};

// The additional authenticated data ties each envelope to its tenant and field: a copy moved to another row fails to open.
export function createPaymentConnectionVault(key: PaymentConnectionVaultKey): PaymentConnectionVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  return {
    async seal({ tenantId, secret, field }) {
      const envelope = await provider.encrypt({ plaintext: encoder.encode(secret), additionalAuthenticatedData: encoder.encode(`${AAD_PREFIX[field]}${tenantId}`) });
      return JSON.stringify(envelope);
    },
    async open({ tenantId, sealed, field }) {
      const plaintext = await provider.decrypt({ envelope: JSON.parse(sealed) as SecretEnvelopeV1, additionalAuthenticatedData: encoder.encode(`${AAD_PREFIX[field]}${tenantId}`) });
      return decoder.decode(plaintext);
    },
  };
}
