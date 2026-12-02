// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { describeAges, parseChildAges, parseChildrenCount } from '@/modules/whatsapp/flows/childAges';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let smallPackageId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009935' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const created = await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Cabana mini party', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 97, isPaused: false,
  } });
  smallPackageId = created.id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function reachChildrenQuestion(chat: BotChat, adults = '2') {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  await chat.tap('lodging', 'button');
  await chat.tap(smallPackageId, 'list');
  await chat.text('12/12');
  await chat.text('14/12');
  return chat.text(adults);
}

describe('parsing', () => {
  test('children count: a number, "nenhuma", "uma", "duas", "não"; nonsense is undefined', () => {
    expect([parseChildrenCount('0'), parseChildrenCount('Nenhuma'), parseChildrenCount('não'), parseChildrenCount('2'), parseChildrenCount('uma criança'), parseChildrenCount('duas')]).toEqual([0, 0, 0, 2, 1, 2]);
    expect(parseChildrenCount('muitas')).toBeUndefined();
  });

  test('ages: "6 e 9", "6, 9", months count as 0, "bebê", and the wrong count or an age over 17 is refused', () => {
    expect(parseChildAges({ text: '6 e 9', expected: 2 })).toEqual({ isValid: true, ages: [6, 9], months: [null, null] });
    expect(parseChildAges({ text: 'Uma de 6, outra de 9 anos', expected: 2 })).toEqual({ isValid: true, ages: [6, 9], months: [null, null] });
    expect(parseChildAges({ text: '8 meses e 3 anos', expected: 2 })).toEqual({ isValid: true, ages: [0, 3], months: [8, null] });
    expect(parseChildAges({ text: 'bebê', expected: 1 })).toEqual({ isValid: true, ages: [0], months: [null] });
    expect(parseChildAges({ text: '14 meses', expected: 1 })).toEqual({ isValid: true, ages: [1], months: [null] });
    expect(parseChildAges({ text: '1 mes', expected: 1 })).toEqual({ isValid: true, ages: [0], months: [1] });
    expect(parseChildAges({ text: '6', expected: 2 })).toEqual({ isValid: false, reason: 'count' });
    expect(parseChildAges({ text: '6 e 18', expected: 2 })).toEqual({ isValid: false, reason: 'range' });
    expect(describeAges([6, 9])).toBe('6 e 9 anos');
    expect(describeAges([1])).toBe('1 ano');
    expect(describeAges([0])).toBe('menos de 1 ano');
    expect(describeAges([0, 3])).toBe('menos de 1 ano e 3 anos');
    expect(describeAges([0], [8])).toBe('8 meses');
  });
});

describe('"E crianças?" after the adults', () => {
  test('a list with "Nenhuma" first, limited by the capacity left after the adults', async () => {
    const question = (await reachChildrenQuestion(openChat())).at(-1);
    expect(['buttons', 'list']).toContain(question?.kind ?? '');
    expect(optionIdsOf(question)).toEqual(['0', '1', '2']);
    expect(question?.options.map((option) => option.title)).toEqual(['Nenhuma', '1 criança', '2 crianças']);
  });

  test('more children than the capacity left is refused with how many fit', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat, '3');
    expect(bodiesOf(await chat.text('3'))).toContain('cabem mais 1 crianças');
  });

  test('with children the ages come in one message, tolerant, and the summary says "2 adultos · 2 crianças (6 e 9 anos)"', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    expect(bodiesOf(await chat.tap('2', 'list'))).toContain('Quais as idades');
    expect(bodiesOf(await chat.text('6'))).toContain('Preciso de 2 idade');
    const accepted = await chat.text('uma de 6 e outra de 9');
    expect(bodiesOf(accepted)).toContain('Anotei: 6 e 9 anos');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    expect(bodiesOf(await chat.tap('skip', 'button'))).toContain('especial');
    expect(bodiesOf(await chat.tap('no', 'list'))).toContain('2 adultos · 2 crianças (6 e 9 anos)');
  });

  test('confirming stores adults, children, ages and the total in the reservation', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    await chat.tap('1', 'list');
    await chat.text('7 anos');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    await chat.tap('no', 'list');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ channel: 'whatsapp', guests: 3, adults: 2, children: 1, childrenAges: [7], childrenMonths: [null], cribsNeeded: 0, occasionKind: null });
  });

  test('"Nenhuma" goes straight on, without asking ages', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    const replies = await chat.tap('0', 'list');
    expect(bodiesOf(replies)).not.toContain('idades');
    expect(bodiesOf(replies)).toContain('nome');
  });
});

describe('babies: months and the crib', () => {
  test('"8 meses" is a baby of 8 months and the bot asks about the crib; "Sim" stores one crib', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    await chat.tap('1', 'list');
    const accepted = await chat.text('8 meses');
    expect(bodiesOf(accepted)).toContain('Anotei: 8 meses');
    expect(bodiesOf(accepted)).toContain('berço para o bebê');
    await chat.tap('yes', 'button');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    expect(bodiesOf(await chat.tap('no', 'list'))).toContain('2 adultos · 1 bebê (8 meses) · berço: sim');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ children: 1, childrenAges: [0], childrenMonths: [8], cribsNeeded: 1 });
  });

  test('"bebê" alone is age 0 without months; "Não" stores no crib', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    await chat.tap('1', 'list');
    expect(bodiesOf(await chat.text('bebê'))).toContain('berço');
    await chat.tap('no', 'button');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    expect(bodiesOf(await chat.tap('no', 'list'))).toContain('1 bebê (menos de 1 ano) · berço: não');
  });

  test('an older child is not a baby: no crib question', async () => {
    const chat = openChat();
    await reachChildrenQuestion(chat);
    await chat.tap('1', 'list');
    const replies = await chat.text('5');
    expect(bodiesOf(replies)).not.toContain('berço');
    expect(bodiesOf(replies)).toContain('nome');
  });
});

describe('the optional "celebrating something?" question', () => {
  async function reachOccasion(chat: BotChat) {
    await reachChildrenQuestion(chat);
    await chat.tap('0', 'list');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    return chat.tap('skip', 'button');
  }

  // The company pack ships an occasion add-on: when the bot offers it, the answer here is "Não, obrigado".
  async function declineAddons(chat: BotChat, replies: Awaited<ReturnType<BotChat['text']>>) {
    return bodiesOf(replies).includes('opcionais') ? chat.tap('none', 'list') : replies;
  }

  test('Aniversário asks whose and is stored with the name', async () => {
    const chat = openChat();
    expect(bodiesOf(await reachOccasion(chat))).toContain('Estão comemorando algo especial');
    expect(bodiesOf(await chat.tap('birthday', 'list'))).toContain('De quem é o aniversário');
    await declineAddons(chat, await chat.text('Ana'));
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ occasionKind: 'birthday', occasionNote: 'Ana' });
  });

  test('Lua de mel needs no more questions; Outro asks the text', async () => {
    const honeymoon = openChat();
    await reachOccasion(honeymoon);
    expect(bodiesOf(await declineAddons(honeymoon, await honeymoon.tap('honeymoon', 'list')))).toContain('Resumo');
    await honeymoon.tap('confirm', 'button');
    const [first] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(first).toMatchObject({ occasionKind: 'honeymoon', occasionNote: null });
    const other = openChat();
    await reachOccasion(other);
    expect(bodiesOf(await other.tap('other', 'list'))).toContain('Qual é a ocasião');
    await other.text('bodas de prata');
    await other.tap('confirm', 'button');
    const [second] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(second).toMatchObject({ occasionKind: 'other', occasionNote: 'bodas de prata' });
  });

  test('"Não" stores nothing, and the bot never asks gender', async () => {
    const chat = openChat();
    const asked = await reachOccasion(chat);
    expect(bodiesOf(asked).toLowerCase()).not.toMatch(/gênero|genero|feminino|masculino/);
    await chat.tap('no', 'list');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ occasionKind: null, occasionNote: null, bookerGender: null });
  });
});
