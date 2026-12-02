// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrders, marketingAttributions, marketingConversionJobs, reservations } from '@/infra/database/schema';
import { MetaConversionsError, type MetaConversionsClient, type SendMetaEventParams } from '@/modules/marketing/metaConversions';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PIXEL_ID = '1234567890123';
const TOKEN = 'conversion-token-for-tests';

const sent: SendMetaEventParams[] = [];
let failure: MetaConversionsError | undefined;
const fakeClient: MetaConversionsClient = {
  async send(params) {
    if (failure) throw failure;
    sent.push(params);
  },
};

let context: TestContext;
let ownerToken: string;
let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `marketing-${ipCounter}`;
}

async function savePixel(metaPixelId: string): Promise<void> {
  const response = await context.request({
    method: 'PUT', path: '/v1/settings/site', token: ownerToken,
    body: { socialLinks: {}, metaPixelId, googleTagId: '', announcement: { isEnabled: false, title: '', message: '', discountText: '', conditions: '', buttonLabel: '', buttonUrl: '', startsOn: '', endsOn: '' } },
  });
  expect(response.status).toBe(200);
}

let phoneSeed = 100;
async function requestReservation(extra: Record<string, unknown>): Promise<string> {
  phoneSeed += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: nextIp(),
    body: { kind: 'event', guestName: 'Paulo Reis', guestPhone: `(00) 97777-${String(phoneSeed).padStart(4, '0')}`, guestEmail: `Paulo.Reis${phoneSeed}@teste.local`, guestCpf: buildValidCpf(610 + phoneSeed), checkIn: '2032-04-10', checkOut: null, guests: 60, notes: '', acceptsPrivacy: true, ...extra },
  });
  expect(response.status).toBe(201);
  return dataOf<{ code: string }>(response.body).code;
}

async function jobs() {
  return database.select().from(marketingConversionJobs);
}

async function makeDue(): Promise<void> {
  await database.execute(sql`UPDATE marketing_conversion_jobs SET next_attempt_at = now() WHERE status = 'pending'`);
}

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { META_CONVERSIONS_API_TOKEN: TOKEN, META_CONVERSIONS_TEST_EVENT_CODE: 'TEST99' }, metaConversionsClient: fakeClient });
  ownerToken = await context.loginAsOwner();
  await savePixel(PIXEL_ID);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('attribution codes', () => {
  test('the site gets a short code for the identifiers it captured; an empty body is refused', async () => {
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/attributions`, ip: nextIp(), body: { utm_source: 'instagram', utm_campaign: 'verao', gclid: 'Cj0KCQ', landingPath: '/pacotes' } });
    expect(created.status).toBe(201);
    const { code } = dataOf<{ code: string }>(created.body);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    const [row] = await database.select().from(marketingAttributions).where(eq(marketingAttributions.code, code));
    expect(row).toMatchObject({ utmSource: 'instagram', utmCampaign: 'verao', gclid: 'Cj0KCQ', landingPath: '/pacotes', kind: 'site' });
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/attributions`, ip: nextIp(), body: { landingPath: '/x' } })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/attributions`, ip: nextIp(), body: { utm_source: 'x'.repeat(201) } })).status).toBe(400);
  });

  test('a reservation request with the code is linked to that attribution; an unknown code is ignored', async () => {
    const { code } = dataOf<{ code: string }>((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/attributions`, ip: nextIp(), body: { utm_source: 'google', fbclid: 'AAA' } })).body);
    const reservationCode = await requestReservation({ attributionCode: code });
    const [linked] = await database.select({ attributionId: reservations.attributionId }).from(reservations).where(eq(reservations.code, reservationCode));
    const [attribution] = await database.select({ id: marketingAttributions.id }).from(marketingAttributions).where(eq(marketingAttributions.code, code));
    expect(linked?.attributionId).toBe(attribution?.id ?? 'missing');
    const unknown = await requestReservation({ attributionCode: 'ZZZZZZ' });
    const [unlinked] = await database.select({ attributionId: reservations.attributionId }).from(reservations).where(eq(reservations.code, unknown));
    expect(unlinked?.attributionId).toBeNull();
  });
});

describe('Meta Conversions API queue', () => {
  test('no consent, no job', async () => {
    const before = (await jobs()).length;
    await requestReservation({ marketingEventId: 'event-no-consent-1' });
    expect((await jobs()).length).toBe(before);
  });

  test('with consent a durable job is stored without personal data and sent with hashed contact data and the same event id', async () => {
    const reservationCode = await requestReservation({ marketingEventId: 'event-consent-0001', adsConsent: true, metaBrowserId: 'fb.1.1700000000.1', metaClickId: 'fb.1.1700000000.AbC' });
    const [job] = (await jobs()).filter((row) => row.eventId === 'event-consent-0001');
    expect(job).toMatchObject({ eventName: 'reservation_request_sent', entityKind: 'reservation', status: 'pending', attempts: 0 });
    expect(JSON.stringify(job)).not.toContain('Paulo');
    expect(JSON.stringify(job)).not.toContain('97777');
    await context.application.marketingConversions.drain();
    const delivered = sent.find((call) => call.event.event_id === 'event-consent-0001');
    expect(delivered).toMatchObject({ pixelId: PIXEL_ID, accessToken: TOKEN, testEventCode: 'TEST99' });
    expect(delivered?.event).toMatchObject({ event_name: 'Lead', action_source: 'website', custom_data: { content_category: 'reservation' } });
    expect(delivered?.event.user_data['fbp']).toBe('fb.1.1700000000.1');
    expect(JSON.stringify(delivered?.event)).not.toContain('teste.local');
    const [done] = (await jobs()).filter((row) => row.eventId === 'event-consent-0001');
    expect(done).toMatchObject({ status: 'done', attempts: 1, lastError: null });
    expect(reservationCode).toBeTruthy();
  });

  test('the same event id never makes a second job or a second send', async () => {
    const before = sent.length;
    await requestReservation({ marketingEventId: 'event-twice-00001', adsConsent: true });
    await requestReservation({ marketingEventId: 'event-twice-00001', adsConsent: true });
    expect((await jobs()).filter((row) => row.eventId === 'event-twice-00001')).toHaveLength(1);
    await context.application.marketingConversions.drain();
    expect(sent.length - before).toBe(1);
  });

  test('a temporary failure backs off and retries; a refusal fails the job for good and warns the team', async () => {
    failure = new MetaConversionsError(true, 'http_503');
    await requestReservation({ marketingEventId: 'event-retry-0001', adsConsent: true });
    await context.application.marketingConversions.drain();
    const [waiting] = (await jobs()).filter((row) => row.eventId === 'event-retry-0001');
    expect(waiting).toMatchObject({ status: 'pending', attempts: 1, lastError: 'temporary' });
    expect(waiting?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 20_000);
    expect(await context.application.marketingConversions.processNext()).toBe(false);
    failure = undefined;
    await makeDue();
    await context.application.marketingConversions.drain();
    expect((await jobs()).find((row) => row.eventId === 'event-retry-0001')).toMatchObject({ status: 'done', attempts: 2 });

    failure = new MetaConversionsError(false, 'http_400');
    await requestReservation({ marketingEventId: 'event-refused-001', adsConsent: true });
    await context.application.marketingConversions.drain();
    expect((await jobs()).find((row) => row.eventId === 'event-refused-001')).toMatchObject({ status: 'failed', lastError: 'rejected' });
    failure = undefined;
  });

  test('attempts run out after the maximum and the job fails as exhausted', async () => {
    failure = new MetaConversionsError(true, 'network');
    await requestReservation({ marketingEventId: 'event-exhaust-001', adsConsent: true });
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await makeDue();
      await context.application.marketingConversions.drain();
    }
    expect((await jobs()).find((row) => row.eventId === 'event-exhaust-001')).toMatchObject({ status: 'failed', attempts: 6, lastError: 'exhausted' });
    failure = undefined;
  });

  test('a job whose handling throws counts its attempts and ends failed instead of being reclaimed forever', async () => {
    await requestReservation({ marketingEventId: 'event-throws-001', adsConsent: true });
    const queue = context.application.marketingConversions;
    Object.assign(queue, { loadContact: async (): Promise<never> => { throw new Error('database unavailable'); } });
    try {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await makeDue();
        await queue.drain();
      }
    } finally {
      Reflect.deleteProperty(queue, 'loadContact');
    }
    expect((await jobs()).find((row) => row.eventId === 'event-throws-001')).toMatchObject({ status: 'failed', attempts: 6, lastError: 'exhausted' });
  });

  test('a job whose lease expired (worker died) is taken again', async () => {
    await requestReservation({ marketingEventId: 'event-lease-0001', adsConsent: true });
    await database.execute(sql`UPDATE marketing_conversion_jobs SET status = 'sending', taken_until = now() - interval '1 minute' WHERE event_id = 'event-lease-0001'`);
    await context.application.marketingConversions.drain();
    expect((await jobs()).find((row) => row.eventId === 'event-lease-0001')?.status).toBe('done');
  });

  test('without the company pixel id nothing is queued', async () => {
    await savePixel('');
    const before = (await jobs()).length;
    await requestReservation({ marketingEventId: 'event-nopixel-01', adsConsent: true });
    expect((await jobs()).length).toBe(before);
    await savePixel(PIXEL_ID);
  });

  test('a malformed event id is refused at the boundary', async () => {
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: nextIp(), body: { kind: 'event', guestName: 'Paulo Reis', guestPhone: '(00) 97777-0999', guestCpf: buildValidCpf(999), checkIn: '2032-04-10', guests: 5, acceptsPrivacy: true, marketingEventId: '<script>' } });
    expect(response.status).toBe(400);
  });
});

describe('advance orders attribution column', () => {
  test('the column exists and is empty by default', async () => {
    const rows = await database.select({ attributionId: advanceOrders.attributionId }).from(advanceOrders).limit(1);
    expect(rows.every((row) => row.attributionId === null)).toBe(true);
  });
});
