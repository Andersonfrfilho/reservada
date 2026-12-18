// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

import { GOOGLE_VAULT_AAD_PREFIX } from './googleCalendar.constant';

export type GoogleCalendarVault = {
  readonly seal: (params: { readonly tenantId: string; readonly userId: string; readonly secret: string }) => Promise<string>;
  readonly open: (params: { readonly tenantId: string; readonly userId: string; readonly sealed: string }) => Promise<string>;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// The authenticated data ties the envelope to its company and person: a copy moved to another row fails to open.
export function createGoogleCalendarVault(key: { readonly keyId: string; readonly keyBase64: string }): GoogleCalendarVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  const aad = (params: { readonly tenantId: string; readonly userId: string }): Uint8Array => encoder.encode(`${GOOGLE_VAULT_AAD_PREFIX}${params.tenantId}:${params.userId}`);
  return {
    async seal(params) {
      return JSON.stringify(await provider.encrypt({ plaintext: encoder.encode(params.secret), additionalAuthenticatedData: aad(params) }));
    },
    async open(params) {
      return decoder.decode(await provider.decrypt({ envelope: JSON.parse(params.sealed) as SecretEnvelopeV1, additionalAuthenticatedData: aad(params) }));
    },
  };
}
