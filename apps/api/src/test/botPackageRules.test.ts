// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let weekendChaletId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009951' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  weekendChaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé fim de semana fixo', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 4 pessoas',
    notes: '', position: 98, isPaused: false,
    details: parsePackageDetails({
      booking: { startWeekdays: [5], nights: 2, checkInTime: '14:00', checkOutTime: '11:00', maxGuests: 4 },
      pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }, { key: 'casal-com-pet', label: 'Casal com pet', priceCents: 225_000 }] },
    }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('package rules in the bot (spec 006)', () => {
  test('the list only offers the package for a start day it takes, and its card shows times and profile prices', async () => {
    const thursday = openChat();
    await thursday.text('oi');
    await thursday.tap('lodging_packages', 'list');
    await thursday.text('10/12');
    await thursday.text('12/12');
    await thursday.tap('2', 'list');
    const onThursday = await thursday.tap('0', 'list');
    expect(optionIdsOf(lastOf(onThursday))).not.toContain(weekendChaletId);

    const friday = openChat();
    await friday.text('oi');
    await friday.tap('lodging_packages', 'list');
    await friday.text('11/12');
    await friday.text('12/12');
    await friday.tap('2', 'list');
    const onFriday = await friday.tap('0', 'list');
    expect(optionIdsOf(lastOf(onFriday))).toContain(weekendChaletId);
    const card = bodiesOf(await friday.tap(weekendChaletId, 'list'));
    expect(card).toContain('a partir de R$ 2.100,00');
    expect(card).toContain('🕒 Sexta 14h → domingo 11h');
    expect(card).toContain('• Casal com pet: R$ 2.250,00');
  });

  test('dates no package takes get the reason and the next free dates, not a group-size refusal', async () => {
    // Only the weekend chalet stays on offer, so a Thursday arrival fits nothing.
    const service = new PackagesService(createReservadaCatalogModule(database));
    const [tenant] = await database.select({ id: tenants.id }).from(tenants);
    const tenantId = tenant?.id ?? '';
    const others = (await service.list({ tenantId, onlyActive: true, category: 'lodging' })).filter((item) => item.id !== weekendChaletId);
    await Promise.all(others.map((item) => service.update({ tenantId, packageId: item.id, changes: { isPaused: true } })));
    let reply: SentMessage[];
    try {
      const chat = openChat();
      await chat.text('oi');
      await chat.tap('lodging_packages', 'list');
      await chat.text('10/12');
      await chat.text('12/12');
      await chat.tap('2', 'list');
      reply = await chat.tap('0', 'list');
    } finally {
      await Promise.all(others.map((item) => service.update({ tenantId, packageId: item.id, changes: { isPaused: false } })));
    }
    const text = bodiesOf(reply);
    expect(text).not.toContain('comporte esse número de pessoas');
    expect(text).toContain('Nessas datas não conseguimos receber você');
    expect(text).toContain('A próxima opção livre é');
    expect(optionIdsOf(lastOf(reply))).toContain('dates');
  });

  test('reserving asks the profile, snaps the departure to Sunday and records the profile with its estimate', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    await chat.text('11/12');
    await chat.text('12/12');
    await chat.tap('2', 'list');
    await chat.tap('0', 'list');
    await chat.tap(weekendChaletId, 'list');
    const question = await chat.tap('reserve');
    expect(optionIdsOf(lastOf(question))).toEqual(['casal', 'casal-com-pet']);
    await chat.tap('casal-com-pet', 'list');
    await chat.tap('profile');
    await chat.tap('skip');
    await chat.tap('skip');
    const summary = bodiesOf(await chat.tap('no'));
    expect(summary).toContain('Saída: domingo, 13/12/2026\n2 noites\n🕒 Sexta 14h → domingo 11h');
    expect(summary).toContain('*💰 Valor*\nCasal com pet: *R$ 2.250,00*');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, weekendChaletId));
    expect(row).toMatchObject({ checkIn: '2026-12-11', checkOut: '2026-12-13', priceOptionKey: 'casal-com-pet', estimatedPriceCents: 225_000 });
  });

  test('in the reservation request, a start day the chosen package does not take is refused with the allowed day', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap(weekendChaletId, 'list');
    const refused = bodiesOf(await chat.text('10/12'));
    expect(refused).toContain('Esse pacote começa só em: sexta');
  });
});
