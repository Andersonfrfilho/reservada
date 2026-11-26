// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createSecretEnvelopeProvider, type SecretEnvelopeV1 } from '@adatechnology/secret-envelope';

import { CERTIFICATE_PASSWORD_AAD_PREFIX, CERTIFICATE_PFX_AAD_PREFIX } from './company.constant';

export type CertificateVaultKey = { readonly keyId: string; readonly keyBase64: string };

export type SealedCertificate = { readonly sealedPfx: string; readonly sealedPassword: string };

export type CertificateVault = {
  readonly seal: (params: { readonly tenantId: string; readonly pfx: Uint8Array; readonly password: string }) => Promise<SealedCertificate>;
  readonly open: (params: { readonly tenantId: string } & SealedCertificate) => Promise<{ readonly pfx: Uint8Array; readonly password: string }>;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// The additional authenticated data ties each envelope to its tenant and field: a copy moved to another row fails to open.
export function createCertificateVault(key: CertificateVaultKey): CertificateVault {
  const provider = createSecretEnvelopeProvider({ activeKeyId: key.keyId, keys: { [key.keyId]: new Uint8Array(Buffer.from(key.keyBase64, 'base64')) } });
  const aadOf = (prefix: string, tenantId: string): Uint8Array => encoder.encode(`${prefix}${tenantId}`);
  return {
    async seal({ tenantId, pfx, password }) {
      const [sealedPfx, sealedPassword] = await Promise.all([
        provider.encrypt({ plaintext: pfx, additionalAuthenticatedData: aadOf(CERTIFICATE_PFX_AAD_PREFIX, tenantId) }),
        provider.encrypt({ plaintext: encoder.encode(password), additionalAuthenticatedData: aadOf(CERTIFICATE_PASSWORD_AAD_PREFIX, tenantId) }),
      ]);
      return { sealedPfx: JSON.stringify(sealedPfx), sealedPassword: JSON.stringify(sealedPassword) };
    },
    async open({ tenantId, sealedPfx, sealedPassword }) {
      const [pfx, password] = await Promise.all([
        provider.decrypt({ envelope: JSON.parse(sealedPfx) as SecretEnvelopeV1, additionalAuthenticatedData: aadOf(CERTIFICATE_PFX_AAD_PREFIX, tenantId) }),
        provider.decrypt({ envelope: JSON.parse(sealedPassword) as SecretEnvelopeV1, additionalAuthenticatedData: aadOf(CERTIFICATE_PASSWORD_AAD_PREFIX, tenantId) }),
      ]);
      return { pfx, password: decoder.decode(password) };
    },
  };
}
