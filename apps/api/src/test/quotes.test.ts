// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenantHolidays, tenants } from '@/infra/database/schema';
import { COUPONS_BASE_PATH, DEFAULT_LEAD_TAG, LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { toModuleWindow } from '@/modules/campaigns/campaignWindow';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { HolidayCalendarProvider, findCalendarOrUndefined } from '@/modules/holidays/holidayCalendar.provider';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const QUOTES_PATH = `/v1/public/${SLUG}/quotes`;
const FIXED_NOW = new Date('2030-06-15T15:00:00Z');
const TODAY = readLocalClock({ now: FIXED_NOW, timezone: 'America/Sao_Paulo' }).date;
// 2030-08-05 is a Monday: two weekday nights at R$ 1.000,00.
const PLAIN = { checkIn: '2030-08-05', checkOut: '2030-08-07' };
const PLAIN_TOTAL_CENTS = 200_000;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };

type QuoteBody = {
  status: string; checkIn: string; checkOut: string | null; subtotalCents: number; totalCents: number; discountCents: number; depositCents: number; balanceCents: number;
  balanceDueOn: string | null; isFullPaymentDue: boolean; paymentMethods: string[]; holdExpiresAt: string; reasons: string[];
  nights: { date: string; cents: number; reason: string }[]; partyLines: { cents: number }[];
  coupon: { code: string; status: string; discountPercent: number | null; discountCents: number; message: string | null } | null;
};

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let lodgingId = '';
let overrideId = '';
let compositionId = '';
let foreignPackageId = '';
let counter = 0;

function quote(body: Record<string, unknown>, path = QUOTES_PATH) {
  counter += 1;
  return context.request({ method: 'POST', path, ip: `quote-${counter}`, body: { packageId: lodgingId, adults: 2, childrenAges: [], ...PLAIN, ...body } });
}

const quoted = async (body: Record<string, unknown> = {}): Promise<QuoteBody> => dataOf<QuoteBody>((await quote(body)).body);

async function configurePackage(packageId: string, pricing: Record<string, unknown>): Promise<void> {
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
}

async function createPackage(params: { readonly tenant: string; readonly name: string }): Promise<string> {
  const base = { category: 'lodging' as const, priceNote: '', includes: '', notes: '', isPaused: false, priceCents: null, capacity: '', position: 0 };
  return (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: params.tenant, input: { ...base, name: params.name } })).id;
}

function bookingRules(body: Record<string, unknown>) {
  return context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', ...body } });
}

function campaignBody(overrides: { readonly validFrom: string; readonly validTo: string }) {
  return {
    name: 'Cotação', title: 'Ganhe desconto', text: 'Cupom.', terms: 'Não cumulativo.', isActive: true, isAutomatic: false, usageLimitTotal: null,
    ...toModuleWindow({ ...overrides, timezone: 'America/Sao_Paulo' }),
    discount: { kind: 'percent', value: 20, maxDiscountCents: null, minSubtotalCents: null }, fixedCode: 'COTA20', leadTag: DEFAULT_LEAD_TAG,
    leadCapture: { enabled: true, fields: { name: 'optional', phone: 'required', email: 'required' }, consentText: LEAD_CONSENT_TEXT },
  };
}

async function saveCampaign(window: { readonly validFrom: string; readonly validTo: string }): Promise<void> {
  const path = `${COUPONS_BASE_PATH}/campaigns`;
  const existing = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path, token: ownerToken })).body)[0];
  const response = await context.request({ method: existing ? 'PATCH' : 'POST', path: existing ? `${path}/${existing.id}` : path, token: ownerToken, body: campaignBody(window) });
  expect(response.status).toBeLessThan(300);
}

beforeAll(async () => {
  context = await createTestContext({ now: () => FIXED_NOW });
  ownerToken = await context.loginAsOwner();
  expect((await bookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit' })).status).toBe(200);
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  lodgingId = await createPackage({ tenant: tenantId, name: 'Chalé da cotação' });
  await configurePackage(lodgingId, { ...WEEKDAY_PRICING, holiday: { adjustment: { kind: 'percent', percent: 50 }, appliesToEve: true, appliesToBridge: true } });
  overrideId = await createPackage({ tenant: tenantId, name: 'Chalé com sinal próprio' });
  await configurePackage(overrideId, { ...WEEKDAY_PRICING, depositPercent: 20 });
  compositionId = await createPackage({ tenant: tenantId, name: 'Casa por pessoa' });
  await configurePackage(compositionId, { mode: 'profile', composition: { baseAdults: 2, baseCents: 200_000, extraAdults: [{ cents: 50_000 }], childRules: [], childEachCents: 30_000, babyCents: 0, petCents: 0 } });
  await database.insert(tenantHolidays).values({ tenantId, date: '2030-07-09', name: 'Aniversário da cidade', isRecurring: false });
  const foreign = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-cotacao'));
  foreignPackageId = await createPackage({ tenant: foreign.id, name: 'Chalé de outra empresa' });
}, 60_000);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('POST /v1/public/:slug/quotes: price', () => {
  test('a plain stay: the nights add up, no reason is needed', async () => {
    const result = await quoted();
    expect(result).toMatchObject({ status: 'priced', checkIn: PLAIN.checkIn, checkOut: PLAIN.checkOut, subtotalCents: PLAIN_TOTAL_CENTS, discountCents: 0, totalCents: PLAIN_TOTAL_CENTS });
    expect(result.nights.map((night) => [night.date, night.cents, night.reason])).toEqual([['2030-08-05', 100_000, 'base'], ['2030-08-06', 100_000, 'base']]);
    expect(result.reasons).toEqual([]);
  });

  test('holiday and its eve are charged by the package rule, with the reason in words', async () => {
    const result = await quoted({ checkIn: '2030-09-06', checkOut: '2030-09-08' });
    expect(result.nights.map((night) => [night.reason, night.cents])).toEqual([['eve', 300_000], ['holiday', 300_000]]);
    expect(result.totalCents).toBe(600_000);
    expect(result.reasons).toEqual(expect.arrayContaining([expect.stringContaining('véspera de feriado (Independência do Brasil)'), expect.stringContaining('feriado (Independência do Brasil)')]));
  });

  test('the company holidays count: the night before one is an eve (the bridge rule is covered in stayPricing)', async () => {
    const result = await quoted({ checkIn: '2030-07-08', checkOut: '2030-07-10' });
    expect(result.nights.map((night) => [night.reason, night.cents])).toEqual([['eve', 150_000], ['holiday', 150_000]]);
  });

  test('children ages price the party: a baby is free, a child costs its price', async () => {
    const result = await quoted({ packageId: compositionId, adults: 2, childrenAges: [1, 9] });
    expect(result.subtotalCents).toBe(230_000);
    expect(result.partyLines.map((line) => line.cents)).toEqual([200_000, 30_000, 0]);
    const wrongAges = await quote({ packageId: compositionId, adults: 2, childrenAges: [30] });
    expect(wrongAges.status).toBe(400);
  });

  test('the price never comes from the client: money, channel and company fields are ignored', async () => {
    const result = await quoted({ totalCents: 1, subtotalCents: 1, depositCents: 1, channel: 'panel', tenantId: '00000000-0000-4000-8000-000000000000' });
    expect(result).toMatchObject({ subtotalCents: PLAIN_TOTAL_CENTS, totalCents: PLAIN_TOTAL_CENTS });
    expect(result.holdExpiresAt).toBe('2030-06-15T16:00:00.000Z');
  });

  test('the team override is not reachable from the public route: the body fields are ignored and the normal price and rules apply', async () => {
    const bypass = await quoted({ isTeamOverride: true, fixedTotalCents: 1 });
    expect(bypass).toMatchObject({ status: 'priced', subtotalCents: PLAIN_TOTAL_CENTS, totalCents: PLAIN_TOTAL_CENTS });
    const smallId = await createPackage({ tenant: tenantId, name: 'Chalé pequeno do bypass' });
    const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${smallId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING, booking: { maxGuests: 2 } }, resourceIds: [], holdsCheckoutDay: false } });
    expect(rules.status).toBe(204);
    const refused = await quote({ packageId: smallId, adults: 3, isTeamOverride: true, fixedTotalCents: 1 });
    expect(refused.status).toBe(400);
  });

  test('an unbounded or reversed stay is refused fast, before any pricing', async () => {
    const started = performance.now();
    for (const checkOut of ['9999-12-31', '2030-10-05', '2030-08-05', '2030-08-01']) {
      expect((await quote({ checkOut })).status).toBe(400);
    }
    expect((await quote({ checkIn: '9999-12-30', checkOut: null })).status).toBe(400);
    expect(performance.now() - started).toBeLessThan(5_000);
    expect((await quote({ checkOut: '2030-10-04' })).status).toBe(200);
  });

  test('a package of another company answers 404; so does an unknown company', async () => {
    expect((await quote({ packageId: foreignPackageId })).status).toBe(404);
    expect((await quote({}, '/v1/public/empresa-que-nao-existe/quotes')).status).toBe(404);
  });

  test('a past arrival and an invalid body answer 400', async () => {
    expect((await quote({ checkIn: addDaysToIso({ isoDate: TODAY, days: -1 }), checkOut: PLAIN.checkOut })).status).toBe(400);
    expect((await quote({ adults: 0 })).status).toBe(400);
    expect((await quote({ checkIn: '2030-02-30' })).status).toBe(400);
  });

  test('it is rate limited per IP', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 62; attempt += 1) {
      statuses.push((await context.request({ method: 'POST', path: QUOTES_PATH, ip: 'quote-flood', body: { packageId: lodgingId, adults: 2, childrenAges: [], ...PLAIN } })).status);
    }
    expect(statuses.slice(60)).toEqual([429, 429]);
  });
});

describe('POST /v1/public/:slug/quotes: payment terms', () => {
  test('the company deposit and the balance date; a package percent replaces the deposit; deposit + balance = total', async () => {
    expect((await bookingRules({ depositPercent: 30, balanceDueDaysBeforeCheckIn: 7, boletoMinDaysBeforeCheckIn: 10 })).status).toBe(200);
    const company = await quoted();
    expect(company).toMatchObject({ depositCents: 60_000, balanceCents: 140_000, balanceDueOn: '2030-07-25', isFullPaymentDue: false });
    const own = await quoted({ packageId: overrideId });
    expect(own).toMatchObject({ depositCents: 40_000, balanceCents: 160_000 });
    for (const result of [company, own]) expect(result.depositCents + result.balanceCents).toBe(result.totalCents);
  });

  test('inside the balance window the whole total is due now', async () => {
    const result = await quoted({ checkIn: '2030-06-20', checkOut: '2030-06-22' });
    expect(result).toMatchObject({ isFullPaymentDue: true, depositCents: result.totalCents, balanceCents: 0, balanceDueOn: null });
    expect(result.reasons).toEqual(expect.arrayContaining([expect.stringContaining('valor total é cobrado agora')]));
  });

  test('boleto only from the minimum days before check-in', async () => {
    expect((await quoted({ checkIn: '2030-07-05', checkOut: '2030-07-06' })).paymentMethods).toContain('boleto');
    const close = await quoted({ checkIn: '2030-06-24', checkOut: '2030-06-26' });
    expect(close.paymentMethods).toEqual(['pix', 'card']);
    expect(close.reasons).toEqual(expect.arrayContaining([expect.stringContaining('Boleto indisponível')]));
  });

  test('boleto is hidden when its clearing (up to 3 business days after the last day to pay) would end after the check-in', async () => {
    // Ten days away passes the minimum, but the boleto's last day to pay (3 business days after due, +3 extra) plus 3 clearing days ends on 06-26.
    const tight = await quoted({ checkIn: '2030-06-25', checkOut: '2030-06-26' });
    expect(tight.paymentMethods).toEqual(['pix', 'card']);
    expect((tight as QuoteBody & { boletoHoldExpiresAt?: string | null }).boletoHoldExpiresAt ?? null).toBeNull();
  });

  test('the site hold follows the company rule', async () => {
    expect((await bookingRules({ holdMinutesByChannel: { whatsapp: 60, site: 90, panel: 30 } })).status).toBe(200);
    expect((await quoted()).holdExpiresAt).toBe('2030-06-15T16:30:00.000Z');
  });
});

describe('POST /v1/public/:slug/quotes: coupon (checked, never redeemed)', () => {
  test('a valid coupon discounts the subtotal; an unknown code is reported and the price stays', async () => {
    await saveCampaign({ validFrom: addDaysToIso({ isoDate: TODAY, days: -2 }), validTo: addDaysToIso({ isoDate: TODAY, days: 20 }) });
    const valid = await quoted({ couponCode: ' cota20 ' });
    expect(valid).toMatchObject({ subtotalCents: 200_000, discountCents: 40_000, totalCents: 160_000 });
    expect(valid.coupon).toMatchObject({ code: 'COTA20', status: 'applied', discountPercent: 20, discountCents: 40_000, message: null });
    expect(valid.depositCents + valid.balanceCents).toBe(160_000);
    const unknown = await quoted({ couponCode: 'NAOEXISTE' });
    expect(unknown).toMatchObject({ totalCents: 200_000, discountCents: 0 });
    expect(unknown.coupon).toMatchObject({ code: 'NAOEXISTE', status: 'invalid', discountPercent: null });
    expect(unknown.reasons).toContain(unknown.coupon?.message ?? '');
  });

  test('the public answer is the same for an unknown, an expired and a not applicable code (no oracle)', async () => {
    const unknown = (await quoted({ couponCode: 'NAOEXISTE' })).coupon?.message;
    await saveCampaign({ validFrom: addDaysToIso({ isoDate: TODAY, days: -9 }), validTo: addDaysToIso({ isoDate: TODAY, days: -1 }) });
    const expired = (await quoted({ couponCode: 'COTA20' })).coupon?.message;
    expect(unknown).toBeTruthy();
    expect(expired).toBe(unknown ?? '');
    await saveCampaign({ validFrom: addDaysToIso({ isoDate: TODAY, days: -2 }), validTo: addDaysToIso({ isoDate: TODAY, days: 20 }) });
  });

  test('typing codes is limited like the coupon check', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 22; attempt += 1) {
      statuses.push((await context.request({ method: 'POST', path: QUOTES_PATH, ip: 'coupon-guesser', body: { packageId: lodgingId, adults: 2, childrenAges: [], ...PLAIN, couponCode: `X${attempt}ZZ` } })).status);
    }
    expect(statuses.slice(20)).toEqual([429, 429]);
  });

  test('an expired or not yet started coupon is reported as invalid', async () => {
    await saveCampaign({ validFrom: addDaysToIso({ isoDate: TODAY, days: -9 }), validTo: addDaysToIso({ isoDate: TODAY, days: -1 }) });
    expect((await quoted({ couponCode: 'COTA20' })).coupon).toMatchObject({ status: 'invalid', discountCents: 0 });
    await saveCampaign({ validFrom: addDaysToIso({ isoDate: TODAY, days: 3 }), validTo: addDaysToIso({ isoDate: TODAY, days: 20 }) });
    expect((await quoted({ couponCode: 'COTA20' })).coupon).toMatchObject({ status: 'invalid', discountCents: 0 });
  });
});

describe('boleto hold, prepaid switch, OpenAPI and bounded calendar cache', () => {
  test('boleto keeps the dates until the due date plus the extra business days; without boleto there is none', async () => {
    const withBoleto = await quoted() as QuoteBody & { boletoHoldExpiresAt: string | null };
    // Issued today (Sat 2030-06-15), due in 3 days (Tue 18th), + 3 business days = Fri 21st.
    expect(withBoleto.boletoHoldExpiresAt).toBe('2030-06-22T02:59:59.000Z');
    const close = await quoted({ checkIn: '2030-06-20', checkOut: '2030-06-22' }) as QuoteBody & { boletoHoldExpiresAt: string | null };
    expect(close.boletoHoldExpiresAt).toBeNull();
  });

  test('a company without paid reservations gets no deposit, no hold and no payment method', async () => {
    expect((await bookingRules({ isPrepaidBookingEnabled: false })).status).toBe(200);
    const result = await quoted();
    expect(result).toMatchObject({ depositCents: 0, balanceCents: PLAIN_TOTAL_CENTS, holdExpiresAt: null, paymentMethods: [] });
    expect((await bookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit' })).status).toBe(200);
  });

  test('willHold: true only for a priced lodging with paid reservations on; the same rule holdOrRequest uses', async () => {
    expect(await quoted()).toMatchObject({ status: 'priced', willHold: true });
    const unpricedId = await createPackage({ tenant: tenantId, name: 'Chalé sem preço calculado' });
    const unpriced = await quoted({ packageId: unpricedId });
    expect(unpriced.status).toBe('on_request');
    expect(unpriced).not.toHaveProperty('willHold');
    const held = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'site', ip: '127.0.0.1',
      input: { kind: 'lodging', packageId: unpricedId, guestName: 'Hóspede Fictício', guestPhone: '5500996100001', guestEmail: null, ...PLAIN, guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    expect(held.isHold).toBe(false);
    expect((await bookingRules({ isPrepaidBookingEnabled: false })).status).toBe(200);
    expect(await quoted()).toMatchObject({ status: 'priced', willHold: false });
    expect((await bookingRules({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit' })).status).toBe(200);
  });

  test('a priced event package never holds: willHold is false and holdOrRequest makes a request, even typed as lodging', async () => {
    const eventId = (await new PackagesService(createReservadaCatalogModule(database)).create({
      tenantId, input: { category: 'event', name: 'Festa cotada', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
    })).id;
    await configurePackage(eventId, { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 300_000 }] });
    const eventQuote = await quoted({ packageId: eventId, checkIn: '2030-08-10', checkOut: null });
    expect(eventQuote).toMatchObject({ status: 'priced', willHold: false });
    const base = { packageId: eventId, guestName: 'Hóspede Fictício', guestPhone: '5500996100002', guestEmail: null, checkIn: '2030-08-10', checkOut: null, guests: 10, adults: 10, children: 0, childrenAges: [], notes: '' };
    const asEvent = await context.application.services.placeHold.holdOrRequest({ tenantId, channel: 'site', ip: '127.0.0.1', input: { ...base, kind: 'event' } });
    expect(asEvent.isHold).toBe(false);
    const asLodging = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'site', ip: '127.0.0.1', input: { ...base, kind: 'lodging', guestPhone: '5500996100003', checkIn: '2030-08-12', checkOut: '2030-08-14' },
    });
    expect(asLodging.isHold).toBe(false);
  });

  test('the OpenAPI document describes the answer of the quote route', async () => {
    const document = (await context.request({ method: 'GET', path: '/v1/openapi.json' })).body as { paths: Record<string, Record<string, { responses: Record<string, unknown> }>> };
    expect(Object.keys(document.paths['/v1/public/{slug}/quotes']?.['post']?.responses ?? {})).toContain('200');
  });

  test('the holiday calendar cache stays bounded however many year spans are asked', async () => {
    const provider = new HolidayCalendarProvider(database, { getSiteSettings: async () => ({}) } as never);
    for (let from = 2000; from <= 2100; from += 1) {
      for (const length of [0, 1, 2]) await provider.calendarForRange({ tenantId, from: `${from}-01-01`, to: `${from + length}-01-01` });
    }
    expect((provider as unknown as { cache: Map<string, unknown> }).cache.size).toBeLessThanOrEqual(200);
  });

  test('a failing calendar read costs the holiday rule, not the answer', async () => {
    const failing = { calendarForRange: async () => { throw new Error('db down'); } };
    expect(await findCalendarOrUndefined({ provider: failing, tenantId, from: '2030-08-05', to: '2030-08-07' })).toBeUndefined();
    expect(await findCalendarOrUndefined({ provider: undefined, tenantId, from: '2030-08-05', to: '2030-08-07' })).toBeUndefined();
  });
});
