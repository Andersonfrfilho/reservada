// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import forge from 'node-forge';

import { CertificateInvalidError, CertificatePasswordInvalidError } from './company.errors';

export type ParsedCertificate = {
  readonly subjectName: string;
  readonly subjectTaxId: string | undefined;
  readonly issuerName: string;
  readonly serialNumber: string;
  readonly fingerprint: string;
  readonly validFrom: Date;
  readonly validTo: Date;
};

const { pkcs8ShroudedKeyBag: SHROUDED_KEY_BAG = '', keyBag: KEY_BAG = '', certBag: CERT_BAG = '' } = forge.pki.oids;
const PASSWORD_ERROR_PATTERN = /mac could not be verified|invalid password|pkcs#12 mac/i;
const TAX_ID_AFTER_COLON = /:(\d{14})\b/;
const ANY_TAX_ID = /\b(\d{14})\b/;

function parseContainer(params: { readonly bytes: Uint8Array; readonly password: string }): forge.pkcs12.Pkcs12Pfx {
  try {
    const der = forge.util.createBuffer(Buffer.from(params.bytes).toString('binary'));
    return forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), params.password);
  } catch (error) {
    if (error instanceof Error && PASSWORD_ERROR_PATTERN.test(error.message)) throw new CertificatePasswordInvalidError();
    throw new CertificateInvalidError();
  }
}

function collectBags(container: forge.pkcs12.Pkcs12Pfx, bagType: string): forge.pkcs12.Bag[] {
  return container.getBags({ bagType })[bagType] ?? [];
}

function publicKeyMatches(certificate: forge.pki.Certificate, privateKey: forge.pki.rsa.PrivateKey): boolean {
  const publicKey = certificate.publicKey as forge.pki.rsa.PublicKey;
  return publicKey.n?.toString(16) === privateKey.n.toString(16);
}

function describeName(attributes: forge.pki.CertificateField[]): string {
  return attributes.map((attribute) => `${attribute.shortName ?? attribute.name}=${String(attribute.value)}`).join(', ');
}

// ICP-Brasil e-CNPJ certificates carry "COMPANY NAME:14 digits" in the common name.
function readTaxId(certificate: forge.pki.Certificate): string | undefined {
  const commonName = String(certificate.subject.getField('CN')?.value ?? '');
  return TAX_ID_AFTER_COLON.exec(commonName)?.[1] ?? ANY_TAX_ID.exec(describeName(certificate.subject.attributes))?.[1];
}

// Opens the PKCS#12 with the password and returns the readable facts of the certificate that owns the private key; nothing secret leaves.
export function parseCertificate(params: { readonly bytes: Uint8Array; readonly password: string }): ParsedCertificate {
  const container = parseContainer(params);
  const privateKeys = [...collectBags(container, SHROUDED_KEY_BAG), ...collectBags(container, KEY_BAG)]
    .map((bag) => bag.key as forge.pki.rsa.PrivateKey | undefined).filter((key): key is forge.pki.rsa.PrivateKey => key !== undefined);
  const certificates = collectBags(container, CERT_BAG).map((bag) => bag.cert).filter((cert): cert is forge.pki.Certificate => cert !== undefined);
  const owner = certificates.find((certificate) => privateKeys.some((key) => publicKeyMatches(certificate, key)));
  if (!owner) throw new CertificateInvalidError();
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(owner)).getBytes();
  return {
    subjectName: String(owner.subject.getField('CN')?.value ?? describeName(owner.subject.attributes)).slice(0, 300),
    subjectTaxId: readTaxId(owner),
    issuerName: String(owner.issuer.getField('CN')?.value ?? describeName(owner.issuer.attributes)).slice(0, 300),
    serialNumber: owner.serialNumber.slice(0, 80),
    fingerprint: createHash('sha256').update(Buffer.from(der, 'binary')).digest('hex'),
    validFrom: owner.validity.notBefore,
    validTo: owner.validity.notAfter,
  };
}
