// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

type WidgetRow = { direction: string; content: string; payload: { rows: { id: string; title: string }[] } };
let context: TestContext;
let ownerToken = '';

const transcriptOf = async (sessionId: string) => dataOf<WidgetRow[]>((await context.request({ method: 'GET', path: `/v1/widget/sessions/${sessionId}/messages` })).body);
const say = (sessionId: string, text: string) => context.request({ method: 'POST', path: `/v1/widget/sessions/${sessionId}/messages`, body: { text } });

beforeAll(async () => {
  // Production on purpose: the site chat exists there, and nothing it says may reach Meta.
  context = await createTestContext({ environmentOverride: { WHATSAPP_MODE: 'meta', APP_ENV: 'production' } });
  ownerToken = await context.loginAsOwner();
  const switches = await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken });
  expect((await context.request({ method: 'POST', path: '/v1/widget/sessions' })).status).toBe(404);
  expect((await context.request({ method: 'PUT', path: '/v1/company/switches', token: ownerToken, body: { ...dataOf<Record<string, boolean>>(switches.body), isSiteChatEnabled: true } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('the robot on the site chat (widget contract), separated by channel in the panel', () => {
  test('a visitor talks to the same robot, taps a button by its title, and nothing goes to Meta', async () => {
    const started = await context.request({ method: 'POST', path: '/v1/widget/sessions' });
    expect(started.status).toBe(201);
    const sessionId = dataOf<{ sessionId: string }>(started.body).sessionId;
    expect((await say(sessionId, 'Oi')).status).toBe(200);
    const first = await transcriptOf(sessionId);
    expect(first[0]).toMatchObject({ direction: 'inbound', content: 'Oi' });
    const options = first.filter((row) => row.direction === 'outbound').flatMap((row) => row.payload.rows);
    expect(options.length).toBeGreaterThan(0);
    expect((await say(sessionId, options[0]?.title ?? '')).status).toBe(200);
    expect((await transcriptOf(sessionId)).filter((row) => row.direction === 'inbound').at(-1)?.content).toBe(options[0]?.title);
    expect(context.graphRequests).toHaveLength(0);
    expect((await context.request({ method: 'GET', path: '/v1/widget/sessions/forged.token/messages' })).status).toBe(404);
  });

  test('the conversation shows in the panel marked as site chat; the team answers there and the visitor reads it', async () => {
    const sessionId = dataOf<{ sessionId: string }>((await context.request({ method: 'POST', path: '/v1/widget/sessions' })).body).sessionId;
    await say(sessionId, 'Quero falar com uma pessoa');
    const conversations = dataOf<{ id: string; channel: string; whatsappNumber: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const site = conversations[0];
    expect(site?.channel).toBe('webchat');
    expect(site?.whatsappNumber.startsWith('0900')).toBe(true);
    expect((await context.request({ method: 'POST', path: `/v1/conversations/${site?.id}/takeover`, token: ownerToken })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: `/v1/conversations/${site?.id}/messages`, token: ownerToken, body: { text: 'Olá, sou da equipe' } })).status).toBe(201);
    expect((await transcriptOf(sessionId)).at(-1)).toMatchObject({ direction: 'outbound', content: 'Olá, sou da equipe' });
    expect(context.graphRequests).toHaveLength(0);
  });

  test('the signed-in guest gets the same conversation every time, marked as guest area', async () => {
    const cookie = await signUpGuest({ context, slug: environment.DEFAULT_TENANT_SLUG, phone: '+55 41 99876-7777', cpf: buildValidCpf(2600), ip: 'site-chat-guest' });
    const path = `/v1/public/${environment.DEFAULT_TENANT_SLUG}/guests/me/chat-session`;
    expect((await context.request({ method: 'POST', path })).status).toBe(401);
    const first = dataOf<{ sessionId: string }>((await context.request({ method: 'POST', path, headers: { cookie } })).body).sessionId;
    await say(first, 'Oi');
    const second = dataOf<{ sessionId: string }>((await context.request({ method: 'POST', path, headers: { cookie } })).body).sessionId;
    expect((await transcriptOf(second)).some((row) => row.content === 'Oi')).toBe(true);
    const conversations = dataOf<{ channel: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    expect(conversations.some((conversation) => conversation.channel === 'portal')).toBe(true);
  });
});

describe('the WhatsApp asked in the site chat', () => {
  test('any Brazilian way of typing it becomes international digits; anything else is refused', async () => {
    const { normalizeContactPhone } = await import('@/modules/whatsapp/flows/contactPhoneActions');
    expect(normalizeContactPhone('(34) 99999-1234')).toBe('5534999991234');
    expect(normalizeContactPhone('+55 34 9 9999 1234')).toBe('5534999991234');
    expect(normalizeContactPhone('3433331234')).toBe('553433331234');
    expect(normalizeContactPhone('1234')).toBeUndefined();
    expect(normalizeContactPhone('034999991234')).toBeUndefined();
  });
});

describe('the change stream of the widget', () => {
  test('speaks in the default `message` event the SDK listens to, and sends one on connect so nothing is missed on a reconnect', async () => {
    const sessionId = dataOf<{ sessionId: string }>((await context.request({ method: 'POST', path: '/v1/widget/sessions' })).body).sessionId;
    const response = await context.application.router.handle(new Request(`http://localhost/v1/widget/sessions/${sessionId}/events`), '127.0.0.1');
    expect(response?.headers.get('content-type')).toBe('text/event-stream');
    const reader = response?.body?.getReader();
    const first = new TextDecoder().decode((await reader?.read())?.value);
    await reader?.cancel();
    expect(first).toContain('data: {}');
    expect(first).not.toContain('event: change');
  });
});
