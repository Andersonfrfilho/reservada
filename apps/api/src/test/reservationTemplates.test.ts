// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { and, desc, eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents, contacts, tenants } from '@/infra/database/schema';
import { createApprovedTemplatesSource } from '@/modules/whatsapp/templates/approvedTemplates';
import { fillTemplate, templateOptionsFor } from '@/modules/whatsapp/templates/reservationTemplates';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let ownerToken = '';
const STAY = { kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: '5511988880300', checkIn: '2027-02-05', checkOut: '2027-02-07', guests: 2, notes: '' };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('WhatsApp templates for a guest outside the 24 h window', () => {
  test('the stay template is filled with the first name, the code and both dates', () => {
    const pending = templateOptionsFor({ guestName: 'Maria Exemplo', code: 'RES-TESTE1', status: 'pending', checkIn: '2027-02-05', checkOut: '2027-02-07' });
    expect(pending.map((option) => option.name)).toEqual(['reserva_recebida', 'atendimento_pendente']);
    const [option] = pending;
    expect(option?.name).toBe('reserva_recebida');
    expect(option?.preview).toStartWith('Oi, Maria! Recebemos seu pedido de reserva *RES-TESTE1* para 05/02/2027');
    expect(option?.preview).not.toContain('{{');
    const names = (status: string, checkOut: string | null = '2027-02-07'): string[] => templateOptionsFor({ guestName: 'Ana', code: 'RES-1', status, checkIn: '2027-02-05', checkOut }).map((item) => item.name);
    expect(names('pending', null)).toEqual(['atendimento_pendente']);
    expect(names('confirmed')).toEqual(['reserva_confirmada', 'lembrete_chegada']);
    expect(names('refused')).toEqual(['reserva_data_indisponivel']);
    expect(names('cancelled')).toEqual([]);
    const quoteNames = (status: string, requestType: string): string[] => templateOptionsFor({ guestName: 'Ana', code: 'ORC-1', status, checkIn: '2027-02-05', checkOut: '2027-02-07', requestType }).map((item) => item.name);
    expect(quoteNames('pending', 'quote')).toEqual(['orcamento_recebido', 'atendimento_pendente']);
    expect(quoteNames('confirmed', 'quote')).not.toContain('orcamento_recebido');
    expect(quoteNames('pending', 'reservation')).not.toContain('orcamento_recebido');
    expect(names('pending')).not.toContain('orcamento_recebido');
    expect(templateOptionsFor({ guestName: 'Ana Souza', code: 'ORC-1', status: 'pending', checkIn: '2027-02-05', checkOut: null, requestType: 'quote' })[0]?.preview)
      .toBe('Oi, Ana! Recebemos seu pedido de orçamento *ORC-1* para 05/02/2027 (sexta) 🌿 Todas as informações do pedido estão aqui. Nossa equipe prepara a proposta e entra em contato por aqui para combinar o pagamento.');
    expect(fillTemplate({ body: '{{1}} e {{2}}', parameters: ['a'] })).toBe('a e {{2}}');
  });

  test('the team sends it by hand: one call to Meta with the template and its parameters, audited with the name only', async () => {
    const created = dataOf<{ id: string; code: string }>((await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: STAY })).body);
    const options = dataOf<{ name: string; preview: string }[]>((await context.request({ method: 'GET', path: `/v1/reservations/${created.id}/reply-templates`, token: ownerToken })).body);
    expect(options.map((option) => option.name)).toEqual(['reserva_recebida', 'atendimento_pendente']);
    const before = context.graphRequests.length;
    const sent = await context.request({ method: 'POST', path: `/v1/reservations/${created.id}/reply-template`, token: ownerToken, body: { templateName: 'reserva_recebida' } });
    expect(sent.status).toBe(200);
    expect(context.graphRequests.length).toBe(before + 1);
    const [stored] = await database.select({ content: messages.content }).from(messages).orderBy(desc(messages.createdAt)).limit(1);
    expect(stored?.content).toStartWith('Oi, Maria! Recebemos seu pedido de reserva');
    const [session] = await database.select({ mode: sessions.mode }).from(sessions).where(eq(sessions.whatsappNumber, '5511988880300'));
    expect(session?.mode).toBe('human');
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'conversation.template_sent'), eq(auditEvents.targetId, created.id)));
    expect(audit?.metadata).toEqual({ templateName: 'reserva_recebida' });
  });

  test('an unknown template is refused before anything is sent', async () => {
    const created = dataOf<{ id: string }>((await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...STAY, guestPhone: '5511988880301' } })).body);
    const before = context.graphRequests.length;
    const refused = await context.request({ method: 'POST', path: `/v1/reservations/${created.id}/reply-template`, token: ownerToken, body: { templateName: 'promocao' } });
    expect(refused.status).toBe(400);
    expect(context.graphRequests.length).toBe(before);
  });

  test('only the names Meta approved count, read once per ten minutes; without the account or with Meta down it is unknown', async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ data: [
        { name: 'reserva_recebida', status: 'APPROVED', language: 'pt_BR' }, { name: 'reserva_confirmada', status: 'PENDING', language: 'pt_BR' },
      ] }));
    }) as unknown as typeof fetch;
    const source = createApprovedTemplatesSource({ wabaId: '123456789', accessToken: 'token', apiVersion: 'v21.0', fetcher });
    expect([...(await source.approvedNames() ?? [])]).toEqual(['reserva_recebida']);
    expect([...(await source.approvedLanguages('reserva_recebida') ?? [])]).toEqual(['pt_BR']);
    expect([...(await source.approvedLanguages('reserva_confirmada') ?? ['x'])]).toEqual([]);
    await source.approvedNames();
    expect(calls).toBe(1);
    expect(await createApprovedTemplatesSource({ wabaId: undefined, accessToken: 'token', apiVersion: 'v21.0', fetcher }).approvedNames()).toBeUndefined();
    const down = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    expect(await createApprovedTemplatesSource({ wabaId: '123456789', accessToken: 'token', apiVersion: 'v21.0', fetcher: down }).approvedNames()).toBeUndefined();
  });

  test('in the conversation, the templates of its latest reservation come with the text, and the chosen one is sent', async () => {
    const [session] = await database.select({ id: sessions.id }).from(sessions).where(eq(sessions.whatsappNumber, '5511988880300'));
    const listed = dataOf<{ name: string; bodyText: string }[]>((await context.request({ method: 'GET', path: `/v1/conversations/${session?.id}/templates`, token: ownerToken })).body);
    expect(listed.map((item) => item.name)).toEqual(['reserva_recebida', 'atendimento_pendente', 'retomar_atendimento']);
    expect(listed[0]?.bodyText).toStartWith('Oi, Maria! Recebemos seu pedido de reserva');
    const before = context.graphRequests.length;
    const sent = await context.request({ method: 'POST', path: `/v1/conversations/${session?.id}/template`, token: ownerToken, body: { templateName: 'atendimento_pendente' } });
    expect(sent.status).toBe(200);
    expect(context.graphRequests.length).toBe(before + 1);
    const refused = await context.request({ method: 'POST', path: `/v1/conversations/${session?.id}/template`, token: ownerToken, body: { templateName: 'reserva_confirmada' } });
    expect(refused.status).toBe(400);
  });

  test('a conversation without any reservation still gets the templates to reopen it (the pending one filled from the contact name) and audited on the conversation', async () => {
    const [tenant] = await database.select({ id: tenants.id }).from(tenants);
    const [session] = await database.insert(sessions).values({ companyId: tenant?.id ?? '', whatsappNumber: '5511988880399' } as never).returning();
    await database.insert(contacts).values({ tenantId: tenant?.id ?? '', phone: '5511988880399', name: 'Ana 💚 Souza' });
    const listed = dataOf<{ name: string; bodyText: string }[]>((await context.request({ method: 'GET', path: `/v1/conversations/${session?.id}/templates`, token: ownerToken })).body);
    expect(listed.map((item) => item.name)).toEqual(['retomar_atendimento', 'atendimento_pendente']);
    expect(listed[0]?.bodyText).not.toContain('{{');
    expect(listed[1]?.bodyText).toBe('Oi, Ana! Seu pedido *de atendimento* ainda está em aberto com a gente. Responda esta mensagem para continuarmos o atendimento.');
    const pending = await context.request({ method: 'POST', path: `/v1/conversations/${session?.id}/template`, token: ownerToken, body: { templateName: 'atendimento_pendente' } });
    expect(pending.status).toBe(200);
    const before = context.graphRequests.length;
    const sent = await context.request({ method: 'POST', path: `/v1/conversations/${session?.id}/template`, token: ownerToken, body: { templateName: 'retomar_atendimento' } });
    expect(sent.status).toBe(200);
    expect(context.graphRequests.length).toBe(before + 1);
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'conversation.template_sent'), eq(auditEvents.targetId, session?.id ?? '')));
    expect(audit?.targetKind).toBe('conversation');
    const refused = await context.request({ method: 'POST', path: `/v1/conversations/${session?.id}/template`, token: ownerToken, body: { templateName: 'reserva_recebida' } });
    expect(refused.status).toBe(400);
  });
});
