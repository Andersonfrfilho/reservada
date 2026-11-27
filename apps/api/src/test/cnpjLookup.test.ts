// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { CnpjLookupService, type CnpjFetch } from '@/modules/reservations/cnpjLookup.service';

const CNPJ = '11222333000181';
const FICTIONAL_ANSWER = {
  razao_social: 'Empresa Exemplo Ltda', nome_fantasia: 'Exemplo Eventos', descricao_situacao_cadastral: 'ATIVA',
  cep: 12345678, logradouro: 'Rua das Flores', numero: '10', complemento: '', bairro: 'Centro', municipio: 'Cidade Exemplo', uf: 'sp',
};

function stubFetch(handler: (url: string, init: RequestInit | undefined) => Promise<Response>): { readonly fetchFunction: CnpjFetch; readonly calls: string[] } {
  const calls: string[] = [];
  const fetchFunction: CnpjFetch = (url, init) => {
    calls.push(url);
    return handler(url, init);
  };
  return { fetchFunction, calls };
}

describe('CnpjLookupService', () => {
  test('reads the company from BrasilAPI and caches it for 24 hours', async () => {
    let clock = 1_000;
    const { fetchFunction, calls } = stubFetch(async () => Response.json(FICTIONAL_ANSWER));
    const service = new CnpjLookupService({ fetchFunction, now: () => clock });
    const first = await service.lookup('11.222.333/0001-81');
    expect(first).toEqual({ status: 'found', company: {
      cnpj: CNPJ, legalName: 'Empresa Exemplo Ltda', tradeName: 'Exemplo Eventos', registrationStatus: 'ATIVA', isActive: true,
      address: { postalCode: '12345678', street: 'Rua das Flores', streetNumber: '10', complement: '', district: 'Centro', city: 'Cidade Exemplo', state: 'SP' },
    } });
    expect(calls).toEqual([`https://brasilapi.com.br/api/cnpj/v1/${CNPJ}`]);
    clock += 23 * 60 * 60 * 1000;
    await service.lookup(CNPJ);
    expect(calls).toHaveLength(1);
    clock += 2 * 60 * 60 * 1000;
    await service.lookup(CNPJ);
    expect(calls).toHaveLength(2);
  });

  test('an inactive registration comes back marked inactive; a missing trade name falls back to the legal name', async () => {
    const { fetchFunction } = stubFetch(async () => Response.json({ ...FICTIONAL_ANSWER, nome_fantasia: '', descricao_situacao_cadastral: 'BAIXADA' }));
    const result = await new CnpjLookupService({ fetchFunction }).lookup(CNPJ);
    expect(result).toMatchObject({ status: 'found', company: { isActive: false, registrationStatus: 'BAIXADA', tradeName: 'Empresa Exemplo Ltda' } });
  });

  test('timeout, network failure, unknown CNPJ and a malformed answer are all unavailable and never cached', async () => {
    const aborting = stubFetch(async (_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('timed out', 'TimeoutError')));
    }));
    const service = new CnpjLookupService({ fetchFunction: aborting.fetchFunction });
    const started = Date.now();
    expect(await service.lookup(CNPJ)).toEqual({ status: 'unavailable' });
    expect(Date.now() - started).toBeLessThan(6_000);
    expect(await new CnpjLookupService({ fetchFunction: stubFetch(async () => { throw new TypeError('fetch failed'); }).fetchFunction }).lookup(CNPJ)).toEqual({ status: 'unavailable' });
    expect(await new CnpjLookupService({ fetchFunction: stubFetch(async () => new Response('{}', { status: 404 })).fetchFunction }).lookup(CNPJ)).toEqual({ status: 'unavailable' });
    const malformed = stubFetch(async () => Response.json({ razao_social: 42 }));
    expect(await new CnpjLookupService({ fetchFunction: malformed.fetchFunction }).lookup(CNPJ)).toEqual({ status: 'unavailable' });
    await new CnpjLookupService({ fetchFunction: malformed.fetchFunction }).lookup(CNPJ);
    expect(malformed.calls).toHaveLength(2);
  });
});
