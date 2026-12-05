// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Security review of the payment flow (2026-12-05): the status route is read-only and keyed by its token, the public limits count in Postgres,
// one network cannot keep the calendar blocked with many phones, and the optional captcha refuses a script.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { rateLimitBuckets, reservations, tenants } from '@/infra/database/schema';
import { CAPTCHA_FIELD, createCaptchaVerifier, type CaptchaFetch } from '@/infra/http/captcha';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { buildPaymentStatusToken } from '@/modules/payments/paymentStatusToken';
import type { PlaceHoldParams } from '@/modules/reservations/placeHold.service';
import { BOOKING_RULES_DEFAULTS } from '@/shared/booking/bookingRules.constant';
import { RateLimitedError, ValidationError } from '@/shared/errors/AppError';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NOW = new Date('2030-06-15T15:00:00Z');
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const WEEK_MILLISECONDS = 7 * 86_400_000;

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;

function siteHold(ip: string): PlaceHoldParams {
  counter += 1;
  const start = new Date(Date.UTC(2031, 0, 6) + counter * WEEK_MILLISECONDS);
  return {
    tenantId, channel: 'site', ip,
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Fictício', guestPhone: `5500998${String(counter).padStart(6, '0')}`, guestEmail: `guarda${counter}@example.invalid`,
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * 86_400_000).toISOString().slice(0, 10), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '',
    },
  };
}

const placeHold = (params: PlaceHoldParams) => context.application.services.placeHold.holdOrRequest(params);

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, maxActiveHoldsPerIp: 2 } })).status).toBe(200);
  const created = await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da auditoria', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  });
  packageId = created.id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
}, 60_000);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('payment status route', () => {
  test('answers only with the token of that reservation, and only reads', async () => {
    const { reservation, isHold } = await placeHold(siteHold('10.0.0.1'));
    expect(isHold).toBe(true);
    const path = `/v1/public/${SLUG}/reservation-requests/${reservation.code}/status`;
    const token = buildPaymentStatusToken({ secret: environment.JWT_SECRET, reservationId: reservation.id });
    const before = (await database.select().from(reservations).where(eq(reservations.id, reservation.id)))[0];

    const ok = await context.request({ method: 'GET', path: `${path}?token=${encodeURIComponent(token)}` });
    expect(ok.status).toBe(200);
    expect(dataOf<{ status: string }>(ok.body).status).toBe('awaiting_payment');

    const other = buildPaymentStatusToken({ secret: environment.JWT_SECRET, reservationId: '00000000-0000-4000-8000-000000000000' });
    const forged = buildPaymentStatusToken({ secret: 'not-the-secret-of-this-deploy-0000000000', reservationId: reservation.id });
    const expired = buildPaymentStatusToken({ secret: environment.JWT_SECRET, reservationId: reservation.id, now: new Date(Date.now() - 5 * 3_600_000) });
    for (const wrong of ['', 'abc', other, forged, expired, `${token}x`]) {
      expect((await context.request({ method: 'GET', path: `${path}?token=${encodeURIComponent(wrong)}` })).status).toBe(404);
    }
    // No other verb exists on the route: nobody changes a reservation through it.
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const response = await context.request({ method, path: `${path}?token=${encodeURIComponent(token)}`, body: { status: 'confirmed' } });
      expect([404, 405]).toContain(response.status);
    }
    const after = (await database.select().from(reservations).where(eq(reservations.id, reservation.id)))[0];
    expect(after?.status).toBe(before?.status);
    expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
  });
});

describe('unpaid site holds per network', () => {
  test('a third hold from the same network is refused; another network and the panel still place theirs', async () => {
    const ip = '10.0.0.77';
    expect((await placeHold(siteHold(ip))).isHold).toBe(true);
    expect((await placeHold(siteHold(ip))).isHold).toBe(true);
    await expect(placeHold(siteHold(ip))).rejects.toMatchObject({ code: 'ACTIVE_HOLDS_PER_NETWORK_LIMIT_REACHED', status: 409 });
    expect((await placeHold(siteHold('10.0.0.78'))).isHold).toBe(true);
    expect((await placeHold({ ...siteHold(ip), channel: 'panel' })).isHold).toBe(true);
  });

  test('the site hold lasts one hour by default', () => {
    expect(BOOKING_RULES_DEFAULTS.holdMinutesByChannel.site).toBe(60);
  });
});

describe('persistent rate limiter', () => {
  test('two instances of the same scope share one count in Postgres', async () => {
    const first = createPersistentRateLimiter({ scope: 'test.shared', limit: 2, windowMs: 60_000 });
    const second = createPersistentRateLimiter({ scope: 'test.shared', limit: 2, windowMs: 60_000 });
    await first.consume('203.0.113.5');
    await second.consume('203.0.113.5');
    await expect(first.consume('203.0.113.5')).rejects.toBeInstanceOf(RateLimitedError);
    await expect(second.check('203.0.113.5')).rejects.toBeInstanceOf(RateLimitedError);
    await first.consume('203.0.113.6');
    const rows = await database.select().from(rateLimitBuckets).where(eq(rateLimitBuckets.scope, 'test.shared'));
    // The key is stored only as a hash.
    expect(rows.every((row) => row.keyHash.length === 64 && !row.keyHash.includes('203.0.113'))).toBe(true);
  });

  test('the coupon check on the quote with a typed contact is limited per network', async () => {
    const ip = '10.0.0.99';
    const body = { packageId, checkIn: '2031-09-01', checkOut: '2031-09-03', adults: 2, childrenAges: [], couponCode: 'NAOEXISTE', contact: { phone: '5500990000123' } };
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) statuses.push((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/quotes`, ip: `${ip}`, body })).status);
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('captcha', () => {
  const answer = (payload: unknown, status = 200): CaptchaFetch => async () => new Response(JSON.stringify(payload), { status });

  test('off without a secret', async () => {
    await createCaptchaVerifier({ secretKey: undefined }).assertHuman({ token: undefined, ip: '1.1.1.1' });
  });

  test('a missing or rejected token is refused on its field', async () => {
    const verifier = createCaptchaVerifier({ secretKey: 'secret', fetch: answer({ success: false }) });
    for (const token of [undefined, '', 'bad']) {
      const error = await verifier.assertHuman({ token, ip: '1.1.1.1' }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).details).toMatchObject({ field: CAPTCHA_FIELD });
    }
  });

  test('an accepted token passes, and Cloudflare down does not lose the booking', async () => {
    await createCaptchaVerifier({ secretKey: 'secret', fetch: answer({ success: true }) }).assertHuman({ token: 'ok', ip: '1.1.1.1' });
    await createCaptchaVerifier({ secretKey: 'secret', fetch: answer({}, 503) }).assertHuman({ token: 'ok', ip: '1.1.1.1' });
    await createCaptchaVerifier({ secretKey: 'secret', fetch: async () => { throw new TypeError('network'); } }).assertHuman({ token: 'ok', ip: '1.1.1.1' });
  });
});
