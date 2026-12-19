// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

const AAD_PREFIX = 'guest-google-calendar-refresh-token:';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Scope = { readonly tenantId: string; readonly guestAccountId: string };
export type GuestGoogleVault = {
  readonly seal: (params: Scope & { readonly secret: string }) => Promise<string>;
  readonly open: (params: Scope & { readonly sealed: string }) => Promise<string>;
};

// The authenticated data ties the envelope to its company and guest account (and apart from the staff vault): a copy moved to another row fails to open.
export function createGuestGoogleVault(key: { readonly keyId: string; readonly keyBase64: string }): GuestGoogleVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  const aad = (scope: Scope): Uint8Array => encoder.encode(`${AAD_PREFIX}${scope.tenantId}:${scope.guestAccountId}`);
  return {
    async seal(params) {
      return JSON.stringify(await provider.encrypt({ plaintext: encoder.encode(params.secret), additionalAuthenticatedData: aad(params) }));
    },
    async open(params) {
      return decoder.decode(await provider.decrypt({ envelope: JSON.parse(params.sealed) as SecretEnvelopeV1, additionalAuthenticatedData: aad(params) }));
    },
  };
}
