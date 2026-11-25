// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { sql } from 'drizzle-orm';

import { closeDatabase, database } from '@/infra/database/connection';
import { setLogSink } from '@/shared/logging/logger';

import { createTestContext, dataOf, type TestContext } from './testApplication';

let context: TestContext;
let ownerToken: string;
const CONTACT_PHONE = '5535988887777';

function signedWebhook(payload: unknown): { rawBody: string; headers: Record<string, string> } {
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  return { rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } };
}

function textMessage(params: { readonly id: string; readonly text: string }): unknown {
  return { entry: [{ changes: [{ value: {
    contacts: [{ wa_id: CONTACT_PHONE, profile: { name: 'Carla Souza' } }],
    messages: [{ id: params.id, from: CONTACT_PHONE, type: 'text', text: { body: params.text } }],
  } }] }] };
}

async function sendInbound(params: { readonly id: string; readonly text: string }) {
  const { rawBody, headers } = signedWebhook(textMessage(params));
  const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers });
  await context.application.inboundProcessor.trigger();
  return response;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
});

afterAll(async () => {
  await closeDatabase();
});

describe('A1.6 webhook security', () => {
  test('GET answers the challenge only with the right verify token', async () => {
    const ok = await context.application.router.handle(new Request(`http://localhost/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${environment.META_VERIFY_TOKEN}&hub.challenge=42`), 'ip');
    expect(await ok?.text()).toBe('42');
    const denied = await context.application.router.handle(new Request('http://localhost/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42'), 'ip');
    expect(denied?.status).toBe(403);
  });

  test('POST without a valid signature is rejected and nothing is stored', async () => {
    const { rawBody } = signedWebhook(textMessage({ id: 'wamid.forged', text: 'oi' }));
    const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': 'sha256=00' } });
    expect(response.status).toBe(401);
    const conversations = await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken });
    expect(dataOf<unknown[]>(conversations.body)).toHaveLength(0);
  });
});

describe('A1.1 A1.7 A1.8 inbound processing', () => {
  test('first message is answered with welcome and menu, and a repeated id is processed once', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    expect((await sendInbound({ id: 'wamid.1', text: 'Olá' })).status).toBe(200);
    await sendInbound({ id: 'wamid.1', text: 'Olá' });
    setLogSink(undefined);
    expect(context.sent).toHaveLength(2);
    expect(context.sent[0]?.message.body).toContain('Oi, Carla!');
    expect(context.sent[1]?.message.kind).toBe('list');
    expect(lines.join('\n')).not.toContain(CONTACT_PHONE);
    expect(lines.join('\n')).not.toContain('Olá');
    const [conversation] = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const history = dataOf<{ author: string; kind: string }[]>((await context.request({
      method: 'GET', path: `/v1/conversations/${conversation?.id}/messages`, token: ownerToken,
    })).body);
    expect(history.map((message) => `${message.author}:${message.kind}`)).toEqual(['contact:text', 'bot:text', 'bot:list']);
  });

  test('A1.3 FAQ answer comes from the seeded knowledge base', async () => {
    await sendInbound({ id: 'wamid.2', text: 'posso levar meu cachorro?' });
    expect(context.sent.at(-2)?.message.body).toContain('Pets são muito bem-vindos');
  });
});

describe('A5.2 handoff in the panel', () => {
  test('takeover silences the bot, staff replies go out, release brings the menu back', async () => {
    await sendInbound({ id: 'wamid.3', text: 'quero falar com um atendente' });
    const list = dataOf<{ id: string; mode: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const conversation = list[0];
    expect(conversation?.mode).toBe('waiting_human');
    const id = conversation?.id ?? '';
    const blocked = await context.request({ method: 'POST', path: `/v1/conversations/${id}/messages`, token: ownerToken, body: { text: 'Oi!' } });
    expect((blocked.body['error'] as { code: string }).code).toBe('CONVERSATION_NOT_IN_HUMAN_MODE');
    await context.request({ method: 'POST', path: `/v1/conversations/${id}/takeover`, token: ownerToken });
    const sentBefore = context.sent.length;
    await sendInbound({ id: 'wamid.4', text: 'alguém aí?' });
    expect(context.sent.length).toBe(sentBefore);
    const reply = await context.request({ method: 'POST', path: `/v1/conversations/${id}/messages`, token: ownerToken, body: { text: 'Oi, Carla! Sou a Ana.' } });
    expect(reply.status).toBe(201);
    expect(context.sent.at(-1)?.message.body).toBe('Oi, Carla! Sou a Ana.');
    const released = await context.request({ method: 'POST', path: `/v1/conversations/${id}/release`, token: ownerToken });
    expect(dataOf<{ mode: string }>(released.body).mode).toBe('bot');
    expect(context.sent.at(-1)?.message.kind).toBe('list');
  });
});

describe('A5.1 A5.3 staff access', () => {
  test('five wrong passwords lock the account', async () => {
    const attempt = () => context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao@teste.local', password: 'errada-123' }, ip: 'lock-test' });
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao@teste.local', password: 'recepcao-123', role: 'front_desk' } });
    for (let index = 0; index < 4; index += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(423);
  });

  test('front desk cannot manage users nor edit the menu, but can list reservations', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia', email: 'bia@teste.local', password: 'bia-12345', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia@teste.local', password: 'bia-12345' }, ip: 'bia' });
    const token = dataOf<{ accessToken: string }>(login.body).accessToken;
    expect((await context.request({ method: 'GET', path: '/v1/staff', token })).status).toBe(403);
    expect((await context.request({ method: 'POST', path: '/v1/packages', token, body: { category: 'event', name: 'X', priceCents: 1 } })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: '/v1/reservations', token })).status).toBe(200);
  });

  test('the last owner cannot be deactivated', async () => {
    const me = dataOf<{ id: string }>((await context.request({ method: 'GET', path: '/v1/me', token: ownerToken })).body);
    const response = await context.request({ method: 'PATCH', path: `/v1/staff/${me.id}`, token: ownerToken, body: { status: 'inactive' } });
    expect((response.body['error'] as { code: string }).code).toBe('LAST_OWNER');
  });
});

describe('A4 reservations from the site and the guest area', () => {
  const slug = environment.DEFAULT_TENANT_SLUG;

  test('A4.2 site request needs the privacy consent and lands as pending', async () => {
    const base = { kind: 'lodging', guestName: 'João Lima', guestPhone: '(35) 99999-1234', guestEmail: 'joao@teste.local', checkIn: '2030-01-10', checkOut: '2030-01-12', guests: 4, notes: '' };
    const refused = await context.request({ method: 'POST', path: `/v1/public/${slug}/reservation-requests`, body: base, ip: 'site-1' });
    expect(refused.status).toBe(400);
    const created = await context.request({ method: 'POST', path: `/v1/public/${slug}/reservation-requests`, body: { ...base, acceptsPrivacy: true }, ip: 'site-1' });
    expect(created.status).toBe(201);
    const list = dataOf<{ channel: string; status: string; guestPhone: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?channel=site', token: ownerToken })).body);
    expect(list[0]).toMatchObject({ channel: 'site', status: 'pending', guestPhone: '5535999991234' });
  });

  test('A4.5 a guest only sees the reservations made in their own account', async () => {
    const register = async (email: string) => {
      const response = await context.request({ method: 'POST', path: `/v1/public/${slug}/guests`, body: { name: 'Ana', email, phone: '35999990001', password: 'senha-forte-1' }, ip: email });
      return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    };
    const anaCookie = await register('ana@teste.local');
    const beaCookie = await register('bea@teste.local');
    await context.request({
      method: 'POST', path: `/v1/public/${slug}/reservation-requests`, headers: { cookie: anaCookie }, ip: 'ana-request',
      body: { kind: 'event', guestName: 'Ana', guestPhone: '35999990001', guestEmail: 'ana@teste.local', checkIn: '2030-03-01', checkOut: null, guests: 50, notes: '', acceptsPrivacy: true },
    });
    const anaList = dataOf<{ statusLabel: string }[]>((await context.request({ method: 'GET', path: `/v1/public/${slug}/guests/me/reservations`, headers: { cookie: anaCookie } })).body);
    const beaList = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${slug}/guests/me/reservations`, headers: { cookie: beaCookie } })).body);
    expect(anaList).toHaveLength(1);
    expect(anaList[0]?.statusLabel).toBe('Pré-reserva (aguardando confirmação)');
    expect(beaList).toHaveLength(0);
    expect((await context.request({ method: 'GET', path: `/v1/public/${slug}/guests/me/reservations` })).status).toBe(401);
  });

  test('A4.3 status change is audited', async () => {
    const list = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations', token: ownerToken })).body);
    const id = list[0]?.id ?? '';
    await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: 'Sinal combinado' } });
    const detail = dataOf<{ status: string; history: { action: string }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken })).body);
    expect(detail.status).toBe('confirmed');
    expect(detail.history.map((entry) => entry.action)).toContain('reservation.status_changed');
  });
});

describe('security review regressions', () => {
  test('PATCH with one field keeps the other reservation fields', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Lia Costa', guestPhone: '35999995555', guestEmail: 'lia@teste.local',
      checkIn: '2030-05-01', checkOut: '2030-05-03', guests: 2, notes: 'Lua de mel',
    } });
    const id = dataOf<{ id: string }>(created.body).id;
    const patched = dataOf<{ guests: number; notes: string; checkOut: string; guestEmail: string }>((await context.request({
      method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { guests: 3 },
    })).body);
    expect(patched).toMatchObject({ guests: 3, notes: 'Lua de mel', checkOut: '2030-05-03', guestEmail: 'lia@teste.local' });
  });

  test('a reused refresh token revokes every session of that user', async () => {
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD }, ip: 'refresh-test' });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const first = await context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie } });
    expect(first.status).toBe(200);
    const rotatedCookie = (first.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect((await context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie } })).status).toBe(401);
    expect((await context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie: rotatedCookie } })).status).toBe(401);
  });

  test('a reply that fails to send is retried by the outbox sweep', async () => {
    context.failures.remaining = 1;
    const before = context.sent.length;
    await sendInbound({ id: 'wamid.retry', text: 'menu' });
    expect(context.sent.length).toBe(before);
    await database.execute(sql`UPDATE messages SET created_at = created_at - interval '1 minute' WHERE delivery_status = 'failed'`);
    await context.application.inboundProcessor.trigger();
    expect(context.sent.length).toBeGreaterThan(before);
  });

  test('a foreign number from Meta is kept as is, and another phone number id is ignored', async () => {
    const payload = { entry: [{ changes: [{ value: {
      metadata: { phone_number_id: environment.META_PHONE_NUMBER_ID },
      messages: [{ id: 'wamid.us', from: '14155550123', type: 'text', text: { body: 'hi' } }],
    } }] }] };
    const { rawBody, headers } = signedWebhook(payload);
    await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers });
    await context.application.inboundProcessor.trigger();
    expect(context.sent.at(-1)?.to).toBe('14155550123');
    const other = signedWebhook({ entry: [{ changes: [{ value: {
      metadata: { phone_number_id: 'another-number' },
      messages: [{ id: 'wamid.other', from: '5511911112222', type: 'text', text: { body: 'oi' } }],
    } }] }] });
    const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody: other.rawBody, headers: other.headers });
    expect(dataOf<{ received: number }>(response.body).received).toBe(0);
  });
});

describe('A2.1 A7 catalog and site settings', () => {
  test('photo upload rejects files that are not images', async () => {
    const items = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: '/v1/menu-items', token: ownerToken })).body);
    const form = new FormData();
    form.append('photo', new Blob(['not an image']), 'fake.jpg');
    const response = await context.application.router.handle(new Request(`http://localhost/v1/menu-items/${items[0]?.id}/photo`, {
      method: 'PUT', body: form, headers: { authorization: `Bearer ${ownerToken}` },
    }), 'ip');
    expect(response?.status).toBe(415);
  });

  test('the public site shows the announcement only inside its period', async () => {
    const slug = environment.DEFAULT_TENANT_SLUG;
    const settings = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    const announcement = settings['announcement'] as Record<string, unknown>;
    await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: { ...settings, announcement: { ...announcement, startsOn: '2020-01-01', endsOn: '2099-12-31' } } });
    const visible = dataOf<{ announcement: unknown }>((await context.request({ method: 'GET', path: `/v1/public/${slug}/site` })).body);
    expect(visible.announcement).not.toBeNull();
    await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: { ...settings, announcement: { ...announcement, startsOn: '2020-01-01', endsOn: '2020-01-02' } } });
    const hidden = dataOf<{ announcement: unknown }>((await context.request({ method: 'GET', path: `/v1/public/${slug}/site` })).body);
    expect(hidden.announcement).toBeNull();
  });

  test('every route is in the OpenAPI document', async () => {
    const document = dataOf<undefined>(await context.request({ method: 'GET', path: '/v1/openapi.json' }).then((response) => ({ data: response.body }))) as unknown as { paths: Record<string, Record<string, unknown>> };
    for (const route of context.application.router.routes) {
      const path = route.path.replace(/:(\w+)/g, '{$1}');
      expect(document.paths[path]?.[route.method.toLowerCase()]).toBeDefined();
    }
  });
});
