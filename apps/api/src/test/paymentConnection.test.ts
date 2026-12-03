// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, companyPaymentConnections } from '@/infra/database/schema';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { createPaymentConnectionVault } from '@/modules/payments/paymentConnectionVault';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SANDBOX_KEY = '$aact_hmlg_FAKE-sandbox-key-for-tests-0001';
const OTHER_SANDBOX_KEY = '$aact_hmlg_FAKE-another-sandbox-key-0002';
const PRODUCTION_KEY = '$aact_prod_FAKE-production-key-for-tests-0003';
const WEBHOOK_TOKEN = 'webhook-token-for-tests-0123456789abcdef';
const PATH = '/v1/payments/connection';

type Summary = { isConfigured: boolean; provider?: string; environment?: string; hasWebhookToken?: boolean; lastTestedAt?: string | null; lastTestStatus?: string | null };
type FakeAsaasRequest = { readonly method: string; readonly path: string; readonly accessToken: string | null };

const fakeAsaasRequests: FakeAsaasRequest[] = [];
// How the fake Asaas answers: by key, like the real account would (a refused key is a 401, an accepted one reaches the missing probe payment: 404).
let fakeAsaasMode: 'accepts' | 'refuses' | 'down' = 'accepts';
const fakeAsaas = Bun.serve({
  port: 0,
  fetch: (request) => {
    const url = new URL(request.url);
    fakeAsaasRequests.push({ method: request.method, path: url.pathname, accessToken: request.headers.get('access_token') });
    if (fakeAsaasMode === 'down') return Response.json({ errors: [{ code: 'unavailable', description: 'indisponivel' }] }, { status: 503 });
    if (fakeAsaasMode === 'refuses') return Response.json({ errors: [{ code: 'invalid_access_token', description: 'A chave de API informada não pertence a esta conta' }] }, { status: 401 });
    return Response.json({ errors: [{ code: 'invalid_object', description: 'Pagamento não encontrado' }] }, { status: 404 });
  },
});
// The provider has the Asaas host fixed per environment: the stub rewrites it to the local fake, nothing reaches the internet.
const paymentProviderFetch = (input: string, init?: RequestInit) => fetch(input.replace(/^https:\/\/[^/]+\/v3/, `http://localhost:${fakeAsaas.port}`), init);

let context: TestContext;
let ownerToken: string;
let tenantId: string;

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function save(body: Record<string, unknown>, token = ownerToken) {
  return context.request({ method: 'PUT', path: PATH, token, body });
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch });
  ownerToken = await context.loginAsOwner();
  const [row] = await database.execute<{ id: string }>(sql`SELECT id FROM tenants WHERE slug = ${environment.DEFAULT_TENANT_SLUG}`);
  tenantId = row?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop(true);
  await context.stop();
});

describe('payment connection (Asaas) per company', () => {
  test('is off by default: no connection, and the payment tables from the SDK are migrated', async () => {
    const read = await context.request({ method: 'GET', path: PATH, token: ownerToken });
    expect(read.status).toBe(200);
    expect(dataOf<Summary>(read.body)).toEqual({ isConfigured: false });
    const tables = await database.execute<{ name: string }>(sql`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'payment' AND table_name IN ('charges', 'charge_refunds')`);
    expect(tables.map((table) => table.name).sort()).toEqual(['charge_refunds', 'charges']);
  });

  test('saves sealed, derives the environment from the key and never returns, stores in clear or logs the secrets', async () => {
    const logLines: string[] = [];
    setLogSink((line) => logLines.push(line));
    const response = await save({ apiKey: SANDBOX_KEY, webhookToken: WEBHOOK_TOKEN });
    expect(response.status).toBe(200);
    expect(dataOf<Summary>(response.body)).toMatchObject({ isConfigured: true, provider: 'asaas', environment: 'sandbox', hasWebhookToken: true, lastTestedAt: null, lastTestStatus: null });
    const read = await context.request({ method: 'GET', path: PATH, token: ownerToken });
    for (const text of [JSON.stringify(response.body), JSON.stringify(read.body)]) {
      expect(text).not.toContain(SANDBOX_KEY);
      expect(text).not.toContain('FAKE-sandbox');
      expect(text).not.toContain(WEBHOOK_TOKEN);
      expect(text).not.toContain('sealed');
    }
    const [row] = await database.select().from(companyPaymentConnections);
    expect(row?.sealedApiKey).not.toContain(SANDBOX_KEY);
    expect(row?.sealedApiKey).not.toContain(Buffer.from(SANDBOX_KEY).toString('base64'));
    expect(row?.sealedWebhookToken).not.toContain(WEBHOOK_TOKEN);
    const vault = createPaymentConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    expect(await vault.open({ tenantId, sealed: row?.sealedApiKey ?? '', field: 'apiKey' })).toBe(SANDBOX_KEY);
    setLogSink(undefined);
    expect(logLines.join('\n')).not.toContain('FAKE-sandbox');
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'payment_connection.saved'));
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain('FAKE-sandbox');
    expect(JSON.stringify(events)).not.toContain(WEBHOOK_TOKEN);
    expect(events[0]?.metadata).toMatchObject({ environment: 'sandbox', isKeyChanged: true, isWebhookTokenChanged: true, isNew: true });
  });

  test('the envelope is bound to the company: a key copied to another tenant row does not open', async () => {
    const [row] = await database.select().from(companyPaymentConnections);
    const vault = createPaymentConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    await expect(vault.open({ tenantId: '00000000-0000-4000-8000-000000000000', sealed: row?.sealedApiKey ?? '', field: 'apiKey' })).rejects.toThrow();
    await expect(vault.open({ tenantId, sealed: row?.sealedApiKey ?? '', field: 'webhookToken' })).rejects.toThrow();
  });

  test('refuses a key that is not from Asaas, a missing first key and a short webhook token, without echoing the key', async () => {
    const wrong = await save({ apiKey: 'sk_live_not-an-asaas-key-123456' });
    expect(wrong.status).toBe(422);
    expect(wrong.body['error']).toMatchObject({ code: 'PAYMENT_CONNECTION_INVALID' });
    expect(JSON.stringify(wrong.body)).not.toContain('not-an-asaas-key');
    const short = await save({ webhookToken: 'curto' });
    expect(short.status).toBe(400);
    expect((await save({ apiKey: '' })).status).toBe(400);
    expect(dataOf<Summary>((await context.request({ method: 'GET', path: PATH, token: ownerToken })).body)).toMatchObject({ environment: 'sandbox' });
  });

  test('tests the key with a read that changes nothing and records the result', async () => {
    fakeAsaasRequests.length = 0;
    fakeAsaasMode = 'accepts';
    const response = await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken });
    expect(response.status).toBe(200);
    expect(dataOf<Summary>(response.body)).toMatchObject({ lastTestStatus: 'valid', lastTestedAt: expect.any(String) });
    expect(fakeAsaasRequests.length).toBeGreaterThan(0);
    expect(fakeAsaasRequests.every((request) => request.method === 'GET')).toBe(true);
    expect(fakeAsaasRequests.every((request) => request.accessToken === SANDBOX_KEY)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('FAKE-sandbox');
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'payment_connection.tested'));
    expect(events[0]?.metadata).toMatchObject({ status: 'valid' });
  });

  test('tells a refused key from an unreachable provider', async () => {
    fakeAsaasMode = 'refuses';
    expect(dataOf<Summary>((await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken })).body).lastTestStatus).toBe('rejected');
    fakeAsaasMode = 'down';
    expect(dataOf<Summary>((await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken })).body).lastTestStatus).toBe('unreachable');
    fakeAsaasMode = 'accepts';
  });

  test('changing only the webhook token keeps the key and the last test; a new key clears the test and may change the environment', async () => {
    await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken });
    const kept = await save({ webhookToken: `${WEBHOOK_TOKEN}-rotated` });
    expect(dataOf<Summary>(kept.body)).toMatchObject({ environment: 'sandbox', hasWebhookToken: true, lastTestStatus: 'valid' });
    fakeAsaasRequests.length = 0;
    await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken });
    expect(fakeAsaasRequests.every((request) => request.accessToken === SANDBOX_KEY)).toBe(true);

    const rotated = await save({ apiKey: OTHER_SANDBOX_KEY });
    expect(dataOf<Summary>(rotated.body)).toMatchObject({ environment: 'sandbox', lastTestedAt: null, lastTestStatus: null, hasWebhookToken: true });
    const production = await save({ apiKey: PRODUCTION_KEY });
    expect(dataOf<Summary>(production.body)).toMatchObject({ environment: 'production' });
    const config = await context.application.services.paymentConnection.loadProviderConfig(tenantId);
    expect(config).toMatchObject({ apiKey: PRODUCTION_KEY, environment: 'production', webhookToken: `${WEBHOOK_TOKEN}-rotated` });
  });

  test('only the owner manages it', async () => {
    const managerToken = await loginAs({ name: 'Gerente', email: 'gerente-pagamento@teste.local', role: 'manager' });
    const frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-pagamento@teste.local', role: 'front_desk' });
    for (const token of [managerToken, frontDeskToken]) {
      expect((await context.request({ method: 'GET', path: PATH, token })).status).toBe(403);
      expect((await save({ apiKey: SANDBOX_KEY }, token)).status).toBe(403);
      expect((await context.request({ method: 'POST', path: `${PATH}/test`, token })).status).toBe(403);
      expect((await context.request({ method: 'DELETE', path: PATH, token })).status).toBe(403);
    }
    expect((await context.request({ method: 'GET', path: PATH })).status).toBe(401);
  });

  test('another company never reads, tests, updates or removes this connection (BOLA)', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outro-pagamentos'));
    await context.application.services.staffUsersService.createInitialOwner({ tenantId: other.id, name: 'Dono de outra empresa', email: 'dono-outra@teste.local', password: 'senha-forte-123', ip: '127.0.0.1' });
    // The panel login only knows the default company: the other owner signs in through the user module, with the same token signer.
    const userModule = await createStaffUserModule({ database, environment });
    const otherToken = (await userModule.useCases.authenticateLocal.execute({ email: 'dono-outra@teste.local', password: 'senha-forte-123', companyId: other.id, ipAddress: '127.0.0.1' })).accessToken;

    expect(dataOf<Summary>((await context.request({ method: 'GET', path: PATH, token: otherToken })).body)).toEqual({ isConfigured: false });
    fakeAsaasRequests.length = 0;
    expect((await context.request({ method: 'POST', path: `${PATH}/test`, token: otherToken })).status).toBe(409);
    expect((await context.request({ method: 'DELETE', path: PATH, token: otherToken })).status).toBe(409);
    expect(fakeAsaasRequests).toHaveLength(0);
    expect((await save({ webhookToken: `${WEBHOOK_TOKEN}-intruder` }, otherToken)).status).toBe(422);

    const created = await save({ apiKey: OTHER_SANDBOX_KEY }, otherToken);
    expect(dataOf<Summary>(created.body)).toMatchObject({ environment: 'sandbox' });
    const mine = await context.application.services.paymentConnection.loadProviderConfig(tenantId);
    expect(mine).toMatchObject({ apiKey: PRODUCTION_KEY, environment: 'production' });
    const theirs = await context.application.services.paymentConnection.loadProviderConfig(other.id);
    expect(theirs).toMatchObject({ apiKey: OTHER_SANDBOX_KEY, webhookToken: '' });
    expect((await context.request({ method: 'DELETE', path: PATH, token: otherToken })).status).toBe(200);
    expect(dataOf<Summary>((await context.request({ method: 'GET', path: PATH, token: ownerToken })).body)).toMatchObject({ isConfigured: true, environment: 'production' });
  });

  test('disconnecting deletes the sealed secrets and turns the company back to off', async () => {
    const removed = await context.request({ method: 'DELETE', path: PATH, token: ownerToken });
    expect(removed.status).toBe(200);
    expect(dataOf<Summary>(removed.body)).toEqual({ isConfigured: false });
    expect(await database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId))).toHaveLength(0);
    expect(await context.application.services.paymentConnection.loadProviderConfig(tenantId)).toBeUndefined();
    expect((await context.request({ method: 'DELETE', path: PATH, token: ownerToken })).status).toBe(409);
    expect((await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken })).status).toBe(409);
  });
});
