// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SavedCardTokenCipher } from '@adatechnology/payment-module';
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

const AAD_PREFIX = 'saved-card:token:v1:';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

// The card token is sealed like the company's API key; the additional data ties it to the company and the person, so a copy moved to another row fails to open.
export function createSavedCardVault(key: { readonly keyId: string; readonly keyBase64: string }): SavedCardTokenCipher {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  const aad = (context: { readonly tenantKey: string; readonly ownerRef: string }) => encoder.encode(`${AAD_PREFIX}${context.tenantKey}:${context.ownerRef}`);
  return {
    async seal(plain, context) {
      return JSON.stringify(await provider.encrypt({ plaintext: encoder.encode(plain), additionalAuthenticatedData: aad(context) }));
    },
    async open(sealed, context) {
      return decoder.decode(await provider.decrypt({ envelope: JSON.parse(sealed) as SecretEnvelopeV1, additionalAuthenticatedData: aad(context) }));
    },
  };
}
