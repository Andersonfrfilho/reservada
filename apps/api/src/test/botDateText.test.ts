// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { dateTextToSlashForm } from '@/shared/time/dateText';

import { bodiesOf, createChatOpener, reachArrivalQuestion } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

describe('a date written with the month name', () => {
  test.each([
    ['03 de Janeiro', '03/01'], ['3 de janeiro', '03/01'], ['dia 3 de jan', '03/01'], ['3 de janeiro de 2027', '03/01/2027'], ['25 de Março', '25/03'],
    ['1º de maio', '01/05'], ['January 3rd', '03/01'], ['3 of March 2027', '03/03/2027'], ['Dec 25', '25/12'], ['3 de enero', '03/01'], ['el 5 de diciembre del 2027', '05/12/2027'],
    ['1月3日', '03/01'], ['2027年1月3日', '03/01/2027'],
    ['03/01', undefined], ['3/1/2027', undefined], ['hoje', undefined], ['quero 3 de janeiro para dois', undefined], ['quero reservar', undefined],
  ])('%s → %s', (text, expected) => {
    expect(dateTextToSlashForm(text)).toBe(expected);
  });
});

let context: TestContext;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009972' });

beforeAll(async () => { context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO }); }, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('the bot understands the date answers', () => {
  test.each([
    ['03 de Janeiro', 'domingo, 03/01'], ['3 de janeiro', 'domingo, 03/01'], ['03/01', 'domingo, 03/01'], ['3/1/2027', 'domingo, 03/01'], ['dia 3 de jan', 'domingo, 03/01'],
  ])('check-in "%s" is confirmed as the next 3 of January', async (answer, expected) => {
    const chat = openChat();
    await chat.text('oi');
    await reachArrivalQuestion(chat);
    expect(bodiesOf(await chat.text(answer))).toContain(expected);
  });

  test('a day already past this year rolls to the next occurrence', async () => {
    const chat = openChat();
    await chat.text('oi');
    await reachArrivalQuestion(chat);
    expect(bodiesOf(await chat.text('5 de março'))).toContain('05/03');
  });
});
