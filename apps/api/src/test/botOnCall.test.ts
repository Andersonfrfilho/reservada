// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { listOutbox, settleMail } from './mailSupport';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

// Sunday 22:00 in São Paulo: the team is off.
const SUNDAY_10_PM_SAO_PAULO = new Date('2026-12-07T01:00:00Z');
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
// Fictitious number (no real contact in the repository).
const FICTITIOUS_ON_CALL = '11900000000';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let clock = SUNDAY_10_PM_SAO_PAULO;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009974' });

beforeAll(async () => {
  context = await createTestContext({ now: () => clock });
  ownerToken = await context.loginAsOwner();
}, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function saveContact(body: Record<string, unknown>) {
  return context.request({ method: 'PUT', path: '/v1/bot/on-call', token: ownerToken, body });
}

async function hostChat(): Promise<ReturnType<typeof openChat>> {
  const chat = openChat();
  const { reservationsService } = context.application.services;
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const created = await reservationsService.create({
    tenantId: tenant?.id ?? '', channel: 'whatsapp',
    input: { kind: 'lodging', packageId: null, guestName: 'Rita Alves', guestPhone: `+${chat.phone}`, guestEmail: null, checkIn: '2026-12-06', checkOut: '2026-12-08', guests: 2, notes: '' },
  });
  await database.update(reservations).set({ status: 'confirmed' }).where(eq(reservations.id, created.id));
  return chat;
}

describe('the on-call contact setting', () => {
  test('is validated as a Brazilian number with area code and saved masked-free', async () => {
    expect((await saveContact({ isEnabled: true, phone: '123' })).status).toBe(400);
    const saved = await saveContact({ isEnabled: true, phone: '(11) 90000-0000', label: 'o gerente de plantão' });
    expect(saved.status).toBe(200);
    expect(dataOf<{ phone: string; isEnabled: boolean; label: string }>(saved.body)).toEqual({ isEnabled: true, phone: FICTITIOUS_ON_CALL, label: 'o gerente de plantão' });
  });
});

describe('a hosted guest asks for a person outside business hours', () => {
  test('gets the on-call contact as a WhatsApp button, then the calm handoff, and the team is alerted by e-mail', async () => {
    const chat = await hostChat();
    await chat.text('oi');
    const replies = await chat.text('quero falar com uma pessoa');
    const link = replies.find((message) => message.kind === 'cta_url');
    expect(link?.link?.url).toBe(`https://wa.me/55${FICTITIOUS_ON_CALL}`);
    expect(link?.body).toContain('o gerente de plantão');
    expect(bodiesOf(replies)).toContain('Anotei seu pedido para falar com a equipe');
    await settleMail();
    expect((await listOutbox()).some((mail) => mail.subject.includes('hóspede pediu a equipe fora do horário'))).toBe(true);
  });

  test('a guest without a stay, or in business hours, gets no contact', async () => {
    const stranger = openChat();
    await stranger.text('oi');
    expect((await stranger.text('quero falar com uma pessoa')).some((message) => message.kind === 'cta_url')).toBe(false);
    clock = MONDAY_10_AM_SAO_PAULO;
    const host = await hostChat();
    await host.text('oi');
    expect((await host.text('atendente')).some((message) => message.kind === 'cta_url')).toBe(false);
    clock = SUNDAY_10_PM_SAO_PAULO;
  });

  test('switched off, the robot only says the team answers at the next opening', async () => {
    await saveContact({ isEnabled: false, phone: FICTITIOUS_ON_CALL });
    const chat = await hostChat();
    await chat.text('oi');
    const replies = await chat.text('atendente');
    expect(replies.some((message) => message.kind === 'cta_url')).toBe(false);
    expect(bodiesOf(replies)).toContain('Nosso time responde');
  });
});
