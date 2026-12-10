// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { COUPONS_BASE_PATH, DEFAULT_LEAD_TAG, LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { createCaptchaVerifier } from '@/infra/http/captcha';
import { hasPersonUsedCoupon } from '@/modules/campaigns/couponPersonUse';
import { toModuleWindow } from '@/modules/campaigns/campaignWindow';
import { readAnnotations } from '@/modules/customers/customerAnnotations.routes';
import { toCustomerPhone } from '@/modules/customers/customersSync.service';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { setLogSink } from '@/shared/logging/logger';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, markedSubject, settleMail, waitForMail } from './mailSupport';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';
import { clearOfWindowEdge } from './rateLimitWindow';

const TEN_MINUTES_MS = 10 * 60_000;

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const CAMPAIGNS_PATH = `${COUPONS_BASE_PATH}/campaigns`;
const LEAD_PATH = `/v1/public/${SLUG}/campaign/leads`;
const BANNER_PATH = `/v1/public/${SLUG}/campaign`;
// 2033-02-11 is a Friday; the weekday price of the package below is R$ 3.800,00.
const EVENT_DAY = '2033-02-11';
const EVENT_PRICE_CENTS = 380_000;

type CampaignBody = { id: string; fixedCode: string | null; isActive: boolean; isAutomatic: boolean; discount: { value: number } };
type LeadBody = { outcome: string; couponCode: string | null; discountPercent: number; validTo: string | null };

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let packageId = '';
let counter = 0;

// The module clock is pinned (midday, São Paulo), so the windows never depend on when the suite runs.
const FIXED_NOW = new Date('2030-06-15T15:00:00Z');

function today(): string {
  return readLocalClock({ now: FIXED_NOW, timezone: 'America/Sao_Paulo' }).date;
}

function daysFromToday(days: number): string {
  return addDaysToIso({ isoDate: today(), days });
}

function campaignInput(overrides: Record<string, unknown> = {}) {
  const input = {
    title: 'Ganhe desconto', text: 'Cadastre-se e receba o cupom.', discountPercent: 20, validFrom: daysFromToday(-2),
    validTo: daysFromToday(20), couponCode: 'BEMVINDO20', isActive: true, isAutomatic: false, terms: 'Não cumulativo.', leadTag: DEFAULT_LEAD_TAG, usageLimitTotal: null, ...overrides,
  } as { title: string; text: string; discountPercent: number; validFrom: string | null; validTo: string | null; couponCode: string; isActive: boolean; isAutomatic: boolean; terms: string; leadTag: string | null; usageLimitTotal: number | null };
  return {
    name: input.title || 'Campanha', title: input.title, text: input.text, terms: input.terms, isActive: input.isActive, isAutomatic: input.isAutomatic,
    ...toModuleWindow({ validFrom: input.validFrom, validTo: input.validTo, timezone: 'America/Sao_Paulo' }),
    usageLimitTotal: input.usageLimitTotal,
    discount: { kind: 'percent', value: input.discountPercent, maxDiscountCents: null, minSubtotalCents: null },
    ...(input.couponCode === '' ? {} : { fixedCode: input.couponCode }),
    leadTag: input.leadTag,
    leadCapture: { enabled: !input.isAutomatic, fields: { name: 'optional', phone: 'required', email: 'required' }, consentText: LEAD_CONSENT_TEXT },
  };
}

// The company's only campaign, written through the module's admin routes the panel uses: created on the first call, edited after.
async function saveCampaign(overrides: Record<string, unknown> = {}) {
  const listed = await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token: ownerToken });
  const existing = dataOf<{ id: string }[]>(listed.body)[0];
  const body = campaignInput(overrides);
  return context.request({ method: existing ? 'PATCH' : 'POST', path: existing ? `${CAMPAIGNS_PATH}/${existing.id}` : CAMPAIGNS_PATH, token: ownerToken, body });
}

async function firstCampaignId(): Promise<string> {
  return dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token: ownerToken })).body)[0]?.id ?? '';
}

function closedWindow(): Record<string, unknown> {
  return { validFrom: daysFromToday(-9), validTo: daysFromToday(-1) };
}

function nextContact(): { phone: string; email: string; ip: string } {
  counter += 1;
  return { phone: `(00) 96666-${String(1000 + counter)}`, email: `pessoa${counter}@exemplo.test`, ip: `lead-${counter}` };
}

function requestCoupon(contact = nextContact(), extra: Record<string, unknown> = {}) {
  return context.request({
    method: 'POST', path: LEAD_PATH, ip: contact.ip,
    body: { name: 'maria da silva', phone: contact.phone, email: contact.email, acceptsPrivacy: true, ...extra },
  });
}

function bookEvent(couponCode: string | undefined, path = 'reservation-requests') {
  counter += 1;
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/${path}`, ip: `coupon-booking-${counter}`,
    body: {
      kind: 'event', packageId, guestName: 'Rita Alves', guestPhone: `(00) 95555-${String(2000 + counter)}`, guestEmail: `rita${counter}@exemplo.test`, guestCpf: buildValidCpf(9100 + counter),
      checkIn: EVENT_DAY, checkOut: null, guests: 10, notes: '', acceptsPrivacy: true, ...(couponCode === undefined ? {} : { couponCode }),
    },
  });
}

async function readBanner(): Promise<unknown> {
  return dataOf<unknown>((await context.request({ method: 'GET', path: BANNER_PATH })).body);
}

beforeAll(async () => {
  context = await createTestContext({ now: () => FIXED_NOW });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'event', name: 'Festa com desconto', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const rules = await context.request({
    method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken,
    body: { details: { pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: [5, 6, 0], priceCents: EVENT_PRICE_CENTS }] } }, resourceIds: [], holdsCheckoutDay: false },
  });
  expect(rules.status).toBe(204);
}, 60_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('campaign settings (coupon module)', () => {
  test('starts empty, keeps a typed code in upper case and keeps it when the edit sends none', async () => {
    expect(dataOf<unknown[]>((await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token: ownerToken })).body)).toHaveLength(0);
    expect(dataOf<CampaignBody>((await saveCampaign({ couponCode: ' bem-vindo20 ' })).body).fixedCode).toBe('BEM-VINDO20');
    expect(dataOf<CampaignBody>((await saveCampaign({ couponCode: '' })).body).fixedCode).toBe('BEM-VINDO20');
    expect((await saveCampaign({ couponCode: 'BEMVINDO20' })).status).toBe(200);
  });

  test('refuses an out-of-range discount, a reversed window, a bad code and an active campaign that collects contacts without consent text', async () => {
    const invalidInputs = [{ discountPercent: 0 }, { discountPercent: 101 }, { discountPercent: 12.5 }, { validFrom: '2033-05-02', validTo: '2033-05-01' }, { couponCode: 'a b!' }];
    const statuses = await Promise.all(invalidInputs.map(async (invalid) => (await saveCampaign(invalid)).status));
    expect(statuses).toEqual([400, 400, 400, 400, 400]);
    const noConsent = await context.request({ method: 'PATCH', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}`, token: ownerToken, body: { leadCapture: { enabled: true, consentText: '' } } });
    expect(noConsent.status).toBe(400);
  });

  test('needs a signed-in staff member with the settings permission', async () => {
    expect((await context.request({ method: 'GET', path: CAMPAIGNS_PATH })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/leads` })).status).toBe(401);
  });

  test('the module audits who changed the campaign', async () => {
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, AUDIT_ACTION.CAMPAIGN_CHANGED));
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]?.actorId).not.toBeNull();
  });
});

describe('public banner', () => {
  test('shows only while active and inside the window, and never carries the code', async () => {
    const open = await readBanner();
    expect(open).toMatchObject({ discountPercent: 20, title: 'Ganhe desconto', capturesLeads: true });
    expect(JSON.stringify(open)).not.toContain('BEMVINDO20');
    await saveCampaign({ isActive: false });
    expect(await readBanner()).toBeNull();
    await saveCampaign({ validFrom: daysFromToday(3) });
    expect(await readBanner()).toBeNull();
    await saveCampaign(closedWindow());
    expect(await readBanner()).toBeNull();
    await saveCampaign();
  });
});

describe('lead capture', () => {
  test('gives the coupon, stores the lead, links the customer by phone and tags it, and keeps contacts out of the logs', async () => {
    const contact = nextContact();
    const lines: string[] = [];
    setLogSink((line: string) => lines.push(line));
    const created = await requestCoupon(contact);
    setLogSink(undefined);
    expect(created.status).toBe(201);
    expect(dataOf<LeadBody>(created.body)).toMatchObject({ outcome: 'created', couponCode: 'BEMVINDO20', discountPercent: 20 });
    const logged = lines.join('\n');
    expect(logged).not.toContain(contact.email);
    expect(logged).not.toContain(contact.phone.replace(/\D/g, ''));
    const listed = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/leads?search=${encodeURIComponent(contact.email)}`, token: ownerToken });
    expect(dataOf<{ name: string; email: string }[]>(listed.body)).toMatchObject([{ name: 'Maria da Silva', email: contact.email }]);
    const customer = await context.application.customers.repositories.customers.findByWhatsAppPhone({ companyId: tenantId, number: toCustomerPhone(`55${contact.phone.replace(/\D/g, '')}`) ?? '' });
    expect(customer).toBeDefined();
    expect(readAnnotations(customer?.attributes).tags).toContain(DEFAULT_LEAD_TAG);
  });

  test('dedupes by phone and by e-mail without telling the visitor, and stores one lead', async () => {
    const first = nextContact();
    expect((await requestCoupon(first)).status).toBe(201);
    const samePhone = await requestCoupon({ ...nextContact(), phone: first.phone });
    const sameEmail = await requestCoupon({ ...nextContact(), email: first.email.toUpperCase() });
    for (const answer of [samePhone, sameEmail]) {
      expect(answer.status).toBe(200);
      expect(dataOf<LeadBody>(answer.body)).toMatchObject({ outcome: 'already-registered', couponCode: 'BEMVINDO20' });
    }
    const byPhone = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/leads?search=${first.phone.replace(/\D/g, '').slice(-8)}`, token: ownerToken });
    expect((byPhone.body['pagination'] as { total: number }).total).toBe(1);
  });

  test('requires consent, a valid phone and e-mail, and an open campaign', async () => {
    expect((await requestCoupon(nextContact(), { acceptsPrivacy: false })).status).toBe(400);
    expect((await requestCoupon(nextContact(), { phone: '123' })).status).toBe(400);
    expect((await requestCoupon(nextContact(), { email: 'sem-arroba' })).status).toBe(400);
    await saveCampaign({ isActive: false });
    expect((await requestCoupon()).status).toBe(400);
    await saveCampaign();
  });

  test('is rate limited per IP and per phone', async () => {
    await clearOfWindowEdge(TEN_MINUTES_MS);
    const sharedIp = nextContact().ip;
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) statuses.push((await requestCoupon({ ...nextContact(), ip: sharedIp })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429, 429]);
    const repeated = nextContact();
    const byPhone: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) byPhone.push((await requestCoupon({ ...nextContact(), phone: repeated.phone, ip: `phone-flood-${attempt}` })).status);
    expect(byPhone).toEqual([201, 200, 200, 429]);
  });

  test('e-mails the coupon from the model, once per person, with the code alone in monospace and nothing but the lead as recipient', async () => {
    const contact = nextContact();
    expect((await requestCoupon(contact)).status).toBe(201);
    const mail = await waitForMail((captured) => captured.toAddress === contact.email);
    expect(mail.subject).toBe(markedSubject('Seu cupom de 20% de desconto'));
    expect(mail.html).toContain('BEMVINDO20');
    expect(mail.html).toContain('Courier New');
    expect(mail.html).toContain('Vale até');
    expect(mail.textBody).toContain('BEMVINDO20');
    await requestCoupon({ ...nextContact(), email: contact.email });
    await settleMail();
    expect((await listOutbox()).filter((captured) => captured.toAddress === contact.email)).toHaveLength(1);
  });

  test('the list is paginated, searchable and exportable', async () => {
    const page = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/leads?pageSize=2&page=1&sort=createdAt&order=asc`, token: ownerToken });
    expect(page.status).toBe(200);
    expect(dataOf<unknown[]>(page.body)).toHaveLength(2);
    expect((page.body['pagination'] as { total: number }).total).toBeGreaterThan(2);
    const csv = await context.application.router.handle(new Request(`http://localhost${CAMPAIGNS_PATH}/${await firstCampaignId()}/leads/export?format=csv`, { headers: { authorization: `Bearer ${ownerToken}` } }), 'export-ip');
    expect(csv?.status).toBe(200);
    const text = await csv?.text();
    expect(text).toContain('BEMVINDO20');
    const audited = await database.select().from(auditEvents).where(eq(auditEvents.action, AUDIT_ACTION.LIST_EXPORTED));
    expect(audited.some((event) => (event.metadata as { area?: string }).area === 'coupons-leads')).toBe(true);
  });
});

describe('coupon validation and booking', () => {
  const check = (code: string, ip = `check-${code}`) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/coupons/validate`, body: { code }, ip });

  test('the check answers the percent for a valid code (any case) and refuses an unknown, inactive or expired one', async () => {
    expect(dataOf<LeadBody>((await check(' bemvindo20 ')).body)).toMatchObject({ couponCode: 'BEMVINDO20', discountPercent: 20 });
    expect((await check('OUTRO')).status).toBe(400);
    await saveCampaign({ isActive: false });
    expect((await check('BEMVINDO20')).status).toBe(400);
    await saveCampaign(closedWindow());
    expect((await check('BEMVINDO20')).status).toBe(400);
    await saveCampaign({ validFrom: daysFromToday(2) });
    expect((await check('BEMVINDO20')).status).toBe(400);
    await saveCampaign();
  });

  test('the check is rate limited per IP', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 22; attempt += 1) statuses.push((await check(`X${attempt}ZZ`, 'guesser')).status);
    expect(statuses.slice(0, 20).every((status) => status === 400)).toBe(true);
    expect(statuses.slice(20)).toEqual([429, 429]);
  });

  test('a reservation request stores the coupon and the discounted estimate; the percent never comes from the form', async () => {
    const created = await bookEvent('bemvindo20');
    expect(created.status).toBe(201);
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(created.body).code));
    expect(row).toMatchObject({ couponCode: 'BEMVINDO20', couponDiscountPercent: 20, estimatedPriceCents: EVENT_PRICE_CENTS, discountedPriceCents: 304_000 });
    const detail = await context.request({ method: 'GET', path: `/v1/reservations/${row?.id}`, token: ownerToken });
    expect(dataOf<Record<string, unknown>>(detail.body)).toMatchObject({ couponCode: 'BEMVINDO20', couponDiscountPercent: 20, discountedPriceCents: 304_000 });
  });

  test('a quote request keeps the coupon too; a booking without one has none', async () => {
    const quote = await bookEvent('BEMVINDO20', 'quote-requests');
    expect(quote.status).toBe(201);
    const [quoted] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(quote.body).code));
    expect(quoted).toMatchObject({ requestType: 'quote', couponCode: 'BEMVINDO20', couponDiscountPercent: 20 });
    const plain = await bookEvent(undefined);
    const [without] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(plain.body).code));
    expect(without).toMatchObject({ couponCode: null, couponDiscountPercent: null, discountedPriceCents: null });
  });

  test('an automatic campaign discounts a booking without the coupon, inside the window only; off by default, and the banner says which', async () => {
    expect(dataOf<CampaignBody>((await saveCampaign()).body).isAutomatic).toBe(false);
    expect(await readBanner()).toMatchObject({ isAutomatic: false });
    const advertised = await bookEvent(undefined);
    const [plain] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(advertised.body).code));
    expect(plain).toMatchObject({ couponCode: null, discountedPriceCents: null });

    expect(dataOf<CampaignBody>((await saveCampaign({ isAutomatic: true })).body).isAutomatic).toBe(true);
    expect(await readBanner()).toMatchObject({ isAutomatic: true, capturesLeads: false });
    const automatic = await bookEvent(undefined);
    const [applied] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(automatic.body).code));
    expect(applied).toMatchObject({ couponCode: 'BEMVINDO20', couponDiscountPercent: 20, estimatedPriceCents: EVENT_PRICE_CENTS, discountedPriceCents: 304_000 });

    await saveCampaign({ isAutomatic: true, ...closedWindow() });
    const expired = await bookEvent(undefined);
    const [late] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(expired.body).code));
    expect(late).toMatchObject({ couponCode: null, discountedPriceCents: null });
    await saveCampaign();
  });

  test('an invalid coupon refuses the request and leaves nothing behind (no reservation, no guest account)', async () => {
    const reservationsBefore = (await database.select({ id: reservations.id }).from(reservations)).length;
    const accountsBefore = (await database.select({ id: guestAccounts.id }).from(guestAccounts)).length;
    const refused = await bookEvent('NAOEXISTE');
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('Cupom');
    await saveCampaign(closedWindow());
    expect((await bookEvent('BEMVINDO20')).status).toBe(400);
    await saveCampaign();
    expect((await database.select({ id: reservations.id }).from(reservations)).length).toBe(reservationsBefore);
    expect((await database.select({ id: guestAccounts.id }).from(guestAccounts)).length).toBe(accountsBefore);
  });
});

describe('one use of the coupon per person', () => {
  let personCounter = 0;

  function bookAs(identity: { phone: string; email: string; cpf: number }, couponCode = 'BEMVINDO20', path = 'reservation-requests') {
    personCounter += 1;
    return context.request({
      method: 'POST', path: `/v1/public/${SLUG}/${path}`, ip: `person-${personCounter}`,
      body: { kind: 'event', packageId, guestName: 'Pessoa Teste', guestPhone: identity.phone, guestEmail: identity.email, guestCpf: buildValidCpf(identity.cpf), checkIn: EVENT_DAY, checkOut: null, guests: 10, notes: '', acceptsPrivacy: true, couponCode },
    });
  }

  // The public site must not reveal that a contact already used a coupon: the reply is the one of an invalid coupon.
  async function refused(response: Awaited<ReturnType<typeof bookAs>>): Promise<void> {
    const invalid = await bookEvent('NAOEXISTE');
    expect(invalid.status).toBe(400);
    expect(response.status).toBe(invalid.status);
    expect(response.body).toEqual(invalid.body);
    expect(JSON.stringify(response.body)).not.toContain('COUPON_ALREADY_USED_BY_PERSON');
  }

  test('the same phone (with or without the ninth digit), the same e-mail in another case and the same CPF on another phone are refused', async () => {
    await saveCampaign();
    const first = await bookAs({ phone: '(11) 98888-7001', email: 'um@exemplo.test', cpf: 7001 });
    expect(first.status).toBe(201);
    // The guest account of the booking route already stops a reused phone or e-mail (before the coupon), so those two rules are checked on their own.
    const person = (phone: string, email: string | null) => ({ executor: database, tenantId, person: { phone, email, guestAccountId: null } });
    expect(await hasPersonUsedCoupon(person('5511988887001', null))).toBe(true);
    expect(await hasPersonUsedCoupon(person('551188887001', null))).toBe(true);
    expect(await hasPersonUsedCoupon(person('551177770099', null))).toBe(false);
    expect(await hasPersonUsedCoupon(person('551177770098', 'UM@Exemplo.Test'))).toBe(true);
    expect(await hasPersonUsedCoupon(person('551177770098', 'nao@exemplo.test'))).toBe(false);
    await refused(await bookAs({ phone: '(11) 97777-7003', email: 'outro3@exemplo.test', cpf: 7001 }));
    expect((await bookAs({ phone: '(11) 97777-7004', email: 'outro4@exemplo.test', cpf: 7104 })).status).toBe(201);
  });

  test('a refused or cancelled reservation gives the use back, so the person can use the coupon again', async () => {
    const identity = { phone: '(11) 98888-7010', email: 'volta@exemplo.test', cpf: 7010 };
    const first = await bookAs(identity);
    expect(first.status).toBe(201);
    await refused(await bookAs(identity));
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(first.body).code));
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${row?.id}/status`, token: ownerToken, body: { status: 'refused', note: '' } })).status).toBe(200);
    expect((await bookAs(identity)).status).toBe(201);
  });

  test('a request without a price has no use to refuse, so a contact who already used the coupon gets the same answer as a new one', async () => {
    await saveCampaign();
    const used = await bookAs({ phone: '(11) 98888-7030', email: 'usou@exemplo.test', cpf: 7030 });
    expect(used.status).toBe(201);
    const repeated = await bookAs({ phone: '(11) 97777-7031', email: 'repetido@exemplo.test', cpf: 7030 }, 'BEMVINDO20', 'quote-requests');
    const fresh = await bookAs({ phone: '(11) 97777-7032', email: 'novo@exemplo.test', cpf: 7032 }, 'BEMVINDO20', 'quote-requests');
    expect(repeated.status).toBe(fresh.status);
    // Only the generated reservation code may differ between the two replies.
    const withoutCode = (body: Record<string, unknown>) => ({ ...dataOf<Record<string, unknown>>(body), code: null });
    expect(withoutCode(repeated.body)).toEqual(withoutCode(fresh.body));
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(repeated.body).code));
    expect(row).toMatchObject({ couponCode: 'BEMVINDO20', estimatedPriceCents: null, discountedPriceCents: null });
    await saveCampaign();
  });

  test('an automatic offer is simply not applied to someone who already used it', async () => {
    await saveCampaign({ isAutomatic: true });
    const identity = { phone: '(11) 98888-7020', email: 'auto@exemplo.test', cpf: 7020 };
    const first = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'person-auto-1',
      body: { kind: 'event', packageId, guestName: 'Pessoa Teste', guestPhone: identity.phone, guestEmail: identity.email, guestCpf: buildValidCpf(identity.cpf), checkIn: EVENT_DAY, checkOut: null, guests: 10, notes: '', acceptsPrivacy: true },
    });
    expect(first.status).toBe(201);
    const second = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'person-auto-2',
      body: { kind: 'event', packageId, guestName: 'Pessoa Teste', guestPhone: '(11) 8888-7020', guestEmail: 'x@exemplo.test', guestCpf: buildValidCpf(7020), checkIn: EVENT_DAY, checkOut: null, guests: 10, notes: '', acceptsPrivacy: true },
    });
    expect(second.status).toBe(201);
    const [applied] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(first.body).code));
    const [skipped] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(second.body).code));
    expect(applied?.couponDiscountPercent).toBe(20);
    expect(skipped?.couponDiscountPercent).toBeNull();
    await saveCampaign();
  });

  test('the eligibility check says who already used the coupon, only with a valid challenge, and never lets one IP map people', async () => {
    await saveCampaign();
    const first = await bookAs({ phone: '(11) 98888-7301', email: 'usou7301@exemplo.test', cpf: 7301 });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const check = (body: Record<string, unknown>, ip: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/campaign/eligibility`, ip, body });
    expect(dataOf<{ isEligible: boolean }>((await check({ phone: '(11) 98888-7301' }, 'elig-a')).body).isEligible).toBe(false);
    expect(dataOf<{ isEligible: boolean }>((await check({ email: 'USOU7301@exemplo.test' }, 'elig-b')).body).isEligible).toBe(false);
    expect(dataOf<{ isEligible: boolean }>((await check({ email: 'novo@exemplo.test' }, 'elig-c')).body).isEligible).toBe(true);
    expect((await check({}, 'elig-d')).status).toBe(400);
    // The per-IP ceiling (10 per 10 minutes) stops scanning many identities from one address.
    let last = 200;
    for (let attempt = 0; attempt < 12; attempt += 1) last = (await check({ email: `varre${attempt}@exemplo.test` }, 'elig-scan')).status;
    expect(last).toBe(429);
    // The challenge (shared Turnstile verifier): a missing or refused token is rejected, an accepted one passes.
    const verifier = createCaptchaVerifier({ secretKey: 'secret', fetch: async (_url, init) => Response.json({ success: (init.body as URLSearchParams).get('response') === 'good' }) });
    await expect(verifier.assertHuman({ token: undefined, ip: '1.1.1.1' })).rejects.toThrow();
    await expect(verifier.assertHuman({ token: 'bad', ip: '1.1.1.1' })).rejects.toThrow();
    await expect(verifier.assertHuman({ token: 'good', ip: '1.1.1.1' })).resolves.toBeUndefined();
  });
});

describe('coupon uses on reservations', () => {
  type RedemptionBody = { orderRef: { kind: string; id: string }; status: string; discountCents: number; subtotalCents: number };

  async function redemptionOf(reservationId: string): Promise<RedemptionBody | undefined> {
    const listed = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/redemptions?pageSize=100`, token: ownerToken });
    return dataOf<RedemptionBody[]>(listed.body).find((redemption) => redemption.orderRef.id === reservationId);
  }

  async function bookAndFind(couponCode: string | undefined, path = 'reservation-requests') {
    const created = await bookEvent(couponCode, path);
    expect(created.status).toBe(201);
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(created.body).code));
    return row as NonNullable<typeof row>;
  }

  function setStatus(reservationId: string, status: string) {
    return context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/status`, token: ownerToken, body: { status, note: '' } });
  }

  test('a request redeems the coupon with the module discount, refusing or cancelling gives the use back and reopening takes it again', async () => {
    await saveCampaign();
    const row = await bookAndFind('BEMVINDO20');
    expect(await redemptionOf(row.id)).toMatchObject({ orderRef: { kind: 'reservation' }, status: 'redeemed', discountCents: 76_000, subtotalCents: EVENT_PRICE_CENTS });
    expect((await setStatus(row.id, 'refused')).status).toBe(200);
    expect((await redemptionOf(row.id))?.status).toBe('released');
    expect((await setStatus(row.id, 'pending')).status).toBe(200);
    expect((await redemptionOf(row.id))?.status).toBe('redeemed');
    expect((await setStatus(row.id, 'cancelled')).status).toBe(200);
    expect((await redemptionOf(row.id))?.status).toBe('released');
    expect((await setStatus(row.id, 'cancelled')).status).toBe(200);
    expect((await redemptionOf(row.id))?.status).toBe('released');
  });

  test('a quote request has no price to discount so it takes no use, and a booking without a coupon redeems nothing', async () => {
    const quote = await bookAndFind('BEMVINDO20', 'quote-requests');
    expect(quote).toMatchObject({ couponCode: 'BEMVINDO20', estimatedPriceCents: null });
    expect(await redemptionOf(quote.id)).toBeUndefined();
    const plain = await bookAndFind(undefined);
    expect(await redemptionOf(plain.id)).toBeUndefined();
  });

  test('a typed code past the campaign limit refuses the request; an automatic offer past it just does not apply', async () => {
    const used = (await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}`, token: ownerToken }));
    const total = dataOf<{ usageLimitTotal: number | null }>(used.body).usageLimitTotal;
    expect(total).toBeNull();
    const listed = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${await firstCampaignId()}/redemptions?pageSize=100&status=redeemed`, token: ownerToken });
    await saveCampaign({ usageLimitTotal: dataOf<unknown[]>(listed.body).length });
    const reservationsBefore = (await database.select({ id: reservations.id }).from(reservations)).length;
    expect((await bookEvent('BEMVINDO20')).status).toBe(400);
    expect((await database.select({ id: reservations.id }).from(reservations)).length).toBe(reservationsBefore);
    await saveCampaign({ usageLimitTotal: dataOf<unknown[]>(listed.body).length, isAutomatic: true });
    const automatic = await bookAndFind(undefined);
    expect(automatic).toMatchObject({ couponCode: null, couponDiscountPercent: null, discountedPriceCents: null });
    await saveCampaign({ usageLimitTotal: null });
  });

  test('the front desk reads campaigns and their contacts by period, and nothing else', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Cupom', email: 'recepcao-cupom@teste.local', password: 'recepcao-123', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-cupom@teste.local', password: 'recepcao-123' }, ip: 'coupon-front-desk' });
    const token = dataOf<{ accessToken: string }>(login.body).accessToken;
    const campaignId = await firstCampaignId();
    expect((await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token })).status).toBe(200);
    expect((await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaignId}/leads`, token })).status).toBe(200);
    const tomorrow = new Date(FIXED_NOW.getTime() + 86_400_000).toISOString();
    const future = await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaignId}/leads?from=${encodeURIComponent(tomorrow)}`, token });
    expect(dataOf<unknown[]>(future.body)).toHaveLength(0);
    expect((await context.request({ method: 'PATCH', path: `${CAMPAIGNS_PATH}/${campaignId}`, token, body: { isActive: false } })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaignId}/report`, token })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: `${CAMPAIGNS_PATH}/${campaignId}/leads/export?format=csv`, token })).status).toBe(403);
  });

  test('each campaign tags its own contacts: the legacy campaign kept its tag, a new one with none tags nothing', async () => {
    await saveCampaign({ leadTag: 'cupom-primavera' });
    const tagged = nextContact();
    expect((await requestCoupon(tagged)).status).toBe(201);
    const find = (contact: { phone: string }) => context.application.customers.repositories.customers.findByWhatsAppPhone({ companyId: tenantId, number: toCustomerPhone(`55${contact.phone.replace(/\D/g, '')}`) ?? '' });
    expect(readAnnotations((await find(tagged))?.attributes).tags).toContain('cupom-primavera');
    await saveCampaign({ leadTag: null });
    const untagged = nextContact();
    expect((await requestCoupon(untagged)).status).toBe(201);
    expect(readAnnotations((await find(untagged))?.attributes).tags).not.toContain('cupom-primavera');
    await saveCampaign();
  });
});
