// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import type { StoredCharge } from '@adatechnology/payment-module';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { serviceInvoices, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { AsaasInvoiceClient } from '@/modules/fiscal/asaasInvoiceClient';
import { ServiceInvoiceService } from '@/modules/fiscal/serviceInvoice.service';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ScheduleReservationJobParams } from '@/modules/shared/jobs/reservationJobScheduler';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';

import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const MILLISECONDS_PER_DAY = 86_400_000;
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4 fake note');
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };

const fakeStripe = startFakeStripe();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let reservationId = '';
let counter = 0;

// A stand-in for the invoice part of the Asaas API.
function startFakeInvoiceApi() {
  const calls: { method: string; path: string; body: Record<string, unknown> | undefined }[] = [];
  const invoices = new Map<string, Record<string, unknown>>();
  let mode: 'ok' | 'refuses' | 'down' = 'ok';
  const fetchLike = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    const method = init?.method ?? 'GET';
    calls.push({ method, path: url.pathname, body });
    if (url.hostname === 'files.asaas.com') return new Response(PDF_BYTES, { headers: { 'content-type': 'application/pdf' } });
    if (mode === 'down') return new Response('{}', { status: 503 });
    if (method === 'GET' && url.pathname === '/v3/invoices') return Response.json({ data: [...invoices.values()].filter((invoice) => invoice['payment'] === url.searchParams.get('payment')) });
    if (method === 'POST' && url.pathname === '/v3/invoices') {
      if (mode === 'refuses') return Response.json({ errors: [{ description: 'Município sem emissão habilitada' }] }, { status: 400 });
      const id = `inv_${invoices.size + 1}`;
      const invoice = { id, status: 'SCHEDULED', payment: body?.['payment'], externalReference: body?.['externalReference'], value: body?.['value'] };
      invoices.set(id, invoice);
      return Response.json(invoice);
    }
    const authorize = /^\/v3\/invoices\/([^/]+)\/authorize$/.exec(url.pathname)?.[1];
    if (authorize) return Response.json(invoices.get(authorize) ?? {});
    const read = /^\/v3\/invoices\/([^/]+)$/.exec(url.pathname)?.[1];
    if (read && method === 'GET') return Response.json(invoices.get(read) ?? {}, { status: invoices.has(read) ? 200 : 404 });
    return new Response('{}', { status: 404 });
  };
  return {
    fetchLike, calls, invoices, setMode: (next: typeof mode) => { mode = next; },
    authorizeAll: () => { for (const invoice of invoices.values()) Object.assign(invoice, { status: 'AUTHORIZED', number: '123', validationCode: 'ABC', pdfUrl: 'https://files.asaas.com/n.pdf', xmlUrl: null }); },
    countOf: (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path).length,
  };
}

const memory = new Map<string, Uint8Array>();
const storage: ObjectStorage = {
  put: async ({ key, bytes }) => { memory.set(key, bytes); },
  get: async (key) => { const bytes = memory.get(key); return bytes ? Buffer.from(bytes) : undefined; },
  delete: async (key) => { memory.delete(key); },
  describe: () => 'memory',
};

const scheduled: ScheduleReservationJobParams[] = [];
const api = startFakeInvoiceApi();
let service: ServiceInvoiceService;

function paidCharge(overrides: Partial<StoredCharge> = {}): StoredCharge {
  counter += 1;
  return {
    id: crypto.randomUUID(), tenantKey: tenantId, reference: `reservation:${reservationId}`, purpose: 'full', provider: 'asaas', providerPaymentId: `pay_${counter}`, amountCents: 97_000, status: 'approved',
    ...overrides,
  } as unknown as StoredCharge;
}

const chargesById = new Map<string, StoredCharge>();
const remember = (charge: StoredCharge) => { chargesById.set(charge.id, charge); return charge; };

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch as never });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, environment.DEFAULT_TENANT_SLUG)))[0]?.id ?? '';
  const packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da nota', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  await connectFakeStripe({ request: context.request, ownerToken });
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', paymentGateway: 'stripe' } })).status).toBe(200);
  const start = new Date(Date.UTC(2034, 0, 1));
  const placed = await context.application.services.placeHold.holdOrRequest({
    tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Nota Fictício', guestPhone: '00979000001', guestEmail: null, checkIn: start.toISOString().slice(0, 10),
      checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '',
    },
  });
  reservationId = placed.reservation.id;
  service = new ServiceInvoiceService({
    database, storage, tenantsService: { findById: async () => ({ timezone: 'America/Sao_Paulo' }) } as never,
    scheduler: { schedule: async (params) => { scheduled.push(params); return { status: 'pending' } as never; }, cancelPending: async () => 0, shiftCheckInDerived: async () => 0 },
    clientOf: async () => new AsaasInvoiceClient({ apiKey: '$aact_hmlg_FAKE', environment: 'sandbox', fetch: api.fetchLike }),
    listCharges: async () => [...chargesById.values()], signingSecret: 'invoice-test-signing-secret-0001', now: () => new Date('2034-01-05T15:00:00Z'),
  });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

const rowOf = async (chargeId: string) => (await database.select().from(serviceInvoices).where(eq(serviceInvoices.chargeId, chargeId)))[0];
const configure = (isAutoIssueEnabled: boolean) => service.saveSettings({
  tenantId, actorId: crypto.randomUUID(), input: { isAutoIssueEnabled, municipalServiceCode: '9.01', municipalServiceName: 'Hospedagem', serviceDescription: 'Hospedagem em chalé', cnae: '5590601', isSimplesNacional: true, issRate: 2.5, isIssRetained: false },
});

describe('fiscal settings', () => {
  test('start empty and not ready; automatic issue needs the service and the description', async () => {
    expect(await service.getSettings(tenantId)).toMatchObject({ isAutoIssueEnabled: false, isReady: false });
    await expect(service.saveSettings({ tenantId, actorId: crypto.randomUUID(), input: { isAutoIssueEnabled: true, municipalServiceCode: '', municipalServiceName: '', serviceDescription: '', cnae: '', isSimplesNacional: true, issRate: 0, isIssRetained: false } })).rejects.toThrow('código do serviço');
    expect(await configure(false)).toMatchObject({ isReady: true, issRate: 2.5 });
  });
});

describe('automatic issue after a payment', () => {
  test('does nothing while the company did not ask for it', async () => {
    const charge = remember(paidCharge());
    await service.requestAutomatically(charge);
    expect(await rowOf(charge.id)).toBeUndefined();
  });

  test('a security deposit and a charge of another gateway never earn a note', async () => {
    await configure(true);
    const deposit = remember(paidCharge({ purpose: 'security_deposit' }));
    const stripe = remember(paidCharge({ provider: 'stripe', providerPaymentId: null }));
    await service.requestAutomatically(deposit);
    await service.requestAutomatically(stripe);
    expect(await rowOf(deposit.id)).toBeUndefined();
    expect(await rowOf(stripe.id)).toBeUndefined();
  });

  test('a paid stay charge becomes one requested note and one job, however many times the hook repeats', async () => {
    const charge = remember(paidCharge());
    await service.requestAutomatically(charge);
    await service.requestAutomatically(charge);
    const row = await rowOf(charge.id);
    expect(row).toMatchObject({ status: 'requested', origin: 'auto', amountCents: 97_000, reservationId });
    expect(scheduled.filter((job) => job.kind === RESERVATION_JOB_KIND.ISSUE_INVOICE)).toHaveLength(1);
  });
});

describe('the job and the notices', () => {
  test('issues once at Asaas, with the payment, value, service and taxes, and never twice', async () => {
    const charge = remember(paidCharge());
    await service.requestAutomatically(charge);
    await service.issueRequested({ tenantId, reservationId });
    const body = api.calls.filter((call) => call.method === 'POST' && call.path === '/v3/invoices').at(-1)?.body;
    expect(body).toMatchObject({ payment: charge.providerPaymentId, externalReference: charge.id, value: 970, effectiveDate: '2034-01-05', municipalServiceCode: '9.01', updatePayment: false, taxes: { retainIss: false, iss: 2.5 } });
    const row = await rowOf(charge.id);
    expect(row).toMatchObject({ status: 'scheduled' });
    expect(row?.providerInvoiceId).toMatch(/^inv_/);
    expect(api.countOf('POST', `/v3/invoices/${row?.providerInvoiceId}/authorize`)).toBe(1);
    const creations = api.countOf('POST', '/v3/invoices');
    await service.issueRequested({ tenantId, reservationId });
    expect(api.countOf('POST', '/v3/invoices')).toBe(creations);
    expect(scheduled.some((job) => job.kind === RESERVATION_JOB_KIND.SYNC_INVOICE)).toBe(true);
  });

  test('the notice reads the note again, copies the PDF to the private bucket and opens only by a signed link', async () => {
    const [row] = (await database.select().from(serviceInvoices).where(eq(serviceInvoices.status, 'scheduled')));
    expect(row?.providerInvoiceId).toBeTruthy();
    api.authorizeAll();
    await service.syncByProviderId({ tenantId, providerInvoiceId: row?.providerInvoiceId ?? '' });
    const done = (await database.select().from(serviceInvoices).where(eq(serviceInvoices.id, row?.id ?? '')))[0];
    expect(done).toMatchObject({ status: 'authorized', number: '123', validationCode: 'ABC' });
    expect(done?.pdfObjectKey).toStartWith(`tenants/${tenantId}/invoices/`);
    expect(done?.authorizedAt).not.toBeNull();
    const { url } = await service.linkOf({ tenantId, invoiceId: done?.id ?? '', kind: 'pdf' });
    const file = await service.fileOf(url.split('/').at(-1) ?? '');
    expect(file?.contentType).toBe('application/pdf');
    expect(Buffer.from(file?.bytes ?? []).toString()).toContain('%PDF');
    expect(await service.fileOf('forged.token')).toBeUndefined();
    await expect(service.linkOf({ tenantId, invoiceId: done?.id ?? '', kind: 'xml' })).rejects.toThrow('não encontrado');
    expect(await service.syncReservation({ tenantId, reservationId })).toEqual({ isPending: expect.any(Boolean) });
  });

  test('a refusal that will not change ends in error with the reason, and the button tries again', async () => {
    api.setMode('refuses');
    const charge = remember(paidCharge());
    await service.requestAutomatically(charge);
    await service.issueRequested({ tenantId, reservationId });
    expect(await rowOf(charge.id)).toMatchObject({ status: 'error', statusDescription: 'Município sem emissão habilitada' });
    api.setMode('ok');
    const view = await service.requestManually({ tenantId, actorId: crypto.randomUUID(), reservationId, chargeId: charge.id });
    expect(view.status).toBe('requested');
    await service.issueRequested({ tenantId, reservationId });
    expect(await rowOf(charge.id)).toMatchObject({ status: 'scheduled' });
  });

  test('a provider that is down is thrown for the queue to retry, and the note stays requested', async () => {
    api.setMode('down');
    const charge = remember(paidCharge());
    await service.requestAutomatically(charge);
    await expect(service.issueRequested({ tenantId, reservationId })).rejects.toThrow();
    expect(await rowOf(charge.id)).toMatchObject({ status: 'requested' });
    api.setMode('ok');
    await service.issueRequested({ tenantId, reservationId });
    expect(await rowOf(charge.id)).toMatchObject({ status: 'scheduled' });
  });

  test('the reservation lists its notes and the paid charges that still earn one', async () => {
    const fresh = remember(paidCharge());
    const view = await service.listForReservation({ tenantId, reservationId });
    expect(view.invoices.length).toBeGreaterThan(0);
    expect(view.issuable).toContainEqual({ chargeId: fresh.id, purpose: 'full', amountCents: 97_000 });
    expect(view.issuable.map((charge) => charge.purpose)).not.toContain('security_deposit');
  });

  test('files only come from the provider\'s own host', async () => {
    const client = new AsaasInvoiceClient({ apiKey: '$aact_hmlg_FAKE', environment: 'sandbox', fetch: api.fetchLike });
    await expect(client.download('https://evil.example.com/n.pdf')).rejects.toThrow('fora do Asaas');
    await expect(client.download('http://files.asaas.com/n.pdf')).rejects.toThrow('fora do Asaas');
    await expect(client.download('https://files.asaas.com/n.pdf')).resolves.toMatchObject({ contentType: 'application/pdf' });
  });
});
