// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TEST_CONTACT = '0559111222333';

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

type DocumentView = { id: string; filename: string; mimeType: string; conversationId: string; source: string; contactName: string | null };

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function sendFileFromTestContact(params: { readonly filename: string; readonly mimeType: string; readonly mediaType: 'image' | 'document' }): Promise<void> {
  const stored = await context.request({ method: 'POST', path: '/v1/preview/media', token: ownerToken, body: { base64: ONE_PIXEL_PNG, mimeType: params.mimeType, filename: params.filename } });
  expect(stored.status).toBe(200);
  const { mediaId } = dataOf<{ mediaId: string }>(stored.body);
  const sent = await context.request({ method: 'POST', path: '/v1/simulator/inbound', token: ownerToken, body: {
    command: { kind: 'media', from: TEST_CONTACT, mediaType: params.mediaType, mediaId, mimeType: params.mimeType, filename: params.filename },
  } });
  expect(sent.status).toBe(200);
}

async function listDocuments(query = ''): Promise<DocumentView[]> {
  const response = await context.request({ method: 'GET', path: `/v1/whatsapp/documents${query}`, token: frontDeskToken });
  expect(response.status).toBe(200);
  return dataOf<DocumentView[]>(response.body);
}

beforeAll(async () => {
  // The simulator is the only mode that accepts files from a test contact; the suite runs with the real-Meta env otherwise.
  context = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'simulator' } });
  ownerToken = await context.loginAsOwner();
  frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-doc@teste.local', role: 'front_desk' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('conversation documents', () => {
  test('a file sent by the test contact is stored, listed with its contact, and filterable by type and period', async () => {
    await sendFileFromTestContact({ filename: 'comprovante.png', mimeType: 'image/png', mediaType: 'image' });
    const listed = await listDocuments();
    const document = listed.find((item) => item.filename === 'comprovante.png');
    expect(document?.mimeType).toBe('image/png');
    expect(document?.source).toBe('customer');
    expect(await listDocuments('?fileCategory=image')).toHaveLength(listed.length);
    expect(await listDocuments('?fileCategory=audio')).toHaveLength(0);
    expect(await listDocuments('?from=2000-01-01&to=2000-01-02')).toHaveLength(0);
    expect((await listDocuments('?search=comprov')).map((item) => item.filename)).toContain('comprovante.png');
    expect(await listDocuments('?search=nada-parecido')).toHaveLength(0);
    expect((await listDocuments(`?conversationId=${document?.conversationId}`)).length).toBeGreaterThan(0);
  });

  test('the download link is signed, short-lived and carries the file', async () => {
    const [document] = await listDocuments('?search=comprovante');
    const link = await context.request({ method: 'GET', path: `/v1/whatsapp/documents/url?uploadId=${encodeURIComponent(document?.id ?? '')}&disposition=attachment`, token: frontDeskToken });
    const { url } = dataOf<{ url: string }>(link.body);
    const served = await context.application.router.handle(new Request(`http://localhost${url}`), '127.0.0.1');
    expect(served?.status).toBe(200);
    expect(served?.headers.get('content-type')).toBe('image/png');
    expect(served?.headers.get('content-disposition')).toContain('attachment');
    expect(served?.headers.get('x-content-type-options')).toBe('nosniff');
    const tampered = await context.application.router.handle(new Request(`http://localhost${url}x`), '127.0.0.1');
    expect(tampered?.status).toBe(404);
  });

  test('an expired or foreign token is refused', () => {
    const secret = 'segredo-de-teste';
    const token = createMediaToken({ secret, claims: { key: 'meta-whatsapp/x/inbound/a', disposition: 'inline', expiresAt: 1_000 } });
    expect(readMediaToken({ secret, token, now: 500 })?.key).toBe('meta-whatsapp/x/inbound/a');
    expect(readMediaToken({ secret, token, now: 2_000 })).toBeUndefined();
    expect(readMediaToken({ secret: 'outro-segredo', token, now: 500 })).toBeUndefined();
  });

  test('a link for a file the company does not have is a 404; no token, no listing', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/whatsapp/documents/url?uploadId=meta-whatsapp/outra/inbound/x', token: frontDeskToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: '/v1/whatsapp/documents' })).status).toBe(401);
  });

  test('front desk reads but only the owner or manager deletes; deleting removes the bytes too', async () => {
    const [document] = await listDocuments('?search=comprovante');
    const path = `/v1/whatsapp/documents/${encodeURIComponent(document?.id ?? '')}`;
    expect((await context.request({ method: 'DELETE', path, token: frontDeskToken })).status).toBe(403);
    expect((await context.request({ method: 'DELETE', path, token: ownerToken })).status).toBe(204);
    expect(await listDocuments('?search=comprovante')).toHaveLength(0);
    expect(await context.application.whatsapp.mediaStorage.find(document?.id ?? '')).toBeUndefined();
  });

  test('the simulator upload refuses files that are not image, PDF or audio', async () => {
    const refused = await context.request({ method: 'POST', path: '/v1/preview/media', token: ownerToken, body: { base64: 'AAAA', mimeType: 'text/html', filename: 'x.html' } });
    expect(refused.status).toBe(400);
  });
});

describe('whatsapp connection', () => {
  test('owner sees the mode and the traffic; front desk is refused; no secret leaves the API', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/whatsapp/connection', token: frontDeskToken })).status).toBe(403);
    const response = await context.request({ method: 'GET', path: '/v1/whatsapp/connection', token: ownerToken });
    expect(response.status).toBe(200);
    const view = dataOf<{ mode: string; webhookUrl: string | null; inbound: { lastDay: number } }>(response.body);
    expect(view.mode).toBe('simulator');
    expect(view.webhookUrl).toBeNull();
    expect(view.inbound.lastDay).toBeGreaterThan(0);
    expect(JSON.stringify(response.body)).not.toMatch(/secret|token":"/i);
  });
});
