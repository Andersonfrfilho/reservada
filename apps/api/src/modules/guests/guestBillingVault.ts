// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

const AAD_PREFIX = 'guest-billing:v1:';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type GuestBillingField = 'cpf' | 'address';
export type GuestBillingVault = {
  readonly seal: (plain: string, scope: { readonly tenantId: string; readonly guestAccountId: string; readonly field: GuestBillingField }) => Promise<string>;
  readonly open: (sealed: string, scope: { readonly tenantId: string; readonly guestAccountId: string; readonly field: GuestBillingField }) => Promise<string>;
};

// The CPF and the address are sealed one by one; the additional data ties each to the company, the account and the field, so a copy moved to another row (or swapped between the two fields) fails to open.
export function createGuestBillingVault(key: { readonly keyId: string; readonly keyBase64: string }): GuestBillingVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  const aad = (scope: { readonly tenantId: string; readonly guestAccountId: string; readonly field: GuestBillingField }) =>
    encoder.encode(`${AAD_PREFIX}${scope.tenantId}:${scope.guestAccountId}:${scope.field}`);
  return {
    async seal(plain, scope) {
      return JSON.stringify(await provider.encrypt({ plaintext: encoder.encode(plain), additionalAuthenticatedData: aad(scope) }));
    },
    async open(sealed, scope) {
      return decoder.decode(await provider.decrypt({ envelope: JSON.parse(sealed) as SecretEnvelopeV1, additionalAuthenticatedData: aad(scope) }));
    },
  };
}
