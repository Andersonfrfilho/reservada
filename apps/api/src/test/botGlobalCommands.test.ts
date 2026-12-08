// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundInteractivePayload, buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

// Global commands (sair/cancelar/encerrar/parar, voltar, menu/início, atendente) at the first, middle and last step of every flow.
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FAREWELL = 'Cancelei por aqui';
const TODAY_PLUS = { checkIn: '12/12', checkOut: '14/12', eventDate: '20/12' };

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
  if (message) message.id = `wamid.commands-${messageCounter}`;
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  await context.application.whatsapp.worker.drain();
}

function openChat(): Chat {
  phoneCounter += 1;
  const phone = `55009910000${String(phoneCounter).padStart(2, '0')}`;
  const envelope = { from: phone, profileName: 'Maria Silva', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' };
  async function capture(payload: unknown): Promise<SentMessage[]> {
    const before = context.sent.length;
    await deliver(payload);
    return context.sent.slice(before).filter((message) => message.to === phone);
  }
  return {
    text: (text) => capture(buildInboundTextPayload({ ...envelope, text })),
    tap: (id, kind = 'button') => capture(buildInboundInteractivePayload(kind === 'button' ? { ...envelope, buttonReply: { id, title: id } } : { ...envelope, listReply: { id, title: id } })),
  };
}

const bodies = (messages: readonly SentMessage[]): string => messages.map((message) => message.body).join('\n');
const optionIds = (message: SentMessage | undefined): string[] => (message?.options ?? []).map((option) => option.id);

type FlowEntry = { readonly name: string; readonly start: (chat: Chat) => Promise<void>; readonly middle: readonly string[]; readonly lastStep: (chat: Chat) => Promise<void> };

const FLOWS: readonly FlowEntry[] = [
  {
    name: 'lodging', start: async (chat) => { await chat.text('oi'); await chat.tap('lodging_packages', 'list'); },
    middle: [TODAY_PLUS.checkIn], lastStep: async (chat) => { await chat.text(TODAY_PLUS.checkIn); await chat.text(TODAY_PLUS.checkOut); },
  },
  {
    name: 'events', start: async (chat) => { await chat.text('oi'); await chat.tap('event_packages', 'list'); },
    middle: [TODAY_PLUS.eventDate], lastStep: async (chat) => { await chat.text(TODAY_PLUS.eventDate); },
  },
  {
    name: 'restaurant', start: async (chat) => { await chat.text('oi'); await chat.tap('restaurant_menu', 'list'); },
    middle: [], lastStep: async (chat) => { await chat.text('oi'); },
  },
  {
    name: 'advance order', start: async (chat) => { await chat.text('oi'); await chat.tap('advance_order', 'list'); },
    middle: ['12/12'], lastStep: async (chat) => { await chat.text('12/12'); await chat.text('12:30'); },
  },
  {
    name: 'reservation request', start: async (chat) => { await chat.text('oi'); await chat.tap('reservation_request', 'list'); },
    middle: [], lastStep: async (chat) => { await chat.tap('lodging', 'button'); },
  },
  {
    name: 'FAQ list', start: async (chat) => { await chat.text('oi'); await chat.tap('faq', 'list'); },
    middle: [], lastStep: async (chat) => { await chat.text('oi'); },
  },
];

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
}, 30_000);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('global cancel commands', () => {
  for (const flow of FLOWS) {
    for (const command of ['sair', 'Cancelar', 'ENCERRAR', 'parar']) {
      test(`${flow.name}: "${command}" at the first step says goodbye and forgets what was collected`, async () => {
        const chat = openChat();
        await flow.start(chat);
        expect(bodies(await chat.text(command))).toContain(FAREWELL);
        const afterwards = await chat.text('oi');
        expect(bodies(afterwards)).toContain('Que bom te ver de novo');
        expect(optionIds(afterwards.at(-1))).toContain('lodging_packages');
      });
    }

    test(`${flow.name}: "sair" in the middle and at the last step also says goodbye`, async () => {
      const middle = openChat();
      await flow.start(middle);
      for (const answer of flow.middle) await middle.text(answer);
      expect(bodies(await middle.text('sair'))).toContain(FAREWELL);

      const last = openChat();
      await flow.start(last);
      await flow.lastStep(last);
      expect(bodies(await last.text('cancelar'))).toContain(FAREWELL);
    });

    test(`${flow.name}: "voltar" at the first step shows the main menu and "menu"/"início" always do`, async () => {
      const chat = openChat();
      await flow.start(chat);
      expect(optionIds((await chat.text('voltar')).at(-1))).toContain('lodging_packages');
      await flow.start(chat);
      expect(optionIds((await chat.text('Início')).at(-1))).toContain('lodging_packages');
      await flow.start(chat);
      expect(optionIds((await chat.text('menu')).at(-1))).toContain('lodging_packages');
    });

    test(`${flow.name}: "atendente" and "humano" call the team`, async () => {
      for (const word of ['atendente', 'humano']) {
        const chat = openChat();
        await flow.start(chat);
        expect(bodies(await chat.text(word))).toContain('equipe');
      }
    });
  }

  test('a sentence that merely contains a command does not trigger it', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    const replies = await chat.text('quero sair para jantar dia 10');
    expect(bodies(replies)).not.toContain(FAREWELL);
    const typed = await chat.text('quero voltar dia 20');
    expect(bodies(typed)).not.toContain(FAREWELL);
  });

  test('commands ignore case and accents', async () => {
    for (const word of ['SAIR', 'Sáir', 'cancelár']) {
      const chat = openChat();
      await chat.text('oi');
      const replies = await chat.text(word);
      expect(bodies(replies)).toContain(FAREWELL);
    }
  });
});

describe('global back command', () => {
  test('lodging: "voltar" re-asks the previous question, keeping what came before', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap('none', 'list');
    await chat.text(TODAY_PLUS.checkIn);
    const askedGuests = await chat.text(TODAY_PLUS.checkOut);
    expect(bodies(askedGuests)).toContain('Quantos adultos');
    expect(bodies(await chat.text('voltar'))).toContain('data de saída');
    expect(bodies(await chat.text('15/12'))).toContain('Quantos adultos');
    expect(bodies(await chat.text('voltar'))).toContain('data de saída');
    expect(bodies(await chat.text('voltar'))).toContain('data de entrada');
  });

  test('advance order: "voltar" after the time question re-asks the time and the answer is replaced', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    await chat.text('12:30');
    expect(bodies(await chat.text('voltar'))).toContain('que horas');
    expect(bodies(await chat.text('13:00'))).toContain('pessoas');
  });

  test('"voltar" after "menu" does not return to the abandoned flow', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    await chat.text('menu');
    expect(optionIds((await chat.text('voltar')).at(-1))).toContain('lodging_packages');
  });
});
