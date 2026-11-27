// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('company review link', () => {
  const put = (reviewUrl: string) => context.request({ method: 'PUT', path: '/v1/company/review-link', token: ownerToken, body: { reviewUrl } });

  test('saves an https address, lists it with the company, keeps it through a site-settings save, and clears it when empty', async () => {
    expect((await put('http://avaliacoes.exemplo.test/casa')).status).toBe(400);
    expect((await put('javascript:alert(1)')).status).toBe(400);
    expect((await put('https://avaliacoes.exemplo.test/casa')).status).toBe(200);
    expect(dataOf<{ reviewUrl: string }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body).reviewUrl).toBe('https://avaliacoes.exemplo.test/casa');
    const [tenantRow] = await database.query.tenants.findMany({ limit: 1 });
    expect(tenantRow?.siteSettings.reviewUrl).toBe('https://avaliacoes.exemplo.test/casa');
    expect((await put('')).status).toBe(200);
    expect(dataOf<{ reviewUrl: string }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body).reviewUrl).toBe('');
  });
});
