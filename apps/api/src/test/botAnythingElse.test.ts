// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SUNDAY_10_PM_SAO_PAULO = new Date('2026-12-07T01:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let clock = MONDAY_10_AM_SAO_PAULO;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009920' });

beforeAll(async () => { context = await createTestContext({ now: () => clock }); }, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('anything else prompt', () => {
  test('offers menu, team and "Não, obrigado" after an answer, FAQ stays reachable by keyword', async () => {
    const chat = openChat();
    await chat.text('oi');
    const replies = await chat.text('tem estacionamento?');
    expect(optionIdsOf(replies.at(-1))).toEqual(['menu', 'human', 'thanks']);
    expect(replies.at(-1)?.options.map((option) => option.title)).toEqual(['📋 Ver menu', '🙋 Chamar a equipe', '👋 Não, obrigado']);
  });

  test('"Não, obrigado" says a warm goodbye with the schedule and ends the conversation', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.text('tem estacionamento?');
    const goodbye = await chat.tap('thanks');
    expect(bodiesOf(goodbye)).toContain('Foi um prazer, Maria!');
    expect(bodiesOf(goodbye)).toContain('atende 24 horas');
    expect(bodiesOf(goodbye)).toContain('Estamos atendendo agora 🟢');
    const afterwards = await chat.text('oi');
    expect(bodiesOf(afterwards)).toContain('Que bom te ver de novo');
  });
});

describe('business hours in messages', () => {
  test('the greeting is simple and friendly: no business-hours lines, in or out of hours', async () => {
    for (const moment of [MONDAY_10_AM_SAO_PAULO, SUNDAY_10_PM_SAO_PAULO]) {
      clock = moment;
      const welcome = bodiesOf(await openChat().text('oi'));
      expect(welcome).toContain('24 horas');
      expect(welcome).not.toContain('Equipe:');
      expect(welcome).not.toContain('fora do horário');
      expect(welcome).not.toMatch(/Seg a s/);
    }
    clock = MONDAY_10_AM_SAO_PAULO;
  });

  test('asking for a person out of hours (a sentence, not only the word) gets the calm return notice from the saved hours', async () => {
    clock = SUNDAY_10_PM_SAO_PAULO;
    const chat = openChat();
    await chat.text('oi');
    const handoff = bodiesOf(await chat.text('queria falar com uma pessoa por favor'));
    expect(handoff).toContain('Anotei seu pedido para falar com a equipe');
    expect(handoff).toMatch(/Nosso time responde de segunda a sexta, das \d+h às \d+h\./);
    expect(handoff).toMatch(/Como hoje é domingo, retornamos amanhã às \d+h\./);
    expect(handoff).toContain('posso te ajudar por aqui');
    expect(handoff).not.toContain('Agora estamos fora do horário');
    clock = MONDAY_10_AM_SAO_PAULO;
  });

  test('the FAQ "horário" answer fills the variables', async () => {
    clock = MONDAY_10_AM_SAO_PAULO;
    const chat = openChat();
    await chat.text('oi');
    const answer = bodiesOf(await chat.text('qual o horário de atendimento?'));
    expect(answer).toContain('24 horas');
    expect(answer).toContain('Estamos atendendo agora 🟢');
    expect(answer).not.toContain('{{');
  });
});
