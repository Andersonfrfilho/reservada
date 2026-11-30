// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, tenants } from '@/infra/database/schema';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { createWhatsAppHooks } from '@/modules/whatsapp/whatsappHooks';
import { InboundWorker } from '@/modules/whatsapp/postgresInboundQueue';
import { findUnansweredMessages } from '@/modules/whatsapp/resilience/unansweredWatchdog';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(40_000);

type Notice = { category: string; title: string; payload: { link?: string } };
type MessageView = { id: string; status?: string; content?: string; delivery?: { state: string; attempts: number; canResend: boolean; failureReason?: string; label: string } };

const CONTINGENCY_TEXT = 'Recebemos sua mensagem! Nossa equipe já foi avisada e responde em instantes.';
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let phoneCounter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, environment.DEFAULT_TENANT_SLUG));
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function nextPhone(): string {
  phoneCounter += 1;
  return `55009900${String(10_000 + phoneCounter)}`;
}

// The customer writes and nobody drains the worker: the message is in the transcript with no reply, like a robot that died.
async function receiveWithoutAnswer(phone: string, text = 'oi'): Promise<void> {
  const payload = buildInboundTextPayload({ from: phone, text, profileName: 'Contato Fictício', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' });
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  const response = await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  expect(response.status).toBe(200);
}

async function ageInboundMessages(phone: string, seconds: number): Promise<void> {
  await database.execute(sql`UPDATE meta_whatsapp.messages SET created_at = now() - make_interval(secs => ${seconds}) WHERE whatsapp_number = ${phone} AND direction = 'inbound'`);
}

async function dropPendingJobs(): Promise<void> {
  await database.execute(sql`DELETE FROM whatsapp_inbound_jobs`);
}

async function sessionOf(phone: string) {
  const [row] = await database.select().from(sessions).where(and(eq(sessions.companyId, tenantId), eq(sessions.whatsappNumber, phone)));
  if (!row) throw new Error('no session');
  return row;
}

async function inbox(): Promise<Notice[]> {
  return dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
}

const sentTo = (phone: string): string[] => context.sent.filter((message) => message.to === phone).map((message) => message.body);

describe('contingency reply and the unanswered-conversation watchdog', () => {
  test('a customer message left without a reply for 2 minutes gets the text, goes to the team and rings the bell, once', async () => {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone);
    await dropPendingJobs();
    expect(await findUnansweredMessages({ database })).toHaveLength(0);
    await ageInboundMessages(phone, 180);
    expect((await findUnansweredMessages({ database })).some((candidate) => candidate.whatsapp_number === phone)).toBe(true);
    expect(await context.application.whatsapp.watchdog.runOnce()).toBeGreaterThanOrEqual(1);
    expect(sentTo(phone)).toEqual([CONTINGENCY_TEXT]);
    expect((await sessionOf(phone)).humanRequestedAt).not.toBeNull();
    const notice = (await inbox()).find((item) => item.category === 'contingency');
    expect(notice?.title).toBe('Cliente sem resposta do robô');
    expect(notice?.payload.link).toMatch(/^\/conversas\/[0-9a-f-]{36}$/);
    expect(JSON.stringify(notice)).not.toContain(phone.slice(-6));
    await context.application.whatsapp.watchdog.runOnce();
    expect(sentTo(phone)).toEqual([CONTINGENCY_TEXT]);
  });

  test('a message younger than 2 minutes, or already answered, is left alone', async () => {
    const fresh = nextPhone();
    await receiveWithoutAnswer(fresh);
    await dropPendingJobs();
    const answered = nextPhone();
    await receiveWithoutAnswer(answered);
    await context.application.whatsapp.worker.drain();
    await ageInboundMessages(answered, 600);
    const found = (await findUnansweredMessages({ database })).map((candidate) => candidate.whatsapp_number);
    expect(found).not.toContain(fresh);
    expect(found).not.toContain(answered);
  });

  test('a conversation a human attendant already answered gets no contingency text', async () => {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone);
    await dropPendingJobs();
    const session = await sessionOf(phone);
    await context.request({ method: 'POST', path: `/v1/conversations/${session.id}/takeover`, token: ownerToken });
    await ageInboundMessages(phone, 300);
    const outcome = await context.application.whatsapp.contingency.replyOnce({ companyId: tenantId, whatsappNumber: phone, reason: 'unanswered' });
    expect(outcome).toBe('sent');
    const secondPhone = nextPhone();
    await receiveWithoutAnswer(secondPhone);
    await dropPendingJobs();
    const secondSession = await sessionOf(secondPhone);
    await context.request({ method: 'POST', path: `/v1/conversations/${secondSession.id}/takeover`, token: ownerToken });
    await database.execute(sql`UPDATE meta_whatsapp.messages SET created_at = now() - interval '5 minutes' WHERE whatsapp_number = ${secondPhone} AND direction = 'inbound'`);
    const reply = await context.request({ method: 'POST', path: `/v1/conversations/${secondSession.id}/messages`, token: ownerToken, body: { text: 'Já estou vendo, um instante' } });
    expect(reply.status).toBe(201);
    const answeredOutcome = await context.application.whatsapp.contingency.replyOnce({ companyId: tenantId, whatsappNumber: secondPhone, reason: 'unanswered' });
    expect(answeredOutcome).toBe('human-answered');
    expect(sentTo(secondPhone)).toEqual(['Já estou vendo, um instante']);
  });

  test('a job that gave up (8 attempts) sends the contingency text to that customer', async () => {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone, 'quero reservar');
    await database.execute(sql`UPDATE whatsapp_inbound_jobs SET attempts = 7, run_at = now()`);
    const failing = new InboundWorker({
      database, process: async () => { throw new Error('flow exploded'); },
      onExhausted: async (job) => {
        const whatsappNumber = job.kind === 'message' ? job.message.from : job.whatsappNumber;
        await context.application.whatsapp.contingency.replyOnce({ companyId: job.companyId, whatsappNumber, reason: 'job_exhausted' });
      },
    });
    await failing.drain();
    expect(sentTo(phone)).toEqual([CONTINGENCY_TEXT]);
    await dropPendingJobs();
  });

  test('the contingency text follows the contact language', async () => {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone, 'Hello, I would like to book a room please');
    await context.application.whatsapp.worker.drain();
    await database.execute(sql`UPDATE contacts SET locale = 'en' WHERE phone = ${phone}`);
    await database.execute(sql`DELETE FROM meta_whatsapp.messages WHERE whatsapp_number = ${phone} AND direction = 'outbound'`);
    const outcome = await context.application.whatsapp.contingency.replyOnce({ companyId: tenantId, whatsappNumber: phone, reason: 'flow_error' });
    expect(outcome).toBe('sent');
    expect(sentTo(phone).at(-1)).toBe('We received your message! Our team has already been notified and will reply shortly.');
  });
});

describe('a resumed inbound job never repeats a reply it already sent', () => {
  test('worker died after sending: the retry finds the reply in the transcript and skips', async () => {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone, 'bom dia');
    let runs = 0;
    const hasReplied = (await import('@/modules/whatsapp/resilience/inboundReplyMarker')).findRepliedSince;
    const worker = new InboundWorker({
      database, hasReplied: (params) => hasReplied({ database, ...params }),
      process: async () => {
        runs += 1;
        await context.application.whatsapp.module.conversations.send.sendText({ companyId: tenantId, whatsappNumber: phone, body: 'Resposta do robô', sender: 'bot', startState: 'start' });
        throw new Error('died after the send');
      },
    });
    await worker.processNext();
    await database.execute(sql`UPDATE whatsapp_inbound_jobs SET run_at = now()`);
    await worker.processNext();
    expect(runs).toBe(1);
    expect(sentTo(phone)).toEqual(['Resposta do robô']);
    expect(await worker.processNext()).toBe(false);
  });
});

describe('queue health in /v1/health', () => {
  test('ok while the queue is fresh, 503 degraded when an inbound job waits more than 5 minutes', async () => {
    await dropPendingJobs();
    await database.execute(sql`UPDATE meta_whatsapp.messages SET created_at = now() - interval '1 day'`);
    const healthy = await context.request({ method: 'GET', path: '/v1/health' });
    expect(healthy.status).toBe(200);
    expect(dataOf<{ status: string }>(healthy.body).status).toBe('ok');
    const phone = nextPhone();
    await receiveWithoutAnswer(phone);
    await database.execute(sql`UPDATE whatsapp_inbound_jobs SET created_at = now() - interval '6 minutes'`);
    const stale = await context.request({ method: 'GET', path: '/v1/health' });
    expect(stale.status).toBe(503);
    expect(dataOf<{ status: string; queue: { isStale: boolean; oldestPendingInboundJobSeconds: number } }>(stale.body)).toMatchObject({ status: 'degraded', queue: { isStale: true } });
    await dropPendingJobs();
    await ageInboundMessages(phone, 400);
    expect((await context.request({ method: 'GET', path: '/v1/health' })).status).toBe(503);
    await context.application.whatsapp.contingency.replyOnce({ companyId: tenantId, whatsappNumber: phone, reason: 'unanswered' });
    expect((await context.request({ method: 'GET', path: '/v1/health' })).status).toBe(200);
  });
});

describe('panel replies through the durable queue', () => {
  async function openHumanConversation(): Promise<{ phone: string; conversationId: string }> {
    const phone = nextPhone();
    await receiveWithoutAnswer(phone);
    await context.application.whatsapp.worker.drain();
    const session = await sessionOf(phone);
    await context.request({ method: 'POST', path: `/v1/conversations/${session.id}/takeover`, token: ownerToken });
    return { phone, conversationId: session.id };
  }

  const post = (conversationId: string, body: Record<string, unknown>) => context.request({ method: 'POST', path: `/v1/conversations/${conversationId}/messages`, token: ownerToken, body });
  const list = async (conversationId: string): Promise<MessageView[]> => dataOf<MessageView[]>((await context.request({ method: 'GET', path: `/v1/conversations/${conversationId}/messages`, token: ownerToken })).body);

  test('the same client key sends once: the repeat answers 200 with the same message', async () => {
    const { phone, conversationId } = await openHumanConversation();
    const first = await post(conversationId, { text: 'Olá, tudo bem?', clientMessageId: 'client-key-0001' });
    const second = await post(conversationId, { text: 'Olá, tudo bem?', clientMessageId: 'client-key-0001' });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(dataOf<MessageView>(second.body).id).toBe(dataOf<MessageView>(first.body).id);
    expect(sentTo(phone).filter((body) => body === 'Olá, tudo bem?')).toHaveLength(1);
    const otherConversation = await openHumanConversation();
    expect((await post(otherConversation.conversationId, { text: 'x', clientMessageId: 'client-key-0001' })).status).toBe(409);
  });

  test('a temporary Meta failure keeps the reply queued, retries with backoff and delivers it', async () => {
    const { phone, conversationId } = await openHumanConversation();
    context.failures.remaining = 1;
    const response = await post(conversationId, { text: 'Segue o orçamento', clientMessageId: 'client-key-0002' });
    expect(response.status).toBe(201);
    const queued = dataOf<MessageView>(response.body);
    expect(queued.status).toBe('queued');
    expect(queued.delivery).toMatchObject({ state: 'retrying', attempts: 1, canResend: false, label: 'Aguardando nova tentativa · 1 de 6' });
    expect((await list(conversationId)).find((message) => message.id === queued.id)?.delivery?.state).toBe('retrying');
    await context.application.whatsapp.outbound.drain();
    expect(sentTo(phone)).not.toContain('Segue o orçamento');
    await database.execute(sql`UPDATE whatsapp_outbound_jobs SET run_at = now()`);
    await context.application.whatsapp.outbound.drain();
    expect(sentTo(phone).filter((body) => body === 'Segue o orçamento')).toHaveLength(1);
    const delivered = (await list(conversationId)).filter((message) => message.content === 'Segue o orçamento');
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.delivery).toBeUndefined();
    expect(delivered[0]?.status).toBe('sent');
  });

  test('when every try fails the reply is marked failed with a plain reason, the team is told and "Reenviar" delivers it (audited)', async () => {
    const { phone, conversationId } = await openHumanConversation();
    context.failures.remaining = 100;
    const queued = dataOf<MessageView>((await post(conversationId, { text: 'Preciso de uma resposta', clientMessageId: 'client-key-0003' })).body);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await database.execute(sql`UPDATE whatsapp_outbound_jobs SET run_at = now()`);
      await context.application.whatsapp.outbound.drain();
    }
    const failed = (await list(conversationId)).find((message) => message.id === queued.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.delivery).toMatchObject({ state: 'failed', canResend: true, failureReason: 'O WhatsApp não respondeu depois de várias tentativas.' });
    expect((await inbox()).some((item) => item.title === 'Resposta não enviada')).toBe(true);
    context.failures.remaining = 0;
    const resent = await context.request({ method: 'POST', path: `/v1/conversations/${conversationId}/messages/${queued.id}/resend`, token: ownerToken });
    expect(resent.status).toBe(200);
    expect(sentTo(phone).filter((body) => body === 'Preciso de uma resposta')).toHaveLength(1);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'conversation.message_resent'));
    expect(events.some((event) => event.targetId === conversationId)).toBe(true);
    expect(JSON.stringify(events)).not.toContain('Preciso de uma resposta');
    const again = await context.request({ method: 'POST', path: `/v1/conversations/${conversationId}/messages/${queued.id}/resend`, token: ownerToken });
    expect(again.status).toBe(409);
  });

  test('a reply to a conversation outside the 24 h window is refused up front, as before', async () => {
    const { conversationId } = await openHumanConversation();
    await database.execute(sql`UPDATE meta_whatsapp.sessions SET last_inbound_at = now() - interval '30 hours' WHERE id = ${conversationId}`);
    const refused = await post(conversationId, { text: 'Tarde demais' });
    expect(refused.status).toBe(409);
    const rows = await database.select({ id: messages.id }).from(messages).where(eq(messages.content, 'Tarde demais'));
    expect(rows).toHaveLength(0);
  });
});

describe('a lost robot reply reaches the contingency path', () => {
  test('flow runner failures that lose the reply call it; the ones with a default reply do not', async () => {
    const phone = nextPhone();
    const calls: string[] = [];
    const hooks = createWhatsAppHooks({
      database, contactsRepository: new ContactsRepository(), ingestMedia: async () => undefined,
      requestHuman: async () => { calls.push('handoff'); },
      replyContingency: async () => { calls.push('contingency'); },
    });
    const details = { companyId: tenantId, whatsappNumber: phone, flowKey: 'main', nodeId: 'welcome', send: { attempts: 3 } };
    await hooks.onFlowRunnerError?.(new Error('send failed'), { ...details, stage: 'send' } as never);
    expect(calls).toEqual(['handoff', 'contingency']);
    calls.length = 0;
    await hooks.onFlowRunnerError?.(new Error('text failed'), { ...details, stage: 'text' } as never);
    expect(calls).toEqual([]);
  });
});
