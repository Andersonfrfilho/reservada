// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { generateKeyPairSync } from 'node:crypto';

import forge from 'node-forge';

// Builds a throwaway A1-like .pfx in memory; no certificate is ever committed.
export function buildTestPfx(params: { readonly password: string; readonly commonName: string; readonly validDays: number; readonly startedDaysAgo?: number }): Uint8Array {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const forgePrivateKey = forge.pki.privateKeyFromPem(privateKey.export({ type: 'pkcs8', format: 'pem' }) as string);
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = forge.pki.publicKeyFromPem(publicKey.export({ type: 'spki', format: 'pem' }) as string);
  certificate.serialNumber = '01a2b3c4';
  const dayMilliseconds = 86_400_000;
  certificate.validity.notBefore = new Date(Date.now() - (params.startedDaysAgo ?? 1) * dayMilliseconds);
  certificate.validity.notAfter = new Date(Date.now() + params.validDays * dayMilliseconds);
  const attributes = [{ name: 'commonName', value: params.commonName }, { name: 'organizationName', value: 'Teste' }];
  certificate.setSubject(attributes);
  certificate.setIssuer([{ name: 'commonName', value: 'AC Teste' }]);
  certificate.sign(forgePrivateKey, forge.md.sha256.create());
  const container = forge.pkcs12.toPkcs12Asn1(forgePrivateKey, [certificate], params.password, { algorithm: '3des' });
  return new Uint8Array(Buffer.from(forge.asn1.toDer(container).getBytes(), 'binary'));
}

// 14 digits whose check digits pass (generated here, belongs to nobody).
export const FICTIONAL_CNPJ = '11222333000181';
