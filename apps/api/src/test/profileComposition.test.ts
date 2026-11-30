// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { canAskAboutPet, describePriceLines, estimatePrice, quoteProfile } from '@/shared/booking/packageBookingRules';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FRIDAY = '2026-12-11';
const SUNDAY = '2026-12-13';

setDefaultTimeout(30_000);

// A fixture, not the client's numbers: the 2nd extra adult reading is plain data (10_000 here, 27_500 in the other reading).
const COMPOSITION = {
  baseAdults: 2, baseCents: 210_000, baseLabel: 'Casal',
  extraAdults: [{ cents: 45_000 }, { cents: 10_000 }],
  childRules: [{ whenAdults: 2, upToChildren: 2, flatCents: 35_000 }],
  childEachCents: 7_500, babyCents: 0, petCents: 15_000,
};
const OTHER_READING = { ...COMPOSITION, extraAdults: [{ cents: 45_000 }, { cents: 27_500 }] };

function pricingOf(composition: typeof COMPOSITION = COMPOSITION) {
  return parsePackageDetails({ pricing: { mode: 'profile', composition } }).pricing;
}

const quoteOf = (party: { adults: number; children: number; babies?: number; hasPet?: boolean }, composition = COMPOSITION) =>
  quoteProfile({ pricing: pricingOf(composition), party });
const totalOf = (party: { adults: number; children: number; babies?: number; hasPet?: boolean }, composition = COMPOSITION): number | undefined =>
  quoteOf(party, composition)?.profile.priceCents;

describe('composition pricing (pure)', () => {
  test.each([
    [{ adults: 2, children: 0 }, 210_000],
    [{ adults: 2, children: 1 }, 245_000],
    [{ adults: 2, children: 2 }, 245_000],
    [{ adults: 3, children: 0 }, 255_000],
    [{ adults: 4, children: 0 }, 265_000],
    [{ adults: 3, children: 1 }, 262_500],
    [{ adults: 3, children: 2 }, 270_000],
    [{ adults: 4, children: 1 }, 272_500],
    [{ adults: 2, children: 2, babies: 1 }, 245_000],
    [{ adults: 2, children: 1, hasPet: true }, 260_000],
    [{ adults: 2, children: 0, hasPet: true }, 225_000],
  ])('%j → %d', (party, cents) => {
    expect(totalOf(party)).toBe(cents);
  });

  test('either reading of the 4th adult is only data', () => {
    expect(totalOf({ adults: 4, children: 0 }, OTHER_READING)).toBe(282_500);
    expect(totalOf({ adults: 5, children: 0 }, OTHER_READING)).toBe(310_000);
    expect(totalOf({ adults: 5, children: 0 })).toBe(275_000);
  });

  test('the quote is itemized, in order, and adds up to the total', () => {
    const quote = quoteOf({ adults: 3, children: 2, babies: 1, hasPet: true })!;
    expect(quote.lines).toEqual([
      { label: 'Casal (2 adultos)', cents: 210_000 }, { label: 'Adulto extra', cents: 45_000 }, { label: 'Criança', cents: 7_500 },
      { label: 'Bebê (berço)', cents: 0 }, { label: 'Taxa pet (mimo)', cents: 15_000 },
    ]);
    expect(quote.lines.reduce((sum, line) => sum + line.cents, 0)).toBe(quote.profile.priceCents);
    expect(describePriceLines({ quote: { totalCents: quote.profile.priceCents, lines: quote.lines }, formatMoney: (cents) => `R$ ${cents / 100}` }))
      .toBe('Casal (2 adultos): R$ 2100\nAdulto extra: R$ 450\nCriança: R$ 75\nBebê (berço): R$ 0\nTaxa pet (mimo): R$ 150\nTotal: R$ 2775');
  });

  test('below the base or past an empty list nothing covers the party', () => {
    expect(totalOf({ adults: 1, children: 0 })).toBeUndefined();
    expect(totalOf({ adults: 3, children: 0 }, { ...COMPOSITION, extraAdults: [] })).toBeUndefined();
  });

  test('the pet question exists only when the package prices pets', () => {
    expect(canAskAboutPet({ pricing: pricingOf(), party: { adults: 2, children: 0 } })).toBe(true);
    expect(canAskAboutPet({ pricing: pricingOf({ ...COMPOSITION, petCents: 0 }), party: { adults: 2, children: 0 } })).toBe(false);
  });

  test('the estimate of a stay carries the lines', () => {
    const estimate = estimatePrice({ pricing: pricingOf(), kind: 'lodging', checkIn: FRIDAY, checkOut: SUNDAY, party: { adults: 3, children: 1 } });
    expect(estimate).toMatchObject({ totalCents: 262_500, optionLabel: '3 adultos · 1 criança' });
    expect(estimate?.lines?.map((line) => line.label)).toEqual(['Casal (2 adultos)', 'Adulto extra', 'Criança']);
  });
});

let context: TestContext;
let ownerToken = '';
let chaletId = '';
let phoneCounter = 0;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009962' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  chaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé com extras', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 6 pessoas',
    notes: '', position: 95, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, maxGuests: 6 }, pricing: { mode: 'profile', composition: COMPOSITION } }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function reserve(party: { readonly adults: number; readonly children: number }) {
  phoneCounter += 1;
  return context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: {
      kind: 'lodging', packageId: chaletId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097789${String(phoneCounter).padStart(4, '0')}`,
      checkIn: FRIDAY, checkOut: SUNDAY, notes: '', adults: party.adults, children: party.children,
      ...(party.children > 0 ? { childrenAges: Array.from({ length: party.children }, () => 6) } : {}),
    },
  });
}

describe('the server prices a party no profile takes', () => {
  test('3 adults and 1 child: the composition total, with the label', async () => {
    const response = await reserve({ adults: 3, children: 1 });
    expect(response.status).toBe(201);
    expect(dataOf<{ priceOptionLabel: string; estimatedPriceCents: number }>(response.body)).toMatchObject({ priceOptionLabel: '3 adultos · 1 criança', estimatedPriceCents: 262_500 });
  });

  test('over the package limit is still refused', async () => {
    const response = await reserve({ adults: 6, children: 1 });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('até 6 pessoas');
  });
});

describe('the bot quotes it too', () => {
  test('3 adults and 1 child reach the summary with the composition total, not the "fale com a equipe" path', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging', 'button');
    await chat.tap(chaletId, 'list');
    await chat.text('11/12');
    await chat.text('3');
    const afterChildren = await chat.tap('1', 'list');
    expect(bodiesOf(afterChildren)).not.toContain('fale com a equipe');
    const petQuestion = bodiesOf(await chat.text('7 anos'));
    expect(petQuestion).toContain('pet');
    await chat.tap('no', 'button');
    await chat.tap('profile', 'button');
    await chat.tap('skip', 'button');
    await chat.tap('skip', 'button');
    const summary = bodiesOf(await chat.tap('no', 'list'));
    expect(summary).toContain('Casal (2 adultos): R$ 2.100,00\nAdulto extra: R$ 450,00\nCriança: R$ 75,00\n*Total: R$ 2.625,00*');
  });
});

describe('the panel editor saves every composition value through the package rules route', () => {
  test('values saved from the editor come back as typed, and the next booking is priced with them', async () => {
    const edited = { ...COMPOSITION, baseLabel: 'Dupla', baseCents: 200_000, extraAdults: [{ cents: 40_000 }], childEachCents: 9_000, babyCents: 1_000, petCents: 20_000 };
    const saved = await context.request({
      method: 'PUT', path: `/v1/package-rules/${chaletId}`, token: ownerToken,
      body: { details: { booking: { startWeekdays: [5], nights: 2, maxGuests: 6 }, pricing: { mode: 'profile', composition: edited } }, resourceIds: [], holdsCheckoutDay: false },
    });
    expect(saved.status).toBe(204);
    const rules = dataOf<{ packages: { id: string; details: { pricing: { composition: typeof edited } } }[] }>((await context.request({ method: 'GET', path: '/v1/package-rules', token: ownerToken })).body);
    expect(rules.packages.find((item) => item.id === chaletId)?.details.pricing.composition).toMatchObject(edited);
    const response = await reserve({ adults: 3, children: 1 });
    expect(dataOf<{ estimatedPriceCents: number }>(response.body).estimatedPriceCents).toBe(200_000 + 40_000 + 9_000);
  });
});
