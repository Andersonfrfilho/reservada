// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

import { CHANNEL_REFRESH_TOKEN_AAD_PREFIX, CHANNEL_WEBHOOK_SECRET_AAD_PREFIX } from './channelConnection.constant';

export type ChannelVaultField = 'refreshToken' | 'webhookSecret';
export type ChannelConnectionVault = {
  readonly seal: (params: { readonly tenantId: string; readonly secret: string; readonly field: ChannelVaultField }) => Promise<string>;
  readonly open: (params: { readonly tenantId: string; readonly sealed: string; readonly field: ChannelVaultField }) => Promise<string>;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AAD_PREFIX = { refreshToken: CHANNEL_REFRESH_TOKEN_AAD_PREFIX, webhookSecret: CHANNEL_WEBHOOK_SECRET_AAD_PREFIX } as const;

// The additional authenticated data ties each envelope to its company and field: a copy moved to another row fails to open.
export function createChannelConnectionVault(key: { readonly keyId: string; readonly keyBase64: string }): ChannelConnectionVault {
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
