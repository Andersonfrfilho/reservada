// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, like, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { DATABASE_POOL_SIZE } from '@/infra/database/databasePool.constant';
import { auditEvents, reservations, tenants, whatsappOutboundJobs } from '@/infra/database/schema';
import { COUPONS_BASE_PATH, DEFAULT_LEAD_TAG, LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { toModuleWindow } from '@/modules/campaigns/campaignWindow';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { BOT_TEXT_DEFINITIONS } from '@/modules/bot/shared/botTexts.constant';
import { isNotificationDedupeConflict } from '@/modules/mail/dedupeConflict';
import { createHoldExpiredNotifier } from '@/modules/reservations/holdExpiredNotifier';
import { createExpireHoldHandler, OverdueHoldSweep, type HoldExpiredNotifier } from '@/modules/reservations/holdExpiry.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { HOLD_TRANSACTION_CONCURRENCY, PlaceHoldService, type PlaceHoldParams } from '@/modules/reservations/placeHold.service';
import { createHoldExpiredSender } from '@/modules/whatsapp/guestHoldExpiredWhatsApp';
import { HOLD_EXPIRED_TEMPLATE } from '@/modules/whatsapp/templates/reservationTemplates';

import { listOutbox, settleMail, waitForMail } from './mailSupport';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const START = new Date('2030-06-15T15:00:00Z');
const HOUR_MILLISECONDS = 3_600_000;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const CAMPAIGNS_PATH = `${COUPONS_BASE_PATH}/campaigns`;
const COUPON_CODE = 'EXPIRA10';

let current = START;
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;
// Each test takes its own stretch of dates, so holds from one never collide with another.
let dayCursor = 0;

const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];
const expireHoldJobOf = async (reservationId: string): Promise<JobRecord> => {
  const jobs = await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
  const job = jobs.find((candidate) => candidate.kind === 'expire_hold');
  if (!job) throw new Error('no expire_hold job');
  return job;
};
const auditCountOf = async (reservationId: string): Promise<number> =>
  (await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.status_changed')))).length;
const makeDueByDatabaseClock = (reservationId: string) =>
  database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, reservationId));

function nextDates(): { checkIn: string; checkOut: string } {
  dayCursor += 1;
  const start = new Date(Date.UTC(2032, 0, 1) + dayCursor * 3 * 86_400_000);
  return { checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * 86_400_000).toISOString().slice(0, 10) };
}

function holdParams(extra: { readonly couponCode?: string } = {}): PlaceHoldParams {
  counter += 1;
  return {
    tenantId, channel: 'panel', ip: '127.0.0.1',
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Fictício', guestPhone: `00998${String(counter).padStart(6, '0')}`, guestEmail: `hospede${counter}@example.invalid`,
      ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '', ...(extra.couponCode ? { couponCode: extra.couponCode } : {}),
    },
  };
}

// A service with no injected clock: the database clock decides what has lapsed, as in production.
function realClockPlaceHold(): PlaceHoldService {
  const services = context.application.services;
  return new PlaceHoldService({ database, reservationsService: services.reservationsService, quotes: services.quotes, tenantsService: services.tenantsService, scheduler: context.application.reservationJobs.scheduler });
}

async function placeHold(params: PlaceHoldParams): Promise<string> {
  const result = await context.application.services.placeHold.holdOrRequest(params);
  expect(result.isHold).toBe(true);
  return result.reservation.id;
}

function recordingNotifier(): { readonly notifier: HoldExpiredNotifier; readonly calls: { reservationId: string; holdNonce: string }[] } {
  const calls: { reservationId: string; holdNonce: string }[] = [];
  return { calls, notifier: async ({ reservationId, holdNonce }) => { calls.push({ reservationId, holdNonce }); } };
}

function handlerWith(notifyGuest: HoldExpiredNotifier, reservationsService: Pick<ReservationsService, 'releaseCoupon' | 'publish'> = context.application.services.reservationsService) {
  return createExpireHoldHandler({ database, scheduler: context.application.reservationJobs.scheduler, reservationsService, notifyGuest });
}

// The composition the application wires: the real notifier over the real mail service and the durable WhatsApp queue.
function realHandler() {
  const { services, whatsapp } = context.application;
  return handlerWith(createHoldExpiredNotifier({ mail: services.mailService, outbound: whatsapp.outbound }));
}

const run = (handler: ReturnType<typeof handlerWith>, job: JobRecord) => handler({ job, signal: new AbortController().signal });

const queuedNotices = async (reservationId: string): Promise<number> =>
  (await database.select().from(whatsappOutboundJobs).where(and(eq(whatsappOutboundJobs.reservationId, reservationId), like(whatsappOutboundJobs.idempotencyKey, 'wa:hold-expired:%')))).length;

async function expiryMailsTo(email: string): Promise<number> {
  return (await listOutbox()).filter((mail) => mail.toAddress === email && mail.subject.includes('reserva') && mail.subject.includes('terminou')).length;
}

async function saveCampaign(): Promise<void> {
  const body = {
    name: 'Expira', title: 'Desconto', text: 'Desconto.', terms: '', isActive: true, isAutomatic: false,
    ...toModuleWindow({ validFrom: '2030-01-01', validTo: '2040-12-31', timezone: 'America/Sao_Paulo' }), usageLimitTotal: null,
    discount: { kind: 'percent', value: 10, maxDiscountCents: null, minSubtotalCents: null }, fixedCode: COUPON_CODE, leadTag: DEFAULT_LEAD_TAG,
    leadCapture: { enabled: true, fields: { name: 'optional', phone: 'required', email: 'required' }, consentText: LEAD_CONSENT_TEXT },
  };
  const response = await context.request({ method: 'POST', path: CAMPAIGNS_PATH, token: ownerToken, body });
  expect(response.status).toBeLessThan(300);
}

async function couponStatusOf(reservationId: string): Promise<string | undefined> {
  const campaigns = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token: ownerToken })).body);
  const listed = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaigns[0]?.id}/redemptions?pageSize=100`, token: ownerToken });
  return dataOf<{ orderRef: { id: string }; status: string }[]>(listed.body).find((redemption) => redemption.orderRef.id === reservationId)?.status;
}

beforeAll(async () => {
  context = await createTestContext({ now: () => current });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da expiração', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  const enabled = await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } });
  expect(enabled.status).toBe(200);
  await saveCampaign();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('expire_hold on a hold past its deadline', () => {
  test('marks it expired, audits the system as the actor, cancels the other timers and tells the guest once', async () => {
    const reservationId = await placeHold(holdParams());
    await context.application.reservationJobs.scheduler.schedule({ kind: 'charge_balance', tenantId, reservationId, runAt: new Date(Date.now() + 24 * HOUR_MILLISECONDS) });
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    const { notifier, calls } = recordingNotifier();
    await run(handlerWith(notifier), job);
    expect((await rowOf(reservationId))?.status).toBe('expired');
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.status_changed')));
    expect(audit).toMatchObject({ actorKind: 'system', metadata: { from: 'awaiting_payment', to: 'expired', origin: 'hold_timer' } });
    const kinds = new Map((await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId })).map((candidate) => [candidate.kind, candidate.status]));
    expect(kinds.get('charge_balance')).toBe('cancelled');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.holdNonce).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('gives the typed coupon use back', async () => {
    const reservationId = await placeHold(holdParams({ couponCode: COUPON_CODE }));
    expect(await couponStatusOf(reservationId)).toBe('redeemed');
    await makeDueByDatabaseClock(reservationId);
    await run(handlerWith(recordingNotifier().notifier), await expireHoldJobOf(reservationId));
    expect(await couponStatusOf(reservationId)).toBe('released');
  });

  test('the same person can use the coupon again after the hold expired, and only once', async () => {
    const first = holdParams({ couponCode: COUPON_CODE });
    const expiredId = await placeHold(first);
    await makeDueByDatabaseClock(expiredId);
    await run(handlerWith(recordingNotifier().notifier), await expireHoldJobOf(expiredId));
    const again = { ...first, input: { ...first.input, ...nextDates() } };
    const secondId = await placeHold(again);
    expect(await couponStatusOf(secondId)).toBe('redeemed');
    expect((await rowOf(secondId))?.couponDiscountPercent).toBe(10);
    const third = { ...first, input: { ...first.input, ...nextDates() } };
    await expect(context.application.services.placeHold.holdOrRequest(third)).rejects.toThrow();
  });

  test('a late payment that reopens the expired hold takes the coupon use again', async () => {
    const reservationId = await placeHold(holdParams({ couponCode: COUPON_CODE }));
    await makeDueByDatabaseClock(reservationId);
    await run(handlerWith(recordingNotifier().notifier), await expireHoldJobOf(reservationId));
    expect(await couponStatusOf(reservationId)).toBe('released');
    const { changed } = await context.application.services.reservationsService.setStatusBySystem({ tenantId, reservationId, from: ['expired'], to: 'confirmed', origin: 'stripe', reason: 'late payment' });
    expect(changed).toBe(true);
    expect(await couponStatusOf(reservationId)).toBe('redeemed');
  });
});

describe('expire_hold re-reads the status and does nothing when there is nothing to do', () => {
  test.each(['confirmed', 'cancelled', 'refused', 'pending'] as const)('%s: untouched, no audit, no notice', async (status) => {
    const reservationId = await placeHold(holdParams());
    await makeDueByDatabaseClock(reservationId);
    await database.update(reservations).set({ status }).where(eq(reservations.id, reservationId));
    const before = await auditCountOf(reservationId);
    const { notifier, calls } = recordingNotifier();
    await run(handlerWith(notifier), await expireHoldJobOf(reservationId));
    expect((await rowOf(reservationId))?.status).toBe(status);
    expect(await auditCountOf(reservationId)).toBe(before);
    expect(calls).toEqual([]);
  });

  test('deadline moved later (a newer timer exists): untouched, no notice', async () => {
    const reservationId = await placeHold(holdParams());
    await database.update(reservations).set({ holdExpiresAt: new Date('2031-01-01T00:00:00Z') }).where(eq(reservations.id, reservationId));
    const { notifier, calls } = recordingNotifier();
    await run(handlerWith(notifier), await expireHoldJobOf(reservationId));
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
    expect(calls).toEqual([]);
  });

  test('deadline not reached by the database clock yet: fails to be retried, nothing changes', async () => {
    const reservationId = await placeHold(holdParams());
    const { notifier, calls } = recordingNotifier();
    await expect(run(handlerWith(notifier), await expireHoldJobOf(reservationId))).rejects.toThrow('not reached');
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
    expect(calls).toEqual([]);
  });

  test('a reservation that no longer exists is a permanent failure, not a retry', async () => {
    const reservationId = await placeHold(holdParams());
    const job = await expireHoldJobOf(reservationId);
    await expect(run(handlerWith(recordingNotifier().notifier), { ...job, reference: { type: 'reservation', id: '00000000-0000-4000-8000-000000000000' } })).rejects.toBeInstanceOf(PermanentJobError);
  });

  test('already expired by another hold: tells the guest, changes nothing else', async () => {
    const reservationId = await placeHold(holdParams());
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, reservationId));
    const before = await auditCountOf(reservationId);
    const { notifier, calls } = recordingNotifier();
    await run(handlerWith(notifier), await expireHoldJobOf(reservationId));
    expect(await auditCountOf(reservationId)).toBe(before);
    expect(calls).toHaveLength(1);
  });
});

describe('the notice never goes out twice', () => {
  test('retry and a concurrent double run queue one WhatsApp job and send one e-mail', async () => {
    const params = holdParams();
    const reservationId = await placeHold(params);
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    const handler = realHandler();
    await Promise.all([run(handler, job), run(handler, job)]);
    await run(handler, job);
    expect((await rowOf(reservationId))?.status).toBe('expired');
    expect(await queuedNotices(reservationId)).toBe(1);
    const email = params.input.guestEmail ?? '';
    const mail = await waitForMail((candidate) => candidate.toAddress === email);
    expect(mail.subject).toContain('terminou');
    expect(mail.html).toContain('Reservar novamente');
    await settleMail();
    expect(await expiryMailsTo(email)).toBe(1);
    const [row] = await database.select().from(whatsappOutboundJobs).where(eq(whatsappOutboundJobs.reservationId, reservationId));
    expect(row).toMatchObject({ kind: 'template', templateName: HOLD_EXPIRED_TEMPLATE, body: '' });
  });

  test('a notifier that fails once makes the timer retry, and the retry sends exactly one notice', async () => {
    const reservationId = await placeHold(holdParams());
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    let isFirst = true;
    const real = createHoldExpiredNotifier({ mail: context.application.services.mailService, outbound: context.application.whatsapp.outbound });
    const handler = handlerWith(async (notice) => {
      if (isFirst) { isFirst = false; throw new Error('queue unavailable'); }
      await real(notice);
    });
    await expect(run(handler, job)).rejects.toThrow('queue unavailable');
    expect((await rowOf(reservationId))?.status).toBe('expired');
    expect(await queuedNotices(reservationId)).toBe(0);
    await run(handler, job);
    await run(handler, job);
    expect(await queuedNotices(reservationId)).toBe(1);
  });
});

describe('failures are retried, never swallowed', () => {
  test('a mail that cannot be queued rejects the timer; the retry sends exactly one mail and one WhatsApp job', async () => {
    const params = holdParams();
    const reservationId = await placeHold(params);
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    const { mailService } = context.application.services;
    let isFirst = true;
    const flaky = {
      sendGuestReservationMailOrThrow: async (mail: Parameters<typeof mailService.sendGuestReservationMailOrThrow>[0]) => {
        if (isFirst) { isFirst = false; throw new Error('mail queue unavailable'); }
        await mailService.sendGuestReservationMailOrThrow(mail);
      },
    };
    const handler = handlerWith(createHoldExpiredNotifier({ mail: flaky, outbound: context.application.whatsapp.outbound }));
    await expect(run(handler, job)).rejects.toThrow('mail queue unavailable');
    await run(handler, job);
    const email = params.input.guestEmail ?? '';
    await waitForMail((candidate) => candidate.toAddress === email);
    await settleMail();
    expect(await expiryMailsTo(email)).toBe(1);
    expect(await queuedNotices(reservationId)).toBe(1);
  });

  test('the e-mail is not sent for a reservation that is no longer expired (reopened)', async () => {
    const params = holdParams();
    const reservationId = await placeHold(params);
    await context.application.services.mailService.sendGuestReservationMailOrThrow({
      tenantId, reservationId, templateKey: 'mail.guest.hold-expired', dedupeSuffix: 'reopened', buttons: 'rebook', onlyIfStatus: 'expired',
    });
    await settleMail();
    expect(await expiryMailsTo(params.input.guestEmail ?? '')).toBe(0);
  });

  test('a coupon release that fails on the first run is recovered by the retry, and the notice goes out once', async () => {
    const reservationId = await placeHold(holdParams({ couponCode: COUPON_CODE }));
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    const real = context.application.services.reservationsService;
    let isFirst = true;
    const flakyReservations = {
      publish: real.publish.bind(real),
      releaseCoupon: async (target: Parameters<ReservationsService['releaseCoupon']>[0]) => {
        if (isFirst) { isFirst = false; throw new Error('coupon module unavailable'); }
        await real.releaseCoupon(target);
      },
    };
    const { notifier, calls } = recordingNotifier();
    const handler = handlerWith(notifier, flakyReservations);
    await expect(run(handler, job)).rejects.toThrow('coupon module unavailable');
    expect(await couponStatusOf(reservationId)).toBe('redeemed');
    expect(calls).toEqual([]);
    await run(handler, job);
    expect(await couponStatusOf(reservationId)).toBe('released');
    expect(calls).toHaveLength(1);
  });
});

describe('with the worker stopped, then started later', () => {
  test('a lapsed hold never blocks a new request; the swept hold keeps its timer and the worker tells the guest once afterwards', async () => {
    const params = holdParams({ couponCode: COUPON_CODE });
    const dates = { checkIn: params.input.checkIn, checkOut: params.input.checkOut };
    const sweptId = await placeHold(params);
    expect(await couponStatusOf(sweptId)).toBe('redeemed');
    await makeDueByDatabaseClock(sweptId);
    const next = holdParams();
    const result = await realClockPlaceHold().holdOrRequest({ ...next, input: { ...next.input, ...dates } });
    expect(result.isHold).toBe(true);
    expect((await rowOf(sweptId))?.status).toBe('expired');
    // The sweep gives the typed coupon use back once the new hold is committed.
    expect(await couponStatusOf(sweptId)).toBe('released');
    const job = await expireHoldJobOf(sweptId);
    expect(job.status).toBe('pending');
    expect(await queuedNotices(sweptId)).toBe(0);
    // The worker starts later: the timer is due, the notice goes out once, and a duplicate delivery adds nothing.
    await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
    await context.application.reservationJobs.worker.runOnce();
    expect((await expireHoldJobOf(sweptId)).status).toBe('done');
    expect(await queuedNotices(sweptId)).toBe(1);
    await run(realHandler(), job);
    expect(await queuedNotices(sweptId)).toBe(1);
    expect((await rowOf(sweptId))?.status).toBe('expired');
    expect(await auditCountOf(sweptId)).toBe(1);
  });

  test('the worker runs the real handler for a due hold: expired, notified, job done', async () => {
    const reservationId = await placeHold(holdParams());
    await makeDueByDatabaseClock(reservationId);
    const job = await expireHoldJobOf(reservationId);
    await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
    await context.application.reservationJobs.worker.runOnce();
    expect((await rowOf(reservationId))?.status).toBe('expired');
    expect((await expireHoldJobOf(reservationId)).status).toBe('done');
    expect(await queuedNotices(reservationId)).toBe(1);
  });
});

describe('the WhatsApp notice', () => {
  const DEFAULT_BODY = BOT_TEXT_DEFINITIONS.reservation_hold_expired.defaultBody;

  async function expiredRow(): Promise<string> {
    const reservationId = await placeHold(holdParams());
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, reservationId));
    return reservationId;
  }

  const ALL_LANGUAGES: ReadonlySet<string> = new Set(['pt_BR', 'en_US', 'es', 'zh_CN']);

  function senderWith(overrides: { readonly isWindowOpen: boolean; readonly approved: ReadonlySet<string> | undefined; readonly languages?: ReadonlySet<string>; readonly isDeliveryEnabled?: boolean }) {
    const sent: { kind: string; body: string; templateName?: string; languageCode?: string }[] = [];
    const localesSeen: (string | undefined)[] = [];
    const sender = createHoldExpiredSender({
      database, isDeliveryEnabled: overrides.isDeliveryEnabled ?? true, bookingUrl: () => 'https://site.example.invalid/', approvedTemplates: { approvedNames: async () => overrides.approved, approvedLanguages: async (name) => overrides.languages ?? (overrides.approved?.has(name) ? ALL_LANGUAGES : overrides.approved === undefined ? undefined : new Set<string>()), categories: async () => new Map() },
      botTexts: { renderBotText: async ({ variables, locale }) => { localesSeen.push(locale); return `${DEFAULT_BODY} ${variables?.['reservationCode']} ${variables?.['bookingUrl']}`; } },
      conversationsService: {
        windowStateForPhone: async () => ({ conversationId: null, isWindowOpen: overrides.isWindowOpen }),
        sendSystemText: async ({ body }) => { sent.push({ kind: 'text', body }); },
        sendSystemTemplate: async ({ templateName, renderedBody, languageCode }) => { sent.push({ kind: 'template', body: renderedBody, templateName, languageCode }); },
      },
    });
    return { sender, sent, localesSeen };
  }

  test('inside the 24 h window the editable text goes out with the code and the booking link', async () => {
    const reservationId = await expiredRow();
    const { sender, sent } = senderWith({ isWindowOpen: true, approved: new Set() });
    await sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    const code = (await rowOf(reservationId))?.code ?? '';
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: 'text' });
    expect(sent[0]?.body).toContain(code);
    expect(sent[0]?.body).toContain('https://site.example.invalid/');
  });

  test('outside the window the approved template goes out; not approved, nothing (the e-mail still reaches the guest)', async () => {
    const reservationId = await expiredRow();
    const approved = senderWith({ isWindowOpen: false, approved: new Set([HOLD_EXPIRED_TEMPLATE]) });
    await approved.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(approved.sent).toHaveLength(1);
    expect(approved.sent[0]).toMatchObject({ kind: 'template', templateName: HOLD_EXPIRED_TEMPLATE });
    const refused = senderWith({ isWindowOpen: false, approved: new Set() });
    await refused.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(refused.sent).toEqual([]);
    const unknown = senderWith({ isWindowOpen: false, approved: undefined });
    await unknown.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(unknown.sent).toHaveLength(1);
  });

  test('the notice follows the contact language (pt fallback for an unknown one), in the text and in the template', async () => {
    const expected = { 'pt-BR': 'pt_BR', en: 'en_US', es: 'es', 'zh-CN': 'zh_CN' } as const;
    for (const [locale, languageCode] of Object.entries(expected)) {
      const reservationId = await expiredRow();
      await database.update(reservations).set({ locale }).where(eq(reservations.id, reservationId));
      const open = senderWith({ isWindowOpen: true, approved: undefined });
      await open.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
      expect(open.localesSeen).toEqual([locale]);
      const closed = senderWith({ isWindowOpen: false, approved: undefined });
      await closed.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
      expect(closed.sent[0]).toMatchObject({ kind: 'template', templateName: HOLD_EXPIRED_TEMPLATE, languageCode });
      expect(closed.sent[0]?.body).toContain((await rowOf(reservationId))?.code ?? '?');
    }
    const unknownId = await expiredRow();
    await database.update(reservations).set({ locale: 'fr' }).where(eq(reservations.id, unknownId));
    const fallback = senderWith({ isWindowOpen: false, approved: undefined });
    await fallback.sender({ tenantId, reservationId: unknownId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(fallback.sent[0]).toMatchObject({ languageCode: 'pt_BR' });
  });

  test('template approval is checked by language: the contact language, else the pt_BR variant, else e-mail only', async () => {
    const reservationId = await expiredRow();
    await database.update(reservations).set({ locale: 'en' }).where(eq(reservations.id, reservationId));
    const own = senderWith({ isWindowOpen: false, approved: new Set([HOLD_EXPIRED_TEMPLATE]), languages: new Set(['en_US', 'pt_BR']) });
    await own.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(own.sent[0]).toMatchObject({ languageCode: 'en_US' });
    const fallback = senderWith({ isWindowOpen: false, approved: new Set([HOLD_EXPIRED_TEMPLATE]), languages: new Set(['pt_BR']) });
    await fallback.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(fallback.sent).toHaveLength(1);
    expect(fallback.sent[0]).toMatchObject({ languageCode: 'pt_BR' });
    expect(fallback.sent[0]?.body).toContain('Oi,');
    const none = senderWith({ isWindowOpen: false, approved: new Set([HOLD_EXPIRED_TEMPLATE]), languages: new Set(['es']) });
    await none.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(none.sent).toEqual([]);
  });

  test('a reservation that is no longer expired (reopened) and staging/development send nothing', async () => {
    const reservationId = await expiredRow();
    const staging = senderWith({ isWindowOpen: true, approved: undefined, isDeliveryEnabled: false });
    await staging.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(staging.sent).toEqual([]);
    await database.update(reservations).set({ status: 'awaiting_payment' }).where(eq(reservations.id, reservationId));
    const reopened = senderWith({ isWindowOpen: true, approved: undefined });
    await reopened.sender({ tenantId, reservationId, templateName: HOLD_EXPIRED_TEMPLATE });
    expect(reopened.sent).toEqual([]);
  });

  test('the editable text carries the code and the link variables', () => {
    expect(DEFAULT_BODY).toContain('{{reservationCode}}');
    expect(DEFAULT_BODY).toContain('{{bookingUrl}}');
    expect(BOT_TEXT_DEFINITIONS.reservation_hold_expired.placeholders).toEqual(['{{reservationCode}}', '{{bookingUrl}}']);
  });
});

describe('connection pool', () => {
  test('a burst of holds can need two connections each and still leaves part of the pool free', () => {
    expect(HOLD_TRANSACTION_CONCURRENCY).toBeGreaterThanOrEqual(1);
    expect(HOLD_TRANSACTION_CONCURRENCY * 2).toBeLessThan(DATABASE_POOL_SIZE);
  });
});

describe('dedupe conflict', () => {
  test('only a unique violation on the notification dedupe index counts as already queued', () => {
    const conflict = { code: '23505', constraint_name: 'idx_notifications_dedupe' };
    expect(isNotificationDedupeConflict(conflict)).toBe(true);
    expect(isNotificationDedupeConflict(Object.assign(new Error('Failed query'), { cause: conflict }))).toBe(true);
    expect(isNotificationDedupeConflict({ code: '23505', constraint_name: 'other_index' })).toBe(false);
    expect(isNotificationDedupeConflict({ code: '40001', constraint_name: 'idx_notifications_dedupe' })).toBe(false);
    expect(isNotificationDedupeConflict(new Error('connection lost'))).toBe(false);
  });
});

describe('OverdueHoldSweep', () => {
  const sweepWith = (notifyGuest: HoldExpiredNotifier) => new OverdueHoldSweep({ database, scheduler: context.application.reservationJobs.scheduler, reservationsService: context.application.services.reservationsService, notifyGuest });
  const lapse = (reservationId: string, interval: string) => database.update(reservations).set({ holdExpiresAt: sql`now() - ${sql.raw(`interval '${interval}'`)}` }).where(eq(reservations.id, reservationId));

  test('expires a hold whose timer was lost, frees its dates and tells the guest once; a hold inside the grace or still open is kept; a second run does nothing', async () => {
    const lost = await placeHold(holdParams());
    const insideGrace = await placeHold(holdParams());
    const open = await placeHold(holdParams());
    await lapse(lost, '2 hours');
    await lapse(insideGrace, '2 minutes');
    const { notifier, calls } = recordingNotifier();
    expect(await sweepWith(notifier).runOnce()).toBeGreaterThanOrEqual(1);
    expect((await rowOf(lost))?.status).toBe('expired');
    expect((await rowOf(insideGrace))?.status).toBe('awaiting_payment');
    expect((await rowOf(open))?.status).toBe('awaiting_payment');
    expect(calls.filter((call) => call.reservationId === lost)).toHaveLength(1);
    expect(await auditCountOf(lost)).toBe(1);
    expect(await sweepWith(notifier).runOnce()).toBe(0);
    expect(calls.filter((call) => call.reservationId === lost)).toHaveLength(1);
  });
});
