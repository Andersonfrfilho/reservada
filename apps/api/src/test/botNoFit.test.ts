// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { bodiesOf, createChatOpener, reachArrivalQuestion } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

// Sunday 10 a.m. in São Paulo; dates typed as DD/MM land right after it.
const NOW = new Date('2040-12-16T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009972' });

beforeAll(async () => { context = await createTestContext({ now: () => NOW }); }, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('lodging search for a group no package takes', () => {
  test('the departure can be just the day, a group too big names the largest free package, and "Não" ends politely', async () => {
    const stay = openChat();
    await stay.text('oi');
    await reachArrivalQuestion(stay);
    await stay.text('22/12');
    expect(bodiesOf(await stay.text('24'))).toContain('24/12/2040');
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('event_packages', 'list');
    await chat.text('22/12/2040');
    await chat.text('300');
    const none = bodiesOf(await chat.text('0'));
    expect(none).toContain('comporte esse número de pessoas');
    const answer = bodiesOf(await chat.text('Não'));
    expect(answer).not.toContain('não entendi');
    expect(answer).toContain('Foi um prazer');
  });
});
