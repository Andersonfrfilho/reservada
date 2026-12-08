// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf, reachArrivalQuestion, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const LIST_LIMITS = { rows: 10, rowTitle: 24, rowDescription: 72 };

setDefaultTimeout(30_000);

let context: TestContext;
let smallPackageId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009930' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const created = await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Cabana mini', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 98, isPaused: false,
  } });
  smallPackageId = created.id;
  await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Casa grande', priceCents: 90_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 30 hóspedes', notes: '', position: 99, isPaused: false,
  } });
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function reachPeopleQuestion(chat: BotChat): Promise<SentMessage> {
  await chat.text('oi');
  await reachArrivalQuestion(chat);
  await chat.text('12/12');
  const replies = await chat.text('14/12');
  const question = replies.at(-1);
  if (!question) throw new Error('no people question');
  return question;
}

describe('"Quantos adultos vêm?" as a list', () => {
  test('offers 1 to 6, 7 to 10 and more than 10 within the WhatsApp list limits', async () => {
    const question = await reachPeopleQuestion(openChat());
    expect(question.kind).toBe('list');
    expect(optionIdsOf(question)).toEqual(['1', '2', '3', '4', '5', '6', 'range_7_10', 'more_than_10']);
    expect(question.options.map((option) => option.title).slice(0, 2)).toEqual(['1 adulto', '2 adultos']);
    expect(question.options.length).toBeLessThanOrEqual(LIST_LIMITS.rows);
    for (const option of question.options) expect(Array.from(option.title).length).toBeLessThanOrEqual(LIST_LIMITS.rowTitle);
  });

  test('a tapped shortcut moves on to the next question', async () => {
    const chat = openChat();
    await reachPeopleQuestion(chat);
    expect(bodiesOf(await chat.tap('3', 'list'))).toContain('crianças');
    expect(bodiesOf(await chat.tap('0', 'list'))).toContain('Em nome de quem');
  });

  test('a typed number still works', async () => {
    const chat = openChat();
    await reachPeopleQuestion(chat);
    expect(bodiesOf(await chat.text('4'))).toContain('crianças');
  });

  test('"7 a 10" and "Mais de 10" ask the exact number and keep it within their range', async () => {
    const range = openChat();
    await reachPeopleQuestion(range);
    expect(bodiesOf(await range.tap('range_7_10', 'list'))).toContain('de 7 a 10');
    expect(bodiesOf(await range.text('12'))).toContain('Pode me mandar só o número');
    expect(bodiesOf(await range.text('8'))).toContain('crianças');
    expect(bodiesOf(await range.text('0'))).toContain('Em nome de quem');

    const more = openChat();
    await reachPeopleQuestion(more);
    expect(bodiesOf(await more.tap('more_than_10', 'list'))).toContain('a partir de 11');
    expect(bodiesOf(await more.text('15'))).toContain('crianças');
    expect(bodiesOf(await more.text('nenhuma'))).toContain('Em nome de quem');
  });

  test('a typed 8 is 8 people, not the eighth row', async () => {
    const chat = openChat();
    await reachPeopleQuestion(chat);
    expect(bodiesOf(await chat.text('8'))).toContain('crianças');
  });

  test('nonsense is refused with the number text; three in a row call the team', async () => {
    const chat = openChat();
    await reachPeopleQuestion(chat);
    expect(bodiesOf(await chat.text('muitas'))).toContain('Pode me mandar só o número');
    expect(bodiesOf(await chat.text('xyz'))).toContain('Pode me mandar só o número');
    expect(bodiesOf(await chat.text('abc'))).toContain('equipe');
  });

  test('with a package chosen the list stops at its capacity and a bigger typed number is refused', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging', 'button');
    await chat.tap(smallPackageId, 'list');
    await chat.text('12/12');
    const replies = await chat.text('14/12');
    expect(optionIdsOf(replies.at(-1))).toEqual(['1', '2', '3', '4']);
    expect(bodiesOf(await chat.text('9'))).toContain('comporta até 4');
  });

  test('the order flow asks the people with the same list', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    const replies = await chat.text('12:30');
    expect(optionIdsOf(replies.at(-1))).toEqual(['1', '2', '3', '4', '5', '6', 'range_7_10', 'more_than_10']);
  });
});

describe('order people limit', () => {
  test('more than 200 people in the advance order is refused', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    await chat.text('12:30');
    expect(bodiesOf(await chat.text('201'))).toContain('Pode me mandar só o número');
  });
});
