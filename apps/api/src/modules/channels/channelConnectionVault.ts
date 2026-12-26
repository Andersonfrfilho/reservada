// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

import { CHANNEL_REFRESH_TOKEN_AAD_PREFIX, CHANNEL_WEBHOOK_SECRET_AAD_PREFIX } from './channelConnection.constant';

export type ChannelVaultField = 'refreshToken' | 'webhookSecret';
export type ChannelVaultOwner = { readonly tenantId: string; readonly connectionId: string };
export type ChannelConnectionVault = {
  readonly seal: (params: ChannelVaultOwner & { readonly secret: string; readonly field: ChannelVaultField }) => Promise<string>;
  readonly open: (params: ChannelVaultOwner & { readonly sealed: string; readonly field: ChannelVaultField }) => Promise<string>;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const AAD_PREFIX = { refreshToken: CHANNEL_REFRESH_TOKEN_AAD_PREFIX, webhookSecret: CHANNEL_WEBHOOK_SECRET_AAD_PREFIX } as const;

// The additional authenticated data ties each envelope to its company, property connection and field: a copy moved to another row fails to open.
// The connection that existed before several properties has the company id as its own id and was sealed with that id alone (migration 0080).
function authenticatedData({ tenantId, connectionId, field }: ChannelVaultOwner & { readonly field: ChannelVaultField }): Uint8Array<ArrayBuffer> {
  return encoder.encode(`${AAD_PREFIX[field]}${connectionId === tenantId ? tenantId : `${tenantId}:${connectionId}`}`);
}

export function createChannelConnectionVault(key: { readonly keyId: string; readonly keyBase64: string }): ChannelConnectionVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  return {
    async seal({ secret, ...owner }) {
      const envelope = await provider.encrypt({ plaintext: encoder.encode(secret), additionalAuthenticatedData: authenticatedData(owner) });
      return JSON.stringify(envelope);
    },
    async open({ sealed, ...owner }) {
      const plaintext = await provider.decrypt({ envelope: JSON.parse(sealed) as SecretEnvelopeV1, additionalAuthenticatedData: authenticatedData(owner) });
      return decoder.decode(plaintext);
    },
  };
}
