// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { gunzipSync } from 'node:zlib';

import { describe, expect, test } from 'bun:test';

import { createNfseNacionalIssuer, nfseNacionalSendsReformFields, sanitizeIssuerMessage } from '@/modules/invoices/nfseNacionalIssuer.adapter';
import type { IssueInvoiceParams, IssuerCompany } from '@/modules/invoices/serviceInvoiceIssuer.port';

import { buildValidCpf } from './cpfFixture';
import { buildTestPfx, FICTIONAL_CNPJ } from './testCertificate';

const PASSWORD = 'senha-do-pfx-de-teste-1';
const company: IssuerCompany = { tenantId: 'tenant-1', environment: 'homologacao', taxId: FICTIONAL_CNPJ, municipalityIbgeCode: '9999999', simplesOption: '3', simplesRegime: '1', dpsSeries: '1' };
const params: IssueInvoiceParams = {
  company, dpsNumber: '1', taker: { document: buildValidCpf(3), name: 'Hóspede Fictício' },
  service: { nationalTaxCode: '090101', nbsCode: '105011900', description: 'Hospedagem', amountCents: 12_345, isIssRetained: false, reform: { operationIndicator: '999901', taxSituation: '999', taxClassification: '999902', finalConsumer: '1' } },
};
const pfx = buildTestPfx({ password: PASSWORD, commonName: `POUSADA EXEMPLO LTDA:${FICTIONAL_CNPJ}`, validDays: 100 });

describe('NFS-e Nacional issuer adapter (fake transport, no network)', () => {
  test('a network failure is ambiguous (never a rejection) and the certificate secrets do not leak into the outcome', async () => {
    let calls = 0;
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: PASSWORD }) as never },
      transport: async () => { calls += 1; throw new TypeError('socket hang up'); },
    });
    const outcome = await issuer.issue(params);
    expect(outcome.kind).toBe('ambiguous');
    expect(calls).toBe(1);
    expect(JSON.stringify(outcome)).not.toContain(PASSWORD);
    expect(JSON.stringify(outcome)).not.toContain(params.taker.document);
  });

  test('a company without a certificate is a rejection the team can read, and the transport is never called', async () => {
    let calls = 0;
    const issuer = createNfseNacionalIssuer({ certificates: { openForProvider: async () => undefined }, transport: async () => { calls += 1; throw new TypeError('never'); } });
    expect(await issuer.issue(params)).toMatchObject({ kind: 'rejected', code: 'NO_CERTIFICATE' });
    expect(calls).toBe(0);
  });

  test('messages from the Sistema Nacional lose e-mails and long digit sequences before being stored', () => {
    const clean = sanitizeIssuerMessage(`CPF ${buildValidCpf(3)} de fulano@example.invalid inválido`);
    expect(clean).not.toContain('example.invalid');
    expect(clean).not.toMatch(/\d{11}/u);
  });

  test('formatted CPF and CNPJ (numeric or alphanumeric) are taken out too', () => {
    const cpf = buildValidCpf(3);
    const formattedCpf = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
    const clean = sanitizeIssuerMessage(`Tomador ${formattedCpf} e prestador 11.222.333/0001-81 e 12.ABC.345/01DE-35 recusados`);
    expect(clean).not.toContain(formattedCpf);
    expect(clean).not.toContain('11.222.333/0001-81');
    expect(clean).not.toContain('12.ABC.345/01DE-35');
    expect(clean).toContain('recusados');
  });

  test('a certificate that does not open is a rejection with a clear reason, never ambiguous, and the transport is never called', async () => {
    let calls = 0;
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: 'senha-errada' }) as never },
      transport: async () => { calls += 1; throw new TypeError('never'); },
    });
    const outcome = await issuer.issue(params);
    expect(outcome).toMatchObject({ kind: 'rejected', code: 'CERTIFICATE_INVALID' });
    expect(outcome.kind === 'rejected' ? outcome.message : '').toContain('certificado');
    expect(calls).toBe(0);
  });

  test('a failure before anything is sent (building the DPS) is a rejection with a clear reason', async () => {
    let calls = 0;
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: PASSWORD }) as never },
      transport: async () => { calls += 1; throw new TypeError('never'); },
    });
    const outcome = await issuer.issue({ ...params, company: { ...company, municipalityIbgeCode: 'abc' } });
    expect(outcome.kind).toBe('rejected');
    expect(outcome.kind === 'rejected' ? outcome.message.length : 0).toBeGreaterThan(10);
    expect(calls).toBe(0);
  });

  test('a timeout after sending is ambiguous', async () => {
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: PASSWORD }) as never },
      transport: async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); },
    });
    expect((await issuer.issue(params)).kind).toBe('ambiguous');
  });

  // Fictional codes, only to see each one reach the XML; the real ones come from the company's accountant.
  test('the IBS/CBS codes of Empresa > Fiscal go into the DPS, never the SDK default operation (070101, cargo transport)', async () => {
    let sentXml = '';
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: PASSWORD }) as never },
      transport: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { dpsXmlGZipB64: string };
        sentXml = gunzipSync(Buffer.from(body.dpsXmlGZipB64, 'base64')).toString('utf8');
        throw new TypeError('stop after sending');
      },
    });
    await issuer.issue({ ...params, service: { ...params.service, reform: { operationIndicator: '999901', taxSituation: '999', taxClassification: '999902', finalConsumer: '1' } } });
    expect(sentXml).toContain('<cIndOp>999901</cIndOp>');
    expect(sentXml).toContain('<CST>999</CST>');
    expect(sentXml).toContain('<cClassTrib>999902</cClassTrib>');
    expect(sentXml).toContain('<indFinal>1</indFinal>');
    expect(sentXml).not.toContain('070101');
  });

  // Without the group (company that does not use the reform codes) and with a code missing: nothing of the old default ever reaches the DPS.
  test('reform: false sends the DPS without the IBS/CBS group; a missing code is refused by the SDK before sending', async () => {
    let sentXml = '';
    let calls = 0;
    const issuer = createNfseNacionalIssuer({
      certificates: { openForProvider: async () => ({ pfx, password: PASSWORD }) as never },
      transport: async (_url, init) => {
        calls += 1;
        sentXml = gunzipSync(Buffer.from((JSON.parse(String(init.body)) as { dpsXmlGZipB64: string }).dpsXmlGZipB64, 'base64')).toString('utf8');
        throw new TypeError('stop after sending');
      },
    });
    await issuer.issue({ ...params, service: { ...params.service, reform: false } });
    expect(calls).toBe(1);
    expect(sentXml).not.toContain('IBSCBS');
    expect(sentXml).not.toContain('cIndOp');
    const missing = await issuer.issue({ ...params, service: { ...params.service, reform: { operationIndicator: '999901', taxSituation: '999', taxClassification: '', finalConsumer: '1' } } });
    expect(missing).toMatchObject({ kind: 'rejected', code: 'FISCAL_VALIDATION_ERROR' });
    expect(calls).toBe(1);
  });

  test('which environments send the reform fields (IBS/CBS group) is the SDK decision', () => {
    expect(nfseNacionalSendsReformFields('homologacao')).toBe(true);
    expect(nfseNacionalSendsReformFields('producao')).toBe(false);
  });
});
