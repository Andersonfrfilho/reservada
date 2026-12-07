// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, randomUUID } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { DEFAULT_REFRESH_REUSE_GRACE_SECONDS, hashToken } from '@adatechnology/user-module';
import { refreshTokens } from '@adatechnology/user-module/schema';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq, isNotNull } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, signUpGuest, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

let context: TestContext;
let ownerToken: string;
const CONTACT_PHONE = '5500988887777';

function signedWebhook(payload: unknown): { rawBody: string; headers: Record<string, string> } {
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  return { rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } };
}

function textMessage(params: { readonly id: string; readonly text: string; readonly from?: string; readonly phoneNumberId?: string }): unknown {
  const payload = buildInboundTextPayload({
    from: params.from ?? CONTACT_PHONE, text: params.text, profileName: 'Carla Souza', phoneNumberId: params.phoneNumberId ?? environment.META_PHONE_NUMBER_ID ?? '',
  }) as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] };
  const message = payload.entry[0]?.changes[0]?.value.messages[0];
  if (message) message.id = params.id;
  return payload;
}

async function deliver(rawBody: string, headers: Record<string, string>) {
  const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers });
  await context.application.whatsapp.worker.drain();
  return response;
}

async function sendInbound(params: { readonly id: string; readonly text: string; readonly from?: string }) {
  const { rawBody, headers } = signedWebhook(textMessage(params));
  return deliver(rawBody, headers);
}

async function listConversations(query = ''): Promise<{ id: string; mode: string; waitingHuman: boolean; clientName?: string }[]> {
  return dataOf((await context.request({ method: 'GET', path: `/v1/conversations${query}`, token: ownerToken })).body);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  // The connection is shared by every test file in the run; bun closes it when the process ends.
  await context.stop();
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
    const response = await deliver(rawBody, { 'x-hub-signature-256': 'sha256=00' });
    expect(response.status).toBe(401);
    expect((response.body['error'] as { code: string }).code).toBe('INVALID_WEBHOOK_SIGNATURE');
    expect(await listConversations()).toHaveLength(0);
    expect(context.sent).toHaveLength(0);
  });
});

describe('A1.1 A1.7 A1.8 inbound processing', () => {
  test('first message is answered with welcome and menu, a repeated id is processed once, and logs carry no phone or text', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const first = signedWebhook(textMessage({ id: 'wamid.1', text: 'Olá' }));
    expect((await deliver(first.rawBody, first.headers)).status).toBe(200);
    await deliver(first.rawBody, first.headers);
    const spacedBody = ` ${first.rawBody}`;
    const spacedSignature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(spacedBody).digest('hex');
    await deliver(spacedBody, { 'x-hub-signature-256': `sha256=${spacedSignature}` });
    const sameIdOtherBody = signedWebhook(textMessage({ id: 'wamid.1', text: 'Olá de novo' }));
    await deliver(sameIdOtherBody.rawBody, sameIdOtherBody.headers);
    setLogSink(undefined);
    expect(context.sent).toHaveLength(3);
    expect(context.sent[0]?.kind).toBe('sticker');
    expect(context.sent[1]?.body).toContain('Que alegria receber você');
    expect(context.sent[2]?.kind).toBe('list');
    expect(lines.join('\n')).not.toContain(CONTACT_PHONE);
    expect(lines.join('\n')).not.toContain('Olá');
    const [conversation] = await listConversations();
    expect(conversation?.clientName).toBe('Carla Souza');
    const history = dataOf<{ sender: string; type: string; payload?: { type: string } }[]>((await context.request({
      method: 'GET', path: `/v1/conversations/${conversation?.id}/messages`, token: ownerToken,
    })).body);
    expect(history.map((message) => `${message.sender}:${message.type}:${message.payload?.type ?? ''}`)).toEqual(['customer:text:', 'bot:sticker:', 'bot:text:', 'bot:interactive:list']);
  });

  test('message pages are the newest ones, in chronological order', async () => {
    const [conversation] = await listConversations();
    const page = dataOf<{ sender: string }[]>((await context.request({
      method: 'GET', path: `/v1/conversations/${conversation?.id}/messages?limit=2`, token: ownerToken,
    })).body);
    expect(page.map((message) => message.sender)).toEqual(['bot', 'bot']);
  });

  test('A1.3 FAQ answer comes from the seeded knowledge base', async () => {
    await sendInbound({ id: 'wamid.2', text: 'tem estacionamento para carro?' });
    expect(context.sent.at(-2)?.body).toContain('garagem coberta');
  });
});

describe('A5.2 handoff in the panel', () => {
  test('takeover silences the bot, staff replies go out, release brings the menu back', async () => {
    await sendInbound({ id: 'wamid.3', text: 'quero falar com um atendente' });
    const conversation = (await listConversations())[0];
    expect(conversation).toMatchObject({ mode: 'bot', waitingHuman: true });
    expect(await listConversations('?waitingHuman=true')).toHaveLength(1);
    const id = conversation?.id ?? '';
    const blocked = await context.request({ method: 'POST', path: `/v1/conversations/${id}/messages`, token: ownerToken, body: { text: 'Oi!' } });
    expect((blocked.body['error'] as { code: string }).code).toBe('CONVERSATION_NOT_IN_HUMAN_MODE');
    const taken = await context.request({ method: 'POST', path: `/v1/conversations/${id}/takeover`, token: ownerToken, ip: '10.0.0.7' });
    expect(dataOf<{ mode: string; assignedUserId: string | null }>(taken.body)).toMatchObject({ mode: 'human', waitingHuman: false });
    expect(dataOf<{ assignedUserId: string | null }>(taken.body).assignedUserId).toBeString();
    const sentBefore = context.sent.length;
    await sendInbound({ id: 'wamid.4', text: 'alguém aí?' });
    expect(context.sent.length).toBe(sentBefore);
    const reply = await context.request({ method: 'POST', path: `/v1/conversations/${id}/messages`, token: ownerToken, body: { text: 'Oi, Carla! Sou a Ana.' } });
    expect(reply.status).toBe(201);
    expect(dataOf<{ sender: string; agentName: string }>(reply.body)).toMatchObject({ sender: 'agent', agentName: 'Proprietário' });
    expect(context.sent.at(-1)?.body).toBe('Oi, Carla! Sou a Ana.');
    const released = await context.request({ method: 'POST', path: `/v1/conversations/${id}/release`, token: ownerToken });
    expect(dataOf<{ mode: string }>(released.body).mode).toBe('bot');
    expect(context.sent.at(-1)?.kind).toBe('list');
    const audit = await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken });
    const actions = dataOf<{ action: string; targetId: string | null }[]>(audit.body)
      .filter((entry) => entry.targetId === id).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['conversation.taken_over', 'conversation.released']));
  });
});

describe('flow editor routes', () => {
  test('the editor reads the seeded graphs, saves with the right version and refuses a stale one', async () => {
    const list = dataOf<{ key: string }[]>((await context.request({ method: 'GET', path: '/v1/flows', token: ownerToken })).body);
    expect(list.map((flow) => flow.key)).toEqual(expect.arrayContaining(['main', 'menu', 'reservation', 'order']));
    const graph = dataOf<{ key: string; version: number; label: string; nodes: Record<string, unknown> }>(
      (await context.request({ method: 'GET', path: '/v1/flows/released', token: ownerToken })).body,
    );
    const saved = await context.request({ method: 'PUT', path: '/v1/flows/released', token: ownerToken, body: { graph, expectedVersion: graph.version } });
    expect(saved.status).toBe(200);
    const stale = await context.request({ method: 'PUT', path: '/v1/flows/released', token: ownerToken, body: { graph, expectedVersion: graph.version } });
    expect((stale.body['error'] as { code: string }).code).toBe('FLOW_VERSION_CONFLICT');
    const live = await context.request({ method: 'GET', path: '/v1/flows/live-positions', token: ownerToken });
    expect(live.status).toBe(200);
  });
});

describe('A5.1 A5.3 staff access', () => {
  test('five wrong passwords lock the account', async () => {
    const attempt = () => context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao@teste.local', password: 'errada-123' }, ip: 'lock-test' });
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao@teste.local', password: 'recepcao-123', role: 'front_desk' } });
    for (let index = 0; index < 4; index += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
    const rightPassword = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao@teste.local', password: 'recepcao-123' }, ip: 'lock-test' });
    expect(rightPassword.status).toBe(429);
    const audit = dataOf<{ action: string }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    expect(audit.map((entry) => entry.action)).toContain('staff.locked');
  });

  test('front desk cannot manage users nor edit the menu, but can list reservations', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia', email: 'bia@teste.local', password: 'bia-12345', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia@teste.local', password: 'bia-12345' }, ip: 'bia' });
    const token = dataOf<{ accessToken: string }>(login.body).accessToken;
    expect((await context.request({ method: 'GET', path: '/v1/staff', token })).status).toBe(403);
    expect((await context.request({ method: 'POST', path: '/v1/products', token, body: { name: 'X', priceInCents: 1 } })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: '/v1/reservations', token })).status).toBe(200);
  });

  test('the owner sets another user\'s password; front desk cannot', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Duda', email: 'duda@teste.local', password: 'duda-12345', role: 'front_desk' } });
    const staffId = dataOf<{ id: string }>(created.body).id;
    const login = (password: string) => context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'duda@teste.local', password }, ip: 'duda' });
    const frontDeskToken = dataOf<{ accessToken: string }>((await login('duda-12345')).body).accessToken;

    expect((await context.request({ method: 'PUT', path: `/v1/staff/${staffId}/password`, token: frontDeskToken, body: { password: 'outra-senha-1' } })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: `/v1/staff/${staffId}/password`, token: ownerToken, body: { password: 'curta' } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: `/v1/staff/${randomUUID()}/password`, token: ownerToken, body: { password: 'outra-senha-1' } })).status).toBe(404);
    expect((await context.request({ method: 'PUT', path: `/v1/staff/${staffId}/password`, token: ownerToken, body: { password: 'nova-senha-123' } })).status).toBe(204);

    expect((await login('duda-12345')).status).toBe(401);
    expect((await login('nova-senha-123')).status).toBe(200);
    const audit = dataOf<{ action: string; targetId: string }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    expect(audit.some((entry) => entry.action === 'staff.password_reset' && entry.targetId === staffId)).toBe(true);
  });

  test('front desk gets no identity on the catalog and message-template routes; the owner gets 200', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Cris', email: 'cris@teste.local', password: 'cris-12345', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'cris@teste.local', password: 'cris-12345' }, ip: 'cris' });
    const frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
    const adminRoutes = ['/v1/catalogs', '/v1/products', '/v1/notification-template-definitions'];
    for (const path of adminRoutes) {
      expect([401, 403]).toContain((await context.request({ method: 'GET', path, token: frontDeskToken })).status);
      expect((await context.request({ method: 'GET', path, token: ownerToken })).status).toBe(200);
    }
    const template = { key: 'bot.welcome', channel: 'whatsapp', locale: 'pt-BR', body: 'Oi' };
    expect([401, 403]).toContain((await context.request({ method: 'POST', path: '/v1/notification-templates', token: frontDeskToken, body: template })).status);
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
    const base = { kind: 'lodging', guestName: 'João Lima', guestPhone: '(00) 99999-1234', guestEmail: 'joao@teste.local', guestCpf: buildValidCpf(900), checkIn: '2030-01-10', checkOut: '2030-01-12', guests: 4, notes: '' };
    const refused = await context.request({ method: 'POST', path: `/v1/public/${slug}/reservation-requests`, body: base, ip: 'site-1' });
    expect(refused.status).toBe(400);
    const created = await context.request({ method: 'POST', path: `/v1/public/${slug}/reservation-requests`, body: { ...base, acceptsPrivacy: true }, ip: 'site-1' });
    expect(created.status).toBe(201);
    const list = dataOf<{ channel: string; status: string; guestPhone: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?channel=site', token: ownerToken })).body);
    expect(list[0]).toMatchObject({ channel: 'site', status: 'pending', guestPhone: '5500999991234' });
  });

  test('A4.5 a guest only sees the reservations made in their own account', async () => {
    const register = async (phone: string, seed: number) => {
      return signUpGuest({ context, slug, phone, cpf: buildValidCpf(seed), ip: phone, name: 'Ana' });
    };
    const anaCookie = await register('00999990001', 901);
    const beaCookie = await register('00999990002', 902);
    await context.request({
      method: 'POST', path: `/v1/public/${slug}/reservation-requests`, headers: { cookie: anaCookie }, ip: 'ana-request',
      body: { kind: 'event', guestName: 'Ana', guestPhone: '00999990001', guestEmail: 'ana@teste.local', checkIn: '2030-03-01', checkOut: null, guests: 50, notes: '', acceptsPrivacy: true },
    });
    const anaList = dataOf<{ statusLabel: string; paymentMethod: string | null; holdExpiresAt: string | null; paymentOutcome: string | null }[]>((await context.request({ method: 'GET', path: `/v1/public/${slug}/guests/me/reservations`, headers: { cookie: anaCookie } })).body);
    const beaList = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${slug}/guests/me/reservations`, headers: { cookie: beaCookie } })).body);
    expect(anaList).toHaveLength(1);
    expect(anaList[0]?.statusLabel).toBe('Pré-reserva (aguardando confirmação)');
    expect(anaList[0]).toMatchObject({ paymentMethod: null, holdExpiresAt: null, paymentOutcome: null });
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
      kind: 'lodging', packageId: null, guestName: 'Lia Costa', guestPhone: '00999995555', guestEmail: 'lia@teste.local',
      checkIn: '2030-05-01', checkOut: '2030-05-03', guests: 2, notes: 'Lua de mel',
    } });
    const id = dataOf<{ id: string }>(created.body).id;
    const patched = dataOf<{ guests: number; notes: string; checkOut: string; guestEmail: string }>((await context.request({
      method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { guests: 3 },
    })).body);
    expect(patched).toMatchObject({ guests: 3, notes: 'Lua de mel', checkOut: '2030-05-03', guestEmail: 'lia@teste.local' });
  });

  async function loginOwner(): Promise<string> {
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD }, ip: 'refresh-test' });
    return (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  const refreshWith = (cookie: string) => context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie } });

  test('two concurrent refreshes of the same cookie: one wins, the loser gets 401 and no session is revoked', async () => {
    const cookie = await loginOwner();
    const otherSession = await loginOwner();
    const [first, second] = await Promise.all([refreshWith(cookie), refreshWith(cookie)]);
    expect([first.status, second.status].sort()).toEqual([200, 401]);
    const winner = first.status === 200 ? first : second;
    const rotatedCookie = (winner.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect((await refreshWith(rotatedCookie)).status).toBe(200);
    expect((await refreshWith(otherSession)).status).toBe(200);
  });

  test('with the absolute ceiling on, refresh works; a session past it is refused without revoking the others', async () => {
    const cookie = await loginOwner();
    const otherSession = await loginOwner();
    const renewed = await refreshWith(cookie);
    expect(renewed.status).toBe(200);
    const rotatedCookie = (renewed.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const rawToken = rotatedCookie.slice(rotatedCookie.indexOf('=') + 1);
    const beyondCeiling = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await database.update(refreshTokens).set({ sessionStartedAt: beyondCeiling }).where(eq(refreshTokens.tokenHash, hashToken(rawToken)));
    expect((await refreshWith(rotatedCookie)).status).toBe(401);
    expect((await refreshWith(rotatedCookie)).status).toBe(401);
    expect((await refreshWith(otherSession)).status).toBe(200);
  });

  test('a refresh token reused after the grace window revokes every session of that user', async () => {
    const cookie = await loginOwner();
    const otherSession = await loginOwner();
    const first = await refreshWith(cookie);
    expect(first.status).toBe(200);
    const rotatedCookie = (first.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    await database.update(refreshTokens).set({ revokedAt: new Date(Date.now() - (DEFAULT_REFRESH_REUSE_GRACE_SECONDS + 1) * 1000) }).where(isNotNull(refreshTokens.revokedAt));
    expect((await refreshWith(cookie)).status).toBe(401);
    expect((await refreshWith(rotatedCookie)).status).toBe(401);
    expect((await refreshWith(otherSession)).status).toBe(401);
  });

  test('refresh cookie follows the remember-me choice at login', async () => {
    const loginWith = async (rememberMe?: boolean) => {
      const response = await context.request({
        method: 'POST', path: '/v1/auth/login', ip: 'remember-test',
        body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD, ...(rememberMe === undefined ? {} : { rememberMe }) },
      });
      expect(response.status).toBe(200);
      return response.headers.get('set-cookie') ?? '';
    };
    const remembered = await loginWith(true);
    expect(remembered).not.toMatch(/=[ms]~/);
    expect(remembered).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
    const session = await loginWith(false);
    expect(session).not.toMatch(/=[ms]~/);
    expect(session).not.toContain('Max-Age');
    const standard = await loginWith();
    expect(standard).not.toMatch(/=[ms]~/);
    expect(standard).toContain('Max-Age=');
    const refresh = (cookie: string) => context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie } });
    // The choice is stored with the token: the renewed cookie keeps it with no prefix in the value.
    const renewedRemembered = (await refresh(remembered.split(';')[0] ?? '')).headers.get('set-cookie') ?? '';
    expect(renewedRemembered).toContain('Max-Age=');
    expect(renewedRemembered).not.toMatch(/=[ms]~/);
    const renewedSession = (await refresh(session.split(';')[0] ?? '')).headers.get('set-cookie') ?? '';
    expect(renewedSession).not.toContain('Max-Age');
    expect(renewedSession).not.toMatch(/=[ms]~/);
  });

  test('a cookie in the old format (m~ / s~ prefix) is still accepted once, as a hint, and comes back without the prefix', async () => {
    const login = await context.request({
      method: 'POST', path: '/v1/auth/login', ip: 'legacy-cookie-test',
      body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD, rememberMe: true },
    });
    const [name = '', token = ''] = (login.headers.get('set-cookie') ?? '').split(';')[0]?.split('=') ?? [];
    const renewed = await context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie: `${name}=m~${token}` } });
    expect(renewed.status).toBe(200);
    expect(renewed.headers.get('set-cookie') ?? '').not.toMatch(/=[ms]~/);
  });

  test('a reply that fails after the turn was claimed is not resent, and the next message is answered', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    context.failures.remaining = 1;
    const before = context.sent.length;
    await sendInbound({ id: 'wamid.retry', text: 'menu' });
    await context.application.whatsapp.worker.drain();
    setLogSink(undefined);
    // The lost reply is not resent; the contact gets only the contingency text.
    expect(context.sent.slice(before).map((message) => message.body)).toEqual(['Recebemos sua mensagem! Nossa equipe já foi avisada e responde em instantes.']);
    expect(lines.join('\n')).toContain('flow runner failed');
    const audit = dataOf<{ action: string; targetId: string | null; metadata: Record<string, unknown> }[]>(
      (await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body,
    );
    const lost = audit.find((entry) => entry.action === 'bot.reply_failed');
    expect(lost?.targetId).toBeTruthy();
    expect(JSON.stringify(lost)).not.toContain(CONTACT_PHONE);
    const [waiting] = await database.select({ humanRequestedAt: sessions.humanRequestedAt }).from(sessions).where(eq(sessions.id, lost?.targetId ?? ''));
    expect(waiting?.humanRequestedAt).not.toBeNull();
    await sendInbound({ id: 'wamid.after-retry', text: 'menu' });
    expect(context.sent.length).toBeGreaterThan(before);
  });

  test('a send that fails on the network once is retried and the contact gets the reply, without calling the team', async () => {
    const phone = '5500977771111';
    context.failures.connectionDrops = 1;
    const before = context.sent.length;
    await sendInbound({ id: 'wamid.retry-recovers', text: 'menu', from: phone });
    await context.application.whatsapp.worker.drain();
    expect(context.failures.connectionDrops).toBe(0);
    expect(context.sent.slice(before).some((message) => message.to === phone)).toBe(true);
    const [session] = await database.select({ id: sessions.id, humanRequestedAt: sessions.humanRequestedAt }).from(sessions).where(eq(sessions.whatsappNumber, phone));
    expect(session?.humanRequestedAt).toBeNull();
    const audit = dataOf<{ action: string; targetId: string | null }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    expect(audit.some((entry) => entry.action === 'bot.reply_failed' && entry.targetId === session?.id)).toBe(false);
  });

  test('a send that keeps failing on the network exhausts the retries, records the attempts and calls the team', async () => {
    const phone = '5500977772222';
    context.failures.connectionDrops = 3;
    const before = context.sent.length;
    await sendInbound({ id: 'wamid.retry-exhausts', text: 'menu', from: phone });
    await context.application.whatsapp.worker.drain();
    const attempts = 3 - context.failures.connectionDrops;
    context.failures.connectionDrops = 0;
    expect(attempts).toBe(3);
    // The three tries of the reply failed; the contingency text is the only thing the contact got.
    expect(context.sent.slice(before).filter((message) => message.to === phone).map((message) => message.body)).toEqual(['Recebemos sua mensagem! Nossa equipe já foi avisada e responde em instantes.']);
    const [session] = await database.select({ id: sessions.id, humanRequestedAt: sessions.humanRequestedAt }).from(sessions).where(eq(sessions.whatsappNumber, phone));
    expect(session?.humanRequestedAt).not.toBeNull();
    const audit = dataOf<{ action: string; targetId: string | null; metadata: Record<string, unknown> }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    const lost = audit.find((entry) => entry.action === 'bot.reply_failed' && entry.targetId === session?.id);
    expect(lost?.metadata).toMatchObject({ attempts: 3, isTransient: true });
  });

  test('a foreign number from Meta is kept as is, and another phone number id is ignored', async () => {
    await sendInbound({ id: 'wamid.us', text: 'hi', from: '14155550123' });
    expect(context.sent.at(-1)?.to).toBe('14155550123');
    const other = signedWebhook(textMessage({ id: 'wamid.other', text: 'oi', from: '5511911112222', phoneNumberId: 'another-number' }));
    const response = await deliver(other.rawBody, other.headers);
    expect(dataOf<{ received: number }>(response.body).received).toBe(0);
  });
});

describe('A2.1 A7 catalog and site settings', () => {
  test('photo upload rejects files that are not images and serves the ones that are', async () => {
    const upload = (bytes: Uint8Array) => {
      const form = new FormData();
      form.append('file', new Blob([bytes]), 'photo.png');
      return context.application.router.handle(new Request('http://localhost/v1/catalog/images', {
        method: 'POST', body: form, headers: { authorization: `Bearer ${ownerToken}` },
      }), 'ip');
    };
    expect((await upload(new TextEncoder().encode('not an image')))?.status).toBe(415);
    const png = await upload(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const { url } = dataOf<{ url: string }>(JSON.parse(await png?.text() ?? '{}'));
    const served = await context.application.router.handle(new Request(`http://localhost${url}`), 'ip');
    expect(served?.headers.get('content-type')).toBe('image/png');
  });

  test('the catalog routes of the SDK serve the seeded menu and packages to the panel', async () => {
    const catalogs = dataOf<{ name: string }[]>((await context.request({ method: 'GET', path: '/v1/catalogs', token: ownerToken })).body);
    expect(catalogs.map((catalog) => catalog.name).sort()).toEqual(['Cardápio', 'Opcionais', 'Pacotes']);
    const site = dataOf<{ packages: { event: { name: string; priceLabel?: string }[] } }>(
      (await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/site` })).body,
    );
    expect(site.packages.event.length).toBeGreaterThan(0);
  });

  test('site-config tells the site which company this deploy serves, and only a coarse environment', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/public/site-config' });
    expect(response.status).toBe(200);
    expect(dataOf<Record<string, string | null>>(response.body)).toEqual({ tenantSlug: environment.DEFAULT_TENANT_SLUG, environment: 'development', basePath: environment.SITE_BASE_PATH, publicBaseUrl: environment.PUBLIC_BASE_URL.replace(/\/$/, ''), sentryDsn: null, panelOrigin: new URL(environment.PANEL_ORIGIN).origin, captchaSiteKey: null });
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  test('the public showcase serves active packages and the available menu without internal fields', async () => {
    const slug = environment.DEFAULT_TENANT_SLUG;
    const response = await context.request({ method: 'GET', path: `/v1/public/${slug}/showcase` });
    expect(response.status).toBe(200);
    const showcase = dataOf<{ packages: Record<string, unknown>[]; menu: { sections: { name: string; items: Record<string, unknown>[] }[] } }>(response.body);
    expect(showcase.packages.length).toBeGreaterThan(0);
    expect(Object.keys(showcase.packages[0] ?? {}).sort()).toEqual(
      ['amenities', 'capacity', 'category', 'description', 'details', 'holdsCheckoutDay', 'id', 'includes', 'name', 'notes', 'photoUrl', 'priceCents', 'priceNote'],
    );
    expect(showcase.packages.every((item) => item['category'] === 'lodging' || item['category'] === 'event')).toBe(true);
    expect(showcase.menu.sections.length).toBeGreaterThan(0);
    expect(Object.keys(showcase.menu.sections[0]?.items[0] ?? {}).sort()).toEqual(['accompaniments', 'audience', 'description', 'id', 'includedSides', 'isSoldWithDish', 'minimumAge', 'name', 'photoUrl', 'priceCents', 'serves']);
    const dishes = showcase.menu.sections.flatMap((section) => section.items);
    expect(dishes.find((dish) => dish['name'] === 'Pão de Queijo (porção com 5)')?.['serves']).toBe(2);
    expect(dishes.find((dish) => dish['name'] === 'Café Coado')?.['serves']).toBe(0);
    expect((await context.request({ method: 'GET', path: '/v1/public/nao-existe/showcase' })).status).toBe(404);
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
