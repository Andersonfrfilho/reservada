// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { checkIssuedInvoice } from '@/modules/invoices/invoiceXmlCheck';

import { buildValidCpf } from './cpfFixture';
import { FICTIONAL_CNPJ } from './testCertificate';

const CPF = buildValidCpf(42);
const noteXml = (params: { readonly value: string; readonly taker: string }): string =>
  `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe><nNFSe>7</nNFSe><DPS><infDPS><toma>${params.taker}<xNome>Fulano</xNome></toma><valores><vServPrest><vServ>${params.value}</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`;

describe('a note found by its DPS number is only adopted when it is ours', () => {
  test('same value and same taker CPF: match', () => {
    expect(checkIssuedInvoice({ xml: noteXml({ value: '123.45', taker: `<CPF>${CPF}</CPF>` }), amountCents: 12_345, takerDocument: CPF })).toBe('match');
  });

  test('value written with one decimal or none still compares in cents', () => {
    expect(checkIssuedInvoice({ xml: noteXml({ value: '100.5', taker: `<CPF>${CPF}</CPF>` }), amountCents: 10_050, takerDocument: CPF })).toBe('match');
    expect(checkIssuedInvoice({ xml: noteXml({ value: '100', taker: `<CPF>${CPF}</CPF>` }), amountCents: 10_000, takerDocument: CPF })).toBe('match');
  });

  test('another value or another taker: mismatch', () => {
    expect(checkIssuedInvoice({ xml: noteXml({ value: '99.00', taker: `<CPF>${CPF}</CPF>` }), amountCents: 12_345, takerDocument: CPF })).toBe('mismatch');
    expect(checkIssuedInvoice({ xml: noteXml({ value: '123.45', taker: `<CNPJ>${FICTIONAL_CNPJ}</CNPJ>` }), amountCents: 12_345, takerDocument: CPF })).toBe('mismatch');
  });

  test('a CNPJ taker matches its own CNPJ', () => {
    expect(checkIssuedInvoice({ xml: noteXml({ value: '1.00', taker: `<CNPJ>${FICTIONAL_CNPJ}</CNPJ>` }), amountCents: 100, takerDocument: FICTIONAL_CNPJ })).toBe('match');
  });

  test('an XML without the value or the taker cannot be checked: unreadable', () => {
    expect(checkIssuedInvoice({ xml: '<NFSe><infNFSe><nNFSe>42</nNFSe></infNFSe></NFSe>', amountCents: 100, takerDocument: CPF })).toBe('unreadable');
    expect(checkIssuedInvoice({ xml: noteXml({ value: '1.00', taker: '' }), amountCents: 100, takerDocument: CPF })).toBe('unreadable');
  });
});
