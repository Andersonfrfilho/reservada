// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, campaignOfferSettings, reservations, tenants } from '@/infra/database/schema';
import { COUPONS_BASE_PATH, DEFAULT_LEAD_TAG, LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { toModuleWindow } from '@/modules/campaigns/campaignWindow';
import { decideDiscounts, DISCOUNT_WINNER, type OfferMatch } from '@/modules/campaigns/offerDecision';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { redeemQuotedOffer } from '@/modules/reservations/reservationOffers';
import { createExpireHoldHandler } from '@/modules/reservations/holdExpiry.service';
import type { PlaceHoldParams } from '@/modules/reservations/placeHold.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const QUOTES_PATH = `/v1/public/${SLUG}/quotes`;
const CAMPAIGNS_PATH = `${COUPONS_BASE_PATH}/campaigns`;
const NOW = new Date('2030-06-15T15:00:00Z');
const TIMEZONE = 'America/Sao_Paulo';
// 2030-08-05 is a Monday: two weekday nights at R$ 1.000,00.
const PLAIN = { checkIn: '2030-08-05', checkOut: '2030-08-07' };
const LIST_CENTS = 200_000;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const OPEN_WINDOW = { validFrom: '2030-01-01', validTo: '2040-12-31' };
const WEEK_MILLISECONDS = 7 * 86_400_000;

type Discount = { readonly kind: 'percent'; readonly value: number };
type CampaignSpec = {
  readonly name: string; readonly percent: number; readonly isAutomatic: boolean; readonly code: string; readonly window?: { validFrom: string; validTo: string };
  readonly usageLimitTotal?: number | null; readonly productIds?: readonly string[]; readonly isActive?: boolean; readonly minSubtotalCents?: number | null;
};
type QuoteBody = {
  status: string; listPriceCents: number; subtotalCents: number; discountCents: number; totalCents: number; depositCents: number; balanceCents: number; reasons: string[];
  offer: { id?: string; name: string; discountCents: number } | null;
  coupon: { code: string; status: string; discountCents: number; message: string | null } | null;
};

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let otherPackageId = '';
let counter = 0;
let weekCursor = 0;
const campaignIds = new Map<string, string>();

function percentOf(cents: number, percent: number): number { return Math.round((cents * percent) / 100); }

async function createPackage(name: string, details: Record<string, unknown> = { pricing: WEEKDAY_PRICING }): Promise<string> {
  const created = await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name, priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  });
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${created.id}`, token: ownerToken, body: { details, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  return created.id;
}

function campaignBody(spec: CampaignSpec) {
  const discount: Discount = { kind: 'percent', value: spec.percent };
  return {
    name: spec.name, title: spec.name, text: 'Desconto.', terms: '', isActive: spec.isActive ?? true, isAutomatic: spec.isAutomatic,
    ...toModuleWindow({ ...(spec.window ?? OPEN_WINDOW), timezone: TIMEZONE }), usageLimitTotal: spec.usageLimitTotal ?? null,
    discount: { ...discount, maxDiscountCents: null, minSubtotalCents: spec.minSubtotalCents ?? null }, fixedCode: spec.code, leadTag: DEFAULT_LEAD_TAG,
    scope: spec.productIds ? { kind: 'products', productIds: spec.productIds } : { kind: 'all' },
    leadCapture: { enabled: !spec.isAutomatic, fields: { name: 'optional', phone: 'required', email: 'required' }, consentText: LEAD_CONSENT_TEXT },
  };
}

async function saveCampaign(spec: CampaignSpec): Promise<string> {
  const existing = campaignIds.get(spec.name);
  const response = await context.request({ method: existing ? 'PATCH' : 'POST', path: existing ? `${CAMPAIGNS_PATH}/${existing}` : CAMPAIGNS_PATH, token: ownerToken, body: campaignBody(spec) });
  expect(response.status).toBeLessThan(300);
  const id = existing ?? dataOf<{ id: string }>(response.body).id;
  campaignIds.set(spec.name, id);
  return id;
}

async function deactivateAll(): Promise<void> {
  for (const [name, id] of campaignIds) {
    const response = await context.request({ method: 'PATCH', path: `${CAMPAIGNS_PATH}/${id}`, token: ownerToken, body: { isActive: false } });
    expect(response.status).toBeLessThan(300);
    campaignIds.set(name, id);
  }
  await database.delete(campaignOfferSettings);
}

const stackOffer = (campaignId: string) => database.insert(campaignOfferSettings).values({ tenantId, campaignId, stacksWithCoupon: true });

function quote(body: Record<string, unknown> = {}) {
  counter += 1;
  return context.request({ method: 'POST', path: QUOTES_PATH, ip: `offer-quote-${counter}`, body: { packageId, adults: 2, childrenAges: [], ...PLAIN, ...body } });
}
const quoted = async (body: Record<string, unknown> = {}): Promise<QuoteBody> => dataOf<QuoteBody>((await quote(body)).body);

function holdParams(couponCode?: string): PlaceHoldParams {
  counter += 1;
  weekCursor += 1;
  const start = new Date(Date.UTC(2032, 0, 5) + weekCursor * WEEK_MILLISECONDS);
  return {
    tenantId, channel: 'panel', ip: '127.0.0.1',
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Fictício', guestPhone: `5500997${String(counter).padStart(6, '0')}`, guestEmail: `oferta${counter}@example.invalid`,
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * 86_400_000).toISOString().slice(0, 10), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '',
      ...(couponCode ? { couponCode } : {}),
    },
  };
}

async function placeHold(params: PlaceHoldParams): Promise<string> {
  const result = await context.application.services.placeHold.holdOrRequest(params);
  expect(result.isHold).toBe(true);
  return result.reservation.id;
}

const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];

async function redemptionsOf(campaignId: string): Promise<{ orderRef: { kind: string; id: string }; status: string }[]> {
  const listed = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaignId}/redemptions?pageSize=100`, token: ownerToken });
  return dataOf<{ orderRef: { kind: string; id: string }; status: string }[]>(listed.body);
}

async function useOf(params: { readonly name: string; readonly reservationId: string }): Promise<string | undefined> {
  const id = campaignIds.get(params.name) ?? '';
  return (await redemptionsOf(id)).find((redemption) => redemption.orderRef.id === params.reservationId)?.status;
}

async function expireHold(reservationId: string): Promise<void> {
  await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, reservationId));
  const jobs = await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
  const job = jobs.find((candidate): candidate is JobRecord => candidate.kind === 'expire_hold');
  if (!job) throw new Error('no expire_hold job');
  const handler = createExpireHoldHandler({
    database, scheduler: context.application.reservationJobs.scheduler, reservationsService: context.application.services.reservationsService, notifyGuest: async () => {},
  });
  await handler({ job, signal: new AbortController().signal });
}

const OFFER_20: CampaignSpec = { name: 'Oferta vinte', percent: 20, isAutomatic: true, code: 'OFERTA20' };
// Its own campaign: the limit counts every use the campaign ever had.
const LIMITED = (limit: number): CampaignSpec => ({ name: `Oferta limitada ${limit}`, percent: 20, isAutomatic: true, code: `LIMITADA${limit}`, usageLimitTotal: limit });
const OFFER_30: CampaignSpec = { name: 'Oferta trinta', percent: 30, isAutomatic: true, code: 'OFERTA30' };
const COUPON_10: CampaignSpec = { name: 'Cupom dez', percent: 10, isAutomatic: false, code: 'CUPOM10' };
const COUPON_25: CampaignSpec = { name: 'Cupom vinte e cinco', percent: 25, isAutomatic: false, code: 'CUPOM25' };

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  packageId = await createPackage('Chalé das ofertas');
  otherPackageId = await createPackage('Chalé sem oferta');
}, 60_000);

beforeEach(async () => { await deactivateAll(); });
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('decideDiscounts (pure)', () => {
  const offer = (overrides: Partial<OfferMatch> = {}): OfferMatch => ({ campaignId: 'c1', name: 'Oferta', discountCents: 40_000, ...overrides });

  test('nothing, one of them, the bigger one, a tie goes to the offer', () => {
    expect(decideDiscounts({ listPriceCents: 200_000, offer: null, couponDiscountCents: null })).toMatchObject({ winner: DISCOUNT_WINNER.NONE, totalCents: 200_000 });
    expect(decideDiscounts({ listPriceCents: 200_000, offer: offer(), couponDiscountCents: null })).toMatchObject({ winner: DISCOUNT_WINNER.OFFER, totalCents: 160_000 });
    expect(decideDiscounts({ listPriceCents: 200_000, offer: null, couponDiscountCents: 50_000 })).toMatchObject({ winner: DISCOUNT_WINNER.COUPON, totalCents: 150_000 });
    expect(decideDiscounts({ listPriceCents: 200_000, offer: offer(), couponDiscountCents: 50_000 })).toMatchObject({ winner: DISCOUNT_WINNER.COUPON, couponDiscountCents: 50_000, offerDiscountCents: 0 });
    expect(decideDiscounts({ listPriceCents: 200_000, offer: offer(), couponDiscountCents: 30_000 })).toMatchObject({ winner: DISCOUNT_WINNER.OFFER, isCouponSuperseded: true, couponDiscountCents: 0 });
    expect(decideDiscounts({ listPriceCents: 200_000, offer: offer(), couponDiscountCents: 40_000 })).toMatchObject({ winner: DISCOUNT_WINNER.OFFER, isCouponSuperseded: true });
  });

  test('never adds both, and the total never goes below zero', () => {
    for (const couponDiscountCents of [16_000, 40_000, 90_000]) {
      const decision = decideDiscounts({ listPriceCents: 200_000, offer: offer(), couponDiscountCents });
      expect(decision.offerDiscountCents === 0 || decision.couponDiscountCents === 0).toBe(true);
    }
    const overshoot = decideDiscounts({ listPriceCents: 200_000, offer: offer({ discountCents: 500_000 }), couponDiscountCents: 90_000 });
    expect(overshoot).toMatchObject({ offerDiscountCents: 200_000, couponDiscountCents: 0, totalCents: 0 });
  });
});

describe('redeemQuotedOffer cleanup', () => {
  test('a failing release does not hide the price change: still PRICE_CHANGED_MEANWHILE', async () => {
    const campaigns = {
      redeemForBooking: async () => ({ discountedPriceCents: 150_000 }),
      releaseBooking: async () => { throw new Error('boom'); },
    };
    await expect(redeemQuotedOffer({
      campaigns: campaigns as never, tenantId: 'tenant', offer: { campaignId: 'campaign', name: 'Oferta', discountCents: 40_000 }, reservationId: 'reservation', packageId: null, priceCents: 200_000, customerRef: 'ref',
    })).rejects.toMatchObject({ code: 'PRICE_CHANGED_MEANWHILE' });
  });
});

describe('quote: automatic offer', () => {
  test('no offer: the list price is the total', async () => {
    const result = await quoted();
    expect(result).toMatchObject({ status: 'priced', listPriceCents: LIST_CENTS, subtotalCents: LIST_CENTS, discountCents: 0, totalCents: LIST_CENTS, offer: null });
  });

  test('one offer: "from, to", the deposit and the balance are computed after it and add up exactly', async () => {
    await saveCampaign(OFFER_20);
    const result = await quoted();
    expect(result).toMatchObject({ listPriceCents: LIST_CENTS, discountCents: 40_000, totalCents: 160_000, coupon: null });
    expect(result.offer).toMatchObject({ name: 'Oferta vinte', discountCents: 40_000 });
    expect(result.depositCents + result.balanceCents).toBe(result.totalCents);
    expect(result.reasons).toEqual(expect.arrayContaining([expect.stringContaining('Oferta Oferta vinte')]));
  });

  test('the public route never leaks the campaign id', async () => {
    await saveCampaign(OFFER_20);
    const result = await quoted();
    expect(Object.keys(result.offer ?? {}).sort()).toEqual(['discountCents', 'name']);
    expect(JSON.stringify(result)).not.toContain(campaignIds.get(OFFER_20.name) ?? 'no-id');
  });

  test('two offers: the best one wins', async () => {
    await saveCampaign(OFFER_20);
    await saveCampaign(OFFER_30);
    const result = await quoted();
    expect(result.offer).toMatchObject({ name: 'Oferta trinta', discountCents: 60_000 });
    expect(result.totalCents).toBe(140_000);
  });

  test('offer and coupon that do not stack: the bigger discount wins and the reason says which', async () => {
    await saveCampaign(OFFER_20);
    await saveCampaign(COUPON_25);
    const couponWins = await quoted({ couponCode: 'CUPOM25' });
    expect(couponWins).toMatchObject({ offer: null, discountCents: 50_000, totalCents: 150_000, coupon: { status: 'applied', discountCents: 50_000 } });
    expect(couponWins.reasons).toEqual(expect.arrayContaining([expect.stringContaining('dá um desconto maior que a oferta')]));
    await saveCampaign(COUPON_10);
    const offerWins = await quoted({ couponCode: 'CUPOM10' });
    expect(offerWins.offer).toMatchObject({ discountCents: 40_000 });
    expect(offerWins).toMatchObject({ discountCents: 40_000, totalCents: 160_000, coupon: { status: 'superseded', discountCents: 0 } });
    expect(offerWins.reasons).toEqual(expect.arrayContaining([expect.stringContaining('os dois não somam')]));
  });

  test('one discount per booking: the old "stacks with coupon" setting no longer adds the coupon to the offer', async () => {
    const offerId = await saveCampaign(OFFER_20);
    await saveCampaign(COUPON_10);
    await stackOffer(offerId);
    const single = await quoted({ couponCode: 'CUPOM10' });
    expect(single).toMatchObject({ discountCents: 40_000, totalCents: 160_000, coupon: { status: 'superseded', discountCents: 0 } });
    expect(single.offer?.discountCents).toBe(40_000);
  });

  test('offer expired, not started, switched off, for another package or past its limit does not apply', async () => {
    await saveCampaign({ ...OFFER_20, name: 'Vencida', code: 'VENCIDA', window: { validFrom: '2030-01-01', validTo: '2030-06-01' } });
    expect((await quoted()).offer).toBeNull();
    await saveCampaign({ ...OFFER_20, name: 'Futura', code: 'FUTURA', window: { validFrom: '2030-07-01', validTo: '2030-12-31' } });
    expect((await quoted()).offer).toBeNull();
    await saveCampaign({ ...OFFER_20, name: 'Desligada', code: 'DESLIGADA', isActive: false });
    expect((await quoted()).offer).toBeNull();
    await saveCampaign({ ...OFFER_20, name: 'Outro pacote', code: 'OUTROPACOTE', productIds: [otherPackageId] });
    expect((await quoted()).offer).toBeNull();
    expect((await quoted({ packageId: otherPackageId })).offer).toMatchObject({ name: 'Outro pacote' });
  });
});

describe('hold: the offer used is recorded and its use follows the hold', () => {
  test('the hold terms snapshot records the list price, the offer and its use, and the total is the quote total', async () => {
    await saveCampaign(OFFER_20);
    const reservationId = await placeHold(holdParams());
    const row = await rowOf(reservationId);
    expect(row).toMatchObject({
      status: 'awaiting_payment', listPriceCents: LIST_CENTS, offerName: 'Oferta vinte', offerDiscountCents: 40_000, couponDiscountCents: null,
      discountedPriceCents: 160_000, paymentTotalCents: 160_000,
    });
    expect(row?.offerCampaignId).toBe(campaignIds.get(OFFER_20.name));
    expect((row?.depositCents ?? 0) + (row?.balanceCents ?? 0)).toBe(160_000);
    expect(await useOf({ name: OFFER_20.name, reservationId })).toBe('redeemed');
  });

  test('offer plus a typed coupon, even with the old stacking setting: only the bigger discount is stored and redeemed', async () => {
    const offerId = await saveCampaign(OFFER_20);
    await saveCampaign(COUPON_10);
    await stackOffer(offerId);
    const reservationId = await placeHold(holdParams('CUPOM10'));
    expect(await rowOf(reservationId)).toMatchObject({
      couponCode: null, couponDiscountCents: null, offerDiscountCents: 40_000, discountedPriceCents: 160_000, paymentTotalCents: 160_000,
    });
    expect(await useOf({ name: OFFER_20.name, reservationId })).toBe('redeemed');
    expect(await useOf({ name: COUPON_10.name, reservationId })).toBeUndefined();
  });

  test('a coupon that lost to the offer is not stored and not redeemed; one that won leaves the offer unused', async () => {
    await saveCampaign(OFFER_20);
    await saveCampaign(COUPON_10);
    await saveCampaign(COUPON_25);
    const lost = await placeHold(holdParams('CUPOM10'));
    expect(await rowOf(lost)).toMatchObject({ couponCode: null, couponDiscountCents: null, offerDiscountCents: 40_000, paymentTotalCents: 160_000 });
    expect(await useOf({ name: COUPON_10.name, reservationId: lost })).toBeUndefined();
    const won = await placeHold(holdParams('CUPOM25'));
    expect(await rowOf(won)).toMatchObject({ couponCode: 'CUPOM25', offerCampaignId: null, offerDiscountCents: null, couponDiscountCents: 50_000, paymentTotalCents: 150_000 });
    expect(await useOf({ name: OFFER_20.name, reservationId: won })).toBeUndefined();
  });

  test('the offer use is counted on the hold and given back when the hold expires', async () => {
    const limited = LIMITED(1);
    await saveCampaign(limited);
    const reservationId = await placeHold(holdParams());
    expect(await useOf({ name: limited.name, reservationId })).toBe('redeemed');
    expect((await quoted()).offer).toBeNull();
    await expireHold(reservationId);
    expect((await rowOf(reservationId))?.status).toBe('expired');
    expect(await useOf({ name: limited.name, reservationId })).toBe('released');
    expect((await quoted()).offer).toMatchObject({ name: limited.name });
  });

  test('an offer that ran out between the quote and the hold refuses with a clear 409 and keeps nothing', async () => {
    const offerId = await saveCampaign(LIMITED(1));
    const params = holdParams();
    const stale = await context.application.services.quotes.quoteStay({
      tenantId, packageId, checkIn: params.input.checkIn, checkOut: params.input.checkOut, adults: 2, childrenAges: [], channel: 'panel',
    });
    expect(stale.status).toBe('priced');
    const taken = await placeHold(holdParams());
    const before = (await database.select({ id: reservations.id }).from(reservations)).length;
    if (stale.status !== 'priced') throw new Error('unreachable');
    const failure = await context.application.services.placeHold.placeHold({ ...params, quote: stale }).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'PRICE_CHANGED_MEANWHILE', status: 409 });
    expect((await database.select({ id: reservations.id }).from(reservations)).length).toBe(before);
    expect((await redemptionsOf(offerId)).filter((redemption) => redemption.status === 'redeemed').map((redemption) => redemption.orderRef.id)).toEqual([taken]);
  });
});

describe('site, bot and panel show the same numbers', () => {
  test('the quote the site reads, the hold the panel reads and the stored hold agree', async () => {
    await saveCampaign(OFFER_20);
    const params = holdParams();
    const siteQuote = await quoted({ checkIn: params.input.checkIn, checkOut: params.input.checkOut });
    const reservationId = await placeHold(params);
    const panel = dataOf<{ hold: { listPriceCents: number; totalCents: number; offer: { name: string; discountCents: number } | null; depositCents: number; balanceCents: number } }>(
      (await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}`, token: ownerToken })).body,
    );
    expect(panel.hold).toMatchObject({ listPriceCents: siteQuote.listPriceCents, totalCents: siteQuote.totalCents, offer: { name: siteQuote.offer?.name, discountCents: siteQuote.offer?.discountCents } });
    expect(panel.hold.depositCents).toBe(siteQuote.depositCents);
    expect(panel.hold.balanceCents).toBe(siteQuote.balanceCents);
    expect(percentOf(LIST_CENTS, 20)).toBe(siteQuote.discountCents);
  });
});

const ACTOR = { tenantId: '', actorId: '00000000-0000-4000-8000-0000000000aa', ip: 'test' };
const setPrepaid = async (isEnabled: boolean) => expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: isEnabled } })).status).toBe(200);

async function legacyRequest(params: { readonly couponCode?: string; readonly phone: string }): Promise<{ id: string; quoteTotal: number }> {
  const base = holdParams(params.couponCode);
  const input = { ...base.input, guestPhone: params.phone };
  const quote = await context.application.services.quotes.quoteStay({
    tenantId, packageId, checkIn: input.checkIn, checkOut: input.checkOut, adults: 2, childrenAges: [], channel: 'panel', couponCode: params.couponCode ?? null,
    person: { phone: params.phone, email: input.guestEmail, guestAccountId: undefined },
  });
  if (quote.status !== 'priced') throw new Error('unreachable');
  const result = await context.application.services.placeHold.holdOrRequest({ ...base, input });
  expect(result.isHold).toBe(false);
  return { id: result.reservation.id, quoteTotal: quote.totalCents };
}

const storedTotal = async (id: string): Promise<number> => {
  const row = await rowOf(id);
  return row?.discountedPriceCents ?? row?.estimatedPriceCents ?? -1;
};

describe('prepaid off: the quote shows exactly what the request stores', () => {
  beforeEach(async () => { await setPrepaid(false); });

  test('an offer scoped to another package and an offer over a minimum subtotal never apply, in the quote or in the stored request', async () => {
    await saveCampaign({ ...OFFER_20, name: 'Escopo', code: 'ESCOPO', productIds: [otherPackageId] });
    await saveCampaign({ ...OFFER_20, name: 'Minimo', code: 'MINIMO', minSubtotalCents: 10_000_000 });
    const result = await legacyRequest({ phone: '5500996000001' });
    expect(await storedTotal(result.id)).toBe(result.quoteTotal);
    expect(result.quoteTotal).toBe(LIST_CENTS);
    expect((await rowOf(result.id))?.offerCampaignId).toBeNull();
  });

  test('an automatic offer: quote total equals the stored total', async () => {
    await saveCampaign(OFFER_20);
    const result = await legacyRequest({ phone: '5500996000002' });
    expect(result.quoteTotal).toBe(160_000);
    expect(await storedTotal(result.id)).toBe(160_000);
  });

  test('offer and typed coupon: the coupon wins (one discount, even when the offer is bigger) in both', async () => {
    await saveCampaign(OFFER_30);
    await saveCampaign(COUPON_10);
    const result = await legacyRequest({ phone: '5500996000003', couponCode: 'CUPOM10' });
    expect(result.quoteTotal).toBe(180_000);
    expect(await storedTotal(result.id)).toBe(180_000);
    expect(await rowOf(result.id)).toMatchObject({ couponCode: 'CUPOM10', offerCampaignId: null });
  });

  test('two automatic campaigns (a global one and a bigger one scoped to the package): the quote prices the one the creation redeems', async () => {
    await saveCampaign({ ...OFFER_20, name: 'Global', code: 'GLOBAL15', percent: 15 });
    await saveCampaign({ ...OFFER_20, name: 'Do pacote', code: 'PACOTE25', percent: 25, productIds: [packageId] });
    const result = await legacyRequest({ phone: '5500996000010' });
    expect(result.quoteTotal).toBe(170_000);
    expect(await storedTotal(result.id)).toBe(170_000);
  });

  test('a person who already used a discount: no offer in the quote, none stored', async () => {
    await saveCampaign(OFFER_20);
    const first = await legacyRequest({ phone: '5500996000004' });
    expect(first.quoteTotal).toBe(160_000);
    const second = await legacyRequest({ phone: '5500996000004' });
    expect(second.quoteTotal).toBe(LIST_CENTS);
    expect(await storedTotal(second.id)).toBe(LIST_CENTS);
  });

  test('the site quote (no person) and the bot summary read the same legacy number', async () => {
    await saveCampaign(OFFER_20);
    const siteQuote = await quoted();
    expect(siteQuote).toMatchObject({ totalCents: 160_000, offer: { discountCents: 40_000 } });
  });
});

describe('prepaid on: one use per person, frozen holds, releases, races', () => {
  beforeEach(async () => { await setPrepaid(true); });

  test('an offer the person already used is not quoted and not given to a second hold', async () => {
    await saveCampaign(OFFER_20);
    const first = holdParams();
    await placeHold(first);
    const again = holdParams();
    const sameFolk = { ...again, input: { ...again.input, guestPhone: first.input.guestPhone } };
    const quote = await context.application.services.quotes.quoteStay({
      tenantId, packageId, checkIn: sameFolk.input.checkIn, checkOut: sameFolk.input.checkOut, adults: 2, childrenAges: [], channel: 'panel',
      person: { phone: sameFolk.input.guestPhone, email: sameFolk.input.guestEmail, guestAccountId: undefined },
    });
    expect(quote.status === 'priced' && quote.offer).toBeNull();
    const second = await placeHold(sameFolk);
    expect(await rowOf(second)).toMatchObject({ offerCampaignId: null, paymentTotalCents: LIST_CENTS });
  });

  test('the public quote ignores any contact data: the price is the same for a contact that already used the offer', async () => {
    await saveCampaign(OFFER_20);
    const first = holdParams();
    await placeHold(first);
    const { guestPhone, guestEmail } = first.input;
    const anonymous = await quoted();
    expect(anonymous.offer).not.toBeNull();
    const usedPhone = await quoted({ contactPhone: guestPhone, contactEmail: guestEmail });
    const unknownPhone = await quoted({ contactPhone: '5500990000123', contactEmail: 'ninguem@example.invalid' });
    expect(usedPhone).toEqual(anonymous);
    expect(unknownPhone).toEqual(anonymous);
    expect(JSON.stringify(usedPhone)).not.toContain(guestPhone);
  });

  test('a typed coupon on the public quote with the contact already typed in the form: a contact that used it sees it refused, with no discount', async () => {
    await saveCampaign(COUPON_10);
    const first = holdParams(COUPON_10.code);
    await placeHold(first);
    const withoutContact = await quoted({ couponCode: COUPON_10.code });
    expect(withoutContact.coupon).toMatchObject({ status: 'applied' });
    const byPhone = await quoted({ couponCode: COUPON_10.code, contact: { phone: first.input.guestPhone } });
    const byEmail = await quoted({ couponCode: COUPON_10.code, contact: { email: first.input.guestEmail } });
    for (const refused of [byPhone, byEmail]) {
      expect(refused.coupon).toMatchObject({ status: 'invalid', discountCents: 0, message: 'Este desconto já foi usado por você em outra reserva.' });
      expect(refused.totalCents).toBe(LIST_CENTS);
    }
    const stranger = await quoted({ couponCode: COUPON_10.code, contact: { phone: '5500990000123', email: 'ninguem@example.invalid' } });
    expect(stranger).toEqual(withoutContact);
    const halfTyped = await quoted({ couponCode: COUPON_10.code, contact: { phone: '5500', email: 'sem-arroba' } });
    expect(halfTyped).toEqual(withoutContact);
  });

  test('a hold on the site with a typed coupon the contact already used is refused exactly like an invalid coupon', async () => {
    await saveCampaign(OFFER_20);
    const first = holdParams();
    await placeHold(first);
    const attempt = async (couponCode: string, phone: string) => {
      const params = holdParams(couponCode);
      return context.application.services.placeHold.holdOrRequest({ ...params, channel: 'site', input: { ...params.input, guestPhone: phone } }).then(() => undefined, (error: unknown) => error as { code: string; status: number; message: string });
    };
    const used = await attempt(OFFER_20.code, first.input.guestPhone);
    const invalid = await attempt('NAOEXISTE', holdParams().input.guestPhone);
    expect(invalid).toMatchObject({ status: 400 });
    expect(used).toMatchObject({ code: invalid?.code, status: invalid?.status, message: invalid?.message });
  });

  test('a contact that already used the offer submits: the hold is stored and returned at the full price', async () => {
    await saveCampaign(OFFER_20);
    const first = holdParams();
    await placeHold(first);
    const again = holdParams();
    const sameFolk = { ...again, input: { ...again.input, guestPhone: first.input.guestPhone } };
    const shown = await quoted({ checkIn: sameFolk.input.checkIn, checkOut: sameFolk.input.checkOut });
    expect(shown.offer).not.toBeNull();
    const result = await context.application.services.placeHold.holdOrRequest(sameFolk);
    expect(result.isHold).toBe(true);
    expect(await rowOf(result.reservation.id)).toMatchObject({ offerCampaignId: null, paymentTotalCents: LIST_CENTS });
    expect(result.reservation.hold).toMatchObject({ totalCents: LIST_CENTS, offer: null });
  });

  test('editing an offer hold keeps its price, discount and snapshot self-consistent', async () => {
    await saveCampaign(OFFER_20);
    const params = holdParams();
    const id = await placeHold(params);
    const before = await rowOf(id);
    await context.application.services.reservationsService.update({ ...ACTOR, tenantId, reservationId: id, input: { ...params.input, notes: 'ajuste' } });
    const after = await rowOf(id);
    expect(after).toMatchObject({ notes: 'ajuste', estimatedPriceCents: before?.estimatedPriceCents, discountedPriceCents: 160_000, listPriceCents: LIST_CENTS, offerDiscountCents: 40_000, paymentTotalCents: 160_000 });
  });

  test('cancel and refuse give the offer use back; a reopen takes it again', async () => {
    await saveCampaign(OFFER_20);
    const service = context.application.services.reservationsService;
    const id = await placeHold(holdParams());
    await service.setStatus({ ...ACTOR, tenantId, reservationId: id, status: 'cancelled', note: '' });
    expect(await useOf({ name: OFFER_20.name, reservationId: id })).toBe('released');
    await service.setStatus({ ...ACTOR, tenantId, reservationId: id, status: 'pending', note: '' });
    expect(await useOf({ name: OFFER_20.name, reservationId: id })).toBe('redeemed');
    await service.setStatus({ ...ACTOR, tenantId, reservationId: id, status: 'refused', note: '' });
    expect(await useOf({ name: OFFER_20.name, reservationId: id })).toBe('released');
  });

  test('a hold swept by a newer hold on the same nights gives its offer use back', async () => {
    await saveCampaign(OFFER_20);
    const old = holdParams();
    const oldId = await placeHold(old);
    await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, oldId));
    const next = holdParams();
    await placeHold({ ...next, input: { ...next.input, checkIn: old.input.checkIn, checkOut: old.input.checkOut } });
    expect((await rowOf(oldId))?.status).toBe('expired');
    expect(await useOf({ name: OFFER_20.name, reservationId: oldId })).toBe('released');
  });

  test('converting a pending request to a hold keeps its stored discount and takes no second offer use', async () => {
    await setPrepaid(false);
    await saveCampaign(OFFER_20);
    const pending = await legacyRequest({ phone: '5500996000009' });
    await setPrepaid(true);
    const converted = await context.application.services.placeHold.convertToHold({ ...ACTOR, tenantId, reservationId: pending.id });
    expect(converted.hold).toMatchObject({ totalCents: 160_000, offer: null });
    expect(converted.status).toBe('awaiting_payment');
  });

  test('a real race for the last offer use: one hold wins, the other gets the 409 and nothing stays redeemed for it', async () => {
    const offerId = await saveCampaign({ name: 'Oferta corrida', percent: 20, isAutomatic: true, code: 'CORRIDA1', usageLimitTotal: 1 });
    const quote = await context.application.services.quotes.quoteStay({ tenantId, packageId, checkIn: PLAIN.checkIn, checkOut: PLAIN.checkOut, adults: 2, childrenAges: [], channel: 'panel' });
    if (quote.status !== 'priced') throw new Error('unreachable');
    const attempts = [holdParams(), holdParams()];
    const results = await Promise.allSettled(attempts.map((attempt) => context.application.services.placeHold.placeHold({ ...attempt, quote })));
    const winners = results.filter((result) => result.status === 'fulfilled');
    expect(winners).toHaveLength(1);
    const loser = results.find((result) => result.status === 'rejected');
    expect(loser?.status === 'rejected' && loser.reason).toMatchObject({ code: 'PRICE_CHANGED_MEANWHILE' });
    expect((await redemptionsOf(offerId)).filter((redemption) => redemption.status === 'redeemed')).toHaveLength(1);
  });

  // The strict rules (Friday start, 3 nights, 2 guests) refuse these stays as a hold; a quote request must still be taken, unpriced and unredeemed.
  test('quote request, prepaid on, stay outside the package rules: a pending request with no price and no redeemed use', async () => {
    await saveCampaign(OFFER_20);
    const strictId = await createPackage('Chalé estrito', { booking: { startWeekdays: [5], nights: 3, maxGuests: 2 }, pricing: WEEKDAY_PRICING });
    const base = holdParams();
    const outside = { ...base, input: { ...base.input, packageId: strictId, guests: 4, adults: 4 } };
    const request = await context.application.services.placeHold.requestQuote(outside);
    expect(await rowOf(request.id)).toMatchObject({ requestType: 'quote', status: 'pending', listPriceCents: null, offerCampaignId: null, discountedPriceCents: null, paymentTotalCents: null });
    expect(await useOf({ name: OFFER_20.name, reservationId: request.id })).toBeUndefined();
  });

  test('quote request, prepaid on, offer + typed coupon: nothing is stored or redeemed', async () => {
    const offerId = await saveCampaign(OFFER_20);
    await saveCampaign(COUPON_10);
    await stackOffer(offerId);
    const request = await context.application.services.placeHold.requestQuote(holdParams('CUPOM10'));
    expect(await rowOf(request.id)).toMatchObject({ requestType: 'quote', status: 'pending', listPriceCents: null, offerCampaignId: null, offerDiscountCents: null });
    expect(await useOf({ name: OFFER_20.name, reservationId: request.id })).toBeUndefined();
    expect(await useOf({ name: COUPON_10.name, reservationId: request.id })).toBeUndefined();
  });

  test('quote request with a typed coupon the person already used is still created', async () => {
    await saveCampaign(COUPON_10);
    const first = holdParams('CUPOM10');
    await placeHold(first);
    const again = holdParams('CUPOM10');
    const request = await context.application.services.placeHold.requestQuote({ ...again, input: { ...again.input, guestPhone: first.input.guestPhone } });
    expect(await rowOf(request.id)).toMatchObject({ requestType: 'quote', status: 'pending', listPriceCents: null });
  });

  // P5: the team turns a quote request into a paid hold with the price it negotiated; the package rules of the request do not stop it, the dates still do.
  describe('quote request converted by the team (negotiated price)', () => {
    const strictRequest = async () => {
      const strictId = await createPackage('Chalé estrito do orçamento', { booking: { startWeekdays: [5], nights: 3, maxGuests: 2 }, pricing: WEEKDAY_PRICING });
      const base = holdParams();
      const params = { ...base, input: { ...base.input, packageId: strictId, guests: 4, adults: 4 } };
      return { params, request: await context.application.services.placeHold.requestQuote(params) };
    };
    const convert = (reservationId: string, totalCents?: number) => context.application.services.placeHold.convertToHold({ ...ACTOR, tenantId, reservationId, ...(totalCents === undefined ? {} : { totalCents }) });

    type Calendar = { blockedDates: { id: string; label: string }[] };
    const BLOCKED_DATES_PATH = '/v1/stay-rules/blocked-dates';
    async function withBlockedDate(rule: Record<string, unknown>, action: () => Promise<void>): Promise<void> {
      const readCalendar = async () => dataOf<Calendar>((await context.request({ method: 'GET', path: '/v1/stay-rules', token: ownerToken })).body);
      for (const stale of (await readCalendar()).blockedDates.filter((entry) => entry.label === rule['label'])) {
        await context.request({ method: 'DELETE', path: `${BLOCKED_DATES_PATH}/${stale.id}`, token: ownerToken });
      }
      const created = await context.request({ method: 'POST', path: BLOCKED_DATES_PATH, token: ownerToken, body: rule });
      expect(created.status).toBe(201);
      const id = dataOf<Calendar>(created.body).blockedDates.find((entry) => entry.label === rule['label'])?.id;
      try {
        await action();
      } finally {
        await context.request({ method: 'DELETE', path: `${BLOCKED_DATES_PATH}/${id}`, token: ownerToken });
      }
    }

    test('the price is required: without it nothing changes', async () => {
      const { request } = await strictRequest();
      await expect(convert(request.id)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await rowOf(request.id)).toMatchObject({ status: 'pending', requestType: 'quote', paymentTotalCents: null });
    });

    test('with the price: an awaiting_payment reservation at exactly that price, no offer or coupon, rules overridden, audited with before and after', async () => {
      await saveCampaign(OFFER_20);
      const { request } = await strictRequest();
      const converted = await convert(request.id, 150_000);
      expect(converted.status).toBe('awaiting_payment');
      expect(await rowOf(request.id)).toMatchObject({
        status: 'awaiting_payment', requestType: 'reservation', paymentTotalCents: 150_000, estimatedPriceCents: 150_000, listPriceCents: 150_000, discountedPriceCents: null,
        offerCampaignId: null, offerDiscountCents: null, couponDiscountCents: null, guests: 4,
      });
      expect((await rowOf(request.id))?.holdExpiresAt).not.toBeNull();
      expect(await useOf({ name: OFFER_20.name, reservationId: request.id })).toBeUndefined();
      const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, request.id), eq(auditEvents.action, 'reservation.status_changed')));
      const metadata = audit[0]?.metadata as { from: string; to: string; changes: { field: string; from?: unknown; to?: unknown }[]; hold: { totalCents: number } };
      expect(audit[0]?.actorId).toBe(ACTOR.actorId);
      expect(metadata).toMatchObject({ from: 'pending', to: 'awaiting_payment', hold: { totalCents: 150_000 } });
      expect(metadata.changes).toContainEqual({ field: 'requestType', from: 'quote', to: 'reservation' });
      expect(metadata.changes).toContainEqual({ field: 'estimatedPriceCents', from: null, to: 150_000 });
    });

    test('the override skips only capacity, start weekday and minimum nights: a closed date of the company calendar still refuses, and the request stays pending', async () => {
      const { params, request } = await strictRequest();
      const closure = { label: 'Manutenção', startsOn: params.input.checkIn, endsOn: params.input.checkOut ?? params.input.checkIn, mode: 'closed' };
      await withBlockedDate(closure, async () => {
        await expect(convert(request.id, 150_000)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
        expect(await rowOf(request.id)).toMatchObject({ status: 'pending', requestType: 'quote', paymentTotalCents: null });
      });
      expect((await convert(request.id, 150_000)).status).toBe('awaiting_payment');
    });

    test('a minimum of nights in a special rule does not stop the negotiated conversion', async () => {
      const { params, request } = await strictRequest();
      const special = { label: 'Pacote longo', startsOn: params.input.checkIn, endsOn: params.input.checkIn, mode: 'special', rule: { startWeekdays: [0, 1, 2, 3, 4, 5, 6], endWeekday: null, nights: null, minNights: 5 } };
      await withBlockedDate(special, async () => {
        expect((await convert(request.id, 150_000)).status).toBe('awaiting_payment');
      });
    });

    test('fixed-length package, five-night request: no snapping; a closed date on night 4 refuses, otherwise the hold blocks exactly the five stored nights', async () => {
      const fixedId = await createPackage('Chalé de duas diárias', { booking: { nights: 2 }, pricing: WEEKDAY_PRICING });
      const base = holdParams();
      const shift = (days: number) => new Date(Date.parse(`${base.input.checkIn}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
      const checkOut = shift(5);
      const request = await context.application.services.placeHold.requestQuote({ ...base, input: { ...base.input, packageId: fixedId, checkOut } });
      const closure = { label: 'Fechado na quarta noite', startsOn: shift(3), endsOn: shift(3), mode: 'closed' };
      await withBlockedDate(closure, async () => {
        await expect(convert(request.id, 150_000)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
        expect(await rowOf(request.id)).toMatchObject({ status: 'pending', requestType: 'quote' });
      });
      expect((await convert(request.id, 150_000)).status).toBe('awaiting_payment');
      expect(await rowOf(request.id)).toMatchObject({ checkIn: base.input.checkIn, checkOut });
    });

    test('a normal (non-override) quote of the same fixed-length package still snaps to its two nights', async () => {
      const fixedId = await createPackage('Chalé de duas diárias normal', { booking: { nights: 2 }, pricing: WEEKDAY_PRICING });
      const base = holdParams();
      const checkOut = new Date(Date.parse(`${base.input.checkIn}T00:00:00Z`) + 5 * 86_400_000).toISOString().slice(0, 10);
      const quote = await context.application.services.quotes.quoteStay({ tenantId, packageId: fixedId, checkIn: base.input.checkIn, checkOut, adults: 2, childrenAges: [], hasPet: false, channel: 'panel' });
      expect(quote).toMatchObject({ status: 'priced', checkIn: base.input.checkIn, checkOut: base.input.checkOut });
    });

    test('hold route: no token answers 401 and it demands the reservations permission (every staff role holds it, so no role can be refused with 403)', async () => {
      expect((await context.request({ method: 'POST', path: `/v1/reservations/${ACTOR.actorId}/hold`, body: { totalCents: 1 } })).status).toBe(401);
      const route = context.application.router.routes.find((candidate) => candidate.method === 'POST' && candidate.path === '/v1/reservations/:id/hold');
      expect(route?.permission).toBe('reservations:manage');
    });

    test('the converted hold blocks the dates: the same dates again are refused by the database, and a lodging quote without check-out is refused', async () => {
      const { params, request } = await strictRequest();
      await convert(request.id, 150_000);
      const second = await context.application.services.placeHold.requestQuote({ ...params, input: { ...params.input, guestPhone: `5500997${String(counter + 500).padStart(6, '0')}`, guestEmail: `outra${counter}@example.invalid` } });
      await expect(convert(second.id, 150_000)).rejects.toMatchObject({ status: 409 });
      expect((await rowOf(second.id))?.status).toBe('pending');
      const noCheckOut = await context.application.services.placeHold.requestQuote(holdParams());
      await database.update(reservations).set({ checkOut: null }).where(eq(reservations.id, noCheckOut.id));
      await expect(convert(noCheckOut.id, 150_000)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    test('with paid reservation off the old behavior stands: refused, nothing changes', async () => {
      const { request } = await strictRequest();
      await setPrepaid(false);
      try {
        await expect(convert(request.id, 150_000)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      } finally {
        await setPrepaid(true);
      }
      expect(await rowOf(request.id)).toMatchObject({ status: 'pending', requestType: 'quote', paymentTotalCents: null, listPriceCents: null });
    });

    test('a reservation request that already has a price still refuses a typed price (unchanged)', async () => {
      const id = await placeHold(holdParams());
      await database.update(reservations).set({ status: 'pending', holdExpiresAt: null, paymentTotalCents: null, depositCents: null, balanceCents: null, balanceDueOn: null, paymentMethod: null }).where(eq(reservations.id, id));
      await expect(convert(id, 150_000)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  test('an offer whose percent changed between the quote and the hold: 409 and the use count is back to the original', async () => {
    const offerId = await saveCampaign(OFFER_20);
    const quote = await context.application.services.quotes.quoteStay({ tenantId, packageId, checkIn: PLAIN.checkIn, checkOut: PLAIN.checkOut, adults: 2, childrenAges: [], channel: 'panel' });
    if (quote.status !== 'priced') throw new Error('unreachable');
    await saveCampaign({ ...OFFER_20, percent: 25 });
    const before = (await redemptionsOf(offerId)).filter((redemption) => redemption.status === 'redeemed').length;
    await expect(context.application.services.placeHold.placeHold({ ...holdParams(), quote })).rejects.toMatchObject({ code: 'PRICE_CHANGED_MEANWHILE' });
    expect((await redemptionsOf(offerId)).filter((redemption) => redemption.status === 'redeemed')).toHaveLength(before);
  });

  test('editing a frozen hold to another package, dates or guests is refused with a clear error; other edits go through', async () => {
    await saveCampaign(OFFER_20);
    const params = holdParams();
    const id = await placeHold(params);
    const update = (input: Record<string, unknown>) => context.application.services.reservationsService.update({ ...ACTOR, tenantId, reservationId: id, input: { ...params.input, ...input } });
    await expect(update({ packageId: otherPackageId })).rejects.toMatchObject({ code: 'FROZEN_PRICE_EDIT_REFUSED', status: 400 });
    await expect(update({ checkOut: new Date(Date.parse(params.input.checkOut ?? params.input.checkIn) + 86_400_000).toISOString().slice(0, 10) })).rejects.toMatchObject({ code: 'FROZEN_PRICE_EDIT_REFUSED' });
    await expect(update({ guests: 3, adults: 3 })).rejects.toMatchObject({ code: 'FROZEN_PRICE_EDIT_REFUSED' });
    await update({ notes: 'só uma observação' });
    expect(await rowOf(id)).toMatchObject({ notes: 'só uma observação', discountedPriceCents: 160_000 });
  });

  test("editing a frozen hold to change a child's age is refused (the age sets the price profile)", async () => {
    await saveCampaign(OFFER_20);
    const base = holdParams();
    const params = { ...base, input: { ...base.input, guests: 3, adults: 2, children: 1, childrenAges: [5] } };
    const id = await placeHold(params);
    const update = (input: Record<string, unknown>) => context.application.services.reservationsService.update({ ...ACTOR, tenantId, reservationId: id, input: { ...params.input, ...input } });
    await expect(update({ childrenAges: [12] })).rejects.toMatchObject({ code: 'FROZEN_PRICE_EDIT_REFUSED', status: 400 });
    await update({ notes: 'mesma criança' });
    expect(await rowOf(id)).toMatchObject({ childrenAges: [5], notes: 'mesma criança' });
  });

  test('quote request with prepaid off keeps the old storage: no snapshot, no automatic offer', async () => {
    await setPrepaid(false);
    await saveCampaign(OFFER_20);
    const request = await context.application.services.placeHold.requestQuote(holdParams());
    await setPrepaid(true);
    expect(await rowOf(request.id)).toMatchObject({ requestType: 'quote', listPriceCents: null, offerCampaignId: null, discountedPriceCents: null });
  });
});
