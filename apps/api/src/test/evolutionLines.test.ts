// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { evolutionLines } from '@/infra/database/schema';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const GLOBAL_KEY = 'global-key-for-tests-0001';
const INSTANCE_TOKEN = 'instance-token-for-tests';
const server = { state: 'close' as 'close' | 'open', calls: [] as { readonly path: string; readonly apiKey: string }[], profile: [] as Record<string, unknown>[] };
let context: TestContext;
let ownerToken = '';

// The Evolution server, answered in memory: create (global key), connection state, QR, owner and logout (instance token).
const evolutionFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const apiKey = new Headers(init?.headers).get('apikey') ?? '';
  server.calls.push({ path: url.pathname, apiKey });
  if (url.pathname === '/instance/create') return Response.json({ instance: { instanceName: 'x' }, hash: INSTANCE_TOKEN }, { status: 201 });
  if (url.pathname.startsWith('/instance/connectionState/')) return Response.json({ instance: { state: server.state } });
  if (url.pathname.startsWith('/instance/connect/')) return Response.json({ base64: 'data:image/png;base64,QR', pairingCode: 'ABCD1234' });
  if (url.pathname === '/instance/fetchInstances') return Response.json([{ ownerJid: '5534999990000@s.whatsapp.net' }]);
  if (url.pathname.startsWith('/instance/logout/')) { server.state = 'close'; return Response.json({ status: 'SUCCESS' }); }
  if (url.pathname.startsWith('/chat/updateProfileName/') || url.pathname.startsWith('/chat/updateProfilePicture/')) { server.profile.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>); return Response.json({ update: 'success' }); }
  return new Response(null, { status: 404 });
}) as typeof fetch;

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { EVOLUTION_BASE_URL: 'https://evolution.example.test', EVOLUTION_GLOBAL_API_KEY: GLOBAL_KEY }, evolutionFetch });
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(evolutionLines);
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('post-sale WhatsApp line connected by QR code in the panel', () => {
  test('the owner creates a line, gets the QR, the phone connects and the line shows the number end; disconnecting frees it', async () => {
    const path = '/v1/whatsapp/evolution-lines';
    expect((await context.request({ method: 'GET', path })).status).toBe(401);
    expect((await context.request({ method: 'POST', path, token: ownerToken, body: { label: '' } })).status).toBe(400);
    const created = await context.request({ method: 'POST', path, token: ownerToken, body: { label: 'Pós-venda' } });
    expect(created.status).toBe(201);
    const line = dataOf<{ id: string; state: string }>(created.body);
    expect(server.calls.find((call) => call.path === '/instance/create')?.apiKey).toBe(GLOBAL_KEY);
    const [stored] = await database.select().from(evolutionLines).where(eq(evolutionLines.id, line.id));
    expect(stored?.sealedToken).not.toContain(INSTANCE_TOKEN);

    const qr = dataOf<{ state: string; qrBase64: string | null; pairingCode: string | null }>((await context.request({ method: 'GET', path: `${path}/${line.id}/qr-code`, token: ownerToken })).body);
    expect(qr).toEqual({ state: 'close', qrBase64: 'data:image/png;base64,QR', pairingCode: 'ABCD1234' });
    expect(server.calls.filter((call) => call.path.startsWith('/instance/connect/')).every((call) => call.apiKey === INSTANCE_TOKEN)).toBe(true);

    server.state = 'open';
    const listed = dataOf<{ isConfigured: boolean; lines: { state: string; numberLastDigits: string | null }[] }>((await context.request({ method: 'GET', path, token: ownerToken })).body);
    expect(listed.isConfigured).toBe(true);
    expect(listed.lines[0]).toMatchObject({ state: 'open', numberLastDigits: '0000', needsReconnect: false });
    expect(dataOf<{ state: string }>((await context.request({ method: 'GET', path: `${path}/${line.id}/qr-code`, token: ownerToken })).body).state).toBe('open');

    server.state = 'close';
    const expired = dataOf<{ lines: unknown[] }>((await context.request({ method: 'GET', path, token: ownerToken })).body);
    expect(expired.lines[0]).toMatchObject({ state: 'close', needsReconnect: true });
    server.state = 'open';

    expect((await context.request({ method: 'PUT', path: `${path}/${line.id}/profile-name`, token: ownerToken, body: { name: 'Pós-venda Fictícia' } })).status).toBe(200);
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])], { type: 'image/jpeg' }), 'foto.jpg');
    expect((await context.application.router.handle(new Request(`http://localhost${path}/${line.id}/profile-photo`, { method: 'PUT', headers: { authorization: `Bearer ${ownerToken}` }, body: form }), '127.0.0.1'))?.status).toBe(200);
    expect(server.profile).toEqual([{ name: 'Pós-venda Fictícia' }, { picture: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]).toString('base64') }]);
    const disconnected = await context.request({ method: 'POST', path: `${path}/${line.id}/disconnect`, token: ownerToken });
    expect(dataOf<{ state: string; numberLastDigits: string | null }>(disconnected.body)).toMatchObject({ state: 'close', numberLastDigits: null, needsReconnect: false });
    expect((await context.request({ method: 'GET', path: `${path}/not-a-line/qr-code`, token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'PUT', path: `${path}/${line.id}/profile-name`, token: ownerToken, body: { name: 'Outro nome' } })).status).toBe(409);
  });
});
