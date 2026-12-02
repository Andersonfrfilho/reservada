// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FRIDAY = '2026-12-11';
const SUNDAY = '2026-12-13';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let chaletId = '';
let phoneCounter = 0;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009961' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

const range = (min: number, max: number) => ({ min, max });
const PROFILES = [
  { key: 'casal', label: 'Casal', priceCents: 210_000, match: { adults: range(2, 2), children: range(0, 0) } },
  { key: 'casal-com-pet', label: 'Casal com pet', priceCents: 225_000, match: { adults: range(2, 2), children: range(0, 0), requiresPet: true } },
  { key: 'casal-criancas', label: 'Casal + até 2 crianças', priceCents: 245_000, match: { adults: range(2, 2), children: range(1, 2) } },
  { key: 'casal-1-adulto', label: 'Casal + 1 adulto', priceCents: 255_000, match: { adults: range(3, 3), children: range(0, 0) } },
  { key: 'casal-2-adultos', label: 'Casal + 2 adultos', priceCents: 265_000, match: { adults: range(4, 4), children: range(0, 0) } },
];

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  chaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé por composição', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 4 pessoas',
    notes: '', position: 96, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2 }, pricing: { mode: 'profile', profiles: PROFILES } }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function reserve(party: { readonly adults: number; readonly children: number; readonly hasPet?: boolean; readonly priceOptionKey?: string }) {
  phoneCounter += 1;
  return context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: {
      kind: 'lodging', packageId: chaletId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097788${String(phoneCounter).padStart(4, '0')}`,
      checkIn: FRIDAY, checkOut: SUNDAY, notes: '', adults: party.adults, children: party.children,
      ...(party.children > 0 ? { childrenAges: Array.from({ length: party.children }, () => 6) } : {}),
      ...(party.hasPet === undefined ? {} : { hasPet: party.hasPet }), ...(party.priceOptionKey ? { priceOptionKey: party.priceOptionKey } : {}),
    },
  });
}

describe('the server recomputes the profile from the party', () => {
  test.each([
    [{ adults: 2, children: 0 }, 'Casal', 210_000],
    [{ adults: 2, children: 0, hasPet: true }, 'Casal com pet', 225_000],
    [{ adults: 2, children: 2 }, 'Casal + até 2 crianças', 245_000],
    [{ adults: 3, children: 0 }, 'Casal + 1 adulto', 255_000],
    [{ adults: 4, children: 0 }, 'Casal + 2 adultos', 265_000],
  ])('%j → %s', async (party, label, cents) => {
    const response = await reserve(party);
    expect(response.status).toBe(201);
    expect(dataOf<{ priceOptionLabel: string; estimatedPriceCents: number }>(response.body)).toMatchObject({ priceOptionLabel: label, estimatedPriceCents: cents });
  });

  test('a client-sent profile never wins over the party', async () => {
    const response = await reserve({ adults: 2, children: 0, priceOptionKey: 'casal-2-adultos' });
    expect(dataOf<{ priceOptionLabel: string }>(response.body).priceOptionLabel).toBe('Casal');
  });

  test('a pet on a party that cannot take one is ignored', async () => {
    const response = await reserve({ adults: 3, children: 0, hasPet: true });
    expect(dataOf<{ priceOptionLabel: string }>(response.body).priceOptionLabel).toBe('Casal + 1 adulto');
  });

  test('a composition no profile takes is refused with the message, and over the limit too', async () => {
    const noMatch = await reserve({ adults: 3, children: 1 });
    expect(noMatch.status).toBe(400);
    expect(JSON.stringify(noMatch.body)).toContain('Para essa composição, fale com a equipe');
    expect((await reserve({ adults: 1, children: 0 })).status).toBe(400);
    const tooMany = await reserve({ adults: 5, children: 0 });
    expect(tooMany.status).toBe(400);
    expect(JSON.stringify(tooMany.body)).toContain('até 4 pessoas');
  });
});

async function reachPartyQuestion(chat: ReturnType<typeof openChat>): Promise<void> {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  await chat.tap('lodging', 'button');
  await chat.tap(chaletId, 'list');
  await chat.text('11/12');
}

describe('the bot picks the profile from the adults and children', () => {
  test('a couple is asked about a pet, answers yes and gets the pet price', async () => {
    const chat = openChat();
    await reachPartyQuestion(chat);
    await chat.text('2');
    const pet = await chat.tap('0', 'list');
    expect(bodiesOf(pet)).toContain('Vão levar pet?');
    expect(optionIdsOf(lastOf(pet))).toEqual(['yes', 'no']);
    await chat.tap('yes', 'button');
    await chat.tap('profile', 'button');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    const summary = bodiesOf(await chat.tap('no', 'list'));
    expect(summary).toContain('Casal com pet: *R$ 2.250,00*');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ packageId: chaletId, adults: 2, children: 0, priceOptionKey: 'casal-com-pet', estimatedPriceCents: 225_000 });
  });

  test('three adults skip the pet question and the "Opção" list', async () => {
    const chat = openChat();
    await reachPartyQuestion(chat);
    const next = await chat.text('3');
    const question = optionIdsOf(lastOf(await chat.tap('0', 'list')));
    expect(bodiesOf(next)).not.toContain('Vão levar pet?');
    expect(question).not.toContain('casal');
    await chat.tap('profile', 'button');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    expect(bodiesOf(await chat.tap('no', 'list'))).toContain('Casal + 1 adulto: *R$ 2.550,00*');
  });

  test('a party no profile takes gets the message and can change the people', async () => {
    const chat = openChat();
    await reachPartyQuestion(chat);
    await chat.text('3');
    await chat.tap('1', 'list');
    const refused = await chat.text('7 anos');
    expect(bodiesOf(refused)).toContain('Para essa composição, fale com a equipe');
    expect(optionIdsOf(lastOf(refused))).toEqual(['people', 'staff']);
    const again = await chat.tap('people', 'button');
    expect(bodiesOf(again)).toContain('adultos');
  });
});
