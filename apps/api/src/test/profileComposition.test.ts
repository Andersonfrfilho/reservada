// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { canAskAboutPet, estimatePrice, quoteProfile } from '@/shared/booking/packageBookingRules';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FRIDAY = '2026-12-11';
const SUNDAY = '2026-12-13';

setDefaultTimeout(30_000);

const COMPOSITION = {
  adultsBase: [{ adults: 2, cents: 210_000 }, { adults: 3, cents: 255_000 }, { adults: 4, cents: 265_000 }],
  extraAdultCents: 10_000,
  childRules: [{ whenAdults: 2, upToChildren: 2, flatCents: 35_000 }],
  childEachCents: 7_500, babyCents: 0, petCents: 15_000,
};

function pricingOf() {
  return parsePackageDetails({ pricing: { mode: 'profile', composition: COMPOSITION } }).pricing;
}

const totalOf = (party: { adults: number; children: number; babies?: number; hasPet?: boolean }): number | undefined =>
  quoteProfile({ pricing: pricingOf(), party })?.profile.priceCents;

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

  test('2 adults, 1 child and 1 baby cost the same as 2 adults and 1 child (the baby is free)', () => {
    expect(totalOf({ adults: 2, children: 2, babies: 1 })).toBe(245_000);
  });

  test('past the list the last entry plus each extra adult; without that price, or below the list, nothing covers it', () => {
    expect(totalOf({ adults: 5, children: 0 })).toBe(275_000);
    expect(totalOf({ adults: 1, children: 0 })).toBeUndefined();
    const closed = parsePackageDetails({ pricing: { mode: 'profile', composition: { ...COMPOSITION, extraAdultCents: undefined } } }).pricing;
    expect(quoteProfile({ pricing: closed, party: { adults: 5, children: 0 } })).toBeUndefined();
  });

  test('the pet question exists only when the package prices pets', () => {
    expect(canAskAboutPet({ pricing: pricingOf(), party: { adults: 2, children: 0 } })).toBe(true);
    const noPet = parsePackageDetails({ pricing: { mode: 'profile', composition: { ...COMPOSITION, petCents: 0 } } }).pricing;
    expect(canAskAboutPet({ pricing: noPet, party: { adults: 2, children: 0 } })).toBe(false);
  });

  test('the estimate of a stay uses the composition and says who it is for', () => {
    const estimate = estimatePrice({ pricing: pricingOf(), kind: 'lodging', checkIn: FRIDAY, checkOut: SUNDAY, party: { adults: 3, children: 1 } });
    expect(estimate).toMatchObject({ totalCents: 262_500, optionLabel: '3 adultos · 1 criança' });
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
    const summary = bodiesOf(await chat.tap('no', 'list'));
    expect(summary).toContain('3 adultos · 1 criança: *R$ 2.625,00*');
  });
});
