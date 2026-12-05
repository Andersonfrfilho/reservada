// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, securityDepositAcceptances, tenants } from '@/infra/database/schema';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { buildSecurityDepositTerm } from '@/modules/securityDeposit/securityDepositTerm';
import { bookingRulesSchema } from '@/shared/booking/bookingRules.schema';
import { securityDepositRequirementOf } from '@/shared/booking/securityDeposit';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { startFakeAsaas } from './fakeAsaas';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-deposit-tests-0001';
const WEBHOOK_TOKEN = 'webhook-token-for-deposit-tests-0123456789abcdef';
const GUEST_NAME = 'Hóspede Caução Fictício';
const DEPOSIT_CENTS = 50_000;
const DEADLINE_DAYS = 7;
const GUEST_RULES = 'Som alto só até as 22h.';
const USER_AGENT = 'Mozilla/5.0 (teste da caução)';
const PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

type ChargeRow = { purpose: string; kind: string; amount_cents: number; status: string; idempotency_key: string };
type PublicTerm = { version: string; text: string; amountCents: number; cancellationDeadlineDays: number } | null;
type GuestView = { isRequired: boolean; amountCents: number; acceptedAt: string | null; term: { version: string; text: string } | null };
type StaffView = { isRequired: boolean; amountCents: number; acceptance: { channel: string; termVersion: string; termSha256: string; ip: string | null; userAgent: string | null; termUrl: string } | null };

const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

const today = (): string => readLocalClock({ now: new Date(), timezone: BUSINESS_TIME_ZONE }).date;
const shiftDays = (isoDate: string, days: number): string => new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
const datesIn = (days: number) => ({ checkIn: shiftDays(today(), days), checkOut: shiftDays(today(), days + 2) });
const chargesOf = (reservationId: string) => database.execute<ChargeRow>(sql`SELECT purpose, kind, amount_cents, status, idempotency_key FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} ORDER BY created_at`);
const idOfCode = async (code: string) => (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';
const acceptancesOf = (reservationId: string) => database.select().from(securityDepositAcceptances).where(eq(securityDepositAcceptances.reservationId, reservationId));
const jobKindsOf = async (reservationId: string) => (await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId })).map((job) => job.kind);

// Each test books its own package, so holds inside the short deadline window never collide on the same dates.
async function newPackage(): Promise<string> {
  counter += 1;
  const id = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: `Chalé da caução ${counter}`, priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: counter, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${id}`, token: ownerToken, body: { details: { pricing: PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  return id;
}

function siteHold(params: { readonly packageId: string; readonly days: number; readonly termVersion?: string }) {
  counter += 1;
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `deposit-site-${counter}`, headers: { 'user-agent': USER_AGENT },
    body: {
      kind: 'lodging', packageId: params.packageId, guestName: GUEST_NAME, guestPhone: `00955${String(counter).padStart(6, '0')}`, guestEmail: `caucao${counter}@example.invalid`, ...datesIn(params.days),
      guests: 2, notes: '', guestCpf: buildValidCpf(900 + counter), acceptsPrivacy: true, paymentMethod: 'pix', ...(params.termVersion ? { securityDepositTermVersion: params.termVersion } : {}),
    },
  });
}

async function publicTerm(): Promise<PublicTerm> {
  return dataOf<PublicTerm>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/security-deposit-term`, ip: `deposit-term-${counter}` })).body);
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeAsaas.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  expect(dataOf<{ lastTestStatus: string }>((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken })).body).lastTestStatus).toBe('valid');
  const rules = await context.request({
    method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken,
    body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', securityDeposit: { mode: 'required', defaultAmountCents: DEPOSIT_CENTS, cancellationDeadlineDays: DEADLINE_DAYS, guestRules: GUEST_RULES } },
  });
  expect(rules.status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('the rule: a reservation made inside the cancellation deadline owes the deposit', () => {
  const rules = bookingRulesSchema.parse({ securityDeposit: { mode: 'required', defaultAmountCents: DEPOSIT_CENTS, cancellationDeadlineDays: 7 } });

  test('fewer days than the deadline owes it; the deadline itself or more does not; a company without the deposit never does', () => {
    expect(securityDepositRequirementOf({ rules, checkIn: '2033-01-04', today: '2033-01-01' })).toEqual({ amountCents: DEPOSIT_CENTS, cancellationDeadlineDays: 7 });
    expect(securityDepositRequirementOf({ rules, checkIn: '2033-01-07', today: '2033-01-01' })).not.toBeNull();
    expect(securityDepositRequirementOf({ rules, checkIn: '2033-01-08', today: '2033-01-01' })).toBeNull();
    expect(securityDepositRequirementOf({ rules: bookingRulesSchema.parse({}), checkIn: '2033-01-02', today: '2033-01-01' })).toBeNull();
    expect(securityDepositRequirementOf({ rules: bookingRulesSchema.parse({ securityDeposit: { mode: 'required', defaultAmountCents: 0 } }), checkIn: '2033-01-02', today: '2033-01-01' })).toBeNull();
  });

  test('the term version is the hash of the text: amount, deadline or rules change it; the same data gives the same version', () => {
    const base = { companyName: 'Pousada Fictícia', amountCents: DEPOSIT_CENTS, cancellationDeadlineDays: 7, guestRules: '', cancellationBands: [{ minDaysBeforeCheckIn: 30, refundPercent: 50 }, { minDaysBeforeCheckIn: 0, refundPercent: 0 }] };
    const term = buildSecurityDepositTerm(base);
    expect(buildSecurityDepositTerm(base).version).toBe(term.version);
    expect(term.text).toContain('R$ 500,00');
    expect(term.text).toContain('7 dias');
    expect(term.text).toContain('Com 30 dias ou mais de antecedência da entrada: devolução de 50%');
    expect(term.text).toContain('sem devolução');
    expect(term.text).toContain('titular do meio de pagamento');
    for (const change of [{ amountCents: 60_000 }, { cancellationDeadlineDays: 10 }, { guestRules: 'Sem festas.' }, { cancellationBands: [{ minDaysBeforeCheckIn: 0, refundPercent: 0 }] }]) expect(buildSecurityDepositTerm({ ...base, ...change }).version).not.toBe(term.version);
  });
});

describe('the site: the term is accepted before the hold exists', () => {
  test('the quote says the stay owes the deposit only inside the deadline', async () => {
    const packageId = await newPackage();
    const quoteOf = async (days: number) => dataOf<{ securityDeposit: unknown }>((await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/quotes`, ip: `deposit-quote-${days}`, body: { packageId, ...datesIn(days), adults: 2, childrenAges: [], hasPet: false },
    })).body);
    expect((await quoteOf(3)).securityDeposit).toEqual({ amountCents: DEPOSIT_CENTS, cancellationDeadlineDays: DEADLINE_DAYS });
    expect((await quoteOf(30)).securityDeposit).toBeNull();
  });

  test('inside the deadline, no acceptance or an outdated version is a 400 and nothing is held; outside it nothing is asked', async () => {
    const packageId = await newPackage();
    const missing = await siteHold({ packageId, days: 3 });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(missing.body)).toContain('securityDepositTermVersion');
    expect((await siteHold({ packageId, days: 3, termVersion: 'versao-antiga' })).status).toBe(400);
    const held = await database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.packageId, packageId), eq(reservations.status, 'awaiting_payment')));
    expect(held).toHaveLength(0);
    const far = await siteHold({ packageId, days: 40 });
    expect(far.status).toBe(201);
    const farId = await idOfCode(dataOf<{ code: string }>(far.body).code);
    expect((await database.select().from(reservations).where(eq(reservations.id, farId)))[0]?.securityDepositCents).toBeNull();
    expect((await chargesOf(farId)).map((charge) => charge.purpose)).not.toContain('security_deposit');
  });

  test('accepted: the proof (account, IP, browser, channel, version) and the exact text in the bucket; the deposit is its own charge, apart from the stay', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    expect(term).toMatchObject({ amountCents: DEPOSIT_CENTS, cancellationDeadlineDays: DEADLINE_DAYS });
    expect(term?.text).toContain(GUEST_RULES);
    fakeAsaas.clear();
    const response = await siteHold({ packageId, days: 3, termVersion: term?.version ?? '' });
    expect(response.status).toBe(201);
    const reservationId = await idOfCode(dataOf<{ code: string }>(response.body).code);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
    expect(row?.securityDepositCents).toBe(DEPOSIT_CENTS);
    const [acceptance] = await acceptancesOf(reservationId);
    expect(acceptance).toMatchObject({ channel: 'site', termVersion: term?.version, amountCents: DEPOSIT_CENTS, userAgent: USER_AGENT, guestAccountId: row?.guestAccountId, guestName: GUEST_NAME, guestPhone: row?.guestPhone, guestEmail: row?.guestEmail });
    expect(acceptance?.guestDocumentLastDigits).toMatch(/^\d{3}$/);
    expect(acceptance?.ip).toBeTruthy();
    const stored = await getObjectStorage().get(acceptance?.termObjectKey ?? '');
    expect(stored?.toString('utf8')).toBe(term?.text ?? '');
    expect(acceptance?.termObjectKey).not.toContain(GUEST_NAME);
    const charges = await chargesOf(reservationId);
    expect(charges.map((charge) => charge.purpose).sort()).toEqual(['full', 'security_deposit']);
    expect(charges.find((charge) => charge.purpose === 'security_deposit')).toMatchObject({ kind: 'pix', amount_cents: DEPOSIT_CENTS, status: 'pending', idempotency_key: `${reservationId}:guarantee` });
    expect(await jobKindsOf(reservationId)).toContain('create_security_deposit_charge');
    const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.security_deposit_accepted')));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.metadata)).not.toContain(USER_AGENT);
  });

  test('the team sees the proof and opens the exact text by a short signed link; a tampered link is a 404', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    const reservationId = await idOfCode(dataOf<{ code: string }>((await siteHold({ packageId, days: 2, termVersion: term?.version ?? '' })).body).code);
    const view = dataOf<StaffView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/security-deposit`, token: ownerToken })).body);
    expect(view).toMatchObject({ isRequired: true, amountCents: DEPOSIT_CENTS, acceptance: { channel: 'site', termVersion: term?.version, userAgent: USER_AGENT } });
    const opened = await context.application.router.handle(new Request(`http://localhost${view.acceptance?.termUrl ?? ''}`), '127.0.0.1');
    expect(opened?.status).toBe(200);
    expect(opened?.headers.get('cache-control')).toContain('no-store');
    expect(await opened?.text()).toBe(term?.text ?? '');
    expect((await context.request({ method: 'GET', path: `${view.acceptance?.termUrl ?? ''}x` })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/security-deposit` })).status).toBe(401);
  });
});

describe('the guest area: a hold placed without the guest (robot, panel) waits for the acceptance', () => {
  test('nothing is charged before; only the owner of the reservation accepts; the current version only; one acceptance and one charge', async () => {
    const packageId = await newPackage();
    counter += 1;
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00956${String(counter).padStart(6, '0')}`, guestEmail: null, ...datesIn(4), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const reservationId = placed.reservation.id;
    expect((await chargesOf(reservationId)).map((charge) => charge.purpose)).toEqual(['full']);
    expect(await acceptancesOf(reservationId)).toHaveLength(0);
    const ownerCpf = buildValidCpf(950 + counter);
    const cookie = await signUpGuest({ context, slug: SLUG, phone: `+55 11 9${String(counter).padStart(8, '0')}`, cpf: ownerCpf, ip: `deposit-guest-${counter}` });
    const stranger = await signUpGuest({ context, slug: SLUG, phone: `+55 11 8${String(counter).padStart(8, '0')}`, cpf: buildValidCpf(980 + counter), ip: `deposit-stranger-${counter}` });
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.cpfLastDigits, ownerCpf.slice(-3))).orderBy(sql`created_at DESC`).limit(1);
    await database.update(reservations).set({ guestAccountId: account?.id ?? null }).where(eq(reservations.id, reservationId));
    const path = `/v1/public/${SLUG}/guests/me/reservations/${placed.reservation.code}/security-deposit`;
    const view = dataOf<GuestView>((await context.request({ method: 'GET', path, headers: { cookie } })).body);
    expect(view).toMatchObject({ isRequired: true, amountCents: DEPOSIT_CENTS, acceptedAt: null });
    expect(view.term?.text).toContain('TERMO DE CAUÇÃO');
    expect((await context.request({ method: 'GET', path, headers: { cookie: stranger } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `${path}/acceptance`, headers: { cookie: stranger }, body: { termVersion: view.term?.version } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `${path}/acceptance`, headers: { cookie }, body: { termVersion: 'versao-antiga' } })).status).toBe(400);
    const accept = () => context.request({ method: 'POST', path: `${path}/acceptance`, ip: 'deposit-accept', headers: { cookie, 'user-agent': USER_AGENT }, body: { termVersion: view.term?.version } });
    const accepted = await accept();
    expect(accepted.status).toBe(200);
    expect(dataOf<GuestView>(accepted.body)).toMatchObject({ isRequired: true, term: null });
    expect(dataOf<GuestView>(accepted.body).acceptedAt).toBeTruthy();
    expect((await accept()).status).toBe(200);
    const acceptances = await acceptancesOf(reservationId);
    expect(acceptances).toHaveLength(1);
    expect(acceptances[0]).toMatchObject({ channel: 'guest_area', guestAccountId: account?.id, userAgent: USER_AGENT });
    const deposits = (await chargesOf(reservationId)).filter((charge) => charge.purpose === 'security_deposit');
    expect(deposits).toHaveLength(1);
    expect(deposits[0]).toMatchObject({ amount_cents: DEPOSIT_CENTS, kind: 'pix' });
  });
});

describe('the paid deposit: the team is told, the stay does not move, and keeping any of it needs a written reason', () => {
  type DepositCharge = { id: string; provider_charge_id: string; idempotency_key: string; amount_cents: number };
  const depositOf = async (reservationId: string) => (await database.execute<DepositCharge>(sql`SELECT id, provider_charge_id, idempotency_key, amount_cents FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} AND purpose = 'security_deposit'`))[0];

  test('the provider says the deposit is paid: "Caução recebida" in the bell; the reservation keeps waiting for the stay payment', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    fakeAsaas.clear();
    const reservationId = await idOfCode(dataOf<{ code: string }>((await siteHold({ packageId, days: 5, termVersion: term?.version ?? '' })).body).code);
    const deposit = await depositOf(reservationId);
    const created = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').find((request) => String(request.body?.['externalReference']).endsWith(':guarantee'))?.body ?? {};
    fakeAsaas.markPaid(deposit?.provider_charge_id ?? '', 'RECEIVED');
    const notice = { id: `evt_deposit_${Date.now()}`, event: 'PAYMENT_RECEIVED', dateCreated: '2033-01-01 10:00:00', payment: { id: deposit?.provider_charge_id, value: DEPOSIT_CENTS / 100, billingType: 'PIX', externalReference: created['externalReference'] } };
    expect((await context.request({ method: 'POST', path: `/v1/webhooks/payments/asaas/${tenantId}`, body: notice, ip: 'asaas-ip', headers: { 'asaas-access-token': WEBHOOK_TOKEN } })).status).toBe(200);
    await context.application.reservationJobs.worker.runOnce();
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
    expect(row?.status).toBe('awaiting_payment');
    const paid = (await database.execute<{ status: string }>(sql`SELECT status FROM payment.charges WHERE id = ${deposit?.id}`))[0];
    expect(paid?.status).toBe('approved');
    const deadline = Date.now() + 8_000;
    let titles: string[] = [];
    while (Date.now() < deadline) {
      titles = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body).map((item) => item.title);
      if (titles.some((title) => title.startsWith('Caução recebida'))) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(titles.some((title) => title.startsWith('Caução recebida'))).toBe(true);
  });

  test('retaining part (a refund below what is left) or all of it without a real reason is a 400; with it, the history keeps how much and why', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    const reservationId = await idOfCode(dataOf<{ code: string }>((await siteHold({ packageId, days: 6, termVersion: term?.version ?? '' })).body).code);
    const deposit = await depositOf(reservationId);
    await database.execute(sql`UPDATE payment.charges SET status = 'approved' WHERE id = ${deposit?.id}`);
    const base = `/v1/payments/charges/${deposit?.id}`;
    expect((await context.request({ method: 'POST', path: `${base}/refunds`, token: ownerToken, body: { amountCents: 20_000, reason: 'dano', idempotencyKey: `refund-${reservationId}` } })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: `${base}/retention`, token: ownerToken, body: { reason: 'dano' } })).status).toBe(400);
    const reason = 'Toalha manchada e copo quebrado, conforme fotos da vistoria.';
    expect((await context.request({ method: 'POST', path: `${base}/retention`, token: ownerToken, body: { reason } })).status).toBe(200);
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.refund_step')));
    expect(audit?.metadata).toMatchObject({ step: 'retained', retainedCents: DEPOSIT_CENTS, reason });
    expect((await context.request({ method: 'POST', path: `${base}/refunds`, token: ownerToken, body: { amountCents: 20_000, reason, idempotencyKey: `refund-${reservationId}` } })).status).toBe(200);
  });
});

describe('the card dispute dossier: what the bank asks, in one printable document', () => {
  test('the owner opens it by a short signed link: reservation, who booked, the term accepted before paying (exact text, IP, browser), payments with the Asaas ids and the history', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    const reservationId = await idOfCode(dataOf<{ code: string }>((await siteHold({ packageId, days: 3, termVersion: term?.version ?? '' })).body).code);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
    const linked = await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/dispute-evidence/link`, token: ownerToken });
    expect(linked.status).toBe(200);
    const url = dataOf<{ url: string }>(linked.body).url;
    const opened = await context.application.router.handle(new Request(`http://localhost${url}`), '127.0.0.1');
    expect(opened?.status).toBe(200);
    expect(opened?.headers.get('content-security-policy')).toContain('sandbox');
    expect(opened?.headers.get('cache-control')).toContain('no-store');
    const html = await opened?.text() ?? '';
    for (const expected of [row?.code ?? '-', GUEST_NAME, USER_AGENT, 'TERMO DE CAUÇÃO E POLÍTICA DE CANCELAMENTO', 'Caução', 'R$ 500,00', 'Termo de caução e política de cancelamento aceitos', 'titular do meio de pagamento']) {
      expect(html).toContain(expected);
    }
    expect(html).toMatch(/\*\*\*\.\*\*\*\.\*\*\d-\d{2}/);
    expect(html).not.toContain('<script');
    expect((await context.application.router.handle(new Request(`http://localhost${url}x`), '127.0.0.1'))?.status).toBe(404);
    const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.dispute_evidence_opened')));
    expect(audit).toHaveLength(1);
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/dispute-evidence/link` })).status).toBe(401);
  });
});

describe('arrival and departure: the proof that the stay was used', () => {
  test('only a confirmed stay, from the arrival day, with the photo ID checked, once each, departure after arrival; the dossier shows them', async () => {
    const packageId = await newPackage();
    const term = await publicTerm();
    const reservationId = await idOfCode(dataOf<{ code: string }>((await siteHold({ packageId, days: 2, termVersion: term?.version ?? '' })).body).code);
    const path = `/v1/reservations/${reservationId}/stay-records`;
    const record = (body: Record<string, unknown>) => context.request({ method: 'POST', path, token: ownerToken, body });
    expect((await record({ kind: 'check_in', isDocumentChecked: true })).status).toBe(400);
    await database.update(reservations).set({ status: 'confirmed', holdExpiresAt: null }).where(eq(reservations.id, reservationId));
    expect((await record({ kind: 'check_in', isDocumentChecked: true })).status).toBe(400);
    expect((await record({ kind: 'check_out' })).status).toBe(400);
    await database.update(reservations).set({ checkIn: today(), checkOut: shiftDays(today(), 2) }).where(eq(reservations.id, reservationId));
    expect((await record({ kind: 'check_in', isDocumentChecked: false })).status).toBe(400);
    expect((await record({ kind: 'check_in', isDocumentChecked: true, note: 'Chegou com 2 pessoas.' })).status).toBe(201);
    expect((await record({ kind: 'check_in', isDocumentChecked: true })).status).toBe(409);
    expect((await record({ kind: 'check_out' })).status).toBe(201);
    const listed = dataOf<{ kind: string; isDocumentChecked: boolean; note: string }[]>((await context.request({ method: 'GET', path, token: ownerToken })).body);
    expect(listed.map((entry) => entry.kind)).toEqual(['check_in', 'check_out']);
    expect(listed[0]).toMatchObject({ isDocumentChecked: true, note: 'Chegou com 2 pessoas.' });
    const evidence = await context.application.router.handle(new Request(`http://localhost${dataOf<{ url: string }>((await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/dispute-evidence/link`, token: ownerToken })).body).url}`), '127.0.0.1');
    const html = await evidence?.text() ?? '';
    expect(html).toContain('Documento oficial com foto conferido');
    expect(html).toContain('Chegou com 2 pessoas.');
    expect(html).not.toContain('Sem registro de entrada e saída');
  });
});
