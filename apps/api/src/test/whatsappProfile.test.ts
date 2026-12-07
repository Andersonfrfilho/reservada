// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const graph = { profile: { about: 'Bem-vindo', description: '', address: '', email: '', websites: [] as string[], vertical: 'HOTEL' }, newName: '', calls: [] as { method: string; path: string; body: unknown; auth: string }[] };
let context: TestContext;
let ownerToken = '';

// The Graph API of the official number, in memory: business profile, display-name fields, and the resumable upload of the photo.
const metaProfileFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : init?.body;
  graph.calls.push({ method, path: `${url.pathname}${url.search}`, body, auth: new Headers(init?.headers).get('authorization') ?? '' });
  if (url.pathname.endsWith('/whatsapp_business_profile') && method === 'GET') return Response.json({ data: [{ ...graph.profile, profile_picture_url: 'https://pps.whatsapp.net/foto.jpg', messaging_product: 'whatsapp' }] });
  if (url.pathname.endsWith('/whatsapp_business_profile')) {
    const { messaging_product: _product, profile_picture_handle: _handle, ...fields } = body as Record<string, unknown>;
    graph.profile = { ...graph.profile, ...fields } as typeof graph.profile;
    return Response.json({ success: true });
  }
  if (url.pathname.endsWith('/uploads')) return Response.json({ id: 'upload:SESSION123' });
  if (url.pathname.includes('upload:SESSION123')) return Response.json({ h: 'HANDLE-1' });
  if (method === 'POST' && url.searchParams.has('new_display_name')) { graph.newName = url.searchParams.get('new_display_name') ?? ''; return Response.json({ success: true }); }
  if (method === 'POST' && url.searchParams.get('new_display_name') === null && graph.newName === 'Recusado') return Response.json({ error: { message: 'Invalid name' } }, { status: 400 });
  return Response.json({ verified_name: 'Pousada Fictícia', name_status: 'APPROVED', ...(graph.newName ? { new_display_name: graph.newName, new_name_status: 'PENDING_REVIEW' } : {}) });
}) as typeof fetch;

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'meta', APP_ENV: 'staging', META_APP_ID: '123456789' }, metaProfileFetch });
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('WhatsApp profile of the official number in the panel', () => {
  test('reads the profile and the name, saves the texts and refuses what WhatsApp would refuse', async () => {
    const read = dataOf<{ isAvailable: boolean; profile: { about: string; profilePictureUrl: string }; name: { verifiedName: string } }>((await context.request({ method: 'GET', path: '/v1/whatsapp/profile', token: ownerToken })).body);
    expect(read).toMatchObject({ isAvailable: true, profile: { about: 'Bem-vindo', profilePictureUrl: 'https://pps.whatsapp.net/foto.jpg' }, name: { verifiedName: 'Pousada Fictícia' } });
    const body = { about: 'Respondemos das 8h às 20h', description: 'Pousada rural de exemplo', address: 'Estrada Fictícia, km 1', email: 'contato@example.test', websites: ['https://example.test'], vertical: 'HOTEL' };
    const saved = await context.request({ method: 'PUT', path: '/v1/whatsapp/profile', token: ownerToken, body });
    expect(saved.status).toBe(200);
    expect(graph.calls.find((call) => call.method === 'POST' && call.path.endsWith('/whatsapp_business_profile'))?.body).toMatchObject({ messaging_product: 'whatsapp', about: body.about });
    expect((await context.request({ method: 'PUT', path: '/v1/whatsapp/profile', token: ownerToken, body: { ...body, about: 'x'.repeat(140) } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/whatsapp/profile', token: ownerToken, body: { ...body, websites: ['http://inseguro.test'] } })).status).toBe(400);
  });

  test('the photo goes by resumable upload and its handle into the profile; a file that is not JPG or PNG is refused', async () => {
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'foto.png');
    const response = await context.application.router.handle(new Request('http://localhost/v1/whatsapp/profile/photo', { method: 'PUT', headers: { authorization: `Bearer ${ownerToken}` }, body: form }), '127.0.0.1');
    expect(response?.status).toBe(200);
    const upload = graph.calls.find((call) => call.path.includes('upload:SESSION123'));
    expect(upload?.auth.startsWith('OAuth ')).toBe(true);
    expect(graph.calls.some((call) => call.path.includes('/123456789/uploads') && call.path.includes('file_type=image%2Fpng'))).toBe(true);
    expect(graph.calls.some((call) => (call.body as Record<string, unknown> | undefined)?.['profile_picture_handle'] === 'HANDLE-1')).toBe(true);
    const bad = new FormData();
    bad.append('file', new Blob([new TextEncoder().encode('não é imagem')], { type: 'image/png' }), 'x.png');
    expect((await context.application.router.handle(new Request('http://localhost/v1/whatsapp/profile/photo', { method: 'PUT', headers: { authorization: `Bearer ${ownerToken}` }, body: bad }), '127.0.0.1'))?.status).toBe(400);
  });

  test('a new name is a request Meta reviews: the panel shows it pending next to the current one', async () => {
    const requested = await context.request({ method: 'POST', path: '/v1/whatsapp/profile/display-name', token: ownerToken, body: { name: 'Pousada Nova Fictícia' } });
    expect(requested.status).toBe(200);
    expect(dataOf<{ verifiedName: string; newDisplayName: string; newNameStatus: string }>(requested.body)).toEqual({ verifiedName: 'Pousada Fictícia', nameStatus: 'APPROVED', newDisplayName: 'Pousada Nova Fictícia', newNameStatus: 'PENDING_REVIEW' } as never);
    expect((await context.request({ method: 'POST', path: '/v1/whatsapp/profile/display-name', token: ownerToken, body: { name: 'ab' } })).status).toBe(400);
  });
});
