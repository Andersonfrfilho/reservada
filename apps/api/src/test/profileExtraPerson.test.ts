// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { describeProfileExtras, estimatePrice, quoteProfile } from '@/shared/booking/packageBookingRules';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FRIDAY = '2026-12-11';
const SUNDAY = '2026-12-13';

setDefaultTimeout(30_000);

const range = (min: number, max: number) => ({ min, max });
const PROFILES = [
  { key: 'casal', label: 'Casal', priceCents: 210_000, match: { adults: range(2, 2), children: range(0, 0) } },
  { key: 'casal-com-pet', label: 'Casal com pet', priceCents: 225_000, match: { adults: range(2, 2), children: range(0, 0), requiresPet: true } },
  { key: 'casal-criancas', label: 'Casal + até 2 crianças', priceCents: 245_000, match: { adults: range(2, 2), children: range(1, 2) } },
  { key: 'casal-1-adulto', label: 'Casal + 1 adulto', priceCents: 255_000, match: { adults: range(3, 3), children: range(0, 0) } },
  { key: 'casal-2-adultos', label: 'Casal + 2 adultos', priceCents: 265_000, match: { adults: range(4, 4), children: range(0, 0) } },
];
const EXTRA = { adultCents: 30_000, childCents: 20_000, babyCents: 5_000, basedOn: 'nearest-smaller' };

function pricingOf(extraPerson?: typeof EXTRA) {
  return parsePackageDetails({ pricing: { mode: 'profile', profiles: PROFILES, ...(extraPerson ? { extraPerson } : {}) } }).pricing;
}

describe('extra person pricing on automatic profiles (pure)', () => {
  const withExtras = pricingOf(EXTRA);

  test('a party a profile takes keeps the profile price with no extras', () => {
    expect(quoteProfile({ pricing: withExtras, party: { adults: 3, children: 0 } })).toMatchObject({ extraCents: 0, extraAdults: 0, extraChildren: 0 });
  });

  test('3 adults and 1 child: the nearest smaller profile (3 adults) plus one child', () => {
    const quote = quoteProfile({ pricing: withExtras, party: { adults: 3, children: 1 } });
    expect(quote).toMatchObject({ profile: { key: 'casal-1-adulto' }, extraAdults: 0, extraChildren: 1, extraCents: 20_000 });
    expect(describeProfileExtras({ quote: quote! })).toBe('+ 1 criança extra');
  });

  test('beyond the biggest profile: its price plus adults, and a baby has its own price', () => {
    expect(quoteProfile({ pricing: withExtras, party: { adults: 5, children: 0 } })).toMatchObject({ profile: { key: 'casal-2-adultos' }, extraAdults: 1, extraCents: 30_000 });
    expect(quoteProfile({ pricing: withExtras, party: { adults: 4, children: 2, babies: 1 } })).toMatchObject({ extraChildren: 1, extraBabies: 1, extraCents: 25_000 });
  });

  test('without the rule a party no profile takes has no quote, and one adult is below every profile', () => {
    expect(quoteProfile({ pricing: pricingOf(), party: { adults: 3, children: 1 } })).toBeUndefined();
    expect(quoteProfile({ pricing: withExtras, party: { adults: 1, children: 0 } })).toBeUndefined();
  });

  test('the extras are added to the profile price and the label says so', () => {
    const quote = quoteProfile({ pricing: withExtras, party: { adults: 3, children: 1 } })!;
    const estimate = estimatePrice({
      pricing: withExtras, kind: 'lodging', checkIn: FRIDAY, checkOut: SUNDAY, optionKey: quote.profile.key, extraCents: quote.extraCents, extraNote: describeProfileExtras({ quote }),
    });
    expect(estimate).toMatchObject({ totalCents: 275_000, optionLabel: 'Casal + 1 adulto + 1 criança extra' });
  });

  test('the package refuses extras on manual profiles', () => {
    expect(() => parsePackageDetails({ pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 1 }], extraPerson: EXTRA } })).toThrow();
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
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, maxGuests: 6 }, pricing: { mode: 'profile', profiles: PROFILES, extraPerson: EXTRA } }),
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
  test('3 adults and 1 child: profile plus one child, with the label and the total', async () => {
    const response = await reserve({ adults: 3, children: 1 });
    expect(response.status).toBe(201);
    expect(dataOf<{ priceOptionLabel: string; estimatedPriceCents: number }>(response.body)).toMatchObject({ priceOptionLabel: 'Casal + 1 adulto + 1 criança extra', estimatedPriceCents: 275_000 });
  });

  test('over the package limit is still refused', async () => {
    const response = await reserve({ adults: 6, children: 1 });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('até 6 pessoas');
  });
});

describe('the bot quotes it too', () => {
  test('3 adults and 1 child reach the summary with the extra child, not the "fale com a equipe" path', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging', 'button');
    await chat.tap(chaletId, 'list');
    await chat.text('11/12');
    await chat.text('3');
    const afterChildren = await chat.tap('1', 'list');
    expect(bodiesOf(afterChildren)).not.toContain('fale com a equipe');
    await chat.text('7 anos');
    await chat.tap('profile', 'button');
    await chat.tap('skip', 'button');
    const summary = bodiesOf(await chat.tap('no', 'list'));
    expect(summary).toContain('Casal + 1 adulto + 1 criança extra: *R$ 2.750,00*');
  });
});
