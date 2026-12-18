// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestFiscalDocuments, reservations, serviceInvoices, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { IssueInvoiceOutcome, IssueInvoiceParams, ServiceInvoiceIssuerPort } from '@/modules/invoices/serviceInvoiceIssuer.port';
import { FiscalSettingsService, type IssuanceReadiness } from '@/modules/invoices/fiscalSettings.service';
import { InvoiceIssuanceService, type InvoiceRow } from '@/modules/invoices/invoiceIssuance.service';
import { buildDpsId, formatReais } from '@/modules/invoices/nfseNacionalIssuer.adapter';
import { describeIssuanceBlock } from '@/modules/invoices/invoices.constant';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import { buildMailAssetUrl, MAIL_ASSET_KIND } from '@/modules/mail/mailAssets';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { FAKE_STRIPE_PUBLISHABLE_KEY, FAKE_STRIPE_SECRET_KEY, FAKE_STRIPE_WEBHOOK_SECRET, startFakeStripe } from './fakeStripe';
import { listOutbox, waitForMail } from './mailSupport';
import { buildTestPfx, FICTIONAL_CNPJ } from './testCertificate';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MILLISECONDS_PER_DAY = 86_400_000;
const CERTIFICATE_PASSWORD = 'segredo-do-certificado-9X';
const ACCESS_KEY = '35'.repeat(25);
const XML = '<NFSe><infNFSe><nNFSe>42</nNFSe></infNFSe></NFSe>';
const CANCELLED_PDF = '%PDF-fake CANCELADA';
const PROFILE = {
  tradeName: 'Pousada Exemplo', legalName: 'Pousada Exemplo Ltda', taxId: '11.222.333/0001-81', municipalRegistration: '12345', stateRegistration: '', email: 'contato@exemplo.local', phone: '(00) 99999-0000',
  address: { postalCode: '00000-000', street: 'Rua Exemplo', streetNumber: '10', complement: '', district: 'Centro', city: 'Cidade Exemplo', state: 'SP' },
};
const FISCAL = { isAutoIssueEnabled: true, environment: 'homologacao', municipalityIbgeCode: '9999999', simplesOption: '3', simplesRegime: '1', nationalTaxCode: '090101', nbsCode: '105011900', municipalServiceCode: '', serviceDescription: 'Hospedagem', issRate: 0, isIssRetained: false, dpsSeries: '1', taxSituationCode: '999', taxClassificationCode: '999902', operationIndicatorCode: '999901', finalConsumerIndicator: '1', isIbsCbsGroupSent: true };
// The IBS/CBS codes are fictional: the real ones of a stay come from the company's accountant.

type Behaviour = { issue: (params: IssueInvoiceParams) => IssueInvoiceOutcome; findKey: () => string | undefined; consult: 'authorized' | 'unavailable'; consultXml?: string | undefined };
const issued: IssueInvoiceParams[] = [];
const consulted: string[] = [];
let nextNumber = 40;
const behaviour: Behaviour = { issue: () => authorized(), findKey: () => undefined, consult: 'unavailable' };
const authorized = (): IssueInvoiceOutcome => ({ kind: 'authorized', accessKey: ACCESS_KEY, number: String(nextNumber++), xml: XML });
// The note the national system keeps: what was last sent (value and taker), unless a test says otherwise.
const noteXmlOf = (params: { readonly amountCents: number; readonly takerDocument: string }): string =>
  `<NFSe><infNFSe><nNFSe>${nextNumber}</nNFSe><DPS><infDPS><toma><CPF>${params.takerDocument}</CPF></toma><valores><vServPrest><vServ>${formatReais(params.amountCents)}</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`;
const lastSentXml = (): string => {
  const last = issued.at(-1);
  return last ? noteXmlOf({ amountCents: last.service.amountCents, takerDocument: last.taker.document }) : XML;
};
const fakeIssuer: ServiceInvoiceIssuerPort = {
  issue: async (params) => { issued.push(params); return behaviour.issue(params); },
  consult: async ({ accessKey }) => {
    consulted.push(accessKey);
    return behaviour.consult === 'authorized' ? { kind: 'authorized', accessKey, number: String(nextNumber++), xml: behaviour.consultXml ?? lastSentXml() } : { kind: 'unavailable' };
  },
  findAccessKeyByDps: async () => behaviour.findKey(),
  cancel: async () => ({ kind: 'cancelled' }),
  testConnection: async () => ({ ok: true, message: 'ok' }),
};

const fakeStripe = startFakeStripe();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;
let eventCounter = 0;
let dayCursor = 0;

type Hold = { readonly reservationId: string; readonly code: string; readonly paymentId: string; readonly phone: string; readonly cpf: string };
const invoicesOf = (reservationId: string) => database.select().from(serviceInvoices).where(eq(serviceInvoices.reservationId, reservationId));
const runWorker = () => context.application.reservationJobs.worker.runOnce();
async function download(params: { readonly path: string; readonly headers?: Record<string, string> }): Promise<number> {
  const response = await context.application.router.handle(new Request(`http://localhost${params.path}`, { headers: params.headers }), 'nfse-download-ip');
  return response?.status ?? 0;
}
const reissue = async (invoiceId: string) => context.request({ method: 'POST', path: `/v1/invoices/${invoiceId}/reissue`, token: ownerToken });
const putFiscal = (patch: Record<string, unknown>) => context.request({ method: 'PUT', path: '/v1/company/fiscal-settings', token: ownerToken, body: { ...FISCAL, ...patch } });

async function placeHold(options: { readonly keepCpf?: boolean; readonly signUp?: boolean; readonly isLoggedIn?: boolean; readonly typedCpf?: string } = {}): Promise<Hold & { readonly cookie: string }> {
  counter += 1;
  dayCursor += 1;
  const start = new Date(Date.UTC(2034, 0, 1) + dayCursor * 3 * MILLISECONDS_PER_DAY);
  const phone = `00955${String(counter).padStart(6, '0')}`;
  const cpf = buildValidCpf(900 + counter);
  const cookie = options.signUp ? await signUpGuest({ context, slug: SLUG, phone, cpf, ip: `nfse-signup-${counter}` }) : '';
  if (options.isLoggedIn) await database.delete(guestFiscalDocuments);
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `nfse-site-${counter}`, ...(options.isLoggedIn ? { headers: { cookie } } : {}),
    body: { kind: 'lodging', packageId, guestName: 'Hóspede Nota Fictício', guestPhone: phone, guestEmail: `nota${counter}@example.invalid`, checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10), guests: 2, notes: '', guestCpf: options.typedCpf ?? cpf, acceptsPrivacy: true, paymentMethod: 'pix' },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const reservationId = (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';
  const charge = (await database.execute<{ provider_charge_id: string }>(sql`SELECT provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
  if (options.keepCpf === false) {
    await database.delete(guestFiscalDocuments);
    await database.update(reservations).set({ fiscalCpf: null }).where(eq(reservations.id, reservationId));
  }
  return { reservationId, code, paymentId: charge?.provider_charge_id ?? '', phone, cpf: options.typedCpf ?? cpf, cookie };
}

async function pay(hold: Hold): Promise<void> {
  eventCounter += 1;
  fakeStripe.pay(hold.paymentId);
  const event = fakeStripe.signedEvent({ id: `evt_fake_nfse_${eventCounter}_${Date.now()}`, type: 'payment_intent.succeeded', intentId: hold.paymentId });
  const response = await context.request({ method: 'POST', path: `/v1/webhooks/payments/stripe/${tenantId}`, rawBody: event.rawBody, headers: { 'stripe-signature': event.signature, 'content-type': 'application/json' }, ip: `nfse-ip-${eventCounter}` });
  expect(response.status).toBe(200);
  await runWorker();
  await runWorker();
}

async function invoiceMails(): Promise<number> {
  return (await listOutbox()).filter((mail) => mail.subject.includes('Nota fiscal nº')).length;
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch, invoiceIssuer: fakeIssuer, renderInvoicePdf: async ({ isCancelled }) => new TextEncoder().encode(isCancelled ? CANCELLED_PDF : '%PDF-fake') });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da nota', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] } }, resourceIds: [], holdsCheckoutDay: false } });
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'full', pixDiscountPercent: 10 } })).status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/company', token: ownerToken, body: PROFILE })).status).toBe(200);
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(buildTestPfx({ password: CERTIFICATE_PASSWORD, commonName: `POUSADA EXEMPLO LTDA:${FICTIONAL_CNPJ}`, validDays: 200 }))]), 'certificado.pfx');
  form.append('password', CERTIFICATE_PASSWORD);
  const uploaded = await context.application.router.handle(new Request('http://localhost/v1/company/certificate', { method: 'PUT', body: form, headers: { authorization: `Bearer ${ownerToken}` } }), 'cert-ip');
  expect(uploaded?.status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/payments/stripe-connection', token: ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET } })).status).toBe(200);
  expect((await context.request({ method: 'POST', path: '/v1/payments/stripe-connection/test', token: ownerToken })).status).toBe(200);
  expect((await putFiscal({})).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { fakeStripe.stop(); await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('authorized note', () => {
  test('a paid stay issues one note with the sealed CPF, stores XML and PDF and queues the e-mail; a repeat adds nothing', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const before = issued.length;
    const hold = await placeHold();
    await pay(hold);
    const [invoice] = await invoicesOf(hold.reservationId);
    expect(invoice?.status).toBe('authorized');
    expect(invoice?.dpsNumber).toBeTruthy();
    expect(issued.length).toBe(before + 1);
    expect(issued.at(-1)?.taker.document).toBe(hold.cpf);
    expect(issued.at(-1)?.taker.name).toBe('Hóspede Nota Fictício');
    // The amount is what was charged (Pix discount of 10% included).
    expect(invoice?.amountCents).toBe(issued.at(-1)?.service.amountCents ?? -1);
    expect(await download({ path: `/v1/invoices/${invoice?.id}/files/xml`, headers: { authorization: `Bearer ${ownerToken}` } })).toBe(200);
    expect(await download({ path: `/v1/invoices/${invoice?.id}/files/pdf`, headers: { authorization: `Bearer ${ownerToken}` } })).toBe(200);
    const invoiceMail = await waitForMail((mail) => mail.subject.includes(`Nota fiscal nº ${invoice?.number}`) && mail.subject.includes(hold.code));
    expect(JSON.stringify(invoiceMail.attachments)).toContain('nfse.xml');
    expect(JSON.stringify(invoiceMail.attachments)).toContain('nfse.pdf');
    await runWorker();
    expect(await invoicesOf(hold.reservationId)).toHaveLength(1);
    expect(issued.length).toBe(before + 1);
    expect(await invoiceMails()).toBe(1);
    setLogSink(undefined);
    const stored = (await database.select().from(guestFiscalDocuments))[0];
    expect(stored?.cpf).toBe(hold.cpf);
    expect(lines.join('\n')).not.toContain(hold.cpf);
  });

  test('the DPS id built here is the one the SDK builds', async () => {
    const { buildNfseNacionalDps } = await import('@adatechnology/fiscal-provider');
    const dps = buildNfseNacionalDps(
      { model: 'nfse-nacional', environment: 'homologacao', cnpj: FICTIONAL_CNPJ, certificadoBase64: '', certificadoSenha: '', codigoMunicipioEmissor: '9999999', opcaoSimplesNacional: '3', regimeApuracaoSimples: '1', serieDps: '1' } as never,
      { numeroDps: '7', tomador: { documento: buildValidCpf(1), nome: 'Fulano' }, servico: { codigoTributacaoNacional: '090101', codigoNbs: '105011900', descricao: 'Hospedagem', codigoMunicipioPrestacao: '9999999', valor: '10.00' }, ibscbs: false } as never,
    );
    expect(buildDpsId({ company: { environment: 'homologacao', taxId: FICTIONAL_CNPJ, municipalityIbgeCode: '9999999', dpsSeries: '1' } as never, dpsNumber: '7' } as never)).toBe(dps.id);
  });
});

describe('failures and adoption', () => {
  test('an ambiguous answer (E0014) adopts the existing note and never issues a second one', async () => {
    behaviour.issue = () => ({ kind: 'ambiguous', code: 'E0014', message: 'DPS já convertida' });
    behaviour.findKey = () => ACCESS_KEY;
    behaviour.consult = 'authorized';
    const before = issued.length;
    const hold = await placeHold();
    await pay(hold);
    Object.assign(behaviour, { issue: () => authorized(), findKey: () => undefined, consult: 'unavailable' });
    const [invoice] = await invoicesOf(hold.reservationId);
    expect(invoice?.status).toBe('authorized');
    expect(invoice?.accessKey).toBe(ACCESS_KEY);
    expect(issued.length).toBe(before + 1);
  });

  test('a note found by the DPS number with another value or taker is never adopted: failed, the bell hears and no e-mail goes out', async () => {
    behaviour.issue = () => ({ kind: 'ambiguous', code: 'E0014', message: 'DPS já convertida' });
    behaviour.findKey = () => ACCESS_KEY;
    behaviour.consult = 'authorized';
    behaviour.consultXml = noteXmlOf({ amountCents: 1, takerDocument: buildValidCpf(8181) });
    const hold = await placeHold();
    await pay(hold);
    Object.assign(behaviour, { issue: () => authorized(), findKey: () => undefined, consult: 'unavailable', consultXml: undefined });
    const [invoice] = await invoicesOf(hold.reservationId);
    expect(invoice?.status).toBe('failed');
    expect(invoice?.statusDescription).toContain('Número de DPS já usado');
    expect(invoice?.accessKey).toBeNull();
    expect(invoice?.xmlObjectKey).toBeNull();
    const notices = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.title.includes('Nota fiscal não emitida') && notice.title.includes(hold.code))).toBe(true);
    expect((await listOutbox()).some((mail) => mail.subject.includes('Nota fiscal') && mail.subject.includes(hold.code))).toBe(false);
  });

  test('the next DPS number can only go up in Empresa > Fiscal', async () => {
    const current = dataOf<{ upcomingDpsNumber: number }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body).upcomingDpsNumber;
    expect(current).toBeGreaterThan(0);
    const raised = await putFiscal({ nextDpsNumber: current + 50 });
    expect(raised.status).toBe(200);
    expect(dataOf<{ upcomingDpsNumber: number }>(raised.body).upcomingDpsNumber).toBe(current + 50);
    expect((await putFiscal({ nextDpsNumber: current })).status).toBe(400);
    expect((await putFiscal({})).status).toBe(200);
    expect(dataOf<{ upcomingDpsNumber: number }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body).upcomingDpsNumber).toBe(current + 50);
  });

  test('an unconfirmed answer waits and the retry reuses the same DPS number', async () => {
    behaviour.issue = () => ({ kind: 'ambiguous', code: 'NETWORK_FAILURE', message: 'sem rede' });
    const hold = await placeHold();
    await pay(hold);
    const [waiting] = await invoicesOf(hold.reservationId);
    expect(waiting?.status).toBe('pending');
    behaviour.issue = () => authorized();
    await database.execute(sql`UPDATE job_queue.jobs SET run_at = now() - interval '1 minute', next_run_at = now() - interval '1 minute' WHERE kind = 'issue_invoice' AND reference_id = ${hold.reservationId}`);
    await runWorker();
    const [done] = await invoicesOf(hold.reservationId);
    expect(done?.status).toBe('authorized');
    const calls = issued.filter((call) => call.dpsNumber === waiting?.dpsNumber);
    expect(calls.length).toBe(2);
  });

  test('a definitive rejection keeps the reason, notifies the bell and can be issued again by the team (audited)', async () => {
    behaviour.issue = () => ({ kind: 'rejected', code: 'E0001', message: 'Código de tributação inválido' });
    const hold = await placeHold();
    await pay(hold);
    const [rejected] = await invoicesOf(hold.reservationId);
    expect(rejected).toMatchObject({ status: 'rejected', rejectionCode: 'E0001', statusDescription: 'Código de tributação inválido' });
    const notices = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.title.includes('Nota fiscal recusada') && notice.title.includes(hold.code))).toBe(true);
    behaviour.issue = () => authorized();
    expect((await reissue(rejected?.id ?? '')).status).toBe(200);
    await runWorker();
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
    expect((await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'invoice.reissued'), eq(auditEvents.targetId, rejected?.id ?? '')))).length).toBe(1);
  });
});

describe('taker document', () => {
  test('the CPF typed on the order is the one on its note, even when the account has another', async () => {
    const typedCpf = buildValidCpf(7777);
    const hold = await placeHold({ signUp: true, isLoggedIn: true, typedCpf });
    await pay(hold);
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
    expect(issued.at(-1)?.taker.document).toBe(typedCpf);
  });

  test('a signed-in guest who types the CPF on the form keeps it for the note', async () => {
    const hold = await placeHold({ signUp: true, isLoggedIn: true });
    expect((await database.select().from(guestFiscalDocuments))).toHaveLength(1);
    await pay(hold);
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
  });

  test('without a CPF the note waits; the guest gives it in Minha conta (must match the account) and the note goes out', async () => {
    const hold = await placeHold({ keepCpf: false, signUp: true });
    await pay(hold);
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('needs_taker_document');
    const cookie = hold.cookie;
    const wrong = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/fiscal-document`, headers: { cookie }, body: { cpf: buildValidCpf(5555) }, ip: 'nfse-guest-1' });
    expect(wrong.status).toBe(400);
    expect(await database.select().from(guestFiscalDocuments)).toHaveLength(0);
    const right = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/fiscal-document`, headers: { cookie }, body: { cpf: hold.cpf }, ip: 'nfse-guest-1' });
    expect(right.status).toBe(200);
    expect(dataOf<{ resumed: number }>(right.body).resumed).toBe(1);
    await runWorker();
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
    expect(issued.at(-1)?.taker.document).toBe(hold.cpf);
  });

  test('sign-up stores the fiscal CPF in clear and no HTTP response ever carries the whole CPF', async () => {
    const hold = await placeHold({ signUp: true });
    const stored = await database.select().from(guestFiscalDocuments);
    expect(stored.find((row) => row.cpf === hold.cpf)).toBeDefined();
    await pay(hold);
    const cookie = hold.cookie;
    const responses = [
      await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } }),
      await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${hold.code}/invoices`, headers: { cookie } }),
      await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/invoices`, token: ownerToken }),
    ];
    for (const response of responses) expect(JSON.stringify(response.body)).not.toContain(hold.cpf);
    const audits = JSON.stringify(await database.select().from(auditEvents).where(eq(auditEvents.targetKind, 'guest_account')));
    expect(audits).not.toContain(hold.cpf);
  });

  test('the team can type the document: it goes to the issuer and is never stored', async () => {
    const hold = await placeHold({ keepCpf: false });
    await pay(hold);
    const [waiting] = await invoicesOf(hold.reservationId);
    const typed = buildValidCpf(7777);
    const response = await context.request({ method: 'PUT', path: `/v1/invoices/${waiting?.id}/taker-document`, token: ownerToken, body: { document: typed } });
    expect(response.status).toBe(200);
    expect(issued.at(-1)?.taker.document).toBe(typed);
    expect(await database.select().from(guestFiscalDocuments)).toHaveLength(0);
    expect(JSON.stringify(await database.select().from(auditEvents).where(eq(auditEvents.targetId, waiting?.id ?? '')))).not.toContain(typed);
  });
});

describe('who gets a note', () => {
  const requestFor = (hold: Hold, purpose: string) => context.application.services.invoiceIssuance.requestForCharge({
    id: crypto.randomUUID(), tenantKey: tenantId, reference: `reservation:${hold.reservationId}`, purpose, amountCents: 1000,
  });

  test('a security deposit and a dish order never issue; deposit, full and balance do', async () => {
    const hold = await placeHold();
    expect(await requestFor(hold, 'security_deposit')).toBeUndefined();
    expect(await context.application.services.invoiceIssuance.requestForCharge({ id: crypto.randomUUID(), tenantKey: tenantId, reference: 'order:00000000-0000-4000-8000-000000000001', purpose: 'dishes', amountCents: 1000 })).toBeUndefined();
    for (const purpose of ['deposit', 'full', 'balance']) expect(await requestFor(hold, purpose)).toBeDefined();
  });

  test('switched off, incomplete or production without the owner confirmation: nothing is issued', async () => {
    const hold = await placeHold();
    expect((await putFiscal({ isAutoIssueEnabled: false })).status).toBe(200);
    expect(await requestFor(hold, 'full')).toBeUndefined();
    expect((await putFiscal({ municipalityIbgeCode: '' })).status).toBe(200);
    expect(await requestFor(hold, 'full')).toBeUndefined();
    expect((await putFiscal({ environment: 'producao' })).status).toBe(400);
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'producao', production_confirmed_at = NULL WHERE tenant_id = ${tenantId}`);
    expect(await requestFor(hold, 'full')).toBeUndefined();
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'homologacao' WHERE tenant_id = ${tenantId}`);
    expect((await putFiscal({})).status).toBe(200);
    expect(await requestFor(hold, 'full')).toBeDefined();
  });

  test('with the reform fields on (homologation) the four IBS/CBS codes are required (no SDK default); turned off, the DPS goes with ibscbs: false', async () => {
    const hold = await placeHold();
    expect((await putFiscal({ operationIndicatorCode: '', taxSituationCode: '', taxClassificationCode: '', finalConsumerIndicator: '' })).status).toBe(200);
    const view = dataOf<{ missing: string[]; canIssue: boolean; block: string | null }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body);
    expect(view.missing).toEqual(expect.arrayContaining(['operationIndicatorCode', 'taxSituationCode', 'taxClassificationCode', 'finalConsumerIndicator']));
    expect(view).toMatchObject({ canIssue: false, block: 'incomplete' });
    expect(await requestFor(hold, 'full')).toBeUndefined();
    const reissueBlocked = await testSettings.evaluate(tenantId);
    expect(reissueBlocked.isReady ? '' : describeIssuanceBlock(reissueBlocked)).toContain('Falta: indicador de operação do IBS/CBS (cIndOp), CST do IBS/CBS, classificação tributária do IBS/CBS (cClassTrib), consumidor final do IBS/CBS (indFinal).');
    expect((await putFiscal({ finalConsumerIndicator: '' })).status).toBe(200);
    expect(dataOf<{ missing: string[] }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body).missing).toEqual(['finalConsumerIndicator']);
    expect((await putFiscal({ operationIndicatorCode: '7a0101' })).status).toBe(400);
    expect((await putFiscal({ taxSituationCode: '12' })).status).toBe(400);
    expect((await putFiscal({ finalConsumerIndicator: '2' })).status).toBe(400);
    expect((await putFiscal({ environment: 'producao', confirmProduction: true, operationIndicatorCode: '' })).status).toBe(200);
    const production = dataOf<{ missing: string[] }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body);
    expect(production.missing).toEqual([]);
    expect((await putFiscal({ operationIndicatorCode: '', taxSituationCode: '', taxClassificationCode: '', finalConsumerIndicator: '', nbsCode: '', isIbsCbsGroupSent: false })).status).toBe(200);
    expect(dataOf<{ missing: string[]; isIbsCbsGroupSent: boolean }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body)).toMatchObject({ missing: [], isIbsCbsGroupSent: false });
    expect(await requestFor(hold, 'full')).toBeDefined();
    await runWorker();
    expect(issued.at(-1)?.service.reform).toBe(false);
    expect((await putFiscal({})).status).toBe(200);
    const second = await placeHold();
    expect(await requestFor(second, 'full')).toBeDefined();
    await runWorker();
    expect(issued.at(-1)?.service.reform).toEqual({ operationIndicator: '999901', taxSituation: '999', taxClassification: '999902', finalConsumer: '1' });
  });

  test('a demo phone never gets a note', async () => {
    const hold = await placeHold();
    await database.update(reservations).set({ guestPhone: '5500900003001' }).where(eq(reservations.id, hold.reservationId));
    expect(await requestFor(hold, 'full')).toBeUndefined();
  });

  test('the DPS counter never repeats under concurrency', async () => {
    const hold = await placeHold();
    const rows = await Promise.all(Array.from({ length: 8 }, () => database.insert(serviceInvoices).values({ tenantId, reservationId: hold.reservationId, chargeId: crypto.randomUUID(), status: 'pending', amountCents: 100, origin: 'auto' }).returning({ id: serviceInvoices.id })));
    const reserved = await Promise.all(rows.map((row) => context.application.services.invoiceIssuance.reserveDpsNumber({ tenantId, invoiceId: row[0]?.id ?? '' })));
    expect(new Set(reserved.map((entry) => entry.number)).size).toBe(8);
    const again = await context.application.services.invoiceIssuance.reserveDpsNumber({ tenantId, invoiceId: rows[0]?.[0]?.id ?? '' });
    expect(again.number).toBe(reserved[0]?.number ?? '');
  });
});

describe('guest access and retention', () => {
  test('the guest downloads only the own note (BOLA); another guest gets 404', async () => {
    const hold = await placeHold({ signUp: true });
    await pay(hold);
    const [invoice] = await invoicesOf(hold.reservationId);
    const owner = hold.cookie;
    const other = await placeHold({ signUp: true });
    const stranger = other.cookie;
    const path = `/v1/public/${SLUG}/guests/me/reservations/${hold.code}/invoices/${invoice?.id}/pdf`;
    expect(await download({ path, headers: { cookie: owner } })).toBe(200);
    expect(await download({ path, headers: { cookie: stranger } })).toBe(404);
    expect(await download({ path: `/v1/public/${SLUG}/guests/me/reservations/${other.code}/invoices/${invoice?.id}/pdf`, headers: { cookie: stranger } })).toBe(404);
    const list = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${hold.code}/invoices`, headers: { cookie: owner }, ip: 'nfse-guest-2' });
    expect(dataOf<{ status: string }[]>(list.body).map((row) => row.status)).toEqual(['authorized']);
  });

  test('the deletion request erases the CPF when no note exists and keeps it (recorded) when one does', async () => {
    const withoutNote = await placeHold();
    const accountOf = async (reservationId: string) => (await database.select({ id: reservations.guestAccountId }).from(reservations).where(eq(reservations.id, reservationId)))[0]?.id ?? '';
    const accountA = await accountOf(withoutNote.reservationId);
    expect((await context.application.services.fiscalDocuments.eraseOnRequest({ tenantId, guestAccountId: accountA })).isRetained).toBe(false);
    expect(await context.application.services.fiscalDocuments.has({ tenantId, guestAccountId: accountA })).toBe(false);
    const withNote = await placeHold();
    await pay(withNote);
    const accountB = await accountOf(withNote.reservationId);
    expect((await context.application.services.fiscalDocuments.eraseOnRequest({ tenantId, guestAccountId: accountB })).isRetained).toBe(true);
    expect(await context.application.services.fiscalDocuments.has({ tenantId, guestAccountId: accountB })).toBe(true);
    expect((await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'guest_account.fiscal_document_retained'), eq(auditEvents.targetId, accountB)))).length).toBe(1);
  });
});

describe('connection test messages', () => {
  const certificateSummary = (hasCertificate: boolean) => ({ getSummary: async () => ({ hasCertificate, status: hasCertificate ? 'valid' : 'none' }) }) as never;

  test('names only what is really missing, and the certificate gets its own message', async () => {
    const withoutCertificate = new FiscalSettingsService(database, certificateSummary(false), async () => FICTIONAL_CNPJ);
    expect(await withoutCertificate.connectionTestBlock(tenantId)).toBe('Envie o certificado A1 em Empresa > Certificado.');
    const withoutTaxId = new FiscalSettingsService(database, certificateSummary(true), async () => undefined);
    expect(await withoutTaxId.connectionTestBlock(tenantId)).toBe('Cadastre um CNPJ válido em Empresa > Identificação.');
    expect(await new FiscalSettingsService(database, certificateSummary(true), async () => FICTIONAL_CNPJ).connectionTestBlock(tenantId)).toBeUndefined();
  });

  test('through the route: city missing says the city, never the certificate', async () => {
    expect((await putFiscal({ municipalityIbgeCode: '' })).status).toBe(200);
    const response = await context.request({ method: 'POST', path: '/v1/company/fiscal-settings/test', token: ownerToken });
    const outcome = dataOf<{ ok: boolean; message: string }>(response.body);
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('IBGE');
    expect(outcome.message).not.toContain('certificado');
    expect((await putFiscal({})).status).toBe(200);
  });
});

// A second issuance service over the same database, with the parts a test needs to break (storage, gate, issuer) swapped.
type ServiceParts = {
  readonly storage?: ObjectStorage;
  readonly readiness?: IssuanceReadiness;
  readonly isChargeLive?: boolean;
  readonly issuer?: ServiceInvoiceIssuerPort;
  readonly companyForTest?: IssuanceReadiness;
};
const sideNotices: string[] = [];
const testSettings = new FiscalSettingsService(database, { getSummary: async () => ({ hasCertificate: true, status: 'valid' }) } as never, async () => FICTIONAL_CNPJ);
function sideService(parts: ServiceParts = {}): InvoiceIssuanceService {
  return new InvoiceIssuanceService({
    database, issuer: parts.issuer ?? fakeIssuer, storage: parts.storage ?? getObjectStorage(), queue: { schedule: async () => undefined } as never,
    settings: {
      evaluate: async (id: string) => parts.readiness ?? testSettings.evaluate(id),
      companyForTest: async (id: string) => (parts.companyForTest?.isReady ? parts.companyForTest.company : testSettings.companyForTest(id)),
    },
    notifyStaff: (async (notice: { title: string }) => { sideNotices.push(notice.title); }) as never,
    storedCpfOf: async () => buildValidCpf(4242), sendInvoiceMail: async () => undefined, renderPdf: async () => new TextEncoder().encode('%PDF-fake'),
    isChargeLive: async () => parts.isChargeLive ?? true,
  });
}
const failingStorage = (failures: { remaining: number }): ObjectStorage => {
  const real = getObjectStorage();
  return { ...real, describe: () => real.describe(), get: (key) => real.get(key), delete: (key) => real.delete(key),
    put: async (params) => { if (failures.remaining > 0) { failures.remaining -= 1; throw new Error('bucket down'); } await real.put(params); } };
};
async function pendingInvoice(): Promise<{ readonly hold: Hold; readonly invoice: InvoiceRow }> {
  const hold = await placeHold();
  const requested = await context.application.services.invoiceIssuance.requestForCharge({ id: crypto.randomUUID(), tenantKey: tenantId, reference: `reservation:${hold.reservationId}`, purpose: 'full', amountCents: 5000 });
  const [invoice] = await database.select().from(serviceInvoices).where(eq(serviceInvoices.id, requested?.invoiceId ?? ''));
  // The side service runs this invoice by hand; the app's own job for it must not run too.
  await database.execute(sql`DELETE FROM job_queue.jobs WHERE kind = 'issue_invoice' AND payload->>'invoiceId' = ${invoice?.id ?? ''}`);
  return { hold, invoice: invoice as InvoiceRow };
}
const readInvoice = async (id: string) => (await database.select().from(serviceInvoices).where(eq(serviceInvoices.id, id)))[0];

describe('an authorized answer is never lost', () => {
  test('the access key and number are kept before the files; a retry adopts the note by that key, never issuing again', async () => {
    const { invoice } = await pendingInvoice();
    const service = sideService({ storage: failingStorage({ remaining: 1 }) });
    const before = issued.length;
    expect(await service.runJob({ tenantId, invoiceId: invoice.id, attempts: 1, maxAttempts: 6 }).then(() => 'ok', () => 'threw')).toBe('threw');
    const kept = await readInvoice(invoice.id);
    expect(kept?.status).toBe('pending');
    expect(kept?.accessKey).toBe(ACCESS_KEY);
    expect(kept?.number).toBeTruthy();
    expect(issued.length).toBe(before + 1);
    behaviour.consult = 'authorized';
    await service.runJob({ tenantId, invoiceId: invoice.id, attempts: 2, maxAttempts: 6 });
    behaviour.consult = 'unavailable';
    const done = await readInvoice(invoice.id);
    expect(done?.status).toBe('authorized');
    expect(done?.xmlObjectKey).toBeTruthy();
    expect(issued.length).toBe(before + 1);
    expect(consulted.at(-1)).toBe(ACCESS_KEY);
  });

  test('an exception on the last try closes the invoice as failed (reason in pt-BR, bell); "Emitir de novo" adopts by the kept key', async () => {
    const { hold, invoice } = await pendingInvoice();
    const service = sideService({ storage: failingStorage({ remaining: 99 }) });
    const before = issued.length;
    await service.runJob({ tenantId, invoiceId: invoice.id, attempts: 6, maxAttempts: 6 }).catch(() => undefined);
    const failed = await readInvoice(invoice.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.statusDescription).toContain('erro inesperado');
    expect(failed?.accessKey).toBe(ACCESS_KEY);
    expect(sideNotices.some((title) => title.includes('Nota fiscal não emitida') && title.includes(hold.code))).toBe(true);
    behaviour.consult = 'authorized';
    expect((await reissue(invoice.id)).status).toBe(200);
    await runWorker();
    behaviour.consult = 'unavailable';
    expect((await readInvoice(invoice.id))?.status).toBe('authorized');
    expect(issued.length).toBe(before + 1);
  });

  test('the gate closed at issue time leaves the invoice failed with the reason and tells the bell', async () => {
    const { hold, invoice } = await pendingInvoice();
    const service = sideService({ readiness: { isReady: false, block: 'disabled' } });
    await service.runJob({ tenantId, invoiceId: invoice.id, attempts: 1, maxAttempts: 6 });
    const stopped = await readInvoice(invoice.id);
    expect(stopped?.status).toBe('failed');
    expect(stopped?.statusDescription).toContain('desligada');
    expect(sideNotices.some((title) => title.includes('Nota fiscal não emitida') && title.includes(hold.code))).toBe(true);
  });
});

describe('fiscal value only for real money, in the environment the note was born', () => {
  const productionReadiness = async (): Promise<IssuanceReadiness> => {
    const ready = await testSettings.evaluate(tenantId);
    if (!ready.isReady) throw new Error('fiscal settings not ready');
    return { ...ready, company: { ...ready.company, environment: 'producao' } };
  };

  test('production with the payment gateway in test mode: the gate says so and nothing is requested', async () => {
    const hold = await placeHold();
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'producao', production_confirmed_at = now() WHERE tenant_id = ${tenantId}`);
    const view = dataOf<{ canIssue: boolean; block: string | null }>((await context.request({ method: 'GET', path: '/v1/company/fiscal-settings', token: ownerToken })).body);
    const requested = await context.application.services.invoiceIssuance.requestForCharge({ id: crypto.randomUUID(), tenantKey: tenantId, reference: `reservation:${hold.reservationId}`, purpose: 'full', amountCents: 1000 });
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'homologacao', production_confirmed_at = NULL WHERE tenant_id = ${tenantId}`);
    expect(view).toMatchObject({ canIssue: false, block: 'payment_test_mode' });
    expect(requested).toBeUndefined();
  });

  test('a cancelled test note becomes a real one only for the owner who confirms it', async () => {
    const { invoice } = await pendingInvoice();
    await database.execute(sql`UPDATE service_invoices SET status = 'cancelled', environment = 'homologacao', attempts = 1 WHERE id = ${invoice.id}`);
    const real = sideService({ readiness: await productionReadiness() });
    const actor = { tenantId, actorId: crypto.randomUUID(), ip: '127.0.0.1', invoiceId: invoice.id };
    await expect(real.requestReissue({ ...actor, isOwner: true })).rejects.toThrow('Confirme que a nota nova é real');
    await expect(real.requestReissue({ ...actor, isOwner: false, confirmProduction: true })).rejects.toThrow('Só o dono');
    expect((await readInvoice(invoice.id))?.status).toBe('cancelled');
    const replaced = await real.requestReissue({ ...actor, isOwner: true, confirmProduction: true });
    expect(replaced.environment).toBe('producao');
    expect(replaced.status).not.toBe('cancelled');
  });

  test('a test-mode charge never gets a production note, even when the gate is open', async () => {
    const { invoice } = await pendingInvoice();
    const before = issued.length;
    await sideService({ readiness: await productionReadiness(), isChargeLive: false }).runJob({ tenantId, invoiceId: invoice.id, attempts: 1, maxAttempts: 6 });
    const stopped = await readInvoice(invoice.id);
    expect(stopped?.status).toBe('failed');
    expect(stopped?.statusDescription).toContain('modo de teste');
    expect(issued.length).toBe(before);
  });

  test('an invoice tried in homologation is not issued again in production', async () => {
    const { invoice } = await pendingInvoice();
    await database.update(serviceInvoices).set({ attempts: 1, environment: 'homologacao', status: 'failed' }).where(eq(serviceInvoices.id, invoice.id));
    const before = issued.length;
    const result = await sideService({ readiness: await productionReadiness() }).issue({ tenantId, invoiceId: invoice.id, isLastAttempt: true });
    expect(result.invoice.status).toBe('failed');
    expect(result.invoice.statusDescription).toContain('outro ambiente');
    expect(issued.length).toBe(before);
  });

  test('cancel talks to the environment the note was issued in', async () => {
    const { invoice } = await pendingInvoice();
    await database.update(serviceInvoices).set({ status: 'authorized', accessKey: ACCESS_KEY, environment: 'homologacao' }).where(eq(serviceInvoices.id, invoice.id));
    const environments: string[] = [];
    const issuer: ServiceInvoiceIssuerPort = { ...fakeIssuer, cancel: async ({ company }) => { environments.push(company.environment); return { kind: 'cancelled' }; } };
    const service = sideService({ issuer, companyForTest: await productionReadiness() });
    await service.cancel({ tenantId, actorId: crypto.randomUUID(), ip: 'nfse-cancel', invoiceId: invoice.id, reason: 'Cobrança estornada ao hóspede' });
    expect(environments).toEqual(['homologacao']);
    expect((await readInvoice(invoice.id))?.status).toBe('cancelled');
  });

  test('a cancelled note: the PDF downloaded afterwards carries the CANCELADA stamp, the authorized XML stays as it was', async () => {
    const hold = await placeHold();
    await pay(hold);
    const [invoice] = await invoicesOf(hold.reservationId);
    expect(invoice?.status).toBe('authorized');
    const read = async (kind: 'pdf' | 'xml') => {
      const response = await context.application.router.handle(new Request(`http://localhost/v1/invoices/${invoice?.id}/files/${kind}`, { headers: { authorization: `Bearer ${ownerToken}` } }), 'nfse-download-ip');
      return response ? Buffer.from(await response.arrayBuffer()).toString('utf8') : '';
    };
    const xmlBefore = await read('xml');
    expect(await read('pdf')).not.toContain('CANCELADA');
    expect((await context.request({ method: 'POST', path: `/v1/invoices/${invoice?.id}/cancel`, token: ownerToken, body: { reason: 'Cobrança estornada ao hóspede' } })).status).toBe(200);
    const cancelled = await readInvoice(invoice?.id ?? '');
    expect(cancelled?.status).toBe('cancelled');
    expect(cancelled?.pdfObjectKey).toBe(invoice?.pdfObjectKey ?? '');
    expect(await read('pdf')).toBe(CANCELLED_PDF);
    expect(await read('xml')).toBe(xmlBefore);
  });

  test('a cancelled note of the test environment is replaced by a new one (new DPS number); a note that is not cancelled, or a real one, is not', async () => {
    behaviour.issue = (params) => ({ ...authorized(), xml: noteXmlOf({ amountCents: params.service.amountCents, takerDocument: params.taker.document }) });
    const hold = await placeHold();
    await pay(hold);
    const [first] = await invoicesOf(hold.reservationId);
    expect((await reissue(first?.id ?? '')).status).toBe(409);
    expect((await context.request({ method: 'POST', path: `/v1/invoices/${first?.id}/cancel`, token: ownerToken, body: { reason: 'Teste da troca do código NBS' } })).status).toBe(200);
    const issuedBefore = issued.length;
    expect((await reissue(first?.id ?? '')).status).toBe(200);
    // The taker comes from the stored XML of the replaced note: it is issued right away, with no job and nothing typed again.
    expect(issued.length).toBe(issuedBefore + 1);
    const [second] = await invoicesOf(hold.reservationId);
    expect(second?.id).toBe(first?.id);
    expect(second?.status).toBe('authorized');
    expect(second?.dpsNumber).not.toBe(first?.dpsNumber);
    expect(second?.number).not.toBeNull();
    const audits = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'invoice.reissued'), eq(auditEvents.targetId, first?.id ?? '')));
    expect(JSON.stringify(audits.at(-1)?.metadata)).toContain('previousAccessKey');
    await database.execute(sql`UPDATE service_invoices SET status = 'cancelled' WHERE id = ${first?.id}`);
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'producao', production_confirmed_at = now() WHERE tenant_id = ${tenantId}`);
    expect((await reissue(first?.id ?? '')).status).toBe(409);
    await database.execute(sql`UPDATE company_fiscal_settings SET environment = 'homologacao' WHERE tenant_id = ${tenantId}`);
  });
});

const productionReadinessOf = async (): Promise<IssuanceReadiness> => {
  const ready = await testSettings.evaluate(tenantId);
  if (!ready.isReady) throw new Error('fiscal settings not ready');
  return { ...ready, company: { ...ready.company, environment: 'producao' } };
};

describe('manual notes and the service text', () => {
  const items = [{ description: 'Café da manhã', quantity: 2, unitCents: 1500 }, { description: 'Diária extra', quantity: 1, unitCents: 20000 }];

  test('the automatic note names the reservation code and the stay dates', async () => {
    const hold = await placeHold();
    await pay(hold);
    const sent = issued.at(-1);
    expect(sent?.service.description).toContain(`reserva ${hold.code}`);
    expect(sent?.service.description).toMatch(/\d{2}\/\d{2}\/\d{4}/u);
  });

  test('the owner issues a note by hand: no charge behind it, the typed lines become the service text, audited without the text', async () => {
    behaviour.issue = (params) => ({ ...authorized(), xml: noteXmlOf({ amountCents: params.service.amountCents, takerDocument: params.taker.document }) });
    const hold = await placeHold();
    const before = issued.length;
    const response = await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/invoices/manual`, token: ownerToken, body: { items } });
    expect(response.status).toBe(200);
    const sent = issued.at(-1);
    expect(issued.length).toBe(before + 1);
    expect(sent?.service.amountCents).toBe(23000);
    expect(sent?.service.description).toBe('2 x Café da manhã (R$ 15,00); 1 x Diária extra (R$ 200,00)');
    const manual = (await invoicesOf(hold.reservationId)).find((row) => row.origin === 'manual');
    expect(manual).toMatchObject({ chargeId: null, status: 'authorized', amountCents: 23000 });
    const audits = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'invoice.manual_requested'), eq(auditEvents.targetId, manual?.id ?? '')));
    expect(audits.length).toBe(1);
    expect(JSON.stringify(audits[0]?.metadata)).not.toContain('Café');
    const suggestion = await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/invoice-suggestion`, token: ownerToken });
    expect(dataOf<{ invoicedCents: number; canIssue: boolean }>(suggestion.body)).toMatchObject({ invoicedCents: expect.any(Number), canIssue: true });
  });

  test('a real manual note needs the owner and the explicit confirmation; bad lines are refused', async () => {
    const hold = await placeHold();
    const real = sideService({ readiness: await productionReadinessOf() });
    const actor = { tenantId, actorId: crypto.randomUUID(), ip: '127.0.0.1', reservationId: hold.reservationId, items };
    await expect(real.requestManual({ ...actor, isOwner: true })).rejects.toThrow('Confirme que a nota é real');
    await expect(real.requestManual({ ...actor, isOwner: false, confirmProduction: true })).rejects.toThrow('Só o dono');
    expect((await invoicesOf(hold.reservationId)).some((row) => row.origin === 'manual')).toBe(false);
    const empty = await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/invoices/manual`, token: ownerToken, body: { items: [] } });
    expect(empty.status).toBe(400);
    const free = await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/invoices/manual`, token: ownerToken, body: { items: [{ description: 'Brinde', quantity: 1, unitCents: 0 }] } });
    expect(free.status).toBe(400);
  });
});

describe('one change of state at a time', () => {
  test('two people typing the document at once: one issues, the other hears 409', async () => {
    const hold = await placeHold({ keepCpf: false });
    await pay(hold);
    const [waiting] = await invoicesOf(hold.reservationId);
    expect(waiting?.status).toBe('needs_taker_document');
    const before = issued.length;
    const send = () => context.request({ method: 'PUT', path: `/v1/invoices/${waiting?.id}/taker-document`, token: ownerToken, body: { document: buildValidCpf(6161) } });
    const statuses = (await Promise.all([send(), send()])).map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect(issued.length).toBe(before + 1);
  });
});

describe('invoices of the earlier issuer (Asaas)', () => {
  test('the migration takes the old states to the new ones and those notes are never issued again here', async () => {
    const hold = await placeHold();
    const legacy = ['requested', 'scheduled', 'synchronized', 'error', 'processing_cancellation', 'authorized', 'cancelled'];
    const rows = await database.insert(serviceInvoices).values(legacy.map((status, index) => ({ tenantId, reservationId: hold.reservationId, chargeId: crypto.randomUUID(), providerInvoiceId: `inv_legacy_${index}`, status, amountCents: 100, origin: 'auto' }))).returning();
    const statements = readFileSync(new URL('../../drizzle/0073_nfse_nacional.sql', import.meta.url), 'utf8').split('--> statement-breakpoint').map((part) => part.trim()).filter((part) => part.startsWith('UPDATE "service_invoices"'));
    expect(statements.length).toBeGreaterThan(0);
    // The migration's own SQL text, read from the repository (never input).
    for (const statement of statements) await database.execute(sql.raw(statement));
    const after = new Map((await database.select().from(serviceInvoices).where(eq(serviceInvoices.reservationId, hold.reservationId))).map((row) => [row.providerInvoiceId, row]));
    const statusOf = (index: number) => after.get(`inv_legacy_${index}`)?.status;
    expect([0, 1, 2, 3].map(statusOf)).toEqual(['failed', 'failed', 'failed', 'failed']);
    expect(statusOf(4)).toBe('cancelled');
    expect(statusOf(5)).toBe('authorized');
    expect(statusOf(6)).toBe('cancelled');
    expect(after.get('inv_legacy_0')?.statusDescription).toContain('emissor anterior');
    expect((await reissue(rows[0]?.id ?? '')).status).toBe(409);
  });
});

describe('what the team sees and the e-mail files', () => {
  test('the staff view carries the job schedule: maxAttempts and nextRunAt of a waiting note', async () => {
    behaviour.issue = () => ({ kind: 'ambiguous', code: 'NETWORK_FAILURE', message: 'sem rede' });
    const hold = await placeHold();
    await pay(hold);
    behaviour.issue = () => authorized();
    const list = dataOf<{ status: string; maxAttempts: number; nextRunAt: string | null }[]>((await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/invoices`, token: ownerToken })).body);
    expect(list[0]?.status).toBe('pending');
    expect(list[0]?.maxAttempts).toBe(6);
    expect(list[0]?.nextRunAt).toBeTruthy();
  });

  test('a refund of a charge whose note is authorized tells the bell to cancel it (never cancelled by itself)', async () => {
    const hold = await placeHold();
    await pay(hold);
    const [invoice] = await invoicesOf(hold.reservationId);
    expect(invoice?.status).toBe('authorized');
    await context.application.services.invoiceIssuance.warnIfReversed({ id: invoice?.chargeId ?? '', tenantKey: tenantId });
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
    const notices = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.title.includes('Nota autorizada de cobrança estornada') && notice.title.includes(hold.code))).toBe(true);
  });

  test('cancelling a paid reservation whose note is authorized tells the bell to ask the accountant (the note stays authorized)', async () => {
    const hold = await placeHold();
    await pay(hold);
    const cancelled = await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: 'teste' } });
    expect(cancelled.status).toBe(200);
    expect((await invoicesOf(hold.reservationId))[0]?.status).toBe('authorized');
    const notices = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.filter((notice) => notice.title.includes('Reserva cancelada com nota fiscal emitida') && notice.title.includes(hold.code))).toHaveLength(1);
  });

  test('cancelling a reservation without an authorized note says nothing about invoices', async () => {
    const hold = await placeHold();
    const cancelled = await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: 'teste' } });
    expect(cancelled.status).toBe(200);
    const notices = dataOf<{ title: string }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.title.includes('nota fiscal emitida') && notice.title.includes(hold.code))).toBe(false);
  });

  test('the signed e-mail links of the note answer with nosniff', async () => {
    const hold = await placeHold();
    await pay(hold);
    const [invoice] = await invoicesOf(hold.reservationId);
    for (const kind of [MAIL_ASSET_KIND.INVOICE_PDF, MAIL_ASSET_KIND.INVOICE_XML]) {
      const url = buildMailAssetUrl({ secret: environment.JWT_SECRET, baseUrl: 'http://localhost', kind, id: invoice?.id ?? '' });
      const response = await context.application.router.handle(new Request(url), 'nfse-mail-asset');
      expect(response?.status).toBe(200);
      expect(response?.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
});
