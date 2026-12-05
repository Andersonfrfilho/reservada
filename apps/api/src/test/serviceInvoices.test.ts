// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, reservations, serviceInvoices, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { invoiceIdOfNotice } from '@/modules/payments/paymentWebhook.routes';

import { buildValidCpf } from './cpfFixture';
import { startFakeAsaas } from './fakeAsaas';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-invoice-tests-0001';
const WEBHOOK_TOKEN = 'webhook-token-for-invoice-tests-0123456789abcdefgh';
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4 nota fictícia');
const fakeAsaas = startFakeAsaas();
const invoiceCalls: { readonly method: string; readonly path: string; readonly body: unknown }[] = [];
const provider = { authenticationType: 'CERTIFICATE', invoiceStatus: 'AUTHORIZED', refuseSchedule: false };

// The NFS-e side of the Asaas API, answered in memory; everything else goes to the charges fake.
const fetchWithInvoices = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const path = url.pathname.replace(/^\/v3/, '');
  if (url.hostname === 'www.asaas.com') return new Response(PDF_BYTES);
  if (!path.startsWith('/invoices') && !path.startsWith('/fiscalInfo')) return fakeAsaas.fetch(url.href, init);
  const method = init?.method ?? 'GET';
  invoiceCalls.push({ method, path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
  if (path === '/fiscalInfo/municipalOptions') return Response.json({ authenticationType: provider.authenticationType, supportsCancellation: true });
  if (path === '/fiscalInfo') return Response.json({ object: 'fiscalInfo' });
  if (path === '/invoices' && provider.refuseSchedule) return Response.json({ errors: [{ code: 'invalid', description: 'Código de serviço inválido para o município' }] }, { status: 400 });
  if (path === '/invoices') return Response.json({ id: 'inv_000000000001', status: 'SCHEDULED' });
  if (path.endsWith('/authorize')) return Response.json({ id: 'inv_000000000001', status: 'SYNCHRONIZED' });
  if (path.endsWith('/cancel')) return Response.json({ id: 'inv_000000000001', status: 'PROCESSING_CANCELLATION' });
  return Response.json({ id: 'inv_000000000001', status: provider.invoiceStatus, number: '123', validationCode: 'ABC-1', pdfUrl: 'https://www.asaas.com/nota.pdf', xmlUrl: 'https://www.asaas.com/nota.xml' });
}) as typeof fetch;

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';

async function paidHold(seed: number): Promise<string> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `invoice-site-${seed}`,
    body: { kind: 'lodging', packageId, guestName: 'Hóspede Nota Fictício', guestPhone: `00955${String(seed).padStart(6, '0')}`, guestEmail: `nota${seed}@example.invalid`,
      checkIn: `2035-0${seed}-10`, checkOut: `2035-0${seed}-12`, guests: 2, notes: '', guestCpf: buildValidCpf(1500 + seed), acceptsPrivacy: true, paymentMethod: 'pix' },
  });
  expect(response.status).toBe(201);
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(response.body).code));
  await database.execute(sql`UPDATE payment.charges SET status = 'approved', updated_at = now() WHERE reference = ${`reservation:${row?.id}`}`);
  const [charge] = await database.execute<{ id: string }>(sql`SELECT id FROM payment.charges WHERE reference = ${`reservation:${row?.id}`}`);
  return charge?.id ?? '';
}

async function runInvoiceJobs(): Promise<void> {
  const queue = context.application.reservationJobs.queue;
  const pending = await database.execute<{ idempotency_key: string }>(sql`SELECT idempotency_key FROM job_queue.jobs WHERE kind IN ('issue_invoice', 'sync_invoice') AND status = 'pending'`).catch(() => []);
  await Promise.all(pending.map((job) => queue.reschedule({ idempotencyKey: job.idempotency_key, runAt: new Date() })));
  await context.application.reservationJobs.worker.runOnce();
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fetchWithInvoices });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da nota', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const pricing = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 50_000 }] };
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  expect(dataOf<{ lastTestStatus: string }>((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken })).body).lastTestStatus).toBe('valid');
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(serviceInvoices);
  await fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('NFS-e of a paid charge through the Asaas account (M6)', () => {
  test('the owner sets up the note; the city asks for the certificate, so registering without one says what is missing', async () => {
    const settings = { isAutoIssueEnabled: false, municipalServiceCode: '09.01', municipalServiceName: 'Hospedagem', serviceDescription: 'Hospedagem em pousada rural', cnae: '5510801',
      isSimplesNacional: true, issRate: 3, isIssRetained: false, nbsCode: '', taxSituationCode: '', taxClassificationCode: '', operationIndicatorCode: '' };
    expect((await context.request({ method: 'PUT', path: '/v1/fiscal-settings', token: ownerToken, body: settings })).status).toBe(200);
    const refused = await context.request({ method: 'POST', path: '/v1/fiscal-settings/registration', token: ownerToken, body: {} });
    expect(refused.status).toBe(422);
    provider.authenticationType = 'USER_AND_PASSWORD';
    const registered = dataOf<{ isReadyToIssue: boolean }>((await context.request({ method: 'POST', path: '/v1/fiscal-settings/registration', token: ownerToken, body: { rpsSerie: '1', rpsNumber: 1 } })).body);
    expect(registered.isReadyToIssue).toBe(true);
  });

  test('issuing from the panel: scheduled, authorized, files copied to the bucket, a short link opens the PDF; the invoice notice of the webhook is accepted', async () => {
    const chargeId = await paidHold(1);
    expect(dataOf<{ chargeId: string }[]>((await context.request({ method: 'GET', path: '/v1/service-invoices/pending-charges', token: ownerToken })).body).map((item) => item.chargeId)).toContain(chargeId);
    const created = await context.request({ method: 'POST', path: '/v1/service-invoices', token: ownerToken, body: { chargeId } });
    expect(created.status).toBe(201);
    const invoiceId = dataOf<{ id: string }>(created.body).id;
    expect((await context.request({ method: 'POST', path: '/v1/service-invoices', token: ownerToken, body: { chargeId } })).status).toBe(201);
    await runInvoiceJobs();
    const scheduled = invoiceCalls.find((call) => call.method === 'POST' && call.path === '/invoices')?.body as Record<string, unknown>;
    expect(scheduled).toMatchObject({ municipalServiceCode: '09.01', municipalServiceName: 'Hospedagem', taxes: { iss: 3, retainIss: false } });
    expect(String(scheduled['observations'])).not.toContain('Fictício');
    await runInvoiceJobs();
    const list = (await context.request({ method: 'GET', path: '/v1/service-invoices?page=1&perPage=10', token: ownerToken })).body as { data: { id: string; status: string; number: string; hasPdf: boolean }[]; pagination: { total: number } };
    expect(list.data.find((item) => item.id === invoiceId)).toMatchObject({ status: 'authorized', number: '123', hasPdf: true });
    const link = dataOf<{ url: string }>((await context.request({ method: 'POST', path: `/v1/service-invoices/${invoiceId}/file-link`, token: ownerToken, body: { kind: 'pdf' } })).body).url;
    const file = await context.application.router.handle(new Request(`http://localhost${link}`), '127.0.0.1');
    expect(file?.status).toBe(200);
    expect(file?.headers.get('content-type')).toBe('application/pdf');
    expect(new TextDecoder().decode(await file?.arrayBuffer())).toContain('%PDF');
    expect((await context.application.router.handle(new Request(`http://localhost${link}x`), '127.0.0.1'))?.status).toBe(404);
    const notice = await context.request({ method: 'POST', path: `/v1/webhooks/payments/asaas/${tenantId}`, headers: { 'asaas-access-token': WEBHOOK_TOKEN },
      rawBody: JSON.stringify({ id: 'evt_invoice_1', event: 'INVOICE_AUTHORIZED', dateCreated: '2035-01-10 10:00:00', invoice: { id: 'inv_000000000001', status: 'AUTHORIZED' } }) });
    expect(notice.status).toBe(200);
    const [invoice] = await database.select({ reservationId: serviceInvoices.reservationId }).from(serviceInvoices).where(eq(serviceInvoices.id, invoiceId));
    const cpf = buildValidCpf(2400);
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '+55 41 99876-5555', cpf, ip: 'invoice-guest' });
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.cpfLastDigits, cpf.slice(-3))).orderBy(sql`created_at DESC`).limit(1);
    const [stay] = await database.update(reservations).set({ guestAccountId: account?.id ?? null }).where(eq(reservations.id, invoice?.reservationId ?? '')).returning({ code: reservations.code });
    const guestList = dataOf<{ number: string; pdfUrl: string | null }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${stay?.code}/invoices`, headers: { cookie } })).body);
    expect(guestList).toHaveLength(1);
    expect(guestList[0]?.number).toBe('123');
    expect(guestList[0]?.pdfUrl).toStartWith('/v1/service-invoice-files/');
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${stay?.code}/invoices` })).status).toBe(401);
  });

  test('the provider refusing the note leaves it in error with its reason, and the team sends it again', async () => {
    provider.refuseSchedule = true;
    const chargeId = await paidHold(2);
    const invoiceId = dataOf<{ id: string }>((await context.request({ method: 'POST', path: '/v1/service-invoices', token: ownerToken, body: { chargeId } })).body).id;
    await runInvoiceJobs();
    const [row] = await database.select().from(serviceInvoices).where(eq(serviceInvoices.id, invoiceId));
    expect(row).toMatchObject({ status: 'error', statusDescription: 'Código de serviço inválido para o município' });
    provider.refuseSchedule = false;
    expect((await context.request({ method: 'POST', path: `/v1/service-invoices/${invoiceId}/retry`, token: ownerToken })).status).toBe(200);
    await runInvoiceJobs();
    await runInvoiceJobs();
    expect((await database.select().from(serviceInvoices).where(eq(serviceInvoices.id, invoiceId)))[0]?.status).toBe('authorized');
    const cancelled = await context.request({ method: 'POST', path: `/v1/service-invoices/${invoiceId}/cancel`, token: ownerToken });
    expect(dataOf<{ status: string }>(cancelled.body).status).toBe('processing_cancellation');
  });

  test('an invoice notice is read from its payload only by id; anything else is not an invoice notice', () => {
    expect(invoiceIdOfNotice(JSON.stringify({ event: 'INVOICE_AUTHORIZED', invoice: { id: 'inv_000000000001' } }))).toBe('inv_000000000001');
    expect(invoiceIdOfNotice(JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1' } }))).toBeUndefined();
    expect(invoiceIdOfNotice(JSON.stringify({ event: 'INVOICE_AUTHORIZED', invoice: { id: '../x' } }))).toBeUndefined();
    expect(invoiceIdOfNotice('not json')).toBeUndefined();
  });
});
