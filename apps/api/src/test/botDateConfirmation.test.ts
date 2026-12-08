// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundInteractivePayload, buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

// Every date answer is confirmed back with weekday, holiday or commemorative date and, for stays, the nights.
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let messageCounter = 0;
let phoneCounter = 0;

type Chat = {
  readonly text: (text: string) => Promise<SentMessage[]>;
  readonly tap: (id: string, kind?: 'button' | 'list') => Promise<SentMessage[]>;
};

async function deliver(payload: unknown): Promise<void> {
  const message = (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]?.changes[0]?.value.messages[0];
  messageCounter += 1;
  if (message) message.id = `wamid.dates-${messageCounter}`;
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  await context.application.whatsapp.worker.drain();
}

function openChat(): Chat {
  phoneCounter += 1;
  const phone = `55009920000${String(phoneCounter).padStart(2, '0')}`;
  const envelope = { from: phone, profileName: 'Maria Silva', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' };
  async function capture(payload: unknown): Promise<SentMessage[]> {
    const before = context.sent.length;
    await deliver(payload);
    return context.sent.slice(before).filter((message) => message.to === phone && message.kind !== 'sticker');
  }
  return {
    text: (text) => capture(buildInboundTextPayload({ ...envelope, text })),
    tap: (id, kind = 'button') => capture(buildInboundInteractivePayload(kind === 'button' ? { ...envelope, buttonReply: { id, title: id } } : { ...envelope, listReply: { id, title: id } })),
  };
}

const bodies = (messages: readonly SentMessage[]): string => messages.map((message) => message.body).join('\n');



beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
}, 30_000);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('date confirmations', () => {
  test('lodging: check-in and check-out are confirmed with weekday, holiday and nights', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap('none', 'list');
    const checkIn = bodies(await chat.text('21/04/2027'));
    expect(checkIn).toContain('Entrada na quarta-feira, 21/04/2027 📅');
    expect(checkIn).toContain('É feriado de Tiradentes 🇧🇷');
    const checkOut = bodies(await chat.text('23/04/2027'));
    expect(checkOut).toContain('Saída na sexta-feira, 23/04/2027 📅');
    expect(checkOut).toContain('2 noites, de quarta 21/04 a sexta 23/04');
    expect(checkOut).not.toContain('feriado');
  });

  test('weekend dates use "no sábado" and one night is singular', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap('none', 'list');
    expect(bodies(await chat.text('24/04/2027'))).toContain('Entrada no sábado, 24/04/2027 📅');
    const checkOut = bodies(await chat.text('25/04/2027'));
    expect(checkOut).toContain('Saída no domingo, 25/04/2027 📅');
    expect(checkOut).toContain('1 noite, de sábado 24/04 a domingo 25/04');
  });

  test('event and order dates are confirmed too; Easter-based holidays are computed', async () => {
    const event = openChat();
    await event.text('oi');
    await event.tap('event_packages', 'list');
    const eventReplies = bodies(await event.text('26/03/2027'));
    expect(eventReplies).toContain('Evento na sexta-feira, 26/03/2027 📅');
    expect(eventReplies).toContain('É feriado de Sexta-feira Santa 🇧🇷');

    const order = openChat();
    await order.text('oi');
    await order.tap('advance_order', 'list');
    expect(bodies(await order.text('25/12/2026'))).toContain('Pedido na sexta-feira, 25/12/2026 📅');
  });
});
