// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { buildPng } from './imageFixtures';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

type StaffRow = { id: string; avatarUrl: string | null };

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;
let frontDeskId: string;

function upload(params: { readonly path: string; readonly token?: string; readonly bytes: Uint8Array }): Promise<Response | undefined> {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(params.bytes)], { type: 'image/png' }), 'foto.png');
  return context.application.router.handle(new Request(`http://localhost${params.path}`, {
    method: 'PUT', body: form, headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
  }), 'ip');
}

const fetchAvatar = (url: string) => context.application.router.handle(new Request(`http://localhost${url}`), 'ip');

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const password = 'senha-forte-123';
  const created = await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Foto', email: 'recepcao-foto@teste.local', role: 'front_desk', password } });
  frontDeskId = dataOf<StaffRow>(created.body).id;
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-foto@teste.local', password }, ip: 'login-recepcao-foto' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('foto do usuário do painel', () => {
  test('sem foto, a lista traz avatarUrl nulo', async () => {
    const list = dataOf<StaffRow[]>((await context.request({ method: 'GET', path: '/v1/staff', token: ownerToken })).body);
    expect(list.find((row) => row.id === frontDeskId)?.avatarUrl).toBeNull();
  });

  test('o dono troca a foto de outra pessoa, a lista traz a URL assinada e a imagem sai com o tipo dos bytes', async () => {
    const response = await upload({ path: `/v1/staff/${frontDeskId}/avatar`, token: ownerToken, bytes: buildPng({ width: 8, height: 8 }) });
    expect(response?.status).toBe(200);
    const list = dataOf<StaffRow[]>((await context.request({ method: 'GET', path: '/v1/staff', token: ownerToken })).body);
    const url = list.find((row) => row.id === frontDeskId)?.avatarUrl ?? '';
    expect(url.startsWith('/v1/staff/avatars/')).toBe(true);
    const image = await fetchAvatar(url);
    expect(image?.status).toBe(200);
    expect(image?.headers.get('content-type')).toBe('image/png');
    expect(image?.headers.get('cache-control')).toContain('private');
  });

  test('a URL adulterada, sem assinatura ou expirada responde 404', async () => {
    const list = dataOf<StaffRow[]>((await context.request({ method: 'GET', path: '/v1/staff', token: ownerToken })).body);
    const url = list.find((row) => row.id === frontDeskId)?.avatarUrl ?? '';
    const tampered = url.replace(/signature=./, (match) => `${match.slice(0, -1)}${match.endsWith('0') ? '1' : '0'}`);
    expect((await fetchAvatar(tampered))?.status).toBe(404);
    expect((await fetchAvatar(url.split('?')[0] ?? ''))?.status).toBe(400);
    expect((await fetchAvatar(url.replace(/expires=\d+/, 'expires=1')))?.status).toBe(404);
    expect((await fetchAvatar(`/v1/staff/avatars/${randomUUID()}?expires=9999999999&signature=${'a'.repeat(64)}`))?.status).toBe(404);
  });

  test('a recepção troca a própria foto, mas não a de outra pessoa', async () => {
    expect((await upload({ path: '/v1/me/avatar', token: frontDeskToken, bytes: buildPng({ width: 9, height: 9 }) }))?.status).toBe(200);
    expect((await upload({ path: `/v1/staff/${frontDeskId}/avatar`, token: frontDeskToken, bytes: buildPng({ width: 8, height: 8 }) }))?.status).toBe(403);
    expect((await upload({ path: '/v1/me/avatar', bytes: buildPng({ width: 8, height: 8 }) }))?.status).toBe(401);
  });

  test('remover a foto zera o avatarUrl e a imagem antiga some', async () => {
    const before = dataOf<StaffRow[]>((await context.request({ method: 'GET', path: '/v1/staff', token: ownerToken })).body).find((row) => row.id === frontDeskId)?.avatarUrl ?? '';
    expect(before).not.toBe('');
    expect((await context.application.router.handle(new Request(`http://localhost/v1/staff/${frontDeskId}/avatar`, { method: 'DELETE', headers: { authorization: `Bearer ${frontDeskToken}` } }), 'ip'))?.status).toBe(403);
    const removed = await context.application.router.handle(new Request(`http://localhost/v1/staff/${frontDeskId}/avatar`, { method: 'DELETE', headers: { authorization: `Bearer ${ownerToken}` } }), 'ip');
    expect(removed?.status).toBe(200);
    const after = dataOf<StaffRow[]>((await context.request({ method: 'GET', path: '/v1/staff', token: ownerToken })).body).find((row) => row.id === frontDeskId)?.avatarUrl;
    expect(after).toBeNull();
    expect((await fetchAvatar(before))?.status).toBe(404);
  });

  test('recusa o que não é JPEG, PNG ou WebP e pessoa de outra empresa ou inexistente', async () => {
    expect((await upload({ path: '/v1/me/avatar', token: ownerToken, bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>') }))?.status).toBe(400);
    expect((await upload({ path: `/v1/staff/${randomUUID()}/avatar`, token: ownerToken, bytes: buildPng({ width: 8, height: 8 }) }))?.status).toBe(404);
  });
});
