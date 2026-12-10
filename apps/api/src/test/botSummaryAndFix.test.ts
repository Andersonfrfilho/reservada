// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let weekendPackageId = '';
let dishId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009950' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const catalog = createReservadaCatalogModule(database);
  const created = await new PackagesService(catalog).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Pacote fim de semana', priceCents: 150_000, priceNote: 'sexta a domingo', includes: 'Café e jantar', capacity: 'até 6 hóspedes',
    notes: 'Entrada às 14h\nPet aceito mediante caução', position: 97, isPaused: false,
  } });
  weekendPackageId = created.id;
  dishId = (await new MenuItemsService(catalog).create({ tenantId: tenant?.id ?? '', input: {
    category: 'Pratos', name: 'Feijoada', description: '', priceCents: 6_000, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null, position: 1,
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function reachSummary(chat: BotChat, params: { readonly checkOut: string }): Promise<SentMessage[]> {
  await chat.text('oi');
  const list = await chat.tap('lodging_packages', 'list');
  expect(optionIdsOf(lastOf(list))).toContain(weekendPackageId);
  await chat.tap(weekendPackageId, 'list');
  await chat.tap('reserve');
  await chat.text('11/12');
  await chat.text(params.checkOut);
  await chat.tap('4', 'list');
  await chat.tap('0', 'list');
  await chat.tap('profile');
  await chat.tap('skip');
  await chat.tap('skip');
  return chat.tap('no');
}

describe('complete summary before sending', () => {
  test('shows the blocks (package, stay, guests, value) and the three buttons', async () => {
    const summary = await reachSummary(openChat(), { checkOut: '13/12' });
    const text = bodiesOf(summary);
    expect(text).toContain('*📦 Pacote*\nPacote fim de semana\nCafé e jantar\n👥 Até 6 hóspedes\n_Entrada às 14h · Pet aceito mediante caução_');
    expect(text).toContain('*📅 Estadia*\nEntrada: sexta-feira, 11/12/2026\nSaída: domingo, 13/12/2026\n2 noites');
    expect(text).toContain('*💰 Valor*\nA partir de *R$ 1.500,00*');
    expect(text).not.toContain('a noite extra');
    expect(lastOf(summary)?.options.map((option) => option.title)).toEqual(['✅ Confirmar', '✏️ Corrigir', '🔁 Ver outras opções', '❌ Cancelar']);
  });

  test('a stay past the package window adds the extra-night note', async () => {
    const summary = await reachSummary(openChat(), { checkOut: '15/12' });
    expect(bodiesOf(summary)).toContain('ℹ️ O pacote vai de sexta a domingo; a noite extra a equipe confirma com você.');
  });

  test('"Corrigir" asks the field, changes it and returns to the summary; nothing is created until Confirmar', async () => {
    const chat = openChat();
    await reachSummary(chat, { checkOut: '13/12' });
    const ask = await chat.tap('fix');
    expect(optionIdsOf(lastOf(ask))).toEqual(['dates', 'people', 'name', 'email', 'package', 'back']);
    const afterPeople = await chat.tap('people', 'list');
    expect(optionIdsOf(lastOf(afterPeople))[0]).toBe('1');
    await chat.tap('2', 'list');
    const peopleBack = await chat.tap('0', 'list');
    expect(bodiesOf(peopleBack)).toContain('*🙋 Hóspedes*\n2 adultos');
    await chat.tap('fix');
    expect(bodiesOf(await chat.tap('name', 'list'))).toContain('Em nome de quem');
    expect(bodiesOf(await chat.text('Joana Souza'))).toContain('Nome: Joana Souza');
    await chat.tap('fix');
    await chat.tap('dates', 'list');
    await chat.text('18/12');
    const changedDates = await chat.text('20/12');
    expect(bodiesOf(changedDates)).toContain('Entrada: sexta-feira, 18/12/2026\nSaída: domingo, 20/12/2026');
    const [before] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(before).toBeUndefined();
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(row).toMatchObject({ guestName: 'Joana Souza', checkIn: '2026-12-18', checkOut: '2026-12-20', guests: 2 });
  });

  test('"Voltar ao resumo" leaves everything as it was and "Cancelar" ends without creating', async () => {
    const chat = openChat();
    await reachSummary(chat, { checkOut: '13/12' });
    await chat.tap('fix');
    expect(bodiesOf(await chat.tap('back', 'list'))).toContain('*Resumo da reserva*');
    await chat.tap('cancel');
    const rows = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(rows).toHaveLength(0);
  });

  test('the order summary has blocks and "Corrigir" can change the people', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    await chat.text('12:30');
    await chat.tap('2', 'list');
    await chat.tap('Pratos', 'list');
    await chat.tap(dishId, 'list');
    await chat.tap('2');
    await chat.tap('finish');
    await chat.tap('skip');
    const summary = await chat.tap('skip');
    expect(bodiesOf(summary)).toContain('*🍽️ Pedido*\n2x Feijoada: R$ 120,00\nTotal: *R$ 120,00*');
    expect(optionIdsOf(lastOf(summary))).toEqual(['confirm', 'fix', 'cancel']);
    await chat.tap('fix');
    await chat.tap('people', 'list');
    expect(bodiesOf(await chat.tap('4', 'list'))).toContain('4 pessoas');
  });
});
