// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import type { PostalCodeFetch } from '@/modules/guests/postalCodeLookup.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const stubbedFetch: PostalCodeFetch = async (url) => {
  if (url.includes('/14403772/')) return json({ cep: '14403-772', logradouro: 'Rua Exemplo', bairro: 'Centro', localidade: 'Franca', uf: 'sp' });
  if (url.includes('/99999999/')) return json({ erro: true });
  return json({}, 503);
};

describe('postal code lookup', () => {
  let context: TestContext;
  beforeAll(async () => { context = await createTestContext({ postalCodeFetch: stubbedFetch }); }, HOOK_TIMEOUT_MILLISECONDS);
  afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

  test('fills the address, tells an unknown CEP apart from a lookup that is down, and refuses a malformed one', async () => {
    const found = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/postal-code/14403-772`, ip: 'cep-1' });
    expect(found.status).toBe(200);
    expect(dataOf(found.body)).toEqual({ status: 'found', street: 'Rua Exemplo', district: 'Centro', city: 'Franca', state: 'SP' });
    const missing = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/postal-code/99999999`, ip: 'cep-1' });
    expect(dataOf(missing.body)).toEqual({ status: 'not-found' });
    const down = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/postal-code/01001000`, ip: 'cep-1' });
    expect(dataOf(down.body)).toEqual({ status: 'unavailable' });
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/postal-code/123`, ip: 'cep-1' })).status).toBe(400);
  });
});
